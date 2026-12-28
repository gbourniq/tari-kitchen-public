// What did not work for her has an end, and she is told of it once, in her chat (design/decisions.md;
// design/conversation.md §7, `problem.fixed`, `problem.talk`).
//   GET  /o/<key>/problemes        every problem with no end yet, the oldest first, each with the lines she would read;
//                                  the wishes that wait, the same way (`wishes`, v2.194 E);
//                                  and, apart (`unread`), those ended whose line is not in her thread yet
//   POST /o/<key>/problemes/<id>   {"end": "arrangé" | "guillaume" | "répondu", "with": [other ids]} — one event, `problème réglé`
//        for a wish                {"end": "fait" | "guillaume", "with": […], "where": a sentence, with `fait` alone} — one event a
//                                  wish, `souhait réglé`: its state from then on (wishes.ts), which no runner takes
// THE LINE is written at a read of her thread, never by those addresses, as `look.undone` is (her.ts): under an id the
// event holds, so that two reads at once write it once, and a restored copy never says it again. Her own words are
// quoted, as his alert finds them (him.ts), and drawn as plain text; none is in an event or a log. Nothing of hers is
// changed; no table, no word of the prompt's. To take it out: this file, its two calls in her.ts, its route in index.ts.

import { HERS_OF, herWords } from "./him";
import { isId, onceId } from "./ids";
import { json } from "./pages";
import { WISH_ENDED, isHisKey, mayEnd, wishHasEnd } from "./wishes";
import { WORDS } from "./words";

const ENDED = "problème réglé";
/** His three ends, and what she then reads: `répondu`, the agent's answer was enough — nothing. */
const ENDS = { "arrangé": "problem.fixed", guillaume: "problem.talk", "répondu": null } as const;
/** A wish's two. */
const WISH_ENDS = { fait: "wish.done", guillaume: "problem.talk" } as const;
/** The line an end gives her, by the kind of its event. */
const LINES: Record<string, Record<string, LineId | null>> = { [ENDED]: ENDS, [WISH_ENDED]: WISH_ENDS };
type LineId = "problem.fixed" | "problem.talk" | "wish.done";
type Line = { id: LineId; words: string; hers: string | null; place?: string | null };
type Problem = { id: string; at: string; words: string; hers: string | null };

const MAX_BODY = 20_000;
const QUOTED_MAX = 100;
/** The sentence that says where, when he approves one with « C'est fait. ». */
const PLACE_MAX = 200;

/** Every problem she told, as a table: when she said it, the words the chat noted, and what she wrote — found as his alert finds it (`tellProblems`). */
const PROBLEMS = `(SELECT w.id, coalesce(m.at, w.at) AS at, w.text AS words,
    coalesce(${HERS_OF("w.turn_id")}, m.text) AS hers
  FROM wish w LEFT JOIN message m ON m.id = w.message_id WHERE w.kind = 'problème')`;
/** The problems that have an end, as a list of ids. */
const ENDED_IDS = `SELECT j.value FROM event e, json_each(e.data, '$.problems') j WHERE e.kind = '${ENDED}'`;
/** Her wishes, in the same shape. `text` is her own words, as « Mes souhaits » shows them. */
const WISHES = "(SELECT w.id, w.at, w.text AS words, NULL AS hers FROM wish w WHERE w.kind = 'souhait')";
/** The ends whose line is not in her thread yet, each with the problem or the wish it quotes. */
const UNREAD = `FROM event e JOIN (SELECT * FROM ${PROBLEMS} UNION ALL SELECT * FROM ${WISHES}) p ON p.id = json_extract(e.data, '$.said')
  WHERE e.kind IN ('${ENDED}', '${WISH_ENDED}') AND json_extract(e.data, '$.line') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM message m WHERE m.id = json_extract(e.data, '$.line'))`;
const ENDING = "e.kind, json_extract(e.data, '$.end') AS how, json_extract(e.data, '$.where') AS place, p.words, p.hers";
/**
 * Her thread is at rest: no turn runs, and its last line is not hers — a message just stored, whose turn is not open
 * yet, waits for its answer, and nothing goes between the two. Nor after an answer that failed: « Réessayer » would put
 * the reply below the line, and « C'est arrangé » under a failure is no news; it waits for a turn that ends well,
 * whether the failure can be retried or not. She has written in it: a welcome alone is left alone.
 */
export const AT_REST = `NOT EXISTS (SELECT 1 FROM turn t WHERE t.status = 'en cours') AND EXISTS (SELECT 1 FROM message h WHERE h.who = 'elle')
  AND coalesce((SELECT l.status FROM turn l ORDER BY l.started_at DESC, l.rowid DESC LIMIT 1), 'fait') = 'fait'
  AND (SELECT z.who FROM message z ORDER BY z.at DESC, z.rowid DESC LIMIT 1) <> 'elle'`;

