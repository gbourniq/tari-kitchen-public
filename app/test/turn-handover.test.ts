// The hand-over from one turn to the next: a message of hers is answered once, in its turn, and never left behind. What should happen, not how. The cases
// under « not held yet » were red on an earlier commit. Every word is made up.

import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import { useFetchForTests } from "../src/model";
import { JFIF, ME, addHerKey, call, ended, fakeJpeg, post, putPhoto, rows, turns } from "./helpers";
import { message, saveDraft, text } from "./stub-model";

vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 });

const realNow = Date.now.bind(Date);
let ahead = 0;
const later = (seconds: number) => void (ahead += seconds * 1000);
beforeAll(async () => {
  await addHerKey();
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + ahead);
  const d1 = Object.getPrototypeOf(env.DB) as D1Database;
  const prepare = d1.prepare;
  vi.spyOn(d1, "prepare").mockImplementation(function (this: D1Database, sql: string) {
    return prepare.call(this, sql.replaceAll("'now'", `'${new Date(Date.now()).toISOString()}'`));
  });
});
afterAll(() => vi.restoreAllMocks());

type Block = { type: string; text?: string };
type Sent = { system: { text: string }[]; messages: { content: Block[] }[] };
const NEW = "Her new messages, to answer now:";
function openChat() {
  const chat = {
    sent: [] as Sent[], cut: false, gate: Promise.resolve(), answer: (_: Sent): object => message([text("A made-up reply.")]),
    hold() {
      let release = () => {};
      chat.gate = new Promise<void>((resolve) => (release = resolve));
      return () => { chat.gate = Promise.resolve(); release(); };
    },
  };
  useFetchForTests((async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(await new Request(input, init).text()) as Sent;
    const { gate } = chat;
    chat.sent.push(body);
    if (chat.cut) throw new Error("made-up connection cut");
    await gate;
    return new Response(JSON.stringify(chat.answer(body)), { headers: { "content-type": "application/json" } });
  }) as typeof fetch);
  return chat;
}
type Chat = ReturnType<typeof openChat>;
const last = (r: Sent) => r.messages[0]!.content.at(-1)!.text!;
const before = (r: Sent) => r.messages[0]!.content.find((b) => b.text?.startsWith("Her thread before this turn"))?.text ?? "";
const firsts = (chat: Chat) => chat.sent.filter((r) => r.messages.length === 1);
/** Which of these words each run was given to answer now, run by run. */
const given = (chat: Chat, words: string[]) => firsts(chat).map((r) => words.filter((w) => last(r).startsWith(NEW) && last(r).includes(w)));

