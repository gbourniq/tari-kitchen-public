# Tari kitchen: decisions

The engineering and product rulings, grouped by subject: what was decided, why, what was refused or dropped, and where it lives. As of release 7.

How the pieces fit together is in [architecture.md](architecture.md). « The cook » is the one person who uses the chat: French-speaking, on a phone. « The owner » builds and runs the site and approves changes.

Where a row says « not established », the question was not settled.

## 1. Product rules

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| The only editor is a chat: a photo and the cook's own words | A form is work, and the words are the material | Forms, fields, an admin page | `app/src/her.ts` |
| Publishing is always the cook's tap | The model can misread; the tap is the one check that cannot be skipped | Auto-publish; a « publish » tool | `app/src/recipes.ts`, `publish` |
| Visitors read with no sign-in | The site exists to be read | A login in front of public pages | `app/src/readers.ts` |
| The cook never needs an account or pays | A product rule | A sign-up, a subscription | `app/src/door.ts` |
| Nothing the cook sends is deleted | Her words cannot be made again | Hard delete, « empty the thread » | triggers in `app/migrations/` |
| Every failure says something and keeps the message | Silence reads as a broken site | A spinner with no end | `app/src/data.ts`, `endTurn` |
| French on every screen the cook sees; strings in one file | One place to review wording | Text scattered in templates | `app/src/words.ts`, `agent-words.ts` |
| Text stays readable at the largest size, and no button is small | A product rule, checked in the browser tests | Small grey captions | stylesheets, `app/e2e/` |
| Never a switch or button that does nothing; a missing ability is said in one line | A dead control is worse than none | Silently hiding a taught feature | `app/src/page/awake.mjs` |
| Every touch shows at once: the pressed state uses both the platform highlight and `:active` | iOS Safari does not reliably show `:active`; a pressed tint mixed with white was invisible | `-webkit-tap-highlight-color: transparent` with nothing in its place | `app/src/page/cuisine.css` |

## 2. Platform and shape

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| One Cloudflare Worker, D1, R2, one Durable Object | Small, one deploy, runs without a server | A framework, a second service, queues | `app/wrangler.jsonc` |
| No bundler and no page build step | What is tested is what is served | A client framework | `rules` in `wrangler.jsonc` |
| Stylesheets and page scripts imported as text | Same | A static asset pipeline | `app/src/readers.ts`, `her-page.ts` |
| One configuration file, three blocks, pinned by a test | A difference between live and test is a bug unless listed | Separate files per environment | `test-node/shape.test.ts` |
| Every resource name starts `tari-` | A command can only hit this project's resources | Shared names | `wrangler.jsonc` |
| Databases and buckets in the EU jurisdiction, set at creation | The data is personal | A location hint only | [the procedure](../procedures/run-your-own.md) |
| One turn object under one fixed name | There is one cook and one turn at a time | One object per user or per thread | `app/src/turn.ts` |
| The model is called from the Durable Object, not from the request | A request's after-work stops shortly after the phone disconnects | `ctx.waitUntil` in the request | `TurnObject.run` |
| No watchdog alarm for stuck turns | Every reader already freezes one | A timer in the object | `freezeStuckTurns` |
| Official SDK, its retries off | The loop must know whether a call may have been billed | SDK automatic retry | `app/src/model.ts` |
| No service worker | It would stand between the cook and every page, and survive a rollback | Offline page, cached shell | - |
| No full-text search extension | A virtual table complicates export and restore | FTS5 | `app/src/search.ts` |
| Search engines are asked to stay out of every page | The recipes are for people given the address | Indexing | `app/src/index.ts` |

Size: the first target, about 3,700 lines of Worker code, was passed and dropped as features came. Nothing is cut only to meet a number.