/** Her words on one line, 100 characters at most, cut between two words with « … »; one endless word is cut inside, never through a character's two halves. */
function quoted(words: string): string {
  const flat = words.replace(/\s+/g, " ").trim();
  if (flat.length <= QUOTED_MAX) return flat;
  const space = flat.slice(0, QUOTED_MAX).lastIndexOf(" ");
  return `${space > 0 ? flat.slice(0, space) : flat.slice(0, QUOTED_MAX - 1).replace(/[\uD800-\uDBFF]$/, "").replace(/\p{Cf}$/u, "")}…`;
}
/** The line exactly as she reads it (a function puts her words in: a `$` of hers is a `$`). */
const lineOf = ({ id, words, hers, place }: Line) => WORDS[id].replace("{ses mots}", () => quoted(herWords({ words, hers }))) + (place ? ` ${place}` : "");

// --- his two addresses: `rest` is what follows /o/ — <key>, `problemes`, then a problem's id

const gone = () => json({ error: "not_found" }, 404);

export async function problemRoutes(request: Request, env: Env, rest: string[]): Promise<Response> {
  const [key = "", , id] = rest;
  if (rest.length > 3 || !(await isHisKey(env, key))) return gone();
  if (request.method === "GET" && id === undefined) {
    const { results } = await env.DB.prepare(`SELECT p.* FROM ${PROBLEMS} p WHERE p.id NOT IN (${ENDED_IDS}) ORDER BY p.at, p.id`).all<Problem>();
    const { results: wishes } = await env.DB.prepare(`SELECT p.* FROM ${WISHES} p WHERE ${mayEnd("p.id")} ORDER BY p.at, p.id`).all<Problem>();
    // Ended, and its line not in her thread yet — asked without the thread's rest, so that one held back or refused at her read is seen here.
    const { results: unread } = await env.DB.prepare(`SELECT p.id, e.at, ${ENDING} ${UNREAD} ORDER BY e.id`).all<{ id: string; at: string } & Ending>();
    return json({
      problems: results.map((p) => ({
        id: p.id, at: p.at, words: herWords(p),
        lines: { "arrangé": lineOf({ ...p, id: "problem.fixed" }), guillaume: lineOf({ ...p, id: "problem.talk" }) },
      })),
      wishes: wishes.map((w) => ({
        id: w.id, at: w.at, words: w.words,
        lines: { fait: lineOf({ ...w, id: "wish.done" }), guillaume: lineOf({ ...w, id: "problem.talk" }) },
      })),
      unread: unread.flatMap((u) => { const fixed = LINES[u.kind]![u.how]; return fixed ? [{ id: u.id, at: u.at, end: u.how, line: lineOf({ ...u, id: fixed }) }] : []; }),
    });
  }
  if (request.method === "POST" && isId(id)) return end(env, id, (await request.text()).slice(0, MAX_BODY));
  return gone();
}

