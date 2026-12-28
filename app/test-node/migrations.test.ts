// The migration test (design/architecture.md §14, « Migrations »): numbered, add-only .sql files in app/migrations/,
// each ending with its schema_version row — so old code still runs after a rollback, which never touches the database.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { refusal, statements } from "./sql.ts";

const DIR = new URL("../migrations/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();

test("the migrations are numbered from 0001 with no gap, each ending with its own schema_version row", () => {
  assert.ok(files.length > 0);
  files.forEach((file, i) => {
    const n = i + 1;
    assert.match(file, new RegExp(`^${String(n).padStart(4, "0")}_[a-z0-9-]+\\.sql$`));
    const all = statements(readFileSync(new URL(file, DIR), "utf8"));
    assert.equal(all.at(-1), `INSERT INTO schema_version (n) VALUES (${n})`, file);
    // One INSERT, its schema_version row — beside the one derived fill of turn_recipe that sql.ts allows.
    assert.equal(all.filter((s) => /^INSERT /i.test(s) && !/^INSERT OR IGNORE INTO turn_recipe /i.test(s)).length, 1, `${file}: one INSERT`);
  });
});

test("every statement of every migration is add-only", () => {
  for (const file of files) {
    for (const statement of statements(readFileSync(new URL(file, DIR), "utf8"))) {
      assert.equal(refusal(statement), null, `${file}: ${statement.slice(0, 80)}`);
    }
  }
});

test("the check refuses what would drop, delete, rewrite or rename her data", () => {
  const refused = [
    "DROP TABLE message", "DROP INDEX message_at", "DROP TRIGGER message_no_delete", "DELETE FROM message",
    "UPDATE message SET text = ''", "INSERT OR REPLACE INTO message (id) VALUES ('x')", "REPLACE INTO message (id) VALUES ('x')",
    "ALTER TABLE message DROP COLUMN text", "ALTER TABLE message RENAME TO m", "ALTER TABLE message RENAME COLUMN text TO t",
    "BEGIN TRANSACTION", "INSERT INTO message (id) VALUES ('x')", "VACUUM", "PRAGMA foreign_keys = OFF",
    "CREATE TRIGGER t AFTER INSERT ON message BEGIN DELETE FROM photo; END",
    "CREATE TRIGGER t BEFORE DELETE ON message BEGIN UPDATE photo SET bytes = 0; SELECT RAISE(ABORT, 'x'); END",
  ];
  for (const sql of refused) for (const s of statements(`${sql};`)) assert.notEqual(refusal(s), null, sql);
  const allowed = [
    "CREATE TABLE x (a TEXT)", "CREATE UNIQUE INDEX x_a ON x (a)", "ALTER TABLE x ADD COLUMN b TEXT", "INSERT INTO schema_version (n) VALUES (2)",
    "CREATE TRIGGER x_no_delete BEFORE DELETE ON x BEGIN SELECT RAISE(ABORT, 'no_delete'); END",
  ];
  for (const sql of allowed) assert.deepEqual(statements(`${sql};`).map(refusal), [null], sql);
});

test("a trigger's body stays one statement, and a string's semicolon or dashes split nothing", () => {
  assert.deepEqual(statements("CREATE TABLE a (b TEXT DEFAULT ';--'); -- a comment; here\nCREATE TRIGGER t BEFORE DELETE ON a BEGIN SELECT RAISE(ABORT, 'x'); END;"), [
    "CREATE TABLE a (b TEXT DEFAULT ';--')",
    "CREATE TRIGGER t BEFORE DELETE ON a BEGIN SELECT RAISE(ABORT, 'x'); END",
  ]);
});
