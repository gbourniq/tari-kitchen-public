# Lessons from reviews, test runs and checks

What about 90 reviews, test runs and checks taught while the app was built, grouped by subject, as of release 7.

Each entry gives the fault, how it was found, the cure and the test that holds it now. Test files are under [app/test](../app/test/) (Workers runtime, `vitest`), [app/test-node](../app/test-node/) (`node --test`) and [app/e2e](../app/e2e/) (Playwright). The layers are described in [testing.md](testing.md). « No test named » means that none is claimed here.

## 1. How the review method works

1. **An independent reviewer** reads the diff or runs the app. The reviewer did not write the code and fixes nothing. Larger reviews used several readers, each with one lens: simplicity, robustness, maintainability, the photo path, the user's experience.
2. **Findings are ranked** (blocker, major, minor), each with file and line, the smallest fix, and a list of what was not verified.
3. **A verifier then tries to refute each finding.** It opens every cited source, quotes the raw text and returns one of four verdicts: confirmed, corrected, downgraded, unsupported. It never confirms from memory and takes the stricter verdict when in doubt. It does not edit the document under check.
4. **Nothing is shown as finished** while a finding above minor is open.
5. A second reader, the dissent role, reads finished documents and objects line by line, proposing replacement words. See [roles.md](roles.md).

### How often findings survived

Six code reviews and test runs recorded their verdict counts. Of 76 findings checked:

| Verdict | Count |
|---|---|
| Confirmed as written | 49 |
| Corrected (detail, severity or fix) | 22 |
| Downgraded | 1 |
| Unsupported | 1 |
| Split or not classified in the counts | 3 |

Three documents (a set-up procedure, a research log and a key-change procedure) had 120 claims checked: 68 confirmed, 38 corrected, 11 downgraded, 3 unsupported.

So findings were rarely thrown out whole. About one in three was wrong in some detail that mattered: a count, a severity, a proposed fix that would not have worked as written. That is the case for the second pass. A finding is a lead, not a fact.

## 2. One turn at a time, and concurrency

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| Two turns could start at once and both pay a model call | Design, before code | A conditional insert, plus a unique partial index `turn_one_running` (`WHERE status = 'en cours'`) in [0001_skeleton.sql](../app/migrations/0001_skeleton.sql) | `test/turn-guard.test.ts` |
| A turn could stay `en cours` for ever after a crash | Design | After 5 minutes (`TURN_LIMIT_MS`, [data.ts](../app/src/data.ts)) it is frozen as `coupé` by whoever reads it next: her page, the next message, the owner's state page, the night export. A watchdog alarm was designed, then withdrawn: it was a second place for one rule | `test/turn-guard.test.ts` |
| A message sent while a turn ran could be answered twice or never | Review of the hand-over | A turn opens only while a message waits untaken. A message counts as answered only once a turn that took it ended `fait`. Waiting messages are taken oldest first and whole, at most 4 messages or 10 images (`MAX_TURN_MESSAGES`, `MAX_TURN_IMAGES`) | `test/turn-handover.test.ts` |
| The thread read was torn: a turn ending between two database reads left neither the reply nor a running turn, so the page stopped asking | Review | The read is ordered so that it holds the reply or names the turn. The page also reads again by itself if it has an unanswered message and nothing running | `test/thread-race.test.ts`, `test/thread-race-read.test.ts`, `e2e/race.spec.ts` |
| Two open pages sent different words under one message id; the second was told « stored » for words stored nowhere | Review | The server answers 409 when an id already holds other words or other photos. The page takes a message as sent only when its thread holds the id and the words | `test/her.test.ts` |
| Two pages shared one local slot for the unsent message and erased each other's | Test run | The store of unsent messages is a list by message id | `e2e/box.spec.ts` |
| Two button presses on one owner notification could both act | Security review | A trigger `approval_used_once` in [0004_look.sql](../app/migrations/0004_look.sql): a button's token is used once | `test/telegram.test.ts` |
| Two overlapping export runs could write one night twice | Export review | A run begins with a conditional write of `exports/<night>/started.json` (`If-None-Match: *`) | `test/export.test.ts` |

