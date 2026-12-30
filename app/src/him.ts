// He is told by a message, from live only (design/decisions.md, v2.87, v2.93, v2.106). Thirteen causes, each
// read from an `alerte` the app already writes. Nine stop her: the day's limit, a cut answer, an answer that failed
// with no button, several answers failed in passing within the hour, the door's pause, a button of hers that did not
// work, a message or a photo of hers the site refused, a key that is missing. Two wait for him: a message she left for him,
// a wish about her site (what note_wish writes, by its kind). One is a new phone signed in with her code.
// One is not hers at all: nobody has come for the nightly copy of the site in two days, told by the cron itself.
// One more, something that does not work for her, goes at once and has limits of its own: `tellProblems`, below.
// Three limits on the thirteen, each held here:
//   · ONCE A PARIS DAY FOR EACH OF THE NINE AND THE COPY, AGAIN AT SOMETHING NEWER FOR THE THREE, AND ONE MESSAGE AN HOUR OVER ALL
//     CAUSES — the hour held by one conditional insert of an event (`prévenu`), as the door's tries are, and each
//     telling by a key the database holds once (migration 0006), so two requests at once cannot both send; a cause held back by the hour goes once the hour has passed;
//   · THE TEXT IS FIXED AND HOLDS NOTHING OF HERS — no word, no title, no photo. ONE
//     EXCEPTION: the message she left FOR HIM quotes it, escaped and cut short; no other cause
//     does, and her words are written to no log on the way — and no text that holds a memory she keeps for herself is ever
//     quoted: a sentence stands in its place (memory-held.ts), and the message still goes — nor what she
//     wrote in an answer that failed or was cut, where a memory may have been told and not kept;
//   · NEVER AWAITED BY HER TURN — it runs on a request's own after-work (index.ts), and once her turn has ended
//     (turn.ts), after her writes; a send that
//     fails writes one event and is otherwise swallowed, and is tried again after its hour.
// WHO SENDS WHAT is the setting `TELL_HIM`, one value a copy (test-node/wish-site.test.ts reads the configuration):
// « oui » on live, everything here; « problème » on the test copy, which is also the demo — that last one
// alone, so that he can see one arrive, headed « (demo) » from the copy's own name; every other cause stays silent
// there. Absent, or anything else: nothing.

import { TURN_LIMIT_MS } from "./data";
import { NOT_CHECKED, UNSETTLED, quoting, type InPlace } from "./memory-held";
import { parisTime } from "./request";
import * as telegram from "./telegram";
import { WORDS } from "./words";

/** What happened · what she sees, and what to do. */
export const MESSAGES: Record<string, [string, string]> = {
  cap: ["she has reached today's spending limit", "She reads that the chat stops until tomorrow. Her messages are kept. Nothing to do, unless you want to raise the limit."],
  cut: ["an answer took too long and was cut", "She has a « Réessayer » button. Her message is kept. If it comes back tomorrow, ask Claude to look."],
  failed: ["an answer failed and she cannot retry it", "Her message is kept. Ask Claude to look today."],
  // One failure in passing is the ordinary case and stays silent.
  passing: ["several answers failed in the last hour", "Her messages are kept and she can tap « Réessayer ». Usually Claude's service is busy and it passes by itself; if it goes on, look at Claude's status page."],
  // Raised at an address of hers alone; a day whose tries are spent is told by door-link.ts.
  door: ["wrong codes at a place she uses, sign-in there is paused for fifteen minutes", "If she is already in, nothing changes for her. If it was her, check the code with her."],
  signin: ["a new phone signed in with her code", "If it was not her or you, ask Claude to close that sign-in now."],
  tap: ["a button of hers did not work", "She was told to try again. Ask Claude to look if it comes back."],
  // (finding 12) What the site itself refuses, or cannot answer: its own fault, never hers.
  message: ["the site refused a message of hers", "The site did not keep it: her page puts her words back in her box and asks her to say it again. Ask Claude to look today."],
  photo: ["the site refused a photo of hers", "The site did not keep it: her page tells her that photo does not pass and to take another. Ask Claude to look today."],
  nokey: ["the chat cannot answer: its Claude key is missing", "Her messages are kept, and she reads that it could not answer. It stays so until the key is put back: ask Claude to look now."],
  // Two more, read from what note_wish already writes, by its kind — nothing stops her here, but nothing
  // else happens by itself either: what she left waits for him. What she was told of her message goes before this one: `TOLD`, or `NOT_TOLD`.
  forhim: ["she left a message for you", "Nothing else happens by itself: ask Claude to read you what she left today."],
  wish: ["she asked for a change to her site", "It is noted in « Mes souhaits », where she can see it. Nothing else happens by itself: ask Claude to read you what she asked today."],
  // Its text begins with the day the copy last left (`textOf`).
  copy: ["the nightly copy of her site is no longer collected", "Nothing is lost on the site, but no new copy is being kept outside Cloudflare. Check that the computer that collects it is on, then its nightly job."],
};
/** What she knows of the message she left him: this alert may leave while her answer is still being written, or after it failed. */
export const TOLD = "She was told it is noted, and to call you if it is urgent.";
export const NOT_TOLD = "She may not know it is noted: her answer had not arrived when this was sent.";

