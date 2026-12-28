// A long session: recipes photographed one after the other, faster than the
// chat answers. What should happen, not how: only what the model is sent and what is stored is asserted, never how
// many turns or runs it takes. Written before the fix, which has landed since. Every word is made up.

import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newId } from "../src/ids";
import { useFetchForTests } from "../src/model";
import { JFIF, ME, addHerKey, call, ended, fakeJpeg, post, putPhoto, rows, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";

vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 });

// --- one clock for the object and the database: `Date.now()`, and the 'now' of every statement the app prepares.
// (A column's own default keeps the real time; no rule tested here compares one with the turn's clock.)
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

// --- a stand-in that answers however many calls come, since that number is the fix's to choose
type Block = { type: string; text?: string };
type Request1 = { system: { text: string }[]; messages: { content: Block[] }[] };
const reply = (t = "A made-up reply."): object => message([text(t)]);
function openChat() {
  const chat = {
    sent: [] as Request1[], cut: false, gate: Promise.resolve(), answer: (_: Request1): object => reply(),
    /** Holds the calls made from now on; returns what lets them go (made here: the object may not own the promise). */
    hold() {
      let release = () => {};
      chat.gate = new Promise<void>((resolve) => (release = resolve));
      return release;
    },
    free: () => void (chat.gate = Promise.resolve()),
  };
  useFetchForTests((async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(await new Request(input, init).text()) as Request1;
    const { gate } = chat;
    chat.sent.push(body);
    if (chat.cut) throw new Error("made-up connection cut");
    await gate;
    return new Response(JSON.stringify(chat.answer(body)), { headers: { "content-type": "application/json" } });
  }) as typeof fetch);
  return chat;
}
type Chat = ReturnType<typeof openChat>;

const blocks = (r: Request1) => r.messages[0]!.content;
const images = (r: Request1) => blocks(r).filter((b) => b.type === "image").length;
const largest = (chat: Chat) => Math.max(0, ...chat.sent.map(images));
/** The photos of the messages a request answers — not those carried once more from the turn before. */
const own = (r: Request1) => blocks(r).filter((b) => b.type === "text" && /^Photo [0-9a-f]{32}, sent with her new messages:/.test(b.text!)).length;
/** The first call of each run: the calls after a tool repeat its messages. */
const firsts = (chat: Chat) => chat.sent.filter((r) => r.messages.length === 1);
/** How many times these words were given as « Her new messages, to answer now ». */
const asNew = (chat: Chat, words: string) =>
  firsts(chat).filter((r) => blocks(r).some((b) => b.text?.includes("Her new messages, to answer now:") && b.text.split("Her new messages, to answer now:")[1]!.includes(words))).length;
/** Whether the photo itself was sent, under whichever label, in some request. */
const shown = (chat: Chat, photo: string) => chat.sent.some((r) => blocks(r).some((b) => b.type === "text" && b.text!.startsWith(`Photo ${photo},`)));

/** As her page does — the photos, then the message — without waiting for the answer. */
async function sendNow(words: string, photos: number) {
  const id = newId();
  const photoIds = Array.from({ length: photos }, () => newId());
  for (const p of photoIds) expect((await putPhoto(p, id, fakeJpeg(800, 600, [JFIF]))).status).toBe(200);
  const res = await post(`${ME}api/message`, { id, text: words, photo_ids: photoIds });
  expect(res.status).toBe(200);
  return { id, words, photoIds, turn: (await res.json<{ turn: string | null }>()).turn };
}
type Mine = Awaited<ReturnType<typeof sendNow>>;