async function sendNow(words: string, photos = 0) {
  const id = newId();
  const photoIds = Array.from({ length: photos }, () => newId());
  for (const p of photoIds) await putPhoto(p, id, fakeJpeg(800, 600, [JFIF]));
  const res = await post(`${ME}api/message`, { id, text: words, photo_ids: photoIds });
  expect(res.status).toBe(200);
  return { id, words, photoIds, turn: (await res.json<{ turn: string | null }>()).turn };
}
async function reached(chat: Chat, n: number) {
  for (let i = 0; i < 150 && chat.sent.length < n; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  expect(chat.sent.length).toBeGreaterThanOrEqual(n);
}
const thread = async () => (await (await call(`${ME}api/thread`)).json<{ turn: string | null; messages: { fixed_id: string | null; retry: string | null }[] }>());
async function settle() {
  for (let i = 0; i < 3; i++) { await turns().idle(); await thread(); }
}
/** The day's cap spent; returns what frees it, as after midnight UTC. */
async function spend() {
  const id = newId();
  await env.DB.prepare(`INSERT INTO model_call (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro)
    VALUES (?, ?, 1, 'made-up', 'made-up', '[]', '[]', ?)`).bind(id, newId(), Number(env.DAILY_CAP_MICRO)).run();
  return () => env.DB.prepare("UPDATE model_call SET cost_micro = 0, closed_at = 'made-up' WHERE id = ?").bind(id).run();
}
/** A recipe saved by the chat: its id and its open card. */
async function recipe(title: string) {
  const chat = openChat();
  chat.answer = (r) => (r.messages.length > 1 ? message([text("A made-up reply.")]) : message([saveDraft("toolu_made_up", { title })], "tool_use"));
  await sendNow(`made-up words for ${title}`);
  await settle();
  const [row] = await rows<{ id: string; card: string }>(`SELECT v.recipe_id AS id, c.id AS card FROM recipe_version v JOIN card c ON c.recipe_id = v.recipe_id
    WHERE json_extract(v.body, '$.title') = ?`, title);
  return row!;
}

beforeEach(async () => {
  openChat();
  for (let i = 0; i < 4; i++) { await sendNow("made-up: between two cases"); await settle(); }
});

describe("held", () => {
  it("the object dies just after the batch that opened the next turn: at five minutes her page has « Réessayer », and everything behind is answered once, in order", async () => {
    const chat = openChat();
    const words = Array.from({ length: 10 }, (_, i) => `made-up dead ${i}.`);
    // Nine messages wait behind a turn that no object holds; its end opens the next, and nobody runs it.
    const store = async (w: string) => data.storeMessage(env, newId(), w, []);
    await store(words[0]!);
    const one = (await data.openTurn(env))!;
    for (const w of words.slice(1)) await store(w);
    const { next } = await data.endRun(env, one, "A made-up reply.");
    expect(next).not.toBeNull();
    expect((await thread()).turn).toBe(next);
    await sendNow("made-up dead late."); // a message meanwhile wakes nothing, and is not lost
    later(301);
    const seen = await thread();
    expect(seen.turn).toBeNull();
    expect(seen.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: next });
    await call(`${ME}api/turn/${next}/retry`, { method: "POST" });
    await settle();
    expect(given(chat, [...words, "made-up dead late."])).toEqual([words.slice(1, 5), words.slice(5, 9), [words[9], "made-up dead late."]]);
  });

  it("a refusal in the middle of a pile stops the chain and spends nothing more; what was behind goes with her next message, in order", async () => {
    const chat = openChat();
    const go = chat.hold();
    const words = Array.from({ length: 7 }, (_, i) => `made-up refused ${i}.`);
    await sendNow(words[0]!);
    await reached(chat, 1);
    for (const w of words.slice(1)) await sendNow(w);
    chat.answer = (r) => (last(r).includes(words[2]!) ? message([], "refusal") : message([text("A made-up reply.")]));
    go();
    await settle();
    expect(given(chat, words)).toEqual([[words[0]], words.slice(1, 5)]);
    await sendNow("made-up refused next.");
    await settle();
    expect(given(chat, [...words, "made-up refused next."]).slice(2)).toEqual([[words[5], words[6], "made-up refused next."]]);
  });

  it("the cap reached in the middle of a pile, then the next day: each answered once, oldest first", async () => {
    const chat = openChat();
    const go = chat.hold();
    const words = Array.from({ length: 10 }, (_, i) => `made-up capped ${i}.`);
    await sendNow(words[0]!);
    await reached(chat, 1);
    for (const w of words.slice(1)) await sendNow(w);
    const free = await spend();
    go();
    await settle();
    expect(given(chat, words)).toEqual([[words[0]]]);
    await free();
    await sendNow("made-up capped morning.");
    await settle();
    expect(given(chat, [...words, "made-up capped morning."]).slice(1)).toEqual([words.slice(1, 5), words.slice(5, 9), [words[9], "made-up capped morning."]]);
  });

  it("messages, a second end and an opening, all at the instant of the hand-over: one turn at a time, each message in one turn", async () => {
    openChat();
    for (let round = 0; round < 5; round++) {
      const ids = Array.from({ length: 4 }, () => newId());
      await data.storeMessage(env, ids[0]!, "made-up instant", []);
      const one = (await data.openTurn(env))!;
      await data.storeMessage(env, ids[1]!, "made-up instant", []);
      const done = await Promise.all([data.endRun(env, one, "made-up"), data.storeMessage(env, ids[2]!, "made-up instant", []),
        data.openTurn(env), data.endRun(env, one, "made-up late"), data.storeMessage(env, ids[3]!, "made-up instant", []), data.openTurn(env)]);
      expect([done[0], done[3]].filter((d) => d.status === "fait")).toHaveLength(1);
      for (let running = await data.runningTurn(env); running; running = await data.runningTurn(env)) await data.endRun(env, running, "made-up");
      const taken = await rows<{ n: number }>("SELECT count(*) AS n FROM turn_input WHERE message_id IN (SELECT value FROM json_each(?)) GROUP BY message_id", JSON.stringify(ids));
      expect(taken.map((t) => t.n)).toEqual([1, 1, 1, 1]);
    }
  });

  it("a photo answered by the first turn and held by no recipe is still shown to the next, with the reply between", async () => {
    const chat = openChat();
    const go = chat.hold();
    const photo = await sendNow("made-up photo of a tart", 1);
    await reached(chat, 1);
    await sendNow("made-up: four eggs");
    go();
    await settle();
    expect(chat.sent[1]!.messages[0]!.content.some((b) => b.text?.startsWith(`Photo ${photo.photoIds[0]}, sent before`))).toBe(true);
    expect(before(chat.sent[1]!)).toMatch(/photo of a tart.*A made-up reply\./s);
  });
});

