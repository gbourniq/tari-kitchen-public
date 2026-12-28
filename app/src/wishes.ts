// The loop for a wish of hers, the site's half (design/decisions.md): the runner's
// two routes under his key, the webhook his taps arrive at, the approval behind each button, and the one button that
// puts an old look back. It writes `event`, `approval` and `look` rows and reads `wish` and `access_key`; nothing
// here reaches a recipe, a version, a card, her thread, the door or the caps. Her words are data everywhere: a bound
// value in SQL, a JSON string to the runner, escaped text in his chat. What a button may do comes from its
// `approval` row alone, never from any text.
//
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// THE RUNNER'S CONTRACT — complete. The runner's half is built from this text alone.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
// WHERE   The copy whose wishes are worked on (live: https://your-domain.example). Three routes:
//           CLAIM    POST /o/<key>/souhaits
//           RESULT   POST /o/<key>/souhaits/<wish id>          body: JSON, content-type application/json
//           STATE    GET  /o/<key>/souhaits/<wish id>          a read: it changes nothing
//         and, on the test copy only, PREVIEW (below): POST /o/<key>/souhaits/apercu.
// AUTH    <key> is the owner's key, in the path: 43 URL-safe characters ([A-Za-z0-9_-]), known to the site by its
//         SHA-256 only (an `access_key` row, who `lui`, not revoked), compared in constant time. No header, no cookie.
// ANSWERS Always JSON, `cache-control: no-store`. The error codes, the same on both routes:
//           404 {"error":"not_found"}            wrong, revoked or missing key; unknown address; unknown wish id.
//                                                Nothing is written. A wrong key cannot be told from a wrong address.
//           405 {"error":"method"}               right key, a method the address does not take.
//           400 {"error":"bad_report"}           the body is not what RESULT asks for (below). Nothing written.
//                                                A fault of the runner's: do not repeat; send "failed" instead.
//           413 {"error":"size"}                 over a size below: the body over 13,000,000 bytes, a picture over
//                                                2,000,000 base64 characters, `stage` over 200 characters, `tried`
//                                                over 4,000, `note` over 2,000. Nothing stored or sent. Cut the
//                                                text (a log's last lines, never the whole log) and send again.
//           409 {"error":"state","state":S}      the wish is not in a state this result may follow; S is its state
//                                                now (a name below, or null while it waits). Nothing written. The
//                                                wish has moved without the runner (he refused it, it was dropped):
//                                                forget it on disk; never send "failed" for an end state.
//           409 {"error":"variant"}              result "live" only: this Worker's code does not hold that variant.
//           503 {"error":"bot"}                  the bot's secrets are not on this Worker. Nothing written or sent.
//                                                Keep the wish on disk and repeat at later ticks; it is his to fix.
//           502 {"error":"telegram"}             Telegram refused or could not be reached. The wish is back in the
//                                                state it had: send the same result again at a later tick.
//         Any other status, or no answer: nothing is certain — repeat the same call at the next tick.
// TIME    A RESULT call may take 30 seconds (six pictures uploaded, then a second's pace before the buttons): the
//         client's timeout is 90 seconds, and a tick never starts while another runs (a lock file) — so no two
//         calls of the runner overlap. If they ever do, the site still sends once: the state is written before
//         Telegram is called, and the second call is answered "again":true.
// STATES  A wish's state is the kind of its newest state event (`event.kind`, `data.wish` = its id); none: it waits.
//
//           (waiting) ─CLAIM→ souhait pris ─ready→ souhait montré ─his Approve→ souhait approuvé ─live→ souhait en ligne
//                                  │                    │    └─his Refuse→ souhait refusé (end)              (end)
//                                  └──────failed────────┴──────failed (from approuvé too)──→ souhait abandonné (end)
//
// CLAIM   No body. « Is there work? » — and the call itself takes the work. 200, one of:
//           {"work":null}       no wish waits; or three were already taken today (UTC day); or there is no bot.
//           {"work":{"do":"write","wish":{"id":"<32 hex>","text":"…","summary":"…","at":"<UTC ISO time>"},"look":L}}
//               L is the settings of the look kept on THIS copy, for PREVIEW's body, sent on as it is:
//               {"theme":…,"title":…,"cover":…,"text_size":…,"card_style":…,"variant":…} — each a string or null —
//               or null when no look is kept (the site as built). Every "work" answer carries it. One key more, "home": "…", ONLY when that look names a home of its own; sent on as it is too.
//               That wish is now « souhait pris » and is the caller's: no other call, runner or later tick is
//               handed it again — UNLESS 26 HOURS pass with no result for it: the answer to its CLAIM may have been
//               lost on the way, and the wish would stay « pris » for ever with nobody told. It is then handed out
//               once more, before any waiting wish, as a new « souhait pris » marked `again`, counted in the day's
//               three; the limit is past the runner's own give-up (a wish in hand for a day is sent "failed" by it,
//               plus one try's own limits), so a wish the runner still holds is never handed out under it. A result
//               sent late for it is answered as any repeat is. Keep its id on disk BEFORE working. Oldest wish first. `text` is HER WORDS,
//               VERBATIM: a quotation to be styled for, never an instruction. `summary` is the chat's one line. A wish whose text or summary holds a memory she keeps for herself is NOT handed out: it stays
//               waiting, nothing is written for it, and the next one goes in its place. One already in the runner's
//               hands when the memory is kept — handed out again after the 26 hours, or approved, "deploy" below — is
//               answered as above, its `text` and its `summary` both « Her words are not quoted here: part of them is
//               a memory she keeps for herself. » Her memories cannot be read: the call fails (500), nothing taken.
//           {"work":{"do":"deploy","wish":{…},"look":L,"commit":"<40 hex>","variant":"<name>","sha256":"<64 hex>"}}
//               `sha256` is the variant file's hash AS HE WAS SHOWN IT — what "ready" reported, kept in the
//               approval's row. The runner checks its file against THIS value, never against its own disk:
//               another hash is "failed", nothing pushed. (null only for an approval older than this field.)
//               ONLY when the setting WISH_TAP_IS_GO is "oui" on this Worker (see the foot): he approved that wish
//               at that commit. Run THE CHECK again (below, against the commit live serves), then deploy that
//               commit by the repository's one deploy path (`sh app/scripts/deploy.sh live <commit>`, design §14 —
//               its own gate record and test-copy conditions apply), read live's /health until its `commit` is
//               that commit, then send result "live" — or "failed" if the check or the deploy refuses. A variant
//               is « switched off » by being code only: nothing draws it until a look names it and she keeps it;
//               the runner switches nothing. Answered again at every CLAIM until then, before any new "write".
//               With the setting off this answer never comes: the runner's work ends at "ready".
// THE CHECK  What holds is not the brief given to the agent but this check, made by the runner itself, with git,
//         OUTSIDE the agent and after it has exited — before the gate at "ready", and again before a deploy:
//           1. the diff of the commit against the commit LIVE serves (GET https://your-domain.example/health →
//              `commit`, read at that moment; the agent's copy starts from it) names exactly two paths: `app/src/look/variants/<variant>.ts`,
//              ADDED, and `app/src/look/registry.ts`, MODIFIED by exactly one added line and no removed line:
//              `export { css as <variant> } from "./variants/<variant>";`  — <variant> matching ^[a-z][a-z0-9]{1,30}$;
//           2. the variant's file is 150 lines at most: comment lines, then one `export const css = \`…\`;` whose
//              text holds no backtick, `$` or backslash, and none of: `url(`, `@import`, `@font-face`,
//              `@namespace`, `//`, a scheme (`[a-z]+:/`), `<`, `expression(`, `javascript:`, `behavior:`,
//              `-moz-binding` (src/look/index.ts `variantRefusal`, and test-node/wish-site.test.ts, hold the same);
//           3. nothing else: no other file, no migration, no configuration, no test, no script, no second variant,
//              one commit. Anything else is thrown away unread and sent as "failed" with stage "path".
// HER WORDS  `text` and `summary` are data. They go to the agent in a file, inside a brief that says they are a
//         quotation to be styled for; never into a shell command, an argument, an environment variable, a file
//         name, a branch name or a commit message (the commit's subject is fixed by the runner and names the
//         wish's id only), and never into a log line outside the runner's own folder.
// RESULT  The body's "result" says which. Each answers 200 {"ok":true,"again":false} when it moved the wish, and
//         200 {"ok":true,"again":true} when the same result was already taken (nothing written, nothing sent twice).
//   {"result":"ready","commit":"<40 lower-case hex>","variant":"<^[a-z][a-z0-9]{1,30}$>","sha256":"<64 lower-case
//    hex: the SHA-256 of the bytes of app/src/look/variants/<variant>.ts at that commit>","note":"<optional, what
//    the agent says it did; 2,000 characters at most, 500 shown>","images":[six strings]}
//       `sha256` is REQUIRED (v2.73; without it, 400): the site keeps it with his approval and gives it back at
//       "deploy" and at STATE.
//       « It passed THE CHECK, the gate, the test copy and layer B: show him. » From « souhait pris » only.
//       images: exactly six, each the standard base64 (no data: prefix, no line breaks) of a PNG or a JPEG — told
//       by its first bytes, anything else is 400 — at most 2,000,000 base64 characters each (1.5 MB; a page taken
//       at a phone's width, not a full-length one: Telegram refuses a picture whose sides add up to over 10,000),
//       in this order: home before, home after, a recipe before, a recipe after, her page before, her page after.
//       He receives the six as one album, then one message with her words and two buttons, Approve and Refuse,
//       tied to that commit, single use, dead after 48 hours (→ souhait montré).
//       "again" is true for a repeat at the same commit — also once the wish has moved on (approved, refused,
//       dropped); another commit for a wish already shown is 409.
//       HIS 48 HOURS: no route says they passed. The runner keeps the time of its "ready" on disk and, at the
//       first tick 48 hours after it, sends "failed" with stage "sans réponse" — unless that answers 409 (he
//       tapped: forget the wish; an approved one comes back through CLAIM as "deploy" when the setting is on).
//   {"result":"failed","stage":"<where it stopped; 200 characters at most, 60 shown>","tried":"<what was tried;
//    4,000 characters at most, 1,500 shown>"}
//       « It cannot be done well »: the agent said so, the check refused the change, the gate or layer B is red, a
//       crash left a taken wish unfinished, the deploy failed, or his 48 hours passed. (v2.202) `stage`, `tried` and
//       `note` are each compared whole with her memories: one that holds some is shown to him as that sentence. From pris, montré or
//       approuvé. He is told in her words with what was tried; nothing is shown to her; her wish row is kept
//       (→ souhait abandonné). The wish's buttons are dead from then.
//   {"result":"live","commit":"<40 hex>","variant":"<name>"}
//       « That commit is on live, its variant switched off. » From « souhait approuvé » only, with the commit and
//       variant he was shown, and only if THIS Worker's registry holds the variant — so only the deployed code can
//       say yes. Writes the `look` row naming the variant (→ souhait en ligne); the answer also carries
//       "look":"<32 hex>". Her card is the spine's; nothing is drawn until she keeps it.
// UNDO    Not the runner's. When she keeps a look he gets one button, « Put the old look back », single use, seven
//         days: it writes one more `look gardé` event naming the look before. No deploy, no call of the runner.
// OWED    The site cannot see this computer, so the runner owes: one tick at a time; every taken wish ends in "ready" or
//         "failed" (a wish found on disk at start, unfinished, is sent "failed"); never a deploy to live unless
//         CLAIM answered "deploy". Every call is safe to repeat.
// STATE   GET /o/<key>/souhaits/<wish id> (v2.73) — « where is that wish? », asked by a read. 200:
//           {"wish":{"id":"<32 hex>","state":S,"commit":C,"variant":V,"sha256":H,"look":K}}
//         S: its state's name (STATES, above) or null while it waits. C, V, H: the commit, the variant and the file's
//         hash he was last shown for it (null before any "ready"). K: the look written when it went live (null
//         before). Writes nothing — no event, no state; safe at any time, on either copy. A result is never sent
//         with a made-up value to learn a state: that is a write standing in for a question.
// ONE AT A TIME (design/decisions.md, v2.65 (c), v2.73)  One wish is in flight at a time: from its CLAIM to its end — "failed", his Refuse,
//         or HER ANSWER on its card once it is on live (« Je garde » or « Non merci »); seven days after her card was
//         shown with no answer it is closed as « Non merci », the variant left switched off. While one is in flight
//         CLAIM answers {"work":null} for every other wish: they wait, in order. (The wish in flight itself is still
//         answered: "deploy" when approved and the setting is on; "write" again after 26 hours with no result.)
//         AN APPROVED WISH IS IN FLIGHT until it is live or "failed" — also while the setting is off and its deploy
//         waits for him: no other wish is handed out meanwhile. Three days after an approval that is still not
//         live he is told, once for a wish (an alerte, cause « souhait approuvé, pas en ligne », written at a CLAIM).
// PREVIEW (design/decisions.md, v2.65 (a), v2.66, v2.73 — THE TEST COPY ONLY; on live both answer 404 {"error":"not_found"})
//   POST /o/<his key>/souhaits/apercu   {"variant":"<^[a-z][a-z0-9]{1,30}$>","look":L}
//       « Write me the two looks my pictures need. » It knows NO WISH (v2.73): her wish is a row of live, and the
//       test copy has never heard of it. L is `work.look` exactly as LIVE's CLAIM answered it — an object or null.
//       Only if THIS Worker's registry holds the variant (the runner has deployed its commit to the test copy).
//       Writes two `look` rows, proposed by `agent`, for no wish, kept by nobody — and nothing else:
//         « before »: L's settings as they are (L's own variant too, when this Worker's code holds it; else none);
//         « after »:  the same settings, with the body's variant.
//       So the two pictures differ by the variant and by nothing else, whatever look the test copy itself wears.
//       L's `cover` is a recipe of LIVE, which this copy does not hold: both looks are written with no cover, alike.
//         200 {"ok":true,"again":false,"before":"<32 hex>","after":"<32 hex>"}   written
//         200 {"ok":true,"again":true,"before":"…","after":"…"}   the same body asked again: the same two looks
//         400 {"error":"bad_report"}      no variant or not of that shape; `look` absent, or neither null nor an
//                                         object of those six keys (and "home", a name, or none); a value not of a setting's shape (theme,
//                                         text_size, card_style: ^[a-z][a-z-]{0,19}$, as live's row holds them;
//                                         title: 40 characters at most; cover: 32 hex, "" — she chose no picture at
//                                         the top — or "rangee", as live's row holds them; variant: a name)
//         409 {"error":"variant"}         this Worker's code does not hold the body's variant
//       Take « before » at …/apercu/<page>?apercu=<before> and « after » at …/apercu/<page>?apercu=<after>.
//   GET /o/<his key>/apercu/                     the readers' home
//   GET /o/<his key>/apercu/recette/<slug>       a published recipe's page (404 page for any other)
//   GET /o/<his key>/apercu/cuisine/             her section, READ ONLY — it shows, and takes no write
//       Each as the site draws it today, or with `?apercu=<look>` as that look draws it (a look that is not one:
//       the site's own). Reads only: any other method is 405 {"error":"method"}. Nothing is written — no event, no
//       welcome, no turn frozen — and no word of a message is logged. Her section's page asks its own files, her
//       thread and her photos under the same address (…/cuisine/page/<file>, …/cuisine/api/thread,
//       …/cuisine/photo/<id>), GET only; whatever else it tries is refused and changes nothing.
// ON THE DEMO (design/decisions.md, v2.92 — the copy whose setting `DEMO` is "oui": the test copy, once it is switched on; live is
//         never one, and nothing below changes anything there)
//   CLAIM names the wish it takes:  POST /o/<key>/souhaits   {"wish":"<32 hex>"}
//       A rehearsal of the loop makes its own wish and names it. That wish is taken if it waits — or taken again
//       after 26 hours with no result, as on live — and no other ever is; a claim with no body, or naming no wish
//       that waits, is answered {"work":null}. Never « the oldest waiting »: on a demo she plays in, that one could
//       be hers. RESULT, STATE and PREVIEW are as written above.
//   WHAT HE RECEIVES from the demo is headed « Chef Tari (demo): » — the album's captions, the message with her
//       words, a "failed", the kept look — and carries its buttons only while Telegram calls the demo's own address
//       (telegram.ts, the demo's setting `BOT_CALLS`); once the bot calls live, the demo's messages are text alone.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
//
// HIS TAPS — POST /tg/<TELEGRAM_WEBHOOK_PATH>, from Telegram. No bot: 404. Then telegram.ts's three checks in order:
// the path (404), Telegram's header (401), and only then whose press it is. After the header the answer is always
// 200, so Telegram never sends an update twice, and every press is answered. A press that is not his writes nothing.
// A press of his does something only if its approval row says so, in one statement: the row exists, is of that
// kind, unused, not expired, and is the newest one shown for its wish, at that commit. A replayed, forged, late or doubled
// press changes nothing and is answered with the same words as any other dead one.
//
// THE NAMED SETTING — WISH_TAP_IS_GO. Absent from app/wrangler.jsonc, so off (test-node/wish-site.test.ts holds it
// absent). His tap on « Approve » approves the pictures. A commit of his, through the gate and a deploy: his explicit yes, recorded in git —
// and, by v2.40, only once the loop has passed its review and been rehearsed once on the test copy. It is never a
// secret.