**The pattern.** Put « only once » in the database (unique index, conditional write, trigger), not in an object's memory. Make ids on the client once and use `INSERT OR IGNORE`, so a repeat writes nothing. A line that the server writes once takes an id derived from what it answers.

## 3. Save before answering

The rule: what she said is stored before any model call, and a result is stored before anything claims it happened.

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| A failed send was silent; a double tap made two messages | First review | Ids made once, `INSERT OR IGNORE`, an unsent store in the browser, an offline line, a retry every 20 s while the page shows | `e2e/box.spec.ts` |
| A message typed after a passing failure abandoned the photo of the failed turn | First review | The next turn takes the failed turn's messages with the new one | `test/turn-runs.test.ts` |
| A database error after a paid reply recorded the call as free | Review | The cost is recorded from the reply itself | no test named |
| The chat said « noted » when the save had been refused | Real-model run | The reply must rest on the tool's result, and the prompt says so | prompt, checked by paid runs |
| A tap on « Publier » was stored without the version it published, so « put back as before » found nothing | Review | The tap writes the version. The review also found that a test helper had written the row by hand, so the test passed while the route did not write it | `test/taps.test.ts`, `test/tools.test.ts` |
| One failed read after a successful send left a `sending` flag true for ever | Review | A `catch` that clears the flag | `e2e/box.spec.ts` |
| An alert or report was sent before its state was written, so a repeat sent it twice | Security review | Write the state first, call the outside service, and write it back as failed if the call fails. Never retry a send blindly | `test/telegram.test.ts` |

**Lesson about tests.** When a test writes the row the code should have written, it proves nothing. Drive the real route.

## 4. Photos on phones

The photo path produced the worst failures, and the gate could not see them at first.

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| The server refused the phone's own redrawn photo. Apple's encoder writes an Exif block into every canvas JPEG, and the server refused Exif | First review. The gate was blind: Chromium's canvas writes no Exif | The server strips the tag blocks instead of refusing: [jpeg.ts](../app/src/jpeg.ts) keeps APP0, APP2 (colour profile) and APP14, drops APP1, APP3 to APP13, APP15 and comments | `test/photos.test.ts` with an Apple-encoded fixture, `test/apple-jpeg.ts` |
| The first version of the strip also dropped APP2, which lies between APP1 and APP13 | A unit test | APP2 kept by name | `test/photos.test.ts` |
| A redraw that returned nothing was a dead end | First review | A ladder of three ways to decode (`createImageBitmap` with `from-image`, without options, then `<img>`), two ways to encode (`toBlob`, then `toDataURL`), 20 s per way. Long edge 2048, quality 0.92, then 0.8 above 5 MB | `e2e/box.spec.ts` |
| Any upload failure filed the photo as unreadable | First review | Only a 415 or an empty redraw falls back to sending the original | `e2e/box.spec.ts` |
| A way that never answered left a ring turning, with every later photo waiting behind it | Review | The 20 s limit; a failed photo lets the next one go and is tried again later | `e2e/box.spec.ts` |
| Picking photos twice replaced the first pick | Test run | Picks add up, five at most (`MAX_PHOTOS`) | `e2e/box.spec.ts` |
| A refused message lost its photo without a word | Test run | A refused message gives back its words and photos, under a new id | `e2e/box.spec.ts` |

Limits in force: a redrawn photo up to 7,500,000 bytes; an original up to 100,000,000 bytes, streamed to the bucket and hashed on the way; originals are stored and never served.

**Which road a photo took** is recorded in an event (`how`, `why`). A failure on a real phone had no visible cause, and without this record there is nothing to debug.

## 5. Apple's engine against Chromium

The gate runs Chromium. Phones run Apple's engine. Several faults existed only in one.