/** One event for all, in one statement — a problem ends once, so of two calls at once one writes. */
async function end(env: Env, id: string, body: string): Promise<Response> {
  let said: { end?: unknown; with?: unknown; where?: unknown } | null = null;
  try { said = JSON.parse(body); } catch { said = null; }
  const how = said?.end, others = said?.with ?? [], place = said?.where ?? null;
  if (typeof how !== "string" || !(Object.hasOwn(ENDS, how) || Object.hasOwn(WISH_ENDS, how)) || !Array.isArray(others) || !others.every(isId)) return json({ error: "bad_end" }, 400);
  if (place !== null && (how !== "fait" || typeof place !== "string" || place !== place.trim() || !place || place.length > PLACE_MAX || /[\r\n]/.test(place))) return json({ error: "bad_end" }, 400);
  const ids = JSON.stringify([...new Set([id, ...others])]);
  if (Object.hasOwn(WISH_ENDS, how)) {
    const { results: asked } = await env.DB.prepare(`SELECT p.* FROM ${WISHES} p WHERE p.id IN (SELECT value FROM json_each(?)) ORDER BY p.at DESC, p.id DESC`).bind(ids).all<Problem>();
    if (asked.length === (JSON.parse(ids) as string[]).length) return endWishes(env, ids, asked[0]!, how as keyof typeof WISH_ENDS, place as string | null);
    if (how === "fait") return gone();
  }
  const { results: found } = await env.DB.prepare(`SELECT p.* FROM ${PROBLEMS} p WHERE p.id IN (SELECT value FROM json_each(?)) ORDER BY p.at DESC, p.id DESC`).bind(ids).all<Problem>();
  if (found.length !== (JSON.parse(ids) as string[]).length) return gone();
  const newest = found[0]!, fixed = ENDS[how as keyof typeof ENDS]; // the same trouble said several times: one line, on the newest words
  const data = { end: how, problems: found.map((p) => p.id), said: newest.id, line: fixed && (await onceId(newest.id, "problem.end")) };
  const done = await env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT '${ENDED}', 'lui', ?1
    WHERE NOT EXISTS (SELECT 1 FROM json_each(?2) n WHERE n.value IN (${ENDED_IDS}))`).bind(JSON.stringify(data), ids).run();
  if (done.meta.changes !== 1) return json({ error: "ended" }, 409);
  return json({ ok: true, end: how, line: fixed && lineOf({ ...newest, id: fixed }) });
}

/** One event each, all or none, in one statement — only
 * while none is in the runner's hands, taken back by her, or ended (`mayEnd`). The newest alone holds the line.
 */
async function endWishes(env: Env, ids: string, newest: Problem, how: keyof typeof WISH_ENDS, place: string | null): Promise<Response> {
  const done = await env.DB.prepare(`INSERT INTO event (kind, who, data)
    SELECT '${WISH_ENDED}', 'lui', json_patch(json_object('wish', n.value, 'end', ?2), CASE WHEN n.value = ?3 THEN json_object('said', ?3, 'line', ?4, 'where', ?5) ELSE '{}' END)
    FROM json_each(?1) n WHERE NOT EXISTS (SELECT 1 FROM json_each(?1) o WHERE NOT ${mayEnd("o.value")})`)
    .bind(ids, how, newest.id, await onceId(newest.id, "wish.end"), place).run();
  if (done.meta.changes < 1) {
    const over = await env.DB.prepare(`SELECT 1 FROM json_each(?) n WHERE ${wishHasEnd("n.value")}`).bind(ids).first();
    return json({ error: over ? "ended" : "state" }, 409);
  }
  return json({ ok: true, end: how, line: lineOf({ ...newest, id: WISH_ENDS[how], place }) });
}

// --- her thread's read: looked for in its first trip to the database, written before the thread is read

type Ending = { kind: string; how: string; place: string | null; words: string; hers: string | null };
type Owed = Ending & { line: string };
const owed = (env: Env) => env.DB.prepare(`SELECT ${ENDING}, json_extract(e.data, '$.line') AS line
  ${UNREAD} AND ${AT_REST} ORDER BY e.id`);
const failed = (e: unknown) => console.error("problem's end", e instanceof Error ? e.message : String(e));

/**
 * The read's first batch, with this one question more — no trip more — and after it any `also` of another's
 * (cooked-line.ts). HER CHAT OPENS WHATEVER HAPPENS TO THEM: if the batch is refused it is made again without the last
 * question, until it is as it was without any (a batch is all or nothing, so nothing was written), and what was not
 * asked waits for the next read.
 */
export async function withEnds(env: Env, asked: D1PreparedStatement[], also: D1PreparedStatement[] = []): Promise<{ first: Record<string, unknown>[][]; ended: Owed[]; also: Record<string, unknown>[][] }> {
  const more = [() => owed(env), ...also.map((one) => () => one)]; // made inside the try: a question that cannot even be made is dropped too
  for (;;) {
    try {
      const rows = (await env.DB.batch<Record<string, unknown>>([...asked, ...more.map((make) => make())])).map((r) => r.results);
      return { first: rows.slice(0, asked.length), ended: (rows[asked.length] ?? []) as Owed[], also: rows.slice(asked.length + 1) };
    } catch (e) {
      if (!more.length) throw e;
      if (more.length > 1) console.error("cooked", e instanceof Error ? e.message : String(e));
      else failed(e);
      more.pop();
    }
  }
}

/** The lines he owes her, at the end of her thread, the oldest end first — each written only while the thread is still at rest, once; a write refused is made at the next read. */
export async function sayEnds(env: Env, ended: Owed[]): Promise<void> {
  if (!ended.length) return;
  try {
    await env.DB.batch(ended.flatMap(({ kind, how, place, line, words, hers }, i) => {
      const id = LINES[kind]![how];
      return id ? [env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id, at)
        SELECT ?1, 'chat', ?2, ?3, strftime('%Y-%m-%dT%H:%M:%f', 'now', ?4) || 'Z' WHERE ${AT_REST}`)
        .bind(line, lineOf({ id, words, hers, place }), id, `+${(i / 1000).toFixed(3)} seconds`)] : [];
    }));
  } catch (e) {
    failed(e);
  }
}