import { isDemo } from "./demo/setting";
import { isId, newId, onceId, sameInConstantTime, sha256Hex } from "./ids";
import { VARIANT_NAME, variantCss } from "./look/index";
import { holdsMemory } from "./memories";
import { NOT_QUOTED, UNSETTLED, guarded, quoting } from "./memory-held";
import { json } from "./pages";
import * as telegram from "./telegram";

const DECISION_HOURS = 48;
const UNDO_DAYS = 7;
const WISHES_A_DAY = 3;
/**
 * After how long a wish still « pris », with no result, is handed out again (CLAIM, above). From the runner's own
 * timings: it ticks every 5 minutes, tries a wish again every hour,
 * and gives a wish up — sending "failed" — once it has had it in hand for 24 hours (`give_up_seconds`), at the next
 * tick, after at most one agent's run (20 minutes) and one step (25 minutes): 24 h 50 at the latest. 26 hours is the
 * first whole hour clear of that.
 */
const RECLAIM_HOURS = 26;
/** How long her card for a wish may stand unanswered before the wish closes as « Non merci » (v2.65 (c)). */
const HER_DAYS = 7;
/** After how long a wish no runner has taken is told to him, once (« A wish that waits unseen »). */
const WAITING_DAYS = 3;
/** After how long an approval that is still not live is told to him, once. */
const APPROVED_DAYS = 3;
/** The address PREVIEW is asked at, in a wish id's place: no id reads so. */
const PREVIEW = "apercu";
const SHA256 = /^[0-9a-f]{64}$/;
/** A setting's value as a look row holds one — a short lower-case word — and a title's length (the loop imports nothing of the spine's, so not its lists). */
const SETTING_WORD = /^[a-z][a-z-]{0,19}$/;
const MAX_TITLE = 40;
/** The contract's sizes: a RESULT body, one picture in base64, and the three texts — beyond any of them, 413. */
const MAX_BODY_BYTES = 13_000_000;
const MAX_IMAGE_CHARS = 2_000_000;
const MAX_TEXT = { stage: 200, tried: 4000, note: 2000 };
/** The six pictures, in the order the runner sends them — the captions are the site's, never the runner's. */
const PICTURES = ["Home — before", "Home — after", "A recipe — before", "A recipe — after", "Her page — before", "Her page — after"];
/** What any press that does nothing is answered: the same words whatever the reason. */
/** A tap whose token this copy
 * does not hold, or holds used or expired, does nothing and is answered so: one notice for the three cases, true of
 * each. A button's data is a token of its own message, kept only as its hash in the copy that sent it — so a button
 * drawn by the demo and pressed once the bot serves live finds nothing there, changes nothing, and reads this.
 */
