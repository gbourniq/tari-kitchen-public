// The pure pieces of the search's screen (src/page/find.mjs; design/decisions.md, part D): how many
// letters she has typed, by the site's own rule, and where a word of a message stands once the chat has cut it into
// paragraphs. Every text is made up.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { inParagraphs, lettersIn } from "../src/page/find.mjs";

// They are served as they are, with no build step: a name declared twice, and her whole chat is dead.
test("every script of her pages can be read by a browser", () => {
  const folder = new URL("../src/page/", import.meta.url), scripts = readdirSync(folder).filter((name) => name.endsWith(".mjs"));
  assert.ok(scripts.includes("cuisine.mjs"));
  for (const name of scripts) {
    const read = spawnSync(process.execPath, ["--check", fileURLToPath(new URL(name, folder))], { encoding: "utf8" });
    assert.equal(read.status, 0, `${name}: ${read.stderr}`);
  }
});

// An old Safari cannot read a regular expression that looks behind: one of them, and the whole script does not start.
// The scripts written inside a page are strings of the Worker's own files, so every file of src/ is read, and the few
// that only ever run in the Worker are named here: each must hold no script, and one that needs the exception no more leaves the list.
const IN_THE_WORKER_ALONE = ["him.ts", "search.ts", "telegram.ts"];
const looksBehind = (text: string) => text.includes("(?<!") || text.includes("(?<=");

test("no script a phone reads looks behind in a regular expression, those written inside a page included", () => {
  assert.ok(looksBehind(String.raw`/(?<!a)b/`) && looksBehind(String.raw`/(?<=a)b/`) && !looksBehind(String.raw`/(?<name>a)(?!b)(?=c)/`));
  const src = new URL("../src/", import.meta.url), files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => /\.(ts|mjs|js)$/.test(name));
  for (const needed of ["page/cuisine.mjs", "page/find.mjs", "page/voice.mjs", "page/menu.mjs", "page/photo.mjs", "page/touch.mjs", "page/demo.mjs", "her-page.ts", "readers.ts", "door.ts", "menu.ts", "demo/index.ts", "invisible.ts"]) assert.ok(files.includes(needed), needed);
  const text = (name: string) => readFileSync(new URL(name, src), "utf8");
  assert.deepEqual(files.filter((name) => looksBehind(text(name))).sort(), IN_THE_WORKER_ALONE);
  for (const name of IN_THE_WORKER_ALONE) assert.doesNotMatch(text(name), /<script|text\/javascript|\.mjs"/, name);
});

// Read as it runs, by its address: the Worker's files import without « .ts » (as test-node/search-fold.test.ts).
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const { askedWords } = (await import(new URL("../src/search.ts", import.meta.url).href)) as { askedWords: (typed: string) => string[] };

test("under two letters by the page's count is under two by the site's: nothing is asked that would be refused", () => {
  for (const typed of ["", " ", "p", "po", "l'", "l'a", "l’ai", "d'été", "é", "'’'", "%", "4", "4 o", "qu'", "aujourd'hui",
    "d'l'a", "d'l'ail", "l'l'", "qu'l’é", "l' d'a", "x'l'a", "4d'a", "«l'a»", "-d'a", "jusqu'a", "a'b", "L'A", "la p", "au c", "la", "de la", "recette", "recettes", "recette d", "recette de", "recette de p", "recette de cuisson", "p o", "à la", "œ", "ál'"]) {
    assert.equal(lettersIn(typed) < 2, askedWords(typed).join(" ").length < 2, typed);
  }
  // Little words are not counted beside another: « la p », on the way to a longer word, is one letter yet.
  assert.deepEqual(["la p", "au c", "de la tarte", "la"].map(lettersIn), [1, 1, 5, 2]);
  // …and the very number, where a look behind would have counted it.
  assert.deepEqual(["l'ortie", "d'l'ail", "jusqu'au l'an", "aujourd'hui", "qu'"].map(lettersIn), [5, 3, 2, 10, 2]);
});

/** The paragraphs as the chat draws them (`bubble`, src/page/cuisine.mjs), and what is marked in each. */
const drawn = (text: string, words: string[]) => {
  const spans = words.map((w) => [text.indexOf(w), text.indexOf(w) + w.length] as [number, number]);
  const paras = text.split(/\n\s*\n/).map((p) => p.trim());
  return inParagraphs(text, spans).map((of, i) => of.map(([a, b]) => paras[i]!.slice(a, b)));
};

test("a place of a message falls on the same letters in its paragraph, whatever stands between two and around each", () => {
  assert.deepEqual(drawn("La tarte.", ["tarte"]), [["tarte"]]);
  assert.deepEqual(drawn("Un.\n\n  La tarte.  \n \n\nLe four, puis\nla crème.\n\n", ["Un", "tarte", "four", "crème"]), [["Un"], ["tarte"], ["four", "crème"], []]);
  assert.deepEqual(drawn("\n\nUne tarte", ["tarte"]), [[], ["tarte"]]);
  assert.deepEqual(drawn("Rien", []), [[]]);
});
