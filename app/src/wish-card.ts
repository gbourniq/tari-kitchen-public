// The card that offers a wish (design/decisions.md; design/conversation.md §3.10): the agent offers, and only her
// answer writes it. Two events and nothing else — `souhait proposé`, by the agent's tool, and `souhait répondu`, her yes
// or no, touched or said — no table, no row touched; the `wish` row is written at the yes alone, under the card's own id,
// so two touches write one. What becomes of a card is read from the events: open until it is answered, or until another
// offer replaces it (« Corriger »). A card has no recipe, so it is no row of `card`; its id stands in `event.card_id`.

import type { Begin, Reading, ThreadMessage } from "./data";
import { together } from "./data";
import { onceId } from "./ids";
import { WAITS, askOn, type Tapped } from "./recipes";
import { WISH_OLD_MANY, WORDS } from "./words";
import { herWishList } from "./wishes";

const OFFER = "souhait proposé", ANSWER = "souhait répondu";
export type WishCardState = "ouverte" | "notée" | "refusée" | "remplacée";
/** `said`: she answered in words, so her agent's reply has the sentence and the card none. */
export type WishCard = { card: string; summary: string; state: WishCardState; turnId: string; said?: true };
type Offer = { summary: string; words: string; message: string | null; replaces?: string };

/** An offer is the event `p`. Her answer to it, and whether a later offer took its place: SQL. */
const SAID = `(SELECT json_extract(a.data, '$.answer') FROM event a WHERE a.kind = '${ANSWER}' AND a.card_id = p.card_id ORDER BY a.id LIMIT 1)`;
const REPLACED = `EXISTS (SELECT 1 FROM event n WHERE n.kind = '${OFFER}' AND json_extract(n.data, '$.replaces') = p.card_id)`;
const STATE = `CASE ${SAID} WHEN 'oui' THEN 'notée' WHEN 'non' THEN 'refusée' ELSE iif(${REPLACED}, 'remplacée', 'ouverte') END`;
/** The card named by that parameter of the statement, still open. */
const OPEN = (card = "?1") => `p.kind = '${OFFER}' AND p.card_id = ${card} AND ${SAID} IS NULL AND NOT ${REPLACED}`;
const STANDS = `EXISTS (SELECT 1 FROM event p WHERE ${OPEN()})`;

/** THE ONE CONDITION on a word of hers, a yes or a no: it counts only right after the card. The same for what
 * the server accepts, for what her agent is told (`wishFacts`) and for the question an old page reads (`askedReading`), so
 * that none can say what another refuses. `turn`: the parameter of the turn that answers her; empty, whether a word of hers
 * would answer now. Her answer is every message that turn has taken.
 */
const HERS = (turn: string) => `(SELECT message_id FROM turn_input WHERE turn_id = ${turn})`;
const SPOKEN = (turn: string) => `
  -- the reply that came with the card stands before the first of her words: another turn's, and she has had the time to see it
  EXISTS (SELECT 1 FROM message r JOIN turn w ON w.id = r.turn_id AND w.status = 'fait' WHERE r.turn_id = p.turn_id AND r.who = 'chat'
    AND r.at <= coalesce((SELECT min(a.at) FROM message a WHERE a.id IN ${HERS(turn)}), iif(${turn} = '', '9', '')))
  -- no other message of hers was answered since the card, even one written while the card was being made; what she sends
  -- while her answer is being read is no turn's yet, and undoes nothing
  AND NOT EXISTS (SELECT 1 FROM turn t JOIN turn_input i ON i.turn_id = t.id WHERE t.started_at > p.at AND i.message_id NOT IN ${HERS(turn)})`;

/** What became of a card; null when there is none by that id. */
export const stateOf = async (env: Env, card: string) =>
  (await env.DB.prepare(`SELECT ${STATE} AS state FROM event p WHERE p.kind = ? AND p.card_id = ? LIMIT 1`).bind(OFFER, card).first<{ state: WishCardState }>())?.state ?? null;
