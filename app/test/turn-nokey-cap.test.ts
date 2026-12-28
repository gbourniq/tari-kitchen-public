// A Worker with no key (design/architecture.md §3, §4), and the daily cap in the app (§8): her message kept and answered
// at once with err.chat, no call made, an alerte naming why; once the key is there her kept message is taken first.
// One file, in this order: the day's spending below is left for the cap test, which comes last.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { WORDS } from "../src/words";
import { addHerKey, alertes, ended, noKey, rows, send } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

async function spent(micro: number, at: string | null) {
  await env.DB.prepare(`INSERT INTO model_call (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro,
    cost_micro, closed_at, at) VALUES (?, ?, 1, 'claude-opus-5-6', 'made-up', '[]', '[]', 0, ?, 'made-up', coalesce(?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`)
    .bind(newId(), newId(), micro, at).run();
}

describe("with no key on this version", () => {
  it("keeps her message, answers it at once with err.chat, opens no turn, raises one alerte « clé absente »", async () => {
    stubModel([]);
    const { messageId, turn } = await send("made-up words", undefined, noKey());
    expect(turn).toBeNull();
    expect(await rows("SELECT id FROM turn")).toHaveLength(0);
    expect(await rows("SELECT who, text FROM message WHERE id = ?", messageId)).toEqual([{ who: "elle", text: "made-up words" }]);
    expect(await rows("SELECT text, fixed_id FROM message WHERE who = 'chat'")).toEqual([{ text: WORDS["err.chat"], fixed_id: "err.chat" }]);
    const raised = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte'");
    expect(raised.map((a) => JSON.parse(a.data))).toEqual([{ cause: "clé absente", message: messageId }]);
  });

  it("once the key is there, the next turn takes her kept message first", async () => {
    const stub = stubModel([{ body: message([text("A made-up reply.")]) }]);
    const { messageId, turn } = await send("made-up words, later");
    const taken = await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", turn);
    expect(taken).toHaveLength(2);
    expect(taken.map((t) => t.message_id)).toContain(messageId);
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain("made-up words\\n");
  });
});

describe("the daily cap (§8)", () => {
  it("counts only today's spending: the day resets at 00:00 UTC", async () => {
    await spent(99_000_000, "2026-01-01T12:00:00.000Z");
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    expect(await ended((await send("made-up words")).turn)).toEqual({ status: "fait", error_kind: null });
  });

  it("counts a call still open at its reservation: with one that fills the day, no call is made — and once it closes at nothing, one is", async () => {
    const open = newId();
    await env.DB.prepare(`INSERT INTO model_call (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro)
      VALUES (?, ?, 1, 'claude-opus-5-6', 'made-up', '[]', '[]', ?)`).bind(open, newId(), Number(env.DAILY_CAP_MICRO) - 10_000).run();
    stubModel([]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "plafond du jour" });
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", turn)).toHaveLength(0);
    await env.DB.prepare("UPDATE model_call SET cost_micro = 0, closed_at = 'made-up' WHERE id = ?").bind(open).run();
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    expect(await ended((await send("made-up words again")).turn)).toEqual({ status: "fait", error_kind: null });
  });

  it("reached: no call is made, err.chat, an alerte « plafond du jour »", async () => {
    await spent(Number(env.DAILY_CAP_MICRO) - 10_000, null);
    stubModel([]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "plafond du jour" });
    expect(await alertes(turn)).toEqual([{ cause: "plafond du jour", passing: false }]);
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", turn)).toHaveLength(0);
  });
});
