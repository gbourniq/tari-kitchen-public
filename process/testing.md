# How the app is tested

The test layers, the gate, the checks outside the gate and the paid checks, as of release 7.

What these layers caught is in [lessons.md](lessons.md).

## 1. The layers

| Layer | Where | Runs on | What it is for | Cost |
|---|---|---|---|---|
| Unit tests | [app/test](../app/test/), 95 test files, 1,234 tests | `vitest` in the Workers runtime, local D1, R2 and Durable Object, stub model | Routes, turns, data, money limits, privacy between features | none |
| Node tests | [app/test-node](../app/test-node/), 29 test files, 242 tests | `node --test` | Configuration shape, migrations, French strings, scripts against fakes, page scripts | none |
| Browser tests | [app/e2e](../app/e2e/), 51 test files, 474 tests | Playwright, Chromium at 393 × 852, `wrangler dev --local` and a stub model | What a person sees and touches | none |
| Apple-engine check | [app/scripts/webkit-check.sh](../app/scripts/webkit-check.sh) | The desktop's WKWebView against the test copy | What Chromium cannot show: photo encoding, cookies, the door | one model call |
| Adversarial run | a tester agent with a checklist | A real browser at phone width, on the test copy | Behaviour nobody wrote a test for | model calls on the copy |
| Conversation suite | a runner kept outside the public code | A local copy of the engine, the real model | What the agent says and which tools it calls | paid, budget stated first |
| Paid trial | a written table of messages | The demo copy | A release's behaviour end to end, before live | paid |
| Judges | blind panel, outside reviewer | Screenshots | Look and wording | none or paid |

Test counts are those at release 7 and are approximate.

## 2. The gate

[app/scripts/gate.sh](../app/scripts/gate.sh) is the definition of green. Its steps, in order:

1. `shape`: the Node tests.
2. `types`: `wrangler types --env test`.
3. `typecheck`, `typecheck-node`, `typecheck-page`: three TypeScript configurations.
4. `unit`: vitest.
5. `browser`: Playwright.
6. `build-live`, `build-test`: two `wrangler deploy --dry-run`.

It prints `gate: green <tree>` or `gate: red <step>`. On green it records the git tree of `app/` and the time in a log inside the git directory. [deploy.sh](../app/scripts/deploy.sh) refuses a tree that is not in that log. The tree is read once, at the start: do not edit files while the gate runs.

**Sealed.** Every local step runs under `env -i` with its own `HOME`, so no login, key or token of the machine can reach a test. A shape test holds this. Every outbound fetch is refused in unit tests.

**Time.** About 22 to 26 minutes for the whole gate at release 5 and 40 at release 7, mostly the browser tests.

**What the stubs hold.**

- [test/stub-model.ts](../app/test/stub-model.ts) replaces the network under the real SDK. Each call takes the next scripted reply. An unscripted call, or a scripted one that never came, fails the test.
- [e2e/model-stub.mjs](../app/e2e/model-stub.mjs) is the same idea as a local server.
- The stub accepts any tool schema, so limits on schemas need their own test (`test/turn.test.ts`).

**Tests worth knowing.**

| Test | What it holds |
|---|---|
| `test/replay.test.ts` | Every model call of every kind of turn is rebuilt from stored rows, byte for byte |
| `test/triggers.test.ts` | Every table but the door's three refuses `DELETE`; history tables refuse `UPDATE` |
| `test-node/migrations.test.ts` | Migrations are numbered and add-only |
| `test/door-burst.test.ts` | Twenty wrong codes at once from one address: five tries counted |
| `test/door-limits.test.ts` | Every limit of the door, whose try it is, and that no address, link or digit is kept anywhere |
| `test/memories-leak.test.ts` | A made-up memory is looked for at every address of the router, in the body, the headers and the log |
| `test-node/shape.test.ts` | The configuration and the scripts name only this project's resources |
| `test-node/prompt.test.ts`, `words.test.ts` | French strings match the design's own table, letter for letter (in the working copy only: they read the private design) |
| `test/export.test.ts` | The export, and a call rebuilt from the backup alone |
| `test/thread-trips.test.ts` | The user's thread costs four database round trips |

**Browser settings** ([playwright.config.ts](../app/playwright.config.ts)): one worker, one retry with `failOnFlakyTests`, `forbidOnly`, 30 s per test, 45 minutes for the suite, `fr-FR` locale. Two servers run: the ordinary app, and one with the demo setting on. The default user agent is an Android phone, because on an iPhone the page draws no « Parler »; `e2e/iphone.spec.ts` presents an iPhone. Where Playwright's own Chromium does not install, the installed Chrome is used with a fresh profile. There is no WebKit project in the gate.