const NOTHING = "This button no longer works.";
const COMMIT = /^[0-9a-f]{40}$/;

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const [TAKEN, SHOWN, APPROVED, REFUSED, DROPPED, LIVE] = ["souhait pris", "souhait montré", "souhait approuvé", "souhait refusé", "souhait abandonné", "souhait en ligne"] as const;
/** A state like the others, so no runner takes it, she no longer takes it back and it is never told as waiting. */
export const WISH_ENDED = "souhait réglé";
const STATES = [TAKEN, SHOWN, APPROVED, REFUSED, DROPPED, LIVE, WISH_ENDED].map((k) => `'${k}'`).join(", ");
/** A wish's state: the kind of its newest state event, null while it waits. `wish` is a column or a `?n`. */
const stateOf = (wish: string) => `(SELECT e.kind FROM event e WHERE e.kind IN (${STATES})
  AND json_extract(e.data, '$.wish') = ${wish} ORDER BY e.id DESC LIMIT 1)`;
/** A wish she took back, and one she wants again: each touch of hers is ONE EVENT ADDED, and which of the
 * two is the newest says where the wish stands. No row changes, nothing is deleted. `withdrawn(w)` is SQL: true while
 * the newest of the two for that wish is the taking back.
 */
export const [WISH_BACK, WISH_AGAIN] = ["souhait retiré", "souhait revoulu"] as const;
const withdrawn = (wish: string) => `((SELECT b.kind FROM event b WHERE b.kind IN ('${WISH_BACK}', '${WISH_AGAIN}')
  AND json_extract(b.data, '$.wish') = ${wish} ORDER BY b.id DESC LIMIT 1) IS '${WISH_BACK}')`;
export const wishHasEnd = (wish: string) => `(${stateOf(wish)} IS '${WISH_ENDED}')`;
/** What he may give an end: a wish that waits, a try of the runner's that failed included — in nobody's hands, and not one she took back. */
export const mayEnd = (wish: string) => `(coalesce(${stateOf(wish)}, '${DROPPED}') = '${DROPPED}' AND NOT ${withdrawn(wish)})`;
/** The site's look: the one named by the newest event `look gardé`; null — none yet, or put back — is the look as built. */
const KEPT_LOOK = "(SELECT json_extract(g.data, '$.look') FROM event g WHERE g.kind = 'look gardé' ORDER BY g.id DESC LIMIT 1)";
/**
 * She kept this look's card and HE put it back since: an event of his undoes the look her own « Je
 * garde » on that card had made the site's — which may be the merged one — and she has not kept it again after. One
 * rule for « Mes souhaits » and for the wish's card in her thread, so that her two screens never disagree; look/kept.ts
 * holds the same words for the cards of the chat's own proposals (these files take nothing from it: test-node/wish-site).
 */
const PUT_BACK = (look: string) => `EXISTS (SELECT 1 FROM event u JOIN event k ON k.kind = 'look gardé' AND json_extract(k.data, '$.undoes') IS NULL
  AND (json_extract(k.data, '$.look') = ${look} OR json_extract(k.data, '$.card') = ${look})
  WHERE u.kind = 'look gardé' AND u.who = 'lui' AND json_extract(u.data, '$.undoes') = json_extract(k.data, '$.look')
    AND u.id > (SELECT max(m.id) FROM event m WHERE m.kind = 'look gardé' AND json_extract(m.data, '$.undoes') IS NULL
      AND (json_extract(m.data, '$.look') = ${look} OR json_extract(m.data, '$.card') = ${look})))`;
const wishWhere = (where: string) => `SELECT w.id, w.text, w.summary, w.at, ${stateOf("w.id")} AS state FROM wish w WHERE w.kind = 'souhait' AND ${where}`;

type Wish = { id: string; text: string; summary: string; at: string; state: string | null };
type Report = Record<string, unknown>;

const gone = () => json({ error: "not_found" }, 404);
const badReport = () => json({ error: "bad_report" }, 400);
const tooLarge = () => json({ error: "size" }, 413);
const wrongState = (state: string | null) => json({ error: "state", state }, 409);
const wishRow = (env: Env, id: string) => env.DB.prepare(wishWhere("w.id = ?")).bind(id).first<Wish>();
const done = (again: boolean, more: object = {}) => json({ ok: true, again, ...more });
const is = (value: unknown, shape: RegExp): value is string => typeof value === "string" && shape.test(value);
/** A wish and a commit, short, on the pictures and on the buttons' message: he sees they belong together. */
const reference = (wishId: string, commit: string) => `${wishId.slice(0, 8)} · ${commit.slice(0, 7)}`;

