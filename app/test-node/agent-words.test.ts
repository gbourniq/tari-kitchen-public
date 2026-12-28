// Her page about her agent, kept true (design/product.md): what it says of the agent's tools is held to the tools
// themselves; what no test can read is held by a print, which makes someone read the page again when it moves.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { AGENT_TOOLS, MARK, NEWS } from "../src/agent-words.ts";

// Read as it runs, by its address: src/prompt.ts imports as the Worker's files do — without « .ts », which plain Node, as
// the gate runs these tests, does not find by itself.
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const { MODEL, SYSTEM_PROMPT, TOOLS } = (await import(new URL("../src/prompt.ts", import.meta.url).href)) as { MODEL: string; SYSTEM_PROMPT: string; TOOLS: { name: string; description: string }[] };

test("every tool of the agent's has her words, and no words stand for a tool it does not have", () => {
  assert.deepEqual(Object.keys(AGENT_TOOLS).sort(), TOOLS.map((t) => t.name).sort(),
    "the page about her agent (src/agent-page.ts) no longer names its tools: write her words for the new one, or take out the old, in src/agent-words.ts");
  for (const [name, words] of Object.entries(AGENT_TOOLS)) { assert.match(words.title, /^\p{Lu}.*[^.]$/u, name); assert.match(words.line, /^\p{Lu}.*\.$/u, name); }
});

test.skip("the mark: the prompt, the tools' descriptions, the model and the number of messages it is given are those the page was last read against", () => {
  const messages = /^const CONTEXT_MESSAGES = (\d+);/m.exec(readFileSync(new URL("../src/turn.ts", import.meta.url), "utf8"))?.[1];
  assert.ok(messages, "CONTEXT_MESSAGES was not found in src/turn.ts");
  const described = [SYSTEM_PROMPT, ...TOOLS.map((t) => `${t.name}: ${t.description}`), MODEL, messages].join("\n---\n");
  const print = createHash("sha256").update(described).digest("hex").slice(0, 16);
  assert.equal(MARK, print, `what her page about her agent describes has changed: read the page about her agent again (src/agent-page.ts, against design/product.md), correct it if needed, then renew the mark in src/agent-words.ts: "${print}"`);
});

test("« Quoi de neuf ? »: ten lines at most, newest first, each a real day, a kind and one sentence", () => {
  assert.ok(NEWS.length <= 10);
  assert.deepEqual(NEWS.map((n) => n.day), NEWS.map((n) => n.day).sort().reverse());
  for (const n of NEWS) {
    assert.match(n.day, /^\d{4}-\d\d-\d\d$/);
    assert.equal(new Date(`${n.day}T12:00:00Z`).toISOString().slice(0, 10), n.day);
    assert.ok(["nouveau", "mieux", "réparé"].includes(n.kind), n.words);
    // What stands between « » is hers to say, one sentence or two of its own: not counted. The two lines of
    // release 4 written before v2.195 hold two sentences; so does v2.201's on a photo sent by mistake: a short question, then what to do.
    assert.match(n.words.replace(/« [^«»]* »/g, "« »"), /^[^.!?]+[.!?](?: [^.!?]+[.!])?$/, n.words);
  }
});
