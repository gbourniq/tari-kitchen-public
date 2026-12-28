# Start here — the engineering of Tari Kitchen, for an agent reading it cold

You have this repository and nothing else: no access to the private repository it comes from and none to its author.
This file says what the system is, where each engineering question is answered, how to run the tests, and what was
left out on purpose, so that a gap you meet is one you can name.

## What it is

A recipe website with **a chat as its only editor**. One home cook, called « Chef Tari » in her chat, adds and corrects
her recipes by sending a photo and saying a few words. The chat (Claude, through the Messages API) drafts a recipe
card. Only her touch on « Publier » puts a version on the site, which anyone reads with no login. Nobody fills a form,
and nothing she sends is ever deleted.

- **Runtime:** one Cloudflare Worker (TypeScript), a D1 database, an R2 bucket and one Durable Object (`TurnObject`).
  Two copies run from one configuration file, `app/wrangler.jsonc`: live, and a test copy that is also the demo.
- **Model:** `claude-opus-5-6` through the official SDK, in a hand-written tool loop (`app/src/turn.ts`) under a daily
  spending limit (`app/src/cap.ts`).
- **Language:** everything she or a reader sees is French. Explanations are in English.
- **Who builds it:** AI agents in fixed roles, from a written design, under a contract. The owner decides. `process/`
  shows how.

**The code is what runs.** The documents describe release 7 and are mended by hand at a release; the code is mirrored
each day. Where the two disagree, the code is right.

## The map

| Path | What it holds |
|---|---|
| `README.md` | the front page, for people |
| `app/` | the code: `src/` the Worker and its pages, `migrations/` the schema, `test/` `test-node/` `e2e/` the tests, `scripts/` the gate and the deploy path, `looks/` the candidate visual styles. `app/README.md`: its layout, its commands, and the choices made in code |
| `design/` | `product.md` · `architecture.md` · `decisions.md` · `conversation.md` · `look.md` ([README](design/README.md)) |
| `research/` | the outside facts the design rests on, each with its official page and the day it was read |
| `procedures/run-your-own.md` | from an empty Cloudflare account to a live site, then deploys, rollback, backup, restore |
| `process/` | how agents build it: the contract, the roles, the agents' and skills' definitions, how it is tested, the lessons |
| `tools/` | the project's own Python tools around the app: the backup's pull, the paid trials, the demo's baseline, the films |
| `EDITION.md` | the day the research files were taken from |

## Where each engineering question is answered

| Question | Open |
|---|---|
| What the product promises, and what must never happen | `design/product.md`, « Principles », « What must never happen » |
| The pieces, their names, the three configuration blocks | `design/architecture.md` §2; `app/wrangler.jsonc` |
| Routes and who may open each; sign-in and sessions | `design/architecture.md` §3, §4; `app/src/index.ts`, `app/src/her.ts`, `app/src/door.ts`, `app/src/door-count.ts` |
| What she keeps for herself, and what stops it leaving | `design/architecture.md` §11; `app/src/memories.ts`, `app/src/memory-held.ts`; `app/test/memories-leak.test.ts` |
| The data model, what is append-only, what enforces it | `design/architecture.md` §5; `app/migrations/`; `app/test/triggers.test.ts` |
| One chat turn from end to end: what is written when, one answer at a time, a phone locked in the middle, a cut turn | `design/architecture.md` §6; `app/src/turn.ts` |
| A photo from choice to storage; location and camera data removed; small copies | `design/architecture.md` §7; `app/src/jpeg.ts`, `app/src/small.ts`; `app/test/photos.test.ts` |
| The tools, the prompt, what is sent each turn, replaying a call | `design/architecture.md` §8; `app/src/tools.ts`, `app/src/prompt.ts`, `app/src/request.ts` |
| Spending: the reservation before each call, the daily limits | `design/architecture.md` §9; `app/src/cap.ts`, `PRICE` in `app/src/model.ts` |
| A change of look by asking; a wish that a coding agent builds | `design/product.md`, « Wishes »; `design/look.md` §14; `app/src/wishes.ts`, `app/src/look/` |
| The nightly export, the backup, a restore proven on an empty database | `design/architecture.md` §13; `app/src/export.ts`, `app/scripts/restore.sh`, `tools/pull.py` |
| The gate, the deploy path, rollback | `design/architecture.md` §14; `app/scripts/gate.sh`, `app/scripts/deploy.sh`; `procedures/run-your-own.md` |
| What the owner is told, and on what channel | `design/architecture.md` §15; `app/src/him.ts`, `app/src/telegram.ts` |
| The chat's voice and situations; every fixed French string | `design/conversation.md`; `app/src/words.ts`, `app/src/agent-words.ts` |
| The look, and the rules no look may break | `design/look.md` §13 |
| Why it is like this, and what was refused | `design/decisions.md`; `app/README.md`, « Choices in code » |
| How it is tested, what each layer catches, how a paid trial is run | `process/testing.md` |
| What went wrong, and what holds it now | `process/lessons.md` |
| How the agents work and check each other | `process/contract.md`, `process/roles.md` |
| What is not known | `design/decisions.md` §20; « not established » wherever a document says so |