| Fault | Where seen | Cure or rule |
|---|---|---|
| Canvas JPEG carries Exif on Apple, none on Chromium | Server refusing photos | Section 4 |
| `100%` height was measured over both rows of a grid; at 320 px a tall photo covered the words and the close button | Apple's engine | The large photo stands in a frame of its own (`.viewer-in`) |
| A CSS `mask` painted a brown block | Apple's engine; Chrome showed nothing wrong | The arrow is drawn with borders |
| `cqw` units need Safari 16; in an older one a photo frame collapsed to nothing | Reading the code against release notes | A `vw` or `px` size first, `cqw` inside `@supports (width: 1cqw)` ([living.css](../app/src/living.css)) |
| `\|\|=` stops the whole script on Safari 13 | Review | Avoid syntax newer than the oldest target; no build step rewrites it |
| Photos on their way are dropped when a page is left | Apple's engine | An absent photo keeps its size as padding and is asked again when the page shows |
| Screen wake lock is not available in an installed Home Screen app below iOS 18.4 ([WebKit bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)) | Review | The switch is not drawn there |
| The page's own microphone stops working after one dictation on recent iOS ([WebKit bug 321436](https://bugs.webkit.org/show_bug.cgi?id=321436)) | Real phone | No « Parler » button on iPhone or iPad; the keyboard's microphone is used. `e2e/iphone.spec.ts` presents an iPhone |

**Cure for the gap.** A second check drives the real test copy in the desktop's WKWebView with Apple-encoded photos (see [testing.md](testing.md)). It is not a phone. Claims about a phone need a run on a phone.

**CSS rule.** Look at every CSS change in both engines before the gate.

## 6. CSS and layout

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| The last message sat under the fixed composer | First review and test runs | Padding at the foot; scroll that accounts for the box | `e2e/box.spec.ts` |
| « Photo » and « Envoyer » were under 48 px tall | Test run | Minimum touch size 48 px | `e2e` size checks |
| Line breaks in a reply were not kept | Test run | `white-space: pre-wrap` on reply text | no test named |
| The page scrolled by itself and pulled the reader away from the line being read | A flaky browser test (section 14) | What the page adds or removes by itself never moves the line being read | `e2e/steady.spec.ts` |
| Images without stated sizes shifted the scroll as they loaded | Review | Give `width` and `height` | `e2e/steady.spec.ts` |
| A decoration crossed a small arrow on a welcome card, in both engines | Test run; the first report said « fine in Apple's engine » and the verifier corrected it | Redrawn | no test named |
| The box did not fit above the keyboard at large text with photos | Design and tests | How-to-speak hints give way to the first word typed; `visualViewport` sets the height | `e2e/box-fits.spec.ts` |

A keyboard in a browser test is simulated by redefining `visualViewport.height`. That proves the plumbing, not a phone's keyboard. The test files say so in their first lines.

## 7. Network failures and refusals

| Fault | Found by | Cure |
|---|---|---|
| A 4xx answer was treated as an outage and retried for ever, blocking every later message | Test run | A 4xx other than 401, 408 and 429 is a refusal (`refused` in [page/cuisine.mjs](../app/src/page/cuisine.mjs)). The message comes back to the box |
| The first thread read failing showed an empty chat with no line | Review | The offline line, a retry every 20 s, and at once on `visibilitychange`, `pageshow`, `focus` and `online`. The page frame is in the HTML, so the bar and box are drawn whatever the read says |
| The offline line promised to send what had not been written | Test run | One function (`sayOffline`) picks the line by what is waiting: a photo, a message, or nothing |

## 8. Prompts, tools and the real model

A stub model answers as scripted. It cannot show how a real one behaves. These came from real-model runs.

| Fault | Cure |
|---|---|
| A photographed page was readable only in the turn it arrived; the next turn had lost its contents | A photo not yet saved in a recipe is shown to the model for up to three turns |
| Merging a new page into a recipe replaced her lines | The prompt says to keep hers. The tool's report after a save lists what the save removed |
| `find_recipe` returned only the first match; a newer title containing an older one made the older unreachable | The search returns both; the tool takes an id |
| A save that only set « later » made a new version and card | No version without a change of content (`test/tools.test.ts`) |
| Placeholder values were written into recipes | `save_draft` refuses them |
| A dish photo with no words got two different answers in two places | One rule: name the dish as a question and save a draft |
| The model asked for details a cook had not offered, and wrote a photo's caption into the recipe's story | Two sentences of the prompt, then the whole suite run again before release |

