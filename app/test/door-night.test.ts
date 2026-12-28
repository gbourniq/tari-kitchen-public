// The night and the door's counts (design/decisions.md): what is past is deleted before the export, what
// is still counted is kept, a fault there is said and costs the night nothing, and no print is in any night's export.
// Each night is run by the Worker's own cron handler. Every print, link and date here is made up.

import { env } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vitest";
import type { Manifest } from "../src/export";
import worker from "../src/index";
import { rows } from "./helpers";

const cron = (at: string, e: Env = env) => worker.scheduled({ scheduledTime: Date.parse(at), cron: "0 2 * * *", noRetry() {} } as unknown as ScheduledController, e);
const manifestOf = async (night: string) => JSON.parse(await (await env.FILES.get(`exports/${night}/manifest.json`))!.text()) as Manifest;
const print = (n: number) => String(n).repeat(64);
const add = {
  comptage: (id: string, kind: string, who: string, day: string) => env.DB.prepare("INSERT INTO comptage (id, kind, who, day, at) VALUES (?, ?, ?, ?, 'made up')").bind(id, kind, who, day),
  adresse: (who: string, day: string) => env.DB.prepare("INSERT INTO adresse (who, session_id, day) VALUES (?, 'made-up-session', ?)").bind(who, day),
  passe: (sha: string, until: string) => env.DB.prepare("INSERT INTO passe (sha256, until, at) VALUES (?, ?, 'made up')").bind(sha, until),
};
const kept = async () => [
  (await rows<{ id: string }>("SELECT id FROM comptage ORDER BY id")).map((r) => r.id),
  (await rows<{ day: string }>("SELECT day FROM adresse ORDER BY day")).map((r) => r.day),
  (await rows<{ sha256: string }>("SELECT sha256 FROM passe")).map((r) => r.sha256),
];

beforeEach(async () => {
  await env.DB.batch(["comptage", "adresse", "passe"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

/** The night of 10 March, 02:00 UTC: three in the morning in Paris. */
const seed = () => env.DB.batch([
  add.comptage("a-yesterday", "porte", print(1), "2031-03-09"), add.comptage("b-touch", "faite", print(1), "2031-03-09"), add.comptage("c-hers", "maison", print(2), "2031-03-08"),
  add.comptage("d-today", "porte", print(1), "2031-03-10"), add.comptage("e-dead-link", "passe", print(4), "2031-03-09"), add.comptage("f-live-link", "passe", print(5), "2031-03-09"),
  add.adresse(print(6), "2031-02-07"), add.adresse(print(7), "2031-02-08"), add.adresse(print(8), "2031-03-09"),
  add.passe(print(4), "2031-03-10T01:59:00.000Z"), add.passe(print(5), "2031-03-10T09:00:00.000Z"),
]);

it("yesterday's counts, an address of thirty-one days and a dead link are gone; today's, one of thirty days, and a live link with its tries are kept; none of the three tables is in the night's manifest", async () => {
  await seed();
  await cron("2031-03-10T02:00:00.000Z");
  expect(await kept()).toEqual([["d-today", "f-live-link"], ["2031-02-08", "2031-03-09"], [print(5)]]);
  const manifest = await manifestOf("2031-03-10");
  for (const table of ["adresse", "comptage", "passe"]) expect([table, table in manifest.tables, manifest.files.some((f) => f.path.includes(table))]).toEqual([table, false, false]);
  expect(Object.keys(manifest.tables)).toContain("session");
  for (const { path } of manifest.files) {
    const text = await (await env.FILES.get(`exports/2031-03-10/${path}`))!.text();
    for (const n of [1, 2, 4, 5, 6, 7, 8]) expect(text, path).not.toContain(print(n));
  }
});

it("a fault there is said, once, and the night's export is whole", async () => {
  await seed();
  const before = await kept();
  const broken = { ...env, DB: new Proxy(env.DB, { get: (db, p) => (p === "prepare" ? (sql: string) => { if (sql.startsWith("DELETE FROM")) throw new Error("a made-up failure of the database"); return db.prepare(sql); } : (Reflect.get(db, p) as Function).bind(db)) }) } as Env;
  await cron("2031-03-11T02:00:00.000Z", broken);
  expect(await kept()).toEqual(before);
  expect((await manifestOf("2031-03-11")).night).toBe("2031-03-11");
  const said = (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.night') = '2031-03-11'")).map((r) => JSON.parse(r.data));
  expect(said).toEqual([{ cause: "export", night: "2031-03-11", step: "comptage", message: "a made-up failure of the database" }]);
});

it("nor does it cost the night when the alerte cannot be written either", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = { ...env, DB: new Proxy(env.DB, { get: (db, p) => (p === "prepare" ? (sql: string) => { if (sql.startsWith("DELETE FROM") || sql.startsWith("INSERT INTO event (kind, who, turn_id")) throw new Error("made up"); return db.prepare(sql); } : (Reflect.get(db, p) as Function).bind(db)) }) } as Env;
  await cron("2031-03-12T02:00:00.000Z", broken).catch(() => {}); // the export writes its own event with the same words: its last act
  expect((await manifestOf("2031-03-12")).night).toBe("2031-03-12");
  quiet.mockRestore();
});
