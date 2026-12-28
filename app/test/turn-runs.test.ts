// The turn object complete (design/architecture.md §6, §8; design/decisions.md): the stops, a message with nothing to
// answer, « Réessayer » and its route, a message kept after a limit and answered first once the chat works. The
// follow-up run is in turn-guard.test.ts and replay.test.ts; an opening an hour later in turn-opening.test.ts. Every
// word and reply is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { reservationMicro } from "../src/model";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, alertes, call, chatLines, ended, fakeJpeg, post, putPhoto, rows, send, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });
const thread = async () => (await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null; retry: string | null; text: string }[] }>()).messages;
const retryTap = (turn: string | null) => call(`${ME}api/turn/${turn}/retry`, { method: "POST" });

describe("the stops (§8)", () => {
  it("max_tokens: the output discarded whole — its text never shown, its tool never run — no second attempt, no button", async () => {
    stubModel([{ body: message([text("A made-up cut sent"), saveDraft("toolu_cut", { title: "Made-up never saved" })], "max_tokens") }]);
    const { turn } = await send("made-up long words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "stop max_tokens" });
    expect(await chatLines(turn)).toEqual([{ text: WORDS["err.chat"], fixed_id: "err.chat" }]);
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(0);
    expect(await rows("SELECT stop_reason, cost_micro > 0 AS paid FROM model_call WHERE turn_id = ?", turn)).toEqual([{ stop_reason: "max_tokens", paid: 1 }]);
    expect(await alertes(turn)).toEqual([{ cause: "stop max_tokens", passing: false }]);
    expect((await thread()).at(-1)).toMatchObject({ fixed_id: "err.chat", retry: null });
  });

  it.each([
    ["pause_turn", [text("made up")], "stop pause_turn"],
    ["model_context_window_exceeded", [text("made up")], "stop model_context_window_exceeded"],
    ["a_stop_not_named", [text("made up")], "stop a_stop_not_named"],
    ["end_turn", [], "empty reply"],
  ])("%s: échoué, no button, the alerte naming it, the saved card kept", async (stop, content, kind) => {
    stubModel([{ body: message([saveDraft("toolu_kept", { title: "Made-up kept recipe" })], "tool_use") }, { body: message(content, stop) }]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: kind });
    expect(await alertes(turn)).toEqual([{ cause: kind, passing: false }]);
    expect((await thread()).at(-1)).toMatchObject({ fixed_id: "err.chat", retry: null });
    expect(await rows("SELECT kind, state FROM card WHERE turn_id = ?", turn)).toEqual([{ kind: "recette", state: "ouverte" }]);
    expect((await retryTap(turn)).status).toBe(409);
  });

  it("reserves each call at the cache-write price, the image by its formula", async () => {
    stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words", fakeJpeg(2048, 1536, [JFIF]));
    const [row] = await rows<{ reserved_micro: number }>("SELECT reserved_micro FROM model_call WHERE turn_id = ?", turn);
    expect(row!.reserved_micro).toBeGreaterThan(reservationMicro(0, [{ width: 2048, height: 1536 }], 8000));
    // The instructions and the tools are most of it: a little over 40,000 bytes since her memories and the photos' order.
    expect(row!.reserved_micro).toBeLessThan(reservationMicro(45_000, [{ width: 2048, height: 1536 }], 8000));
  });
});

describe("a message with nothing to answer (§6)", () => {
  it("opens no turn and makes no call; err.photo.kind once; her next message's turn takes both; the thread reads [photo not readable]", async () => {
    stubModel([]);
    const [messageId, photoId] = [newId(), newId()];
    await putPhoto(photoId, messageId, new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]), "original", "image/heic");
    for (let i = 0; i < 2; i++) expect(await (await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [photoId] })).json()).toEqual({ stored: true, turn: null });
    expect(await rows("SELECT 1 FROM turn_input WHERE message_id = ?", messageId)).toHaveLength(0);
    expect((await rows<{ fixed_id: string }>("SELECT fixed_id FROM message WHERE who = 'chat' AND fixed_id = 'err.photo.kind'")).length).toBe(1);

    const stub = stubModel([say("A made-up reply.")]);
    const next = await send("made-up words after the photo");
    expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", next.turn)).map((r) => r.message_id).sort())
      .toEqual([messageId, next.messageId].sort());
    const said = JSON.stringify(stub.sent[0]!.body.messages);
    expect(said).toContain("elle: [photo not readable]");
    expect(said).not.toContain(photoId);
    expect(said).not.toContain("sent with her new messages"); // no image of hers this turn: an original is never one
  });
});