**French strings.** The instructions are in English; every French word the user may read is quoted from the scripts. In the working copy, one test finds each quoted phrase of the fixed prompt in the design letter for letter, and another holds the fixed strings of `src/words.ts` to the same table.

**Publishing is not a tool.** No tool publishes, withdraws a published recipe or keeps a look. Those are the user's taps. This was a design rule and no run found a way around it.

## 9. Strict schemas

Tools are declared `strict: true`. An optional field is written as required with type `["string", "null"]`.

- **The fault.** The stand-in for the model accepts any schema. A tool set with too many union-typed parameters passed every test and was refused by the real model on every turn (19 union parameters).
- **The cure.** A test walks the tools exactly as they are sent: at most 16 parameters of a union type (14 used at the time of writing the test), at most 20 strict tools (8 used), no optional parameter (`test/turn.test.ts`).
- **The limits change with the model.** On the model in use the union limit does not apply in the same way; the count is kept anyway.
- **A new failure kind.** A model can end a call with `schema_enforcement_failed`. The output is discarded whole before any tool runs, the cost is recorded, and the turn ends as a passing failure with « Réessayer » ([kinds.ts](../app/src/kinds.ts), [turn.ts](../app/src/turn.ts)).
- **The rule.** After any change to a tool's shape, run the paid conversation suite once before it reaches the test copy.

## 10. Spending limits

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| A mutation that counted an open call as free left every test green | Review by mutation | A test of the reservation itself | `test/turn-opening-cap.test.ts`, `test/turn-nokey-cap.test.ts` |
| A test file passed the daily limit and failed | The gate | Tests give themselves a high limit; the limit's own tests set it | [vitest.config.ts](../app/vitest.config.ts) |
| The browser tests share one day and one database; the 200th call was refused | Browser run | The local server overrides the limit; the limit is held by unit tests | [e2e/serve.mjs](../app/e2e/serve.mjs) |

How it works ([cap.ts](../app/src/cap.ts)): before each call the turn reserves the worst case, the input priced at the cache-write rate plus `max_tokens` (8000) at the output rate. A turn makes at most 6 model calls. The SDK's retries are off; two retries of our own (0.5 s, 1 s) cover overload and short rate limits. A raise is a dated setting that expires by itself.

One attempt at `max_tokens` 8000 replaced « try short, then retry longer »: a call stopped at the limit is discarded whole, its text never shown and its tool never run.

## 11. The door and the owner's routes

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| A limit read in one step and written in another holds nothing | Design review | Each try is reserved by one conditional insert, before the comparison | `test/door-burst.test.ts` (twenty wrong tries at once from one address: five counted) |
| Every write route needs its `Origin` check | Review | A foreign or `null` origin is refused with 403 | `test/door.test.ts` |
| A page sent `Referrer-Policy: no-referrer`, so its own form arrived with `Origin: null` and was refused | Reading of the header | That one page says `same-origin`; the lock is unchanged ([her.ts](../app/src/her.ts)) | app tests |
| A malformed address answered 500 | Test run | Answered as not found | no test named |
| Messages quoting her could carry a door code typed into the chat | Design | Six-digit runs are masked before a message is quoted (`hideCode`, [telegram.ts](../app/src/telegram.ts)) | `test/him.test.ts` |

## 12. Data, exports and restores