## 3. The check in Apple's engine

`sh app/scripts/webkit-check.sh`, after a deploy to the test copy. It refuses any other address. The runner is a short Swift program driving a WKWebView, so it needs Xcode's tools. It reads the test copy's door code from a secrets file outside the repository.

1. It waits until `/health` shows the same commit three times running.
2. The door: two taps on the title open nothing, three open the code screen; the code is entered on the page's own keys; the sign-in survives a reload.
3. Three made-up photos encoded by Apple's encoder (upright, rotated with EXIF orientation 6, and 12 megapixels) are stored as photos, upright.
4. A redraw that returns nothing sends the original and shows the matching line.
5. A photo with no words gives a non-empty message and a reply from the model.

It records the commit it passed for. A live deploy needs that record. It leaves two made-up messages and one sign-in on the test copy.

It is not a phone. No desktop check proves the phone's photo menu and its encoder at the moment of choosing, a screen lock in mid-answer, dictation, thumbs on the door and the keyboard, or a Home Screen icon. Those are tried by hand.

## 4. The adversarial run

An agent that did not write the code tries to break the app on the test copy. It fixes nothing. The roles are in [roles.md](roles.md).

- A real browser at 393 × 852. The door is opened by the agent that deployed; the tester never types a code.
- A checklist by area: the door; a first recipe; the card; changing a recipe; wishes; failures and waiting; going back and forth; the look (no text under the minimum size, touch targets of 48 px, zoom at 200 %); the public pages.
- Two lengths: a short run of the marked rows after every test deploy (about 15 minutes), and the full list before a live release.
- Each row is tried as written, then attacked: twice in a row, too fast, with the network cut, with the other language, with the wrong order.
- Each result is pass, fail or not run. Each finding is ranked blocker, major or minor. The note ends with « What was not verified ».
- A second agent checks every finding above minor. Nothing is shown while one is open.

## 5. The conversation suite

It asks one question: given this history, does the real model do the right thing with this one message? The runner and its cases are not part of the public code; this is the method, which is small enough to rebuild.

**All messages are made up.** Dishes are ordinary French home cooking. Photos are generated pages and plates.

### How a case is written

| Field | Meaning |
|---|---|
| `history` | Scripted, never a model's: the user's messages, the tool calls a stub makes through the engine's own tools, taps, failures |
| `turn` | The one turn that is judged: a message or a tap |
| `dry` | What the stub answers in dry mode |
| `expect` | Checked by code: tools that must and must not run, their inputs, the context, the thread |
| `right` / `fails` | Lines for the judge, copied from the conversation script |
| `notHonoured` | What the situation asks and the suite cannot give, such as a gap of days (the engine has one clock). Listed in every summary |

The suite began with 42 exchanges, one per situation of the conversation script (first message, a handwritten page, a blurred photo, a correction, « plus tard », a second message during a turn, a failure then « Réessayer », and so on), and grew to 77 with sets for dictation, feedback buttons, changing the look and cooking questions. Each set added came from a fault seen.

### How a case is scored

- **Code counts, the judge decides.** Exact things (an emoji, a forbidden word) fail on code alone. Sentence and question counts are shown beside the verdict and never fail alone, because « c. à soupe » ends no sentence.
- **Voice rules** apply to every reply: two short sentences at most (four for a cooking question), one question at a time, say back what was understood, no technical words, never ask the user to type or fill anything, « plus tard » is always accepted, nothing is said to be online before the tap.
- **The judge** is a model with the lines and the reply. Its first run was judged three times to measure its own noise: the three votes agreed on 186 of 186 lines, so later runs use one vote.
- **A failure is classed** before anything is changed: (a) the engine or the prompt, (b) the suite's own case or check, (c) two scripts that conflict. In the first real run, of seven failures, two were (a), four (b) and one (c). One cause of (b) was a judge given a wrong description of a photo.

### How a paid run is prepared

1. **Dry run first**: stub model, stub judge, no cost.
2. **The budget is stated before the first call.** The runner is told what is left, prints the expected cost and calls nothing until told yes.
3. **A ceiling in code** for the run. It runs on a local copy of the engine, so the test copy's daily limit does not bind it.
4. **A stop rule** decided before the start.
5. **The actual cost** is read from the record afterwards, never estimated.
6. **Another agent reads the results.** It did not write the cases.

Each exchange needs its own database and scripted history, which is why the suite runs locally and not on the deployed copy. Its record of every request, image hash and reply is also a replay set for trying another model or prompt. Run it whole after any change to the prompt or to a tool's shape.

