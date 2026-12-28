// The router's list cannot be fooled (design/decisions.md, « The walk »): the real src/index.ts, altered
// in every way we thought of to slip an address past it, each time gives another list, which test/memories-leak.test.ts
// then finds red. What the reader cannot follow is said, never passed over. No file is changed: the altered texts stay
// in memory.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Step, type Wanted, readAnswers, readRouters } from "./router.ts";

const INDEX = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
const HEALTH = `  if (url.pathname === "/health") return health(env);\n`;
const LAST = "  return notFound();\n}";
const PARTS = `  const parts = url.pathname.split("/").slice(1);\n  if (parts[0] === "cuisine") {`;
const ENTRY = "    const url = new URL(request.url);\n";

/** The text with that one passage replaced; it must be there once, or the case would test nothing. */
function altered(was: string, now: string): string {
  assert.equal(INDEX.split(was).length, 2, `once in index.ts: ${was}`);
  return INDEX.replace(was, () => now);
}
const adds = (line: string) => altered(LAST, `  ${line}\n${LAST}`);

/** Each way in: the altered router, and whether the reader must say it cannot follow. */
const WAYS: Record<string, { text: string; lost?: true; fetch?: true }> = {
  "a new address": { text: adds(`if (url.pathname === "/made-up") return health(env);`) },
  "a new address, with no condition of its own before the last answer": { text: altered(LAST, `  return health(env);\n${LAST}`) },
  "a condition moved into a function": { text: altered(HEALTH, "  if (isHealth(url)) return health(env);\n") },
  "an address matched by a regular expression": { text: altered(HEALTH, "  if (/^\\/health/.test(url.pathname)) return health(env);\n") },
  "a condition made wider": { text: altered(HEALTH, `  if (url.pathname === "/health" || url.pathname === "/made-up") return health(env);\n`) },
  "a switch": { text: adds(`switch (url.pathname) { case "/made-up": return health(env); }`), lost: true },
  "a loop over a table of addresses": { text: adds("for (const [name, page] of PAGES) if (url.pathname === name) return page(env);"), lost: true },
  "a loop with a count": { text: adds("for (let i = 0; i < PAGES.length; i++) if (PAGES[i] === url.pathname) return health(env);"), lost: true },
  "a while": { text: adds(`while (url.pathname === "/made-up") return health(env);`), lost: true },
  "a throw, answered further up": { text: adds(`if (url.pathname === "/made-up") throw await health(env);`), lost: true },
  "a label": { text: adds(`here: { if (url.pathname === "/made-up") return health(env); }`), lost: true },
  "an else": { text: altered(HEALTH, `  if (url.pathname === "/health") return health(env); else if (url.pathname === "/made-up") return health(env);\n`) },
  "a choice inside the answer": { text: altered(HEALTH, `  if (url.pathname === "/health") return url.search ? health(env) : notFound();\n`) },
  "a second answer behind « ?? »": { text: altered("return install.mascotFile(parts[1]!) ?? notFound();", "return install.mascotFile(parts[1]!) ?? (await secret(url)) ?? notFound();") },
  "a choice inside an argument": { text: altered("return readers.look();", `return readers.look(url.search ? "made up" : undefined);`) },
  "a try that answers": { text: adds("try { return await secret(url); } catch { /* made up */ }") },
  "an answer in a bare condition": { text: adds(`url.pathname === "/made-up" && (parts[0] = "health");`), lost: true },
  "the parts read otherwise": { text: altered(`url.pathname.split("/").slice(1);\n  if (parts[0] === "cuisine")`, `url.pathname.toLowerCase().split("/").slice(1);\n  if (parts[0] === "cuisine")`) },
  "the parts changed on the way": { text: altered(PARTS, PARTS.replace("\n", "\n  parts.shift();\n")), lost: true },
  "the parts changed by a variable nothing names": { text: altered(PARTS, PARTS.replace("\n", "\n  const madeUp = parts.shift();\n")) },
  "the address given another value": { text: altered(PARTS, PARTS.replace("\n", "\n  url = new URL(url.searchParams.get(\"to\") ?? url);\n")) },
  "a name of the module covered by one of the function": { text: altered(PARTS, PARTS.replace("\n", "\n  const notFound = () => health(env);\n")) },
  "a function in the function": { text: altered(PARTS, PARTS.replace("\n", "\n  function notFound() { return health(env); }\n")) },
  "two answers put in the other order": { text: INDEX.replace(HEALTH, "").replace(`  if (url.pathname === "/robots.txt")`, () => `${HEALTH}  if (url.pathname === "/robots.txt")`) },
  "an address answered before the router": { text: altered(ENTRY, ENTRY.replace("\n", `\n    if (url.pathname === "/made-up") return health(env);\n`)), fetch: true },
  "an answer changed after the router": { text: altered("    if (marked) body = ", `    if (url.pathname === "/made-up") body = "made up";\n    if (marked) body = `), fetch: true },
};
/** What changes nothing of what the router answers changes nothing of the list. */
const SAME: Record<string, string> = {
  "a comment, and lines broken otherwise": altered(HEALTH, `  // été, « made up »\n  if (url.pathname\n    === "/health")\n    return health(env); // made up\n`),
  "a variable nothing else names": adds("const madeUp = 1;"),
  "work behind the answer": adds("ctx.waitUntil(Promise.resolve());"),
};