| Fault | Found by | Cure | Held by |
|---|---|---|---|
| The whole table was built in memory three times over | Export review | Rows in pages of 200, files cut into parts of about 4 MiB | `test/export.test.ts` |
| A file over the host's size limit would block the backup commit | Export review | Originals above 45,000,000 bytes are marked `not_in_commit` | `test/export.test.ts` |
| One unreadable recipe or a failed freeze killed the whole night | Export review | Caught; the recipe is written as stored, with an alert | `test/export.test.ts` |
| One bad photo blocked every table | Export review | The tables are written anyway | `test/export.test.ts` |
| The restore checked a database name only, and applied migrations before refusing | Export review | The target's name and id are checked, and row counts, before any migration. A target holding rows the backup lacks is refused | `test-node/shape.test.ts` holds the script's two targets; no test named for the counts |
| A read-only count script could read the test database through an environment variable | Export review | `unset CLOUDFLARE_ENV` in the shared script header | `test-node/shape.test.ts` |
| A local restore left a full copy of the data in the project folder | Export review | A temporary folder, removed at exit | `test-node/shape.test.ts` |
| A title search with a `LIKE` pattern over D1's limit of 50 bytes made « Publier » fail on long titles | Review | Compare with `substr` ([recipes.ts](../app/src/recipes.ts)) | app tests |
| A migration could drop or rewrite data | Rule | Migrations are add-only; every table refuses `DELETE` by trigger, but the three that hold the door's counts; history tables refuse `UPDATE`. A test reads `sqlite_master`, so a new table without its trigger fails | `test-node/migrations.test.ts`, `test/triggers.test.ts` |

**Replay.** Every model call can be rebuilt from stored rows and photo hashes, byte for byte. `test/replay.test.ts` rebuilds the request and compares. This caught unchecked tool-result pairing when a turn had three or more calls.

**Rebuild from the backup alone.** `test/export.test.ts` loads a made-up export into an empty database and bucket and rebuilds a call from it.

## 13. Deploys and gates

| Fault | Found by | Cure |
|---|---|---|
| A test local run read the key from the shell's environment | Reading Wrangler's source | Every local step runs « sealed »: `env -i` with its own `HOME` (`sealed()` in [gate.sh](../app/scripts/gate.sh)). A shape test holds it |
| A deploy could take code that never passed | Design | The gate records the git tree of `app/`; the deploy refuses a tree not on record |
| A live deploy could skip the test copy | Design | Live requires the test copy's `/health` to show the same commit, and a WebKit record for it |
| A turn could be cut by a deploy | Design | The deploy refuses while a turn runs |
| A release could ship with no word to the user | Practice | The live deploy refuses a release with no new line of news unless told « rien pour elle » (`test-node/release-news.test.ts`) |
| `workers.dev` answered a script's default user agent with error 1010 | The deploy scripts | Scripts send their own `User-Agent` |
| Putting a secret creates a new Worker version | Rollback procedure | Never roll back past the last secret change. Never run `wrangler rollback` without an id |
| `d1 migrations apply` with no keyboard accepts its own confirmation | Reading the tool | The add-only shape protects the data, not the prompt |

The gate took 48 seconds early on, on a quiet computer, and 3 minutes 32 seconds with other work running. Later it took about 22 to 26 minutes, mostly the browser tests. A red gate costs a second whole run, so a flaky test is expensive.

One limit is known: the gate reads the tree once, at its start. Do not edit files while it runs.

## 14. Flaky browser tests

- **Settings.** One worker, one retry, `failOnFlakyTests`, every wait bounded, `forbidOnly` ([playwright.config.ts](../app/playwright.config.ts)). A test that passes on retry still fails the run.
- **A flaky test found a real fault.** A test passed once and then failed because an « scroll to the end » button's scroll was pulled back by the page. Skipping it would have hidden a bug.
- **Repeating does not prove much.** A test that fails one time in ten passes three times running 73 % of the time.
- **Shared state.** Most browser files write to one shared site, and some came to depend on what earlier files left. A redesign (parallel parts, a fresh site per file) was proposed; it is not part of release 5.
- **Time budget.** The global timeout grew from 5 to 30 minutes as the suite grew. Each test keeps its own 30 s.

## 15. Tests that prove less than their names

The review made nine one-line changes to the code, one at a time. All 141 unit tests of the time stayed green. This is mutation testing by hand, and it is a cheap review lens.

Rules that followed:

