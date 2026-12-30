// The data module: with recipes.ts, the only one that touches the D1 and R2 bindings. Everything she sends is written here before any model call (§6);
// writes that belong together go in one db.batch(), all or nothing; a write repeated under the same id writes nothing.

import { isId, newId, onceId, sha256Hex, toHex } from "./ids";
import { LIMIT_KINDS, PASSING_KINDS, SIX_KEPT, sqlList } from "./kinds";
import type { MessageRow, Parts, Settings } from "./request";
import { smallPhoto, type SmallPhoto } from "./small";
import { WELCOME_BEFORE, WELCOME_WITH_MIC, WORDS } from "./words";

/** A turn « en cours » for longer than this is cut (§6, judgement: a photo turn is two calls, expected well under it). */
export const TURN_LIMIT_MS = 5 * 60_000;

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const SINCE_START = "CAST(round((julianday('now') - julianday(started_at)) * 86400000) AS INTEGER)";
const STUCK = `status = 'en cours' AND started_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${TURN_LIMIT_MS / 1000} seconds')`;

export type TurnEnd = "échoué" | "coupé";
export type ThreadMessage = {
  id: string; who: string; text: string; fixed_id: string | null; photos: string[]; shapes: [number, number][]; unreadable: number;
  /** `out`: her photos taken out of the thread, drawn as a quiet line; `held`: those shown that a recipe holds, which cannot be; `resend`: those out that « Remettre » would put on her site, so it is refused. */
  out: string[]; held: string[]; resend: string[];
  at: string; retry: string | null;
  /** The turn a line of the chat's belongs to: a card sits under the reply of the turn that made it. */
  turn: string | null;
};
export type PhotoRow = { id: string; sha256: string; width: number | null; height: number | null; original: number; taken_out: number };

// --- a photo taken out of her thread: one event, and its opposite; the last of them is the state

/**
 * The ids of the photos that are out, as SQL. The event is named like the one her page writes for the « × » on a photo
 * she has chosen and not sent; the thread's own carries `from: "thread"`, which only `movePhoto` writes. No row is
 * changed and no file is deleted: every read that shows, serves, sends or lists a photo asks this one set.
 */
export const PHOTOS_OUT = `(SELECT json_extract(x.data, '$.photo') FROM event x WHERE x.kind = 'photo retirée'
  AND json_extract(x.data, '$.from') = 'thread' AND json_extract(x.data, '$.photo') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM event y
    WHERE y.kind = 'photo remise' AND y.id > x.id AND json_extract(y.data, '$.photo') = json_extract(x.data, '$.photo')))`;
/**
 * The photos a version `v` names, as SQL: `h`, and its id. A body that is not JSON, or a photo that is not an object, as
 * a hand-made row could leave it, names none: one such row never stops a read of her whole thread.
 */
const NAMED = "json_each(CASE WHEN json_valid(v.body) THEN v.body ELSE '{}' END, '$.photos') h";
const NAMED_ID = "CASE WHEN h.type = 'object' THEN json_extract(h.value, '$.id') END";
/** The ids of the photos the latest or published version of a recipe holds, as SQL: such a photo is the recipe's first. A recipe withdrawn or set aside holds none. */
const PHOTOS_HELD = `(SELECT ${NAMED_ID} FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id
  AND v.n IN (r.latest_version, r.published_version), ${NAMED} WHERE r.state <> 'retirée' AND ${NAMED_ID} IS NOT NULL)`;
/** The ids of the photos the version online of a published recipe names, as SQL: what her site may show, and what « Remettre » would put back on it. */
export const PHOTOS_ONLINE = `(SELECT ${NAMED_ID} FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version, ${NAMED}
  WHERE r.state = 'publiée' AND ${NAMED_ID} IS NOT NULL)`;

// --- events (§12) and the alerte (§6): always an event of kind `alerte` naming its cause

export async function addEvent(env: Env, kind: string, data: object, who: string | null = null, turnId: string | null = null,
  device: string | null = null, session: string | null = null) {
  await env.DB.prepare("INSERT INTO event (kind, who, turn_id, data, device, session_id) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(kind, who, turnId, JSON.stringify(data), device, session).run();
}

/** What a sign-in's last page of « Quoi de neuf ? » showed, by the lines' prints; none before its first. */
const SEEN = "(SELECT json_extract(e.data, '$.prints') FROM event e WHERE e.kind = 'nouveautés lues' AND e.session_id = s.id ORDER BY e.id DESC LIMIT 1)";
/** By the print of the token a request carries, sign-in and prints in ONE read, beside a page's own; null when it signs nobody in. */
export async function newsSeen(env: Env, sha256: string): Promise<string[] | null> {
  const row = await env.DB.prepare(`SELECT ${SEEN} AS prints FROM session s WHERE s.sha256 = ? AND s.revoked_at IS NULL`).bind(sha256).first<{ prints: string | null }>();
  return row ? (JSON.parse(row.prints ?? "[]") as string[]) : null;
}
/** The same of a sign-in already known. */
export async function newsSeenIn(env: Env, session: string): Promise<string[]> {
  const row = await env.DB.prepare(`SELECT ${SEEN} AS prints FROM session s WHERE s.id = ?`).bind(session).first<{ prints: string | null }>();
  return JSON.parse(row?.prints ?? "[]") as string[];
}

// --- several reads in one round trip (her thread was read in sixteen, one after another)

type Row = Record<string, unknown>;
/** A read in two halves: what is asked, and what its rows say, one list of rows a statement. */
export type Reading<T> = { ask: D1PreparedStatement[]; tell: (rows: Row[][]) => T };
/** Several readings in ONE batch: one round trip, one transaction — nothing is written between two of them. */
export async function together<T extends Record<string, unknown>>(env: Env, readings: { [K in keyof T]: Reading<T[K]> }): Promise<T> {
  const all = Object.entries(readings) as [string, Reading<unknown>][];
  const rows = (await env.DB.batch<Row>(all.flatMap(([, r]) => r.ask))).map((r) => r.results);
  return Object.fromEntries(all.map(([name, r]) => [name, r.tell(rows.splice(0, r.ask.length))])) as T;
}
export const alone = async <T>(env: Env, reading: Reading<T>): Promise<T> => (await together<{ it: T }>(env, { it: reading })).it;

// --- the guard (§6): a turn past its limit is frozen as `coupé` by whoever reads it next

export const stuckTurns = (env: Env) => env.DB.prepare(`SELECT id FROM turn WHERE ${STUCK}`);
/** `found`: what `stuckTurns` said, when the caller has already asked. */
export async function freezeStuckTurns(env: Env, found?: { id: string }[]): Promise<number> {
  const stuck = found ?? (await stuckTurns(env).all<{ id: string }>()).results;
  for (const { id } of stuck) await endTurn(env, id, "coupé", "cut", true);
  return stuck.length;
}

/**
 * A turn that failed or was cut: its status, `err.chat` once and an alerte once, in one batch. Only a turn still
 * « en cours » moves; run again, or by a second reader, it writes nothing more (the line's id is derived from the turn).
 */
// --- the thumbs under the chat's latest reply: one event `avis` a touch — no table

/** A reply's first two sentences, for the alerte that tells him which answer she judged: the chat's text, not hers. */
function twoSentences(text: string): string {
  const found = text.replace(/\s+/g, " ").trim().match(/^(?:.*?[.!?…](?:\s|$)){1,2}/u);
  return (found ? found[0] : text).trim().slice(0, 400);
}

export const AVIS_REASONS = ["said", "quantity", "missing", "unclear", "other"] as const;
export type AvisValue = "up" | "down" | "retiré";

/**
 * A thumb's touch on a reply of the chat's — never a fixed line.
 * One event `avis`: the reply's id, `up`, `down` or `retiré`, the reason's id when there is one; what she thinks of a
 * reply now is its newest such event. A thumb down is an alerte to him, with the reply's two first sentences and the
 * recipes of its turn; a reason given after it is one more, carrying the reason. « Autre chose… » sends nothing of
 * hers: the chat says its fixed line `correct.ask`, once a reply, with no call. Returns false for anything that is
 * not such a reply.
 */
export async function addAvis(env: Env, session: string | null, messageId: string, value: AvisValue, reason: string | null): Promise<boolean> {
  const reply = await env.DB.prepare("SELECT id, text, turn_id FROM message WHERE id = ? AND who = 'chat' AND fixed_id IS NULL")
    .bind(messageId).first<{ id: string; text: string; turn_id: string | null }>();
  if (!reply) return false;
  const statements = [
    env.DB.prepare("INSERT INTO event (kind, who, turn_id, session_id, data) VALUES ('avis', 'elle', ?, ?, ?)")
      .bind(reply.turn_id, session, JSON.stringify({ message: reply.id, value, ...(reason ? { reason } : {}) })),
  ];
  // What reaches him — written here and nowhere else. At the thumb-down touch: ONE alerte, with
  // the reply's two sentences and the recipes of its turn (its hour is the event's own). If she then picks a reason:
  // one more for the SAME reply, carrying the reason and naming the reply it completes — never counted as a second
  // thumb down (healthCounts). « Autre chose… » sends no second one: she says it herself, in her next message. The title of a recipe nobody can read is left out; her touch is kept and he is told all the same.
  const title = "CASE WHEN json_valid(v.body) THEN json_extract(v.body, '$.title') END";
  const recipesOf = `json((SELECT json_group_array(${title}) FROM turn_recipe t JOIN recipe r ON r.id = t.recipe_id
    JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version WHERE t.turn_id = ?1 AND ${title} IS NOT NULL))`;
  if (value === "down" && !reason) {
    statements.push(env.DB.prepare(`INSERT INTO event (kind, turn_id, data) SELECT 'alerte', ?1, json_object('cause', 'avis', 'message', ?2, 'reply', ?3, 'recipes', ${recipesOf})`)
      .bind(reply.turn_id, reply.id, twoSentences(reply.text)));
  } else if (value === "down" && reason !== "other") {
    statements.push(env.DB.prepare(`INSERT INTO event (kind, turn_id, data) SELECT 'alerte', ?1, json_object('cause', 'avis', 'completes', ?2, 'reason', ?3, 'words', ?4, 'reply', ?5, 'recipes', ${recipesOf})`)
      .bind(reply.turn_id, reply.id, reason, (WORDS as Record<string, string>)[`avis.${reason}`] ?? "", twoSentences(reply.text)));
  }
  if (value === "down" && reason === "other") {
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id) VALUES (?, 'chat', ?, 'correct.ask')")
      .bind(await onceId(reply.id, "avis.other"), WORDS["correct.ask"]));
  }
  await env.DB.batch(statements);
  return true;
}