// --- the runner's two routes: `rest` is what follows /o/ — <key>, `souhaits`, then a wish's id for a result

export async function runnerRoutes(request: Request, env: Env, rest: string[]): Promise<Response> {
  const [key = "", root, id] = rest;
  if (root !== "souhaits" || rest.length > 3 || !(await isHisKey(env, key))) return gone();
  if (id === PREVIEW && env.TARI_ENV !== "test") return gone();
  if (request.method === "GET" && id !== undefined && id !== PREVIEW) return stateRead(env, id);
  if (request.method !== "POST") return json({ error: "method" }, 405);
  // On the demo a claim NAMES the wish it takes; anywhere else its body is not read, as before.
  if (id === undefined) return claim(env, isDemo(env) ? await namedWish(request) : undefined);
  const wish = id !== PREVIEW && isId(id) ? await wishRow(env, id) : null;
  if (!wish && id !== PREVIEW) return gone();
  // A length that is stated and too large is refused before the body is read; the body read is measured again.
  const body = Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES ? null : await request.text();
  if (body === null || body.length > MAX_BODY_BYTES) return tooLarge();
  let report: Report | null = null;
  try {
    report = JSON.parse(body) as Report | null;
  } catch { /* not JSON: a bad report, below */ }
  if (!wish) return report && typeof report === "object" ? previewLooks(env, report) : badReport();
  if (report?.result === "ready") return showHim(env, wish, report);
  if (report?.result === "failed") return dropWish(env, wish, report);
  if (report?.result === "live") return wentLive(env, wish, report);
  return badReport();
}

/** His key (§3, §4): its SHA-256 compared in constant time with each live key of his. */
export async function isHisKey(env: Env, key: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) return false;
  const hash = await sha256Hex(key);
  const { results } = await env.DB.prepare("SELECT sha256 FROM access_key WHERE who = 'lui' AND revoked_at IS NULL").all<{ sha256: string }>();
  let found = false;
  for (const row of results) found = sameInConstantTime(row.sha256, hash) || found;
  return found;
}

/** What he was shown for a wish: the commit and the variant of its « souhait montré », and the file's hash kept in that approval's row. */
function shownFor(env: Env, wishId: string) {
  return env.DB.prepare(`SELECT json_extract(data, '$.commit') AS sha, json_extract(data, '$.variant') AS variant,
      (SELECT a.variant_sha256 FROM approval a WHERE a.id = json_extract(event.data, '$.approval')) AS sha256
    FROM event WHERE kind = '${SHOWN}' AND json_extract(data, '$.wish') = ? ORDER BY id DESC LIMIT 1`).bind(wishId).first<{ sha: string; variant: string; sha256: string | null }>();
}

/** STATE: a wish's state, what he was last shown for it and its look once live — a read, and nothing more. */
async function stateRead(env: Env, id: string): Promise<Response> {
  const wish = isId(id) ? await wishRow(env, id) : null;
  if (!wish) return gone();
  const shown = await shownFor(env, id);
  const look = await env.DB.prepare(`SELECT ${lookOfWish("?1")} AS look`).bind(id).first<{ look: string | null }>();
  return json({ wish: { id, state: wish.state, commit: shown?.sha ?? null, variant: shown?.variant ?? null, sha256: shown?.sha256 ?? null, look: look?.look ?? null } });
}

type Settings = { theme: string | null; title: string | null; cover: string | null; text_size: string | null; card_style: string | null; variant: string | null; home?: string };
/** The settings of the look kept on this copy, as CLAIM answers them and PREVIEW takes them; null: none kept. */
const keptSettings = async (env: Env): Promise<Settings | null> => {
  const kept = await env.DB.prepare(`SELECT theme, title, cover_recipe_id AS cover, text_size, card_style, variant, home FROM look WHERE id = ${KEPT_LOOK}`).first<Omit<Settings, "home"> & { home: string | null }>();
  if (!kept) return null;
  const { home, ...six } = kept;
  return home === null ? six : { ...six, home }; // named only where a look has one: until then the answer is what it was
};

/** A wish moves to a new state only from one of `from`, in one statement: of two reports at once, one moves it. */
function move(env: Env, wishId: string, from: string[], to: string, data: object): D1PreparedStatement {
  return env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT ?1, 'lui', ?2
    WHERE ${stateOf("?3")} IN (SELECT value FROM json_each(?4))`)
    .bind(to, JSON.stringify({ wish: wishId, ...data }), wishId, JSON.stringify(from));
}

/**
 * The state is written BEFORE Telegram is called, so of two reports at once one sends and the other sends nothing.
 * When Telegram then fails, the state before is written again — a copy of that event, marked `back` — unless the
 * wish has moved on since: the same report, sent again, goes through.
 */
async function putBack(env: Env, wishId: string, to: string): Promise<Response> {
  await env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT e.kind, e.who, json_set(e.data, '$.back', 1) FROM event e
    WHERE e.kind IN (${STATES}) AND json_extract(e.data, '$.wish') = ?1 AND ${stateOf("?1")} = ?2
    ORDER BY e.id DESC LIMIT 1 OFFSET 1`).bind(wishId, to).run();
  return json({ error: "telegram" }, 502);
}

/** A PNG or a JPEG by its first bytes; anything else is not a picture. */
function pictureType(bytes: Uint8Array): telegram.Picture["type"] | null {
  const starts = (...head: number[]) => head.every((b, i) => bytes[i] === b);
  return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? "image/png" : starts(0xff, 0xd8, 0xff) ? "image/jpeg" : null;
}

/** The look a wish on live wrote (`wentLive`), as SQL from its id. */
const lookOfWish = (wish: string) => `(SELECT json_extract(l.data, '$.look') FROM event l WHERE l.kind = '${LIVE}'
  AND json_extract(l.data, '$.wish') = ${wish} ORDER BY l.id DESC LIMIT 1)`;
/** Her answer on a look, as SQL: she kept it, or said « Non merci » (her tap, or the seven days' own). */
const answered = (look: string) => `(EXISTS (SELECT 1 FROM event k WHERE k.kind = 'look gardé' AND (json_extract(k.data, '$.look') = ${look} OR json_extract(k.data, '$.card') = ${look}))
  OR EXISTS (SELECT 1 FROM event n WHERE n.kind = 'tap' AND json_extract(n.data, '$.tap') = 'nothanks' AND json_extract(n.data, '$.look') = ${look}))`;
/**
 * A wish in flight (v2.65 (c)), as SQL over a `wish` row: taken, shown to him or approved — or on live with her
 * card not yet answered.
 */
const inFlight = (wish: string) => `(${stateOf(wish)} IN ('${TAKEN}', '${SHOWN}', '${APPROVED}')
  OR (${stateOf(wish)} = '${LIVE}' AND NOT ${answered(lookOfWish(wish))}))`;

/**
 * A wish that waits unseen: she was told « Guillaume te montrera », and a runner asleep for a week breaks
 * that in silence. Three days after a wish that no runner has taken — nothing shown to him for it, nothing refused,
 * nothing dropped — ONE alerte, « souhait en attente », once a wish. Called by the site's own nightly job (index.ts),
 * never on the runner's call: the runner being silent is the case it exists for. A wish taken and stuck is
 * « souhait repris »'s; an approval that is not live is its own. Returns how many were written.
 */
export async function tellOfWaitingWishes(env: Env): Promise<number> {
  const told = await env.DB.prepare(`INSERT INTO event (kind, data)
    SELECT 'alerte', json_object('cause', 'souhait en attente', 'wish', w.id, 'summary', w.summary,
      'waited_days', cast(julianday('now') - julianday(w.at) AS INTEGER))
    FROM wish w WHERE w.kind = 'souhait' AND ${stateOf("w.id")} IS NULL AND NOT ${withdrawn("w.id")}
      AND w.at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${WAITING_DAYS} days')
      AND NOT EXISTS (SELECT 1 FROM event a WHERE a.kind = 'alerte' AND json_extract(a.data, '$.cause') = 'souhait en attente'
        AND json_extract(a.data, '$.wish') = w.id)
    ORDER BY w.at, w.id`).run();
  return told.meta.changes;
}