- **A strict stub.** It fails the test on a call nobody scripted and on a scripted call that never came (`test/stub-model.ts`).
- **A leak test is seen red once.** Put the leak in by hand, watch it fail, take it out.
- **Derive the list from the code.** A test of routes read the router with the TypeScript parser, so a new route could not be forgotten.
- **Do not write tests that comfort.** One test for the living home page asserted less than its name said; a review tightened it.
- **Someone else writes it.** A test of privacy between features was written by an agent who had written neither feature.

## 16. Wording

- Every French string the app shows is in one table and checked letter for letter against the design by a test (in the working copy only).
- A message that names a button uses the button's current words. A renamed button must rename every line that names it.
- One first action on the first screen. Two different suggested first steps confuse.
- A line that says a thing happened must be true when it is said. Three of the alert causes had no message at first, and one sentence said the owner was being told when the answer had failed.
- Stored messages are never rewritten. Old wording stored in the database is shown in today's words at read time, not edited in place (`test/welcome-old.test.ts`).

## 17. Agents checking agents

- **A reader who wrote none of it** found faults that no test had seen.
- **A second agent checks every finding above minor.** It changed rankings and corrected counts, including the tester's own.
- **Cite or do not claim.** A price, a limit or a term is read on the official page and dated in [research/](../research/). « It works » needs the test or the run that shows it.
- **Say what was not verified.** Each run note ends with that list. It is where « not a real phone » goes.
- **A fix proposed by a reviewer is a claim too.** One did not work as written.
- **A premise can be wrong.** A statement carried from one brief to the next can become a « fact » without anyone checking it. One was caught and withdrawn before anything was built on it.
- **A blind panel beats an argument** for looks: see [testing.md](testing.md).

## 18. Speed and size

| Fault | Cure | Held by |
|---|---|---|
| Reading the user's thread waited for seventeen database round trips | Four, the sign-in's included, in the order the route's comments ask for: what must be written first, the running turn, then the rest in one batch (`together` in [data.ts](../app/src/data.ts)) | `test/thread-trips.test.ts` |
| A long thread was sent whole | The last forty messages, then forty more on request, with no hole between them | `test/long-chat.test.ts` |
| Opening the page asked for every photo | Photos are asked for as the reader comes near them | `e2e/small.spec.ts` |
| Published photos were asked again at every page (`no-cache`) | `private, max-age=86400`. A withdrawn photo is refused by the site at once, but a phone that showed it may keep it for a day | `test/readers.test.ts` |
| A small copy that could not be made was retried at every view | Not tried again for an hour by that Worker instance; a reader waits five seconds at most | app tests of [small.ts](../app/src/small.ts), `test/small.test.ts` |
| A visit's row was written before the page was served | Written behind the answer, tried once more if refused, and the page is served anyway | app tests |

Measure before changing. The waits on the public pages were measured between builds of the app in the desktop's WebKit on a slowed line, with made-up recipes (`e2e/swift-measure.mjs`).

## 19. Messages to the owner

- **Fixed words.** Each alert cause has one fixed sentence, at most one message an hour over all, each cause once a day (`test/him.test.ts`).
- **A failed send is an event, and nothing else breaks.** A message is never sent again blindly, so an outage cannot turn into a flood.
- **The webhook checks three things in order:** the secret path (404), the secret header (401), then that the sender is the owner. The comparison is constant-time ([telegram.ts](../app/src/telegram.ts), `test/telegram.test.ts`).
- **A dead button misleads.** After a press is answered, a message whose button was used or has expired loses its buttons.
- **A test copy can only send.** One bot has one webhook. The live copy listens; the test copy is let through for one kind of message only.

## 20. Smaller rules that came out of runs

- A button on a card or a page must survive a failed touch: the line « Touche encore une fois. » and the second touch works.
- A question that was open when a recipe was taken back must leave no button behind.
- A recipe's title is trimmed, runs of spaces become one, length is counted in characters as read, and `<`, `>`, control characters and line breaks are refused; `&` is kept and escaped where drawn.
- Times are shown in Paris time in the request to the model, so that « hier » means what the user means.
- No `CHECK` constraint on any list of words: with add-only migrations a `CHECK` cannot change without rebuilding its table.
- A request body stays something the server can check. A count asserted by the page about photos the server never saw was designed, then removed.