/** An `alerte` row's cause among those it can tell, as SQL over `a`; null for any other alerte. */
const CAUSE = `CASE
  WHEN json_extract(a.data, '$.cause') = 'plafond du jour' THEN 'cap'
  WHEN json_extract(a.data, '$.cause') = 'cut' THEN 'cut'
  WHEN json_extract(a.data, '$.cause') = 'porte fermée' THEN 'door'
  WHEN json_extract(a.data, '$.cause') = 'nouvelle connexion' THEN 'signin'
  WHEN json_extract(a.data, '$.cause') = 'tap échoué' THEN 'tap'
  WHEN json_extract(a.data, '$.cause') = 'copie non reprise' THEN 'copy'
  WHEN json_extract(a.data, '$.cause') = 'message refusé' THEN 'message'
  WHEN json_extract(a.data, '$.cause') = 'photo refusée' THEN 'photo'
  WHEN json_extract(a.data, '$.cause') = 'clé absente' AND a.turn_id IS NULL THEN 'nokey'
  WHEN json_extract(a.data, '$.cause') = 'pour Guillaume' AND json_extract(a.data, '$.wish') IS NOT NULL THEN 'forhim'
  WHEN json_extract(a.data, '$.cause') = 'souhait' AND json_extract(a.data, '$.wish') IS NOT NULL THEN 'wish'
  WHEN a.turn_id IS NOT NULL AND json_extract(a.data, '$.passing') = 0 THEN 'failed'
  WHEN json_extract(a.data, '$.cause') IN ('six appels', 'sauvegarde refusée') AND NOT EXISTS (SELECT 1 FROM turn t WHERE t.id = a.turn_id AND t.status = 'fait') THEN 'failed'
  END`;

/** Answers that keep failing in passing — each one she saw with « Réessayer »: the instant of every
 * such failure that is at least the THIRD within sixty minutes. Attempts are counted, not messages: a turn is one. An
 * answer CUT is not among them: it has a cause and a message of its own.
 */
const PASSING = (e: string) => `${e}.kind = 'alerte' AND ${e}.turn_id IS NOT NULL AND json_extract(${e}.data, '$.passing') = 1 AND json_extract(${e}.data, '$.cause') <> 'cut'`;
const PASSING_MANY = 3;
const KEPT_FAILING = `SELECT 'passing' AS cause, a.id, a.at FROM event a WHERE ${PASSING("a")}
  AND a.at >= ?1 AND a.at <= ?2 AND (SELECT count(DISTINCT f.turn_id) FROM event f WHERE ${PASSING("f")}
    AND f.at <= a.at AND f.at >= strftime('%Y-%m-%dT%H:%M:%fZ', a.at, '-60 minutes')) >= ${PASSING_MANY}`;

/** What she does to a wish afterwards, read from her own two events — no alerte is written for them, each
 * touch being one event: a wish she WANTS AGAIN tells him as a new wish does; a wish she TOOK BACK, and still leaves
 * so, tells him once for that wish, quoting what she had asked.
 */