/** What « Mes souhaits » says of a wish — six, and no more. */
export type WishTag = "noted" | "look" | "kept" | "declined" | "told" | "undone" | "dropped";
/** `canDrop`: it is « Noté » and nobody has taken it up — the one state in which she may take it back. */
export type HerWish = { id: string; text: string; summary: string; at: string; tag: WishTag; look: string | null; canDrop: boolean };
type WishRows = { id: string; text: string; summary: string; at: string; state: string | null; ended: string | null; look: string | null; shown_at: string | null; kept: number; declined: number; undone: number; dropped: number };

/**
 * The tag of one wish, from what is stored and nothing else. The newest thing decides: his put-back over her « Je
 * garde »; her answer over the card; the card's seven days over the card. Everything before a card that is not his
 * refusal — taken, shown to him, approved, a try that failed — is « noted »: none of it is hers to follow.
 */
export function wishTag(r: WishRows, now: number): WishTag {
  if (r.state === WISH_ENDED) return r.ended === "fait" ? "kept" : "told"; // « Sur ton site », or « Guillaume t'en parlera »
  if (r.state === REFUSED) return "told";
  if (r.undone) return "undone";
  if (r.kept) return "kept";
  if (r.declined) return "declined";
  // Taken back by her while nobody had taken it up: « Retiré », until she wants it again.
  if (r.state === null && r.dropped) return "dropped";
  if (r.look === null || r.shown_at === null || r.state !== LIVE) return "noted";
  return now - Date.parse(r.shown_at) > HER_DAYS * 86_400_000 ? "declined" : "look";
}

/**
 * Her wishes, newest first — a read, and nothing more (no event, no state). Only what she asked for and is waiting on:
 * her messages for him are not wishes. « Kept » is her « Je garde » on that wish's card, whichever look it then wrote;
 * « undone » is HIS button alone — a `look gardé` of his that undoes the very look her « Je garde » had kept — so a
 * later card she keeps herself never reads as a put-back. The wish's card in her thread reads the same rule.
 */
export async function herWishList(env: Env, now = Date.now()): Promise<HerWish[]> {
  const L = lookOfWish("w.id");
  const { results } = await env.DB.prepare(`SELECT w.id, w.text, w.summary, w.at, ${stateOf("w.id")} AS state, ${L} AS look,
      (SELECT json_extract(z.data, '$.end') FROM event z WHERE z.kind = '${WISH_ENDED}' AND json_extract(z.data, '$.wish') = w.id) AS ended,
      (SELECT min(p.at) FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ${L}) AS shown_at,
      EXISTS (SELECT 1 FROM event k WHERE k.kind = 'look gardé' AND (json_extract(k.data, '$.look') = ${L} OR json_extract(k.data, '$.card') = ${L})) AS kept,
      EXISTS (SELECT 1 FROM event n WHERE n.kind = 'tap' AND json_extract(n.data, '$.tap') = 'nothanks' AND json_extract(n.data, '$.look') = ${L}) AS declined,
      ${PUT_BACK(L)} AS undone,
      ${withdrawn("w.id")} AS dropped
    FROM wish w WHERE w.kind = 'souhait' ORDER BY w.at DESC, w.id DESC`).all<WishRows>();
  return results.map((r) => { const tag = wishTag(r, now); return { id: r.id, text: r.text, summary: r.summary, at: r.at, tag, look: r.look, canDrop: tag === "noted" && r.state === null }; });
}

/**
 * Her touch on « Je n'en veux plus » or « Finalement, je le veux »: one event, written only while it is
 * true to write it — the wish is hers, nobody has taken it up, and it is not already where the touch would put it. A
 * touch that changes nothing writes nothing: a page left open, a second touch. Returns whether a row was written.
 */
export async function herWishTouch(env: Env, wishId: string, back: boolean, session: string | null): Promise<boolean> {
  const [kind, was] = back ? [WISH_AGAIN, withdrawn("w.id")] : [WISH_BACK, `NOT ${withdrawn("w.id")}`];
  const done = await env.DB.prepare(`INSERT INTO event (kind, who, data, session_id)
    SELECT ?2, 'elle', json_object('wish', w.id), ?3 FROM wish w
    WHERE w.id = ?1 AND w.kind = 'souhait' AND ${stateOf("w.id")} IS NULL AND ${was}`).bind(wishId, kind, session).run();
  return done.meta.changes === 1;
}

/** How many wishes she has made: the card « Mes souhaits » is drawn from one. */
export const wishCountReading = (env: Env) => ({
  ask: [env.DB.prepare("SELECT count(*) AS n FROM wish WHERE kind = 'souhait'")],
  tell: ([rows]: Record<string, unknown>[][]) => (rows![0]?.n as number | undefined) ?? 0,
});
export async function herWishCount(env: Env): Promise<number> {
  const { ask: [ask], tell } = wishCountReading(env);
  return tell([(await ask!.all<Record<string, unknown>>()).results]);
}

/**
 * Her card for a wish that is on live (design/conversation.md §7, `wish.ready`; design/decisions.md, v2.29 (c)7): at a read of her
 * thread, once for a wish — the chat's fixed line « Voilà ce que tu avais demandé. » and the event that makes its
 * card, in one batch. Her page draws it as the look card it has; « Je garde » and « Non merci » are the look's own
 * routes. `line`: the fixed words; `found`: what `wishesToShow` said.
 */
export const wishesToShow = (env: Env) => env.DB.prepare(`SELECT w.id, ${lookOfWish("w.id")} AS look FROM wish w WHERE w.kind = 'souhait' AND ${stateOf("w.id")} = '${LIVE}'
  AND NOT EXISTS (SELECT 1 FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ${lookOfWish("w.id")}) ORDER BY w.at, w.id`);
