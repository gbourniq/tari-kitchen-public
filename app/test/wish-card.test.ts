// A wish is offered on a card, and written only at her answer (design/decisions.md): offered, no wish and
// no alert; her yes, touched twice or touched then said, one wish and one alert; her no; « Corriger », its cross, the new
// card in the place of the old; never a yes in the turn that offers. The model is a stand-in; every word is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { nightlyExport } from "../src/export";
import { newId } from "../src/ids";
import { TOOLS } from "../src/prompt";
import { WORDS } from "../src/words";
import { ME, addHerKey, alertes, call, chatLines, ended, post, rows, send, toolResult, turns } from "./helpers";
import { message, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

type Ask = { card: string; summary: string; state: string; turnId: string; said?: true };
type Thread = { messages: { id: string; fixed_id: string | null; text: string }[]; wishAsks: Ask[]; corrects: Record<string, { title: string; card: string; recipe: string; past?: true }>; wishes: number };
const say = (t: string) => ({ body: message([text(t)]) });
const step = (input: object, id = "toolu_w") => ({ body: message([tool("note_wish", id, { words: "", summary: "", kind: "souhait", step: "offer", card: "", ...input })], "tool_use") });
const thread = async () => (await call(`${ME}api/thread`)).json<Thread>();
const wishesOf = (card: string) => rows("SELECT kind, text, summary, message_id, turn_id FROM wish WHERE id = ?", card);
const events = (kind: string, card: string) => rows<{ data: string; who: string | null }>("SELECT data, who FROM event WHERE kind = ? AND card_id = ? ORDER BY id", kind, card);
const told = (card: string) => rows("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.wish') = ?", card);
const touch = async (card: string, action: string) => { const r = await post(`${ME}api/card/${card}/${action}`, {}); return r.status === 200 ? (await r.json<{ tapped: string }>()).tapped : r.status; };
const context = (sent: { body: Record<string, any> }) => sent.body.system[1].text as string;
const COUNT = "SELECT (SELECT count(*) FROM wish) + (SELECT count(*) FROM event WHERE kind = 'alerte') AS n";

/** A made-up wish of hers, offered: its card. */
async function offered(words = `made-up wish ${newId().slice(0, 6)}`, summary = `short ${words.slice(-6)}`, card = "") {
  const stub = stubModel([step({ words, summary, card }), say("Made up: I cannot.")]);
  const sent = await send(words);
  return { ...sent, words, summary, stub, card: toolResult(stub.sent[1]!).value.card as string };
}
/** She says something, and the model answers it with that call of the tool: what the tool gave back. */
async function said(words: string, input: object) {
  const stub = stubModel([step({ words, summary: "made up", ...input }), say("Made up.")]);
  return { ...(await send(words)), stub, result: toolResult(stub.sent[1]!) };
}

describe("a wish is offered", () => {
  it("no wish, no alert: one event, and its card under the reply; the tool says that nothing is noted", async () => {
    const [before] = await rows(COUNT), o = await offered("made-up words of hers", "made-up short line");
    expect(toolResult(o.stub.sent[1]!).value).toEqual({ offered: true, card: o.card, note: "Its card stands under your reply, with the wish and the question: repeat neither. Nothing is noted yet: never say that it is." });
    expect(await rows(COUNT)).toEqual([before]);
    expect((await events("souhait proposé", o.card)).map((e) => JSON.parse(e.data))).toEqual([{ summary: "made-up short line", words: "made-up words of hers", message: o.messageId }]);
    expect((await thread()).wishAsks.at(-1)).toEqual({ card: o.card, summary: "made-up short line", state: "ouverte", turnId: o.turn });
  });

  it("two wishes in a message are two cards, each answered alone; the same one twice in a turn is one", async () => {
    const stub = stubModel([step({ words: "first made up", summary: "first" }), step({ words: "second made up", summary: "second" }), step({ words: "second made up", summary: "second" }), say("Made up.")]);
    const { turn } = await send("first made up, second made up");
    const [a, b, c] = [1, 2, 3].map((n) => toolResult(stub.sent[n]!).value.card as string);
    expect([a === b, b === c]).toEqual([false, true]);
    expect(await touch(a!, "note")).toBe("done");
    expect((await thread()).wishAsks.filter((w) => w.turnId === turn).map((w) => [w.card, w.state])).toEqual([[a, "notée"], [b, "ouverte"]]);
  });

  it("the tool: two fields more, neither null; anything else in them is refused, and nothing is written", async () => {
    const schema = TOOLS.find((t) => t.name === "note_wish")!.input_schema as { required: string[]; properties: Record<string, { type: unknown; enum?: string[] }> };
    expect(schema.required).toEqual(["words", "summary", "kind", "step", "card"]);
    expect([schema.properties.step!.enum, schema.properties.card!.type]).toEqual([["offer", "yes", "no"], "string"]);
    const [before] = await rows(COUNT);
    for (const input of [{ step: "maybe" }, { step: "yes" }, { step: "yes", card: newId() }, { step: "offer", card: newId() }, { step: "offer", summary: "" }]) expect((await said("made up", input)).result.is_error, JSON.stringify(input)).toBe(true);
    expect(await rows(COUNT)).toEqual([before]);
  });
});

describe("her yes", () => {
  it("touched twice, then said: one wish under the card's id, one alert, one answer; no model call at the touch", async () => {
    const o = await offered(), calls = o.stub.sent.length;
    expect([await touch(o.card, "note"), await touch(o.card, "note")]).toEqual(["done", "again"]);
    expect(o.stub.sent).toHaveLength(calls);
    const wish = [{ kind: "souhait", text: o.words, summary: o.summary, message_id: o.messageId, turn_id: o.turn }];
    expect(await wishesOf(o.card)).toEqual(wish);
    const after = await said("oui", { step: "yes", card: o.card });
    expect(after.result.value).toEqual({ noted: true, end_your_reply_with: WORDS["wish.noted"] });
    expect([await wishesOf(o.card), (await told(o.card)).length, (await events("souhait répondu", o.card)).length]).toEqual([wish, 1, 1]);
    expect(await alertes(o.turn)).toEqual([{ cause: "souhait", wish: o.card, summary: o.summary }]);
    expect((await thread()).wishAsks.find((w) => w.card === o.card)?.state).toBe("notée");
    expect(await (await call(`${ME}souhaits`)).text()).toContain(o.words);
  });

  it("said, of a card of an earlier turn: the same row and the same alert, with who said it and in which turn", async () => {
    const o = await offered(), yes = await said("oui, note-le", { step: "yes", card: o.card });
    expect(yes.result.value).toEqual({ noted: true, end_your_reply_with: "C'est noté, Guillaume va regarder." });
    expect([(await wishesOf(o.card)).length, (await told(o.card)).length]).toEqual([1, 1]);
    expect(await rows("SELECT who, turn_id, data FROM event WHERE kind = 'souhait répondu' AND card_id = ?", o.card)).toEqual([{ who: "elle", turn_id: yes.turn, data: JSON.stringify({ answer: "oui", said: true }) }]);
    expect(await touch(o.card, "note")).toBe("again");
    // The reply has the sentence: her page is told that the card has none. Touched, it is told nothing more.
    const touched = await offered();
    await touch(touched.card, "note");
    const cards = (await thread()).wishAsks;
    expect([o, touched].map((x) => cards.find((w) => w.card === x.card))).toEqual([
      { card: o.card, summary: o.summary, state: "notée", turnId: o.turn, said: true }, { card: touched.card, summary: touched.summary, state: "notée", turnId: touched.turn }]);
  });

  it("an offer and a yes in one turn: refused, whatever the agent says", async () => {
    const [before] = await rows(COUNT), words = "made up: note it, yes";
    // The second answer names the card the first has just made: read from what was sent back to the model.
    const stub: ReturnType<typeof stubModel> = stubModel([step({ words, summary: "in one turn" }),
      { get body() { return step({ words, summary: "in one turn", step: "yes", card: toolResult(stub.sent[1]!).value.card }).body; } }, say("Made up.")]);
    const { turn } = await send(words);
    expect(toolResult(stub.sent[2]!)).toMatchObject({ is_error: true });
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await rows(COUNT)).toEqual([before]);
    expect((await thread()).wishAsks.at(-1)).toMatchObject({ summary: "in one turn", state: "ouverte" });
  });
});