/** The chat's latest reply — never a fixed line — and what she thinks of it now: `up`, `down`, or null. */
export const avisReading = (env: Env): Reading<{ message: string; value: "up" | "down" | null } | null> => ({
  ask: [env.DB.prepare(`SELECT m.id, (SELECT json_extract(e.data, '$.value') FROM event e
      WHERE e.kind = 'avis' AND json_extract(e.data, '$.message') = m.id ORDER BY e.id DESC LIMIT 1) AS value
    FROM message m WHERE m.who = 'chat' AND m.fixed_id IS NULL ORDER BY m.at DESC, m.rowid DESC LIMIT 1`)],
  tell: ([rows]) => {
    const row = rows![0] as { id: string; value: string | null } | undefined;
    return row ? { message: row.id, value: row.value === "up" || row.value === "down" ? row.value : null } : null;
  },
});
export const latestAvis = (env: Env) => alone(env, avisReading(env));

/** The alerte `tap échoué`: which tap, which card, the status — once for a card and a kind of tap in an hour, however often she touches. */
export async function tapFailed(env: Env, tap: string, on: { card?: string; recipe?: string }, status: number) {
  // What it is counted by: its card, or for a line of her list its recipe, or the kind of tap alone.
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'alerte', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'tap échoué' AND json_extract(data, '$.tap') = ?2
        AND json_extract(data, '$.card') IS ?3 AND (?3 IS NOT NULL OR json_extract(data, '$.recipe') IS ?4)
        AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour'))`)
    .bind(JSON.stringify({ cause: "tap échoué", tap, ...on, status }), tap, on.card ?? null, on.recipe ?? null).run();
}

export async function endTurn(env: Env, turnId: string, status: TurnEnd, kind: string, passing: boolean) {
  // (v2.86 M3, v2.87) The day's limit has its own sentence: it has stopped, her message is safe, she must write again.
  const line = kind === "plafond du jour" ? "err.cap" : "err.chat";
  const lineId = await onceId(turnId, "err.chat");
  await env.DB.batch([
    env.DB.prepare(`UPDATE turn SET status = ?2, error_kind = ?3, ms = ${SINCE_START} WHERE id = ?1 AND status = 'en cours'`)
      .bind(turnId, status, kind),
    env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id, turn_id)
      SELECT ?1, 'chat', ?2, ?5, ?3 WHERE EXISTS (SELECT 1 FROM turn WHERE id = ?3 AND status = ?4)`)
      .bind(lineId, WORDS[line], turnId, status, line),
    env.DB.prepare(`INSERT INTO event (kind, turn_id, data) SELECT 'alerte', ?1, ?2
      WHERE EXISTS (SELECT 1 FROM turn WHERE id = ?1 AND status = ?3)
      AND NOT EXISTS (SELECT 1 FROM event WHERE kind = 'alerte' AND turn_id = ?1 AND json_extract(data, '$.cause') = ?4)`)
      .bind(turnId, JSON.stringify({ cause: kind, passing }), status, kind),
  ]);
}

// --- her messages

/**
 * Her message, verbatim, under the id her page made; sent again, nothing is written. True when the site holds THESE words
 * and these photos under that id; false when it holds others: two pages opened on one draft send under one id, and the
 * second must not be told « stored » for words that are nowhere.
 */
export async function storeMessage(env: Env, id: string, text: string, photoIds: string[], session: string | null = null): Promise<boolean> {
  const photos = JSON.stringify(photoIds);
  const done = await env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, photo_ids, session_id) VALUES (?, 'elle', ?, ?, ?)")
    .bind(id, text, photos, session).run();
  if (done.meta.changes === 1) return true;
  return (await env.DB.prepare("SELECT 1 FROM message WHERE id = ? AND who = 'elle' AND text = ? AND photo_ids = ?").bind(id, text, photos).first()) !== null;
}

/**
 * The chat's one line for a message of hers with nothing to answer — photos that do not pass, sent alone (§6, v2.9):
 * `err.photo.kind` for one photo, `err.photo.kinds` for several; once a message, never once a photo.
 */
export async function answerUnreadable(env: Env, messageId: string, photos: number, session: string | null = null) {
  if (photos < 1) return;
  const id = photos > 1 ? "err.photo.kinds" : "err.photo.kind";
  const lineId = await onceId(messageId, "err.photo.kind");
  // With the line, once: why it was said — which message, and each photo it could not read, by its route, its type
  // and its size; what her phone tried is in that photo's own `photo` event (§12). A refusal always leaves its reason.
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO event (kind, who, session_id, data) SELECT 'photo non lue', 'elle', ?2, json_object('message', ?3, 'line', ?4,
        'photos', (SELECT json_group_array(json_object('photo', p.id, 'route', 'original', 'type', p.type, 'bytes', p.bytes))
          FROM message m, json_each(m.photo_ids) j JOIN photo p ON p.id = j.value WHERE m.id = ?3 AND p.original = 1))
      WHERE NOT EXISTS (SELECT 1 FROM message WHERE id = ?1)`).bind(lineId, session, messageId, id),
    env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id) VALUES (?, 'chat', ?, ?)").bind(lineId, WORDS[id], id),
  ]);
}

