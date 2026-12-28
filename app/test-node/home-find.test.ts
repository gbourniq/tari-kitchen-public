// The search on the readers' home, in the phone (src/page/home-find.mjs; design/decisions.md, v2.160
// B): it compares words as her own search does, and it finds what the ruling's gate names. Every text is made up.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { apart, askedFor, askedWords, fold, found, ideas, nearest, oneSlip, understood, wordsOf } from "../src/page/home-find.mjs";

// Read as it runs, by its address: the Worker's files import without « .ts » (as test-node/search-fold.test.ts).
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const hers = (await import(new URL("../src/search.ts", import.meta.url).href)) as {
  askedFor: (t: string) => string; wordsOf: (t: string) => unknown; askedWords: (t: string) => string[];
  recipesIn: (rows: object[], asked: string[]) => { id: string }[];
};
const recipes = (await import(new URL("../src/recipes.ts", import.meta.url).href)) as { fold: (t: string) => string };

const TEXTS = ["Œufs mimosa", "Bœuf à l'ail", "l’ortie", "d'l'ail", "jusqu'au", "aujourd'hui", "été", "Æble 1,2 kg", "crème-brûlée !", "qu'", "", "  ", "4 poireaux 🥕"];

test("words are compared as her search compares them: one way, two places", () => {
  for (const text of TEXTS) {
    assert.equal(fold(text), recipes.fold(text), text);
    assert.equal(askedFor(text), hers.askedFor(text), text);
    assert.deepEqual(wordsOf(text), hers.wordsOf(text), text);
  }
  assert.deepEqual([askedFor("d'l'ail"), hers.askedFor("d'l'ail")], ["ail", "ail"]);
});

const BOOK = [
  { title: "Bœuf made-up", ingredients: ["1 kg de made-up"] },
  { title: "Œufs mimosa", ingredients: ["6 œufs", "made-up sauce"] },
  { title: "Made-up jus", ingredients: ["des fleurs de sureau", "du riz"] },
  { title: "Made-up gratin", ingredients: ["4 poireaux", "20 cl de crème"] },
];
const which = (typed: string) => found(BOOK, typed)?.map((r) => r.i) ?? null;
const marked = (text: string, marks: [number, number][]) => marks.map(([a, b]) => text.slice(a, b));

const named = (book: { title: string; ingredients: string[] }[], typed: string) => found(book, typed)?.map((r) => book[r.i]!.title) ?? null;
const of = (...titles: (string | [string, ...string[]])[]) => titles.map((t) => (typeof t === "string" ? { title: t, ingredients: [] as string[] } : { title: t[0], ingredients: t.slice(1) }));

test("one letter gives the names that begin with it, and none leaves the home; from two, names and ingredients; accents, capitals, a word only begun; every word must be there", () => {
  assert.deepEqual([which(""), which("p"), which("s"), which("4")], [null, null, null, null]);
  assert.deepEqual([which("b"), which("o"), which("l'o"), which("M")], [[0], [1], [1], [2, 3]]);
  assert.deepEqual(which("oeuf"), [1]);
  assert.deepEqual(which("POIR"), [3]);
  assert.deepEqual(which("gratin creme"), [3]);
  assert.deepEqual(which("gratin riz"), []);
});

test("little words alone are the beginning of a word, and never say « Aucune recette »", () => {
  const book = of("Riz au lait", "Made-up soupe");
  assert.deepEqual(named(book, "la"), ["Riz au lait"]);
  assert.equal(named(book, "de"), null);
});

test("« recette » alone finds the name that says it, and otherwise leaves the home as it is (v2.168 F)", () => {
  assert.deepEqual(named(of("Riz au lait", "Recette made-up"), "recette"), ["Recette made-up"]);
  assert.deepEqual([named(of("Riz au lait"), "recette"), named(of("Riz au lait"), "recettes")], [null, null]);
  // On the way to « recette de crêpes »: « de » is not looked for, or everything under « Desserts » would come.
  assert.deepEqual([askedWords("recette de"), askedWords("les recettes de la")], [["recette"], ["recettes"]]);
  assert.equal(found([{ title: "Made-up tarte", ingredients: [], head: "Desserts" }], "recette de"), null);
});