describe("her no", () => {
  it("nothing is noted; her agent is told so until she next opens; « oui » no longer counts on that card", async () => {
    const o = await offered(), [before] = await rows(COUNT);
    expect([await touch(o.card, "nothanks"), await touch(o.card, "nothanks"), await touch(o.card, "note")]).toEqual(["done", "again", "again"]);
    expect(await rows(COUNT)).toEqual([before]);
    expect((await thread()).wishAsks.find((w) => w.card === o.card)?.state).toBe("refusée");
    const next = stubModel([say("Made up.")]);
    await send("the same thing, made up");
    expect(context(next.sent[0]!)).toMatch(new RegExp(`^Wishes she has said no to since she opened her notebook: .*${o.summary}`, "m"));
    expect((await said("note-le", { step: "yes", card: o.card })).result).toMatchObject({ is_error: true });
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('appareil', 'elle', '{}')").run();
    const later = stubModel([say("Made up.")]);
    await send("made up, another day");
    expect(context(later.sent[0]!)).not.toContain("Wishes she has said no to");
  });

  it("said: the same, with its sentence", async () => {
    const o = await offered();
    expect((await said("non merci", { step: "no", card: o.card })).result.value).toEqual({ noted: false, end_your_reply_with: "D'accord, je ne note rien." });
    expect([await wishesOf(o.card), await touch(o.card, "note")]).toEqual([[], "again"]);
    expect((await thread()).wishAsks.find((w) => w.card === o.card)).toMatchObject({ state: "refusée", said: true });
  });
});