/** Whether a card is open, and was offered in another turn than that one. */
export const openBefore = async (env: Env, card: string, turnId: string) =>
  (await env.DB.prepare(`SELECT 1 FROM event p WHERE ${OPEN()} AND p.turn_id <> ?2`).bind(card, turnId).first()) !== null;
/** Whether she has said yes to a card in that turn. */
export const saidYes = async (env: Env, turnId: string) =>
  (await env.DB.prepare(`SELECT 1 FROM event WHERE kind = '${ANSWER}' AND turn_id = ? AND json_extract(data, '$.answer') = 'oui'`).bind(turnId).first()) !== null;

/**
 * The offer: one event, nothing noted and nobody told. The same wish offered twice in one turn is one card. `replaces`:
 * the open card whose wish she says otherwise — right after it, or by « Corriger » (`fixing`); the new one then holds her
 * words of both messages. An older card she asks for again comes back as it was, her first words alone: « oui,
 * note-le » is no wish. Null when that card is not open: nothing is written.
 */
export async function offer(env: Env, by: { turnId: string; messageId: string | null; fixing?: string | null }, wish: { words: string; summary: string; replaces: string | null }): Promise<string | null> {
  const card = await onceId(`${by.turnId}:${wish.replaces ?? ""}:${wish.summary}:${wish.words}`, "wish.ask");
  if (await stateOf(env, card)) return card;
  const old = wish.replaces ? await env.DB.prepare(`SELECT p.data, (${SPOKEN("?2")}) AS now FROM event p WHERE ${OPEN()}`).bind(wish.replaces, by.turnId).first<{ data: string; now: number }>() : null;
  if (wish.replaces && !old) return null;
  const was = old && (JSON.parse(old.data) as Offer), again = old !== null && !old.now && by.fixing !== wish.replaces;
  const words = was && !wish.words.startsWith(was.words) ? `${was.words}\n${wish.words}` : wish.words;
  const said = was && again ? { summary: was.summary, words: was.words, message: was.message } : { summary: wish.summary, words, message: by.messageId };
  const data: Offer = { ...said, ...(wish.replaces ? { replaces: wish.replaces } : {}) };
  // Asked again as it is written: she may have touched « Oui, note-le » on the old card meanwhile.
  const made = await env.DB.prepare(`INSERT INTO event (kind, turn_id, card_id, data) SELECT '${OFFER}', ?2, ?1, ?3
    WHERE ?4 IS NULL OR EXISTS (SELECT 1 FROM event p WHERE ${OPEN("?4")})`).bind(card, by.turnId, JSON.stringify(data), wish.replaces).run();
  return made.meta.changes === 1 ? card : null;
}

/**
 * Her yes or her no, in one batch: the wish and his alert — at the yes — then the answer; each asks again that the card is
 * open, so a second answer writes nothing (`again`). `said`: she said it in words, in that turn, and only right after the card
 * (`SPOKEN`) — the agent never says yes for her. A touch answers a card of any age.
 */
export async function answer(env: Env, card: string, yes: boolean, by: { session: string } | { turnId: string }): Promise<Tapped> {
  const said = "turnId" in by, may = `${OPEN()}${said ? ` AND ${SPOKEN("?2")}` : ""}`;
  const on = said ? [by.turnId] : [];
  const d = (key: string) => `json_extract(p.data, '$.${key}')`;
  const done = await env.DB.batch([
    ...(yes ? [
      env.DB.prepare(`INSERT INTO wish (id, kind, text, summary, message_id, turn_id) SELECT p.card_id, 'souhait', ${d("words")}, ${d("summary")}, ${d("message")}, p.turn_id FROM event p WHERE ${may}`).bind(card, ...on),
      env.DB.prepare(`INSERT INTO event (kind, turn_id, data) SELECT 'alerte', p.turn_id, json_object('cause', 'souhait', 'wish', p.card_id, 'summary', ${d("summary")}) FROM event p WHERE ${may}`).bind(card, ...on),
    ] : []),
    // The line of « Corriger » that waits on this card goes with a touch that answers it, as « Publier »'s does.
    ...(said ? [] : [env.DB.prepare(`INSERT INTO event (kind, who, card_id, session_id, data)
      SELECT 'tap', 'elle', ?1, ?2, json_object('tap', 'correct-back', 'line', m.id, 'by', 'answer') FROM message m
      WHERE m.id IN (SELECT json_extract(t.data, '$.line') FROM event t WHERE t.kind = 'tap' AND t.card_id = ?1 AND json_extract(t.data, '$.tap') = 'correct') AND ${WAITS("m")} AND ${STANDS}`).bind(card, by.session)]),
    said ? env.DB.prepare(`INSERT INTO event (kind, who, card_id, turn_id, data) SELECT '${ANSWER}', 'elle', ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM event p WHERE ${may})`).bind(card, ...on, JSON.stringify({ answer: yes ? "oui" : "non", said: true }))
      : env.DB.prepare(`INSERT INTO event (kind, who, card_id, session_id, data) SELECT '${ANSWER}', 'elle', ?1, ?2, ?3 WHERE ${STANDS}`).bind(card, by.session, JSON.stringify({ answer: yes ? "oui" : "non" })),
  ]);
  if (done.at(-1)!.meta.changes === 1) return "done";
  const state = await stateOf(env, card);
  // Said of a card that is still open: `SPOKEN` refused it.
  return state === null || state === "ouverte" ? "none" : "again";
}

