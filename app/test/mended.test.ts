// What did not work for her has an end, on the owner's word, and she is told once, in her chat (design/decisions.md): the two sentences to the letter, once whatever reads at the same moment, at the end of a thread at rest, in
// her own words; his key alone; and her chat opens as before whatever the database refuses. Every word here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { newId } from "../src/ids";
import { herWishList, herWishTouch, tellOfWaitingWishes } from "../src/wishes";
import { WORDS } from "../src/words";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, HIS_KEY, addHisKey, claim, result, runner, seedTaken, seedWish } from "./wish-helpers";
import { ME, addHerKey, anon, call, ended, rows, send } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(async () => { await addHerKey(); await addHisKey(); });

type Told = { id: string; who: string; text: string; fixed_id: string | null };
type Thread = { messages: Told[]; wishes: number; turn: string | null };
const read = async (e: Env = env) => {
  const res = await call(`${ME}api/thread`, undefined, e);
  expect(res.status).toBe(200);
  return res.json<Thread>();
};
const lines = (t: Thread) => t.messages.filter((m) => m.fixed_id?.startsWith("problem.")).map((m) => m.text);
const fixed = (words: string) => `Tu m'avais dit : « ${words} » C'est arrangé, grâce à toi. Si ça recommence, dis-le-moi.`;
const talk = (words: string) => `Tu m'avais dit : « ${words} » Guillaume a regardé, il t'en parlera.`;

const START = Date.now() - 6 * 3_600_000;
let minute = 0;
/** She said it, in one message or several, the chat noted `noted` and answered: a turn that is over. Each a minute after the one before, hours ago. */
async function problem(hers: string | string[], noted = [hers].flat().join(" ")): Promise<string> {
  const [id, turn] = [newId(), newId()], at = (s: number) => new Date(START + minute * 60_000 + s * 1000).toISOString();
  const said = [hers].flat().map((words, i) => ({ id: newId(), words, at: at(i) }));
  minute += 1;
  await env.DB.batch([
    ...[...said].reverse().flatMap((m) => [
      env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', ?, ?)").bind(m.id, m.words, m.at),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(turn, m.id)]),
    env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'fait', ?)").bind(turn, at(10)),
    env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, turn_id, at) VALUES (?, 'problème', ?, 'a summary of the agent', ?, ?, ?)").bind(id, noted, said.at(-1)!.id, turn, at(11)),
    env.DB.prepare("INSERT INTO message (id, who, text, turn_id, at) VALUES (?, 'chat', 'Une réponse inventée.', ?, ?)").bind(newId(), turn, at(12)),
  ]);
  return id;
}
const end = async (id: string, body: unknown, key = HIS_KEY): Promise<[number, Record<string, unknown>]> => {
  const res = await runner(`problemes/${id}`, env, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, key);
  return [res.status, await res.json<Record<string, unknown>>()];
};
type Listed = { id: string; at: string; words: string; lines: Record<string, string> };
const list = async () => (await (await runner("problemes", env, {})).json<{ problems: Listed[] }>()).problems;
const events = () => rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'problème réglé' ORDER BY id");
const hers = async () => JSON.stringify([await rows("SELECT * FROM message WHERE who = 'elle' ORDER BY id"), await rows("SELECT * FROM wish ORDER BY id")]);
/** The same database, a statement changed on its way (`sql`), or something done just after a batch (`after`). */
const db = (o: { sql?: (sql: string) => string; after?: (n: number) => Promise<unknown> }): Env => {
  let n = 0;
  return { ...env, DB: {
    prepare: (sql: string) => env.DB.prepare(o.sql ? o.sql(sql) : sql),
    batch: async (all: D1PreparedStatement[]) => { const done = await env.DB.batch(all); await o.after?.(++n); return done; },
  } } as unknown as Env;
};
const NOWHERE = "SELECT 1 FROM a_table_that_is_not_there";
// In her read, the new question alone names the event; the line's write alone inserts while asking whether the thread is at rest.
const question = (sql: string) => sql.includes("problème réglé");
const write = (sql: string) => sql.startsWith("INSERT") && sql.includes("h.who = 'elle'");