describe("« Corriger »", () => {
  it("its line, held above her box with the wish's name; its cross takes it back, and the card still answers", async () => {
    const o = await offered();
    expect(await touch(o.card, "correct")).toBe("done");
    const held = await thread(), line = held.messages.at(-1)!;
    expect([line.fixed_id, line.text, held.corrects[line.id]]).toEqual(["wish.fix", "Dis-moi autrement ce que tu voudrais.", { title: o.summary, card: o.card, recipe: "" }]);
    expect(await touch(o.card, "correct")).toBe("done"); // touched again while it waits: the same line
    expect((await thread()).messages.at(-1)!.id).toBe(line.id);
    expect(await touch(o.card, "uncorrect")).toBe("done");
    expect((await thread()).messages.map((m) => m.id)).not.toContain(line.id);
    const next = stubModel([say("Made up.")]);
    await send("made up, about something else");
    expect(context(next.sent[0]!)).not.toContain("« Corriger »");
    expect(context(next.sent[0]!)).toContain(`- [${o.card}] ${o.summary} — offered `);
    expect(await touch(o.card, "note")).toBe("done");
  });

  it("her next message makes a new card that holds her words of both; the old one is replaced and no longer answers", async () => {
    const o = await offered("first made-up words", "first line");
    await touch(o.card, "correct");
    const again = stubModel([step({ words: "made-up correction", summary: "second line", card: o.card }), say("Made up.")]);
    const fixed = await send("made-up correction"), card = toolResult(again.sent[1]!).value.card as string;
    expect(context(again.sent[0]!)).toContain(`She touched « Corriger » on the card of the wish [${o.card}] just before this message`);
    expect((await thread()).wishAsks.filter((w) => [o.card, card].includes(w.card)).map((w) => w.state)).toEqual(["remplacée", "ouverte"]);
    expect([await touch(o.card, "note"), await touch(o.card, "nothanks"), await touch(o.card, "correct")]).toEqual(["again", "again", "again"]);
    expect(await wishesOf(o.card)).toEqual([]);
    expect(await touch(card, "note")).toBe("done");
    expect(await wishesOf(card)).toEqual([{ kind: "souhait", text: "first made-up words\nmade-up correction", summary: "second line", message_id: fixed.messageId, turn_id: fixed.turn }]);
  });

  it("a yes while the line waits takes the line with it", async () => {
    const o = await offered();
    await touch(o.card, "correct");
    const line = (await thread()).messages.at(-1)!;
    expect(line.fixed_id).toBe("wish.fix");
    expect(await touch(o.card, "note")).toBe("done");
    expect((await thread()).messages.map((m) => m.id)).not.toContain(line.id);
  });
});