/** « Corriger » on such a card: the chat's line `wish.fix`, by the road of a recipe's « Corriger » (recipes.ts, `askOn`). */
export async function correctWish(env: Env, card: string, session: string | null): Promise<Tapped> {
  if (!(await stateOf(env, card))) return "none";
  const { tapped } = await askOn(env, card, session, { fixedId: "wish.fix", words: WORDS["wish.fix"], firstId: await onceId(card, "wish.fix") }, STANDS,
    (data) => env.DB.prepare(`INSERT INTO event (kind, who, card_id, session_id, data) SELECT 'tap', 'elle', ?1, ?2, ?3 WHERE ${STANDS}`).bind(card, session, JSON.stringify(data)));
  return tapped ? "done" : "again";
}

/** The cards of an answer that begins at `begin`: those of these turns, and those offered since, as the looks' are. */
export const wishAsksReading = (env: Env, turns: string, begin: Begin): Reading<WishCard[]> => ({
  ask: [env.DB.prepare(`SELECT p.card_id AS card, json_extract(p.data, '$.summary') AS summary, ${STATE} AS state, p.turn_id AS turnId,
      (SELECT json_extract(a.data, '$.said') FROM event a WHERE a.kind = '${ANSWER}' AND a.card_id = p.card_id ORDER BY a.id LIMIT 1) AS said
    FROM event p WHERE p.kind = '${OFFER}' AND (p.turn_id IN (${turns}) OR p.at >= ?1) ORDER BY p.id`).bind(begin.at, begin.id)],
  tell: ([rows]) => (rows as (Omit<WishCard, "said"> & { said: number | null })[]).map(({ said, ...card }) => (said ? { ...card, said: true as const } : card)),
});

/** A page kept from before the card draws none: the reply that carries it says the question in words, in what
 * is SENT and never in what is kept. Only the cards a word of hers would still answer, so by turn: none to a page that `draws` them.
 */
export const askedReading = (env: Env, draws: boolean): Reading<Record<string, string>> => ({
  ask: draws ? [] : [env.DB.prepare(`SELECT p.turn_id AS turn, json_extract(p.data, '$.summary') AS summary FROM event p
    WHERE p.kind = '${OFFER}' AND ${SAID} IS NULL AND NOT ${REPLACED} AND ${SPOKEN("?1")} ORDER BY p.id`).bind("")],
  tell: ([rows]) => {
    const by = Map.groupBy((rows ?? []) as { turn: string; summary: string }[], (r) => r.turn), slots = "« {souhait} » et « {souhait} »";
    return Object.fromEntries([...by].map(([turn, all]) => {
      const each = all.map((w) => `« ${w.summary} »`);
      return [turn, each.length === 1 ? WORDS["wish.old"].replace("« {souhait} »", () => each[0]!) : WISH_OLD_MANY.replace(slots, () => `${each.slice(0, -1).join(", ")} et ${each.at(-1)}`)];
    }));
  },
});
/** Her thread as it is sent, that question under the reply its turn ended with: the first line of the chat's of that turn. */
export function withQuestion(messages: ThreadMessage[], asked: Record<string, string>): ThreadMessage[] {
  const replies = new Set(Object.keys(asked).map((turn) => messages.find((m) => m.who === "chat" && m.turn === turn)));
  return replies.size ? messages.map((m) => (replies.has(m) ? { ...m, text: `${m.text}\n\n${asked[m.turn!]}` } : m)) : messages;
}

