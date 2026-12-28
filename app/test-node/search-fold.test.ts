// The search's positions (app/src/search.ts; design/decisions.md, part D): the folding that remembers
// where each letter came from says word for word what `fold` says, on a few thousand made-up strings; a mark covers
// what she wrote; an extract is never cut through an emoji. Every text here is made up.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

type Span = [number, number];
type Hit = { mark: Span; end: number };
type Search = {
  wordsOf: (text: string) => { text: string; at: number[]; to: number[] }[];
  hitsIn: (text: string, asked: string[]) => Hit[];
  telling: (asked: string[]) => string[];
  askedFor: (typed: string) => string;
  extractOf: (text: string, hits: Hit[], around?: Hit) => { text: string; marks: Span[] };
};
// Read as it runs, by its address: the Worker's files import without « .ts » (as test-node/agent-words.test.ts).
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const { wordsOf, hitsIn, telling, extractOf, askedFor } = (await import(new URL("../src/search.ts", import.meta.url).href)) as Search;
const { fold } = (await import(new URL("../src/recipes.ts", import.meta.url).href)) as { fold: (text: string) => string };

/** The same strings at every run. */
function made(seed: number) {
  let n = seed;
  const next = (below: number) => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) % below; };
  return { next, text: (pieces: string[], length: number) => Array.from({ length }, () => pieces[next(pieces.length)]!).join("") };
}
const PIECES = [
  "a", "b", "e", "l", "s", "t", "Z", "É", "é", "e\u0301", "E\u0301", "à", "a\u0300", "ç", "c\u0327", "ê", "ï", "u\u0308\u0301", "œ", "Œ", "œ\u0301", "æ", "Æ", "ǽ",
  "'", "’", "-", ".", ",", "«", "»", "\u00a0", " ", " ", "  ", "\n", "\r\n", "\t", "0", "4", "180", "½", "²", "°", "%", "_", "\\", "\"", "<", ">",
  "🍰", "👩‍🍳", "🇫🇷", "❤️", "👍🏽", "\u0301", "\u0327", "\u200b", "\u20dd", "ß", "ﬁ", "İ", "ı", "Σ", "ς", "K", "Å", "ø", "한", "\ud83c", "\udf70",
];

test("folded one character at a time, a text says exactly what `fold` says: six thousand made-up strings", () => {
  const { next, text } = made(977);
  for (let i = 0; i < 6000; i++) {
    const one = text(PIECES, next(40));
    assert.equal(wordsOf(one).map((w) => w.text).join(" "), fold(one), JSON.stringify(one));
  }
});

test("each letter knows where it came from: in order, never half a pair, and the word cut out of the text folds to itself", () => {
  const { next, text } = made(41);
  for (let i = 0; i < 3000; i++) {
    const one = text(PIECES, next(40));
    let last = 0;
    for (const word of wordsOf(one)) {
      assert.deepEqual([word.at.length, word.to.length], [word.text.length, word.text.length]);
      word.at.forEach((at, k) => {
        assert.ok(at >= last && word.to[k]! > at && word.to[k]! <= one.length, JSON.stringify(one));
        last = at;
        for (const cut of [at, word.to[k]!]) assert.ok(!(/[\ud800-\udbff]/.test(one[cut - 1] ?? "") && /[\udc00-\udfff]/.test(one[cut] ?? "")), JSON.stringify(one));
      });
      assert.equal(fold(one.slice(word.at[0]!, word.to.at(-1)!)), word.text, JSON.stringify(one));
    }
  }
});

test("`fold` answers what it answered before its first half was named", () => {
  for (const [text, folded] of [["  L’Œuf  à la COQUE ! ", "l oeuf a la coque"], ["Crème brûlée", "creme brulee"], ["100 % cacao", "100 cacao"], ["'’'", ""], ["Tarte n°2", "tarte n 2"], ["Vitello, ex-æquo", "vitello ex aequo"]] as const) assert.equal(fold(text), folded);
});

/** What is marked, as she wrote it. */
const marked = (text: string, asked: string[]) => hitsIn(text, asked).map((h) => text.slice(...h.mark));

test("a mark covers what she typed of a word, as it is written: « œ » whole, an accent with its letter, the longer of two", () => {
  assert.deepEqual(marked("Des œufs, l'Œuf, un bœuf", ["oeuf"]), ["œuf", "Œuf"]);
  assert.deepEqual(marked("œufs", ["o"]), ["œ"]);
  assert.deepEqual(marked("un pate\u0301 et un pâté", ["pate"]), ["pate\u0301", "pâté"]);
  assert.deepEqual(marked("Pommes et poires", ["po", "pomme"]), ["Pomme", "po"]);
  assert.deepEqual(marked("rien ici", ["tarte"]), []);
});