describe("« Réessayer » (§6, « Each tap »)", () => {
  it("after a passing failure: one new turn on the same messages, retry_of the failed one; the button then hides; a second tap is an event only", async () => {
    stubModel([apiError(529, "overloaded_error", "made up"), apiError(529, "overloaded_error", "made up"), apiError(529, "overloaded_error", "made up")]);
    const failed = await send("made-up words to retry");
    expect((await thread()).at(-1)).toMatchObject({ fixed_id: "err.chat", retry: failed.turn });

    const stub = stubModel([say("A made-up reply, at last.")]);
    const { turn } = await (await retryTap(failed.turn)).json<{ turn: string }>();
    await turns().idle();
    expect(await rows("SELECT retry_of, status FROM turn WHERE id = ?", turn)).toEqual([{ retry_of: failed.turn, status: "fait" }]);
    expect(await rows("SELECT message_id FROM turn_input WHERE turn_id = ?", turn)).toEqual([{ message_id: failed.messageId }]);
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toMatch(/Her new messages, to answer now:.*made-up words to retry/s);
    expect((await thread()).filter((m) => m.retry)).toEqual([]);

    const again = await retryTap(failed.turn);
    expect(await again.json()).toEqual({ turn });
    await turns().idle();
    expect(await rows("SELECT 1 FROM turn WHERE retry_of = ?", failed.turn)).toHaveLength(1);
    const taps = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'tap' AND json_extract(data, '$.turn') = ? ORDER BY id", failed.turn);
    expect(taps.map((t) => JSON.parse(t.data))).toEqual([{ tap: "retry", turn: failed.turn }, { tap: "retry", turn: failed.turn, again: true }]);
  });

  it("a failed turn never goes back to the model by itself: a read of the turn, of the thread, an opening — no call", async () => {
    stubModel([apiError(500, "api_error", "made up"), apiError(500, "api_error", "made up"), apiError(500, "api_error", "made up")]);
    const failed = await send("made-up words");
    stubModel([]);
    await call(`${ME}api/turn/${failed.turn}`);
    await call(`${ME}api/thread`);
    await post(`${ME}api/event`, { kind: "appareil", data: {} });
    await turns().idle();
    expect(await rows("SELECT 1 FROM turn WHERE retry_of = ?", failed.turn)).toHaveLength(0);
    // And once a later turn exists, the old button is refused.
    stubModel([say("A made-up reply.")]);
    await send("made-up later words");
    expect((await retryTap(failed.turn)).status).toBe(409);
  });

  it("when she writes again instead of tapping: her message's turn takes the failed turn's message too, and its photo goes as an image (v2.4)", async () => {
    stubModel([apiError(529, "overloaded_error", "made up"), apiError(529, "overloaded_error", "made up"), apiError(529, "overloaded_error", "made up")]);
    const failed = await send("made-up recipe words", fakeJpeg(640, 480, [JFIF]));
    expect(await ended(failed.turn)).toEqual({ status: "échoué", error_kind: "overloaded" });
    const stub = stubModel([say("A made-up reply to both.")]);
    const next = await send("made-up: did you see my photo");
    expect(await rows("SELECT retry_of, status FROM turn WHERE id = ?", next.turn)).toEqual([{ retry_of: failed.turn, status: "fait" }]);
    expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", next.turn)).map((r) => r.message_id).sort())
      .toEqual([failed.messageId, next.messageId].sort());
    // The photo no model ever saw is sent as an image, named by its id, with her new messages.
    const content = stub.sent[0]!.body.messages[0].content as { type: string }[];
    expect(content.filter((b) => b.type === "image")).toHaveLength(1);
    expect(JSON.stringify(content)).toContain(`Photo ${failed.photoIds[0]}, sent with her new messages:`);
    expect(JSON.stringify(content)).toMatch(/Her new messages, to answer now:.*made-up recipe words.*did you see my photo/s);
    expect((await thread()).filter((m) => m.retry)).toEqual([]);
    expect((await retryTap(failed.turn)).status).toBe(409);
    // Answered now: her following message takes nothing old.
    stubModel([say("A made-up reply.")]);
    const after = await send("made-up words after that");
    expect(await rows("SELECT message_id FROM turn_input WHERE turn_id = ?", after.turn)).toEqual([{ message_id: after.messageId }]);
  });

  it("an unknown turn, or an id of another shape: 404", async () => {
    expect((await retryTap(newId())).status).toBe(404);
    expect((await retryTap("not-an-id")).status).toBe(404);
  });
});