/** No key on this version (§3, §4): her message answered at once with `err.chat`, no turn, one alerte `clé absente`. */
export async function answerWithoutKey(env: Env, messageId: string) {
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id) VALUES (?, 'chat', ?, 'err.chat')")
      .bind(await onceId(messageId, "err.chat"), WORDS["err.chat"]),
    env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'alerte', ?1 WHERE NOT EXISTS
      (SELECT 1 FROM event WHERE kind = 'alerte' AND json_extract(data, '$.message') = ?2)`)
      .bind(JSON.stringify({ cause: "clé absente", message: messageId }), messageId),
  ]);
}

// --- turns (§6, « One turn at a time »): one conditional insert, then the messages it takes

/** A message of hers no turn has taken. */
const UNTAKEN = "m.who = 'elle' AND NOT EXISTS (SELECT 1 FROM turn_input t WHERE t.message_id = m.id)";
/** A message with something to answer: words, or a photo the model may see — never one taken out (§6, « A message with nothing to answer »). */
const ANSWERABLE = `(trim(m.text, ' ' || char(9, 10, 13)) <> '' OR EXISTS (SELECT 1 FROM json_each(m.photo_ids) j
  JOIN photo p ON p.id = j.value WHERE p.original = 0 AND p.id NOT IN ${PHOTOS_OUT}))`;
/**
 * A message kept: every turn that took it ended on a cap, a limit or a missing key (§6, the failures' table) — or, by
 * the review of the hand-over (fix 1), failed or was cut IN PASSING. Without the second half a cut
 * message was lost as soon as anything came between the cut and her next words: « Réessayer » stopped by the cap, or
 * a touch on her list. Her next message takes whatever no `fait` turn holds, which is what M1 rules.
 */
const KEPT = `m.who = 'elle' AND EXISTS (SELECT 1 FROM turn_input i WHERE i.message_id = m.id)
  AND NOT EXISTS (SELECT 1 FROM turn_input i JOIN turn t ON t.id = i.turn_id WHERE i.message_id = m.id
    AND NOT (t.status = 'échoué' AND t.error_kind IN (${sqlList(LIMIT_KINDS)}))
    AND NOT (t.status IN ('échoué', 'coupé') AND t.error_kind IN (${sqlList(PASSING_KINDS)})))`;
/**
 * A failed turn `t` she may retry by her tap (§6; design/conversation.md §6): after a passing failure at once; after
 * the daily cap once the UTC day has turned, and only then — an hour on, the same day, it would fail again; after a
 * limit or a missing key once the day has turned or an hour has passed — and only while no later turn exists. And only while it has something to answer: a tap's turn took no message; one that held a photo alone, taken
 * out since, has none left.
 */
const RETRYABLE = `t.status IN ('échoué', 'coupé') AND NOT EXISTS (SELECT 1 FROM turn l WHERE l.started_at > t.started_at)
  AND (t.error_kind IN (${sqlList(PASSING_KINDS)}) OR (t.error_kind IN (${sqlList(LIMIT_KINDS)})
    AND (date(t.started_at) < date('now') OR (t.error_kind <> 'plafond du jour' AND t.started_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')))))
  AND (NOT EXISTS (SELECT 1 FROM turn_input q WHERE q.turn_id = t.id)
    OR EXISTS (SELECT 1 FROM turn_input q JOIN message m ON m.id = q.message_id WHERE q.turn_id = t.id AND ${ANSWERABLE}))`;
/**
 * The latest turn `t`, when it failed in passing (§6, « And when she writes again instead of tapping "Réessayer" »,
 * v2.4): her next message's turn takes its messages too. `?1` is the turn being opened, which is not « a later turn ».
 */
const FAILED_IN_PASSING = `t.status IN ('échoué', 'coupé') AND t.error_kind IN (${sqlList(PASSING_KINDS)})
  AND NOT EXISTS (SELECT 1 FROM turn l WHERE l.started_at > t.started_at AND l.id <> ?1)`;
const WAITING = `EXISTS (SELECT 1 FROM message m WHERE ${UNTAKEN} AND ${ANSWERABLE})`;
/**
 * A message of hers that was answered: a turn that took it ended `fait` — read from the rows, never
 * from the turn object's memory. An answered message is never taken again, by a retry, by her next message or by the
 * turn that follows. (Rows from before « one run a turn »: every message of a `fait` turn counts as answered.)
 */
export const ANSWERED = `EXISTS (SELECT 1 FROM turn_input a JOIN turn d ON d.id = a.turn_id WHERE a.message_id = m.id AND d.status = 'fait')`;
/** The bounds of one turn: her waiting messages are taken until the next would pass either. */
export const MAX_TURN_MESSAGES = 4;
export const MAX_TURN_IMAGES = 10;
/**
 * THE ONE FUNCTION that takes her waiting messages — the same for the pile a busy run leaves, a
 * failure's and the cap's: of the messages `pile` names that were never answered, the oldest first, each whole, until
 * the next one would bring the turn past ten images or four messages; it stops there and never skips one to fit a
 * later one. A message holds five photos at most, so the first always fits. What is left opens the next turn.
 * As SQL: the ids taken; `pile` is a condition on `m`.
 */
const TAKE = (pile: string) => `SELECT id FROM (SELECT m.id, sum(CASE WHEN ${ANSWERABLE} THEN 1 ELSE 0 END) OVER pile AS n,
    sum((SELECT count(*) FROM json_each(m.photo_ids) j JOIN photo p ON p.id = j.value WHERE p.original = 0
      AND p.id NOT IN ${PHOTOS_OUT})) OVER pile AS images
  FROM message m WHERE m.who = 'elle' AND (${pile}) AND NOT ${ANSWERED} WINDOW pile AS (ORDER BY m.at, m.id))
  WHERE n <= ${MAX_TURN_MESSAGES} AND images <= ${MAX_TURN_IMAGES}`;
/** Whether a message this turn took was already in a turn stopped at its sixth answer. */
export const stoppedAtSix = async (env: Env, turnId: string): Promise<boolean> =>
  (await env.DB.prepare(`SELECT 1 FROM turn_input q JOIN turn_input i ON i.message_id = q.message_id JOIN turn t ON t.id = i.turn_id
    WHERE q.turn_id = ? AND t.id <> q.turn_id AND t.error_kind = '${SIX_KEPT}' LIMIT 1`).bind(turnId).first()) !== null;
const NONE_RUNNING = "NOT EXISTS (SELECT 1 FROM turn WHERE status = 'en cours')";

export type Opening =
  /** Her message: a turn if one of hers waits; it also takes what was kept after a cap or a limit, and the messages of
   * the turn that just failed in passing — never a tap does. */
  | { why: "message" }
  /** Her tap on « Réessayer »: the failed turn's messages again, if the thread shows the button for it (RETRYABLE). */
  | { why: "retry"; of: string }
  /** Her tap on a line of « À compléter »: a turn on that tap alone. */
  | { why: "tap"; recipeId: string; field: string | null };

/** A new turn, only if none runs and the opening's own condition holds — a message sent again never makes a second turn. */
export async function openTurn(env: Env, o: Opening = { why: "message" }): Promise<string | null> {
  const id = newId();
  const of = o.why === "retry" ? o.of : null;
  const may = {
    message: WAITING,
    retry: `EXISTS (SELECT 1 FROM turn t WHERE t.id = ?2 AND ${RETRYABLE})`,
    tap: "EXISTS (SELECT 1 FROM recipe WHERE id = ?3 AND state <> 'retirée')",
  }[o.why];
  // What it answers again: the failed turn of a retry; for a message, the turn that just failed in passing, or the
  // latest turn that left a kept message.
  const failed = o.why === "message" ? `(SELECT t.id FROM turn t WHERE ${FAILED_IN_PASSING})` : "NULL";
  const again = `coalesce(?2, ${failed}, (SELECT i.turn_id FROM message m JOIN turn_input i ON i.message_id = m.id JOIN turn t ON t.id = i.turn_id
    WHERE ${KEPT} ORDER BY t.started_at DESC LIMIT 1))`;
  const taken = o.why === "tap" ? "?2 IS NOT NULL AND 0" : `(${UNTAKEN}) OR (${KEPT}) OR EXISTS (SELECT 1 FROM turn_input f JOIN turn t ON t.id = f.turn_id
    WHERE f.message_id = m.id AND (f.turn_id = ?2${o.why === "message" ? ` OR (${FAILED_IN_PASSING})` : ""}))`;
  const tap = o.why === "tap" ? o : null;
  const [opened] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO turn (id, status, started_at, retry_of) SELECT ?1, 'en cours', ${NOW}, ${o.why === "tap" ? "NULL" : again}
      WHERE ${NONE_RUNNING} AND ${may} AND coalesce(?2, ?3, '') IS NOT NULL`).bind(id, of, tap?.recipeId ?? null),
    env.DB.prepare(`INSERT INTO turn_input (turn_id, message_id) SELECT ?1, id FROM (${TAKE(taken)})
      WHERE EXISTS (SELECT 1 FROM turn WHERE id = ?1)`).bind(id, of),
    env.DB.prepare(`INSERT INTO event (kind, who, turn_id, recipe_id, data) SELECT 'tap', 'elle', ?1, ?3, ?4
      WHERE ?2 <> 'message' AND EXISTS (SELECT 1 FROM turn WHERE id = ?1)`)
      .bind(id, o.why, tap?.recipeId ?? null, JSON.stringify(tap ? { tap: "todo", field: tap.field } : { tap: "retry", turn: of })),
    env.DB.prepare(`INSERT OR IGNORE INTO turn_recipe (turn_id, recipe_id, how) SELECT ?1, ?2, 'tap'
      WHERE ?2 IS NOT NULL AND EXISTS (SELECT 1 FROM turn WHERE id = ?1)`).bind(id, tap?.recipeId ?? null),
  ]);
  return opened!.meta.changes === 1 ? id : null;
}

