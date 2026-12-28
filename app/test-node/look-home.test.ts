// Migration 0008 over a database that already holds looks (design/decisions.md and its gate): every
// one is as it was, its home empty, and none can be changed or removed. Made-up rows, in memory: no real data.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const DIR = new URL("../migrations/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const run = (db: DatabaseSync, some: string[]) => { for (const f of some) db.exec(readFileSync(new URL(f, DIR), "utf8")); };

test("the looks she had are as they were, and name no home", () => {
  const db = new DatabaseSync(":memory:"), at = files.findIndex((f) => f.startsWith("0008"));
  run(db, files.slice(0, at));
  const add = db.prepare("INSERT INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, proposed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  add.run("a".repeat(32), null, null, null, null, null, null, "elle");
  add.run("b".repeat(32), "sauge", "Made-up title", "", "grand", "photo", "madeup", "agent");
  const all = () => db.prepare("SELECT * FROM look ORDER BY id").all().map((r) => ({ ...r })), before = all();
  run(db, files.slice(at, at + 1));
  assert.deepEqual(all(), before.map((r) => ({ ...r, home: null })));
  assert.throws(() => db.exec("UPDATE look SET home = 'vivante'"), /append_only/);
  assert.throws(() => db.exec("DELETE FROM look"), /no_delete/);
});