/** Her words, given to the model, which calls `note_wish` as told for each input: what the tool gave back to each, the context first. */
async function saidAll(words: string, inputs: object[]) {
  const stub = stubModel([...inputs.map((input, i) => step({ words, summary: "made up", ...input }, `toolu_${i}`)), say("Made up.")]);
  const sent = await send(words);
  return { ...sent, context: context(stub.sent[0]!), results: inputs.map((_, i) => toolResult(stub.sent[i + 1]!)) };
}
const plainTurn = async (words: string) => { const stub = stubModel([say("Made up.")]); return { ...(await send(words)), context: context(stub.sent[0]!) }; };
const state = async (card: string) => (await thread()).wishAsks.find((w) => w.card === card)?.state;
const NOW = "Wish cards she may answer in this message, by a yes or a no:", OLDER = "Older open cards, answered by her touch only:";
/** The cards listed under a heading of the context. */
const under = (text: string, heading: string) => { const lines = text.split("\n"), from = lines.indexOf(heading); return from < 0 ? [] : lines.slice(from + 1, lines.findIndex((l, i) => i > from && !l.startsWith("- ["))).map((l) => l.slice(3, 35)); };
/** Two wishes in one reply. */
async function two() {
  const made = await saidAll("two made-up wishes", [{ words: "first made up", summary: `one ${newId().slice(0, 6)}` }, { words: "second made up", summary: `two ${newId().slice(0, 6)}` }]);
  return made.results.map((r) => r.value.card as string) as [string, string];
}