/** The turn her first tap on « Réessayer » made for a failed one, for a second tap (§6, « Each tap ») — never the turn
 * of a later message that took the failed one's messages: the button is hidden by then, and a late tap is refused. */
export async function retryOf(env: Env, failedId: string): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT t.id FROM turn t WHERE t.retry_of = ?
    AND EXISTS (SELECT 1 FROM event e WHERE e.turn_id = t.id AND e.kind = 'tap') ORDER BY t.started_at LIMIT 1`).bind(failedId).first<{ id: string }>();
  return row?.id ?? null;
}

export async function turnRow(env: Env, turnId: string) {
  return env.DB.prepare("SELECT id, status, started_at, error_kind FROM turn WHERE id = ?")
    .bind(turnId).first<{ id: string; status: string; started_at: string; error_kind: string | null }>();
}

export async function runningTurn(env: Env): Promise<string | null> {
  const row = await env.DB.prepare("SELECT id FROM turn WHERE status = 'en cours'").first<{ id: string }>();
  return row?.id ?? null;
}

/** The ids of the messages a turn took. */
export async function turnInputIds(env: Env, turnId: string): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT message_id FROM turn_input WHERE turn_id = ?").bind(turnId).all<{ message_id: string }>();
  return results.map((r) => r.message_id);
}

/**
 * What one run sends of her thread (§8, « What is sent each turn »): the last `limit` messages that are not this
 * run's own, then this run's messages — each list oldest first. A reply written after a message of this run still
 * comes before it here: it is what the chat had said when the run began.
 */
/**
 * A fixed line of the chat that she took back (the cross on « Corriger »'s line) is no longer drawn and
 * no longer sent — the same condition in the two reads of her thread, her page's and the model's, so that they can
 * never disagree. Nothing is deleted: the row stays, and the tap that took it back is an event. `m` is the message.
 */
// The lines taken back are listed once for the whole read. Asked message by message, every tap of hers was
// read again for each message: a thread of two thousand messages took 0.76 s of the database for this alone.
export const NOT_TAKEN_BACK = (m: string) => `${m}.id NOT IN (SELECT json_extract(b.data, '$.line') FROM event b WHERE b.kind = 'tap'
  AND json_extract(b.data, '$.tap') = 'correct-back' AND json_extract(b.data, '$.line') IS NOT NULL)`;

export async function runMessages(env: Env, inputIds: string[], limit: number): Promise<{ thread: MessageRow[]; inputs: MessageRow[] }> {
  const ids = JSON.stringify(inputIds);
  const [thread, inputs] = await env.DB.batch<{ id: string; who: string; text: string; at: string; photo_ids: string }>([
    // (The review of the hand-over, fix 2) What waits for a LATER turn — a message of hers never answered and newer
    // than this turn's newest — is not shown to this one as « her thread before this turn »: it would be read, maybe
    // answered early, then answered again by its own turn. With nothing waiting behind, the read is what it was.
    env.DB.prepare(`SELECT m.id, m.who, m.text, m.at, m.photo_ids FROM message m WHERE m.id NOT IN (SELECT value FROM json_each(?1))
      AND ${NOT_TAKEN_BACK("m")}
      AND NOT (m.who = 'elle' AND NOT ${ANSWERED} AND m.at > (SELECT max(n.at) FROM message n WHERE n.id IN (SELECT value FROM json_each(?1))))
      ORDER BY m.at DESC, m.id DESC LIMIT ?2`).bind(ids, limit),
    env.DB.prepare("SELECT id, who, text, at, photo_ids FROM message WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY at, id").bind(ids),
  ]);
  const row = (m: { id: string; who: string; text: string; at: string; photo_ids: string }): MessageRow =>
    ({ ...m, photo_ids: JSON.parse(m.photo_ids) as string[] });
  return { thread: thread!.results.reverse().map(row), inputs: inputs!.results.map(row) };
}

/** What the batch that ends a turn writes after its reply, from two ids: the reply's, and that of the turn it opens if something of hers waits. */
export type AfterReply = (reply: string, next: string) => D1PreparedStatement[];

/**
 * A run ended with its reply (§6, « One turn at a time »; design/decisions.md, v2.86, M1 — ONE RUN A TURN): the reply is stored and
 * the turn is `fait`; and when a message of hers waits, A NEW TURN IS OPENED FOR IT IN THE SAME BATCH OF WRITES, so no
 * reader ever finds a moment with no turn and her page's dots do not blink. Each answer then has its own five
 * minutes. A turn already cut stays cut, gets no reply and opens nothing. `fixedId`: the reply is a fixed line.
 *
 * What the next turn takes is TAKE's, from: what no turn has taken; and — when the turn that ends had messages of its
 * own, so never after a tap on her list — what the bound left of the pile it drew from: the messages kept after a cap
 * or a limit, and those of the failed turn it answered again. The next turn is written only by the batch that wrote
 * this turn's reply: a second end of the same turn opens nothing.
 *
 * `after`: what the app itself says after the reply, the recall, written by this batch too: a
 * turn shown ended has nothing of its own still to come.
 */
export async function endRun(env: Env, turnId: string, reply: string, fixedId: string | null = null, after: AfterReply | null = null): Promise<{ status: "fait" | "gone"; next: string | null }> {
  const [replyId, nextId] = [newId(), newId()];
  const drew = "EXISTS (SELECT 1 FROM turn_input o WHERE o.turn_id = ?2)";
  const left = `(${UNTAKEN}) OR (${drew} AND ((${KEPT}) OR EXISTS (SELECT 1 FROM turn_input f JOIN turn e ON e.retry_of = f.turn_id
    WHERE e.id = ?2 AND f.message_id = m.id)))`;
  const [, done, opened] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO message (id, who, text, fixed_id, turn_id)
      SELECT ?1, 'chat', ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM turn WHERE id = ?4 AND status = 'en cours')`)
      .bind(replyId, reply, fixedId, turnId),
    env.DB.prepare(`UPDATE turn SET status = 'fait', ms = ${SINCE_START} WHERE id = ?1 AND status = 'en cours'`).bind(turnId),
    env.DB.prepare(`INSERT INTO turn (id, status, started_at, retry_of) SELECT ?1, 'en cours', ${NOW}, (SELECT retry_of FROM turn WHERE id = ?2)
      WHERE EXISTS (SELECT 1 FROM message WHERE id = ?3) AND ${NONE_RUNNING}
        AND EXISTS (SELECT 1 FROM message m WHERE m.who = 'elle' AND (${left}) AND NOT ${ANSWERED} AND ${ANSWERABLE})`).bind(nextId, turnId, replyId),
    env.DB.prepare(`INSERT INTO turn_input (turn_id, message_id) SELECT ?1, id FROM (${TAKE(left)})
      WHERE EXISTS (SELECT 1 FROM turn WHERE id = ?1)`).bind(nextId, turnId),
    ...(after?.(replyId, nextId) ?? []),
  ]);
  return { status: done!.meta.changes === 1 ? "fait" : "gone", next: opened!.meta.changes === 1 ? nextId : null };
}

// --- the thread, as her page reads it

/**
 * The welcome (§6, « Fixed lines in the thread »; S1): its lines, `welcome.1` to `welcome.4` at most, written at the first read of an
 * empty thread under four fixed ids — those rows are the record that it was shown, never again.
 */
/** `microphone`: whether the page that makes this first read draws the microphone — only her page can
 * know. The third line is then written in the wording she reads, once, as the four are written once: the model's
 * history never holds a line she did not see. A read that says nothing (the test script's) gets the keyboard's wording;
 * a later read with the other answer changes nothing. Its statements, for the batch of the caller's. `speaking`: false for a page that SAYS it draws no microphone — the words on speaking stand above her
 * box there (`box.speak`), so `welcome.3` is not written; a thread that has it keeps it. `living`: her side wears the living dress — three lines, in their own order, and never `welcome.3`: the
 * lit strip of her box says it, or « Parler » does.
 */
