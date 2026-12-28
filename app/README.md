# app/ — the product's code

*One Cloudflare Worker with its D1 database, its R2 bucket and one Durable Object: a public recipe site, the cook's own section where an AI agent writes her recipes from a chat, the record of what happens there, and a nightly export. As of release 7.*

« She », « the cook »: the site's one editor, a French speaker on a phone. « The owner »: the person who builds and runs the site. The interface is French; French strings are kept as the app shows them, inside « ».

Everything she sends and does in her section is stored: messages, photos, taps and errors. Her page about her agent says that the person who built the site can read her messages and see her photos.

## Contents

- [Contract](#contract)
- [How it works](#how-it-works)
- [Commands](#commands)
- [Layout](#layout)
- [Dependencies](#dependencies)
- [Choices in code](#choices-in-code)

## Contract

- **The design is the spec.** What she and visitors see is in [design/product.md](../design/product.md), [design/conversation.md](../design/conversation.md) and [design/look.md](../design/look.md). How it is built is in [design/architecture.md](../design/architecture.md). What the design does not say becomes a note for the architect role, never a silent choice in code. An implementation choice the design leaves open gets a row in [Choices in code](#choices-in-code).
- **Where the documents and the code differ, the code is right.** The design files were written ahead of the code and do not describe every later feature.
- **Written by the developer role** ([process/](../process/contract.md)). It keeps this file's layout and choices current at every hand-back.
- **Small on purpose** was the founding rule: a target of about 3,000 lines of code and a gate of about a minute. The app has since grown well past both: `src/` is about 19,000 lines, comments included, and the browser suite alone takes many minutes.
- **Nothing real in the repository**: no key, no `.dev.vars` content, no recipe, photo or message of a user. Fixtures are made up and say so. `.dev.vars`, `.env`, `.wrangler/` and `node_modules/` are git-ignored.
- **Every resource is this project's own**, named `tari-…`, on the owner's Cloudflare account.
- **Tests need no account, no key and no network** beyond the package install. The model is a strict stub.
- **Never from an agent on its own**: a production deploy, a secret written to the Worker, or a command that reaches Cloudflare or Anthropic with the owner's credentials, except as [procedures/](../procedures/README.md) allows. `sh app/scripts/deploy.sh test` is the one deploy an agent runs without asking.

## How it works

Three kinds of reader, one Worker.

| Reader | What they reach | What protects it |
|---|---|---|
| Anyone | the home, published recipes and their photos, the example recipes, the code screen, `/health`, static files | published versions only. A visitor can write nothing but the code screen's try and « Je l'ai faite »; reading a page records a visit; the examples switch only sets a cookie |
| The cook | `/cuisine/…` : the chat, her wishes, her to-do list, her pages, her API | a six-digit code (secret `HER_CODE`) once per phone, then an `HttpOnly` cookie whose hash is in `session`; a write also needs the site's own `Origin`, or none; the code screen's own try needs it named |
| The owner and machines | `/o/<key>/…` (export, photos, problems, the site's state, a link for the door, the wish runner, a preview on the test copy), `/tg/<secret path>` (the bot's webhook) | a 43-character key stored as a SHA-256; for the webhook, a secret path, a header secret and the owner's account id |

Every response asks search engines to stay out.

**The door** (`src/door.ts`). With `HER_CODE` unset it is closed. A try is reserved in the database before the code is looked at, by one insert that holds every limit; when one refuses, no code is compared. The comparison is of hashes, in constant time. A visitor has 5 tries in a quarter of an hour and 10 a day, all visitors 20 a day; the addresses where the kitchen is opened, and a link the owner sends, have counts of their own (`src/door-count.ts`). Who is asking is a keyed print, never an address (`src/visitor.ts`). [Architecture](../design/architecture.md), section 4.

**`/health`** says four fields to anyone: `env`, `commit`, `schema`, `db`. The rest of the state is at `/o/<key>/sante` (`src/health.ts`).

**One chat turn.**

1. Her page uploads photos, then posts the message (at most 20,000 characters and 5 photos).
2. The server stores her words first, then opens a turn. A turn takes at most 4 messages and 10 images.
3. The Durable Object `TurnObject` answers it; the request returns at once and the page polls.
4. The request is built by one pure function from rows read back from the database (`src/data.ts`, `requestParts`; `src/request.ts`, `buildRequest`). A replay from the database or from a backup gives the same bytes.
5. The tool loop: at most 6 calls. Each attempt is a `model_call` row, its worst-case cost reserved under the day's cap before the call.
6. A reply is shown only on `end_turn` with text. It is written in the same batch as the turn's end. A message that arrived meanwhile gets the next turn.

| Limit | Value | Where |
|---|---|---|
| Model | `claude-opus-5-6`, `max_tokens` 8,000, `effort` low | `src/prompt.ts` |
| Turn | 5 minutes, one clock; an attempt's timeout is the time left less 10 s; no call with under 20 s left | `src/data.ts`, `src/turn.ts` |
| Retries | two, after 0.5 and 1 s, before any answer only; never after a timeout or a network fault | `src/model.ts` |
| Context | the last 30 messages, the recipes, the to-do list, the wishes | `src/turn.ts`, `src/prompt.ts` |
| Spending | a daily cap per copy, by UTC day, in millionths of a dollar (`DAILY_CAP_MICRO`), with an optional dated raise that ends by itself | `src/cap.ts`, `wrangler.jsonc` |
| Photo upload | 7,500,000 bytes for a redrawn JPEG; 100,000,000 for an original | `src/her.ts` |

**The tools** (`src/prompt.ts`, `src/tools.ts`): `save_draft`, `find_recipe`, `prepare_withdrawal`, `prepare_restore`, `note_wish`, `example_recipes`, `propose_look`, `her_memories`. None publishes, takes a published recipe off the site, or keeps a look. Her tap does.

**The data** (`migrations/`, ten of them). Add-only. Every table refuses `DELETE` by trigger, but the door's three.

| Table | Holds |
|---|---|
| `message`, `photo` | what was said, one stored image each; never updated |
| `turn`, `turn_input` | one answer and the messages it took; one turn running at a time (a unique index) |
| `system_prompt`, `call_settings`, `turn_context`, `turn_recipe` | what a call is replayed from |
| `model_call` | one row per API attempt, with its reservation and cost; closed once |
| `recipe`, `recipe_version` | state (`brouillon`, `publiée`, `retirée`), and every version's body; versions never decrease, the address is fixed |
| `card` | a recipe, withdrawal or restore card; only an open one can end |
| `wish`, `look`, `approval` | wishes, proposed looks, single-use button approvals |
| `event` | everything else: taps, alerts, looks kept, wish states, examples, cooked, news read |
| `session`, `access_key` | signed-in phones and key hashes; each revoked once |
| `photo_window` | where the dish is in a photo |
| `souvenir` | her memories; several rows each, the newest is what it is now |
| `comptage`, `adresse`, `passe` | the door's counts, the prints of her addresses, the owner's links; past rows are deleted each night, and none is exported |
| `schema_version` | the applied migrations |

R2 holds `photos/<sha256>.jpg`, `originals/<id>`, the small copies, `videos/…` and `exports/<night>/…`.

**The export.** A cron at 02:00 UTC writes every table but the door's three as JSON lines in parts of about 4 MiB, each recipe as a Markdown file, and the manifest last. Photos are listed, not copied. [tools/pull.py](../tools/pull.py) copies a night into a private repository; `scripts/restore.sh` proves a restore into a database that no Worker reads.

## Commands

Run from the repository's top. First, once and after `package-lock.json` changes: `npm ci --prefix app`.

| Command | What it does | Who runs it |
|---|---|---|
| `sh app/scripts/gate.sh` | the gate: Node tests, generated types, three type-checks, unit tests, browser tests, a dry-run build of both copies. Green, it records the git tree of `app/` | any agent |
| `node --test app/test-node/` | shape, migration, script and pure-code tests | any agent |
| `app/node_modules/.bin/vitest run --root app [file]` | unit tests in the Workers runtime | any agent |
| `app/node_modules/.bin/playwright test --config app/playwright.config.ts` | browser tests | any agent |
| `app/node_modules/.bin/tsc -p app/tsconfig.json` (and `tsconfig.node.json`, `tsconfig.page.json`) | type-check | any agent |
| `sh app/scripts/showcase.sh [--empty \| --waiting \| --photos]` | the site on your own computer with the model's stand-in, a made-up book of recipes and a made-up sign-in; prints the addresses and stays up until Ctrl-C. Reaches nothing, costs nothing. Draws its photos with macOS `sips` when they are missing | any agent |
| `sh app/scripts/deploy.sh test` | deploys the test copy | an agent, after a green gate |
| `sh app/scripts/deploy.sh live <sha> ["rien pour elle"]` | deploys the live site | only on the owner's yes |
| `sh app/scripts/probe.sh test \| live \| <URL>` · `sh app/scripts/turn-test.sh` | read an address · one real, paid turn on the test copy | from a procedure |
| `sh app/scripts/webkit-check.sh` | drives the real test copy in macOS WebKit: the door, three made-up photos, a failed redraw, a photo with no words. One paid model turn. Green, it records the commit. Needs Xcode's `swift` | whoever ran `deploy.sh test` |
| `sh app/scripts/earlier-version.sh <commit>` | whether the site can be put back to that commit: its own tests of the door, the export and « Je l'ai faite » on today's schema. Reaches nothing | any agent |
| `node e2e/door-webkit.mjs`, from `app/` | the door in macOS WebKit against a local Worker, with and without a link. Needs Xcode's `swift` | any agent |
| `sh app/scripts/restore.sh <night> local` | replays a night of the backup into a throwaway local database and reads it back | any agent |
| `sh app/scripts/restore.sh <night> restore` · `sh app/scripts/since.sh <UTC time>` | writes into `tari-db-restore` alone · reads what was written after a time, writes nothing | from a procedure; `restore` on the owner's yes |
| `node app/scripts/video-check.mjs <film.mp4 \| liste.json>` | holds a film, or the bucket's list of films, to the format rules; sends nothing | any agent |
| `node app/scripts/windows.mjs <folder> [<page.html>]` | one page showing each photo of a folder with the window the dish would be seen through; sends nothing | any agent |
| `node app/scripts/drawings.mjs <folder> …` · `node app/scripts/example-pictures.mjs …` | cut the category drawings and the example recipes' pictures from source images | any agent |

**What the gate is sealed against.** Each step runs with an empty `HOME` of its own and no inherited variable, so no login reaches it. No metrics are sent.

**Deploy refusals** (`scripts/deploy.sh`). It refuses uncommitted changes under `app/`, and a tree with no green gate. Live also needs: `HEAD` equal to the commit named, the test copy showing that commit, a green WebKit check for it, and a new « Quoi de neuf ? » line (or the words « rien pour elle »). It then applies the migrations, refuses while a turn runs, deploys, and reads back what is serving. It never rolls back.

**Browser tests** need the made-up photos, drawn once by `sh app/scripts/showcase.sh --photos` (on a Mac; elsewhere see the root `AGENTS.md`), and Chromium: Playwright's own where it installs, otherwise the installed Google Chrome in a fresh profile (`playwright.config.ts`). The viewport is 393 × 852. A second local Worker runs with the demo's setting on. WebKit is not in the gate: her way in carries no cookie there; `webkit-check.sh` covers it against the test copy.

**Wrangler gotcha.** A Wrangler command run from the repository's top with `--outdir` writes under `app/app/`: run the dry-run builds through the gate.

**To deploy your own copy**, fill the placeholders in `wrangler.jsonc` and `scripts/common.sh` (account id, database ids, subdomain, domain). See [procedures/](../procedures/README.md). Some pictures and the example recipes in this public copy are stand-ins; the twelve tests that need the originals are skipped by name ([AGENTS.md](../AGENTS.md)).

## Layout

### Top

| Path | What it holds |
|---|---|
| `package.json`, `package-lock.json` | the pinned dependencies and the exact tree npm installs |
| `wrangler.jsonc` | three blocks: live `tari-kitchen` at its own domain; `env.test` `tari-kitchen-test` on workers.dev, which is also the demo; `env.restore`, never deployed, naming only `tari-db-restore` |
| `tsconfig.json`, `tsconfig.node.json`, `tsconfig.page.json` | type-checks of the Worker and its tests · of what runs in Node · of the page scripts |
| `vitest.config.ts`, `playwright.config.ts` | unit tests in the Workers runtime · browser tests |
| `.gitignore` | packages, Wrangler's local state, secrets files, generated types, test output |
| `migrations/0001_skeleton.sql`, `0002_spine.sql` | the first tables and triggers, then cards, wishes and the replay columns |
| `migrations/0003_door.sql`, `0004_look.sql`, `0005_approved-file.sql` | sign-ins · looks and button approvals · the hash of the file the owner was shown |
| `migrations/0006_told-once.sql`, `0007_photo-window.sql`, `0008_look-home.sql` | one message to the owner per cause · the dish's window · the home a look names |
| `migrations/0009_souvenir.sql`, `0010_comptage.sql` | her memories · the door's counts, addresses and links |

### Entry, door and data

| Path | What it holds |
|---|---|
| `src/index.ts` | the Worker's entry: routes, robots.txt, the www redirect, headers on every response, the cron |
| `src/door.ts` | the code screen at `/porte`, one try, the sign-in |
| `src/door-count.ts`, `src/visitor.ts` | how many codes may be tried, by whom, and what each night forgets · who is asking, as a print |
| `src/door-link.ts` | a day whose tries are spent: the owner is told, and can make a link |
| `src/health.ts` | `/health`, and the whole state under the owner's key |
| `src/data.ts`, `src/recipes.ts` | with `door.ts`, `export.ts` and `small.ts`, the data layer: messages, photos, turns, model calls under the cap, events · recipes, versions, cards, wishes, the to-do list « À compléter », the recipe search of `find_recipe` |
| `src/ids.ts`, `src/jpeg.ts` | ids, hashes, constant-time comparison · the JPEG marker walk that strips the tag blocks |
| `src/env.d.ts`, `src/text.d.ts`, `src/worker-configuration.d.ts` | settings the configuration does not name · `.css` and `.jpg` imports · generated by `wrangler types`, git-ignored |

### The agent

| Path | What it holds |
|---|---|
| `src/turn.ts` | the turn object: one turn at a time, the tool loop and its stops, one clock, retries |
| `src/request.ts` | the one request builder, pure; `RENDER` is the number of its rule; Paris time |
| `src/prompt.ts`, `src/tools.ts` | the system prompt, the tool schemas, a call's settings, the live context · the tools, run |
| `src/model.ts`, `src/kinds.ts` | the Anthropic client, costs and the reservation · which failures pass, which keep her message |
| `src/cap.ts` | the day's spending limit |
| `src/lines.ts`, `src/quantity.ts` | two versions of a recipe compared line by line · what a question under an ingredient or a step names |

### Her section

| Path | What it holds |
|---|---|
| `src/her.ts` | every route under `/cuisine/`, behind the sign-in |
| `src/her-page.ts`, `src/page/cuisine.mjs`, `src/page/voice.mjs`, `src/page/cuisine.css` | the chat page: frame, script, the pure pieces of her box and dictation, styles |
| `src/menu.ts`, `src/page/menu.mjs`, `src/page/menu.css`, `src/menu-clothes.ts` | « Menu » on every page of hers, its panel, its no-script page, its dress on the public pages |
| `src/search.ts`, `src/page/find.mjs`, `src/page/find.css` | search in her recipes and messages: the server's part, the screen, its look |
| `src/memories.ts`, `src/memory-held.ts` | her memories, and the one comparison that says whether a text holds one · what is held back, and where |
| `src/memory-tool.ts`, `src/memories-page.ts` | the tool `her_memories` · « Mes souvenirs » at `/cuisine/souvenirs`, and the line on a recipe's card |
| `src/wish-card.ts`, `src/wishes.ts` | a wish offered on a card and written at her yes · the wish loop, with the external runner's contract in the file's header |
| `src/mended.ts` | the end of a problem or a wish: the owner's routes, then one line in her thread |
| `src/him.ts`, `src/telegram.ts` | the messages that tell the owner what stops her · the Telegram transport and webhook checks |
| `src/agent-page.ts`, `src/agent-words.ts` | « Comment marche mon agent ? » at `/cuisine/mon-agent`, and the lines of « Quoi de neuf ? » |
| `src/news.ts`, `src/news-page.ts` | « Quoi de neuf ? » at `/cuisine/nouveautes` |
| `src/videos.ts`, `src/videos-list.ts`, `src/videos-page.ts`, `src/page/videos.mjs` | « Mes vidéos »: the films, the bucket's list, the page, the player |
| `src/cooked.ts`, `src/cooked-line.ts`, `src/page/cooked.mjs` | « Je l'ai faite »: a visitor's touch, and one line a day in her chat |
| `src/page/photo.mjs`, `src/studio.ts`, `src/pictures/` | the photo help page « Tari Studio », its script and two pictures |
| `src/export.ts` | the nightly export, `last_export`, the owner's export and photo routes |
| `src/apercu.ts` | a read-only preview under the owner's key, on the test copy, for the wish runner's pictures |

### Looks

| Path | What it holds |
|---|---|
| `src/look/index.ts`, `registry.ts`, `variants/` | stylesheet variants: one line each in the registry, one file each; `essai` is the test variant, never drawn on live |
| `src/look/settings.ts`, `propose.ts`, `kept.ts`, `src/dress.ts` | the five settings (theme, title, cover, text size, card style): values and checks, the `propose_look` tool, keep and put back, how they are drawn |
| `src/look/offer.ts`, `home-offer.ts` | a home offered to her once by a release; the constant that names it is empty |
| `src/comptoir.ts`, `src/wearable.ts`, `src/page/comptoir.mjs`, `src/comptoir*.css` | her pages in the living home's dress, applied to the finished page on its way out; `CHAT_LIVING` turns it on |

### The public pages

| Path | What it holds |
|---|---|
| `src/readers.ts`, `src/pages.ts` | the home, a recipe's page, published photos, the missing and fault pages, from published versions only · plain page shells and JSON answers |
| `src/living.ts`, `src/living.css`, `src/page/living.mjs` | the home in use (`vivante`) and a recipe's page under it; its two served files stay within 32 KB together |
| `src/home-row.ts`, `src/page/home-row.mjs`, `src/row-time.ts` | the row of recipes, and the one plain time under a name |
| `src/home-find.ts`, `src/page/home-find.mjs`, `src/page/found-back.mjs` | search on the home, from four published recipes; runs in the browser |
| `src/site-*.css` | stylesheet parts served after `looks/grand/grand.css`: wide windows, recipe page, search, row, top, the travelling photo, the stove view, print |
| `src/page/stove.mjs`, `src/awake.ts`, `src/page/awake.mjs` | ticks and the step in hand while cooking · « Garder l'écran allumé » |
| `src/page/passage.mjs` | the photo that travels to its recipe and back |
| `src/paper.ts`, `src/page/sheets.mjs` | a photographed page of paper, opened full screen |
| `src/drawing.ts`, `src/drawing-files.ts` | a drawing by category for a recipe with no photo |
| `src/window.ts`, `src/window-kept.ts`, `src/png.ts` | where the dish is in a photo: the calculation, when it is made and kept, a small PNG reader |
| `src/small.ts` | the 720 and 1,200 px copies of photos |
| `src/link-preview.ts`, `src/site-picture.ts`, `src/legal.ts`, `src/lost.ts` | link previews · the site's picture · the legal line · pages for an address that leads nowhere |
| `src/install.ts`, `src/icons.ts`, `src/poses.ts`, `src/chef.ts`, `src/cook.ts` | Home Screen icon, manifest and mascot; the pictures are stand-ins here |
| `src/touch.ts`, `src/page/touch.mjs`, `src/touch.css` | every touch is seen at once, and a wait has one sign |
| `src/words.ts`, `src/tie.ts`, `src/invisible.ts` | the fixed French strings, by id · French non-breaking spaces · the characters that show nothing |
| `src/examples/` | example recipes shown until hers fill the site: order, texts, her choices, copy, hide; the public copy holds stand-ins for texts and pictures |
| `src/demo/`, `src/page/demo.mjs` | the demo's one setting, its marks, its icons and its trial film; the test copy only |

### Scripts

| Path | What it holds |
|---|---|
| `scripts/gate.sh`, `deploy.sh`, `probe.sh`, `turn-test.sh` | the gate, the deploy path, reading an address, one paid turn |
| `scripts/common.sh`, `lib.mjs` | the one place for addresses, the pinned Wrangler and the running-turn check · their Node helper |
| `scripts/earlier-version.sh` | an earlier version's own tests on today's schema |
| `scripts/restore.sh`, `since.sh`, `restore.mjs` | proving a restore, what was written after a time, their helper |
| `scripts/webkit-check.sh`, `webkit-check.swift`, `webkit-fixtures/` | the WebKit check, its runner, three made-up photos |
| `scripts/showcase.sh` | starts `e2e/showcase.mjs` sealed |
| `scripts/video-check.mjs`, `windows.mjs`, `drawings.mjs`, `example-pictures.mjs` | the film check · the owner's look at dish windows · cutting drawings and example pictures |

### Tests

1,234 unit tests in 95 files, 242 Node tests in 29 files and 474 browser tests in 51 files. All data is made up.

| Path | What it holds |
|---|---|
| `test/setup.ts`, `stub-model.ts`, `stub-telegram.ts`, `helpers.ts`, `wish-helpers.ts`, `apple-jpeg.ts`, `env.d.ts` | migrations, every outbound fetch refused, the strict stubs, shared fixtures, a JPEG as Apple's encoder writes it |
| `test/turn*.test.ts`, `replay.test.ts`, `tools.test.ts`, `problem.test.ts` | turns and each failure, the guard, the caps · a call rebuilt byte for byte · the tools · a reported problem |
| `test/door*.test.ts`, `triggers.test.ts`, `units.test.ts`, `health.test.ts` | the door: its limits, twenty tries at once, the owner's link, what a night forgets · the triggers · JPEG scan, costs, ids · `/health` and the owner's state page |
| `test/memor*.test.ts` | her memories: kept, compared, the tool, the page, what the agent and the owner are told · `memories-leak.test.ts` looks for one at every address |
| `test/schema-10.test.ts` | the last migration changes nothing built before it |
| `test/her*.test.ts`, `thread*.test.ts`, `long-*.test.ts`, `taps.test.ts`, `takeoff.test.ts`, `search.test.ts`, `menu*.test.ts`, `welcome*.test.ts`, `speak.test.ts` | her section: page, thread reads and races, long chats, card taps, search, menu, the opening lines |
| `test/photos.test.ts`, `photo-out.test.ts`, `photo-page.test.ts`, `small.test.ts`, `window.test.ts`, `paper.test.ts`, `drawing.test.ts`, `cover.test.ts` | photos and what is drawn from them |
| `test/wish*.test.ts`, `mended.test.ts`, `him.test.ts`, `telegram.test.ts`, `look-settings.test.ts`, `settings.test.ts` | wishes, the loop, the owner's taps, messages to the owner, looks |
| `test/readers.test.ts`, `home*.test.ts`, `living*.test.ts`, `comptoir*.test.ts`, `link-preview.test.ts`, `lost.test.ts`, `legal.test.ts`, `install.test.ts`, `site-picture.test.ts`, `swift.test.ts` | the public pages and both dresses · round trips to the database counted |
| `test/export.test.ts`, `videos*.test.ts`, `news.test.ts`, `cooked.test.ts`, `agent-page.test.ts`, `avis.test.ts`, `demo*.test.ts` | the export and a replay from it · the other features |
| `test-node/router.ts`, `router.test.ts` | every address the router answers, read from its source, for the leak test |
| `test-node/shape.test.ts`, `migrations.test.ts`, `sql.ts`, `scripts.test.ts` | the configuration and module rules · the migrations are add-only · the scripts against local fakes |
| `test-node/prompt.test.ts`, `words.test.ts` | not published, because they read the private design: French quoted in the prompt and in `words.ts` is held to it letter for letter |
| `test-node/export-scripts.test.ts`, `baseline.test.ts` | not published, because they run the private copies of [tools/](../tools/README.md): restore, pull and the demo's baseline against local stand-ins |
| `test-node/*.test.ts` (the rest) | the pure pieces: search and its folding, lines, quantities, row times, windows, dictation, touch, print, looks, photo out on Node's SQLite |
| `e2e/serve.mjs`, `model-stub.mjs`, `fixtures.mjs`, `living-site.mjs`, `box-fits.mjs` | the local Worker, the model stub, made-up keys, the living home drawn with no server, the box's layout table |
| `e2e/her.spec.ts`, `box*.spec.ts`, `cards.spec.ts`, `race.spec.ts`, `steady.spec.ts`, `long-chat.spec.ts`, `find.spec.ts`, `todo.spec.ts`, `touch*.spec.ts`, `wish*.spec.ts`, `menu*.spec.ts` | her chat in a browser |
| `e2e/site.spec.ts`, `same-home.spec.ts`, `living.spec.ts`, `home-top.spec.ts`, `print.spec.ts`, `size.spec.ts`, `zz-*.spec.ts` | the public pages; the `zz-` files run last |
| `e2e/*.spec.ts` (the rest) | one file per feature: door, memories, photo out, photo page, videos, news, cooked, demo, dress, agent page, alignments, the iOS case (`iphone.spec.ts`) |
| `e2e/showcase.mjs`, `showcase-photos/` | the showcase and its photo folder |
| `e2e/search-measure.mjs`, `swift-measure.*`, `thread-measure.*` | measurements run by hand, never by the gate: a search at 1,000 and 10,000 messages; waits on a slowed line in macOS WebKit |

### looks/

Not the app: the candidate looks and their screenshot tool, plus `grand/grand.css`, which the app imports and serves as it is. See [looks/README.md](looks/README.md).

## Dependencies

Pinned exactly; `package-lock.json` pins the rest. Node 24 or later.

| Package | Version | Licence | Why this one |
|---|---|---|---|
| `@anthropic-ai/sdk` | 1.1.0 | Apache-2.0 | the official SDK; the one runtime dependency |
| `wrangler` | 4.176.1 | MIT OR Apache-2.0 | one version for local runs and deploys |
| `@cloudflare/vitest-plugin` | 1.13.1 | MIT | on the same local runtime as that Wrangler |
| `vitest` | 4.1.12 | MIT | unit tests |
| `@playwright/test`, `playwright-core` | 1.64.1 | Apache-2.0 | `playwright-core` pinned so the accessibility check uses the runner's copy |
| `@axe-core/playwright` | 4.14.1 | MPL-2.0 | accessibility check, tests only |
| `typescript` | 7.0.2 | Apache-2.0 | type-checks; there is no build step for the app |
| `@types/node` | 24.19.2 | MIT | for what runs in Node |

`scripts/windows.mjs` and the example pictures' windows use `sharp`, which Wrangler's local Images binding already brings. The Worker holds none of it.

## Choices in code

Choices the design left open, with their reasons, by subject. A later choice replaces an earlier one, and only the one in force is kept.

### Gate, deploy and configuration

| Choice | Why |
|---|---|
| Every local step runs sealed; the gate's own Wrangler calls are `types` and `deploy --dry-run`, a shape test holding it | with `secrets.required` declared, a local Wrangler run with no `.dev.vars` reads the key and the variables from the process's environment too |
| The gate records the tree of `app/` as it is on disk, through an index of its own, in `tari-gate.log` in the common git folder; deploy wants `app/` clean and `HEAD:app` recorded | a gate run before the commit counts once the same files are committed |
| « The tree is clean » means `app/` is clean | what deploys is `app/`; notes elsewhere move meanwhile |
| The full 40-character commit goes in `DEPLOY_COMMIT` and in the message `test-<sha>` or `live-<sha>` | one version, never two, for a rollback by name |
| Addresses, the pinned Wrangler and the turn check are written once in `scripts/common.sh`, the parsing in `scripts/lib.mjs` | one source |
| Deploy drops `CLOUDFLARE_ENV` | Wrangler reads it when `--env` is absent, so a caller's environment could choose a block |
| `compatibility_date` with no compatibility flag; `send_metrics` false | the SDK needs none |
| `TARI_ENV` (`live` or `test`) and the cap's settings are per block | `/health`'s `env`, the daily caps |
| `deploy.sh live` refuses, before any Wrangler call, a release whose first « Quoi de neuf ? » line is one live already shows, or has none; live's side is read by git at the commit its `/health` shows. « rien pour elle », exactly, skips the comparison | a date cannot tell a new line from an old one, live's commit can; a repair made while the site is down has nothing new to say and must not wait |
| The migration test allows one data statement, word for word: the fill of `turn_recipe` from `recipe_version.turn_id` | any other `INSERT` in a migration is refused |

### Data model

| Choice | Why |
|---|---|
| No `CHECK` on any list of words; a partial unique index allows one turn `en cours` | a `CHECK` cannot change without rebuilding its table, which add-only forbids |
| Columns beside the design's: a photo's type; a call's model, error kind, status, close time and four token counts | each attempt is kept whole |
| A line the server writes once (`err.chat` for a turn, `err.photo.kind` for a photo) takes an id derived from what it answers | `INSERT OR IGNORE` makes a second writer write nothing |
| A turn opens only while a message waits untaken | a message sent again never makes a second paid answer |
| Failure kinds are English codes beside the design's French causes | the design names only some causes |
| A message whose id already holds other words or other photos is refused with 409; the page counts it sent only when the thread holds its id and its words | two pages open on one draft send under one id, and the second was told « stored » for words that were nowhere |

### Photos

| Choice | Why |
|---|---|
| The server strips a JPEG's tag blocks and does not refuse the file; APP2, the colour profile, is kept although it lies among the stripped ones | a unit test caught the first version dropping it |
| An upload carries the id of the message it belongs to | the page makes both ids, and the photo is stored first |
| A redrawn photo is read whole up to 7.5 MB; an original is streamed to the bucket, hashed on the way, up to 100 MB | under the API's 10 MB in base64; originals can be large |
| The page redraws at JPEG quality 0.92, then 0.8 above 5 MB; it reads a photo by three ways in turn and writes it by two, and a `photo` event says which | a failure had no cause shown, so the way taken is recorded |
| A small copy that fails is not retried for an hour by that Worker instance; a reader waits 5 s at most; after such a wait the instance makes no copy for 10 minutes; one `petite photo` event an hour | strangers read these pages: a photo always refused must cost neither a call nor a row at each read |
| Past the Images service's quota the large photo is served in the small one's place | a refused copy must never leave a hole |
| A published photo is `private, max-age=86400`; a refused one is `no-store`. A withdrawn recipe's photo is refused at once, but a phone that showed it may keep it a day | pages were slow when every photo was asked again; an id never changes its picture |
| A tile's `srcset` `sizes` says which file to take, not the tile's width; the large one for windows of 532–699 and 808–1,099 px | a dense screen would otherwise take the large file for a small tile |
| A recipe's photos say `(max-width: 480px) 400px, 100vw` | the 1,200 px copy on every phone whatever its pixel density; on one made-up recipe 727 KB became 206 KB |
| The viewer shows the small copy first only where it already fills the screen; if the large one never comes, the small one stays | nothing grows under the eyes, and never a broken picture |
| A photo not there when a page is left keeps its size as padding with nothing drawn, and is asked again when the page shows | WebKit gives up photos in flight at a touch and draws a « ? » in each |
| A failed small photo is asked once for its large address | a page left open across a rollback to a version with no small addresses |
| The dish's window is computed from the small copy if the bucket has it, else from the large one, on a 160 px image blurred a little | making a copy there would write a second failure event; the figures were set on blurred images |
| Window points are asked raw from the Images binding and otherwise read from a PNG by `src/png.ts` | Wrangler's local binding refuses raw (error 9520); the real service has not been tried |

### A photo taken out of the chat

| Choice | Why |
|---|---|
| A photo is out when the last of its two events is `photo retirée`; the thread's events carry `from: "thread"`, written by the server alone, and every read asks one SQL set, `PHOTOS_OUT` | the « × » on a chosen photo already writes an event of that name |
| Any running turn blocks a removal; the page asks again every 2 s | a turn can attach any photo by its id |
| In a message being answered, a photo not sent as an image leaves no mark, and a message left with no words and no photo is not sent; older lines keep `[photo <id>]`; `save_draft` refuses it in its usual words | no new word for the model, and a replay stays exact (`RENDER` 5) |
| `/o/<key>/photo/<id>` still serves a photo that is out | a night exported before the removal lists it, and that night's pull must end whole |
| What « Remettre » may not do and what the site may show are one SQL set, `PHOTOS_ONLINE`; a missing file gives the same answer, `resend` | two copies of the rule could part, and a photo would reach the site without « Publier » |
| « Retirer cette photo » is kept on the phone with its time by the site's clock, asked again at the next opening, retried every 20 s during an outage | only the site knows whether the photo was put back on another phone since |
| An unanswered removal is forgotten only 500 ms later | a closing page cuts its request before it knows it is closing |
| The large photo closes when the site has answered or cannot be reached, never at the touch; both addresses are then asked past the phone's cache | the browser had been told to keep both copies for a year |
| The large photo that can be removed has a frame of its own | in WebKit its 100 % height was measured on both grid rows, and a tall photo covered the words |
| An older version brought back may name a removed photo: the next `save_draft` leaves it off and says nothing | refused, the recipe could not be corrected; the version stays as written |

### The turn and the model

| Choice | Why |
|---|---|
| The request is built from rows read back after they are written, in the loop as in a replay; photo bytes are cached for the run | one function for both |
| `model_call.message_ids` names every message sent; which ones are answered is read from `turn_input` | the request rebuilds from rows with no further column |
| The reservation counts the input from above: the request's JSON bytes less the images' base64, plus each image in 28 px patches, at the cache-write price, plus all of `max_tokens` at the output price | nothing is tokenised before the call |
| A cut connection or a timeout is never retried and counts at its reservation; a refused request counts nothing | it may still be charged |
| A used-up credit is matched by `billing_error` or its message at any 4xx | its status is not established |
| The SDK's base URL is always passed: Anthropic's, or a loopback one for browser tests; its fetch is replaced in unit tests only | the SDK never reads an address from the environment |
| With under 20 s left, the turn ends failed with kind `timeout` | the passing kind it would have ended on |
| One stuck-turn rule, applied by every reader of a turn, and no watchdog alarm | one place to get it right; the export is one of those readers |
| One run per turn: a message that arrived meanwhile gets a new turn, opened in the batch that ends this one | nothing of a turn is held in the object's memory |
| The reminder of an unpublished change is read before the turn ends and written with the reply; if the database refuses it, the turn ends without it | a page reading between two writes showed the line late, and a reply must not depend on it |
| The model reads an old four-line welcome as stored, while the page draws three lines | nothing kept is rewritten |

### Recipes, tools and cards

| Choice | Why |
|---|---|
| `prepare_restore` says what its card leaves out, and how to end the reply, when an older version would drop a change never published, but not when the version online is the one asked for | her tap makes the older version the newest, and the change would leave the to-do list silently |
| The differences told to the agent pair each line with one other only: same line, then same thing with another figure, then a longer line. Capitals, order and doubt marks are no difference; past eight, the heading says « 8 of N » | two sugars must not both match the first new one |
| A step's quoted piece is not cut at the full stop of « c. », « cuil. », « env. » or « th. »; none is made when no figure precedes the mark or a bracket would be split | a piece naming another figure would settle the wrong one |
| « 1 h 30 à 180 °C » is two figures, « 1 h à 1 h 30 » and « 2 min 30 » one; digits stuck to a letter (« T55 ») are none | the ways a step is written |
| The step's question button is its own field on the card (`doubtStep`), and messages kept with a recipe are no longer read for « (à vérifier) » | an old page would draw it under an ingredient; a copied mark could never be settled |
| « Publier » on an unreadable version writes the alert itself; an alert naming a card is counted by the card alone | the page reports the same tap, and the owner must be told once |
| « Poser une question » on a recipe takes the road of « Corriger » with `question: true`: the next message is told to the agent as a question, nothing to change unless asked | no migration, and no second cross or end state |
| « Corriger cette recette » waits for a message that has not left, then asks by itself, once; not if she has moved on or that message is refused | the older message went under the recipe just opened |
| A line of « Corriger » that a later message follows is told as past | a page holding only the thread's end took an old question for a pending one |
| The word « carnet » appears in nothing she reads and nothing the agent is given to say | one name for one thing; a test holds it |
| An old welcome stored in older words is shown in today's | the rows and what the model is sent do not change |

### Sending, offline and drafts

| Choice | Why |
|---|---|
| A failed send is retried at the next tap, on return, when the connection returns and every 20 s while the page shows | the offline line promises it will be sent |
| Which « Pas de connexion » shows is chosen in one place, by what waits: a photo, else a message, else nothing | the page promised to send words that had not been written |
| A photo on its way when the page closes is noted in the draft, never its bytes; the next opening says it did not arrive | the file is the page's alone and `localStorage` holds little |
| A refused message gives its photos back, under new ids, as many as there is room for; a photo whose file cannot be read three times running is let go | the send button stayed grey over her words for ever |
| A failing photo lets the next ones go and is retried next round; a hanging upload is not cut | one stuck photo kept every ring turning |
| The minute of photo failures leaves out hidden time; failed reads count only 10 s apart; « lost » counts as read after 4 s on an opened page | several signals of one return are one try |
| A draft of words alone has its message's id; an emptied box, or a send when other words wait under that id, gives it up | two pages sending one draft stored it twice |
| « Photo » touched with nothing chosen is its own event, `photo sans choix` (`cancel` or `empty`), not a `tap` | a tap is reported to the owner as the last button before a fault |

### Reading her thread

| Choice | Why |
|---|---|
| Three round trips plus the sign-in: what must be written first, the running turn alone, then everything in one batch, not in parallel | it was seventeen in sequence; one batch is one moment of the database, so a reply is never read without its card, and D1 allows six connections per request |
| Photo windows are asked in a further batch for every photo; if refused, the thread is read again without them | four trips, dressed or not; the thread opens whatever happens to windows |
| Where an answer of the thread begins is computed once, in the first batch | once per statement would be seven times the work |
| A page says it can hold part of the thread with `part=1`; a read without it gets the whole thread | a page open across a release would replace all it holds with the last forty |
| Before drawing, the page checks whether the view moved since the last look | the browser reports a scroll one frame late, and an answer drawn in between pulled the view back to the end |
| A problem's end is read in the first batch; refused, the batch is made again without it. The line waits while the last message is hers, or after a failed answer until a turn ends well | no extra trip, and the chat opens whatever happens |

### Search

| Choice | Why |
|---|---|
| An elided word (« l' », « d' », « qu' ») is dropped from the query; another single letter must be present but is not marked; only the typed part of a word is marked; a draft set aside is `aside`, not `withdrawn` | the simplest useful reading |
| Recipes are ordered by how far one must read to have met every word; a query string on the address is refused; more than eight words finds nothing | words never go in a URL |
| A line under the field is always kept for « Recherche en cours… »; a touch on a recipe puts `#recherche`, never the word, on the address | nothing moves under the finger, and the browser's back finds the results |
| The `recherche` event is recorded when a row is opened or the word is left, not at each answer | one search, one event |
| On the public home, search shows from four published recipes; the word lives in the tab's history entry | the browser emptied the field on coming back |
| The home's search compares by ear at every query, needs three letters heard, keeps the « h » of « ch », « ph », « sh » and a leading one; two slips are forgiven only against a whole word | where the design is silent |
| The home's search script is written into the page, and a row carries its ingredients in one attribute | under four recipes the page holds none of it |

### Layout of her page

| Choice | Why |
|---|---|
| Her box takes as many lines as the visible height leaves, measured at each change, with a `ResizeObserver` for what has no event | the thread gives way before her words |
| Where two lines do not fit: the blanks close, then the buttons shrink (62 to 50 px), the title drops to 16 px, and « Cinq photos, c'est le maximum. » gives its place; the question above the box gives way only under a fault | at 320 px in the largest letters not one line fitted |
| Under 360 px wide, chosen photos are 48 px, 3 px apart | the fifth and its cross fell off a 320 px screen |
| The box stays as close as it stood empty while its surroundings are unchanged | the speaking hint leaves at the first letter and the text jumped 14 px |
| « À compléter » and the keyboard never show together: the rows end where the box begins, and a focused box closes the list | at 320 × 568 no height holds all |
| With the keyboard up, an unanswered wish card at the thread's end takes the room of the speaking hint and gives up its foot's padding | its three buttons must show |
| After a failed tap the button is put back in place twice | « Aller en bas » left during the move and gave its strip back to the thread |
| « Elle est prête » redraws its card when it comes above the box, not when it goes | the button would be replaced under the finger |
| A « Publier » block hidden by the bar is put 8 px under it, once, without movement, if « Voir sur ton site » is then whole | it must be seen |
| With the dot on « Menu » at 381–480 px in the largest letters and search open, the dot takes no width | the search's name stays on one line |

### Cards, menus and small features

| Choice | Why |
|---|---|
| A wish card is made of events alone (`souhait proposé`, `souhait répondu`); its state is worked out at each read | two taps, or a tap and a word, meet on one id; nothing is deleted on no |
| When a yes or no in words counts is one piece of SQL (`SPOKEN`), read by the server, the agent's context and the question an old page reads | what the agent is told and what the server accepts cannot differ |
| An older card offered again keeps its line, first words and message | « yes, note it » is not a wish |
| A wish's end is a state among the runner's (`souhait réglé`) | every reader of that state already handles it |
| `fait` needs the commit the copy serves, as « arranged » does, and a sentence of 200 characters saying where | it is said only once it is on the site |
| In « Mes souhaits » a tap goes to `?ouvert=<id>#w-<id>`; a wish with no short line shows its words as the line | the design gives the address and the groups only |
| « Je l'ai faite » ships on; `COOKED` « non » turns it off; its question is in the first trip of the thread read, dropped first if refused | a switch left off is a feature nobody has |
| A visitor's recipe page is `private, no-cache`; the touch takes no query or body; today's touches are looked for among the last twelve | rows read stay constant as the years pass |
| The « new » dot is a mark the router fills after one read | no page waits an extra read |
| The films' news line keeps one entry per film | a film removed lights no dot |
| The « Mes vidéos » menu row is put in by the router at a mark | whether there is a film depends on the copy |
| On paper a recipe has its own stylesheet, all inside `@media print`: first photo 90 mm tall at most, no category, 15 mm margins | easy to revert |
| A link stays pressed 20 s at most; a link to another site is not held; the pressed ground is one `!important` rule | no browser says a page will never come |
| The next page is not fetched when a finger lands | a finger lands to scroll too: it would count visits nobody made, or hide ones made |
| No « Garder l'écran allumé » from a Home Screen icon below iOS 18.4 | WebKit bug 254545; not tried on such a device |
| A page of paper's rules and script go in the head of the recipe that has one, and it opens in the browser's `<dialog>` | every other page stays the same to the byte |

### Looks and settings

| Choice | Why |
|---|---|
| Settings' values are code names; the first of each is the look as built, and `creme` is the first theme | one list |
| A proposed look is the event `look proposé`, not a `card` row; its state is read from events | a card needs a recipe and a version |
| `propose_look` takes all settings at once, each required and nullable; a proposal changes the look kept, never another open proposal; one wrong value refuses the call; the same settings in a turn are one look | « bigger » then « red » before a tap shows both |
| A look kept once is never folded by a later proposal | keep, put back, keep again must work |
| A title is trimmed, spaces collapsed, counted in characters; `<`, `>`, control characters and line breaks refused; `&` kept and escaped; a cover needs a dish photo, never a paper page | plain text, and no empty cover |
| Her dressed pages are the finished pages rewritten on the way out; dress-only script lines start `/*comptoir*/` and are removed where it is not worn | off, the pages are the previous ones to the byte; no second page to keep |
| `CHAT_LIVING` and `SITE_HOME` are constants, the same for live and demo; `LOCAL_CHAT_LIVING` counts only beside `LOCAL_PLAIN_HTTP` | what is seen on the demo is what live gets |
| A dressed card is drawn after every part is found; a throw is caught, reported once per opening, and the card drawn undressed | the dress must never cost a card, a photo or « Publier » |
| `page/comptoir.mjs` is a file of its own | if it did not arrive, the chat script would not start: the same risk as the other modules, accepted |
| The dressed sheet is served without spaces around `{`, `}` and `;`, never inside quotes or `url()` | it was 64 bytes over its limit |
| The first opening is said by the server when the thread has no message and no card; the welcome goes with what the copy may wear, not the look kept | a thread is written once, a look changes |
| Only a recipe's card has a lit button; a paper page's lines are read after the quantities | one primary action |
| The « Bravo ! » dish is set down by script once per card | a CSS animation would replay at each redraw |
| The answer to « Je garde » says whether a colour of hers is now on the site | keeping « crème » over « crème » left the frame in another colour |
| The panel on the public pages takes the dress's own rules by selector, `.comptoir` written `:root` | one source, without dressing the bar |
| A look's home offered once is not offered in the first seven days after the first message; tests fill the constant through `offerForTests` | the design gives no figure |

### The public pages and the living home

| Choice | Why |
|---|---|
| The living home keeps the site's page, search, rows and classes and lays its sheet over them | search, print, variants and taps need no second version |
| A heading outside the nine drawn takes one of five grounds by its letters | she may write others |
| Under a plate that is not the newest, its heading stands where « Dernière recette » does | as in the previous row |
| On a recipe's page the first photo is seen through its window by clip and scale | nothing is asked twice |
| Photo holding, heading reopening and full-photo opening are short scripts in the page | the script file may come late or never, and the page must hold without it |
| A recipe's page under it is the one `readers.ts` draws, cut in three and put round one element; if that page changes shape, today's page stands and an event says so | one page to keep |
| The recipe's end is wrapped round what is already drawn | « Partager » and its script are unchanged |
| The travelling plate keeps its corners, and the row is in place before first drawing; nothing is drawn before the page is read (`rel="expect"`) | frame by frame, the dish name showed through, and there was no place to land |
| The two files are served without comments and held to 32 KB as served | comments weigh about 6 KB |
| The home's search script is untouched; the living script remembers and restores the scroll position | the older home stays the same to the byte |
| The ground behind the page starts in the top's colour and turns to the site's past the first screen | a pull shows the body's ground |
| The search box scrolls with the page for every reader and keeps its orange during a search | one page for everybody |
| Row photos after the first are `loading="lazy"`, then a clear dot until within 100 px | without script all still show; on a phone only two are asked at opening |
| The row's card under 360 px is `100vw - 108px`; a single big photo zooms in a frame and has no time | the ruling's figures |
| A tab's error page wears the site's dress; a recipe's address follows the kept look | no read added to a page anyone can ask for |
| Link preview tags are added by the recipe route, and by the router elsewhere with the site name alone and no `og:url`; the picture's size is computed, not read | one place decides, and a new private page shows nothing |
| `robots.txt` names two link-preview crawlers; `/cuisine` and `/porte` stay closed to them | so a sent link draws its picture |
| The legal line is wrapped round a finished home, outside `<main>` | no home or sheet changes, and search hides it |
| A visit's row is written behind the answer, tried twice, conditional | nobody waits for a count |
| A drawing whose file is missing gives the letter; one that fails on the phone puts the letter back | never an empty square |
| Drawings are base64 in one file, chosen by words of the title and category, each also with a final « s » or « x » | no bundler rule; an unknown word gives the letter |
| The mascot pictures are base64 modules served under an address holding their content's hash | cached once per phone |

### Example recipes

| Choice | Why |
|---|---|
| The pictures are in the code, 1,000 px for a page and 720 for the home | no bucket, binding or migration; a Worker may be 64 MiB |
| A copy names its example in its own body; choices are events of kind `exemple` | nothing deleted or rewritten |
| Examples are on until an event `aucun`; `tous` takes it back; `back` with an id restores one, without one all | older `on`/`off` events stay and are no longer read |
| An example copied twice gives the standing copy; a copy by touch has no turn, its version is `made_by` « tap », and line and card are written in one batch | a double tap or two phones make one recipe |
| The two buttons are forms answered by 303, or calls answered by JSON; an unknown origin, `null` included, is refused | they work before any script |
| Under four recipes a dish on a plate is not listed again; paper prints every plate | nothing drawn twice on a small home |
| The switch posts to its own page, only from the site's origin | works with no script |
| On the demo the count that rules examples is zero | its book is full, and the empty-home page must still work |

### Videos

| Choice | Why |
|---|---|
| The bucket's `videos/liste.json` (64,000 bytes at most) is read with one listing of `videos/`; a film missing or of another size is not listed | two reads whatever the list says; no page names a missing film |
| If the list does not answer in 1 s, the last one read stands (else the code's films), asked again after a minute; an unknown hash is looked up once more | a removed film must not come back |
| A row marked « hors » needs only its hash | a false film goes even with a mistyped title |
| Byte ranges are computed from the listed size; a file of another size is not served | every range an iOS browser asks follows one tested rule |
| A film's picture has the film's address ending `.jpg`, behind the sign-in, cached a day | |
| A failed film is reloaded as opened; a 15 s stall shows the line too | the same button must answer « Réessaie » |
| The check refuses a film if one frame in a hundred is faster than 30 a second, or with any metadata but the encoder's name | a screen recording with still moments is few frames on average; an allow-list cannot miss a new tag |

### Wishes and the wish loop

| Choice | Why |
|---|---|
| The runner has two routes, CLAIM and one RESULT whose JSON names `ready`, `failed` or `live`; six pictures travel as base64 | a Python runner needs no multipart writer |
| A wish's states are event kinds (`souhait pris`, `montré`, `approuvé`, `refusé`, `abandonné`, `en ligne`) | each step is a fact |
| A button's data is `ok:`, `non:` or `retour:` and a 128-bit token | Telegram allows 64 bytes; of two presses one finds the row used |
| `WISH_TAP_IS_GO` counts only when exactly `oui`, is in no configuration block, and a shape test keeps it out | an approval alone must not deploy |
| With no bot, CLAIM hands out nothing | a wish taken with no way to show it would be lost |
| A result's state is written before Telegram is called and written back if the call fails; a button works only for the newest showing | two reports at once sent two albums |
| Sizes, 413 beyond: result body 13,000,000 bytes, a picture 2,000,000 base64 characters, `stage` 200, `tried` 4,000, `note` 2,000; pictures PNG or JPEG by their first bytes | a pasted log must not be stored whole |
| The runner's check is two paths and one registry line against the live commit, with the gate's existing tests | a wish changes a stylesheet, nothing else |
| After a press is answered, a used or expired message loses its buttons; one this copy does not know is left alone | a dead button looked alive; the bot serves both copies |

### Telling the owner

| Choice | Why |
|---|---|
| `TELL_HIM` is « oui » on live and « problème » on the test copy; a message says « live » only where `TARI_ENV` is live | the owner can see one arrive from the demo, and none passes for live's |
| A problem is a kind of `note_wish`; it is sent as the turn ends and retried by the turn object's alarm, one message in five minutes at most | her page may be closed |
| It quotes what she wrote, 200 characters at most, with no link preview; `QUOTE_HER` false leaves the words out | the owner acts on it |
| The noted words are searched in her messages by letters and digits, as whole words, accents counted, « œ » as « oe »; not found, the message itself is quoted | the model adds punctuation to dictated words; without whole words « lent » matches « excellent » |
| A refused message or photo and a missing key are reported too; « she was told you are being told » only when the answer ended well and holds that sentence | after a failed answer the sentence was false |

### Export, restore and pull

| Choice | Why |
|---|---|
| `src/export.ts` is a third data module and checks the owner's key itself | it reads every table by name |
| The night is the UTC date of the cron's time; one run owns it, begun by a conditional write of `started.json` | two runs could write a manifest that did not match its files |
| Tables are those the database lists, less SQLite's, D1's and Wrangler's; rows in `rowid` order, 200 a query; parts closed at 4 MiB | a new table is exported with no change, and none is held whole in memory |
| The manifest's photo entries carry id and size; one stored under two ids is listed once | the pull fetches by id |
| `last_export` is read from the newest `export` event | no bucket listing |
| `/o/` answers `GET` for the export; anything else is a 404 that writes nothing | a wrong key leaves no trace to fill the database with |
| `restore.sh` takes `restore` or `local`; `live` is refused as not built, as is a restore block holding another copy's database id | a restore into live is not written until needed |
| Restore reads tables back in pages of 200, one statement per command, and the target must end at the export's schema | one `UNION` of every table was refused by the local database |
| Rows are compared as JSON with their exported line; `schema_version` by number | the manifest hashes files, the line is the row's record |
| The backup folder is one line of `backup.path`; inside or around the repository it is refused; the pull commits and pushes itself | the backup never enters the code's tree, and the remote is checked private before each push |
| An original past 45,000,000 bytes is marked `not_in_commit` | under the Git host's refusal; that limit is not cited in the research |
| `restore.sh local` keeps its database in a temporary folder it removes | no copy of real rows is left behind |
| An unreadable recipe is written as stored, fenced, with an alert; a failed freeze is an alert | one row must never cost every night |

### The demo

| Choice | Why |
|---|---|
| `DEMO` and `BOT_CALLS` are lines of `env.test` alone, with no declared type; `DEMO` counts only where `TARI_ENV` is `test` | live's code must not lean on them, and set on live by mistake it changes nothing |
| The demo's second fixed line is asked by the demo's own script, not carried in the thread read | the thread read is live's too |
| A claim on the demo must name its wish | a runner not told of it takes nothing |
| A baseline is a Time Travel bookmark and each table's row count; « since » is the rows past the count; a sign-in revoked since is revoked again | no row is ever deleted, so counts are exact |
| `/accueil-vide`, on the demo and signed in only, shows the home with no recipe | the empty state can be seen although the demo is full |
