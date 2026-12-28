// The guard (design/architecture.md §6, « A stuck or cut turn »): a turn « en cours » past 5 minutes is frozen as
// `coupé` by whoever reads it next — her page's read of the turn, the next message, his read of the state — and by nothing else (the
// watchdog alarm is withdrawn, v2.4); err.chat once, one alerte; never revived by a late write, never sent back to the
// model by itself. And the one clock of §8: no call starts with under 20 seconds of the turn left.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import { WORDS } from "../src/words";
import { ME, addHerKey, alertes, call, chatLines, ended, rows, send, turns } from "./helpers";
import { message, stubModel, text } from "./stub-model";
import { state } from "./wish-helpers";

beforeAll(() => addHerKey());

async function turnStarted(minutesAgo: number) {
  const id = newId();
  await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?))")
    .bind(id, `-${minutesAgo} minutes`).run();
  return id;
}

describe("a turn past 5 minutes", () => {
  it("is frozen as coupé by her page's next read of it: err.chat once, one alerte, a passing failure", async () => {
    const id = await turnStarted(6);
    const read = await (await call(`${ME}api/turn/${id}`)).json();
    expect(read).toEqual({ status: "coupé" });
    expect(await chatLines(id)).toEqual([{ fixed_id: "err.chat", text: WORDS["err.chat"] }]);
    await call(`${ME}api/turn/${id}`);
    await call(`${ME}api/thread`);
    expect(await chatLines(id)).toHaveLength(1);
    expect(await alertes(id)).toEqual([{ cause: "cut", passing: true }]);
  });

  it("is frozen by his read of the site's state, which then counts no turn running; /health freezes nothing", async () => {
    const id = await turnStarted(7);
    expect((await call("/health")).status).toBe(200);
    expect(await ended(id)).toMatchObject({ status: "en cours" });
    expect((await state()).turns_running).toBe(0);
    expect(await ended(id)).toEqual({ status: "coupé", error_kind: "cut" });
  });

  it("with under 20 seconds left no call is made: the turn fails in passing, with « Réessayer »", async () => {
    const [id, messageId] = [newId(), newId()];
    await env.DB.batch([
      env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'made-up words, late')").bind(messageId),
      env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-285 seconds'))").bind(id),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(id, messageId),
    ]);
    stubModel([]);
    await turns().run(id);
    await turns().idle();
    expect(await ended(id)).toEqual({ status: "échoué", error_kind: "timeout" });
    expect(await alertes(id)).toEqual([{ cause: "timeout", passing: true }]);
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", id)).toHaveLength(0);
    const thread = await (await call(`${ME}api/thread`)).json<{ messages: { retry: string | null }[] }>();
    expect(thread.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: id });
    await data.openTurn(env, { why: "retry", of: id }).then((t) => data.endTurn(env, t!, "échoué", "a test's", false)); // so the next test's turn may open
  });

  it("is frozen by the next message, whose own turn then runs", async () => {
    const id = await turnStarted(9);
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    const { turn } = await send("made-up words");
    expect(await ended(id)).toEqual({ status: "coupé", error_kind: "cut" });
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
  });

  it("is never revived by a late write, and the triggers refuse a backward move", async () => {
    const id = await turnStarted(6);
    await data.freezeStuckTurns(env);
    expect(await data.endRun(env, id, "a late made-up reply")).toEqual({ status: "gone", next: null }); // and it opens no next turn
    expect(await ended(id)).toEqual({ status: "coupé", error_kind: "cut" });
    expect((await chatLines(id)).map((l) => l.fixed_id)).toEqual(["err.chat"]);
    await expect(env.DB.prepare("UPDATE turn SET status = 'fait' WHERE id = ?").bind(id).run()).rejects.toThrow(/forward_only/);
  });

  it("is left running within its 5 minutes", async () => {
    const id = await turnStarted(2);
    await call(`${ME}api/turn/${id}`);
    expect(await ended(id)).toEqual({ status: "en cours", error_kind: null });
    await data.endTurn(env, id, "échoué", "a test's", false); // so this file's next turn may open
  });
});

describe("one turn at a time", () => {
  it("a turn handed over while the object still holds the last one waits its turn, and is answered", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    stubModel([{ body: message([text("A late made-up reply.")]), wait: gate }, { body: message([text("A made-up reply.")]) }]);
    const post = (text: string) => call(`${ME}api/message`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: newId(), text, photo_ids: [] }),
    }).then((r) => r.json<{ turn: string }>());
    const first = await post("made-up words");
    // The first turn has ended in the database while its call still runs in the object.
    await data.endTurn(env, first.turn, "échoué", "a test's", false);
    const second = await post("more made-up words");
    expect(second.turn).not.toBe(first.turn);
    release();
    await turns().idle();
    expect(await ended(second.turn)).toEqual({ status: "fait", error_kind: null });
    expect((await chatLines(second.turn)).map((l) => l.text)).toEqual(["A made-up reply."]);
    expect((await chatLines(first.turn)).map((l) => l.fixed_id)).toEqual(["err.chat"]);
  });

  it("a message sent while a turn runs opens no second turn beside it: the turn ends `fait`, and a new turn, opened with that end, answers it (v2.86, M1)", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    // One run a turn: the second message is answered by a turn of its own, opened in the batch that ends the first.
    stubModel([{ body: message([text("A made-up reply.")]), wait: gate }, { body: message([text("A second made-up reply.")]) }]);
    const first = await (await call(`${ME}api/message`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: newId(), text: "made-up words", photo_ids: [] }),
    })).json<{ turn: string }>();
    const second = await (await call(`${ME}api/message`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: newId(), text: "a second made-up message", photo_ids: [] }),
    })).json<{ turn: string }>();
    expect(second.turn).toBe(first.turn);
    expect(await rows("SELECT id FROM turn WHERE status = 'en cours'")).toHaveLength(1);
    expect(await data.openTurn(env)).toBeNull();
    await expect(env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', 'x')").bind(newId()).run())
      .rejects.toThrow(/UNIQUE/);

    release();
    await turns().idle();
    expect(await ended(first.turn)).toEqual({ status: "fait", error_kind: null });
    expect((await chatLines(first.turn)).map((l) => l.text)).toEqual(["A made-up reply."]);
    expect(await rows("SELECT run FROM model_call WHERE turn_id = ? ORDER BY n", first.turn)).toEqual([{ run: 1 }]);
    const [next] = await rows<{ id: string; status: string }>("SELECT id, status FROM turn ORDER BY started_at DESC, rowid DESC LIMIT 1");
    expect(next!.id).not.toBe(first.turn);
    expect(next!.status).toBe("fait");
    expect((await chatLines(next!.id)).map((l) => l.text)).toEqual(["A second made-up reply."]);
    expect(await rows("SELECT run FROM model_call WHERE turn_id = ? ORDER BY n", next!.id)).toEqual([{ run: 1 }]);
    // Each turn took its own message, and no other; never more than one turn at a time, and none left running.
    expect(await rows("SELECT m.text FROM turn_input i JOIN message m ON m.id = i.message_id WHERE i.turn_id = ?", next!.id)).toEqual([{ text: "a second made-up message" }]);
    expect(await rows("SELECT m.text FROM turn_input i JOIN message m ON m.id = i.message_id WHERE i.turn_id = ?", first.turn)).toEqual([{ text: "made-up words" }]);
    expect(await rows("SELECT id FROM turn WHERE status = 'en cours'")).toHaveLength(0);
  });
});