export async function welcome(env: Env, microphone = false, speaking = true, living = false): Promise<D1PreparedStatement[]> {
  // The line about the photo before the line about speaking: the first thing she is told to do is the
  // thing the welcome's picture shows. Each line keeps its id; a thread whose welcome is already written is never
  // rewritten — it keeps the order and the words it has.
  const lines = living ? (["welcome.1", "welcome.4", "welcome.2"] as const) : (["welcome.1", "welcome.2", "welcome.4", "welcome.3"] as const).filter((id) => speaking || id !== "welcome.3");
  const words: Record<string, string> = living ? WORDS : { ...WORDS, ...WELCOME_BEFORE, ...(microphone ? { "welcome.3": WELCOME_WITH_MIC } : {}) };
  const ids = await Promise.all(lines.map((id) => onceId("welcome", id)));
  // One statement, so its tests are all made before any line is in. `welcome.3` is not added to a welcome that already
  // holds `welcome.4`: that one was written without it, for a page that draws no microphone, and before her first
  // message another read, from a page with « Parler » or one that says nothing, must not put it back.
  const rows = lines.map((_, i) => `(?${i * 4 + 1}, ?${i * 4 + 2}, ?${i * 4 + 3}, ?${i * 4 + 4})`).join(", ");
  return [env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id, at)
    SELECT column1, 'chat', column2, column3, strftime('%Y-%m-%dT%H:%M:%f', 'now', column4) || 'Z' FROM (VALUES ${rows})
    WHERE NOT EXISTS (SELECT 1 FROM message WHERE fixed_id IS NULL OR fixed_id NOT LIKE 'welcome.%')
      AND (column3 <> 'welcome.3' OR NOT EXISTS (SELECT 1 FROM message WHERE fixed_id = 'welcome.4'))`)
    .bind(...lines.flatMap((id, i) => [ids[i], words[id], id, `+0.00${i} seconds`]))];
}

/**
 * Where an answer of her thread begins: the place of its first message. What her page holds runs without
 * a hole from one message to the end of her thread, so one place says it all; the order is `(at, id)`, and the cut
 * compares the pair, because two messages may be of the same instant. `WHOLE` stands before every message.
 */
export type Begin = { at: string; id: string };
export const WHOLE: Begin = { at: "", id: "" };
const SINCE = (m: string) => `(${m}.at, ${m}.id) >= (?1, ?2)`;
/** How many messages her page opens on and gains at a time; how many it is given before what it was brought to. */
const PART = 40, BEFORE = 20;

/**
 * The beginning her page asks for, as one statement of the read's first batch: one row, `Begin`, or none for a thread
 * of nothing. `from`, the first message the page holds, is kept; `older` puts it forty messages earlier; `around` — a
 * message, a card or a look — puts it twenty before that thing. Of two the earlier wins: the page never loses its
 * start. Without them, or with ids that name nothing, the last forty. A line she took back is never counted, though it
 * still marks its place: she may take back the very line her page begins on.
 * Where a thing stands is where her page draws it: a card after the last line of the chat in its turn, else after the
 * last message at or before it; a wish's look after its own line, any other look after the last line of its turn.
 */
export function beginning(env: Env, ask: { from: string | null; older: boolean; around: string | null }): D1PreparedStatement {
  const shown = NOT_TAKEN_BACK("s");
  const lineOf = (turn: string) => `(SELECT s.id FROM message s WHERE s.turn_id = ${turn} AND s.who = 'chat' AND ${shown} ORDER BY s.at DESC, s.id DESC LIMIT 1)`;
  const lineAt = (at: string) => `(SELECT s.id FROM message s WHERE s.at <= ${at} AND ${shown} ORDER BY s.at DESC, s.id DESC LIMIT 1)`;
  const back = (where: string, n: number) => `SELECT at, id FROM (SELECT s.at, s.id FROM message s WHERE ${shown} AND ${where} ORDER BY s.at DESC, s.id DESC LIMIT ${n})`;
  return env.DB.prepare(`WITH held AS (SELECT at, id FROM message WHERE id = ?1),
    stood AS (SELECT at, id FROM message WHERE id = coalesce((SELECT id FROM message WHERE id = ?3),
      (SELECT coalesce(${lineOf("c.turn_id")}, ${lineAt("c.at")}) FROM card c WHERE c.id = ?3),
      (SELECT coalesce(json_extract(p.data, '$.message'), ${lineOf("p.turn_id")}, ${lineAt("p.at")}) FROM event p
        WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ?3 ORDER BY p.id LIMIT 1))),
    ends AS (SELECT at, id FROM message WHERE id IN (SELECT id FROM held) OR id IN (SELECT id FROM stood)
      UNION ALL ${back("?2 = 1 AND (s.at, s.id) < (SELECT at, id FROM held)", PART)}
      UNION ALL ${back("(s.at, s.id) < (SELECT at, id FROM stood)", BEFORE)}
      UNION ALL ${back("NOT EXISTS (SELECT 1 FROM held) AND NOT EXISTS (SELECT 1 FROM stood)", PART)})
    SELECT s.at, s.id FROM message s WHERE ${shown} AND (s.at, s.id) >= (SELECT at, id FROM ends ORDER BY at, id LIMIT 1)
    ORDER BY s.at, s.id LIMIT 1`).bind(ask.from, ask.older ? 1 : 0, ask.around);
}

/** `retry`: on `err.chat`, the turn « Réessayer » retries, while that turn is RETRYABLE (§6). */
const THREAD = `SELECT m.id, m.who, m.text, m.fixed_id, m.at, m.photo_ids, m.turn_id, (SELECT t.id FROM turn t WHERE t.id = m.turn_id
    AND m.fixed_id IN ('err.chat', 'err.cap') AND ${RETRYABLE}) AS retry FROM message m`;

/**
 * The welcome's first two lines are SHOWN in words that still stand, whatever is stored: a kitchen opened
 * early on would greet her in words since withdrawn. The rows are never touched, and the model is still
 * sent what they hold (`runMessages`). A first line stored in today's words, or in the ones of the welcome of
 * four lines, is shown as it is; an older one belongs to a welcome of four, and takes that one's words.
 */
const TODAY = (id: string | null, stored: string) => (id === "welcome.2" ? WORDS[id] : id === "welcome.1" && stored !== WORDS[id] ? WELCOME_BEFORE[id] : null);

/**
 * Her thread, oldest first. A message's photos are drawn from what the message lists (the review, B-P7) —
 * never from a photo row's first message — in her order: `photos` the redrawn ones, each with its `shapes` entry
 * (width, height) so its place is kept before it loads; `unreadable` how many it lists that are kept as originals,
 * drawn as a grey frame and never served. A photo taken out, redrawn or original, is in `out` alone.
 */
export const thread = (env: Env) => alone(env, threadReading(env));
export const threadReading = (env: Env, begin: Begin = WHOLE): Reading<ThreadMessage[]> => ({ ask: [
  env.DB.prepare(`${THREAD} WHERE ${NOT_TAKEN_BACK("m")} AND ${SINCE("m")} ORDER BY m.at, m.id`).bind(begin.at, begin.id),
  env.DB.prepare(`SELECT id, width, height, original, id IN ${PHOTOS_OUT} AS taken_out, id IN ${PHOTOS_HELD} AS held, id IN ${PHOTOS_ONLINE} AS online FROM photo WHERE id IN
    (SELECT j.value FROM message m, json_each(m.photo_ids) j WHERE m.who = 'elle' AND ${SINCE("m")})`).bind(begin.at, begin.id),
], tell: ([messages, photos]) => {
  const rows = new Map(photos!.map((p) => [p.id as string, p as { width: number | null; height: number | null; original: number; taken_out: number; held: number; online: number }]));
  return messages!.map((m) => {
    const listed = (JSON.parse(m.photo_ids as string) as string[]).flatMap((id) => (rows.has(id) ? [{ id, ...rows.get(id)! }] : []));
    const there = listed.filter((p) => !p.taken_out);
    const shown = there.filter((p) => p.original === 0);
    return {
      id: m.id as string, who: m.who as string, text: TODAY(m.fixed_id as string | null, m.text as string) ?? (m.text as string), fixed_id: (m.fixed_id as string | null) ?? null,
      photos: shown.map((p) => p.id), shapes: shown.map((p) => [p.width ?? 4, p.height ?? 3] as [number, number]),
      unreadable: there.length - shown.length,
      out: listed.filter((p) => p.taken_out).map((p) => p.id), held: shown.filter((p) => p.held).map((p) => p.id),
      resend: listed.filter((p) => p.taken_out && p.online).map((p) => p.id), at: m.at as string, retry: (m.retry as string | null) ?? null,
      turn: (m.turn_id as string | null) ?? null,
    };
  });
} });
/** The welcome as the living dress shows it, whatever was written and
 * whatever follows: the three lines of today, in their order, `welcome.3` not among them. FOR THE EYE ALONE: no row is
 * written, changed or removed, and the model is still sent what is kept (`runMessages`). A part of her thread that
 * begins inside the welcome keeps its order: its first line is the place her page asks from (`beginning`).
 */
export function openingLines(messages: ThreadMessage[]): ThreadMessage[] {
  const order: Record<string, number> = { "welcome.1": 0, "welcome.4": 1, "welcome.2": 2 }, today = WORDS as Record<string, string>;
  const welcome = messages.filter((m) => m.fixed_id! in order).map((m) => ({ ...m, text: today[m.fixed_id!]! }));
  if (welcome[0]?.fixed_id === "welcome.1") welcome.sort((a, b) => order[a.fixed_id!]! - order[b.fixed_id!]!);
  return messages.flatMap((m) => (m.fixed_id === "welcome.3" ? [] : m.fixed_id! in order ? [welcome.shift()!] : [m]));
}
/** The turns of the lines `thread` shows, as SQL over the beginning's `?1` and `?2`: what its cards are read by, without waiting for it. */
export const THREAD_TURNS = `SELECT m.turn_id FROM message m WHERE m.turn_id IS NOT NULL AND ${NOT_TAKEN_BACK("m")} AND ${SINCE("m")}`;

/** Whether a message stands before that beginning: a line she took back is not one. */
export const olderReading = (env: Env, begin: Begin): Reading<boolean> => ({
  ask: [env.DB.prepare(`SELECT 1 AS older FROM message m WHERE (m.at, m.id) < (?1, ?2) AND ${NOT_TAKEN_BACK("m")} LIMIT 1`).bind(begin.at, begin.id)],
  tell: ([rows]) => rows!.length > 0,
});

// --- photos (§5): a redrawn JPEG once under its hash, an original under her page's id; never deleted, never public

export async function storePhoto(env: Env, id: string, messageId: string, bytes: Uint8Array, size: { width: number; height: number }) {
  const sha = await sha256Hex(bytes);
  await env.FILES.put(`photos/${sha}.jpg`, bytes, {
    onlyIf: new Headers({ "If-None-Match": "*" }), httpMetadata: { contentType: "image/jpeg" },
  });
  await env.DB.prepare(`INSERT OR IGNORE INTO photo (id, sha256, bytes, width, height, type, message_id, original)
    VALUES (?, ?, ?, ?, ?, 'image/jpeg', ?, 0)`).bind(id, sha, bytes.byteLength, size.width, size.height, messageId).run();
}

/**
 * A photo her page could not redraw, kept as sent under her page's id, streamed to the bucket (an iPhone's original can
 * be large) and hashed on the way; one alerte with its type and size, the first time only. Sent again under the same
 * id, it writes nothing once its row exists — an object left without its row by a failure is given it by the resend
 * (the review of an earlier commit, m4).
 */
export async function storeOriginal(env: Env, id: string, messageId: string, body: ReadableStream, length: number, type: string) {
  const key = `originals/${id}`;
  if (await env.DB.prepare("SELECT 1 AS x FROM photo WHERE id = ?").bind(id).first()) return;
  const digest = new crypto.DigestStream("SHA-256");
  const sized = new FixedLengthStream(length);
  const [toStore, toHash] = body.tee();
  const piping = toStore.pipeTo(sized.writable);
  const hashing = toHash.pipeTo(digest);
  await env.FILES.put(key, sized.readable, { httpMetadata: { contentType: type } });
  await Promise.all([piping, hashing]);
  const sha = toHex(new Uint8Array(await digest.digest));
  const added = await env.DB.prepare(`INSERT OR IGNORE INTO photo (id, sha256, bytes, type, message_id, original)
    VALUES (?, ?, ?, ?, ?, 1)`).bind(id, sha, length, type, messageId).run();
  if (added.meta.changes === 1) await addEvent(env, "alerte", { cause: "photo originale", photo: id, type, bytes: length });
}

export async function photoRows(env: Env, ids: string[]): Promise<PhotoRow[]> {
  const wanted = ids.filter(isId);
  if (wanted.length === 0) return [];
  const { results } = await env.DB.prepare(`SELECT id, sha256, width, height, original, id IN ${PHOTOS_OUT} AS taken_out FROM photo
    WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(wanted)).all<PhotoRow>();
  return wanted.map((id) => results.find((r) => r.id === id)).filter((r): r is PhotoRow => r !== undefined);
}

