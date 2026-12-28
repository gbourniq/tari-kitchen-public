// The health address (design/architecture.md §3, §4; design/decisions.md, v2.204): four fields for whoever asks, the same bytes whatever
// happens in the kitchen, and nothing written; the site's whole state under his key alone; and a Worker with no key.

import { env } from "cloudflare:workers";
import { expect, describe, it } from "vitest";
import { addEvent } from "../src/data";
import { newId } from "../src/ids";
import { anon, call, ended, noKey, rows } from "./helpers";
import { HIS_KEY, addHisKey, runner, state } from "./wish-helpers";

const PUBLIC = ["env", "commit", "schema", "db"];
const HIS = ["env", "commit", "schema", "last_export", "key", "door", "channel", "turns_running", "alertes_unseen", "db"];
const COMMIT = "0000000000000000000000000000000000000000";
/** The turn « en cours », started so many minutes ago: one at a time, the one before it ended first. */
async function turnRunning(minutesAgo: number) {
  const id = newId();
  await env.DB.prepare("UPDATE turn SET status = 'fait', ms = 0 WHERE status = 'en cours'").run();
  await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?))").bind(id, `-${minutesAgo} minutes`).run();
  return id;
}

describe("GET /health", () => {
  it("shows its four fields and no other, with a key or none on this version", async () => {
    for (const e of [env, noKey()]) {
      const res = await call("/health", undefined, e);
      expect([res.status, res.headers.get("x-robots-tag"), res.headers.get("cache-control")]).toEqual([200, "noindex, nofollow", "no-store"]);
      expect(await res.text()).toBe(JSON.stringify({ env: "live", commit: COMMIT, schema: 10, db: "ok" }));
    }
  });

  it("the same bytes with a turn running, one past its time and an alerte unseen; and it writes no row anywhere", async () => {
    const plain = await (await anon("/health")).text();
    const running = await turnRunning(1);
    expect(await (await anon("/health")).text()).toBe(plain);
    const stuck = await turnRunning(9);
    await addEvent(env, "alerte", { cause: "a test's" });
    const tables = (await rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\'")).map((r) => r.name);
    const all = async () => JSON.stringify(await Promise.all(tables.map((t) => rows(`SELECT * FROM "${t}"`))));
    const before = await all();
    for (let i = 0; i < 3; i++) expect(await (await anon("/health")).text()).toBe(plain);
    expect(await all()).toBe(before);
    expect([(await ended(running)).status, await ended(stuck)]).toEqual(["fait", { status: "en cours", error_kind: null }]);
  });

  it("answers 503 with the same fields and db: erreur when the database cannot be read", async () => {
    const fail = () => {
      throw new Error("no database");
    };
    const res = await call("/health", undefined, { ...env, DB: { prepare: fail, batch: fail } as unknown as D1Database });
    expect(res.status).toBe(503);
    const body = await res.json<Record<string, unknown>>();
    expect(Object.keys(body)).toEqual(PUBLIC);
    expect([body.schema, body.db]).toEqual([null, "erreur"]);
  });
});

describe("GET /o/<his key>/sante", () => {
  it("the whole state, never cached: what this version holds as present or absent, never a character of a secret", async () => {
    await addHisKey();
    const res = await runner("sante", env, { method: "GET" });
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "private, no-store"]);
    const text = await res.text(), body = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(HIS);
    expect(body).toMatchObject({ env: "live", commit: COMMIT, schema: 10, last_export: null, key: "present", door: "present", channel: "absent", db: "ok" });
    for (const secret of [env.ANTHROPIC_API_KEY, env.HER_CODE!, HIS_KEY]) expect(text).not.toContain(secret);
    expect(await state(noKey())).toMatchObject({ key: "absent" });
  });

  it("a turn past its time is frozen, then the turns running are counted", async () => {
    const young = await turnRunning(1);
    expect([(await state()).turns_running, (await ended(young)).status]).toEqual([1, "en cours"]);
    const stuck = await turnRunning(9);
    expect([(await state()).turns_running, (await ended(stuck)).status]).toEqual([0, "coupé"]);
  });

  it("counts the alertes since the last « alertes lues »", async () => {
    await addEvent(env, "alerte", { cause: "a test's" });
    await addEvent(env, "alertes lues", { count: 1 });
    await addEvent(env, "alerte", { cause: "a test's" });
    await addEvent(env, "alerte", { cause: "a test's" });
    expect((await state()).alertes_unseen).toBe(2);
  });

  it("a wrong key, no key, another method, a longer address: 404, and no turn frozen", async () => {
    await addHisKey();
    const stuck = await turnRunning(9);
    for (const res of [await runner("sante", env, {}, "x".repeat(43)), await runner("sante", env, {}, ""), await runner("sante", env), await runner("sante/more", env, {})]) expect(res.status).toBe(404);
    expect((await ended(stuck)).status).toBe("en cours");
  });
});