## 3. Sign-in and keys

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| A six-digit code, typed once per phone | Nothing to remember daily, nothing to install | A password; a personal link that signs in | `app/src/door.ts` |
| The screen has its own number keys, no input field | No keyboard, no password manager prompt | A text field | `door.ts` |
| The code is a Worker secret, not a database hash | A six-digit hash is brute-forced instantly and the database travels into backups | A hashed code row | `HER_CODE` |
| Limits per visitor, plus a ceiling a day for all visitors | The code has six digits: the ceiling is what protects it, the visitor's limit keeps one person from spending it | A longer code; a third-party captcha | `door-count.ts` |
| A reserve of tries for the addresses where the kitchen was opened, and a link from the owner | A stranger's tries never use up the cook's | Asking the owner each time | `door-count.ts`, `door-link.ts` |
| A visitor is a keyed print that changes each day | Limits need to tell visitors apart; nobody needs their address | Storing addresses; a plain hash, undone by trying every address | `visitor.ts` |
| The link opens nothing without the code | A link travels through a messaging app | A link that signs in | `door-link.ts` |
| The try is reserved before the code is compared | A limit holds against parallel requests only if counting and writing are one step | Two steps | `reserve` |
| While paused, the right code is refused too | Otherwise the pause reveals nothing and limits nothing | Letting the right one through | `oneTry` |
| Cookie set by the server, 400 days, renewed when the chat opens | Script-set storage can be cleared sooner; 400 days is the browser cap | `localStorage` token | `cookieFor`, `remembered` |
| `SameSite=Lax` plus an `Origin` check on writes | Two independent locks | A CSRF token | `her.ts` |
| A write with **no** `Origin` is accepted in the signed-in section | Browsers send `Origin` on a cross-site write; a request without one is the project's own test script | Refusing it | `her.ts` |
| A write naming another origin is 403, not 401 | 401 means « sign in again » and would show the code screen | 401 | `her.ts` |
| The door and « Je l'ai faite » refuse a write with no `Origin` | They are open to anyone | The looser rule | `door.ts`, `index.ts` |
| A try that never reached the site shows « Pas de connexion » and counts nothing | The server never saw it | « Wrong code » | `door.ts` |
| A wrong owner key is a 404 and writes nothing | Event rows are never deleted, so strangers must not create them | Logging each wrong try | `export.ts`, `isHisKey` |
| Public page views of the door are recorded at most once a minute | Same: bounded writes by strangers | One row per request | `codeScreen` |
| Secrets live outside the repository; a key is never printed | - | Secrets in a config file | [the procedure](../procedures/run-your-own.md) |

## 4. Data

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Every table refuses `DELETE` by trigger, but the door's three | The invariant holds against code bugs and hand-typed SQL; counts of visitors are the one thing to forget | Trusting the code; keeping counts for ever | `app/migrations/` |
| Updates only along one direction, by trigger | State can move forward, history cannot be rewritten | Free updates with an audit table | same |
| Current state is derived from the newest event | No row changes; putting back is one more row | Mutable settings rows | `kept.ts`, memories, photo removal |
| Migrations only add; a test refuses `DROP`, `DELETE`, renames and updates of stored rows | An older Worker must run on a newer schema, so a rollback works | Destructive migrations | `test-node/migrations.test.ts` |
| Ids made by the page for messages and photos, with `INSERT OR IGNORE` | A resend is harmless | Server ids, deduplication by content | `storeMessage` |
| A recipe version is a whole body | Simple to show, export and restore | Field-level diffs | `recipe_version` |
| A link table for recipes touched by a turn | Messages are immutable, so no column can be added later | A column on `message` | `turn_recipe` |
| « Plus tard » answers are events, not fields of the recipe | As a field, each made a new version, so a published recipe seemed to have a change waiting | Counts inside the recipe body | `tools.ts` |
| Fixed lines of the chat are stored rows with a `fixed_id` | The thread the model reads holds what the cook saw | Lines drawn only by the page | `message.fixed_id` |
| A stored line is never reworded; where a stored welcome line is obsolete, the request builder sends the current wording | Rows do not change | Rewriting rows | `sentAs` |
| Public URLs come from the title, once, and never change | A shared link must keep working | Regenerating on rename | `publish`, `recipe_slug` |