/**
 * She takes a photo out of her thread, or puts it back — or he does, by his command: one event,
 * written by one statement that holds every condition, so a double touch writes one and two phones cannot disagree.
 * Refused while a recipe's latest or published version holds it (`held`). `busy`: a turn is running and may be reading
 * it, whichever message it came with — her page asks again when the turn has ended. Putting back waits for nothing; it is
 * refused (`resend`, v2.131: it can only be sent again) while the version online of a published recipe names the photo —
 * her site is reached by her « Publier » alone — and when its file is not there, which would stop her next turns. `since`: the hour of a touch her phone kept while a turn ran; put back after it, the photo stays where it is.
 */
export async function movePhoto(env: Env, id: string, out: boolean, who: "elle" | "lui", session: string | null = null, since: string | null = null): Promise<"done" | "again" | "busy" | "held" | "resend" | "none"> {
  const [row] = out ? [] : await photoRows(env, [id]);
  if (row?.taken_out && !(await env.FILES.head(row.original ? `originals/${id}` : `photos/${row.sha256}.jpg`))) return "resend";
  const backSince = (hour: string) => `EXISTS (SELECT 1 FROM event b WHERE b.kind = 'photo remise' AND json_extract(b.data, '$.photo') = ?1 AND b.at > ${hour})`;
  const done = await env.DB.prepare(`INSERT INTO event (kind, who, session_id, data) SELECT ?2, ?3, ?4, json_object('photo', ?1, 'from', 'thread')
    WHERE EXISTS (SELECT 1 FROM photo WHERE id = ?1) AND ?1 ${out ? "NOT IN" : "IN"} ${PHOTOS_OUT} AND NOT ${backSince("?5")}
    AND ${out ? `?1 NOT IN ${PHOTOS_HELD} AND ${NONE_RUNNING}` : `?1 NOT IN ${PHOTOS_ONLINE}`}`).bind(id, out ? "photo retirée" : "photo remise", who, session, since).run();
  if (done.meta.changes === 1) return "done";
  const why = await env.DB.prepare(`SELECT id IN ${PHOTOS_OUT} AS is_out, id IN ${PHOTOS_HELD} AS held, ${backSince("?2")} AS back_since FROM photo WHERE id = ?1`)
    .bind(id, since).first<{ is_out: number; held: number; back_since: number }>();
  if (!why) return "none";
  if ((why.is_out === 1) === out || why.back_since === 1) return "again";
  if (!out) return "resend";
  return why.held === 1 ? "held" : "busy";
}

/** The photos that are out, for the night's export. */
export async function photosOut(env: Env): Promise<Set<string>> {
  const { results } = await env.DB.prepare(`SELECT id FROM photo WHERE id IN ${PHOTOS_OUT}`).all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}

/** Her last photos in the thread, newest first, for his command to name one: ids, hours and sizes — never a word of hers. */
export async function lastPhotos(env: Env) {
  const { results } = await env.DB.prepare(`SELECT p.id, m.at, p.width, p.height, p.bytes, p.original, p.id IN ${PHOTOS_OUT} AS out, p.id IN ${PHOTOS_HELD} AS held
    FROM message m, json_each(m.photo_ids) j JOIN photo p ON p.id = j.value WHERE m.who = 'elle' ORDER BY m.at DESC, m.id DESC, j.key DESC LIMIT 20`)
    .all<{ id: string; at: string; width: number | null; height: number | null; bytes: number; original: number; out: number; held: number }>();
  return results;
}

/** For how many of her turns a photo no recipe holds is shown again — a judgement: a doorbell, a « plus tard », a second thought. */
const CARRY_TURNS = 3;