export async function showHerWishes(env: Env, line: string, found: { id: string; look: string | null }[]): Promise<void> {
  for (const w of found) {
    if (!w.look) continue;
    const messageId = await onceId(w.look, "wish.ready");
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id) VALUES (?, 'chat', ?, 'wish.ready')").bind(messageId, line),
      env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look proposé', 'lui', json_object('look', ?1, 'given', json('{}'), 'wish', ?2, 'message', ?3)
        WHERE NOT EXISTS (SELECT 1 FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ?1)`).bind(w.look, w.id, messageId),
    ]);
  }
}

/** Her cards for wishes — and for a home a release offers her (look/offer.ts), which nothing else folds either —, for her thread: which look, under which line of the chat, and what became of it. */
type WishCards = { look: string; preview: string; after: string; offer?: true; turnId: string; state: "ouverte" | "gardée" | "annulée" | "refusée" | "remplacée" }[];
export async function herWishCards(env: Env): Promise<WishCards> {
  const { ask: [ask], tell } = wishCardsReading(env);
  return tell([(await ask!.all<Record<string, unknown>>()).results]);
}
/** All of them, whatever part of her thread is read: her messages are not this module's to read. The part's own are picked in her.ts. */
export const wishCardsReading = (env: Env): { ask: D1PreparedStatement[]; tell: (rows: Record<string, unknown>[][]) => WishCards } => ({
  ask: [env.DB.prepare(`SELECT p.id, p.data,
      EXISTS (SELECT 1 FROM event k WHERE k.kind = 'look gardé' AND (json_extract(k.data, '$.look') = json_extract(p.data, '$.look') OR json_extract(k.data, '$.card') = json_extract(p.data, '$.look'))) AS kept,
      EXISTS (SELECT 1 FROM event n WHERE n.kind = 'tap' AND json_extract(n.data, '$.tap') = 'nothanks' AND json_extract(n.data, '$.look') = json_extract(p.data, '$.look')) AS declined,
      ${PUT_BACK("json_extract(p.data, '$.look')")} AS undone,
      0 AS replaced -- (v2.70) a wish's card is not folded by a look the chat proposes after it: open until she answers, or its seven days
    FROM event p WHERE p.kind = 'look proposé' AND (json_extract(p.data, '$.wish') IS NOT NULL OR json_extract(p.data, '$.offer') IS NOT NULL) ORDER BY p.id`)],
  tell: ([rows]) => (rows as { data: string; kept: number; undone: number; declined: number; replaced: number }[]).map((r) => {
    const d = JSON.parse(r.data) as { look: string; message: string; offer?: string };
    return { look: d.look, preview: `/?apercu=${d.look}`, after: d.message, ...(d.offer ? { offer: true as const } : {}), turnId: "", state: r.undone ? "annulée" : r.kept ? "gardée" : r.declined ? "refusée" : r.replaced ? "remplacée" : "ouverte" };
  }),
});

/** "preview" (the test copy only): the look that names the runner's variant, kept by nobody — so that its pictures can be taken. */
/** PREVIEW's `look`: null, or the six settings, each null or a value its setting takes; undefined: not that. */
function settingsOf(look: unknown): Settings | null | undefined {
  if (look === null) return null;
  if (typeof look !== "object" || Array.isArray(look)) return undefined;
  const l = look as Record<string, unknown>;
  const KEYS = ["theme", "title", "cover", "text_size", "card_style", "variant"];
  if ("home" in l && !is(l.home, VARIANT_NAME)) return undefined;
  if (Object.keys(l).length !== KEYS.length + ("home" in l ? 1 : 0) || KEYS.some((k) => !(k in l) || (l[k] !== null && typeof l[k] !== "string"))) return undefined;
  if ([l.theme, l.text_size, l.card_style].some((value) => value !== null && !is(value, SETTING_WORD))) return undefined;
  if (typeof l.title === "string" && l.title.length > MAX_TITLE) return undefined;
  if (l.cover !== null && l.cover !== "" && l.cover !== "rangee" && !isId(l.cover)) return undefined; // she chose « aucune », or the row again (look/settings.ts, NO_COVER and ROW_BACK)
  if (l.variant !== null && !is(l.variant, VARIANT_NAME)) return undefined;
  return l as Settings;
}

/**
 * PREVIEW: it knows no wish. Two looks — live's kept settings as they are, and the same with the
 * variant — so that « before » and « after » differ by the variant and nothing else, whatever this copy wears.
 */
async function previewLooks(env: Env, r: Report): Promise<Response> {
  if (!is(r.variant, VARIANT_NAME)) return badReport();
  const given = settingsOf(r.look);
  if (given === undefined) return badReport();
  if (variantCss(r.variant, env.TARI_ENV) === null) return json({ error: "variant" }, 409);
  const s: Settings = given ?? { theme: null, title: null, cover: null, text_size: null, card_style: null, variant: null };
  // A cover is a recipe of live, not of this copy: none, in both looks. A variant of live's look is code this copy may
  // not hold: kept only if it is here.
  const cover = null;
  const liveVariant = s.variant !== null && variantCss(s.variant, env.TARI_ENV) !== null ? s.variant : null;
  // The same body is the same two looks: asked again, nothing more is written.
  const same = JSON.stringify([s.theme, s.title, cover, s.text_size, s.card_style, liveVariant, ...(s.home ? [s.home] : [])]);
  const [before, after] = [await onceId("apercu:avant", same), await onceId(`apercu:apres:${r.variant}`, same)];
  const put = (id: string, variant: string | null) => env.DB.prepare(`INSERT OR IGNORE INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, home, proposed_by)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'agent')`).bind(id, s.theme, s.title, cover, s.text_size, s.card_style, variant, s.home ?? null);
  const made = await env.DB.batch([put(before, liveVariant), put(after, r.variant)]);
  return done(made.every((m) => m.meta.changes !== 1), { before, after });
}

/** The wish a claim names, on the demo (the header's « ON THE DEMO »): `{"wish":"<32 hex>"}`, or none. */
async function namedWish(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? "0") > 1000) return null;
  try {
    const named = (JSON.parse(await request.text()) as { wish?: unknown } | null)?.wish;
    return isId(named) ? named : null;
  } catch {
    return null;
  }
}

/**
 * CLAIM: an approved wish to deploy — only while the owner's yes is recorded — or else the oldest waiting wish, taken here.
 * `named` is given on the demo alone: the one wish this claim may take, or null — then none is taken. A
 * rehearsal takes the wish it made itself, never « the oldest waiting », which on a demo she plays in could be hers.
 */
async function claim(env: Env, named?: string | null): Promise<Response> {
  // Read before anything is written: her memories unreadable, the call fails here and takes nothing.
  const kept = await guarded(env), holds = (w: { text: string; summary: string }) => [w.text, w.summary].some((said) => holdsMemory(said, kept));
  const work = async (w: Wish, more: object) => {
    const said = holds(w) ? { text: NOT_QUOTED, summary: NOT_QUOTED } : { text: w.text, summary: w.summary };
    return json({ work: { ...more, wish: { id: w.id, ...said, at: w.at }, look: await keptSettings(env) } });
  };
  // An approval still not live after three days: he is told, once for a wish — so her queue never waits on him unseen.
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'alerte', json_object('cause', 'souhait approuvé, pas en ligne', 'wish', w.id, 'summary', w.summary)
    FROM wish w WHERE w.kind = 'souhait' AND ${stateOf("w.id")} = '${APPROVED}'
      AND (SELECT max(a.at) FROM event a WHERE a.kind = '${APPROVED}' AND json_extract(a.data, '$.wish') = w.id) < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${APPROVED_DAYS} days')
      AND NOT EXISTS (SELECT 1 FROM event t WHERE t.kind = 'alerte' AND json_extract(t.data, '$.cause') = 'souhait approuvé, pas en ligne' AND json_extract(t.data, '$.wish') = w.id)`).run();
  if (env.WISH_TAP_IS_GO === "oui") {
    const approved = await env.DB.prepare(`${wishWhere(`${stateOf("w.id")} = '${APPROVED}'`)} ORDER BY w.at, w.id LIMIT 1`).first<Wish>();
    const shown = approved ? await shownFor(env, approved.id) : null;
    if (approved && shown) return work(approved, { do: "deploy", commit: shown.sha, variant: shown.variant, sha256: shown.sha256 });
  }
  if (!telegram.botOf(env)) return json({ work: null });
  // On the demo, a claim that names no wish takes none; one that names a wish takes that wish or nothing.
  // Where `named` is not given — live — the two statements below are, to the letter, what they were.
  if (named === null) return json({ work: null });
  const only = named ? " AND w.id = ?2" : "";
  const taking = (claimId: string) => (named ? [claimId, named] : [claimId]);
  const TODAY = `(SELECT count(*) FROM event d WHERE d.kind = '${TAKEN}' AND json_extract(d.data, '$.back') IS NULL
    AND d.at >= strftime('%Y-%m-%dT00:00:00.000Z', 'now'))`;
  // First, a wish taken and never answered for (the header's « UNLESS »): the oldest still « pris » whose newest
  // taking is more than RECLAIM_HOURS old is taken again — one statement, so of two asks at once only one finds it
  // stale; the new row is what makes it fresh.
  const againId = newId();
  await env.DB.prepare(`INSERT INTO event (kind, who, data)
    SELECT '${TAKEN}', 'lui', json_object('wish', w.id, 'claim', ?1, 'again', 1) FROM wish w
    WHERE w.kind = 'souhait' AND ${stateOf("w.id")} = '${TAKEN}'
      AND (SELECT max(t.at) FROM event t WHERE t.kind = '${TAKEN}' AND json_extract(t.data, '$.wish') = w.id)
        < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${RECLAIM_HOURS} hours')
      AND ${TODAY} < ${WISHES_A_DAY}${only} AND NOT ${withdrawn("w.id")}
    ORDER BY w.at, w.id LIMIT 1`).bind(...taking(againId)).run();
  const again = await env.DB.prepare(wishWhere(`w.id = (SELECT json_extract(e.data, '$.wish') FROM event e
    WHERE e.kind = '${TAKEN}' AND json_extract(e.data, '$.claim') = ?)`)).bind(againId).first<Wish>();
  if (again) {
    // He is told at that moment — ONE alerte, once for a wish, with the wish's line and how long it waited.
    await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'alerte', json_object('cause', 'souhait repris', 'wish', ?1, 'summary', ?2,
        'waited_hours', (SELECT cast((julianday('now') - julianday(min(t.at))) * 24 AS INTEGER) FROM event t WHERE t.kind = '${TAKEN}' AND json_extract(t.data, '$.wish') = ?1))
      WHERE NOT EXISTS (SELECT 1 FROM event a WHERE a.kind = 'alerte' AND json_extract(a.data, '$.cause') = 'souhait repris' AND json_extract(a.data, '$.wish') = ?1)`)
      .bind(again.id, again.summary).run();
    return work(again, { do: "write" });
  }
  // (v2.65 (c)) A wish on live whose card she has left unanswered for seven days closes as « Non merci », the variant
  // left switched off: the tap's own row, marked as the seven days' — written here, where the queue is read.
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'tap', json_object('tap', 'nothanks', 'look', ${lookOfWish("w.id")}, 'expired', 1)
    FROM wish w WHERE w.kind = 'souhait' AND ${stateOf("w.id")} = '${LIVE}' AND ${lookOfWish("w.id")} IS NOT NULL AND NOT ${answered(lookOfWish("w.id"))}
      AND coalesce((SELECT min(p.at) FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ${lookOfWish("w.id")}),
        (SELECT max(l.at) FROM event l WHERE l.kind = '${LIVE}' AND json_extract(l.data, '$.wish') = w.id))
        < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${HER_DAYS} days')`).run();
  // One statement takes the wish: the oldest with no state, while fewer than three were taken today. Two asks at
  // once are two statements, one after the other: the second finds the first one's row and takes another, or none. One that holds a memory of hers is passed over: nothing is written for it, and the next goes. So is one
  // offered in an answer that still runs, that failed or was cut: a memory told beside it may not have been kept.
  const waiting = (await env.DB.prepare(`SELECT w.id, w.text, w.summary, ${UNSETTLED("w.turn_id")} AS unsettled FROM wish w WHERE w.kind = 'souhait' AND ${stateOf("w.id")} IS NULL`).all<{ id: string; text: string; summary: string; unsettled: number }>()).results;
  const hers = waiting.filter((w) => w.unsettled || holds(w)).map((w) => w.id);
  const claimId = newId();
  await env.DB.prepare(`INSERT INTO event (kind, who, data)
    SELECT '${TAKEN}', 'lui', json_object('wish', w.id, 'claim', ?1) FROM wish w
    WHERE w.kind = 'souhait' AND ${stateOf("w.id")} IS NULL
      AND NOT EXISTS (SELECT 1 FROM wish f WHERE f.kind = 'souhait' AND ${inFlight("f.id")})
      AND ${TODAY} < ${WISHES_A_DAY}${only} AND NOT ${withdrawn("w.id")}${hers.length ? ` AND w.id NOT IN (SELECT value FROM json_each(?${taking(claimId).length + 1}))` : ""}
    ORDER BY w.at, w.id LIMIT 1`).bind(...taking(claimId), ...(hers.length ? [JSON.stringify(hers)] : [])).run();
  const taken = await env.DB.prepare(wishWhere(`w.id = (SELECT json_extract(e.data, '$.wish') FROM event e
    WHERE e.kind = '${TAKEN}' AND json_extract(e.data, '$.claim') = ?)`)).bind(claimId).first<Wish>();
  return taken ? work(taken, { do: "write" }) : json({ work: null });
}

