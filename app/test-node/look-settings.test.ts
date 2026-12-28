// The load check of design/decisions.md, « a tool never approves »: no tool's path can write the
// event that makes a look the site's. Held by the files' shape — the tool's file cannot name the event and takes one
// thing from the file that writes it, and nothing the model's loop is made of reaches the tap's functions.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const code = (path: string) => read(path).split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");
const imported = (path: string, from: string) =>
  [...code(path).matchAll(/^import\s+(.*?)\s+from\s+"([^"]+)"/gm)].filter((m) => m[2] === from).map((m) => m[1]);

test("propose_look's file never names the kept event, and takes from kept.ts its read of the site's look alone", () => {
  assert.doesNotMatch(code("src/look/propose.ts"), /gardé|nothanks|keepLook|declineLook|putLookBack/);
  assert.deepEqual(imported("src/look/propose.ts", "./kept"), ["{ KEPT_LOOK }"]);
  assert.doesNotMatch(code("src/look/settings.ts"), /\bDB\b|gardé|from "\.\/(kept|propose)"/);
});

test("the tap's event is written by kept.ts and by his button in wishes.ts, nowhere a tool runs", () => {
  for (const file of ["src/tools.ts", "src/turn.ts", "src/prompt.ts", "src/request.ts", "src/model.ts"]) {
    assert.doesNotMatch(code(file), /look gardé|keepLook|declineLook|putLookBack|look\/kept/, file);
  }
});

test("« he put it back » is one rule, written in the two files that read it: the chat's cards and a wish's card never disagree (v2.117)", () => {
  const rule = (path: string) => /const PUT_BACK = (.*?`;)/s.exec(code(path))?.[1];
  assert.ok(rule("src/look/kept.ts"));
  assert.equal(rule("src/look/kept.ts"), rule("src/wishes.ts"));
});

test("the look's files write look and event only, append-only: no update, no delete, no drop", () => {
  const sql = ["src/look/propose.ts", "src/look/kept.ts"].map(code).join("\n");
  assert.deepEqual([...new Set([...sql.matchAll(/\bINSERT(?: OR IGNORE)? INTO\s+(\w+)/g)].map((m) => m[1]))].sort(), ["event", "look"]);
  assert.doesNotMatch(sql, /\b(UPDATE|DELETE|DROP|REPLACE)\b/);
});