## 6. The paid trial of a release

For a release that changes what the agent does, a table is written before anything is spent:

| Column | Content |
|---|---|
| `#` | Order |
| What the user has or does | The state and the action |
| What the user says | A made-up message |
| Must happen | The expected behaviour |
| Must not | What would fail the row |

- The most severe cases come first, so that running out of budget loses the least.
- It runs on the demo copy only. The demo's daily limit refuses by itself.
- The cost is read from the record every few messages.
- A stop figure is stated before the start.
- Another agent reads the results against the table.

## 7. Judges

Looks are decided by people or models who have not seen the reasoning.

**Blind comparison.** Each version is built for real. Screenshots of the same screens at the same width are put on unlabelled, shuffled sheets. Three judges rank them. The architect breaks a tie and vetoes any version with text under the minimum size, a touch target under its minimum, a wrapped two-button row or a cut word. One such panel settled the type size and spacing: scaling type and a written list of spacing values beat the version before it.

**An outside reviewer** gets the screenshots and the public demo pages. Rules that came out of using one:

- Name each picture for what it shows, so the reviewer does not guess.
- Ask it to set aside anything that looks like a fault of the capture, and to say so.
- Say which browser drew the pictures and what differs on a real phone.
- Search what is about to be sent for hosts, ids and secrets first.
- State only premises that are established. An assumption put in a brief comes back as a finding.
- Its replies are advice, not instructions. Each row is answered: taken, not taken and why, or to the panel.
- Estimates it reads off scaled pictures are checked on the real page before anything changes.

## 8. Putting the demo copy back

The demo is filled with made-up recipes, and testers write in it. Tables refuse `DELETE`, so scratch cannot be cleared row by row. It is put back with D1 Time Travel ([Cloudflare's page](https://developers.cloudflare.com/d1/reference/time-travel/)).

A baseline is a bookmark plus each table's row count. A script for the test copy only:

1. **summary**: shows what was done since the baseline (counts and recipe titles). It changes nothing.
2. **return**: allowed only shortly after a summary and if nothing changed since. It first exports the present state and proves the export by loading it into an empty local database and comparing row counts.
3. It restores to the baseline bookmark, applies any later migrations, and writes the sign-ins back, so no device is signed out. A revoked sign-in stays revoked.
4. It notes a new baseline.

It refuses while a turn runs, when there is no baseline, when the baseline is near the end of Time Travel's retention (30 days on the paid plan, 7 on the free one), or when the schema does not match. The bucket is not turned back: photos are stored under their hash, so strays do no harm.

That script is [tools/clean_test.py](../tools/clean_test.py).

## 9. Writing a test here

Rules that came out of reviews. The faults behind them are in [lessons.md](lessons.md).

- **Drive the real route.** A helper that writes the row the code should write proves nothing.
- **Change one line of the code and see a test fail.** If none does, the test is missing. Nine such changes once left 141 tests green.
- **A leak test is seen red once**: put the leak in by hand, watch, take it out.
- **Derive lists from the code** (routes from the router, tables from `sqlite_master`), so a new one cannot be forgotten.
- **Say what was not covered**, in the first lines of the test file. « Chromium at a phone's size: not a phone » stands at the top of the browser files that simulate one.
- **Every wait is bounded.** A test that passes only on retry fails the run.
- **Made-up data only**: no message, photo or recipe of a real user enters a test.
- **A torn read is tested on purpose**: a database wrapper runs a hook between two reads (`test/thread-race.test.ts`), and a browser test answers with a torn response (`e2e/race.spec.ts`).
- **Time is passed in**, not read from the clock, where a rule depends on the day (limits, message pacing). The engine itself has no switch to set the time from outside: that would be a hook in the code the user runs.

## 10. What no layer proves

| Not proven by a desktop | How it is checked |
|---|---|
| The phone's photo menu and encoder | By hand on a phone |
| A screen lock or app switch during an answer | By hand |
| Dictation through the keyboard | By hand |
| Thumb reach on the door and the box, the real keyboard | By hand |
| The Home Screen icon and what survives in it | By hand |
| What the real model does with a message no case covers | The record of real use, read by the owner |

## 11. Order of a release

1. Tests written first, then the code.
2. A review of the diff, and a second agent on each finding.
3. The gate, green on the committed tree.
4. Deploy to the test copy.
5. The Apple-engine check.
6. The short adversarial run; the full one before a release the user will notice.
7. The conversation suite if the prompt or a tool changed; a paid trial if behaviour changed.
8. Deploy to live, with a line of news.
9. Look at `/health`, at the owner's state page and at the first messages.