## 5. Turns

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Store the photo, then the words, then call the model | The cook's material survives any failure | Calling first | `her.ts`, `message` |
| One turn running, enforced by a conditional insert and a unique index | Two answers at once would fold each other's cards | A lock in memory | `openTurn`, `turn_one_running` |
| One run per turn; waiting messages get a new turn, opened in the batch that ends the first | Each answer has its own five minutes; no gap a reader can see | Follow-up runs inside one turn (built, then withdrawn) | `endRun` |
| At most 4 messages and 10 images a turn, oldest first, never skipping | Bounds cost and keeps order; tried with ten test photos | Taking everything; skipping a big message to fit a later one | `TAKE` in `data.ts` |
| A turn's thread view stops at its own newest message | A waiting message was read early, then answered twice | Sending the whole thread | `runMessages` |
| Five minutes per turn; a stuck turn is frozen `coupé` by the next reader | No timer to lose | A watchdog | `TURN_LIMIT_MS` |
| Each attempt's timeout is the time left minus 10 s; no call with under 20 s left | One clock, so an attempt cannot outlive the turn | A fixed per-call timeout | `turn.ts` |
| Two retries (0.5 s, 1 s), never on timeout or a cut connection | A cut request may be billed; retrying pays twice | Retrying everything | `model.ts` |
| One list says what is passing and what is a limit | The loop, the data layer and the page must agree | Lists in three places | `kinds.ts` |
| A failed or cut turn is never retried by itself | The cook decides | Automatic retry of a turn | `RETRYABLE` |
| The next message also takes the messages of a turn that failed in passing | Otherwise a cut message was lost as soon as the cook wrote again | Only the button | `FAILED_IN_PASSING` |
| After the day's limit, « Réessayer » only once the UTC day has turned | An hour later it would fail again | The one-hour rule for every limit | `RETRYABLE` |
| A retried turn is told what the first attempt saved | Or it saves the same recipe twice | Blind retry | `runFacts` |
| The page reads on return; it never resends what the server holds | A locked phone loses timers, not data | Resend on wake | `onReturn` |
| The thread read asks for the running turn before the messages | Read after, a turn ending in between left neither reply nor wait | One unordered read | `her.ts`, thread |
| The page lets a turn go only once its reply is on screen, else reads again after 2, 5, 10, 20 s | A reply could be stored and never drawn | Trusting the status alone | `readAgain` |
| A long dictated text is split at a space; only the last part opens a turn | The 20,000-character limit without losing words | Truncating | `message`, `more` |
| 409 (same id, other words): a new id derived from old id, words and photos, sent once | Two pages sharing a draft must not lose words or duplicate them | Overwriting; a random new id | `renamed` |
| A refused message goes back to the box, never dropped | Refusal is the site's fault | Keeping it « unsent » forever | `push` |

## 6. Photos

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Upload starts at the moment of choice | The arrow is ready when the cook is | Upload on send | `cuisine.mjs` |
| Redrawn on the phone to JPEG, long edge 2,048 px | Legible handwriting at a bounded model cost; smaller sizes were not benchmarked | Sending originals to the model | `oneWay` |
| Three decode ways, 20 s each; a way is decode + draw + encode | One WebKit path returned nothing and left a dead end | One path; judging success at decode | `redraw` |
| Server strips metadata segments, keeps colour profile | Location must never be stored; refusing Exif refused every phone photo | Refusing files with Exif | `cleanJpeg` |
| No image decoder on the server | The marker walk is enough | Server-side re-encoding | `jpeg.ts` |
| An unredrawable photo is kept privately, unread | Nothing sent is lost | Discarding it | `storeOriginal` |
| A refused upload (413 or other 4xx) is final | A ring turning for ever blocks the send button | Retrying a refusal | `cuisine.mjs` |
| 5 photos a message, 5 a recipe; a sixth: save five and say so | - | Silently dropping one | `MAX_PHOTOS` |
| Files named by their SHA-256, written only if absent | Immutable, so cacheable; duplicates cost nothing | Names by upload id | `storePhoto` |
| Small copies (720 and 1,200 px) made by the Images binding on first request | Pages were loading 2,048 px files into 240 px boxes | Making them at upload; a fixed pipeline | `small.ts` |
| A small copy that fails serves the large one, uncached; failures rest | A hanging service must not slow every picture | Retrying at each read | `small.ts` |
| Access is checked at every read, small copies included | A withdrawal must stop at once | Signed or cached-open addresses | `readers.ts`, `data.ts` |
| Public photos cached one day, private browser cache | Asking again at every page was slow. The cost, accepted: a browser that saw a withdrawn photo may hold it for a day | Revalidating each time | `readers.photo` |
| Removing a sent photo hides it; nothing is deleted | The record stays, and « Remettre » is possible | Deleting the file; a missing file would break the next request | `movePhoto` |
| Not removable while a recipe holds it, or while a turn runs | A published page or a running call depends on it | Removing anyway | `PHOTOS_HELD`, `NONE_RUNNING` |
| « Remettre » refused if a published version names it | Otherwise something would reach the public site without « Publier » | Restoring silently | `PHOTOS_ONLINE` |
| A dish photo's window is computed by pixels, not by a model; « not sure » is a real answer | Deterministic and free; a wrong crop is worse than a whole photo | A model call; a crop when one side of the dish is cut | `window.ts` |
| Dish photos before paper pages where the site picks one picture | A page of handwriting is a poor cover | The model's order alone | `recipes.ts` |
| A drawing stands in for a missing photo only when it is true of the dish | Every title word must be known | A generic drawing | `drawing.ts` |

