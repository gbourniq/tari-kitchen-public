// The migration 0010 and the versions before it (design/decisions.md, « After a rollback »): it adds three
// tables and one index, and leaves every table, index and trigger built before it as it was, to the letter. So the code
// of an earlier version, put back on this database, finds everything it reads and writes; the three stay, unread, but
// for an export that takes every table, which can page through them too. All rows here are made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

type Built = { type: string; name: string; sql: string };
const built = async () => (await env.BACKUP_DB.prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY type, name").all<Built>()).results;

it("0010 adds its three tables and its index, and changes nothing built before it", async () => {
  const at = env.TEST_MIGRATIONS.findIndex((m) => m.name.startsWith("0010_"));
  expect(at).toBeGreaterThan(0);
  await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS.slice(0, at));
  const before = await built();
  await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS.slice(0, at + 1));
  const after = await built(), names = new Set(before.map((b) => `${b.type} ${b.name}`));
  expect(after.filter((b) => names.has(`${b.type} ${b.name}`))).toEqual(before);
  expect(after.filter((b) => !names.has(`${b.type} ${b.name}`)).map((b) => `${b.type} ${b.name}`)).toEqual(["index comptage_day", "table adresse", "table comptage", "table passe"]);
});

it("each of the three can be read a page at a time by its row number, as an export reads a table", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO comptage (id, kind, who, day, at) VALUES ('made-up', 'porte', 'made up', '2031-03-09', 'made up')"),
    env.DB.prepare("INSERT INTO adresse (who, session_id, day) VALUES ('made up', 'made up', '2031-03-09')"),
    env.DB.prepare("INSERT INTO passe (sha256, until, at) VALUES ('made up', 'made up', 'made up')"),
  ]);
  for (const table of ["comptage", "adresse", "passe"]) {
    const { results } = await env.DB.prepare(`SELECT rowid AS _rowid, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT 2`).bind(0).all<{ _rowid: number }>();
    expect([table, results.map((r) => r._rowid)]).toEqual([table, [1]]);
  }
});