describe("said in words, an answer counts only right after the card (v2.200 A)", () => {
  it("a card, another message, then « oui » or « non »: refused, nothing written, no alert; her agent is told that the card is only for her touch; the touch still answers, whatever its age", async () => {
    for (const answer of ["yes", "no"]) {
      const o = await offered();
      const between = await plainTurn("made-up other words");
      expect([under(between.context, NOW), under(between.context, OLDER).includes(o.card)]).toEqual([[o.card], false]); // that message might have been her answer
      const [before] = await rows(COUNT), late = await saidAll("oui", [{ step: answer, card: o.card }]);
      expect(late.results[0]).toMatchObject({ is_error: true, value: expect.stringContaining("too old to be answered in words") });
      expect([under(late.context, NOW), under(late.context, OLDER)[0]]).toEqual([[], o.card]);
      expect([await rows(COUNT), await wishesOf(o.card), await events("souhait répondu", o.card), await state(o.card)]).toEqual([[before], [], [], "ouverte"]);
      expect(await touch(o.card, "note")).toBe("done");
      expect(await wishesOf(o.card)).toHaveLength(1);
    }
  });

  it("two messages taken in one turn are one answer: « oui », and another, sent while a turn was still to begin", async () => {
    const o = await offered();
    await env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'oui')").bind(newId()).run(); // stored, no turn has taken it
    const yes = await saidAll("made up: and thank you", [{ step: "yes", card: o.card }]);
    expect(await rows("SELECT count(*) AS n FROM turn_input WHERE turn_id = ?", yes.turn)).toEqual([{ n: 2 }]);
    expect([yes.results[0]!.value, await state(o.card)]).toEqual([{ noted: true, end_your_reply_with: WORDS["wish.noted"] }, "notée"]);
  });

  it("what she sends while her « oui » is being answered undoes nothing", async () => {
    const o = await offered();
    let let_go = () => {};
    const held = new Promise<void>((done) => { let_go = done; });
    const stub = stubModel([{ ...step({ words: "oui", summary: "made up", step: "yes", card: o.card }), wait: held }, say("Made up."), say("Made up.")]);
    await post(`${ME}api/message`, { id: newId(), text: "oui", photo_ids: [] });
    await expect.poll(() => stub.sent.length).toBe(1);
    await post(`${ME}api/message`, { id: newId(), text: "made up: and thank you", photo_ids: [] });
    let_go();
    await expect.poll(() => stub.sent.length).toBe(3);
    await turns().idle();
    expect([toolResult(stub.sent[1]!).value.noted, await state(o.card), (await wishesOf(o.card)).length]).toEqual([true, "notée", 1]);
  });

  it("a message sent while the card was being made is no answer to it, nor is the « oui » that follows it", async () => {
    let let_go = () => {};
    const held = new Promise<void>((done) => { let_go = done; }), words = "made-up wish, made slowly";
    const stub = stubModel([step({ words, summary: "made slowly" }), { ...say("Made up: I cannot."), wait: held }, step({ words: "oui", summary: "made up", step: "yes", card: "" }), say("Made up.")]);
    const first = await post(`${ME}api/message`, { id: newId(), text: words, photo_ids: [] });
    expect(first.status).toBe(200);
    await expect.poll(async () => (await rows("SELECT 1 FROM event WHERE kind = 'souhait proposé' AND json_extract(data, '$.summary') = 'made slowly'")).length).toBe(1);
    await expect.poll(() => stub.sent.length).toBe(2);
    const card = toolResult(stub.sent[1]!).value.card as string;
    stub.steps[0] = step({ words: "oui", summary: "made up", step: "yes", card });
    await post(`${ME}api/message`, { id: newId(), text: "oui", photo_ids: [] }); // before the reply that brings the card
    let_go();
    await expect.poll(() => stub.sent.length).toBe(4);
    await turns().idle();
    expect(under(context(stub.sent[2]!), NOW)).toEqual([]);
    expect([toolResult(stub.sent[3]!).is_error, await state(card)]).toEqual([true, "ouverte"]);
    const after = await saidAll("oui", [{ step: "yes", card }]);
    expect([after.results[0]!.is_error, await state(card), await wishesOf(card)]).toEqual([true, "ouverte", []]);
  });

  it("a message written before the card but answered after it: the « oui » that follows may be for that reply, and does not count", async () => {
    const o = await offered(), [turn, id] = [newId(), newId()];
    // As her page can leave it: stored before the card, its own turn begun after the card's reply.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO message (id, who, text, at) SELECT ?, 'elle', 'made up: sent meanwhile', strftime('%Y-%m-%dT%H:%M:%fZ', at, '-0.001 seconds') FROM event WHERE kind = 'souhait proposé' AND card_id = ?").bind(id, o.card),
      env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'fait', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))").bind(turn),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(turn, id),
    ]);
    const late = await saidAll("oui", [{ step: "yes", card: o.card }]);
    expect([late.results[0]!.is_error, under(late.context, NOW), await state(o.card)]).toEqual([true, [], "ouverte"]);
  });

  it("the card's turn failed before its reply: no word answers it, a touch does", async () => {
    const words = "made up: cut short", stub = stubModel([step({ words, summary: "cut short" }), { status: 400, body: { type: "error", error: { type: "invalid_request_error", message: "made up" } } }]);
    await send(words);
    const card = toolResult(stub.sent[1]!).value.card as string;
    const said = await saidAll("oui", [{ step: "yes", card }]);
    expect([said.results[0]!.is_error, await wishesOf(card)]).toEqual([true, []]);
    expect(await touch(card, "note")).toBe("done");
  });

  it("two cards in one reply: both are hers to answer, « oui » notes both and « non » refuses both; one named, the other keeps its touches; one yes and one no end on the sentence of the yes", async () => {
    for (const [answers, states, ends] of [
      [["yes", "yes"], ["notée", "notée"], ["wish.noted", "wish.noted"]], [["no", "no"], ["refusée", "refusée"], ["wish.no", "wish.no"]],
      [["yes", null], ["notée", "ouverte"], ["wish.noted"]], [["yes", "no"], ["notée", "refusée"], ["wish.noted", "wish.noted"]],
    ] as const) {
      const cards = await two(), done = await saidAll("made-up answer", answers.flatMap((a, i) => (a ? [{ step: a, card: cards[i]! }] : [])));
      expect(under(done.context, NOW)).toEqual(cards);
      expect(done.context).toContain("A bare yes answers every one of these cards, and so does a bare no");
      expect(done.context).toContain(`« ${WORDS["wish.which"]} »`);
      expect(done.results.map((r) => r.value.end_your_reply_with)).toEqual(ends.map((e) => WORDS[e]));
      expect([await state(cards[0]), await state(cards[1])]).toEqual(states);
    }
  });

  it("an old card asked for now is offered again with its id: its line, its first words alone and their message; the old one is replaced, and « oui » then notes it", async () => {
    const o = await offered("first made-up words of an old wish", "its made-up line");
    await plainTurn("made-up other words");
    const again = await saidAll("oui, note-le", [{ step: "offer", card: o.card, summary: "another line" }]), card = again.results[0]!.value.card as string;
    expect([await state(o.card), (await thread()).wishAsks.at(-1)]).toEqual(["remplacée", { card, summary: "its made-up line", state: "ouverte", turnId: again.turn }]);
    await saidAll("oui", [{ step: "yes", card }]);
    expect(await wishesOf(card)).toEqual([{ kind: "souhait", text: "first made-up words of an old wish", summary: "its made-up line", message_id: o.messageId, turn_id: again.turn }]);
  });

  it("« Corriger » touched on an old card: her next message says it otherwise, both messages kept; the card is not listed as an older one", async () => {
    const o = await offered("old made-up words", "old line");
    await plainTurn("made-up other words");
    await touch(o.card, "correct");
    const fixed = await saidAll("made-up correction", [{ step: "offer", card: o.card, summary: "new line" }]), card = fixed.results[0]!.value.card as string;
    expect(under(fixed.context, OLDER)).not.toContain(o.card);
    expect(await touch(card, "note")).toBe("done");
    expect(await wishesOf(card)).toMatchObject([{ text: "old made-up words\nmade-up correction", summary: "new line" }]);
  });

  it("older cards: three at most, the newest first", async () => {
    const cards: string[] = [];
    for (let i = 0; i < 4; i++) cards.unshift((await offered()).card);
    expect(under((await plainTurn("made up")).context, OLDER)).toEqual(cards.slice(1));
    expect(under((await plainTurn("made up again")).context, OLDER)).toEqual(cards.slice(0, 3));
  });
});