test("the order: names that hold every word first; then as typed before by the singular; then the nearer the name's beginning; then the home's own", () => {
  const book = of(["Made-up soupe", "1 citron"], "Poulet rôti au citron", "Tarte au citron", "Cake au citron");
  assert.deepEqual(named(book, "citron"), ["Tarte au citron", "Cake au citron", "Poulet rôti au citron", "Made-up soupe"]);
  assert.deepEqual(named(of(["Quiche made-up", "1 pâte brisée"], "Pâtes fraîches"), "pâtes"), ["Pâtes fraîches", "Quiche made-up"]);
  assert.deepEqual(named(of(["Quiche made-up", "1 pâte brisée"], ["Gratin made-up", "200 g de pâtes"]), "pâtes"), ["Gratin made-up", "Quiche made-up"]);
});

test("a slip only when nothing was found: one letter, against a whole word from four letters, against a beginning from six; the count line's word", () => {
  const book = of("Poulet rôti", "Moules au vin", ["Made-up cake", "1 citron", "du chocolat", "une poire"], "Riz pilaf");
  assert.deepEqual(named(book, "moule"), ["Moules au vin"]); // never « Poulet »
  assert.deepEqual(named(of("Poulet rôti"), "moule"), []);
  assert.deepEqual([named(book, "pore"), named(book, "citrom"), named(book, "chocal")], [["Made-up cake"], ["Made-up cake"], ["Made-up cake"]]);
  assert.equal(understood(book, "chocal"), ""); // a word only begun: the count line says nothing of it
  assert.deepEqual([named(book, "ris"), named(book, "chaco")], [[], []]);
  assert.deepEqual([understood(book, "citrom"), understood(book, "citron"), understood(book, "gateau citrom")], ["citron", "", ""]);
  assert.ok(oneSlip("tomate", "tomat") && oneSlip("tomate", "tomatte") && !oneSlip("tomate", "tamoto"));
});

test("two letters, when the word asked has eight or more: the dish itself; at six and seven, « Plutôt » offers it instead", () => {
  const book = of("Clafoutis made-up", "La brioche", "Tarte aux pommes", "Rhubarbe");
  assert.deepEqual([named(book, "clafouxys"), understood(book, "clafouxys")], [["Clafoutis made-up"], "clafoutis"]);
  assert.deepEqual([named(book, "rubarbbe"), understood(book, "rubarbbe")], [["Rhubarbe"], "rhubarbe"]);
  assert.deepEqual([named(book, "vriochr"), nearest(book, "vriochr")], [[], "brioche"]); // seven letters
  assert.deepEqual([named(book, "pimmex"), nearest(book, "pimmex")], [[], "pommes"]); // six
  assert.deepEqual([nearest(book, "tirxe"), nearest(book, "clafouxys"), nearest(book, "kiwi"), nearest(book, "pommes")], ["", "", "", ""]);
});

test("as it is heard, at every search, from three letters heard: a doubled letter counts once, a silent « h » not at all", () => {
  const book = of("Rhubarbe", "Terrine made-up", "Carottes glacées", "Poulet rôti", "Pâte à crêpes made-up");
  assert.deepEqual([named(book, "rub"), understood(book, "rub")], [["Rhubarbe"], ""]);
  assert.deepEqual(found(book, "rub")![0]!.marks, [[0, 4]]); // « Rhub »
  assert.deepEqual([named(book, "carote"), understood(book, "carote")], [["Carottes glacées"], ""]);
  assert.deepEqual([named(book, "carotes"), understood(book, "carotes")], [["Carottes glacées"], "carottes"]);
  assert.deepEqual([named(book, "patte"), understood(book, "patte")], [["Pâte à crêpes made-up"], "pâte"]);
  assert.deepEqual([named(book, "thé"), named(book, "moule")], [[], []]); // « te » is two letters: never « Terrine »
  assert.deepEqual(named(of("Moules au vin", "Poulet rôti"), "moule"), ["Moules au vin"]);
  assert.deepEqual([named(of("Chou farci", "Cou made-up"), "chou"), named(of("Hachis made-up"), "ach")], [["Chou farci"], ["Hachis made-up"]]);
  assert.deepEqual(named(of("Ananas made-up"), "han"), []); // an « h » typed at the head is asked for
  // What is only heard does not keep a word from being offered by a slip's line: the count names no word that found nothing.
  assert.equal(understood(of("Mousseline made-up", "Moule made-up"), "mouse"), "");
});