const HER_TOUCHES = `SELECT 'wish' AS cause, a.id, a.at, NULL AS wish FROM event a WHERE a.kind = 'souhait revoulu' AND a.at >= ?1 AND a.at <= ?2
  UNION ALL SELECT 'unwish', a.id, a.at, json_extract(a.data, '$.wish') FROM event a WHERE a.kind = 'souhait retiré' AND a.at >= ?1 AND a.at <= ?2
    AND a.id = (SELECT max(b.id) FROM event b WHERE b.kind IN ('souhait retiré', 'souhait revoulu') AND json_extract(b.data, '$.wish') = json_extract(a.data, '$.wish'))`;

/** The causes he is told of AGAIN at something newer (as amended): what she leaves, and a new phone signed in; the others are once a Paris day. */
const AGAIN = new Set(["forhim", "wish", "signin"]);

/** `told`: read for a message to him alone (`heard`); a caller that does not know says so to him. `since`: for the copy alone, when it was last collected. */
export function textOf(cause: string, now: Date, told = false, since: string | null = null): string {
  const [what, after] = MESSAGES[cause]!;
  const then = since === null ? after : `It was last collected on ${new Date(since).toLocaleDateString("en-GB", { timeZone: "Europe/Paris", day: "numeric", month: "long" })}. ${after}`;
  return [`<b>Chef Tari (live): ${telegram.esc(what)}</b>`, telegram.esc(cause === "forhim" ? `${told ? TOLD : NOT_TOLD} ${then}` : then), `${parisTime(now.toISOString()).slice(11)} in Paris`].join("\n");
}

/** Her words for a message to him: line breaks made spaces, 200 characters at most, never cut through a character's two
 * halves; what may be her code is hidden first (telegram.ts, `hideCode`). */