describe("not held yet", () => {
  it("what waits for a later turn is not shown to this one as her thread before it", async () => {
    const chat = openChat();
    const go = chat.hold();
    const words = Array.from({ length: 7 }, (_, i) => `made-up ahead ${i}.`);
    await sendNow(words[0]!);
    await reached(chat, 1);
    for (const w of words.slice(1)) await sendNow(w);
    go();
    await settle();
    expect(given(chat, words)[1]).toEqual(words.slice(1, 5));
    expect(words.slice(5).filter((w) => before(chat.sent[1]!).includes(w))).toEqual([]);
  });

  it("cut in passing, then the cap at her next message, then the next morning: the three answered oldest first", async () => {
    const chat = openChat();
    chat.cut = true;
    const first = await sendNow("made-up cut then capped.");
    await settle();
    expect(await ended(first.turn)).toEqual({ status: "échoué", error_kind: "network" });
    chat.cut = false;
    chat.sent.length = 0;
    const free = await spend();
    const second = await sendNow("made-up capped after.");
    await settle();
    expect(await ended(second.turn)).toEqual({ status: "échoué", error_kind: "plafond du jour" });
    await free();
    await sendNow("made-up good morning.");
    await settle();
    expect(given(chat, [first.words, second.words, "made-up good morning."]).flat()).toEqual([first.words, second.words, "made-up good morning."]);
  });

  it("cut in passing, « Réessayer » stopped by the cap, then she writes the next morning as she is told to: the first message is answered", async () => {
    const chat = openChat();
    chat.cut = true;
    const first = await sendNow("made-up cut, retried, capped.");
    await settle();
    chat.cut = false;
    chat.sent.length = 0;
    const free = await spend();
    const { turn } = await (await call(`${ME}api/turn/${first.turn}/retry`, { method: "POST" })).json<{ turn: string }>();
    await settle();
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "plafond du jour" });
    await free();
    await sendNow("made-up morning words.");
    await settle();
    expect(given(chat, [first.words, "made-up morning words."]).flat()).toEqual([first.words, "made-up morning words."]);
  });

  it("cut in passing, then a touch on her list, then her next message: the cut message is answered too", async () => {
    const saved = await recipe("Made-up touched");
    const chat = openChat();
    chat.cut = true;
    const first = await sendNow("made-up cut then list.");
    await settle();
    chat.cut = false;
    chat.sent.length = 0;
    expect((await post(`${ME}api/todo/${saved.id}`, { field: "serves" })).status).toBe(200);
    await settle();
    await sendNow("made-up after the list.");
    await settle();
    expect(given(chat, [first.words, "made-up after the list."]).flat()).toEqual([first.words, "made-up after the list."]);
  });

  it("a turn of six messages cut before this version, its retry cut too: her next message brings all six", async () => {
    const chat = openChat();
    const words = Array.from({ length: 6 }, (_, i) => `made-up old ${i}.`);
    const old = newId();
    await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', ?)").bind(old, new Date(Date.now()).toISOString()).run();
    for (const w of words) {
      const id = newId();
      await data.storeMessage(env, id, w, []);
      await env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(old, id).run();
    }
    await data.endTurn(env, old, "coupé", "cut", true);
    chat.cut = true;
    expect((await call(`${ME}api/turn/${old}/retry`, { method: "POST" })).status).toBe(200);
    await settle();
    chat.cut = false;
    chat.sent.length = 0;
    await sendNow("made-up old next.");
    await settle();
    expect(given(chat, words).flat()).toEqual(words);
  });

  it("four photos no one can read, then words: the first call has her words to answer", async () => {
    const chat = openChat();
    for (let i = 0; i < 4; i++) {
      const [id, photo] = [newId(), newId()];
      await putPhoto(photo, id, new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]), "original", "image/heic");
      await post(`${ME}api/message`, { id, text: "", photo_ids: [photo] });
    }
    await sendNow("made-up words after four.");
    await settle();
    expect(given(chat, ["made-up words after four."])).toEqual([["made-up words after four."]]);
  });

  it("« Corriger », then a pile the bound splits: the turn that holds the correction is told which recipe", async () => {
    const saved = await recipe("Made-up corrected");
    const chat = openChat();
    const go = chat.hold();
    await sendNow("made-up split 0.");
    await reached(chat, 1);
    expect((await call(`${ME}api/card/${saved.card}/correct`, { method: "POST" })).status).toBe(200);
    for (let i = 1; i <= 5; i++) await sendNow(`made-up split ${i}.`);
    go();
    await settle();
    expect(given(chat, ["made-up split 1.", "made-up split 5."])).toEqual([[], ["made-up split 1."], ["made-up split 5."]]);
    expect(chat.sent.slice(1).map((r) => /touched « Corriger »/.test(r.system[1]!.text))).toEqual([true, false]);
  });

  it("an opening, then « Réessayer » on a pile the bound splits: only one turn is told it is the first since she opened", async () => {
    const chat = openChat();
    const go = chat.hold();
    await sendNow("made-up opened 0.");
    await reached(chat, 1);
    for (let i = 1; i <= 6; i++) await sendNow(`made-up opened ${i}.`);
    chat.cut = true; // the next call, not the one held
    go();
    await settle();
    chat.cut = false;
    chat.sent.length = 0;
    await post(`${ME}api/event`, { kind: "appareil", data: {} });
    const button = (await thread()).messages.at(-1)!.retry;
    expect((await call(`${ME}api/turn/${button}/retry`, { method: "POST" })).status).toBe(200);
    await settle();
    expect(chat.sent).toHaveLength(2);
    expect(chat.sent.filter((r) => /first .*open/i.test(r.system[1]!.text))).toHaveLength(1);
  });
});