test("an elided little word is dropped, both apostrophes; never inside a word; alone, it is what she typed", () => {
  for (const [typed, asked] of [["l'ail", "ail"], ["L’Ail", "ail"], ["lorsqu'il puisqu’elle jusqu'ici qu'on", "il elle ici on"], ["d'aujourd'hui", "aujourd hui"], ["soupe à l'oignon de l'été d'Alice", "soupe a oignon de ete alice"],
    ["presqu'île", "presqu ile"], ["l'", "l"], ["qu’", "qu"], ["d'l'", "d l"], ["1 l de lait", "1 l de lait"], ["'’'", ""]] as const) assert.equal(askedFor(typed), asked);
});

test("a letter alone is not marked beside a word, a figure is; alone, it is", () => {
  assert.deepEqual(telling(["l", "ail"]), ["ail"]);
  assert.deepEqual(telling(["4", "oeufs"]), ["4", "oeufs"]);
  assert.deepEqual(telling(["l", "a"]), ["l", "a"]);
});

test("a short text is its own extract; a long one is cut between two words, « … » where it is cut, each line break a space", () => {
  assert.deepEqual(extractOf("Une tarte\naux poires", hitsIn("Une tarte\naux poires", ["poire"])), { text: "Une tarte aux poires", marks: [[14, 19]] });
  const long = `${"avant ".repeat(60)}la tarte\naux poires ${"ensuite ".repeat(60)}`, cut = extractOf(long, hitsIn(long, ["tarte"]));
  assert.match(cut.text, /^… (avant )+la tarte aux poires (ensuite )*ensuite …$/);
  assert.ok(cut.text.length <= 144, String(cut.text.length));
  assert.deepEqual(cut.marks.map(([a, b]) => cut.text.slice(a, b)), ["tarte"]);
  const end = `${"avant ".repeat(60)}tarte`;
  assert.match(extractOf(end, hitsIn(end, ["tarte"])).text, /^… (avant )+tarte$/);
  const start = `tarte${" ensuite".repeat(60)}`;
  assert.match(extractOf(start, hitsIn(start, ["tarte"])).text, /^tarte( ensuite)+ …$/);
});

test("cut around another word than the first, when one is named; the marks outside the extract are left out", () => {
  const text = `poulet ${"et puis ".repeat(60)}du citron`, hits = hitsIn(text, ["poulet", "citron"]), cut = extractOf(text, hits, hits[1]);
  assert.match(cut.text, /^… .*du citron$/);
  assert.deepEqual(cut.marks.map(([a, b]) => cut.text.slice(a, b)), ["citron"]);
});

test("no space for thousands of characters, and emoji all along: whole characters only, the word found in it, and short", () => {
  for (const text of [`${"🍰".repeat(3000)}tarte${"🍰".repeat(3000)}`, `${"🍰".repeat(3001)} tarte ${"👩‍🍳".repeat(900)}`, `a${"🍰".repeat(99)} tarte`, `tarte${"s".repeat(5000)}`]) {
    const cut = extractOf(text, hitsIn(text, ["tarte"]));
    assert.ok(cut.text.isWellFormed() && cut.text.length <= 144, `${cut.text.length}`);
    assert.deepEqual(cut.marks.map(([a, b]) => cut.text.slice(a, b)), ["tarte"]);
  }
});

test("two thousand made-up long texts: every extract is whole, short, and its marks stand on the word", () => {
  const { next, text } = made(5), pieces = [...PIECES.filter((p) => p.isWellFormed()), " ", " ", " œufs ", " l'œuf ", " tartes "];
  for (let i = 0; i < 2000; i++) {
    const one = `${text(pieces, next(300))} tarte ${text(pieces, next(300))}`, hits = hitsIn(one, ["oeuf", "tarte"]), cut = extractOf(one, hits);
    assert.ok(cut.text.isWellFormed() && cut.text.length <= 144 && !/[\r\n]/.test(cut.text), JSON.stringify(cut));
    assert.ok(cut.marks.length > 0);
    for (const [a, b] of cut.marks) assert.ok(["oeuf", "tarte"].includes(fold(cut.text.slice(a, b))), JSON.stringify(cut));
  }
});