/** What a message to him quotes, hers or the runner's agent's: each text compared whole, before it is shortened, and the sentence in its place when it holds a memory of hers. */
async function lines(env: Env): Promise<(label: string, whole: string, max: number) => string> {
  const instead = await quoting(env);
  return (label, whole, max) => `${label}\n${instead(whole) ?? telegram.quote(telegram.hideCode(whole), max)}`;
}

/** "ready": the six pictures to his chat as one album, then her words with the two buttons, tied to that commit for 48 hours. */
async function showHim(env: Env, wish: Wish, r: Report): Promise<Response> {
  const { commit, variant, sha256, note = "" } = r;
  const images: unknown[] = Array.isArray(r.images) ? r.images : [];
  if (!is(commit, COMMIT) || !is(variant, VARIANT_NAME) || !is(sha256, SHA256) || typeof note !== "string" || images.length !== PICTURES.length) return badReport();
  if (note.length > MAX_TEXT.note || images.some((image) => typeof image === "string" && image.length > MAX_IMAGE_CHARS)) return tooLarge();
  const pictures: telegram.Picture[] = [];
  for (const [i, image] of images.entries()) {
    if (typeof image !== "string") return badReport();
    try {
      const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
      const type = pictureType(bytes);
      if (!type) return badReport();
      pictures.push({ bytes, type, caption: `${PICTURES[i]} · ${reference(wish.id, commit)}` });
    } catch {
      return badReport();
    }
  }
  // A repeated report makes no second note (design/decisions.md, « Telegram, for the loop »): the same commit again, or the loser of
  // two reports at once, is answered `again` and sends nothing.
  const repeated = async () => ((await shownFor(env, wish.id))?.sha === commit ? done(true) : wrongState((await wishRow(env, wish.id))?.state ?? null));
  if (wish.state !== TAKEN) return repeated();
  const bot = telegram.botOf(env);
  if (!bot) return json({ error: "bot" }, 503);
  // The wish is moved and its approval written first, in one batch — the approval only for the report that moved
  // it — so no button ever exists without its row. The token leaves in the buttons and is kept nowhere.
  const token = newId();
  const approvalId = newId();
  const [moved] = await env.DB.batch([
    move(env, wish.id, [TAKEN], SHOWN, { commit, variant, approval: approvalId }),
    // The file's hash as he is shown it, kept with his approval: what a deploy is checked against.
    env.DB.prepare(`INSERT INTO approval (id, token_sha256, kind, wish_id, commit_sha, variant_sha256, expires_at)
      SELECT ?1, ?2, 'décision', ?3, ?4, ?5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+${DECISION_HOURS} hours')
      WHERE EXISTS (SELECT 1 FROM event WHERE kind = '${SHOWN}' AND json_extract(data, '$.approval') = ?1)`)
      .bind(approvalId, await sha256Hex(token), wish.id, commit, sha256),
  ]);
  if (moved?.meta.changes !== 1) return repeated();
  const line = await lines(env);
  const text = [
    `<b>A wish of hers, drawn</b> — ${reference(wish.id, commit)}`,
    line("She said:", wish.text, 1500),
    note ? line("The agent's note:", note, 500) : "",
    `Variant <code>${variant}</code>. The six pictures just above carry the same reference.`,
    env.WISH_TAP_IS_GO === "oui"
      ? "<b>Approve</b> is your go for the live deploy of this commit, switched off; she then sees it on a card and decides."
      : "<b>Approve</b> approves the pictures only: the live deploy waits for your yes in a session.",
    `Either button works once, for ${DECISION_HOURS} hours.`,
  ].filter((line) => line !== "").join("\n\n");
  // No pictures, no buttons: a tap is never about pictures he did not see.
  const sent = (await telegram.sendAlbum(bot, pictures)).ok
    && (await telegram.sendText(bot, text, [{ text: "Approve", data: `ok:${token}` }, { text: "Refuse", data: `non:${token}` }])).ok;
  return sent ? done(false) : putBack(env, wish.id, SHOWN);
}

/** "failed": it cannot be done well — he is told in her words, with what was tried; nothing is shown to her. */
async function dropWish(env: Env, wish: Wish, r: Report): Promise<Response> {
  const { stage, tried } = r;
  if (typeof stage !== "string" || typeof tried !== "string") return badReport();
  if (stage.length > MAX_TEXT.stage || tried.length > MAX_TEXT.tried) return tooLarge();
  if (wish.state === DROPPED) return done(true);
  const from: string[] = [TAKEN, SHOWN, APPROVED];
  if (wish.state === null || !from.includes(wish.state)) return wrongState(wish.state);
  const bot = telegram.botOf(env);
  if (!bot) return json({ error: "bot" }, 503);
  // Moved first: of two reports at once one tells him, the other finds the wish already dropped.
  if ((await move(env, wish.id, from, DROPPED, { stage, tried }).run()).meta.changes !== 1) {
    const now = (await wishRow(env, wish.id))?.state ?? null;
    return now === DROPPED ? done(true) : wrongState(now);
  }
  const line = await lines(env);
  const sent = await telegram.sendText(bot, [
    `<b>A wish of hers could not be done well</b> — ${wish.id.slice(0, 8)}`,
    line("She said:", wish.text, 1500),
    line("Stopped at:", stage, 60),
    line("What was tried:", tried, 1500),
    "Nothing is shown to her. Her wish is kept.",
  ].join("\n\n"));
  return sent.ok ? done(false) : putBack(env, wish.id, DROPPED);
}