## Running the tests

Node.js 24 or later, and a git clone. Every test runs offline against a stubbed model: no account, no key.

```sh
npm ci --prefix app
sh app/scripts/showcase.sh --photos
sh app/scripts/gate.sh
```

The second line draws the 18 made-up photos that five browser test files use (`size`, `small`, `small-photos`,
`touch`, `zz-passage`); git ignores them, and without them those tests fail. It uses `sips`, which only a Mac has: elsewhere, put any
JPEG in `app/e2e/showcase-photos/` under each name of `NEEDED` in `app/e2e/showcase.mjs`.

`gate.sh` runs, in order and in a sealed environment: the Node tests of the configuration, the migrations and the
scripts (`app/test-node/`); `wrangler types`; the type-checks; the unit tests inside the Workers runtime
(`app/test/`); the browser tests at a phone's size (`app/e2e/`, Playwright, Chromium); a trial build of both copies.
The browser tests use an installed Google Chrome, or the Chromium that Playwright installs where the gate looks for it:
`PLAYWRIGHT_BROWSERS_PATH="$PWD/app/.wrangler/playwright-browsers" app/node_modules/.bin/playwright install chromium`.
To see the site with made-up recipes: `sh app/scripts/showcase.sh`.
One layer alone: `app/node_modules/.bin/vitest run --root app [file]`, `node --test app/test-node/`,
`app/node_modules/.bin/playwright test --config app/playwright.config.ts`.

**Twelve tests are skipped by name in this copy** (`test.skip`). They hold the bytes of the real pictures or of the real
prompt, or read the private repository's history, so with this copy's stand-ins they could only fail: one each in
`app/test/` `living`, `living-off`, `cooked`, `comptoir`, `menu-visitor`, `home-top` and `window`; in `app/test-node/`
`window`, `agent-words` and `release-news`; in `app/e2e/` `photo-out` and `wish-card`. One Node test
more skips itself, since the copy has no picture of the site. Five browser tests skip themselves, since they
are for another setting. Every layer was run on this copy at release 7, with nothing failing: 1,227 unit tests, 238 Node
tests and 467 browser tests pass, on a Mac with Google Chrome. The small release after it added one unit test, run in the
private repository only.

## Reading the code

- **« He », « him », « the owner » and « Guillaume »** are the person who builds and runs the site; the French strings
  name him because the cook reads them. **« She », « her »** is the cook.
- **« §N »** alone in a comment is a section of `design/architecture.md`; with a file's name, a section of that file. What
  stands between « » after it is often the private document's own wording: search the subject, not the words.
- **« v2.N », « finding N », « S8 »** number a ruling, a review or a scene of the private working copy. They say the rule
  was settled; the comment itself, `design/decisions.md` and `design/conversation.md` say what it is.
- **French names in the code:** `porte` the sign-in screen, `maison` an address where the kitchen is opened, `passe` a
  link the owner sends, `comptage` a try counted, `vue` a public page read, `alerte` a row the owner should know of,
  `souhait` a wish, `faite` « I cooked it », `apercu` a look's preview, `sante` the site's state, `lui` the owner, `elle`
  the cook, `comptoir` the living dress of her pages.
- **A few strings differ from the live site's**, and stand-ins take their place: the site's address
  (`your-domain.example`), the account's numbers (`<YOUR_…>`), three phrases of the prompt's examples, the
  daily spending limits, and some made-up recipes and titles in tests; one module and three tests have another file name. A second script cleans the comments.
  Nothing else of the code is changed.
- **« The demo », « her demo kitchen »** is the test copy, with made-up recipes. **« Tari Agent »** is the chat's title,
  **« Tari Studio »** its page about taking good photos, **« Chef Tari »** what the agent calls the cook. **« The spine »** is the
  first complete build of the chat. **« Runbook N »** is a private procedure: `procedures/run-your-own.md` covers it. **« The gate »** is `app/scripts/gate.sh`.

## What was left out on purpose

| Left out, on purpose and for good | Why |
|---|---|
| The cook's data: messages, photos, recipes, and the nightly copies of the database | hers; none of it was ever in the code |
| Every photograph, the example recipes and the site's mascot | plain stand-ins hold their places: `app/src/icons.ts`, `poses.ts`, `cook.ts`, `chef.ts`, `site-picture.ts`, `app/src/pictures/`, `app/src/examples/` |
| The addresses, the account's and stores' identifiers, the secrets files' names | operations; no secret was ever committed, and the whole tree is checked for them |
| The working design, reviews, test reports, plan and daily log | they quote people and tell a private story; `design/`, `process/lessons.md` and `process/testing.md` say what they settled |
| The coding agent's runner that builds a wish, and the script that exports this copy | they run on the owner's computer and name private things |
| Nine test files that need those: in `app/test-node/`, `words`, `prompt`, `baseline`, `export-scripts`, `examples` and `kit-icons`; in `app/test/`, `examples` and `examples-hers`; in `app/e2e/`, `examples` | they read the private design, the real example recipes and pictures, or the private tools, and cannot run here; a comment may still name them |