const thread = async () => (await (await call(`${ME}api/thread`)).json<{ messages: { id: string; who: string; fixed_id: string | null; retry: string | null; photos: string[] }[] }>()).messages;
/** Whether an n-th call reached the model within three seconds. */
async function reached(chat: Chat, n: number) {
  for (let i = 0; i < 150 && chat.sent.length < n; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return chat.sent.length >= n;
}
/** Every turn handed over ended, her page reading in between as it does. */
async function settle() {
  for (let i = 0; i < 3; i++) {
    await turns().idle();
    await thread();
  }
}
const failedSince = (first: Mine) =>
  rows("SELECT status, error_kind FROM turn WHERE started_at >= (SELECT started_at FROM turn WHERE id = ?) AND status <> 'fait'", first.turn);

/** Nothing over ten images; then, with a few more words of hers if the fix needs them, every message and photo sent. */
async function nothingLost(chat: Chat, mine: Mine[]) {
  await settle();
  for (let i = 0; i < 5 && mine.some((m) => asNew(chat, m.words) === 0 || m.photoIds.some((p) => !shown(chat, p))); i++) {
    await sendNow(`made-up: et la suite ${i}`, 0);
    await settle();
  }
  const kept = await thread();
  expect({
    neverAnswered: mine.filter((m) => asNew(chat, m.words) === 0).map((m) => m.words),
    photosNeverSent: mine.flatMap((m) => m.photoIds).filter((p) => !shown(chat, p)).length,
    stored: mine.every((m) => m.photoIds.every((p) => kept.find((k) => k.id === m.id)?.photos.includes(p))),
  }).toEqual({ neverAnswered: [], photosNeverSent: 0, stored: true });
  expect(largest(chat), "images in the largest request").toBeLessThanOrEqual(10);
}

// Whatever a failing case left is answered, and its photos are past the three turns that show them again.
beforeEach(async () => {
  openChat();
  for (let i = 0; i < 4; i++) {
    await sendNow("made-up: between two cases", 0);
    await settle();
  }
});

describe("messages sent one after the other, past five minutes (M1)", () => {
  it("five recipes, each sent while the one before is answered, 70 seconds an answer: each answered once, none cut", async () => {
    const chat = openChat();
    let release = chat.hold();
    const mine = [await sendNow("made-up card 1", 1)];
    for (let n = 1; n <= 5 && (await reached(chat, n)); n++) {
      if (n < 5) mine.push(await sendNow(`made-up card ${n + 1}`, 1));
      later(70);
      await thread(); // her page reads while she waits: the reader that freezes a turn past its limit
      const answered = release;
      release = chat.hold(); // the next call waits in its turn
      answered();
    }
    chat.free();
    release();
    await settle();
    expect(mine).toHaveLength(5);
    const failed = await failedSince(mine[0]!);
    const button = (await thread()).at(-1)?.retry;
    if (button) {
      await call(`${ME}api/turn/${button}/retry`, { method: "POST" });
      await settle();
    }
    expect({ failed, timesSentAsNew: mine.map((m) => asNew(chat, m.words)) }).toEqual({ failed: [], timesSentAsNew: [1, 1, 1, 1, 1] });
  });

  /** One recipe answered; the second, sent meanwhile, cut on the way. */
  async function secondCut() {
    const chat = openChat();
    const release = chat.hold();
    const one = await sendNow("made-up answered card", 1);
    expect(await reached(chat, 1)).toBe(true);
    const two = await sendNow("made-up unanswered card", 1);
    chat.cut = true; // the next call, not the one held
    release();
    await settle();
    chat.cut = false;
    expect([asNew(chat, one.words), asNew(chat, two.words)]).toEqual([1, 1]);
    expect(await failedSince(one)).toEqual([{ status: "échoué", error_kind: "network" }]);
    chat.sent.length = 0;
    return { chat, one, two };
  }

  it("« Réessayer » takes only the message that was never answered", async () => {
    const { chat, one, two } = await secondCut();
    const button = (await thread()).at(-1)!.retry;
    expect(button).not.toBeNull();
    expect((await call(`${ME}api/turn/${button}/retry`, { method: "POST" })).status).toBe(200);
    await settle();
    expect({ answered: asNew(chat, one.words), unanswered: asNew(chat, two.words) }).toEqual({ answered: 0, unanswered: 1 });
  });

  it("her next message instead of the button: it goes with the unanswered one, never with the answered one", async () => {
    const { chat, one, two } = await secondCut();
    const next = await sendNow("made-up next words", 0);
    await settle();
    expect({ answered: asNew(chat, one.words), unanswered: asNew(chat, two.words), next: asNew(chat, next.words) })
      .toEqual({ answered: 0, unanswered: 1, next: 1 });
  });
});

describe("photos that pile up: ten images a request at most, and none lost (M2)", () => {
  it("(a) three messages of five photos sent while a run works", async () => {
    const chat = openChat();
    const release = chat.hold();
    const mine = [await sendNow("made-up pile a0", 1)];
    expect(await reached(chat, 1)).toBe(true);
    for (const n of [1, 2, 3]) mine.push(await sendNow(`made-up pile a${n}`, 5));
    chat.free();
    release();
    await nothingLost(chat, mine);
  });

  it("(b) four messages of five photos kept after the daily cap, then « bonjour » the next morning", async () => {
    const chat = openChat();
    const full = newId();
    await env.DB.prepare(`INSERT INTO model_call (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro)
      VALUES (?, ?, 1, 'made-up', 'made-up', '[]', '[]', ?)`).bind(full, newId(), Number(env.DAILY_CAP_MICRO)).run();
    const mine: Mine[] = [];
    for (const n of [1, 2, 3, 4]) {
      mine.push(await sendNow(`made-up pile b${n}`, 5));
      await settle();
      expect(await ended(mine.at(-1)!.turn)).toEqual({ status: "échoué", error_kind: "plafond du jour" });
    }
    expect(chat.sent).toHaveLength(0);
    // The cap is free again, as after midnight UTC.
    await env.DB.prepare("UPDATE model_call SET cost_micro = 0, closed_at = 'made-up' WHERE id = ?").bind(full).run();
    mine.push(await sendNow("made-up bonjour", 0));
    await nothingLost(chat, mine);
  });

  it("(c) two messages of five photos cut in passing, then a third of five", async () => {
    const chat = openChat();
    chat.cut = true;
    const mine: Mine[] = [];
    for (const n of [1, 2]) {
      mine.push(await sendNow(`made-up pile c${n}`, 5));
      await settle();
      expect(await ended(mine.at(-1)!.turn)).toEqual({ status: "échoué", error_kind: "network" });
    }
    chat.cut = false;
    chat.sent.length = 0; // what was cut answered nothing
    mine.push(await sendNow("made-up pile c3", 5));
    await nothingLost(chat, mine);
  });
});

describe("she does not wait for the chat", () => {
  it("a photo, then its correction in words while the answer runs: each answered once, the correction told the first reply, one recipe saved", async () => {
    const chat = openChat();
    const [photoWords, fixWords, firstReply] = ["made-up photo of a flan", "made-up: 4 eggs, not 3", "Made-up first reply: the flan is saved."];
    const title = "Made-up evening flan";
    chat.answer = (r) => {
      const isNew = (words: string) => blocks(r).at(-1)!.text!.split("to answer now:")[1]?.includes(words);
      if (r.messages.length > 1) return reply(isNew(photoWords) ? firstReply : "Made-up second reply.");
      if (isNew(photoWords)) return message([saveDraft("toolu_flan", { title })], "tool_use");
      // As the model would: the recipe already saved is named in its context, and that one is changed.
      const id = r.system[1]!.text.match(new RegExp(`\\[([0-9a-f]{32})\\] ${title}`))?.[1] ?? null;
      return message([saveDraft("toolu_eggs", { recipe_id: id, title, ingredients: [{ text: "4 made-up eggs", unsure: false }] })], "tool_use");
    };
    const release = chat.hold();
    await sendNow(photoWords, 1);
    expect(await reached(chat, 1)).toBe(true);
    await sendNow(fixWords, 0);
    chat.free();
    release();
    await settle();
    expect([asNew(chat, photoWords), asNew(chat, fixWords)]).toEqual([1, 1]);
    const correction = firsts(chat).find((r) => blocks(r).at(-1)!.text!.includes(fixWords))!;
    expect(JSON.stringify(correction.messages)).toContain(firstReply);
    const saved = await rows<{ recipe_id: string; n: number }>(
      "SELECT recipe_id, n FROM recipe_version WHERE json_extract(body, '$.title') = ? ORDER BY n", title);
    expect(saved.map((v) => v.n)).toEqual([1, 2]); // the recipe, then its correction
    expect(new Set(saved.map((v) => v.recipe_id)).size).toBe(1);
  });

  it("the page closed with three messages waiting: all answered once by the time she is back, with no read, no send and no touch", async () => {
    const chat = openChat();
    const release = chat.hold();
    const mine = [await sendNow("made-up closed 0", 1)];
    expect(await reached(chat, 1)).toBe(true);
    for (const n of [1, 2, 3]) mine.push(await sendNow(`made-up closed ${n}`, 1));
    later(70);
    chat.free();
    release();
    // Nothing of hers from here: only the object is waited for, then an hour goes by.
    for (let i = 0; i < 5; i++) {
      await turns().idle();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const beforeSheIsBack = mine.map((m) => asNew(chat, m.words));
    later(3600);
    const back = await thread();
    expect({ beforeSheIsBack, failed: await failedSince(mine[0]!), last: back.at(-1) })
      .toMatchObject({ beforeSheIsBack: [1, 1, 1, 1], failed: [], last: { who: "chat", fixed_id: null } });
  });
});

// --- added with the fix, at the orchestrator's word: two cases the nine did not hold
describe("a cut DURING an answer, and a closed page with more than one turn's worth waiting (added with the fix)", () => {
  it("the second recipe's answer is cut at five minutes while its call is out: « Réessayer » takes that message alone, never the one answered", async () => {
    const chat = openChat();
    const one = await sendNow("made-up answered before the cut", 1);
    await settle();
    expect(asNew(chat, one.words)).toBe(1);
    // The second message's call leaves and never comes back; five minutes pass; her page reads, and the turn is cut.
    const release = chat.hold();
    const two = await sendNow("made-up cut while answered", 1);
    expect(await reached(chat, 2)).toBe(true);
    later(301);
    const cut = (await thread()).at(-1)!;
    expect(cut).toMatchObject({ fixed_id: "err.chat" });
    expect(cut.retry).not.toBeNull();
    expect(await failedSince(two)).toEqual([{ status: "coupé", error_kind: "cut" }]);
    // The late answer of the cut call changes nothing: no reply written, no turn opened by it.
    chat.free();
    release();
    await turns().idle();
    expect(await rows("SELECT 1 FROM turn WHERE status = 'en cours'")).toHaveLength(0);
    chat.sent.length = 0;
    expect((await call(`${ME}api/turn/${cut.retry}/retry`, { method: "POST" })).status).toBe(200);
    await settle();
    expect({ answered: asNew(chat, one.words), cut: asNew(chat, two.words), own: chat.sent.map(own) }).toEqual({ answered: 0, cut: 1, own: [1] });
    expect(await rows("SELECT m.text FROM turn_input i JOIN message m ON m.id = i.message_id WHERE i.turn_id = (SELECT id FROM turn ORDER BY started_at DESC, rowid DESC LIMIT 1)"))
      .toEqual([{ text: two.words }]);
  });

  it("the page closed with six messages and twelve photos waiting: the next turns open by themselves — every message answered once, oldest first, four messages or ten images a turn at most, never two turns at once", async () => {
    const chat = openChat();
    const release = chat.hold();
    const first = await sendNow("made-up pile 0", 1);
    expect(await reached(chat, 1)).toBe(true);
    // Six more while the first is answered: three photos, three, none, three, three, none — twelve photos.
    const mine = [first];
    for (const [n, photos] of [[1, 3], [2, 3], [3, 0], [4, 3], [5, 3], [6, 0]] as const) mine.push(await sendNow(`made-up pile ${n}`, photos));
    chat.free();
    release();
    // Nothing of hers from here: no read, no send, no touch — only the object is waited for.
    for (let i = 0; i < 8; i++) {
      await turns().idle();
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect({ timesSentAsNew: mine.map((m) => asNew(chat, m.words)), failed: await failedSince(first), running: (await rows("SELECT 1 FROM turn WHERE status = 'en cours'")).length })
      .toEqual({ timesSentAsNew: [1, 1, 1, 1, 1, 1, 1], failed: [], running: 0 });
    // What each turn took, in the order the turns were opened: the oldest first, whole, within both bounds — the
    // third turn begins at the message that would have brought the second past ten images.
    const taken = await rows<{ turn: string; words: string }>(`SELECT i.turn_id AS turn, m.text AS words FROM turn_input i JOIN message m ON m.id = i.message_id
      JOIN turn t ON t.id = i.turn_id WHERE t.started_at >= (SELECT started_at FROM turn WHERE id = ?) ORDER BY t.started_at, t.rowid, m.at, m.id`, first.turn);
    const byTurn = [...new Set(taken.map((r) => r.turn))].map((turn) => taken.filter((r) => r.turn === turn).map((r) => r.words.replace("made-up pile ", "")));
    expect(byTurn).toEqual([["0"], ["1", "2", "3", "4"], ["5", "6"]]);
    // Her new photos in each request; with those carried once more from the turn before, never over ten.
    expect(chat.sent.map(own)).toEqual([1, 9, 3]);
    expect(largest(chat)).toBeLessThanOrEqual(10);
  });

  it("the bound on images: a message that would bring a turn past ten opens the next one — five photos, five, then five", async () => {
    const chat = openChat();
    const release = chat.hold();
    const first = await sendNow("made-up bound 0", 0);
    expect(await reached(chat, 1)).toBe(true);
    for (const n of [1, 2, 3]) await sendNow(`made-up bound ${n}`, 5);
    chat.free();
    release();
    await settle();
    const counts = await rows<{ n: number }>(`SELECT count(*) AS n FROM turn_input i JOIN turn t ON t.id = i.turn_id
      WHERE t.started_at >= (SELECT started_at FROM turn WHERE id = ?) GROUP BY t.id ORDER BY t.started_at, t.rowid`, first.turn);
    expect(counts.map((c) => c.n)).toEqual([1, 2, 1]);
    expect(chat.sent.map(own)).toEqual([0, 10, 5]);
    expect(largest(chat)).toBeLessThanOrEqual(10);
  });
});

describe("« Corriger » on two cards, the second taken back (m13)", () => {
  it("one question waits at a time (v2.143): the second touch took the first card's line back, the cross the second's — none shows, and the next message's context names neither recipe", async () => {
    const draft = async (title: string) => {
      const stub = stubModel([{ body: message([saveDraft("toolu_e", { title })], "tool_use") }, { body: message([text("Made up.")]) }]);
      await send("made-up words");
      const id = toolResult(stub.sent[1]!).value.id as string;
      return { id, card: (await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ?", id))[0]!.id };
    };
    const [a, b] = [await draft("Made-up tarte"), await draft("Made-up gratin")];
    const tap = async (card: string, action: string) => expect(await (await post(`${ME}api/card/${card}/${action}`, {})).json()).toEqual({ tapped: "done" });
    await tap(a.card, "correct");
    await tap(b.card, "correct");
    await tap(b.card, "uncorrect");
    expect((await thread()).filter((m) => m.fixed_id === "correct.ask")).toHaveLength(0);
    const stub = stubModel([{ body: message([text("Made up.")]) }]);
    await send("made-up: moins de sucre");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
  });
});