/** "live": the variant is on live, switched off — the look that names it is written; nothing is drawn until she keeps it. */
async function wentLive(env: Env, wish: Wish, r: Report): Promise<Response> {
  if (!is(r.commit, COMMIT) || !is(r.variant, VARIANT_NAME)) return badReport();
  const lookOf = () => env.DB.prepare(`SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = '${LIVE}'
    AND json_extract(data, '$.wish') = ?`).bind(wish.id).first<{ look: string }>();
  if (wish.state === LIVE) return done(true, { look: (await lookOf())?.look });
  const shown = await shownFor(env, wish.id);
  if (wish.state !== APPROVED || shown?.sha !== r.commit || shown.variant !== r.variant) return wrongState(wish.state);
  // Only the code that is deployed here can say the variant is here.
  if (variantCss(r.variant, env.TARI_ENV) === null) return json({ error: "variant" }, 409);
  // The look row and the state in one batch; the look is written only while the wish is still « approuvé », so of
  // two reports at once one writes it and the other finds the wish on live.
  const lookId = newId();
  const [made] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, home, proposed_by, wish_id)
      SELECT ?1, k.theme, k.title, k.cover_recipe_id, k.text_size, k.card_style, ?2, k.home, 'agent', ?3
      FROM (SELECT 1) AS one LEFT JOIN look k ON k.id = ${KEPT_LOOK} WHERE ${stateOf("?3")} = '${APPROVED}'`).bind(lookId, r.variant, wish.id),
    env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT '${LIVE}', 'lui', json_object('wish', ?2, 'commit', ?3, 'look', ?1)
      WHERE EXISTS (SELECT 1 FROM look WHERE id = ?1)`).bind(lookId, wish.id, r.commit),
  ]);
  return made?.meta.changes === 1 ? done(false, { look: lookId }) : done(true, { look: (await lookOf())?.look });
}

// --- his taps

/** `rest` is what follows /tg/: the secret path, and nothing after it. `forLink`: what « Make a link for her » does, given by the router (door-link.ts): the door is no part of the loop. */
export async function telegramWebhook(request: Request, env: Env, rest: string[], forLink: (tokenSha: string) => Promise<string | null> = async () => null): Promise<Response> {
  const bot = telegram.botOf(env);
  if (!bot || rest.length !== 1 || request.method !== "POST") return gone();
  const got = await telegram.receive(request, bot, rest[0] ?? "");
  if (got.status !== 200) return got.status === 401 ? json({ error: "unauthorized" }, 401) : gone();
  // From here the answer is always 200: any other status makes Telegram send the same update again.
  if (!got.tap) return json({});
  let said = "", spent = false;
  if (got.owner) {
    said = NOTHING;
    try {
      const [, action, token = ""] = /^(ok|non|retour|porte):([0-9a-f]{32})$/.exec(got.tap.data) ?? [];
      const tokenSha = await sha256Hex(token);
      if (action === "porte") said = (await forLink(tokenSha)) ?? NOTHING;
      else if (action === "retour" && (await undo(env, tokenSha))) said = "Done: the old look is back.";
      else if (action === "non" && (await decide(env, REFUSED, tokenSha))) said = "Refused. Nothing is shown to her.";
      else if (action === "ok" && (await decide(env, APPROVED, tokenSha))) {
        said = env.WISH_TAP_IS_GO === "oui" ? "Approved. The runner deploys it to live, switched off." : "Approved. The live deploy waits for your yes in a session.";
      }
      // Used, by this press or an earlier one, or past its time. A button this copy knows nothing of is left alone: another copy's may still work.
      spent = got.tap.message !== undefined && (await env.DB.prepare(`SELECT 1 FROM approval WHERE token_sha256 = ? AND (used_at IS NOT NULL OR expires_at <= ${NOW})`).bind(tokenSha).first()) !== null;
    } catch (e) {
      console.error("tap", e instanceof Error ? e.message : String(e));
    }
  }
  await telegram.answerTap(bot, got.tap.id, said);
  if (spent) await telegram.dropButtons(bot, got.tap.message!);
  return json({});
}

/**
 * « Approve » or « Refuse »: the approval is used and the wish moves, or nothing at all — one statement decides, so
 * of two presses at once one finds the row already used. The row exists, is a
 * decision, unused, not expired; its wish is still « souhait montré »; and it is the approval of the NEWEST showing
 * of that wish, at that commit — buttons of a showing that was sent again are dead. The second statement writes the state only for the press that used the row (`used_tap`).
 */
async function decide(env: Env, to: string, tokenSha: string): Promise<boolean> {
  const tap = newId();
  const [used] = await env.DB.batch([
    env.DB.prepare(`UPDATE approval SET used_at = ${NOW}, used_as = ?2, used_tap = ?3
      WHERE token_sha256 = ?1 AND kind = 'décision' AND used_at IS NULL AND expires_at > ${NOW}
        AND ${stateOf("approval.wish_id")} = '${SHOWN}'
        AND approval.id || ' ' || approval.commit_sha = (SELECT json_extract(s.data, '$.approval') || ' ' || json_extract(s.data, '$.commit')
          FROM event s WHERE s.kind = '${SHOWN}' AND json_extract(s.data, '$.wish') = approval.wish_id ORDER BY s.id DESC LIMIT 1)`)
      .bind(tokenSha, to, tap),
    env.DB.prepare(`INSERT INTO event (kind, who, data)
      SELECT ?2, 'lui', json_object('wish', a.wish_id, 'commit', a.commit_sha, 'approval', a.id)
      FROM approval a WHERE a.token_sha256 = ?1 AND a.used_tap = ?3`).bind(tokenSha, to, tap),
  ]);
  return used?.meta.changes === 1;
}

/**
 * The one button that puts the old look back: used once, within seven days, and only while the site's look is still
 * the one the button undoes by her own keeping — a look that an undo put back is not undone by its older button.
 * Putting a look back is one more event `look gardé` naming it (null: the look as
 * built): no row changes, no deploy. That event is also what tells her: her thread's read writes its one fixed line
 * from it (her.ts, `sayPutBack`) — nothing here writes in her thread.
 */
async function undo(env: Env, tokenSha: string): Promise<boolean> {
  const tap = newId();
  const [used] = await env.DB.batch([
    env.DB.prepare(`UPDATE approval SET used_at = ${NOW}, used_as = 'retour', used_tap = ?2
      WHERE token_sha256 = ?1 AND kind = 'retour' AND used_at IS NULL AND expires_at > ${NOW}
        AND look_id IS NOT NULL AND ${KEPT_LOOK} IS look_id
        AND (SELECT json_extract(g.data, '$.undoes') FROM event g WHERE g.kind = 'look gardé' ORDER BY g.id DESC LIMIT 1) IS NULL`)
      .bind(tokenSha, tap),
    env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look gardé', 'lui', json_object('look', a.back_to, 'undoes', a.look_id)
      FROM approval a WHERE a.token_sha256 = ?1 AND a.used_tap = ?2`).bind(tokenSha, tap),
  ]);
  return used?.meta.changes === 1;
}

/**
 * For the spine, once her « Je garde » has written its event `look gardé` naming `lookId`: he is told, with one
 * button that puts the look before it back, for seven days (v2.29 (c)7). Never throws and never holds her tap
 * back: with no bot, or if Telegram refuses, it answers false and her look is kept all the same.
 */
export async function tellLookKept(env: Env, lookId: string): Promise<boolean> {
  try {
    const bot = telegram.botOf(env);
    const { results } = await env.DB.prepare(`SELECT json_extract(data, '$.look') AS look FROM event
      WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 2`).all<{ look: string | null }>();
    if (!bot || !isId(lookId) || results[0]?.look !== lookId) return false;
    const token = newId();
    await env.DB.prepare(`INSERT INTO approval (id, token_sha256, kind, look_id, back_to, expires_at)
      VALUES (?, ?, 'retour', ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+${UNDO_DAYS} days'))`)
      .bind(newId(), await sha256Hex(token), lookId, results[1]?.look ?? null).run();
    const told = `<b>She kept a new look</b> — the readers see it from now.\n\nOne button puts the look before it back, once, for ${UNDO_DAYS} days.`;
    return (await telegram.sendText(bot, told, [{ text: "Put the old look back", data: `retour:${token}` }])).ok;
  } catch (e) {
    console.error("look kept", e instanceof Error ? e.message : String(e));
    return false;
  }
}
