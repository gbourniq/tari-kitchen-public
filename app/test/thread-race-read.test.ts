// Her thread's answer, read while a turn ends in the ways thread-race.test.ts leaves out: a turn that FAILS or is CUT between two reads of the route, the hand-over falling after her
// messages were read, and a turn OPENED after the running turn was read. What her page's last resort waits for — a
// line of the chat's carrying the turn's id — is there after every kind of end. Every word is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import { ME, addHerKey, call, post, turns } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(async () => { await addHerKey(); });

type Line = { who: string; text: string; turn: string | null; fixed_id: string | null };
type Answer = { turn: string | null; messages: Line[] };
/** The same database, with `hook` run once: right after the read `at` names has answered (as thread-race.test.ts). */
function tearing(at: "running turn" | "messages", hook: () => Promise<unknown>): Env {
  const sqlOf = new WeakMap<object, string>();
  let done = false;
  const once = async () => { if (!done) { done = true; await hook(); } };
  const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => { const s = new Proxy(statement, {
    get(target, key) {
      const value = Reflect.get(target, key) as unknown;
      if (key === "bind") return (...values: unknown[]) => wrap(target.bind(...values), sql);
      if (key === "first" && at === "running turn" && sql === "SELECT id FROM turn WHERE status = 'en cours'") return async (...a: unknown[]) => { const out = await (target.first as (...x: unknown[]) => Promise<unknown>)(...a); await once(); return out; };
      return typeof value === "function" ? value.bind(target) : value;
    },
  }); sqlOf.set(s, sql); return s; }; // a statement keeps its words once its values are bound: her thread's read binds two
  const DB = new Proxy(env.DB, {
    get(target, key) {
      if (key === "prepare") return (sql: string) => wrap(target.prepare(sql), sql);
      if (key === "batch") return async (statements: D1PreparedStatement[]) => {
        const out = await target.batch(statements);
        if (at === "messages" && statements.some((s) => (sqlOf.get(s) ?? "").startsWith("SELECT m.id, m.who, m.text, m.fixed_id"))) await once();
        return out;
      };
      const value = Reflect.get(target, key) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { ...env, DB } as Env;
}
/** A message of hers whose answer is held back: its turn is running. */
async function running(words: string) {
  let release = () => {};
  const stub = stubModel([{ body: message([text("A made-up answer that comes too late.")]), wait: new Promise<void>((resolve) => (release = resolve)) }]);
  const res = await post(`${ME}api/message`, { id: newId(), text: words, photo_ids: [] });
  const turn = (await res.json<{ turn: string }>()).turn;
  expect(turn).toBeTruthy();
  for (let i = 0; i < 150 && stub.sent.length < 1; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return { turn, release: async () => { release(); await turns().idle(); } };
}
const read = async (withEnv: Env = env) => (await call(`${ME}api/thread`, undefined, withEnv)).json<Answer>();
const state = async (turn: string) => (await (await call(`${ME}api/turn/${turn}`)).json<{ status: string }>()).status;
/** What her page's last resort looks for before it lets a turn go: a line of the chat's in that turn. */
const lineOf = (answer: Answer, turn: string) => answer.messages.find((m) => m.who === "chat" && m.turn === turn);

describe("a turn that fails or is cut while her thread is being read", () => {
  for (const [status, kind] of [["échoué", "overloaded"], ["coupé", "cut"]] as const) {
    for (const at of ["running turn", "messages"] as const) {
      it(`${status} right after the read of the ${at}: the answer names the turn — never neither — and the next read holds its line, in that turn`, async () => {
        const mine = await running(`made-up words, ${status} after the ${at}`);
        const torn = await read(tearing(at, () => data.endTurn(env, mine.turn, status, kind, true)));
        expect([at, torn.turn]).toEqual([at, mine.turn]);
        // Ended after the running turn was read and before her messages were: its line is in this very answer.
        if (at === "running turn") expect(lineOf(torn, mine.turn)?.fixed_id).toBe("err.chat");
        expect(await state(mine.turn)).toBe(status);
        const mended = await read();
        expect([mended.turn, lineOf(mended, mine.turn)?.fixed_id]).toEqual([null, "err.chat"]);
        // The held answer comes too late: it writes nothing, and no turn is left running.
        await mine.release();
        const after = await read();
        expect([after.turn, after.messages.filter((m) => m.who === "chat" && m.turn === mine.turn).length]).toEqual([null, 1]);
      });
    }
  }
});

describe("the hand-over (M1) and an opening, falling after her messages were read", () => {
  it("X ends and Y opens after her messages were read: the answer names X without its reply; asked about X her page is told it ended; the next read names Y and holds X's reply", async () => {
    const mine = await running("made-up first words, read late");
    await post(`${ME}api/message`, { id: newId(), text: "made-up second words, sent during the answer", photo_ids: [] });
    const reply = "A made-up reply to the first, written after her messages were read.";
    let next: string | null = null;
    const torn = await read(tearing("messages", async () => { next = (await data.endRun(env, mine.turn, reply)).next; }));
    expect(next).toBeTruthy();
    expect([torn.turn, lineOf(torn, mine.turn)]).toEqual([mine.turn, undefined]);
    expect(await state(mine.turn)).toBe("fait");
    const mended = await read();
    expect([mended.turn, lineOf(mended, mine.turn)?.text]).toEqual([next, reply]);
    await data.endRun(env, next!, "A made-up reply to the second.");
    await mine.release();
    const after = await read();
    expect([after.turn, lineOf(after, next!)?.text]).toEqual([null, "A made-up reply to the second."]);
  });

  it("a turn opened after the running turn was read is NOT named by that answer, though her message is in it: only the opening's own answer, or the next read, names it", async () => {
    stubModel([{ body: message([text("A made-up reply to words sent during a read.")]) }]);
    const words = "made-up words, sent while her thread was being read";
    let opened: string | null = null;
    const torn = await read(tearing("running turn", async () => {
      opened = (await (await post(`${ME}api/message`, { id: newId(), text: words, photo_ids: [] })).json<{ turn: string | null }>()).turn;
    }));
    expect(opened).toBeTruthy();
    expect([torn.turn, torn.messages.some((m) => m.who === "elle" && m.text === words)]).toEqual([null, true]);
    await turns().idle();
    const after = await read();
    expect([after.turn, lineOf(after, opened!)?.text]).toEqual([null, "A made-up reply to words sent during a read."]);
  });
});