export function said(words: string): string {
  const flat = telegram.hideCode(words.replace(/\s+/g, " ").trim());
  return flat.length <= SAID_MAX ? flat : `${flat.slice(0, SAID_MAX - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}
const SAID_MAX = 200;

/** The one message that quotes her: what she left for him — escaped, so nothing in it is read as formatting or a link.
 * `instead`: the sentence said in place of her words when they may not leave (memory-held.ts). */
export function messageForHim(words: string, earlier: number, now: Date, told: boolean, instead: string | null = null): string {
  return [
    `<b>Chef Tari (live): ${telegram.esc(MESSAGES.forhim![0])}</b>`,
    instead ?? `She said: « ${telegram.esc(said(words))} »`,
    ...(earlier > 0 ? [earlier === 1 ? "And 1 earlier since you were last told: ask Claude to read it to you." : `And ${earlier} earlier since you were last told: ask Claude to read them to you.`] : []),
    told ? TOLD : NOT_TOLD,
    `${parisTime(now.toISOString()).slice(11)} in Paris`,
  ].join("\n");
}

/** She took a wish back: what she had asked, quoted as the message for him is — escaped, 200 characters at most. */
export function tookBack(words: string, now: Date, instead: string | null = null): string {
  return ["<b>Chef Tari (live): she took a wish back</b>", instead ?? `She had asked: « ${telegram.esc(said(words))} »`, `${parisTime(now.toISOString()).slice(11)} in Paris`].join("\n");
}

// --- SOMETHING THAT DOES NOT WORK FOR HER: what note_wish writes as « problème ». Apart from the causes above, on events
// of its own kinds: it is never held by their hour or their day, and spends neither. None of her
// words goes into an event or a log. It quotes her to his own Telegram, for
// this kind alone. Several in one message: each is quoted, the oldest first.
//   · `problème envoi` — a try: ONE EVERY FIVE MINUTES AT MOST, held by one conditional insert;
//   · `problème dit` — he was told, up to and including the alerte `upto`; written once Telegram has answered yes, so a
//     try cut half-way is made again rather than lost;
//   · `problème échoué` — a try that failed. After three in a row, one an hour.

/** Whether what he is told of what does not work quotes her: true, her words and the last button she touched; false,
 * that something does not work for her, and when — he asks Claude to read it to him. Both are held by test/problem.test.ts. */
export const QUOTE_HER: boolean = true;

const PROBLEM_EVERY_MS = 5 * 60_000, PROBLEM_DOWN_MS = 60 * 60_000, PROBLEM_DOWN_AFTER = 3;
/** Kept under Telegram's 4,096 characters, its head and foot included; what does not fit goes in the next. */
const PROBLEM_ROOM = 3_800;
/** The buttons her page or a tap's own event names, by the words she touches; any other by its recorded name. */
const BUTTONS: Record<string, string> = {
  publish: WORDS["btn.publish"], correct: WORDS["btn.correct"], withdraw: WORDS["btn.withdraw"], restore: WORDS["btn.restore"],
  retry: WORDS["btn.retry"], see: WORDS["btn.see"], site: WORDS["head.site"], question: WORDS["fam.ask"],
  note: WORDS["btn.wish"], nothanks: WORDS["btn.nothanks"],
};
/** The cross beside a recipe's name above her box, by its two names — the tap's own and a failed one's: it has no word of its own. */
const CROSS = new Set(["correct-back", "uncorrect"]);
const buttonOf = (tap: string) => (CROSS.has(tap) ? "« × » (it closes the question above her box)" : `« ${telegram.esc(BUTTONS[tap] ?? tap.slice(0, 40))} »`);

/** `running`: when its turn began, while that turn still runs; `unsettled`: that turn may not have kept a memory told in it (memory-held.ts). */
type Problem = { id: number; at: string; words: string; hers: string | null; told: number; button: string | null; running: string | null; unsettled: number };
/** A turn that says it runs is believed for as long as a turn may last (§6): past that it was cut, whether or not anybody has closed its row. */
const runningSince = (now: Date) => new Date(now.getTime() - TURN_LIMIT_MS).toISOString();

/** What is quoted is what SHE wrote: the words the chat noted when they are found in her messages — an excerpt says it
 * better than a recipe cut at 200 — and otherwise her messages themselves. With none stored, the noted words. */
export function herWords({ words, hers }: Pick<Problem, "words" | "hers">): string {
  const said = hers?.split(BETWEEN) ?? [];
  return !hers?.trim() || said.some((one) => holds(one, words)) ? words : said.join("\n");
}
/** What stands between two of her messages read as one text (`HERS_OF`): a mark no message of hers holds, so that words from two are never joined into a sentence she did not write. */
const BETWEEN = "\f";
/** Every message of hers a turn took, oldest first, as one text: SQL, `turn` naming the turn's id. */
export const HERS_OF = (turn: string) => `(SELECT group_concat(x.text, char(12) ORDER BY x.at, x.id) FROM turn_input i JOIN message x ON x.id = i.message_id WHERE i.turn_id = ${turn} AND x.who = 'elle')`;

/**
 * Whether she wrote these words: letters and digits alone are compared, their accents kept, so neither a capital, a
 * space, an apostrophe nor a comma the chat put in what she dictated hides them — but a comma or a dot between two digits
 * counts: « 1,5 kg » is not « 15 kg ». They must begin and end where words of
 * hers do: « lent » is not found in « excellent », which would put in her mouth a word she never wrote. Two numbers side
 * by side keep a space between them and are never cut apart: « 2-3 œufs » is neither « 23 œufs » nor « 3 œufs ». « œ » is
 * read as « oe », as she may type it. In doubt nothing is found, and she is quoted whole.
 */
function holds(hers: string, words: string): boolean {
  const bare = (s: string) => {
    const edges = new Set([0]);
    let text = "";
    for (const word of s.normalize("NFC").toLowerCase().replace(/œ/g, "oe").match(/(?:[\p{L}\p{N}]\p{M}*|(?<=\p{N})[.,](?=\p{N}))+/gu) ?? []) {
      if (/\p{N}$/u.test(text) && /^\p{N}/u.test(word)) { edges.delete(text.length); text += " "; }
      text += word;
      edges.add(text.length);
    }
    return { text, edges };
  };
  const { text, edges } = bare(hers), asked = bare(words).text;
  if (!asked) return false;
  for (let at = text.indexOf(asked); at >= 0; at = text.indexOf(asked, at + 1)) if (edges.has(at) && edges.has(at + asked.length)) return true;
  return false;
}

function problemLines(p: Problem, now: Date, quoted: boolean, held: InPlace): string {
  const said_at = parisTime(p.at), clock = (iso: string) => parisTime(iso).slice(11);
  const day = said_at.slice(0, 10) === parisTime(now.toISOString()).slice(0, 10) ? "" : `${said_at.slice(0, 10)}, `;
  if (!quoted) return `At ${day}${said_at.slice(11)} in Paris`;
  const last = p.button ? (JSON.parse(p.button) as { tap: string; at: string; failed: number }) : null;
  // Her message is compared whole beside the words noted from it: told with a memory, nothing of it is quoted.
  const instead = held(p.words, p.hers ?? "") ?? (p.unsettled ? NOT_CHECKED : null);
  return `At ${day}${said_at.slice(11)} in Paris${instead ? `. ${instead}` : ` she said: « ${telegram.esc(said(herWords(p)))} »`}`
    + (last ? `\nLast button before that: ${buttonOf(last.tap)}, at ${clock(last.at)}${last.failed ? " — it failed" : ""}` : "");
}

/** `again`: in how many milliseconds to ask once more, when something is still to be told; null when nothing is. */
export async function tellProblems(env: Env, now: Date = new Date(), quoted: boolean = QUOTE_HER): Promise<{ did: "sent" | "failed" | "nothing"; again: number | null }> {
  const bot = env.TELL_HIM === "oui" || env.TELL_HIM === "problème" ? telegram.botOf(env) : null;
  if (!bot) return { did: "nothing", again: null };
  const [owed, before] = await env.DB.batch<Record<string, unknown>>([
    // `told`: she reads that he is told only when that answer ended well and says it; a run that failed after the note says nothing of it.
    // The time is her message's own; the button is the last she touched before it, within the hour (an older one says nothing).
    env.DB.prepare(`SELECT p.id, p.at, p.words, p.hers, p.running, p.unsettled, (SELECT json_object('tap', iif(json_extract(e.data, '$.question') = 1, 'question', json_extract(e.data, '$.tap')), 'at', e.at, 'failed', e.kind = 'erreur') FROM event e
        WHERE e.kind IN ('tap', 'erreur') AND e.who = 'elle' AND json_type(e.data, '$.tap') = 'text' AND json_extract(e.data, '$.by') IS NULL AND e.at <= p.at
          AND e.at >= strftime('%Y-%m-%dT%H:%M:%fZ', p.at, '-60 minutes') ORDER BY e.id DESC LIMIT 1) AS button
        , EXISTS (SELECT 1 FROM event n JOIN wish v ON v.id = json_extract(n.data, '$.wish') JOIN turn t ON t.id = v.turn_id JOIN message r ON r.turn_id = t.id AND r.who = 'chat'
          WHERE n.id = p.id AND t.status = 'fait' AND instr(r.text, ?1) > 0) AS told
      FROM (SELECT a.id, coalesce(m.at, w.at) AS at, w.text AS words,
          coalesce(${HERS_OF("w.turn_id")}, m.text) AS hers, ${UNSETTLED("w.turn_id")} AS unsettled,
          (SELECT r.started_at FROM turn r WHERE r.id = w.turn_id AND r.status = 'en cours' AND r.started_at > ?2) AS running
        FROM event a JOIN wish w ON w.id = json_extract(a.data, '$.wish') LEFT JOIN message m ON m.id = w.message_id
        WHERE a.kind = 'alerte' AND json_extract(a.data, '$.cause') = 'problème'
          AND a.id > (SELECT coalesce(max(json_extract(d.data, '$.upto')), 0) FROM event d WHERE d.kind = 'problème dit')) p ORDER BY p.id`).bind(WORDS["wish.problem"], runningSince(now)),
    env.DB.prepare(`SELECT (SELECT e.at FROM event e WHERE e.kind = 'problème envoi' ORDER BY e.id DESC LIMIT 1) AS tried,
      (SELECT count(*) FROM event f WHERE f.kind = 'problème échoué' AND f.id > (SELECT coalesce(max(d.id), 0) FROM event d WHERE d.kind = 'problème dit')) AS failed`),
  ]);
  // One whose turn still runs waits for its end: the memory told beside it may not be kept yet, and nothing
  // could hold it back. `upto` closes all that came before it, so those after it wait too.
  const all = owed!.results as Problem[], first = all.findIndex((p) => p.running !== null), waiting = first < 0 ? all : all.slice(0, first);
  if (!all.length) return { did: "nothing", again: null };
  // Its end tells him at once (turn.ts); should it never end, he is told when it can run no more.
  if (!waiting.length) return { did: "nothing", again: Math.max(1_000, Date.parse(all[0]!.running!) + TURN_LIMIT_MS - now.getTime()) };
  const { tried, failed } = before!.results[0] as { tried: string | null; failed: number };
  const pause = (failures: number) => (failures >= PROBLEM_DOWN_AFTER ? PROBLEM_DOWN_MS : PROBLEM_EVERY_MS);
  const wait = pause(failed);
  const may = await env.DB.prepare(`INSERT INTO event (kind, data, at) SELECT 'problème envoi', '{}', ?1
    WHERE NOT EXISTS (SELECT 1 FROM event e WHERE e.kind = 'problème envoi' AND e.at > ?2 AND e.at < ?3)`)
    .bind(now.toISOString(), new Date(now.getTime() - wait).toISOString(), new Date(now.getTime() + 3_600_000).toISOString()).run(); // another request's clock may be a moment ahead, never an hour
  if (may.meta.changes !== 1) return { did: "nothing", again: Math.min(wait, Math.max(1_000, (tried ? Date.parse(tried) : now.getTime()) + wait - now.getTime())) };
  // The oldest first, as many as one message holds — one always does.
  const told: Problem[] = [], lines: string[] = [], held = await quoting(env);
  for (const p of waiting) {
    const next = problemLines(p, now, quoted, held);
    if (lines.length && [...lines, next].join("\n").length > PROBLEM_ROOM) break;
    lines.push(next);
    told.push(p);
  }
  // « live » is said by live alone, by its own name: no other copy's message can pass for hers, whatever its settings.
  const text = [`<b>Chef Tari (${env.TARI_ENV === "live" ? "live" : "demo"}): something does not work for her</b>`, ...lines, `${told.every((p) => p.told) ? "She was told you are being told now. " : ""}Ask Claude to ${quoted ? "look" : "read it to you"}.`].join("\n");
  const sent = await telegram.sendText(bot, text, [], false).catch((e): telegram.Sent => ({ ok: false, why: e instanceof Error ? e.name : "thrown" }));
  const note = (kind: string, data: object) => env.DB.prepare("INSERT INTO event (kind, data, at) VALUES (?, ?, ?)").bind(kind, JSON.stringify(data), now.toISOString()).run();
  if (!sent.ok) {
    await note("problème échoué", { why: sent.why });
    return { did: "failed", again: pause(failed + 1) };
  }
  await note("problème dit", { upto: told.at(-1)!.id, n: told.length });
  return { did: "sent", again: told.length < all.length ? PROBLEM_EVERY_MS : null };
}

/** She has read that her message for him is noted: the answer that noted it ended well, and said so in the site's own line. */
async function heard(env: Env, turnId: string | null): Promise<boolean> {
  return turnId !== null && (await env.DB.prepare(`SELECT 1 FROM turn t JOIN message r ON r.turn_id = t.id AND r.who = 'chat' AND (r.fixed_id = 'wish.relay' OR instr(r.text, ?2) > 0)
    WHERE t.id = ?1 AND t.status = 'fait'`).bind(turnId, WORDS["wish.relay"]).first()) !== null;
}

/** One message at most: the oldest cause of today (Paris) he was not yet told of, if none was sent within the hour. */
export async function tellHim(env: Env, now: Date = new Date(), silent = false): Promise<"sent" | "failed" | "nothing"> {
  if (env.TELL_HIM !== "oui") return "nothing";
  const bot = telegram.botOf(env);
  if (!bot) return "nothing";
  // The Paris day `now` falls in, and the instant it began: Paris time to the minute, by the request builder's own rule.
  const paris = parisTime(now.toISOString());
  const since = new Date(Math.floor(now.getTime() / 60_000) * 60_000 - (Number(paris.slice(11, 13)) * 60 + Number(paris.slice(14, 16))) * 60_000).toISOString();
  // A cause HELD BACK by the hour's limit is sent once the hour has passed, not dropped — also when the
  // hour ends after midnight in Paris: what is looked at is everything since the beginning of YESTERDAY there, each
  // alerte counted on its own Paris day. Oldest first.
  const from = new Date(Date.parse(since) - 86_400_000).toISOString();
  // Two requests each read their own clock: a telling written a moment ago may be dated a moment AHEAD of
  // this one's `now`. Tellings are therefore looked at up to an hour ahead — never only « at or before » this clock.
  const near = new Date(now.getTime() + 3_600_000).toISOString();
  const [found, tellings, noting] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`SELECT cause, at, wish FROM (SELECT ${CAUSE} AS cause, a.id, a.at, NULL AS wish FROM event a WHERE a.kind = 'alerte' AND a.at >= ?1 AND a.at <= ?2
      UNION ALL ${KEPT_FAILING.replace("SELECT 'passing' AS cause, a.id, a.at FROM", "SELECT 'passing' AS cause, a.id, a.at, NULL AS wish FROM")} UNION ALL ${HER_TOUCHES}) WHERE cause IS NOT NULL ORDER BY id`).bind(from, now.toISOString()),
    env.DB.prepare(`SELECT id, kind, json_extract(data, '$.cause') AS cause, json_extract(data, '$.day') AS day, json_extract(data, '$.key') AS key, at FROM event WHERE kind IN ('prévenu', 'prévenu échoué') AND at >= ?1 AND at <= ?2 ORDER BY id`).bind(from, near),
    env.DB.prepare(`SELECT 1 FROM turn r JOIN event a ON a.turn_id = r.id AND a.kind = 'alerte' AND json_extract(a.data, '$.cause') = 'pour Guillaume'
      WHERE r.status = 'en cours' AND r.started_at > ? LIMIT 1`).bind(runningSince(now)),
  ]);
  // Her message for him is told once its turn has ended, as a problem is. Until then none of them goes: he is
  // told of all she left up to now, and the one that waits would count as told.
  const raised = (found!.results as { cause: string; at: string; wish: string | null }[]).filter((a) => a.cause !== "forhim" || !noting!.results.length);
  // What he was truly told: each `prévenu` that no failed send followed (a failure cancels the telling just before it,
  // of its cause) — a send that failed spends nothing.
  const tellingsOf = tellings!.results as { id: number; kind: string; cause: string; day: string; key: string | null; at: string }[];
  const reached: { cause: string; day: string; key: string | null; at: string }[] = [];
  for (const t of tellingsOf) {
    if (t.kind === "prévenu") reached.push(t);
    // (A failed send names the telling it cancels by its key since v2.115; an older one, by its cause.)
    else { const last = t.key ? reached.map((r) => r.key).lastIndexOf(t.key) : reached.map((r) => r.cause).lastIndexOf(t.cause); if (last >= 0) reached.splice(last, 1); }
  }
  // (as amended) The nine that stop her: once a Paris day, the day the alerte was raised on. The two that
  // wait for him: again whenever she has left something NEWER than what he was last told of that cause — midnight
  // changes nothing for them. One message an hour over all bounds everything. A wish taken back: once for that wish — its telling's key names the wish.
  const owed = raised.find((a) => (a.cause === "unwish"
    ? !reached.some((r) => r.cause === "unwish" && (r.key ?? "").startsWith(`unwish|${a.wish}|`))
    : AGAIN.has(a.cause)
      ? !reached.some((r) => r.cause === a.cause && r.at >= a.at)
      : !reached.some((r) => r.cause === a.cause && r.day === parisTime(a.at).slice(0, 10))));
  if (!owed) return "nothing";
  const waiting = owed, day = AGAIN.has(owed.cause) ? paris.slice(0, 10) : parisTime(owed.at).slice(0, 10);
  // The one write that lets a message go. Two things refuse it, inside the write itself: a telling within the hour, and
  // THE KEY (migration 0006) — the cause with its Paris day, or with the newest thing she left when it is
  // one told again — which the database holds once. A send that failed spends nothing: the tries that failed since are
  // counted in the key, so the next try has its own.
  const newest = raised.filter((a) => a.cause === waiting.cause).at(-1)!.at;
  const about = waiting.cause === "unwish" ? waiting.wish! : AGAIN.has(waiting.cause) ? newest : day;
  const lostBefore = tellingsOf.filter((t) => t.kind === "prévenu échoué" && t.cause === waiting.cause && (AGAIN.has(t.cause) ? t.at >= newest : t.day === day)).length;
  const lost = lostBefore, key = `${waiting.cause}|${about}|${lost}`;
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const may = await env.DB.prepare(`INSERT OR IGNORE INTO event (kind, data, at) SELECT 'prévenu', json_object('cause', ?1, 'day', ?2, 'key', ?5), ?3
    WHERE NOT EXISTS (SELECT 1 FROM event p WHERE p.kind = 'prévenu' AND p.at > ?4 AND p.at < ?6)`)
    .bind(waiting.cause, day, now.toISOString(), hourAgo, key, near).run();
  if (may.meta.changes !== 1) return "nothing";
  // The message she left FOR HIM, and that
  // cause alone, quotes her: the newest she left since he was last told, and how many came before it.
  let text = waiting.cause === "unwish" ? "" : textOf(waiting.cause, now);
  if (waiting.cause === "unwish") {
    const asked = await env.DB.prepare(`SELECT w.text, ${UNSETTLED("w.turn_id")} AS unsettled FROM wish w WHERE w.id = ?`).bind(waiting.wish).first<{ text: string; unsettled: number }>();
    text = tookBack(asked?.text ?? "", now, (await quoting(env))(asked?.text ?? "") ?? (asked?.unsettled ? NOT_CHECKED : null));
  }
  if (waiting.cause === "copy") {
    const last = await env.DB.prepare("SELECT json_extract(data, '$.since') AS since FROM event WHERE kind = 'alerte' AND at <= ? AND json_extract(data, '$.cause') = 'copie non reprise' ORDER BY id DESC LIMIT 1").bind(now.toISOString()).first<{ since: string }>();
    text = textOf("copy", now, false, last?.since ?? null);
  }
  if (waiting.cause === "forhim") {
    const last = reached.filter((r) => r.cause === "forhim").at(-1)?.at ?? from;
    const { results } = await env.DB.prepare(`SELECT w.text, w.turn_id, ${UNSETTLED("w.turn_id")} AS unsettled FROM wish w WHERE w.kind = 'pour Guillaume' AND w.at > ?1 AND w.at <= ?2 ORDER BY w.at DESC, w.id DESC`)
      .bind(last, now.toISOString()).all<{ text: string; turn_id: string | null; unsettled: number }>();
    if (results.length) text = messageForHim(results[0]!.text, results.length - 1, now, await heard(env, results[0]!.turn_id), (await quoting(env))(results[0]!.text) ?? (results[0]!.unsettled ? NOT_CHECKED : null));
    else {
      const noted = await env.DB.prepare(`SELECT turn_id FROM event a WHERE a.kind = 'alerte' AND a.at <= ? AND ${CAUSE} = 'forhim' ORDER BY a.at DESC, a.id DESC LIMIT 1`).bind(now.toISOString()).first<{ turn_id: string | null }>();
      text = textOf("forhim", now, await heard(env, noted?.turn_id ?? null));
    }
  }
  const sent = await telegram.sendText(bot, text, [], true, silent).catch((e): telegram.Sent => ({ ok: false, why: e instanceof Error ? e.message.slice(0, 200) : "thrown" }));
  if (sent.ok) return "sent";
  await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('prévenu échoué', ?, ?)").bind(JSON.stringify({ cause: waiting.cause, day, key, why: sent.why }), now.toISOString()).run();
  return "failed";
}