/** Which wish each of `wish.fix`'s lines is about: added to `recipes.correctLines`, in its shape; no recipe. */
export const wishLines = (env: Env, begin: Begin): Reading<Record<string, { title: string; card: string; recipe: string; past?: true }>> => ({
  ask: [env.DB.prepare(`SELECT m.id AS line, json_extract(p.data, '$.summary') AS title, p.card_id AS card, coalesce(m.at < (SELECT max(h.at) FROM message h WHERE h.who = 'elle'), 0) AS past
    FROM event e JOIN message m ON m.id = json_extract(e.data, '$.line') AND (m.at, m.id) >= (?1, ?2) JOIN event p ON p.kind = '${OFFER}' AND p.card_id = e.card_id
    WHERE e.kind = 'tap' AND json_extract(e.data, '$.tap') = 'correct' ORDER BY e.id`).bind(begin.at, begin.id)],
  tell: ([rows]) => Object.fromEntries((rows as { line: string; title: string; card: string; past: number }[]).map((r) => [r.line, { title: r.title, card: r.card, recipe: "", ...(r.past ? { past: true as const } : {}) }])),
});

/** What the live context says of her wishes (prompt.ts), read as the turn begins: before any offer of its own. */
export type WishFacts = {
  /** The cards a yes or a no in her words answers in this turn (`SPOKEN`), in the order they were offered. */
  now: { card: string; summary: string; at: string }[];
  /** The other open ones, newest first: three at most — each stays in her thread and still answers her touch. */
  older: WishFacts["now"];
  /** What she has said no to since she opened. */
  refused: string[];
  /** The short line of each wish that waits. */
  waiting: string[];
};
/** `unsaid`: as for `runFacts` (data.ts), each line compared whole, before it is shortened. */
export async function wishFacts(env: Env, turnId: string, unsaid: (text: string) => string): Promise<WishFacts> {
  const list = (sql: string, ...on: string[]): Reading<Record<string, string>[]> => ({ ask: [env.DB.prepare(sql).bind(...on)], tell: ([rows]) => rows as Record<string, string>[] });
  const OFFERED = `SELECT p.card_id AS card, json_extract(p.data, '$.summary') AS summary, p.at FROM event p WHERE p.kind = '${OFFER}' AND ${SAID} IS NULL AND NOT ${REPLACED}`;
  const [cards, waiting] = await Promise.all([together(env, {
    now: list(`${OFFERED} AND ${SPOKEN("?1")} ORDER BY p.id`, turnId),
    older: list(`${OFFERED} AND NOT (${SPOKEN("?1")}) ORDER BY p.id DESC LIMIT 3`, turnId),
    refused: list(`SELECT json_extract(p.data, '$.summary') AS summary FROM event p JOIN event a ON a.kind = '${ANSWER}' AND a.card_id = p.card_id AND json_extract(a.data, '$.answer') = 'non'
      WHERE p.kind = '${OFFER}' AND a.at >= coalesce((SELECT max(at) FROM event WHERE kind = 'appareil'), '') ORDER BY a.id DESC LIMIT 20`),
  }), herWishList(env)]);
  const told = (some: Record<string, string>[]) => (some as WishFacts["now"]).map((c) => ({ ...c, summary: unsaid(c.summary) }));
  return {
    now: told(cards.now), older: told(cards.older), refused: cards.refused.map((r) => unsaid(r.summary!)),
    waiting: waiting.filter((w) => w.tag === "noted").slice(0, 30).map((w) => (w.summary ? unsaid(w.summary) : unsaid(w.text).slice(0, 80))),
  };
}