describe("a page kept from before the card (v2.200 B)", () => {
  type Line = { id: string; who: string; text: string; turn: string | null };
  const read = async (query: string) => (await (await call(`${ME}api/thread${query}`)).json<{ messages: Line[] }>()).messages;
  const reply = (messages: Line[], turn: string | null) => messages.find((m) => m.who === "chat" && m.turn === turn)!.text;

  it("one card, two cards: the question ends the reply, in what is sent; a page that draws the card reads the reply as it is", async () => {
    const o = await offered("made up: a wish", "a $& made-up line");
    const ONE = "Je le note pour Guillaume : « a $& made-up line » ? Dis-moi oui ou non.";
    expect(reply(await read(""), o.turn)).toBe(`Made up: I cannot.\n\n${ONE}`);
    expect(reply(await read("?micro=0&part=1&souhaits=1"), o.turn)).toBe("Made up: I cannot.");
    const both = await saidAll("two made-up wishes", [{ words: "one", summary: "le premier" }, { words: "two", summary: "le second" }]);
    const all = await read("?micro=0&part=1");
    expect(reply(all, both.turn)).toBe("Made up.\n\nJe les note pour Guillaume : « le premier » et « le second » ? Dis-moi oui ou non.");
    expect(reply(all, o.turn)).toBe("Made up: I cannot."); // older now: a word of hers would answer nothing
    // Answered, the question goes with it.
    await saidAll("oui", both.results.map((r) => ({ step: "yes", card: r.value.card })));
    expect(JSON.stringify(await read(""))).not.toContain("Dis-moi oui ou non");
  });

  it("the question is kept nowhere: not in the database, nor the night's export, nor what the model reads next — and her « oui » to it notes the wish", async () => {
    const o = await offered("made up: kept nowhere", "gardé nulle part"), ASKED = "Je le note pour Guillaume : ";
    expect(reply(await read(""), o.turn)).toContain(ASKED);
    expect(await rows("SELECT id FROM message WHERE instr(text, ?)", ASKED)).toEqual([]);
    await nightlyExport(env, new Date("2034-12-24T03:00:00Z"));
    const { objects } = await env.FILES.list({ prefix: "exports/2034-12-24/tables/" });
    expect(objects.length).toBeGreaterThan(5);
    for (const { key } of objects) expect(await (await env.FILES.get(key))!.text(), key).not.toContain(ASKED);
    const stub = stubModel([step({ words: "oui", summary: "made up", step: "yes", card: o.card }), say("Made up.")]);
    await send("oui");
    for (const { text } of stub.sent) expect(text).not.toContain(ASKED);
    expect(await state(o.card)).toBe("notée");
  });
});

