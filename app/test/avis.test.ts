// The thumbs under the chat's latest reply (design/decisions.md): one `avis` event a touch — no
// table; a thumb down is one alerte, her reason one more for the same reply, never a second thumb down in his count;
// « Autre chose… » has the chat ask, with no call; the next turn is told. Every word and recipe here is made up.

import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, post, rows, send, toolResult } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";
import { state } from "./wish-helpers";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
type Thread = { messages: { id: string; who: string; text: string; fixed_id: string | null; turn: string | null }[]; avis: { message: string; value: string | null } | null };
const thread = async () => (await call(`${ME}api/thread`)).json<Thread>();
const touch = async (messageId: string, value: string, reason: string | null = null) => (await post(`${ME}api/avis`, { message: messageId, value, reason })).status;
const events = () => rows<{ data: string; turn_id: string | null }>("SELECT data, turn_id FROM event WHERE kind = 'avis' ORDER BY id");
const told = async () => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'avis' ORDER BY id")).map((a) => JSON.parse(a.data));
const unseen = async () => (await state()).alertes_unseen as number;
/** A turn that saves a made-up recipe and replies; returns the reply's id. */
async function reply(words: string, title?: string) {
  stubModel([...(title ? [ask(saveDraft("toolu_a", { title }))] : []), say(words)]);
  const sent = await send("made-up words");
  return (await thread()).messages.find((m) => m.turn === sent.turn && m.who === "chat")!.id;
}

describe("a thumb under the chat's latest reply", () => {
  it("the thread names the latest reply — never a fixed line — and what she thinks of it now; up, taken back, down: one event a touch", async () => {
    expect((await thread()).avis).toBeNull(); // only the welcome so far.
    const id = await reply("Made-up first sentence. Made-up second sentence! A made-up third one.", "Made-up tart to judge");
    expect((await thread()).avis).toEqual({ message: id, value: null });
    const before = await unseen();
    expect(await touch(id, "up")).toBe(200);
    expect((await thread()).avis).toEqual({ message: id, value: "up" });
    expect(await touch(id, "retiré")).toBe(200);
    expect((await thread()).avis).toEqual({ message: id, value: null });
    expect(await told()).toEqual([]); // a thumb up, or one taken back, tells him nothing
    expect(await unseen()).toBe(before);
    // Thumb down: ONE alerte at the touch — the reply's two sentences, the recipe of its turn.
    expect(await touch(id, "down")).toBe(200);
    expect((await thread()).avis).toEqual({ message: id, value: "down" });
    expect(await told()).toEqual([{ cause: "avis", message: id, reply: "Made-up first sentence. Made-up second sentence!", recipes: ["Made-up tart to judge"] }]);
    expect(await unseen()).toBe(before + 1);
    // Then a reason: one more for the SAME reply, naming the reply it completes — and still one thumb down in his count.
    expect(await touch(id, "down", "quantity")).toBe(200);
    expect((await told()).at(-1)).toEqual({ cause: "avis", completes: id, reason: "quantity", words: WORDS["avis.quantity"], reply: "Made-up first sentence. Made-up second sentence!", recipes: ["Made-up tart to judge"] });
    expect(await told()).toHaveLength(2);
    expect(await unseen()).toBe(before + 1);
    expect((await events()).map((e) => JSON.parse(e.data))).toEqual([
      { message: id, value: "up" }, { message: id, value: "retiré" }, { message: id, value: "down" }, { message: id, value: "down", reason: "quantity" },
    ]);
    expect(new Set((await events()).map((e) => e.turn_id)).size).toBe(1); // each tied to the reply's own turn: its recipe and its calls are a join away
  });

  it("the turn that follows is told: she touched « Ça ne va pas », her reason in her words, and the reply it was about", async () => {
    const stub = stubModel([say("Made up, and repaired.")]);
    await send(WORDS["avis.quantity"]);
    const context = (stub.sent[0]!.body.system as { text: string }[])[1]!.text;
    expect(context).toContain(`She touched « Ça ne va pas » on your last reply, and gave this reason: « ${WORDS["avis.quantity"]} ». That reply was: « Made-up first sentence. Made-up second sentence! A made-up third one. »`);
    // The reply to that turn is a new reply, not judged: the next turn is told nothing of it.
    const next = stubModel([say("Made up again.")]);
    await send("made-up words after");
    expect((next.sent[0]!.body.system as { text: string }[])[1]!.text).not.toContain("Ça ne va pas");
  });

  it("thumb down then « Fermer »: one alerte and no more; « Autre chose… »: no second alerte — the chat's fixed line, once, with no call; the next turn is told with no reason", async () => {
    const id = await reply("Made-up reply to close on.");
    const n = (await told()).length, seen = await unseen();
    expect(await touch(id, "down")).toBe(200); // …and she closes the rows: nothing more is sent
    expect(await told()).toHaveLength(n + 1);
    expect(await unseen()).toBe(seen + 1);
    stubModel([]);
    expect(await touch(id, "down", "other")).toBe(200);
    expect(await touch(id, "down", "other")).toBe(200);
    expect(await told()).toHaveLength(n + 1);
    expect(await unseen()).toBe(seen + 1);
    const all = await thread();
    expect(all.messages.filter((m) => m.fixed_id === "correct.ask" && m.text === WORDS["correct.ask"]).length).toBeGreaterThanOrEqual(1);
    expect(all.messages.at(-1)).toMatchObject({ who: "chat", fixed_id: "correct.ask" });
    expect(all.avis).toEqual({ message: id, value: "down" }); // the fixed line is no reply: the thumbs stay under the reply she judged
    const stub = stubModel([say("Made up.")]);
    await send("made-up: what is wrong, in her own words");
    const context = (stub.sent[0]!.body.system as { text: string }[])[1]!.text;
    expect(context).toContain("She touched « Ça ne va pas » on your last reply. That reply was: « Made-up reply to close on. »");
  });

  it("refuses what is not a thumb on a reply of the chat's: a fixed line, her own message, an unknown id, a made-up value or reason, a reason with a thumb up", async () => {
    const all = (await thread()).messages;
    const n = (await events()).length;
    const fixed = all.find((m) => m.fixed_id !== null)!.id, hers = all.find((m) => m.who === "elle")!.id, real = all.filter((m) => m.who === "chat" && m.fixed_id === null).at(-1)!.id;
    for (const id of [fixed, hers, newId()]) expect(await touch(id, "down")).toBe(404);
    expect(await touch(real, "made-up")).toBe(400);
    expect(await touch(real, "down", "made-up")).toBe(400);
    expect(await touch(real, "up", "quantity")).toBe(400);
    expect((await post(`${ME}api/avis`, "not an object")).status).toBe(400);
    expect(await events()).toHaveLength(n);
    void toolResult;
  });
});