/**
 * The photos shown to the chat again (§8, v2.21 and v2.24): those of the messages her last three turns before this one
 * answered that no recipe version holds — never an original, never one of this run's own. The newest are kept when
 * there are more than `limit`; they come back oldest first. Past those three turns a photo is carried no further;
 * one taken out of her thread is not carried at all, nor one whose file is not there: her turn goes without it.
 * One query decides the rest.
 */
export async function carriedPhotos(env: Env, turnId: string, inputIds: string[], limit: number): Promise<PhotoRow[]> {
  if (limit < 1) return [];
  const { results } = await env.DB.prepare(`SELECT p.id, p.sha256, p.width, p.height, p.original, 0 AS taken_out
    FROM message m, json_each(m.photo_ids) j JOIN photo p ON p.id = j.value
    WHERE m.id IN (SELECT i.message_id FROM turn_input i WHERE i.turn_id IN
        (SELECT b.id FROM turn b WHERE b.started_at < (SELECT started_at FROM turn WHERE id = ?1) ORDER BY b.started_at DESC LIMIT ${CARRY_TURNS}))
      AND m.id NOT IN (SELECT value FROM json_each(?2)) AND p.original = 0 AND p.width IS NOT NULL AND p.id NOT IN ${PHOTOS_OUT}
      AND NOT EXISTS (SELECT 1 FROM recipe_version v, ${NAMED} WHERE ${NAMED_ID} = p.id)
    ORDER BY m.at DESC, m.id DESC, j.key DESC`).bind(turnId, JSON.stringify(inputIds)).all<PhotoRow>();
  const files = await Promise.all(results.map((p) => env.FILES.head(`photos/${p.sha256}.jpg`)));
  return results.filter((_, i) => files[i]).slice(0, limit).reverse();
}

/** Which photo of hers may be shown, by its hash: never an original, nor one taken out. The one check of both her addresses below, so that what is refused is refused at both. */
async function shownSha(env: Env, id: string): Promise<string | null> {
  const [row] = await photoRows(env, [id]);
  return !row || row.original !== 0 || row.taken_out ? null : row.sha256;
}
/** A photo of hers as stored, never an original (§3, §4, `GET /k/<key>/photo/<id>`). */
export async function herPhoto(env: Env, id: string, request: Request): Promise<R2ObjectBody | R2Object | null> {
  const sha = await shownSha(env, id);
  return sha === null ? null : env.FILES.get(`photos/${sha}.jpg`, { range: request.headers, onlyIf: request.headers });
}
/** A film of « Mes vidéos » (design/product.md), whole or one piece of it; which film may be asked, her.ts decides. */
export const herFilm = (env: Env, sha256: string, range?: R2Range): Promise<R2ObjectBody | null> =>
  env.FILES.get(`videos/${sha256}.mp4`, range ? { range } : {});
/** The bucket's own list of films, or null; one past `most` bytes is not read, and comes back as nothing that can be. */
export async function filmList(env: Env, most: number): Promise<string | null> {
  const list = await env.FILES.get("videos/liste.json");
  if (!list || list.size <= most) return list && list.text();
  await list.body.cancel();
  return `${list.size} bytes`;
}
/** The films the bucket holds: their prints, each with its weight. */
export const filmsHeld = async (env: Env): Promise<Map<string, number>> =>
  new Map((await env.FILES.list({ prefix: "videos/" })).objects.filter((o) => o.key.endsWith(".mp4")).map((o) => [o.key.slice(7, -4), o.size]));
/** One event, `liste des films`, with the cause: one an hour at most, as small.ts's; nothing goes to his phone. */
export async function filmListUnread(env: Env, cause: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'liste des films', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'liste des films' AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour'))`).bind(JSON.stringify({ cause })).run();
}
export const herFilmPicture = (env: Env, sha256: string): Promise<R2ObjectBody | null> => env.FILES.get(`videos/${sha256}.jpg`);
/** Its small copy; `make` false writes nothing (small.ts). */
export async function herSmallPhoto(env: Env, id: string, request: Request, make = true): Promise<SmallPhoto | null> {
  const sha = await shownSha(env, id);
  return sha ? smallPhoto(env, id, sha, request, make) : null;
}

// --- model calls (§5, §8): opened with the reservation, under the daily cap, in one statement; closed once

/** What a `model_call` row is opened with — and, read back from it, all a replay needs to rebuild its request. */
export type CallSpec = {
  turnId: string; run: number; n: number; systemSha: string; settingsSha: string; contextSha: string;
  messageIds: string[]; photoIds: string[]; toolResults: unknown[];
};

/** The fixed system text, the settings and the live context: each distinct one kept once, under its hash. */
export async function keepCallTexts(env: Env, system: { sha: string; text: string }, context: { sha: string; text: string },
  settings: { sha: string; json: string }) {
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO system_prompt (sha256, text) VALUES (?, ?)").bind(system.sha, system.text),
    env.DB.prepare("INSERT OR IGNORE INTO turn_context (sha256, text) VALUES (?, ?)").bind(context.sha, context.text),
    env.DB.prepare("INSERT OR IGNORE INTO call_settings (sha256, json) VALUES (?, ?)").bind(settings.sha, settings.json),
  ]);
}

/**
 * The parts of a call's request, read from the rows alone (§8, « One builder, and the replay »): the loop calls this
 * on what it has just written, a replay on what a `model_call` row names. `images` caches a photo's bytes by its hash.
 */
/** A line of her thread as the model is sent it. One line differs from its stored row: the welcome's
 * third line stored in its « Parler » wording — her section first opened on a device that draws the button — is sent
 * in the keyboard's wording, the one for an iPhone, where no « Parler » is drawn (row 13's rule for the page, mirrored
 * here; both wordings are A.2's). Every other line is sent as stored, and no row is ever changed. `render`: the
 * builder's rule the call was made under — a call kept before this rule is rebuilt as it was sent.
 */
export const sentAs = (who: string, text: string, render: number): string =>
  (render >= 4 && who === "chat" && text === WELCOME_WITH_MIC ? WORDS["welcome.3"] : text);

export async function requestParts(env: Env, c: CallSpec, images: Map<string, string> = new Map()): Promise<Parts> {
  const ids = JSON.stringify(c.messageIds);
  const [texts, messages, inputs, photos, earlier] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`SELECT (SELECT json FROM call_settings WHERE sha256 = ?1) AS settings,
      (SELECT text FROM system_prompt WHERE sha256 = ?2) AS system, (SELECT text FROM turn_context WHERE sha256 = ?3) AS context`)
      .bind(c.settingsSha, c.systemSha, c.contextSha),
    env.DB.prepare("SELECT id, who, text, at, photo_ids FROM message WHERE id IN (SELECT value FROM json_each(?))").bind(ids),
    env.DB.prepare("SELECT message_id FROM turn_input WHERE turn_id = ?").bind(c.turnId),
    env.DB.prepare(`SELECT id, sha256, original FROM photo WHERE id IN (SELECT value FROM json_each(?2))
      OR id IN (SELECT j.value FROM message m, json_each(m.photo_ids) j WHERE m.id IN (SELECT value FROM json_each(?1))) ORDER BY id`)
      .bind(ids, JSON.stringify(c.photoIds)),
    env.DB.prepare(`SELECT reply, tool_results FROM model_call WHERE turn_id = ? AND run = ? AND n < ? AND stop_reason = 'tool_use'
      ORDER BY n`).bind(c.turnId, c.run, c.n),
  ]);
  const text = texts!.results[0] as { settings: string | null; system: string | null; context: string | null };
  if (text.settings === null || text.system === null || text.context === null) throw new Error("a call's settings, prompt or context is not kept");
  const byId = new Map(messages!.results.map((m) => [m.id as string, m]));
  const photoById = new Map(photos!.results.map((p) => [p.id as string, p as { id: string; sha256: string; original: number }]));
  const sent: Parts["images"] = [];
  for (const id of c.photoIds) {
    const sha = photoById.get(id)?.sha256 ?? "";
    if (!images.has(sha)) {
      const object = await env.FILES.get(`photos/${sha}.jpg`);
      if (!object) throw new Error(`photo ${id} is not in the bucket`);
      images.set(sha, toBase64(new Uint8Array(await object.arrayBuffer())));
    }
    sent.push({ id, base64: images.get(sha)! });
  }
  const settings = JSON.parse(text.settings) as Settings;
  return {
    settings, system: text.system, context: text.context,
    messages: c.messageIds.flatMap((id) => {
      const m = byId.get(id);
      return m ? [{ id, who: m.who as string, text: sentAs(m.who as string, m.text as string, settings.about.render), at: m.at as string, photo_ids: JSON.parse(m.photo_ids as string) as string[] }] : [];
    }),
    turnInputIds: inputs!.results.map((r) => r.message_id as string),
    photos: [...photoById.values()].map((p) => ({ id: p.id, original: p.original })),
    images: sent,
    earlier: earlier!.results.map((r) => ({ reply: JSON.parse(r.reply as string), tool_results: JSON.parse(r.tool_results as string) })),
    toolResults: c.toolResults as Parts["toolResults"],
  };
}