test("by ear, the order stays: a name before an ingredient always, and among each, as typed before what the ear alone found", () => {
  assert.deepEqual(named(of(["Crème made-up", "du sucre rubis"], "Rhubarbe"), "rub"), ["Rhubarbe", "Crème made-up"]);
  assert.deepEqual(named(of("Rhubarbe", "Soupe rubis made-up"), "rub"), ["Soupe rubis made-up", "Rhubarbe"]);
  assert.deepEqual(named(of(["Gratin made-up", "de la rhubarbe"], ["Crème made-up", "du sucre rubis"]), "rub"), ["Crème made-up", "Gratin made-up"]);
});

test("nothing found: three words her names begin with, the most frequent first", () => {
  const book = of("Rhubarbe", "Tarte aux pommes", "Tarte au citron", "Soupe de courge", "Soupe de pois", "Riz au lait", "La brioche");
  assert.deepEqual(ideas(book), ["Tarte", "Soupe", "Rhubarbe"]);
  assert.equal(apart("pommes", "pmomes"), 1);
});

test("a row found by an ingredient gives her line, the word found marked; found by its title, no line", () => {
  const [by] = found(BOOK, "poir")!;
  assert.equal(by!.line?.text, "4 poireaux");
  assert.deepEqual(marked(by!.line!.text, by!.line!.marks), ["poir"]);
  const [title] = found(BOOK, "gratin")!;
  assert.equal(title!.line, null);
  assert.deepEqual(marked("Made-up gratin", title!.marks), ["gratin"]);
  assert.equal(found(BOOK, "oeuf")![0]!.line, null);
});

test("the heading a recipe stands under finds it too, after every other: « dessert »; its line is that heading, marked; a slip never reaches it (v2.168 F)", () => {
  const book = [
    { title: "Made-up tarte", ingredients: ["1 citron"], head: "Desserts" }, { title: "Made-up soupe", ingredients: ["1 poireau"], head: "Soupes" },
    { title: "Made-up crème", ingredients: ["1 citron"], head: "Desserts" }, { title: "Vin de dessert made-up", ingredients: [], head: "Boissons" },
  ];
  const names = (typed: string) => found(book, typed)?.map((r) => book[r.i]!.title) ?? null;
  for (const typed of ["dessert", "desserts", "desert"]) assert.deepEqual(names(typed), ["Vin de dessert made-up", "Made-up tarte", "Made-up crème"], typed);
  const [, tart] = found(book, "dessert")!;
  assert.deepEqual([tart!.line!.text, marked(tart!.line!.text, tart!.line!.marks), tart!.marks], ["Desserts", ["Dessert"], []]);
  assert.deepEqual([names("dessert citron"), found(book, "dessert citron")![0]!.line!.text], [["Made-up tarte", "Made-up crème"], "1 citron"]);
  assert.deepEqual([names("boisons"), names("zoupes")], [["Vin de dessert made-up"], []]); // the ear reaches a heading, a slip does not: « zoupes » is one letter from « Soupes »
  assert.deepEqual([understood(book, "dessert"), names("d")], ["", null]); // one letter asks for the names alone
});

