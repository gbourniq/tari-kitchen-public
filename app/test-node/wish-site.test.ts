// The wish loop's shape (design/decisions.md): the named setting is off and the bot's secrets
// are nowhere in the configuration; the loop's two modules reach only their own tables and import nothing of the
// spine's; and the variants' registry is one line a variant, each variant one text with no import.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const code = (path: string) => read(path).split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");

test("WISH_TAP_IS_GO is set in no block of wrangler.jsonc, in no script: a tap is not his go for a live deploy", () => {
  const scripts = readdirSync(new URL("../scripts/", import.meta.url)).filter((f) => /\.(sh|mjs)$/.test(f)).map((f) => read(`scripts/${f}`)).join("\n");
  for (const text of [code("wrangler.jsonc"), scripts]) {
    assert.doesNotMatch(text, /WISH_TAP_IS_GO/);
    assert.doesNotMatch(text, /TELEGRAM_/); // the bot's secrets are put by him, and are never required
  }
});

test("WISH_TAP_IS_GO is never a secret: no tool or procedure of the repository has it put on a Worker", () => {
  const top = new URL("../../", import.meta.url);
  for (const dir of ["tools/", "procedures/"]) {
    let names: string[] = [];
    try {
      names = readdirSync(new URL(dir, top)).filter((f) => /\.(sh|py|mjs|js|json|md|plist|in)$/.test(f));
    } catch { /* the runner's folder is this computer half's: not here yet */ }
    for (const name of names) {
      const lines = readFileSync(new URL(dir + name, top), "utf8").split("\n").filter((l) => l.includes("WISH_TAP_IS_GO"));
      // None may put it on a Worker as a secret or a --var.
      for (const line of lines) assert.ok(!/secret|--var|wrangler/i.test(line), `${dir}${name}: ${line.trim()}`);
    }
  }
});

test("the loop's modules write event, approval and look only — and her thread in one function of hers —, read wish and access_key, and import nothing of the spine's", () => {
  const sql = code("src/wishes.ts") + code("src/telegram.ts");
  const writes = (text: string) => [...text.matchAll(/\b(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE)\s+(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(writes(sql))].sort(), ["approval", "event", "look", "message"]);
  // Her thread is written in one place alone, the line above a wish's card — at her own signed-in read of her thread
  // (her.ts), and from no address that Telegram or the runner calls.
  const wishes = code("src/wishes.ts"), from = wishes.indexOf("export async function showHerWishes("), end = wishes.indexOf("\n}\n", from);
  assert.ok(from > 0 && end > from);
  assert.deepEqual([writes(sql), writes(wishes.slice(from, end))].map((all) => all.filter((t) => t === "message").length), [1, 1]);
  const callers = (readdirSync(new URL("../src/", import.meta.url), { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && code(`src/${f}`).includes("showHerWishes(")).sort();
  assert.deepEqual(callers, ["her.ts", "wishes.ts"]);
  assert.equal(wishes.split("showHerWishes(").length, 2); // its own definition, and no call
  const reads = new Set([...sql.matchAll(/\b(?:FROM|JOIN)\s+(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...reads].sort(), ["access_key", "approval", "event", "json_each", "look", "wish"]);
  assert.doesNotMatch(sql, /\b(DELETE|DROP|REPLACE)\b/);
  const imports = (path: string) => [...code(path).matchAll(/^import\s.*?from\s+"([^"]+)"/gm)].map((m) => m[1]).sort();
  // Both ask one thing of the demo: whether its one setting is on — a file that imports nothing itself. And whether a text holds a memory of hers, to hold it back: that comparison, and the sentence in its place.
  assert.deepEqual(imports("src/wishes.ts"), ["./demo/setting", "./ids", "./look/index", "./memories", "./memory-held", "./pages", "./telegram"]);
  assert.match(code("src/wishes.ts"), /^import \{ holdsMemory \} from "\.\/memories";\nimport \{ NOT_QUOTED, UNSETTLED, guarded, quoting \} from "\.\/memory-held";$/m); // read, never kept, changed or listed here
  // (« Common words ») One place alone excuses a run of a memory, and it is not one of those a text leaves by.
  const excuse = (readdirSync(new URL("../src/", import.meta.url), { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && f !== "memories.ts" && /\bcommon\b|COMMON_WORDS/.test(code(`src/${f}`)));
  assert.deepEqual(excuse, ["memory-held.ts"]);
  assert.equal(code("src/memory-held.ts").match(/\bcommon\b|COMMON_WORDS/g)?.length, 1);
  assert.match(code("src/memory-held.ts"), /whole\.some\(\(text\) => holdsMemory\(text, all\)\)/);
  assert.match(wishes, /holdsMemory\(said, kept\)/);
  assert.deepEqual(imports("src/telegram.ts"), ["./demo/setting", "./ids"]);
  assert.deepEqual(imports("src/demo/setting.ts"), []);
  assert.doesNotMatch(code("src/wishes.ts"), /\bFILES\b|\bTURNS\b|DAILY_CAP|HER_CODE|ANTHROPIC/);
});

test("the registry is one line a variant; a variant is comment lines, then one css text: no import, 150 lines at most", () => {
  const names = [...code("src/look/registry.ts").matchAll(/^.+$/gm)].map((line) => {
    const m = /^export \{ css as ([a-z][a-z0-9]{1,30}) \} from "\.\/variants\/([a-z][a-z0-9]{1,30})";$/.exec(line[0]);
    assert.ok(m && m[1] === m[2], `registry.ts: ${line[0]}`);
    return m[1];
  });
  const files = readdirSync(new URL("../src/look/variants/", import.meta.url)).sort();
  assert.deepEqual(files, names.map((n) => `${n}.ts`).sort());
  for (const file of files) {
    const text = read(`src/look/variants/${file}`);
    assert.ok(text.split("\n").length <= 150, file);
    assert.match(code(`src/look/variants/${file}`).trim(), /^export const css = `[^`$\\]*`;$/, file);
  }
});

test("the test copy tells him of one kind alone, what does not work, and never by live's value; the restore has no such setting; each copy's dated limit is its own (v2.86 M3, M4; v2.87; v2.91 (4))", () => {
  const text = code("wrangler.jsonc");
  const liveVars = text.slice(text.indexOf('"vars"'), text.indexOf('"secrets"'));
  const envs = text.slice(text.indexOf('"env": {'));
  assert.ok(liveVars.includes('"TELL_HIM": "oui"'), "TELL_HIM is « oui » on live");
  assert.deepEqual(envs.match(/"TELL_HIM": "[^"]*"/g), ['"TELL_HIM": "problème"'], "once below live's block — the test copy's — and « oui », which lets every cause through, is live's alone");
  assert.ok(!envs.slice(envs.indexOf('"restore"')).includes("TELL_HIM"));
  assert.match(liveVars, /"DAILY_CAP_MICRO": 4000000\b/);
  assert.match(liveVars, /"DAILY_CAP_RAISED_MICRO": 8000000, "DAILY_CAP_RAISED_FROM": "2026-01-01", "DAILY_CAP_RAISED_TO": "2026-01-02"/);
  // The test copy's.
  assert.match(envs, /"TARI_ENV": "test", "DAILY_CAP_MICRO": 1000000,\s+"DAILY_CAP_RAISED_MICRO": 2000000, "DAILY_CAP_RAISED_FROM": "2026-01-03", "DAILY_CAP_RAISED_TO": "2026-01-03"/);
});