## 7. The model and the prompt

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| `claude-opus-5-6`, effort `low` | Judged on scripted exchanges; reading handwriting and French dictation is the job | An earlier model version, kept as a one-line way back | `prompt.ts` |
| `max_tokens` 8,000, one attempt | The largest reply seen was far below; 16,000 gave a worst case longer than a turn | 4,000 with a second attempt at 16,000 (designed, then withdrawn) | `MAX_TOKENS` |
| No thinking field, no sampling parameters, no prefill | The model's defaults; keeps the request valid across versions | - | `settings` |
| A hand-written tool loop, 6 calls at most | Each call must be reserved, stored and stoppable | An agent framework | `turn.ts` |
| Strict tool schemas, every field required | The API then refuses a malformed call | Optional fields | `TOOLS` |
| « Unchanged » is a value (`inchange`, empty string), not an omitted field | Stays inside the API's limit on union-typed parameters; the first real call hit it | Nullable everywhere | `look/propose.ts` |
| A test counts union and optional parameters | The stubbed model accepts anything; only the real API refuses | Finding out live | gate tests |
| Parallel tool use off | One write at a time | Parallel calls | `settings` |
| A reply shows only on `end_turn`; a cut reply is discarded whole | Half a recipe is worse than none | Showing partial text | `turn.ts` |
| Append-only history; the cache marker never moves within a turn | Nothing already sent may change, and the cache stays readable | A marker on the newest block | `request.ts` |
| Each turn rebuilt from rows as one user message; earlier turns as text | Earlier reasoning blocks are not needed and history stays small | Replaying blocks | `buildRequest` |
| Older turns are dropped, not summarised | A summary is words nobody said | Summaries | `CONTEXT_MESSAGES` = 30 |
| Every request can be rebuilt and hashed | A bad answer can be studied exactly | Logging only the reply | `request.ts`, `request_sha256` |
| The provider keeps requests for a limited time under this model; this was accepted | A term of the model (30 days, read on the provider's page) | - | [research](../research/claude-opus-5-6-for-her-chat.md) |
| Caching kept although a photo dominates cache writes | A saving turn is two calls, so the second reads it | Smaller photos; a second marker after images (not taken) | [research](../research/claude-api-for-her-chat.md) |

### What the prompt and tools enforce, and why

| Rule | The failure that caused it |
|---|---|
| A quantity not given is never supplied | A « 1 » appeared where the page gave none; « quantity first » read as « a quantity always » |
| A figure visible but unreadable is kept, marked unsure and asked | Figures under blur were left out silently |
| Vague amounts stay as said; no conversion to grams | They are how the recipe is cooked |
| Rewriting a step changes its form, never what it says | In a test, a spoken remark about tasting came back as an instruction with seasoning added |
| A save that drops or rewords a line not named in `remove` is refused | A page merged into a recipe replaced dictated steps |
| The same save refused twice ends tool use | A refusal could loop to the call limit |
| A placeholder value is refused; `nan` is not one | A literal « null » reached a recipe; « nan » is a bread |
| A paper page attaches only in a turn that can see it | The model attached an unseen page and said its words were in the recipe |
| An unplaceable page is not saved; ask one question | Saving « meanwhile » made duplicates and merges |
| Photos no recipe holds are shown again for three turns | The question's answer came after the page was gone |
| `find_recipe` reads by id, and ranks an exact title first | A longer newer title hid an older recipe forever |
| An unreadable page is asked for again before anything else | The model asked which recipe an unread page was for |
| A cooking answer may be longer, only in a turn that saves nothing | Keeps recipe turns short; the fence is the tool call, which code can check |
| For low-acid preserves, name no home method as safe | A safety sentence is a claim and needs a source |
| No tool publishes, takes a published recipe off, or keeps a look | Only a tap may |
| A reply never names another recipe unasked | It read as confusion |

## 8. Spending

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| A daily cap in the app, plus the provider's monthly limit | Two independent fences | Relying on one | `cap.ts` |
| Reserve the worst case before the call, settle after | A cap checked after the call is already exceeded | Counting spent cost only | `openCall` |
| One SQL statement does the check and the insert | Concurrent calls cannot both pass | Read, then write | `openCall` |
| Integer micro-dollars, rounded up | The ledger never under-counts | Floating point | `model.ts` |
| Timeouts and cut connections count in full | They may be billed | Counting zero | `turn.ts` |
| A dated raise that ends by itself | Nobody has to remember to lower it | Editing the amount and back | `capMicro` |
| Days are UTC | The same day boundary as the query | Local time | `cap.ts` |
| A turn too large for the day closes the day | Accepted; truncating old messages would be the fix if needed | - | `reservationMicro` |

## 9. Cards, lists and the thread

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Taps never call the model | Instant, free, work at the cap | A turn per tap (built for « À compléter », then dropped) | `cardTap`, `todoTap` |
| A second tap is an event only | Double taps are normal | Errors on the second | `used` |
| One open card a recipe | Two live cards confused what « Publier » would publish | A card per save | `recipes.ts` |
| A published recipe with a waiting change is tagged « Changement à publier » | « Brouillon » said it was not online | Two tags only | `words.ts` |
| « Corriger » is one fixed line, a chip above the box, and an event | No model call; the next message carries the context | A form | `correct` |
| The recall of an unpublished change is one touchable line, after a quiet turn only | A whole card mid-work pushed the cook's own work off screen | A card; a recall on the first turn whatever happens | `recall` |
| The view goes to the top of the first unread reply and stays | A later reply pushed a question out of sight | Always the bottom | `cuisine.mjs` |
| The box fits above the keyboard at every text size; the buttons stay whole | Sending must never be hidden | Fixed five lines | `cuisine.mjs`, `resize` |
| Unsent words, stored photos' ids and the queue survive a reload | A reload must not lose a long dictation | Memory only (the first design) | `keepDraft` |
| The thread loads in parts of 40; no list virtualisation | Measured transfer grew with the thread; a part held to the end is enough | Virtualised list | `her.ts`, thread |
| Thumbs under the latest reply only, never a fixed line; written at once | It must count even if the menu is closed | A sheet; a new table | `addAvis` |
| A thumb-down reason becomes the next message | One road, the same as a correction | A separate feedback channel | `words.ts` |
| French punctuation spaces and curled apostrophes are applied when drawn | What is stored and sent never changes | Rewriting stored text | page scripts, `readers.ts` |

## 10. Waiting, feedback and speed

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| One sign for a wait; under reduced motion the words stay and the dots stand still | Three dead dots read as a frozen screen | Several spinners | `cuisine.mjs`, `cuisine.css` |
| The sign-in screen says it is asking, and gives up after 15 s | A try with no answer must not look ignored | Waiting for ever | `door.ts` |
| A paused sign-in screen reloads itself each minute and on return | A home-screen app has no reload button | A countdown | `door.ts` |
| A failed tap raises an alert once an hour per card and kind | A fault is one fault however often it is touched | One per touch; none for list lines (as first built) | `tapFailed` |
| The thread is read in one batch after what must be written first | Sixteen round trips made a tap lag | Sequential queries | `together`, `her.ts` |
| Lines taken back are listed once per read | Asked per message it cost 0.76 s at 2,000 messages | A subquery per row | `NOT_TAKEN_BACK` |
| Public pages read the sign-in beside their own queries | A reader waits once | Sign-in first | `index.ts` |
| Menu dot and video rows are fetched only for a browser that brings the sign-in cookie | A visitor pays for nothing | Reading for everyone | `index.ts` |
| « Quoi de neuf » read state is one event per visit holding line hashes | No migration, no new table | A column per line | `newsSeen` |
| The public `/health` says four fields; the rest is under the owner's key | A stranger learns which version runs, not how the site is doing | A login on the page | `health.ts` |
| The owner's alerts are counted by event, not by message sent | The count works with no bot | Relying on the bot | `healthCounts` |
| Lazy loading below the fold, sizes written into the page | Nothing jumps as pictures arrive | Eager loading of everything | page scripts |
| Photos are asked small where drawn small | Transfer is what a phone feels | One size | `small.ts` |

## 11. Voice and the phone

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| No page microphone on iOS; the keyboard's dictation is taught instead | On iOS the page's speech recognition works once per app launch, then returns nothing | Waiting for last words at send, disabling while answering, a fallback line: all tried or designed, then dropped. A version check, since a silent OS update could break it | `drawsMicrophone`, `page/voice.mjs` |
| Elsewhere the page draws « Parler » where the speech service exists | It works there | - | same |
| The page tells the server whether it draws the microphone | The welcome line stored must be the one that was read | The page swapping text itself | `welcome` |
| Screen-awake switch on a recipe, off after an hour untouched; steps and ticks kept for the session | Cooking with wet hands | Always on | `awake.mjs`, `stove.mjs` |
| Home-screen icon, no app store | One tap to reach the kitchen | A native app | `install.ts` |

## 12. Public pages

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Public pages read the published version only | No half-made change is visible | Reading the latest | `readers.ts` |
| Withdrawn and never-existed pages answer identically | A withdrawal reveals nothing | « This recipe was removed » as a 410 | `readers.ts` |
| Public modules never import the turn data or the model | A visitor can never cost model money | Trusting routes | `shape.test.ts` |
| Home search in the page, over published data; nothing typed is sent | No endpoint to abuse, no queries stored | A public search API | `home-find.ts` |
| It appears from 4 recipes; titles first; plural folding; spelling tolerance only when nothing matches | Short lists need no search; tolerance adds noise | Appearing at 20; always fuzzy | `page/home-find.mjs` |
| The signed-in search is a `POST` with the word in the body, no index | The word never enters a URL; measure before indexing | FTS | `search.ts` |
| Page change with the browser's own view transition, photo only | A third of a second, no library, older phones just change page | A single-page app; a JavaScript animation | `site-passage.css` |
| The first photo's small copy shows while the larger one loads | No empty frame | A blank box | `readers.ts` |
| Link previews from the published version | A shared link must show what the page shows | Previews of drafts | `link-preview.ts` |
| « Je l'ai faite »: two dishes a day for a visitor, one a dish, six for the site; the chat says « on me dit que… » | A kind signal that one person cannot fill, said as hearsay because nobody is asked who they are | Accounts, comments | `cooked.ts` |
| No ratings, no visitor questions | Not asked for | Both | - |

## 13. Memories

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| A table of their own, never a field of a recipe | A recipe is copied, published, exported as a file | A private field in the recipe's body | `migrations/0009_souvenir.sql` |
| When it is not clear for whom, kept for her at once, then one question | Where simplicity and privacy part, privacy wins | Asking first | `memory-tool.ts` |
| The agent is told how many, never the words | A live context is stored whole, call after call | Giving it the texts | `prompt.ts` |
| The site copies a memory into a recipe, the agent does not | Letter for letter, and only when asked | The agent retyping it | `memory-tool.ts` |
| One comparison by runs of words, used everywhere | One rule to test; it errs on the private side | A model's judgement | `holdsMemory` |
| Runs of common words are excused in a recipe, never in a message that leaves | « La recette de ma grand-mère » must not block a recipe; a sentence not quoted costs little | One rule for both | `memory-held.ts` |
| If her memories cannot be read, nothing is quoted or saved | « None found » would be a guess | Going on without the check | `memory-held.ts` |
| A test lists every address of the router and looks for a planted memory | A new page is the likely leak | A list kept by hand | `memories-leak.test.ts`, `test-node/router.ts` |
| A correction must hold at least half of the memory's words | A fragment sent in place of the whole would lose the rest | Trusting the model to send it whole | `memory-tool.ts` |
| Nothing hides a memory retold in other words | No comparison can; the instructions and her own « Publier » stand there | Claiming more | - |

## 14. Looks and wishes

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| A look is data; code that draws a new one ships switched off | A deploy alone never changes what visitors see | Deploying a new style directly | `look/` |
| Five settings with fixed values | Every combination can be checked for size and contrast | Free CSS from the model | `look/settings.ts` |
| Preview is the cook's own site with the look | Approval of the real thing | Mock-ups | `?apercu=` |
| Keeping one look applies only what it changed to the current one | Two open cards cannot undo each other | Restoring a whole snapshot | `look/kept.ts` |
| A wish is offered on a card and written only on yes | A passing remark is not a request | Noting every mention | `wish-card.ts` |
| A spoken yes counts only when the card is open, offered in an earlier turn, with a reply between | A stray « oui » must not approve | Any « oui » | `wish-card.ts` |
| A wish can be taken back before it is taken up | - | - | `herWishTouch` |
| The runner may add one stylesheet file and one line, nothing else; anything else is discarded unread | The check holds, not the agent's brief: the cook's words go into it | Trusting the instruction | runner (outside `app/`), `look/registry.ts` |
| Approval buttons are single use, expire in 48 hours, tied to the variant's file hash | What is deployed must be what was shown | Approving a commit name | `approval`, `wishes.ts` |
| Nothing else rides on an approval: if the app differs in any other way, no automatic deploy | One yes covers one change | Deploying main | runner |
| An approval tap alone does not deploy (`WISH_TAP_IS_GO` unset) | The loop is not yet trusted with live | On by default | `wishes.ts` |
| One wish in flight, three a day | One review queue | Parallel work | `wishes.ts` |
| Preview under the owner's key: test copy only, reads only, on two looks (with and without) | « Before » and « after » differ by the variant alone | Writing wishes on the test copy | `apercu.ts` |
| A new home style was built behind a switch, then made the default for everyone | Try before switching | Shipping it on | `look/home-offer.ts`, `living.ts` |
| Built-in examples are code, copied into drafts on request | They must never count as the cook's recipes | Seeding rows | `examples/` |

## 15. Messages to the owner

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Telegram bot, optional; with no secrets there is no bot | The site works without it | Email, a push service | `telegram.ts` |
| One chat only, the owner's account id | Anyone can message a bot | Obeying any sender | `receive` |
| Fixed texts, holding none of the cook's words, except three cases | Privacy; a notice needs the cause, not the content | Quoting everything | `him.ts` |
| Once a day per cause, one an hour overall; problems every 5 minutes at most, batched | A broken service must not flood | One message per error | `him.ts` |
| A single passing failure is silent; three in an hour are told | One is ordinary | Every failure | `PASSING_MANY` |
| Never awaited by a turn | A slow bot cannot slow the chat | Sending inline | `index.ts`, object alarm |
| Digits that look like the sign-in code are hidden in quoted words | A code must not travel in a message | Quoting raw | `hideCode` |
| The demo's messages are headed « (demo) », and have buttons only while the bot's address points at that copy | A demo message must not be mistaken for live | A second bot | `headed` |
| A small tool sets the bot up, never a typed address | The token is part of every address and would land in shell history | Hand commands (the public procedure passes it by a file) | tooling |
| No Telegram button to close a reported problem | The end of a problem needs checking first | One-tap close | `mended.ts` |
| Words written into the cook's thread after an owner action are written at her next read | Owner-facing code does not write in her thread | Writing from the webhook | `her.ts`, thread |

## 16. Backup and restore

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| Nightly JSONL export plus readable Markdown, manifest last | A night with no manifest is a failed night | A database dump command, which blocks the database | `export.ts` |
| Tables found from the database's own catalogue | A new table is exported with no code change | A hand-kept list | `export.ts` |
| A night is begun once | Two runs cannot write over each other | Overwrite | `started.json` |
| The backup lives in its own private repository, outside the code repository; visibility read back before each push | A mirror of the code can never carry it out; an ignored folder is one forced add from public history | A `backup/` folder in the repository (the first design) | pull job, `restore.mjs` |
| One commit a night, flat layout | History is the versions; unchanged files cost nothing | A folder a night | pull job |
| Restore proved on an empty database, row by row | A backup is not proven until restored | Trusting the export | `restore.sh` |
| `INSERT OR IGNORE`, never update; refuses a target with extra rows | A restore cannot damage | Replace | `restore.sh` |
| No restore into live is built | Not needed yet; it would be the most dangerous script | One | `restore.sh` |
| Time Travel first for a recent accident | It exists already | Exporting just before a rewind (decided against) | [research](../research/cloudflare-d1-and-r2.md) |
| Known limit: restore does not put photos back into a lost bucket | Named as such; a step to add if ever needed | - | `restore.sh` |

## 17. Deploy and quality

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| One deploy script, run locally; no CI deploy | One path, one set of checks | GitHub Actions | `deploy.sh` |
| The gate records the tree id of `app/`; deploy refuses without it | What ships is what was tested | Trusting « tests passed » | `gate.sh` |
| Gate steps run with an empty `HOME` and no environment | A test can never reach a real account | Inherited shell | `gate.sh` |
| Live only after the same commit is on the test copy, with a WebKit check | The Chromium tests missed several WebKit failures: a redraw refused by the server, a dead end on an empty decode, a silent failed send with duplicates on a double tap | Chromium alone | `deploy.sh` |
| A release must say what is new for the cook, or say there is nothing | Changes are announced | Silent releases | `deploy.sh`, `news.ts` |
| Deploy refuses while a turn runs, read from the database | A deploy cuts a running answer | Deploying anyway | `deploy.sh` |
| Rollback is by hand; no script calls rollback or secret commands | A rollback is a judgement; a version older than a secret's change runs without it | Automated rollback | [the procedure](../procedures/run-your-own.md) |
| Tests first; the model stubbed; a separate suite with the real model after prompt or schema changes | The stub cannot judge replies or refuse schemas | Only one kind | `app/test/` |
| An independent tester, who did not write the code, tries to break the test copy in a real browser; no open finding above minor before live | Authors test what they built | Self-review only | process |
| One judge's vote on conversation runs, after measuring the judge's own disagreement | Three votes cost more than the run | Always three | suite |
| Exact rules are checked by code; counts of sentences are shown beside the judge, not failed | A period in « c. à soupe » is not a sentence end | Failing on counts | suite |

## 18. The test copy and the demo

| Decision | Why | Refused or dropped | Where |
|---|---|---|---|
| The demo is the test copy with one setting | Two copies to keep are enough | A third environment (designed, then dropped the same day) | `env.test`, `DEMO` |
| Demo marks are added to the finished page inside marked blocks | Removing them gives live's page, so what is seen there is what ships | Forking templates or styles | `demo/index.ts` |
| The model request is the same with and without the demo | Testing must test the real thing | A demo prompt | `demo.test.ts` |
| A demo refill never empties a database | Nothing is ever deleted | Reset scripts | rule |
| Real content stays off the test copy | The test copy's data is made up | - | rule |

## 19. Tried and withdrawn

| Tried or designed | What happened | What replaced it |
|---|---|---|
| Several runs inside one turn for messages sent meanwhile | Built, then withdrawn | One run a turn, next turn in the same batch |
| A watchdog alarm in the object | Every reader already freezes a stuck turn | Freeze on read |
| A browser database for unsent messages | More than was needed | One `localStorage` list |
| A second attempt at a larger `max_tokens` | The worst case exceeded the turn's time | One attempt at 8,000 |
| Refusing photos that carry Exif | Refused every phone photo | Stripping on the server |
| One decode path for the redraw | Some browsers returned nothing | Three ways, then keep the original |
| Saving an unplaceable page at once and merging later | Overwrote dictated steps and quantities | Ask first, save nothing |
| A new version for each « plus tard » | A published recipe seemed changed | Events |
| Offering the page microphone on iOS | Works once per launch | The keyboard's dictation |
| A turn on each « À compléter » tap | Slow and billed for no gain | Show the card, no call |
| The backup as a folder in the code repository | A public mirror would be one mistake away | A separate private repository |
| A third environment for the demo | One more to keep | A setting on the test copy |

## 20. Designed and not built

| Idea | State |
|---|---|
| Reading a recipe from a pasted link, and a look on trusted French sites | Designed. Not built. Its rules: a turn holding page text may only make one new draft; the question sent out is checked by code |
| A tool for the chat to search past messages | Proposed, never built |
| Streaming replies | Not built |
| A login in front of public pages | Not built |
| A restore into live | Deliberately not built |
| A service worker | Refused (section 2) |