describe("a photo no recipe holds yet is shown again for her next three turns (§8, v2.21 and v2.24)", () => {
  type Block = { type: string; text?: string };
  /** Whether a request shows this photo again, under the label of a photo sent before. Other tests' photos may be there too. */
  const carried = (sent: { body: Record<string, any> }, photoId: string) =>
    labels(sent).includes(`Photo ${photoId}, sent before and not yet in a recipe, shown to you once more:`);
  const labels = (sent: { body: Record<string, any> }) => (sent.body.messages[0].content as Block[]).flatMap((b) => (b.type === "text" && b.text!.startsWith("Photo ") ? [b.text!] : []));

  it("a page the chat asks about with nothing saved goes again with each of her next three turns, labelled as sent before — not with the fourth", async () => {
    stubModel([say("A made-up question: which one?")]);
    const page = await send("", fakeJpeg(800, 600, [JFIF]));
    const next = stubModel([say("A made-up reply.")]);
    await send("made-up: the first one");
    expect(carried(next.sent[0]!, page.photoIds[0]!)).toBe(true);
    // Its image is one of the call's, and so of its reservation, like any other.
    const [call] = await rows<{ photo_ids: string }>("SELECT photo_ids FROM model_call ORDER BY at DESC, n DESC LIMIT 1");
    expect(JSON.parse(call!.photo_ids)).toContain(page.photoIds[0]);
    expect((next.sent[0]!.body.messages[0].content as Block[]).filter((b) => b.type === "image")).toHaveLength(JSON.parse(call!.photo_ids).length);
    // Her second and third turns after it: still shown. The fourth: no longer.
    for (const shown of [true, true, false]) {
      const after = stubModel([say("A made-up reply.")]);
      await send("made-up words after that");
      expect(carried(after.sent[0]!, page.photoIds[0]!)).toBe(shown);
    }
  });

  it("placed in a recipe at her second turn, it is not sent at the third", async () => {
    stubModel([say("A made-up question: which one?")]);
    const page = await send("", fakeJpeg(804, 600, [JFIF]));
    stubModel([say("A made-up reply to something else.")]);
    await send("made-up: wait, someone is at the door");
    const second = stubModel([{ body: message([saveDraft("toolu_pl", { title: "Made-up placed", photos: [{ id: page.photoIds[0], kind: "recette papier" }] })], "tool_use") }, say("Made up.")]);
    await send("made-up: it is a new one");
    expect(carried(second.sent[0]!, page.photoIds[0]!)).toBe(true);
    const third = stubModel([say("A made-up reply.")]);
    await send("made-up words after it was placed");
    expect(carried(third.sent[0]!, page.photoIds[0]!)).toBe(false);
  });

  it("with her new photo: the carried one first, each under its own label", async () => {
    stubModel([say("A made-up question.")]);
    const page = await send("", fakeJpeg(801, 600, [JFIF]));
    const next = stubModel([say("A made-up reply.")]);
    const mine = await send("made-up: and this one", fakeJpeg(802, 600, [JFIF]));
    // The carried ones first, oldest first; her new photo last, under its own label.
    expect(labels(next.sent[0]!).slice(-2)).toEqual([
      `Photo ${page.photoIds[0]}, sent before and not yet in a recipe, shown to you once more:`,
      `Photo ${mine.photoIds[0]}, sent with her new messages:`,
    ]);
  });

  it("a photo a recipe holds, and a photo kept as an original, are never sent again", async () => {
    const [messageId, photoId, originalId] = [newId(), newId(), newId()];
    await putPhoto(photoId, messageId, fakeJpeg(803, 600, [JFIF]));
    await putPhoto(originalId, messageId, new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]), "original", "image/heic");
    stubModel([{ body: message([saveDraft("toolu_h", { title: "Made-up held", photos: [{ id: photoId, kind: "plat" }] })], "tool_use") }, say("Made up.")]);
    await post(`${ME}api/message`, { id: messageId, text: "made-up words with two photos", photo_ids: [photoId, originalId] });
    await turns().idle();
    const next = stubModel([say("A made-up reply.")]);
    await send("made-up words after the save");
    expect(carried(next.sent[0]!, photoId)).toBe(false);
    expect(JSON.stringify(labels(next.sent[0]!))).not.toContain(originalId);
  });
});