describe("what does not change", () => {
  it("a fault, and a word for Guillaume: noted at once, with no card", async () => {
    const [{ n: asks }] = await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'souhait proposé'") as [{ n: number }];
    const broken = await said("made up: it does nothing", { kind: "problème" });
    expect(broken.result.value).toEqual({ noted: true, end_your_reply_with: WORDS["wish.problem"] });
    stubModel([step({ words: "made up, for him", summary: "for him", kind: "pour Guillaume" })]);
    const relay = await send("made up, for him");
    expect(await chatLines(relay.turn)).toEqual([{ text: WORDS["wish.relay"], fixed_id: "wish.relay" }]);
    expect(await rows("SELECT kind FROM wish WHERE turn_id IN (?, ?) ORDER BY kind", broken.turn, relay.turn)).toEqual([{ kind: "pour Guillaume" }, { kind: "problème" }]);
    expect([(await alertes(broken.turn)).length, (await alertes(relay.turn)).length]).toEqual([1, 1]);
    expect(await rows("SELECT count(*) AS n FROM event WHERE kind = 'souhait proposé'")).toEqual([{ n: asks }]);
  });

  it("the wishes that wait are told to her agent by their short lines; one she has taken back is not", async () => {
    const [kept, dropped] = [await offered(), await offered()];
    for (const o of [kept, dropped]) await touch(o.card, "note");
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('souhait retiré', 'elle', json_object('wish', ?))").bind(dropped.card).run();
    const next = stubModel([say("Made up.")]);
    await send("made up");
    const line = context(next.sent[0]!).split("\n").find((l) => l.startsWith("Her wishes that wait, in « Mes souhaits »: "))!;
    expect([line.includes(kept.summary), line.includes(dropped.summary)]).toEqual([true, false]);
  });

  it("the night's export holds the offer, her answer and the wish", async () => {
    const o = await offered();
    await touch(o.card, "note");
    await nightlyExport(env, new Date("2034-12-23T03:00:00Z"));
    const kept = async (table: string) => (await (await env.FILES.get(`exports/2034-12-23/tables/${table}.0001.jsonl`))!.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    expect((await kept("event")).filter((e) => e.card_id === o.card && String(e.kind).startsWith("souhait")).map((e) => e.kind)).toEqual(["souhait proposé", "souhait répondu"]);
    expect((await kept("wish")).filter((w) => w.id === o.card)).toHaveLength(1);
  });

  it("a card that is no card: not found, for each touch", async () => {
    for (const action of ["note", "nothanks", "correct", "uncorrect"]) expect(await touch(newId(), action), action).toBe(404);
  });
});