const SHELF = [
  ["Soupe de pois cassés", ["1 oignon"]],
  ["Salade au poivre et poireaux", ["1 poireau"]],
  ["Gâteau aux noix", ["100 g de noix"]],
  ["Tarte aux noisettes", ["des noisettes"]],
  ["Salade de maïs", ["1 boîte de maïs"]],
  ["Poisson maigre", ["du beurre"]],
  ["Crêpes", ["1 œuf", "du lait"]],
  ["Œufs cocotte", ["6 œufs"]],
  ["Tarte à la tomate", ["1 tomate"]],
  ["Salade d’été", ["3 tomates"]],
  ["Riz au lait", ["du riz"]],
  ["Ris de veau", ["des ris"]],
  ["Pâtes fraîches", ["300 g de farine"]],
  ["Quiche made-up", ["1 pâte brisée"]],
  ["Pain sans gluten", ["de la farine"]],
  ["Pain au gluten", ["de la farine"]],
].map(([title, ingredients]) => ({ title: title as string, ingredients: ingredients as string[] }));
const onHome = (typed: string) => (found(SHELF, typed) ?? []).map((r) => SHELF[r.i]!.title).sort();
const inChat = (typed: string) => hers.recipesIn(SHELF.map((r, i) => ({ id: String(i), state: "publiée", ever_published: 1, published_version: 1, latest_version: 1, slug: `made-up-${i}`, card: null,
  body: JSON.stringify({ title: r.title, ingredients: r.ingredients.map((text) => ({ text, unsure: false })), steps: [] }) })), hers.askedWords(typed)).map((r) => SHELF[Number(r.id)]!.title).sort();

test("plurals and little words are the same in both searches, the same words finding the same recipes; they part on three things alone: the home hears a word and forgives a slip, her chat neither, and each has its own order", () => {
  const both: [string, string[]][] = [
    ["pois", ["Poisson maigre", "Soupe de pois cassés"]], // never « poivre » nor « poireaux »; « poisson » begins with it
    ["noix", ["Gâteau aux noix"]], // never « noisettes »
    ["maïs", ["Salade de maïs"]], // never « maigre »: the singular is found whole
    ["œufs", ["Crêpes", "Œufs cocotte"]],
    ["1 œuf", ["Crêpes"]],
    ["tomates", ["Salade d’été", "Tarte à la tomate"]],
    ["tomate", ["Salade d’été", "Tarte à la tomate"]],
    ["riz", ["Riz au lait"]], // never « ris »
    ["ris", ["Ris de veau"]],
    ["pâtes", ["Pâtes fraîches", "Quiche made-up"]],
    ["poireaux", ["Salade au poivre et poireaux"]],
    ["la tarte au poivre", []],
    ["les crêpes au lait", ["Crêpes"]],
    ["sans gluten", ["Pain sans gluten"]],
    ["gluten", ["Pain au gluten", "Pain sans gluten"]],
    ["la", ["Crêpes", "Riz au lait"]], // alone, the beginning of a word
    ["recette de crêpes", ["Crêpes"]], // « recette » is not asked for beside another word
    ["recettes riz", ["Riz au lait"]],
  ];
  for (const [typed, titles] of both) {
    assert.deepEqual(askedWords(typed), hers.askedWords(typed), typed);
    assert.deepEqual([onHome(typed), inChat(typed)], [titles.slice().sort(), titles.slice().sort()], typed);
  }
  assert.deepEqual([onHome("noisetes"), inChat("noisetes")], [["Tarte aux noisettes"], []]);
  assert.deepEqual([onHome("patte").length > 0, inChat("patte")], [true, []]); // by ear, on the home alone
});

test("the script sends nothing and stores nothing: the word stands in the history entry alone, the address as it was", () => {
  const script = readFileSync(new URL("../src/page/home-find.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(script, /\bfetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|pushState|\/cuisine\/|innerHTML/);
  // Every write to the history is the word, with no address given: a third argument would change it.
  assert.deepEqual(script.match(/history\.replaceState\([^;]*;/g), [`history.replaceState({ ...history.state, mot: field.value }, "");`]);
});