describe("she is told that it is mended", () => {
  it("never in a thread that holds only the welcome; at the first read after she has written and been answered", async () => {
    const id = await seedWish("un souci inventé avant son premier mot", "problème");
    expect((await end(id, { end: "arrangé" }))[0]).toBe(200);
    // Her very first opening, with the new question refused by the database: she is welcomed all the same.
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const first = await read(db({ sql: (sql) => (question(sql) ? NOWHERE : sql) }));
    spy.mockRestore();
    const welcome = ["welcome.1", "welcome.4", "welcome.2"];
    expect(first.messages.map((m) => m.fixed_id)).toEqual(welcome);
    expect((await read()).messages.map((m) => m.fixed_id)).toEqual(welcome);
    const next = await problem("bonjour, un mot inventé");
    expect(lines(await read())).toEqual([fixed("un souci inventé avant son premier mot")]);
    expect((await end(next, { end: "répondu" }))[0]).toBe(200);
  });

  it("both sentences letter for letter, last in her thread, the oldest end first; two different problems, a line each; `répondu`, none; no row of hers changed, no turn", async () => {
    const [a, b, c] = [await problem("la photo inventée ne part pas"), await problem("le bouton inventé est trop petit"), await problem("je ne trouve pas la page inventée")];
    const before = await read(), was = await hers(), turns = await rows("SELECT * FROM turn ORDER BY id");
    expect(await end(a, { end: "arrangé" })).toEqual([200, { ok: true, end: "arrangé", line: fixed("la photo inventée ne part pas") }]);
    expect(await end(b, { end: "guillaume" })).toEqual([200, { ok: true, end: "guillaume", line: talk("le bouton inventé est trop petit") }]);
    expect(await end(c, { end: "répondu" })).toEqual([200, { ok: true, end: "répondu", line: null }]);
    // Her own read does.
    expect(await rows("SELECT 1 FROM message WHERE text LIKE '%la photo inventée ne part pas »%'")).toEqual([]);
    const after = await read();
    expect(after.messages.slice(0, before.messages.length).map((m) => m.id)).toEqual(before.messages.map((m) => m.id));
    expect(after.messages.slice(before.messages.length).map((m) => [m.who, m.fixed_id, m.text])).toEqual([
      ["chat", "problem.fixed", "Tu m'avais dit : « la photo inventée ne part pas » C'est arrangé, grâce à toi. Si ça recommence, dis-le-moi."],
      ["chat", "problem.talk", "Tu m'avais dit : « le bouton inventé est trop petit » Guillaume a regardé, il t'en parlera."],
    ]);
    expect([after.turn, after.wishes, await hers(), await rows("SELECT * FROM turn ORDER BY id")]).toEqual([null, before.wishes, was, turns]);
    expect(await list()).toEqual([]);
  });

  it("once: two reads at the same moment, then a third; and the same word given twice at once is written once", async () => {
    const id = await problem("un souci inventé, dit une fois"), before = (await events()).length;
    const both = await Promise.all([end(id, { end: "arrangé" }), end(id, { end: "guillaume" })]);
    expect(both.map(([status]) => status).sort()).toEqual([200, 409]);
    expect(await events()).toHaveLength(before + 1);
    await Promise.all([read(), read()]);
    expect(lines(await read()).filter((l) => l.includes("un souci inventé, dit une fois"))).toHaveLength(1);
    expect((await end(id, { end: "arrangé" }))[0]).toBe(409);
    expect(await events()).toHaveLength(before + 1);
  });

  it("the same trouble told three times: one end, one line, on the newest words — and none of the three can be ended again", async () => {
    const [a, b, c] = [await problem("ça tourne, premier mot inventé"), await problem("ça tourne encore, deuxième"), await problem("ça tourne toujours, troisième")];
    const had = lines(await read()).length;
    const [status, said] = await end(a, { end: "arrangé", with: [c, b, a] });
    expect([status, said.line]).toEqual([200, fixed("ça tourne toujours, troisième")]);
    expect(lines(await read()).slice(had)).toEqual([fixed("ça tourne toujours, troisième")]);
    const other = await problem("un autre souci inventé");
    for (const [id, more] of [[a, []], [b, []], [c, []], [other, [b]]] as const) expect((await end(id, { end: "arrangé", with: more }))[0]).toBe(409);
    expect((await list()).map((p) => p.id)).toEqual([other]); // refused whole: the other still waits for its end
    expect((await end(other, { end: "répondu" }))[0]).toBe(200);
    expect(lines(await read())).toHaveLength(had + 1);
  });

  it("never between her message and its answer: not while a turn runs, not before it opens, nor when her message lands as the line is being written", async () => {
    const say = (id: string) => env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'un message inventé')").bind(id).run();
    const answer = (id: string) => env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'chat', 'une réponse inventée')").bind(id).run();
    const last = (t: Thread) => t.messages.at(-1)!;
    await end(await problem("un souci inventé pendant un tour"), { end: "arrangé" });
    const [her, reply, turn] = [newId(), newId(), newId()];
    await say(her);
    expect(last(await read()).id).toBe(her); // stored, its turn not open yet
    await env.DB.batch([
      env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))").bind(turn),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(turn, her)]);
    expect(last(await read()).id).toBe(her);
    await answer(reply);
    expect(last(await read()).id).toBe(reply); // answered, the turn not yet closed
    await env.DB.prepare("UPDATE turn SET status = 'fait', ms = 1 WHERE id = ?").bind(turn).run();
    expect(last(await read()).text).toBe(fixed("un souci inventé pendant un tour"));
    // The line is found, and her message is stored before it is written: it waits for the answer.
    await end(await problem("un souci inventé, au même instant"), { end: "arrangé" });
    const landing = newId();
    expect(last(await read(db({ after: async (n) => { if (n === 1) await say(landing); } }))).id).toBe(landing);
    await answer(newId());
    await env.DB.batch([
      env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?1, 'fait', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))").bind(landing),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?1, ?1)").bind(landing)]);
    expect(last(await read()).text).toBe(fixed("un souci inventé, au même instant"));
  });

  it("never after an answer that failed, which « Réessayer » would put below it: it comes once a turn has ended well", async () => {
    const [her, failed, again] = [newId(), newId(), newId()], line = fixed("un souci inventé avant une panne");
    await end(await problem("un souci inventé avant une panne"), { end: "arrangé" });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', 'un message inventé, sans réponse', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 seconds'))").bind(her),
      env.DB.prepare("INSERT INTO turn (id, status, started_at, error_kind) VALUES (?, 'échoué', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'overloaded')").bind(failed),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(failed, her)]);
    await env.DB.prepare("INSERT INTO message (id, who, text, fixed_id, turn_id) VALUES (?, 'chat', 'Une panne inventée.', 'err.chat', ?)").bind(newId(), failed).run();
    const down = await read();
    expect(down.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: failed }); // « Réessayer » is there, and the line is not
    expect(lines(down)).not.toContain(line);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO turn (id, status, started_at, retry_of) VALUES (?, 'fait', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+0.001 seconds'), ?)").bind(again, failed),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(again, her)]);
    await env.DB.prepare("INSERT INTO message (id, who, text, turn_id) VALUES (?, 'chat', 'Une réponse inventée, enfin.', ?)").bind(newId(), again).run();
    expect((await read()).messages.slice(-2).map((m) => m.text)).toEqual(["Une réponse inventée, enfin.", line]);
  });

  it("a problem told in several messages: all she wrote, in the order she wrote it — or the one passage the chat noted, found in any of them", async () => {
    const three = ["la photo inventée tourne", "puis plus rien", "et le bouton est gris"]; // stored newest first, below: the order quoted is hers, not the rows'
    const [reworded, excerpt] = [await problem(three, "Les photos ne partent pas."), await problem(three, "puis plus rien")];
    const had = lines(await read()).length;
    expect((await end(reworded, { end: "arrangé" }))[1].line).toBe(fixed("la photo inventée tourne puis plus rien et le bouton est gris"));
    expect((await end(excerpt, { end: "guillaume" }))[1].line).toBe(talk("puis plus rien"));
    expect(lines(await read()).slice(had)).toEqual([fixed("la photo inventée tourne puis plus rien et le bouton est gris"), talk("puis plus rien")]);
  });

  it("he is shown what is ended and not yet read by her, apart — a line refused in silence at her read among them — until it is in her thread", async () => {
    const unread = async () => (await (await runner("problemes", env, {})).json<{ unread: { id: string; at: string; end: string; line: string }[] }>()).unread;
    expect(await unread()).toEqual([]);
    const [id, answered] = [await problem("un souci inventé, pas encore lu"), await problem("un souci inventé, déjà répondu")];
    await end(id, { end: "guillaume" });
    await end(answered, { end: "répondu" }); // nothing for her to read: never listed
    const waits = [{ id, at: expect.any(String), end: "guillaume", line: talk("un souci inventé, pas encore lu") }];
    expect(await unread()).toEqual(waits);
    expect(await list()).toEqual([]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await read(db({ sql: (sql) => (question(sql) ? NOWHERE : sql) }));
    spy.mockRestore();
    expect(await unread()).toEqual(waits);
    await read();
    expect(await unread()).toEqual([]);
  });

  it("HER words, on one line, 100 characters at most, cut between two words — as plain text whatever she typed, a `$` included; never the agent's summary", async () => {
    const said = async (words: string, noted?: string) => {
      const id = await problem(words, noted), shown = (await list()).find((p) => p.id === id)!;
      const [, done] = await end(id, { end: "arrangé" });
      expect(shown.lines).toEqual({ "arrangé": done.line, guillaume: talk(/« (.*) » C'est arrangé/.exec(done.line as string)![1]!) }); // what he is shown is what she reads
      expect(lines(await read()).at(-1)).toBe(done.line);
      return /^Tu m'avais dit : « (.*) » C'est arrangé, grâce à toi\. Si ça recommence, dis-le-moi\.$/.exec(done.line as string)![1]!;
    };
    expect(await said("le <b>bouton</b> « Publier » & \"rien\"\n\nne $& $1 marche")).toBe("le <b>bouton</b> « Publier » & \"rien\" ne $& $1 marche");
    expect(await said("ça marche pas quand j'appuie", "Le bouton est en panne.")).toBe("ça marche pas quand j'appuie");
    expect(await said("alors je voulais te dire que l’image inventée ne vient pas, voilà", "l'image inventée ne vient pas")).toBe("l'image inventée ne vient pas");
    const long = await said("mot ".repeat(75));
    expect(long).toBe(`${Array(25).fill("mot").join(" ")}…`);
    expect(await said("é".repeat(300))).toBe(`${"é".repeat(99)}…`);
    expect(await said(`${"é".repeat(98)}😀${"é".repeat(50)}`)).toBe(`${"é".repeat(98)}…`); // the cut falls inside the emoji: it goes whole
    expect(await said("x".repeat(100))).toBe("x".repeat(100));
    expect(JSON.stringify(await rows("SELECT text FROM message WHERE fixed_id LIKE 'problem.%'"))).not.toContain("a summary of the agent");
    expect(JSON.stringify(await events())).not.toMatch(/mot|bouton|image/); // the event names ids, never her words
  });

  it("the agent's next request holds the line; « Mes souhaits » and the readers' pages hold nothing of it", async () => {
    await end(await problem("un souci inventé que l'agent relira"), { end: "arrangé" });
    await read();
    const line = fixed("un souci inventé que l'agent relira"), stub = stubModel([{ body: message([text("Une réponse inventée.")]) }]);
    const { turn } = await send("un message inventé après la ligne");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(stub.sent[0]!.text).toContain(JSON.stringify(line).slice(1, -1));
    for (const page of [await call(`${ME}souhaits`), await anon("/")]) expect(await page.text()).not.toMatch(/un souci inventé|C'est arrangé|C&#39;est arrangé/);
  });
});

describe("a wish that is done has its end (v2.194 E)", () => {
  type Waits = { id: string; at: string; words: string; lines: Record<string, string> };
  const wishes = async () => (await (await runner("problemes", env, {})).json<{ wishes: Waits[] }>()).wishes;
  const tagOf = async (id: string) => (await herWishList(env)).find((w) => w.id === id)!;
  const over = (id: string) => rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'souhait réglé' AND json_extract(data, '$.wish') = ? ORDER BY id", id);
  const bot = () => withBot({ TARI_ENV: "local" });
  const isDone = (words: string) => `Tu m'avais demandé : « ${words} » C'est fait.`;
  const said = (t: Thread, words: string) => t.messages.filter((m) => m.who === "chat" && m.text.includes(words));
  const PLACE = "Touche « Poser une question », en bas d'une recette.";

  it("`fait`: one line, once, with the sentence that says where; « Sur ton site »; nothing of hers changed, no turn; the runner no longer takes it, and it is not told as waiting", async () => {
    const words = "un souhait inventé, vieux d'une semaine", id = await seedWish(words, "souhait", new Date(Date.now() - 7 * 86_400_000).toISOString());
    await problem("un mot inventé avant la fin d'un souhait").then((p) => end(p, { end: "répondu" }));
    expect(await wishes()).toEqual([{ id, at: expect.any(String), words, lines: { fait: isDone(words), guillaume: talk(words) } }]);
    const was = await hers(), turns = await rows("SELECT * FROM turn ORDER BY id");
    expect(await end(id, { end: "fait", where: PLACE })).toEqual([200, { ok: true, end: "fait", line: `${isDone(words)} ${PLACE}` }]);
    expect(await wishes()).toEqual([]);
    expect((await (await runner("problemes", env, {})).json<{ unread: object[] }>()).unread).toEqual([{ id, at: expect.any(String), end: "fait", line: `${isDone(words)} ${PLACE}` }]);
    await Promise.all([read(), read()]);
    const thread = await read();
    expect(said(thread, words).map((m) => [m.fixed_id, m.text])).toEqual([["wish.done", `${isDone(words)} ${PLACE}`]]);
    expect(thread.messages.at(-1)!.text).toContain(words);
    expect([await hers(), await rows("SELECT * FROM turn ORDER BY id")]).toEqual([was, turns]);
    expect(await tagOf(id)).toMatchObject({ tag: "kept", canDrop: false });
    expect(await (await call(`${ME}souhaits`)).text()).toContain(WORDS["wishes.kept"]);
    expect([await claim(bot()), await tellOfWaitingWishes(env), await herWishTouch(env, id, false, null)]).toEqual([null, 0, false]);
    expect((await end(id, { end: "guillaume" }))).toEqual([409, { error: "ended" }]);
    const events = await over(id);
    expect(events.map((e) => e.who)).toEqual(["lui"]);
    expect(events[0]!.data).not.toContain("souhait inventé"); // the event names her wish, never her words
  });

  it("`guillaume`: the words that exist, and « Guillaume t'en parlera »; a wish whose try had failed may be ended too", async () => {
    const id = await seedTaken("un souhait inventé dont il parlera");
    stubTelegram();
    expect((await result(id, FAILED, bot()))[0]).toBe(200);
    unstubTelegram();
    expect((await wishes()).map((w) => w.id)).toEqual([id]);
    expect(await end(id, { end: "guillaume" })).toEqual([200, { ok: true, end: "guillaume", line: talk("un souhait inventé dont il parlera") }]);
    expect(said(await read(), "dont il parlera").map((m) => m.fixed_id)).toEqual(["problem.talk"]);
    expect((await tagOf(id)).tag).toBe("told");
  });

  it("the same wish asked twice: one line, on the newest words, an end for each; two words at once: one is written", async () => {
    const [a, b] = [await seedWish("un souhait inventé, dit d'abord", "souhait", "2033-01-01T10:00:00.000Z"), await seedWish("un souhait inventé, redit", "souhait", "2033-01-02T10:00:00.000Z")];
    const both = await Promise.all([end(a, { end: "fait", with: [b] }), end(b, { end: "fait", with: [a] })]);
    expect(both.map(([status]) => status).sort()).toEqual([200, 409]);
    expect(both.find(([status]) => status === 200)![1].line).toBe(isDone("un souhait inventé, redit"));
    expect([(await over(a)).length, (await over(b)).length, (await tagOf(a)).tag, (await tagOf(b)).tag]).toEqual([1, 1, "kept", "kept"]);
    const thread = await read();
    expect([said(thread, "dit d'abord").length, said(thread, "un souhait inventé, redit").length]).toEqual([0, 1]);
  });

  it("refused, and nothing written: while the runner has it in hand, taken back by her, one of several so; an end that is not a wish's; a sentence too long, on two lines, or with another end", async () => {
    const taken = await seedTaken("un souhait inventé, pris"), back = await seedWish("un souhait inventé, retiré"), free = await seedWish("un souhait inventé, libre"), trouble = await problem("un souci inventé à côté");
    expect(await herWishTouch(env, back, false, null)).toBe(true);
    const count = async () => (await rows("SELECT 1 FROM event")).length, before = await count();
    expect((await wishes()).map((w) => w.id)).toEqual([free]);
    for (const [id, more] of [[taken, []], [back, []], [free, [taken]], [free, [back]]] as const) for (const how of ["fait", "guillaume"]) expect(await end(id, { end: how, with: more })).toEqual([409, { error: "state" }]);
    for (const how of ["arrangé", "répondu"]) expect((await end(free, { end: how }))[0]).toBe(404);
    for (const [id, more] of [[trouble, []], [free, [trouble]], [newId(), []]] as const) expect((await end(id, { end: "fait", with: more }))[0]).toBe(404);
    expect((await end(free, { end: "guillaume", with: [trouble] }))[0]).toBe(404);
    for (const bad of [{ end: "fait", where: "x".repeat(201) }, { end: "fait", where: "un\ndeux" }, { end: "fait", where: "" }, { end: "fait", where: 3 }, { end: "guillaume", where: PLACE }]) expect((await end(free, bad))[0]).toBe(400);
    expect((await end(free, { end: "fait" }, `${HIS_KEY.slice(0, -1)}1`))[0]).toBe(404);
    expect(await count()).toBe(before);
    expect(await herWishTouch(env, back, true, null)).toBe(true); // wanted again: it waits, and may be ended
    expect((await end(back, { end: "fait", with: [free] }))[0]).toBe(200);
    expect((await end(trouble, { end: "répondu" }))[0]).toBe(200);
  });
});

describe("his word alone", () => {
  it("a wrong key, no key, another method: not found and nothing written; a wish, a message for him, an unknown id: not found; a word that is none of the three: refused", async () => {
    const id = await problem("un souci inventé, sous clé"), wish = await seedWish(), forHim = await seedWish("Un mot inventé pour lui.", "pour Guillaume"), before = await events();
    const wrong = `${HIS_KEY.slice(0, -1)}1`;
    expect((await end(id, { end: "arrangé" }, wrong))[0]).toBe(404);
    expect((await runner("problemes", env, {}, wrong)).status).toBe(404);
    expect((await anon("/o/problemes")).status).toBe(404);
    expect((await call(`${ME}api/problemes/${id}`, { method: "POST", body: "{}" })).status).toBe(404); // her own sign-in is not his key
    expect((await runner(`problemes/${id}`, env, {})).status).toBe(404);
    expect((await runner("problemes", env, { method: "POST" })).status).toBe(404);
    expect((await runner(`problemes/${id}/x`, env, { method: "POST" })).status).toBe(404);
    for (const other of [wish, forHim, newId(), "not-an-id"]) expect([other, (await end(other, { end: "arrangé" }))[0]]).toEqual([other, 404]);
    for (const other of [wish, newId()]) expect((await end(id, { end: "arrangé", with: [other] }))[0]).toBe(404);
    for (const bad of [{ end: "réparé" }, { end: "toString" }, {}, null, { end: "arrangé", with: "x" }, { end: "arrangé", with: ["x"] }]) expect((await end(id, bad))[0]).toBe(400);
    expect(await events()).toEqual(before);
    expect(await list()).toEqual([{ id, at: expect.any(String), words: "un souci inventé, sous clé", lines: { "arrangé": fixed("un souci inventé, sous clé"), guillaume: talk("un souci inventé, sous clé") } }]);
    expect((await end(id, { end: "répondu" }))[0]).toBe(200);
  });
});

describe("her chat opens whatever happens to this", () => {
  it.each([
    ["the database refuses the question", (sql: string) => (question(sql) ? NOWHERE : sql)],
    ["the question throws", (sql: string) => { if (question(sql)) throw new Error("made up"); return sql; }],
    ["the database refuses the write", (sql: string) => (write(sql) ? "INSERT INTO a_table_that_is_not_there VALUES (?1, ?2, ?3, ?4)" : sql)],
    ["the write throws", (sql: string) => { if (write(sql)) throw new Error("made up"); return sql; }],
  ])("%s: her thread is what it was, the failure is logged without her words, and the line is told at the next opening, once", async (name, sql) => {
    const words = `un souci inventé, ${name}`;
    const id = await problem(words), before = await read();
    await end(id, { end: "arrangé" });
    const logged: string[] = [], spy = vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
    const refused = await read(db({ sql })), again = await read(db({ sql }));
    spy.mockRestore();
    const bare = (t: Thread) => ({ ...t, now: null });
    expect(bare(refused)).toEqual(bare(before));
    expect(bare(again)).toEqual(bare(before));
    expect(logged.filter((l) => l.startsWith("problem's end"))).toHaveLength(2);
    expect(logged.join("\n")).not.toContain("un souci inventé");
    await read();
    const after = await read();
    expect(after.messages.at(-1)!.text).toBe(fixed(words));
    expect(lines(after).filter((l) => l.includes(words))).toHaveLength(1);
  });
});