const file = (name: string) => `${name.replace(/[^a-z]+/gi, "-")}.ts`;
let real: Record<"fetch" | "route", Step[]>, read: Record<string, Step[]>;
before(async () => {
  const texts: Record<string, string> = { "index.ts": INDEX }, wanted: Record<string, Wanted> = {};
  for (const [name, text] of [...Object.entries(WAYS).map(([n, w]) => [n, w.text] as const), ...Object.entries(SAME)]) {
    texts[file(name)] = text;
    wanted[`${name}: route`] = { file: file(name), name: "route" };
    wanted[`${name}: fetch`] = { file: file(name), name: "default.fetch" };
  }
  read = await readAnswers(texts, { ...wanted, fetch: { file: "index.ts", name: "default.fetch" }, route: { file: "index.ts", name: "route" } });
  real = { fetch: read.fetch!, route: read.route! };
});

test("the router as it is: read whole, nothing lost, its first answer her section's and its last « not found »", () => {
  assert.deepEqual([...real.route, ...real.fetch].filter((s) => s.kind === "lost"), []);
  const answers = real.route.filter((s) => s.kind === "answers");
  assert.equal(answers[0]!.when, `parts[0] === "cuisine"`);
  assert.deepEqual(answers.at(-1), { kind: "answers", when: "always", does: "notFound()" });
  assert.ok(answers.length > 30, String(answers.length));
});

for (const [name, way] of Object.entries(WAYS)) {
  test(`another list for: ${name}`, () => {
    const which = way.fetch ? "fetch" : "route", now = read[`${name}: ${which}`]!;
    assert.notDeepEqual(now, real[which]);
    assert.equal(now.some((s) => s.kind === "lost"), way.lost === true, JSON.stringify(now.filter((s) => s.kind === "lost")));
  });
}

for (const name of Object.keys(SAME)) {
  test(`the same list for: ${name}`, () => {
    assert.deepEqual([read[`${name}: route`], read[`${name}: fetch`]], [real.route, real.fetch]);
  });
}

test("what is no TypeScript, a function that is not there, one written twice: an error, never a short list", async () => {
  const small = (text: string, name = "route") => readAnswers({ "made-up.ts": text }, { one: { file: "made-up.ts", name } });
  await assert.rejects(small("function route() { return ("));
  await assert.rejects(small("function route() { return 1; }", "herSection"), /0 function/);
  await assert.rejects(small("function route() { return 1; }", "default.fetch"), /0 function/);
  await assert.rejects(small("function route() { return 1; }\nfunction route() { return 2; }"));
});

test("letters outside ASCII move nothing: what follows them is read whole", async () => {
  const { one } = await readAnswers({ "made-up.ts": `// « été » 🌿\nfunction route(p: string) { /* œ */ if (p === "/été") return "é"; return p; }` }, { one: { file: "made-up.ts", name: "route" } });
  assert.deepEqual(one, [{ kind: "answers", when: `p === "/\\u00e9t\\u00e9"`, does: `"\\u00e9"` }, { kind: "answers", when: "always", does: "p" }]);
});

test("her section and what is behind his key are read whole too", async () => {
  const all = await readRouters(fileURLToPath(new URL("..", import.meta.url)));
  for (const [name, steps] of Object.entries(all)) {
    assert.deepEqual(steps.filter((s) => s.kind === "lost"), [], name);
    assert.ok(steps.some((s) => s.kind === "answers"), name);
  }
});
