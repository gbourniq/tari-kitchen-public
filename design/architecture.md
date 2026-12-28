# Tari kitchen: how it is built

The engineering description of the app, as of release 7. The code is the authority: [app/](../app/README.md). The reasons and the refused alternatives are in [decisions.md](decisions.md).

Contents: 1 What it does · 2 Pieces and configuration · 3 Routes · 4 Sign-in and sessions · 5 Data model · 6 One chat turn · 7 Photos · 8 The model: requests and tools · 9 Spending limits · 10 Recipes, cards and the public pages · 11 Other features · 12 What is recorded · 13 Export, backup, restore · 14 Deploy, gate, rollback · 15 Messages to the owner · 16 Performance · 17 Tests

## 1. What it does

A recipe website whose only editor is a chat. One person, the cook, sends photos and dictates in French from a phone. A model turns that into recipe drafts. Only the cook's tap on a button publishes anything. Visitors read the published recipes with no sign-in.

The promises the design keeps, and where:

| Promise | How it is kept | Section |
|---|---|---|
| Nothing the cook sends is lost | Photo stored first, then the words, under ids the page made, before any model call. The page keeps them and resends until the server says « stored ». No table allows a delete | 5, 6, 7, 13 |
| A visitor never sees a half-made change | Public pages read only a recipe's published version. A tap moves that pointer in one database batch | 10 |
| The cook is never left with no answer | Every failure, refusal or cut turn ends on a fixed line in the thread and keeps the message | 6 |
| A change of look never breaks the chat | The chat page has its own stylesheet; a look is data, drawn over fixed pages | 11 |
| A stranger never spends model money | The chat answers only a signed-in phone. Public pages never import the model module | 4, 17 |
| The model never publishes | No tool publishes, takes a published recipe off the site, or keeps a look | 8 |

## 2. Pieces and configuration

One Cloudflare Worker. No framework, no bundler, no client build step: stylesheets and page scripts are imported as text and served as they are.

| Piece | Binding | Live | Test copy | Restore block |
|---|---|---|---|---|
| Worker | - | `tari-kitchen`, `workers_dev` false, custom domains | `tari-kitchen-test`, on workers.dev | never deployed |
| D1 database | `DB` | `tari-db` | `tari-db-test` | `tari-db-restore` |
| R2 bucket | `FILES` | `tari-files` | `tari-files-test` | none |
| Durable Object | `TURNS`, class `TurnObject` (SQLite-backed) | one fixed name, `turns` | same class | none |
| Images binding | `IMAGES` | small copies of photos | same | none |
| Cron trigger | - | `0 2 * * *` (nightly export) | inherited from the top block | none |

The databases and buckets are created in the EU jurisdiction ([the procedure](../procedures/run-your-own.md)). The only runtime dependency is the official `@anthropic-ai/sdk`.

### The one configuration file

[app/wrangler.jsonc](../app/wrangler.jsonc) holds everything, in three blocks:

- **top block**: live;
- **`env.test`**: the test copy, which is also the demo. Bindings are not inherited, so it repeats every one with its own stores;
- **`env.restore`**: one `DB` binding and nothing else, so that migrations and a restore reach the proof database by the same binding name as everywhere.

A test (`app/test-node/shape.test.ts`) pins what may differ: `env.test` differs from the top block only in the stores, `workers_dev`, `routes`, the values of `TARI_ENV`, of the four spending-limit settings and of `TELL_HIM`, and the two demo settings `DEMO` and `BOT_CALLS`, which only the test block has.

| Setting | Kind | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | secret, in `secrets.required` | a deploy fails on a Worker without it |
| `HER_CODE` | secret | the sign-in code. Unset: the door is closed |
| Four `TELEGRAM_*` | optional secrets | with any missing or misshapen there is no bot |
| `TARI_ENV` | var | `live` or `test` |
| `DAILY_CAP_MICRO`, `DAILY_CAP_RAISED_MICRO`, `_FROM`, `_TO` | vars | the day's spending limit and a dated raise (section 9) |
| `PUBLIC_SOURCE` | set by hand, in no configuration file | `oui`: the page about the agent links to the public repository |
| `TELL_HIM` | var | `oui` (live): all owner messages. `problème` (test): one kind only |
| `DEMO`, `BOT_CALLS` | vars, test only | demo marks; which copy the bot's buttons call back |
| `WISH_TAP_IS_GO` | var, set nowhere | whether an approval tap may lead to a deploy (section 11) |
| `DEPLOY_COMMIT` | var set at deploy | shown by `/health` |

A Worker without the model key still runs: the message is kept, answered with the fixed failure line, and the owner's state page says the key is absent.

### Code map

Under `app/src/`:

| Area | Files |
|---|---|
| Entry and routing | `index.ts`, `her.ts` (signed-in section), `pages.ts` |
| Sign-in | `door.ts` (the screen, one try, the sign-in), `door-count.ts` (how many tries, and whose), `door-link.ts` (the owner's link), `visitor.ts` (who is asking, as a print), `ids.ts` |
| State | `health.ts` |
| Data layer (the D1 and R2 work) | `data.ts`, `recipes.ts`, `export.ts` |
| A turn | `turn.ts` (the object and loop), `request.ts` (builder), `prompt.ts` (instructions, settings, tools, live context), `tools.ts`, `model.ts`, `cap.ts`, `kinds.ts` |
| Photos | `jpeg.ts`, `small.ts`, `window.ts`, `window-kept.ts` |
| Public pages | `readers.ts`, `home-row.ts`, `home-find.ts`, `living.ts`, `link-preview.ts`, `cooked.ts` |
| The chat page | `her-page.ts`, `menu.ts`, `search.ts`, `paper.ts`; scripts in `page/` |
| Memories | `memories.ts` (kept, and compared), `memory-tool.ts`, `memory-held.ts` (what is held back, and where), `memories-page.ts` |
| Looks and wishes | `look/`, `wishes.ts`, `wish-card.ts`, `apercu.ts` |
| Owner | `him.ts` (notices), `telegram.ts` (transport), `mended.ts` (problem ends) |
| Words shown to people | `words.ts`, `agent-words.ts`, `news.ts` |
| Demo and examples | `demo/`, `examples/` |

Some rules are tests rather than conventions: the public pages may not import the data module of the turns, and the sign-in file holds its own database access so that public pages can ask who is signed in.

## 3. Routes

Router: `app/src/index.ts`; the signed-in section: `app/src/her.ts`. Every response carries `x-robots-tag: noindex, nofollow` and `x-content-type-options: nosniff`; HTML also carries `content-security-policy: frame-ancestors 'self'`. A `www` host is redirected (301) to the apex before anything else.

### Public

| Route | What |
|---|---|
| `GET /` | the home; a signed-in phone also gets a way into its own section |
| `POST /` | the examples on/off switch (that browser's own cookie) |
| `GET /recette/<slug>` | a published recipe |
| `POST /recette/<slug>/faite` | « Je l'ai faite »: same `Origin` required, no body, no query; capped (section 11) |
| `GET /photo/<id>.jpg`, `<id>-720.jpg`, `<id>-1200.jpg` | a photo of a published recipe, checked at each read |
| `GET /exemple/<id>` and pictures | built-in example recipes |
| `GET /porte`, `POST /porte` | the code screen and one try (section 4) |
| assets, manifest, icons, `/robots.txt` | static |
| `GET /health` | four fields: `env`, `commit`, `schema`, `db`; 503 if the database cannot be read. It writes nothing |

Demo only: an empty home for a signed-in phone, and a credits page.

### The signed-in section, under `/cuisine/`

No session: an API call gets 401, a page gets 303 to `/porte`, a video address gets 404. A write needs the same `Origin`, or none (403 otherwise).

| Route | What |
|---|---|
| `GET /` | the chat page |
| `GET souhaits, souvenirs, belle-photo, menu, mon-agent, nouveautes, videos` | other pages |
| `POST souvenirs/<id>/retirer`, `/reprendre` | take a memory out, put it back |
| `GET api/thread`, `api/turn/<id>` | read the thread; read one turn's status |
| `POST api/message` | a message |
| `POST api/turn/<id>/retry` | « Réessayer » |
| `PUT api/photo/<id>`, `api/original/<id>` | a redrawn JPEG (at most 7,500,000 bytes); an unredrawable original (at most 100,000,000 bytes) |
| `POST api/photo/<id>/out\|back` | take a photo out of the thread, put it back |
| `POST api/card/<id>/…` | publish, correct, withdraw, restore, uncorrect, takeoff, note, nothanks |
| `POST api/look/<id>/keep\|decline`, `api/todo/<recipe>`, `api/recette/<slug>/…`, `api/exemples/<id>/…` | other taps |
| `POST api/avis`, `api/event`, `api/search` | thumbs, page events, search |
| `GET photo/<id>[/<size>]`, `video/<hash>.mp4\|jpg`, `page/<file>` | private media and scripts |

### The owner's and the machines'

| Route | What |
|---|---|
| `GET /o/<key>/export/<night>/<file>`, `photo/<id>`, `photos` | the backup job's reads |
| `POST /o/<key>/photo/<id>/out\|back` | the owner's command on one photo |
| `GET /o/<key>/sante` | the state of the site: last export, key, door, bot, running turns, unseen alerts |
| `POST /o/<key>/porte` | makes a sign-in link (section 4) |
| `/o/<key>/souhaits` | the wish runner's claim and result |
| `GET /o/<key>/apercu/…` | look previews; test copy only, reads only |
| `/o/<key>/problemes` | reported problems and their end |
| `/tg/<secret path>` | Telegram webhook; exists only with the four bot secrets |

## 4. Sign-in and sessions

One phone signs in once with a six-digit code (`app/src/door.ts`).

- The code screen has its own number keys and no text field, so no keyboard opens and nothing is offered to remember or fill in.
- The code is a Worker secret. It is not stored in the database, not even hashed: a six-digit hash is brute-forced at once, and the database travels into backups.
- Both sides are hashed with SHA-256 and compared in constant time.
- A try is **reserved before the code is looked at**: one conditional insert into `comptage` that holds every limit of its part. A burst of parallel tries cannot pass a limit. When a limit refuses, no code is compared, the right one included. A right code gives its reservation back.
- A `POST /porte` must name the site's own `Origin`. Any other, or none, is refused (403) and writes nothing.
- A right code makes 32 random bytes, sent as the cookie `cuisine` (`HttpOnly`, `SameSite=Lax`, `Secure`, 400 days, the longest a browser keeps one). The database holds only its SHA-256, in `session`. The cookie is sent again, fresh, each time the chat page opens.
- A session row can be revoked once (`revoked_at`); every read requires it to be empty.
- The owner gets an alert row on each new sign-in, when a place the cook uses is paused, and once on a day whose tries are spent.
- A request from the browser tests' local server drops `Secure`, by a variable no configuration file names.

**The limits** (`app/src/door-count.ts`). Each try belongs to one part, and each part has its own count, so a stranger's tries are never taken from the cook's:

| Part | Whose | Limits |
|---|---|---|
| `passe` | a link the owner sent | 5 tries in all; 24 hours, or ten minutes once a right code came through it |
| `maison` | an address where the kitchen was opened in the last 30 days | 5 in a quarter of an hour, 10 a day, 30 a day for all of them |
| `porte` | any other visitor | 5 in a quarter of an hour, 10 a day, 20 a day for all of them |

They are tried in that order. A part spent for the day, or a dead link, gives way to the next; a pause of a quarter of an hour does not, since it ends by itself. Days are Paris days. A phone already signed in meets none of this.

**Who is asking** (`app/src/visitor.ts`) is known by a print, never by an address: the address is written one way (an IPv6 by its first 64 bits), then HMAC-SHA-256 keyed by `ANTHROPIC_API_KEY`, which is in no table and no backup; a new key makes every print new. A visitor's print changes every day and with each use. The address itself goes to no table, log or error. The counts are deleted each night, the prints of the cook's addresses after thirty days without use, and the export leaves all three tables out.

**A day whose tries are spent** (`app/src/door-link.ts`). The owner gets one Telegram message, with a button that makes a link; the owner's key can ask for the same link. The link is `/porte?passe=<64 hex>`; the database keeps its SHA-256 only. It opens nothing alone: the code is still asked for.

The owner's routes use a separate key: 43 URL-safe characters, stored as SHA-256 in `access_key`, compared in constant time. A wrong key is a 404 and writes nothing.

The Telegram webhook checks, in this order: the secret path (else 404), Telegram's secret header (else 401), then that the press comes from the owner's account id. Anything else is answered and ignored.

## 5. Data model

D1 (SQLite). Migrations `app/migrations/0001` to `0010`; each only adds. Every row has `at` (UTC, set by the database). Ids are 128-bit hex. The data layer is `app/src/data.ts`, `recipes.ts` and `export.ts`; writes that belong together go in one `db.batch()`.

### Tables

| Table | Holds | May an existing row change? |
|---|---|---|
| `schema_version` | migration numbers | no |
| `access_key` | hashes of owner keys | revoke once |
| `session` | sign-ins | revoke once |
| `message` | every line of the thread, the cook's and the chat's | no |
| `photo` | hash, size, dimensions, type, message, `original` flag | no |
| `turn` | one answer: status, start, duration, error kind, `retry_of` | only `en cours` to `fait`, `échoué` or `coupé` |
| `turn_input` | which messages a turn answers | no |
| `system_prompt`, `turn_context`, `call_settings` | texts and settings of calls, keyed by hash | no |
| `model_call` | one row per API attempt: reservation, tokens, cost, reply, hashes | closed once; replay columns frozen |
| `event` | taps, alerts, wrong and right codes, thumbs, wish states and much else | no |
| `souvenir` | the cook's memories: one memory is several rows, the newest is what it is now | no |
| `comptage`, `adresse`, `passe` | the door's counts, the prints of the cook's addresses, the owner's links | yes: counts, not history; past rows are deleted each night |
| `recipe` | state (`brouillon`, `publiée`, `retirée`), slug, latest and published version | forward only |
| `recipe_version` | the whole body of one version | no |
| `card` | a button offer in the thread | only `ouverte` to `faite` or `remplacée` |
| `wish` | a wish, a problem, a message for the owner | no |
| `turn_recipe` | which recipes a turn touched | no |
| `look` | a proposed look | no |
| `approval` | single-use tokens for the owner's Telegram buttons | used once |
| `photo_window` | where a dish is in a photo | no |

### What enforces append-only

Triggers, in the migrations:

- **Every table but three** has a `BEFORE DELETE` trigger that aborts (`no_delete`). The three hold the door's counts, never a word, a photo or a recipe.
- `append_only` triggers abort any `UPDATE` on `schema_version`, `message`, `photo`, `turn_input`, `system_prompt`, `recipe_version`, `event`, `wish`, `turn_recipe`, `call_settings`, `turn_context`, `look`, `photo_window`, `souvenir`.
- The rest abort anything but one allowed move: `turn_forward_only`, `recipe_forward_only` (versions never decrease, a slug once set never changes, `ever_published` never returns to 0), `card_forward_only`, `model_call_closed_once` and `model_call_replay_fixed`, `access_key_revoked_once`, `session_revoked_once`, `approval_used_once`.

Two partial unique indexes are invariants too: `turn_one_running` (at most one turn `en cours`) and `recipe_slug`. A third, on `event`, lets the database accept each owner notification key once.

Because rows do not change, **current state is derived**: the newest `look gardé` event names the look in use; a memory is its newest row; a photo is « out » if its newest `photo retirée` or `photo remise` event says so.

### R2

| Key | Content |
|---|---|
| `photos/<sha256>.jpg` | cleaned photos, written only if absent |
| `originals/<photo id>` | a photo the phone could not redraw, kept as sent; never served, never sent to the model |
| `small/<sha256>-720.jpg`, `-1200.jpg` | small copies, made on first request |
| `videos/<sha256>.mp4`, `.jpg`, `videos/liste.json` | tutorial films, put by hand |
| `exports/<night>/…` | nightly exports |

## 6. One chat turn

```mermaid
sequenceDiagram
  participant P as Cook's page
  participant W as Worker
  participant D as D1 and R2
  participant T as TurnObject
  participant M as Model API
  P->>W: PUT photo (as soon as it is chosen)
  W->>D: store the cleaned file and its row
  P->>W: POST api/message {id, text, photo_ids}
  W->>D: store the message (before anything else)
  W->>D: open a turn, only if none runs
  W->>T: run(turn id)
  W-->>P: {stored, turn}
  loop every 1.5 s while the page is visible
    P->>W: GET api/turn/{id}
  end
  loop at most 6 calls
    T->>D: build the request from stored rows
    T->>D: reserve the worst-case cost (refused if over the day's limit)
    T->>M: messages.create
    M-->>T: reply
    T->>D: close the call row
    T->>D: run one tool, if asked
  end
  T->>D: one batch: reply, turn done, next turn if messages wait
  W-->>P: status fait
  P->>W: GET api/thread
```

### Storing first

`POST api/message` takes an id made by the page, at most 20,000 characters and at most 5 photo ids. A message with no readable text and no existing photo is refused. The server then:

1. freezes any stuck turn;
2. writes the message with `INSERT OR IGNORE`. The same id with the same content is « stored »; the same id with other words is a 409, and the page sends them again under a new id;
3. for a long text split into parts, a part marked `more` stops here; the last part opens the turn;
4. a message with only unreadable photos gets a fixed line and no model call;
5. without a model key, gets the fixed failure line;
6. otherwise opens a turn, hands its id to the Durable Object and answers at once.

The model is called by the object, not by the request, so the answer is produced whether or not the page stays open.

### How the page sends

The page keeps a queue of messages in `localStorage`, oldest first, and sends one at a time (`push` in `app/src/page/cuisine.mjs`). A message leaves the queue only when the server answers « stored ». It sorts every answer:

| Answer | Treated as | What the page does |
|---|---|---|
| no answer, or an outage | outage | keeps the message under the same id, says it is not connected, sends again by itself |
| 409 (the id holds other words) | a clash of two pages | derives a new id from the old one, the words and the photos, writes it down, sends again once. Two pages holding the same message reach the same new id |
| a refusal of the message itself | refusal | gives the words and photos back to the box, never drops them, and says the message was refused. The server has already raised an alert with the status and the text's length, never the text |

Cards touched just before a message are saved first, so words never reach the server without the recipe they are about, or under another one. If that save keeps failing with a server error (three times over at least a minute), the words are given back to the box.

A photo has the same split. An outage keeps the ring turning and resends the same id. A refusal of that photo is final: it is not retried and not sent as an original, so that a ring can never hold « Envoyer » grey over typed words.

### One answer at a time

`openTurn` is one conditional insert: a turn is created only if no turn is `en cours` and the opening's condition holds; the unique index backs it. The same batch writes `turn_input`.

One function takes waiting messages: oldest first, each whole, until the next would pass **4 messages or 10 images**. It never skips one to fit a later one. What is left opens the next turn, **inside the same batch that writes the reply**, so no reader sees a gap between two turns. Each turn has its own five minutes. A turn's own thread view stops at its newest message, so a waiting message is not answered twice.

A message is **answered** once a turn that took it is `fait`. It is never taken again.

### Reading the thread

`GET api/thread` costs three round trips to the database. The first batch looks for what may have to be written before the read (the welcome lines on an empty thread, a stuck turn, a wish now ready, a look put back, a problem the owner has ended); each is written on the rare read that finds one. Then the running turn is read, then everything else in one batch: messages, cards, looks, wish cards, correction labels, recipes, thumbs. One batch is one moment of the database, so a reply never arrives without its card.

A page that says it can hold a part of the thread gets the last part. An older page, loaded before a release, gets the whole thread, so that it does not lose the rest.

### Five minutes, and a cut turn

`TURN_LIMIT_MS` is 5 minutes. There is no watchdog alarm: **every read of a turn first freezes a stuck one** as `coupé` (the message route, the turn route, the owner's state page, a photo move, the nightly export). A turn already frozen gets no late reply.

Inside the turn, one clock: each attempt's timeout is the time left minus 10 s; no call starts with less than 20 s left.

A failed or cut turn writes, in one batch: its status, one fixed line in the thread (the day's-limit line or the general failure line) and one alert event.

### Retries and « Réessayer »

The SDK's own retries are off. The loop retries twice, after 0.5 s and 1 s, only for overload, 5xx, 408, 409, or a rate limit whose `retry-after` is 10 s or less. A timeout or a cut connection is **never** retried: the request may still be billed.

Failures fall in two groups (`app/src/kinds.ts`, the single source):

| Group | Kinds | The message |
|---|---|---|
| Passing | overload, server error, rate limit, timeout, network, unknown error, cut, turn object, schema enforcement failed, refused save twice | « Réessayer » at once. The next message also takes it |
| Limit | day's limit, workspace limit, tier cap, out of credit, missing or refused key | kept, and answered first once the chat works again. « Réessayer » after the UTC day turns (or after an hour, except for the day's limit) |
| Neither | refusal, `max_tokens`, any other stop, empty reply | failed, no button |

« Réessayer » is offered only while no later turn exists and the turn has something to answer. A second tap returns the turn the first tap made.

### A phone locked in the middle of an answer

Nothing depends on the page staying alive. When it returns (`visibilitychange`, `pageshow`, `focus`, `online`) it reads; it does not resend what the server already holds. It polls the current turn every 1.5 s, retries unsent items every 20 s, and reads the thread again after 2, 5, 10 and 20 s if a reply it was told of has not appeared. If the cook's last message stands with no line from the chat, it reads again up to the 5 minutes plus 30 s.

Two server rules make this safe: the thread read asks for the running turn **before** the messages, and both reads of the thread apply the same filter.

The page keeps, in `localStorage`, the words still in the box, the ids of photos already stored, and messages not yet confirmed.

## 7. Photos

### From choice to storage

1. One file input. The upload starts at the moment of choice, one photo at a time, with a tile and a progress ring. The message cannot leave before every photo is stored.
2. The phone redraws the photo: decode, draw on a canvas, encode as JPEG, **long edge 2,048 px**, upright. Quality 0.92, again at 0.8 if the file exceeds 5,000,000 bytes.
3. Three decode ways are tried in turn (`createImageBitmap` with orientation, without it, then an `<img>` element), each with 20 s. One « way » includes decode, draw and encode, so a decode that yields nothing moves on.
4. If none works, or the server answers 415, the original file is sent to `api/original`: stored privately, marked `original`, never shown to the model or a visitor, and the owner gets an alert.

### Metadata is stripped by the server

`cleanJpeg` (`app/src/jpeg.ts`) walks the JPEG markers and drops APP1, APP3 to APP13, APP15 and COM (Exif, XMP, IPTC, comments). It keeps APP0, APP2 (colour profile) and APP14. No decoder runs. The server strips and does not refuse, because an iOS canvas writes a small Exif block of its own; refusing it refused every phone photo. The cleaned bytes are what is hashed, stored and served.

A file over the size limits is refused (413) and reported; nothing is stored.

### Reading them back

Every read of a photo makes the access check again:

- the cook's: not an original, not taken out;
- a visitor's: the photo is in the published version of a published recipe.

The cook's photos are cached privately for a year (an id never changes its picture). Public photos are cached privately for one day: a withdrawn recipe's photo is refused at once by the server, but a browser that already showed it may hold it until the day passes.

### Small copies

`app/src/small.ts`: 720 px (where a picture is drawn small) and 1,200 px (a recipe page on a phone), long edge, quality 80, never enlarged, made once by the Images binding and stored. If making fails (5 s wait), the large photo stands in, uncached. A failed photo is not retried for an hour; after one call that never answered, no copy is made for ten minutes. At most one `petite photo` event an hour. The model always gets the large file; exports and backups carry only the large ones.

### Taking a photo out

The cook can remove a sent photo from the thread. It is one event (`photo retirée`, from the thread) and its opposite (`photo remise`). No row changes, no file is deleted.

- Once out: the thread shows « Photo retirée. » with « Remettre »; its addresses answer 404; it is not sent to the model; the night's manifest does not list its file.
- Refused while the latest or published version of a live recipe holds it.
- Refused while a turn is running (the page asks again when it ends).
- « Remettre » is refused if a published version still names it: the photo must be sent again, so that only a tap on « Publier » puts it on the site.
- The model is told nothing about it.

## 8. The model: requests and tools

### Settings

| Setting | Value (`app/src/prompt.ts`) |
|---|---|
| Model | `claude-opus-5-6` |
| `max_tokens` | 8,000 |
| `output_config.effort` | `low` |
| `tool_choice` | `auto`, parallel tool use disabled |
| `thinking`, sampling parameters, prefill | none sent |

The loop is written by hand against the Messages API (`app/src/turn.ts`): at most **6 model calls** a turn, each attempt a `model_call` row.

- A tool runs only on stop reason `tool_use`, one at a time.
- A reply is shown only on `end_turn` with text. A reply cut at `max_tokens` is discarded whole. `schema_enforcement_failed` runs no tool and shows nothing.
- A save refused twice for the same reason allows one more call for words only.
- A message left for the owner ends the turn with a fixed line and no further call.

### What is sent each turn

- **System, block 1**: the fixed instructions, with a cache breakpoint. Tools come before it, so both are cached.
- **System, block 2**: live context, built fresh: the time in Paris, the recipe list, what is missing, open wishes and their cards, what a retried turn already saved, a touched « Corriger » or thumb-down.
- **One user message**: the last **30 messages** as text, each with its Paris time, photos written as `[photo <id>]`; then the images; then the new messages. A cache breakpoint on its last block.
- **Images**: the new photos, plus photos from the last three turns that no recipe holds yet, labelled as shown again; 10 at most.
- The run's earlier replies and tool results follow, unchanged.

What the live context holds (`contextText` in `app/src/prompt.ts`):

- the time in Paris, and whether this is the first message since the app was opened;
- every recipe with its id and state, which draft is the latest, and whether « À compléter » shows;
- wish cards a spoken yes or no may answer, older open cards only a tap may answer, wishes refused this opening, wishes waiting;
- on a retried turn, what the earlier attempt already saved, with the order not to save it again;
- which card's « Corriger » or which page's « Poser une question » preceded the message, and, when that page shows an older version, up to 8 differences;
- the previous reply and the reason, if it was marked as wrong.

### Append-only history

Each turn is its own conversation, built as one user message from rows. Within a turn, earlier content is sent back exactly as before, its cache marker included; nothing already sent is edited. This keeps the cache read and satisfies the provider's rule that reasoning blocks stay bound to an unchanged conversation.

### The eight tools

All are `strict`, every field required; « optional » is expressed as nullable or as a sentinel value, to stay inside the request's schema limits.

| Tool | Does | Guards |
|---|---|---|
| `save_draft` | creates or changes a draft and its card | a save that drops or rewords a line not named in `remove` is refused; a placeholder value (`null`, `undefined`, `none`, `n/a`) is refused; a paper page can be attached only by a turn that can see it |
| `find_recipe` | reads one recipe by id, or searches by words (5 at most, exact title first) | reads only |
| `prepare_withdrawal` | a card to take a published recipe off the site | a never-published draft is set aside at once; nothing is deleted |
| `prepare_restore` | a card to bring a version or a withdrawn recipe back | never-published drafts are restored at once |
| `note_wish` | offers a wish card and records yes or no; notes a problem or a message for the owner | a wish is written only on a yes |
| `example_recipes` | lists, copies, hides or restores the built-in examples | a copy is a draft |
| `propose_look` | proposes up to five look settings at once, as a card | cannot keep a look |
| `her_memories` | keeps, lists, corrects, takes out and puts back a memory of a dish; at her asking, has the site copy one into the recipe | only `list` gives the agent a memory's words; a copy waits for « Publier » |

A test fails if the tool schemas exceed 16 union parameters or 20 strict tools, or have any optional parameter.

### Replaying a call

`app/src/request.ts` is a pure module: no clock, no binding, no secret. It takes rows and returns the request.

Each `model_call` row stores the hashes of the system text, context and settings, the message and photo ids, the tool results and `request_sha256`, the hash of the exact body sent. Rebuilding from the database or from an export gives the same bytes. `RENDER` (5 in this release) goes up whenever the same rows would give another request; a test holds a kept request against the builder.

## 9. Spending limits

`app/src/cap.ts`, `app/src/model.ts`, `openCall` in `data.ts`.

- A limit per **UTC day**, per copy, in integer micro-dollars.
- **Reserve before calling**: the worst case, which is the request's text at one token per byte plus each image at ⌈width/28⌉ × ⌈height/28⌉ tokens, all at the cache-write price, plus all of `max_tokens` at the output price.
- One SQL statement inserts the call row only if today's closed costs, plus open reservations, plus this one stay under the limit. Two calls cannot both take the last room.
- The row is closed with the real cost. A timeout or cut connection counts at the full reservation; a refused request at nothing. A row left open by a crash keeps counting.
- A dated raise (amount, first day, last day) ends by itself.
- At the limit: the turn fails as `plafond du jour`, the message is kept, and the thread says once that the chat has stopped for the day.

Provider-side monthly limits on the key are a second, independent fence ([the procedure](../procedures/run-your-own.md)).

## 10. Recipes, cards and the public pages

- A recipe is a row of pointers; each version is a whole body in `recipe_version`.
- The chat saves drafts. A card under the reply offers « Publier ». The tap, in one batch: moves `published_version`, sets `publiée`, gives the slug on first publication, records the tap, marks the card done. The slug is made from the title, once, and never changes.
- Publishing refuses a version whose title is empty, a placeholder or unreadable.
- « Corriger » writes a fixed line and an event, with no model call; the next message is told it answers it.
- « Retirer » and restore are cards too. A withdrawn recipe's pages answer like one that never existed.
- « À compléter » lists what drafts lack and what waits to be published. A touch shows the card; no model call.
- At most once per opening of the app, after a quiet turn, the chat adds one touchable line about one unpublished change, written in the same batch as its reply.
- Link previews are built from the published version only. `robots.txt` lets link-preview fetchers reach public pages, not the sign-in or the chat.

### A card's life

A card row is `ouverte`, then `faite` (tapped) or `remplacée` (a newer card folded it), and can move no further. A second tap on a used button writes an event only and tells the page it is already done. A tap never goes through the model, so it works while a turn runs, when the day's limit is reached and without a model key.

## 11. Other features

- **Looks.** A look is a row: theme, title, cover, text size, card style, an optional stylesheet variant, a home style. It is proposed by a tool, previewed on the cook's own site, and kept only by her tap (an event). Putting an old look back is one more event.
- **Wish runner.** For a wish no setting covers. The Worker's side is `app/src/wishes.ts`; the runner is a separate program on the owner's computer. It claims the oldest wish (3 a day, one in flight), writes one stylesheet file under `app/src/look/variants/`, and reports with six screenshots from the test copy. The bot sends them to the owner with approve and refuse buttons (single use, 48 hours, tied to that change). With `WISH_TAP_IS_GO` unset, an approval only approves; the deploy waits for the owner in a session. The cook then sees a card and keeps it or not (7 days of silence means no). A taken wish with no result is claimable again after 26 hours; a wish untaken after 3 days raises an alert from the nightly job.
- **Wishes page.** « Mes souhaits » shows each wish and its state, read from stored rows. A wish can be taken back before it is taken up.
- **Search.** The cook's search is a `POST` with the word in the body; it folds accents, case, ligatures and apostrophes, with no index. The public home search (from 4 published recipes) runs in the page over published data; nothing typed is sent.
- **Examples.** Built-in recipes in code, not in the database. Copy or hide without a model call.
- **Memories.** « Mes souvenirs » holds what the cook keeps of a dish for herself, in words. The agent writes them with the tool `her_memories`; its live context has only how many a recipe has. They are on no page a visitor can open.
  - One comparison, `holdsMemory` in `memories.ts`, says whether a text holds one: a run of six words (eight in a title, an ingredient or a step), or a short memory whole in a story or a tip. It sees her words, not her words retold.
  - It is asked before a recipe is saved, on a card before « Publier », and before any of her words leave in a message to the owner or a wish to the runner. There a fixed sentence takes their place.
  - `test/memories-leak.test.ts` plants a made-up memory and looks for it at every address of the router. A new address is red until it is listed there.
- **« Je l'ai faite ».** A visitor's one write. Two dishes a day for a visitor, one touch a dish a day, six dishes a day for the whole site, all held by one conditional insert. The visitor is known by the day's print, kept in `comptage` until the next night and never beside the touch. A setting turns it off.
- **News, videos, stove tools.** A « Quoi de neuf » list in code; tutorial films from R2; on a recipe page, tickable ingredients and a screen-awake switch.

### Where a dish stands in a photo

`app/src/window.ts` is a pure function: RGB pixels of a 160 px copy in, a rectangle or « not sure » out. It assumes the table reaches the edges of the photo and the dish does not (a « minimum barrier distance » from the border). It answers « not sure » when nothing is found, when the outline touches even one side, fills more than 85 % of the frame, is under 18 % on a side, or agrees with its own fitted shape under 0.6. Rows go to `photo_window`, keyed by the photo's hash and the method's number; a hand-made row wins. « Not sure » shows the whole photo.

### The demo

The test copy, with `DEMO` set to `oui`, is also a demo kitchen. Its marks (a band, the name under the icon, an icon on another ground, a credits page) are added to the finished page inside marked blocks; no page builder or stylesheet of the site changes for them. Tests hold that without the setting the pages are byte-identical, and the model request is the same with and without it. Its bot messages are headed « (demo) ».

## 12. What is recorded

The app stores every message and photo sent, every button tap, page openings and returns, page errors and failed photo uploads, thumbs, sign-ins and wrong codes, each model request (as hashes and ids) and reply, and every version of every recipe. The page shown to the cook about her agent says that the site's builder can read her messages and see her photos, that messages, photos and recipes are sent to the model's provider to get an answer, that they are kept in Europe at Cloudflare with a private copy held by the owner, and that an old recipe version is kept when it changes.

A public page that is read leaves a row: its address and the name the browser gives itself, one a minute for a page at most, kept for good.

Public writes by strangers are bounded: that row, one door view a minute, the door's limits (section 4), the capped « Je l'ai faite ». Of a visitor the app keeps a print for the day, and no address.

## 13. Export, backup, restore

### Nightly export (`app/src/export.ts`, cron at 02:00 UTC)

Before it, the night deletes the door's past counts.

1. Writes `exports/<night>/started.json` only if absent: a night is one run's.
2. Reads every table found in `sqlite_master` (so a new table needs no change) but the door's three, by `rowid`, 200 rows a page, into `tables/<table>.<part>.jsonl` files of about 4 MiB.
3. Writes `recettes/<slug>.md`, one readable file per recipe.
4. Writes `manifest.json` **last**: every file's size and SHA-256, row counts, and the list of photos (by hash; not copied). No manifest means a failed night, and an alert.

It uses ordinary paged queries, not a database dump command, which would block the database.

### The backup

A script on the owner's computer, [tools/pull.py](../tools/pull.py), fetches the night through `/o/<key>/…`, checks it, and commits it into **its own private repository**, one commit a night. It reads back that the remote is private before every push and refuses otherwise. The backup never lives inside the code repository: the restore script refuses a backup folder inside it or around it. A file above 45,000,000 bytes is left out of the commit and listed as such.

### Restore (`app/scripts/restore.sh <night> restore | local`)

1. Checks the night against its manifest (sizes, hashes, row counts, photo hashes) before any write.
2. Refuses a target that already holds more rows than the night, before and after migrations.
3. Builds the schema with the migrations, then replays every row as `INSERT OR IGNORE`, 200 statements a file. A half-finished run can be run again.
4. Reads every table back and compares it row by row.

It writes only to the restore database or to a local temporary one. There is no path into live. It does not put photos back into a bucket. For a recent accident, D1's own Time Travel is the first way back ([research](../research/cloudflare-d1-and-r2.md)); `app/scripts/since.sh` counts the rows written after a moment, to say what a rewind would lose.

## 14. Deploy, gate, rollback

### The gate (`app/scripts/gate.sh`)

In order: Node tests (configuration shape, migrations, words), type generation, three type checks, unit tests in the Workers runtime, browser tests, dry-run builds of live and test. Each step runs with an empty `HOME` and no inherited variables, so no cloud login can reach it. Green, it records the git tree id of `app/`.

### The deploy path (`app/scripts/deploy.sh test | live <commit>`)

Refuses uncommitted changes, or a tree with no green gate. For live it also requires: the commit is checked out; the test copy's `/health` shows that commit; a WebKit check is recorded for it; and either a new « Quoi de neuf » line or the explicit words that there is nothing new for the cook.

Then: apply migrations; refuse while a turn runs (read from the database); deploy with the commit id; wait until `/health` shows it.

Migrations are add-only: a test refuses `DROP`, `DELETE`, renaming, and updates of stored rows.

### WebKit check

`app/scripts/webkit-check.sh` drives the test copy in a desktop WebKit view: the door, three photos including a rotated one and a 12-megapixel one, a failed redraw that falls back to the original, and a photo with no words getting a reply. It makes real model calls. The test browser in the gate is Chromium, and early failures that the gate missed were WebKit's.

### Rollback

A rollback is the owner's, by hand, in the Cloudflare dashboard. No script calls rollback, secret or version commands. Add-only migrations let an older Worker run on a newer schema. See [the procedure](../procedures/run-your-own.md).

## 15. Messages to the owner

A Telegram bot, optional, live for all causes. It sends to one chat only.

| Causes (`app/src/him.ts`) | Limit |
|---|---|
| day's limit reached; answer cut; answer failed with no button; several passing failures (3 within 60 minutes); the door paused at a place the cook uses; a button failed; message refused; photo refused; key missing | each once a Paris day, one message an hour over all causes |
| a new phone signed in with the code | again at each new one |
| the door's tries spent for the day | once a Paris day, with the button that makes a link; one try every 5 minutes, hourly after three failed sends |
| a message left for the owner; a new wish | again when there is something newer |
| something does not work for the cook | at most one message each 5 minutes, batched; hourly after three failed sends |

- The one-an-hour rule is a conditional insert; a unique index stops two requests sending the same notice.
- Sending is never awaited by a turn: it runs after the request's own writes, or from the object's alarm.
- Most texts are fixed and hold nothing the cook wrote. Three quote her, at most 200 characters, HTML-escaped, with anything shaped like the sign-in code hidden: a message left for the owner, a wish taken back, and a reported problem. None is quoted when it holds one of her memories, or when the turn it came from has not ended. A wish's text also reaches the owner with its screenshots.
- On the test copy only the problem messages are sent, headed « (demo) ».

Alerts that are not sent this way are still rows, counted on the owner's state page (`GET /o/<key>/sante`).

## 16. Performance

- **Reads in one round trip.** The thread page was read in sixteen queries in a row; it is now one batch (`together` in `data.ts`), which is also one transaction.
- **One listing instead of per-message lookups.** Filtering lines taken back, asked message by message, cost 0.76 s of database time on a 2,000-message thread; it is now listed once per read.
- **The thread comes in parts** of 40 messages, older ones loaded as the reader goes up. Measured before paging: 298 messages were 237 KB (41 KB compressed), 1,001 messages 1,653 KB (142 KB).
- **Photos**: small copies, lazy loading below the fold, sizes written in the page so nothing moves.
- **Caching**: scripts and stylesheets with versioned paths are immutable; signed-in pages are `no-store`; the model's prompt cache covers tools, instructions and the turn's first message.
- **The public home** reads sign-in state beside its own queries, not before them.

## 17. Tests

| Layer | Where | Size at release 7, in this copy |
|---|---|---|
| Unit and integration, in the Workers runtime with local D1, R2 and the object; the model is a strict stub | `app/test/` | 95 test files, 1,235 tests |
| Node tests: configuration shape, migrations, texts, scripts | `app/test-node/` | 29 test files, 242 tests |
| Browser, Chromium at a 393-wide phone viewport with an Android user agent, against local `wrangler dev` and a model stub; includes accessibility checks | `app/e2e/` | 51 test files, about 480 cases |
| WebKit, on the test copy, real model | `app/scripts/webkit-check.sh` | one script |

The stubbed model cannot catch a schema the real API refuses, or a bad reply. A conversation suite on scripted French exchanges, outside the app folder, calls the real model and judges the replies; it is run after a change to the prompt or to a tool's shape. A test also checks that the public pages do not import the model or the turn data.
