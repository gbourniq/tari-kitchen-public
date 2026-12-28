// Her thread's answer is never torn: a turn that ends WHILE the answer is being read leaves an answer
// that either holds its reply or names the turn — never neither, which left her page with no reply and nothing asking.
// The turn is ended between two reads of the route by a database that runs a hook at a chosen read. Every word is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import { ME, addHerKey, call, post, turns } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(async () => { await addHerKey(); });

type Answer = { turn: string | null; messages: { who: string; text: string; turn: string | null }[] };
/** The same database, with `hook` run once: right after the read `at` names has answered. */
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
        if (at === "messages" && statements.some((s) => (sqlOf.get(s) ?? "").includes("json_each(m.photo_ids)"))) await once();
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

describe("a turn that ends while her thread is being read", () => {
  for (const at of ["running turn", "messages"] as const) {
    it(`ended right after the read of the ${at}: the answer holds the reply or names the turn — never neither — and her page's next two questions mend it`, async () => {
      const mine = await running(`made-up words, ended after the ${at}`);
      const reply = `A made-up reply, written as the ${at} had just been read.`;
      const torn = await read(tearing(at, () => data.endRun(env, mine.turn, reply)));
      const holds = torn.messages.some((m) => m.who === "chat" && m.text === reply);
      expect([at, holds || torn.turn === mine.turn]).toEqual([at, true]);
      expect(torn.turn).toBe(mine.turn); // read first: the turn is named, whichever read the end fell after
      // What her page does with a named turn: it asks about it, is told it has ended, and reads again.
      expect(await state(mine.turn)).toBe("fait");
      const mended = await read();
      expect([mended.turn, mended.messages.some((m) => m.who === "chat" && m.text === reply)]).toEqual([null, true]);
      await mine.release();
    });
  }

  it("with the hand-over (M1): X ends and Y opens between the reads — the answer names X and holds its reply; asked about X, her page is told it ended; its next read names Y", async () => {
    const mine = await running("made-up first words");
    // A second message of hers arrives while X runs: it waits, and X's end opens Y for it.
    await post(`${ME}api/message`, { id: newId(), text: "made-up second words, sent during the answer", photo_ids: [] });
    const reply = "A made-up reply to the first.";
    let next: string | null = null;
    const torn = await read(tearing("running turn", async () => { next = (await data.endRun(env, mine.turn, reply)).next; }));
    expect(next).toBeTruthy();
    expect([torn.turn, torn.messages.some((m) => m.who === "chat" && m.text === reply)]).toEqual([mine.turn, true]);
    expect(await state(mine.turn)).toBe("fait");
    expect((await read()).turn).toBe(next);
    // Y is ended here by hand: the stand-in has no second answer, and the held one is let go to nothing.
    await data.endRun(env, next!, "A made-up reply to the second.");
    await mine.release();
    expect((await read()).turn).toBeNull();
  });
});