describe("a connection cut (§8)", () => {
  it("may still be charged: the call is closed at its worst case, its reservation, and is not tried again", async () => {
    const cut = Promise.reject(new Error("made-up connection cut"));
    cut.catch(() => {});
    stubModel([{ body: null, wait: cut }]);
    const { turn } = await send("made-up words, cut on the way");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "network" });
    expect(await rows("SELECT error_kind, reserved_micro > 0 AS reserved, cost_micro = reserved_micro AS worst FROM model_call WHERE turn_id = ?", turn))
      .toEqual([{ error_kind: "network", reserved: 1, worst: 1 }]);
    // Answered at her next message, so the tests below start from a turn that ended well.
    stubModel([say("A made-up reply.")]);
    await send("made-up words after the cut");
  });
});

describe("a message kept after a limit (§6, the failures' table)", () => {
  it("is answered first at her next message once the chat works: the new turn takes both, and is told what was saved", async () => {
    // The workspace's limit is met mid-turn: call 1 saved a draft, call 2 is refused, never retried.
    stubModel([
      { body: message([saveDraft("toolu_limit", { title: "Made-up kept at the limit" })], "tool_use") },
      apiError(400, "invalid_request_error", "You have reached your specified workspace API usage limits."),
    ]);
    const kept = await send("made-up words at the limit");
    expect(await ended(kept.turn)).toEqual({ status: "échoué", error_kind: "workspace_limit" });
    expect((await thread()).at(-1)).toMatchObject({ fixed_id: "err.chat", retry: null });
    expect((await retryTap(kept.turn)).status).toBe(409); // no « Réessayer » after a limit, within the hour

    const stub = stubModel([say("A made-up reply to both.")]);
    const next = await send("made-up words once it works");
    expect(await rows("SELECT retry_of, status FROM turn WHERE id = ?", next.turn)).toEqual([{ retry_of: kept.turn, status: "fait" }]);
    expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", next.turn)).map((r) => r.message_id).sort())
      .toEqual([kept.messageId, next.messageId].sort());
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toMatch(/Her new messages, to answer now:.*made-up words at the limit.*made-up words once it works/s);
    expect(stub.sent[0]!.body.system[1].text).toContain("Made-up kept at the limit, saved by save_draft");
    // Answered now: her following message takes nothing old.
    stubModel([say("A made-up reply.")]);
    const after = await send("made-up words after");
    expect(await rows("SELECT message_id FROM turn_input WHERE turn_id = ?", after.turn)).toEqual([{ message_id: after.messageId }]);
    expect(await rows("SELECT retry_of FROM turn WHERE id = ?", after.turn)).toEqual([{ retry_of: null }]);
  });

  it("an opening never opens a turn (v2.3, gap 17)", async () => {
    stubModel([]);
    expect(await (await post(`${ME}api/event`, { kind: "appareil", data: {} })).json()).toEqual({ stored: true });
    await turns().idle();
  });
});