export type CallOpening = CallSpec & { id: string; commit: string | null; model: string; reservedMicro: number; requestSha: string };

/** True if the call may go: today's costs, plus open reservations, plus this one stay under the cap (UTC day). */
export async function openCall(env: Env, c: CallOpening, capMicro: number): Promise<boolean> {
  const opened = await env.DB.prepare(`INSERT INTO model_call
    (id, turn_id, n, commit_sha, model, system_sha256, message_ids, tool_results, reserved_micro,
     run, settings_sha256, context_sha256, photo_ids, request_sha256)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?11, ?12, ?13, ?14, ?15
    WHERE (SELECT coalesce(sum(CASE WHEN closed_at IS NULL THEN reserved_micro ELSE coalesce(cost_micro, 0) END), 0)
      FROM model_call WHERE at >= strftime('%Y-%m-%dT00:00:00.000Z', 'now')) + ?9 <= ?10`)
    .bind(c.id, c.turnId, c.n, c.commit, c.model, c.systemSha, JSON.stringify(c.messageIds), JSON.stringify(c.toolResults),
      c.reservedMicro, capMicro, c.run, c.settingsSha, c.contextSha, JSON.stringify(c.photoIds), c.requestSha).run();
  return opened.meta.changes === 1;
}

export type CallClosing = {
  reply: unknown; inputTokens: number | null; outputTokens: number | null; cacheWriteTokens: number | null;
  cacheReadTokens: number | null; costMicro: number | null; stopReason: string | null; errorKind: string | null;
  status: number | null; ms: number;
};

export async function closeCall(env: Env, id: string, c: CallClosing) {
  await env.DB.prepare(`UPDATE model_call SET reply = ?2, input_tokens = ?3, output_tokens = ?4, cache_write_tokens = ?5,
    cache_read_tokens = ?6, cost_micro = ?7, stop_reason = ?8, error_kind = ?9, status = ?10, ms = ?11, closed_at = ${NOW}
    WHERE id = ?1 AND closed_at IS NULL`)
    .bind(id, c.reply === null ? null : JSON.stringify(c.reply), c.inputTokens, c.outputTokens, c.cacheWriteTokens,
      c.cacheReadTokens, c.costMicro, c.stopReason, c.errorKind, c.status, c.ms).run();
}

// --- what a run's live context is made from (§8, « What is sent each turn »), beside her recipes

/** The turns that took the messages of turn ?1 before it: what they saved must not be saved again (§6). SQL. */
export const TURNS_BEFORE = `(SELECT DISTINCT b.turn_id FROM turn_input a JOIN turn_input b ON b.message_id = a.message_id
    WHERE a.turn_id = ?1 AND b.turn_id <> ?1)`;

/** `unsaid`: what stands for a text of hers that holds a memory (memory-held.ts); the context is kept, in `turn_context`. */
export async function runFacts(env: Env, turnId: string, inputIds: string[], unsaid: (text: string) => string) {
  const before = TURNS_BEFORE;
  const [opened, versions, cards, wishes, offers, tap, judged] = await env.DB.batch<Record<string, unknown>>([
    // (`answered`: a reply of the chat's was written since she opened — a pile the bound splits is « the first » once.)
    env.DB.prepare(`SELECT (SELECT max(at) FROM event WHERE kind = 'appareil') AS opened,
      (SELECT max(at) FROM message WHERE who = 'elle' AND id NOT IN (SELECT value FROM json_each(?1))) AS said,
      EXISTS (SELECT 1 FROM message r WHERE r.who = 'chat' AND r.fixed_id IS NULL AND r.turn_id IS NOT NULL
        AND r.at > (SELECT max(at) FROM event WHERE kind = 'appareil')) AS answered`).bind(JSON.stringify(inputIds)),
    env.DB.prepare(`SELECT recipe_id, n, json_extract(body, '$.title') AS title FROM recipe_version WHERE turn_id IN ${before} ORDER BY at, n`).bind(turnId),
    env.DB.prepare(`SELECT kind, recipe_id FROM card WHERE kind <> 'recette' AND turn_id IN ${before} ORDER BY at`).bind(turnId),
    env.DB.prepare(`SELECT kind, text FROM wish WHERE turn_id IN ${before} ORDER BY at`).bind(turnId),
    env.DB.prepare(`SELECT card_id, json_extract(data, '$.summary') AS summary FROM event WHERE kind = 'souhait proposé' AND turn_id IN ${before} ORDER BY id`).bind(turnId),
    env.DB.prepare(`SELECT recipe_id, json_extract(data, '$.field') AS field FROM event
      WHERE kind = 'tap' AND turn_id = ? AND json_extract(data, '$.tap') = 'todo' LIMIT 1`).bind(turnId),
    // The chat's last reply before this turn, and what she thinks of it now.
    env.DB.prepare(`SELECT m.text, (SELECT e.data FROM event e WHERE e.kind = 'avis' AND json_extract(e.data, '$.message') = m.id ORDER BY e.id DESC LIMIT 1) AS avis,
        (SELECT json_extract(e.data, '$.reason') FROM event e WHERE e.kind = 'avis' AND json_extract(e.data, '$.message') = m.id
          AND json_extract(e.data, '$.reason') IS NOT NULL ORDER BY e.id DESC LIMIT 1) AS reason
      FROM message m WHERE m.who = 'chat' AND m.fixed_id IS NULL AND (m.turn_id IS NULL OR m.turn_id <> ?1) ORDER BY m.at DESC, m.rowid DESC LIMIT 1`).bind(turnId),
  ]);
  const last = judged!.results[0] as { text: string; avis: string | null; reason: string | null } | undefined;
  const down = last?.avis && (JSON.parse(last.avis) as { value?: string }).value === "down";
  const o = opened!.results[0] as { opened: string | null; said: string | null; answered: number };
  return {
    firstSinceOpening: o.opened !== null && (o.said === null || o.opened > o.said) && !o.answered,
    saved: [
      ...versions!.results.map((v) => `recipe [${v.recipe_id}] ${v.title ?? ""}, saved by save_draft`),
      ...cards!.results.map((c) => `a card (${c.kind}) prepared for recipe [${c.recipe_id}]`),
      ...offers!.results.map((o) => `a wish offered with note_wish on card [${o.card_id}], shown to her: ${unsaid(String(o.summary))}`),
      ...wishes!.results.map((w) => `noted with note_wish (${w.kind}): ${unsaid(String(w.text))}`),
    ],
    tapped: (tap!.results[0] as { recipe_id: string; field: string | null } | undefined) ?? null,
    /** She touched « ça ne va pas » on the chat's last reply: the reason she gave, if one, and that reply. */
    thumbDown: down ? { reason: last!.reason, reply: unsaid(last!.text) } : null,
  };
}

// --- the health address (§3, §4)

/** The number of the last migration: the one thing `/health` reads. */
export const schemaOf = async (env: Env): Promise<number | null> =>
  (await env.DB.prepare("SELECT max(n) AS v FROM schema_version").first<{ v: number | null }>())?.v ?? null;

export async function healthCounts(env: Env) {
  await freezeStuckTurns(env);
  const [schema, running, unseen] = await env.DB.batch<Record<string, number | null>>([
    env.DB.prepare("SELECT max(n) AS v FROM schema_version"),
    env.DB.prepare("SELECT count(*) AS v FROM turn WHERE status = 'en cours'"),
    // Counted by what happened, not by message: an alerte that completes another — her reason, after her
    // thumb down on the same reply — is not a second one.
    env.DB.prepare(`SELECT count(*) AS v FROM event WHERE kind = 'alerte' AND json_extract(data, '$.completes') IS NULL
      AND id > coalesce((SELECT max(id) FROM event WHERE kind = 'alertes lues'), 0)`),
  ]);
  return { schema: schema!.results[0]!.v ?? null, turnsRunning: running!.results[0]!.v ?? 0, alertesUnseen: unseen!.results[0]!.v ?? 0 };
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
