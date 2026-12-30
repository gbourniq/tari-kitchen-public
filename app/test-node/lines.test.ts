// What differs between the version her site shows and the newest, line by line (design/decisions.md;
// src/lines.ts), and how the agent is told of it (src/prompt.ts). Every recipe here is made up.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
/** What a version holds, as far as it is compared (src/recipes.ts, `Body`, whose file is not read here: it is the Worker's). */
type Body = { title: string; serves: string; time: string; ingredients: { text: string; unsure: boolean }[]; steps: string[] };

const load = async <T>(path: string) => (await import(new URL(path, import.meta.url).href)) as T;
const { differences, standing } = await load<{ differences: (page: Body, now: Body) => string[]; standing: (was: string[], now: string[]) => { at: Map<number, number> } }>("../src/lines.ts");
const { contextText } = await load<{ contextText: (f: object) => string }>("../src/prompt.ts");

type Part = Partial<Omit<Body, "ingredients">> & { ingredients?: string[] };
const body = ({ ingredients = [], ...more }: Part): Body => ({ title: "Tarte inventée", serves: "", time: "", steps: [], ...more, ingredients: ingredients.map((text) => ({ text, unsure: false })) });
const between = (page: Part, now: Part) => differences(body(page), body(now));

test("for how many, the time, an ingredient and a step: each as « on her page → now », in that order; what is the same is not named", () => {
  assert.deepEqual(between(
    { serves: "8", time: "1 h", ingredients: ["200 g de farine", "3 œufs"], steps: ["Mélanger.", "Cuire 30 minutes."] },
    { serves: "6", time: "1 h 10", ingredients: ["200 g de farine", "4 œufs"], steps: ["Mélanger.", "Cuire 40 minutes."] },
  ), ["for how many: 8 → 6", "time: 1 h → 1 h 10", "ingredient: 3 œufs → 4 œufs", "step: Cuire 30 minutes. → Cuire 40 minutes."]);
});

test("a line that goes, one that comes, one that has lost its figure or grown; an order changed, a capital or a doubt mark alone is no difference", () => {
  assert.deepEqual(between({ ingredients: ["1 orange", "100 g de beurre", "1 gousse de vanille"] }, { ingredients: ["beurre", "1 gousse de vanille fendue", "1 pincée de sel"] }),
    ["ingredient: 1 orange → not there", "ingredient: 100 g de beurre → beurre", "ingredient: 1 gousse de vanille → 1 gousse de vanille fendue", "ingredient: not there → 1 pincée de sel"]);
  assert.deepEqual(between({ serves: "4", ingredients: ["Sucre", "3 œufs (à vérifier)"], steps: ["A.", "B."] }, { serves: "4 (à vérifier)", ingredients: ["3 œufs", "sucre"], steps: ["B.", "A."] }), []);
  assert.deepEqual(between({ serves: "" }, { serves: "6" }), ["for how many: not there → 6"]);
});

test("two lines of the same thing are each paired with its own: never one new figure given for both", () => {
  assert.deepEqual(between({ ingredients: ["100 g de sucre", "50 g de sucre"] }, { ingredients: ["120 g de sucre", "60 g de sucre"] }), ["ingredient: 100 g de sucre → 120 g de sucre", "ingredient: 50 g de sucre → 60 g de sucre"]);
  assert.deepEqual(between({ ingredients: ["100 g de sucre", "100 g de sucre"] }, { ingredients: ["100 g de sucre"] }), ["ingredient: 100 g de sucre → not there"]);
});

test("steps copied whole into one lose nothing: a number, « Préparation : » and a part's name said again aside (v2.208; what is refused: steps-attack.test.ts)", () => {
  const lost = (was: string[], ...now: string[]) => { const { at } = standing(was, now); return was.flatMap((_, i) => (at.has(i) ? [] : [i])); };
  assert.deepEqual(lost(["Préparation : couper l'ail.", "Préparation : couper les navets.", "Cuisson : cuire 1 h."], "Couper l'ail. Couper les navets.", "Cuire 1 h."), []);
  assert.deepEqual(lost(["Préparation : couper l'ail.", "Préparation : couper les navets."], "Préparation : couper l'ail. Préparation : couper les navets."), []);
  assert.deepEqual(lost(["Sauce : fondre le beurre.", "Sauce : ajouter la farine."], "Sauce : fondre le beurre. Ajouter la farine."), []);
  assert.deepEqual(lost(["Sauce : fondre le beurre.", "Pâte : ajouter la farine."], "Sauce : fondre le beurre. Ajouter la farine."), [0, 1]);
  // Of two steps alike, each keeps its own place; one left is one lost.
  const twice = ["Cuire 10 minutes.", "Retourner.", "Saler.", "Cuire 10 minutes."];
  assert.deepEqual(lost(twice, "Cuire 10 minutes. Retourner.", "Saler.", "Cuire 10 minutes."), []);
  assert.deepEqual(lost(twice, "Cuire 10 minutes.", "Retourner. Saler."), [3]);
  assert.deepEqual(lost(twice, "Cuire 10 minutes.", "Retourner.", "Saler."), [3]);
  // Only what is not joined is named.
  assert.deepEqual(lost(["Dorer l'ail.", "Saler.", "Cuire 1 h."], "Dorer l'ail. Saler.", "Cuire 1 h 30."), [2]);
  // No joining: steps that only change places still stand, as before.
  assert.deepEqual(lost(["Saler.", "Poivrer."], "Poivrer.", "Saler."), []);
});

test("steps joined with nothing added are no difference for a question asked on her page; with something added, they are", () => {
  const steps = ["Couper l'ail.", "Dorer l'ail 5 minutes.", "Saler."];
  assert.deepEqual(between({ steps }, { steps: ["Couper l'ail. Dorer l'ail 5 minutes.", "Saler."] }), []);
  assert.deepEqual(between({ steps }, { steps: ["Couper l'ail. Dorer l'ail 5 minutes à couvert.", "Saler."] }),
    ["step: Couper l'ail. → Couper l'ail. Dorer l'ail 5 minutes à couvert.", "step: Dorer l'ail 5 minutes. → not there"]);
});

const LAST = "If your answer rests on one of these, answer from what it is now, and say in one short sentence that her site still shows the other until she touches « Publier » on its card.";
const told = (page: Part | null, now: Part, latest_version = 2) => {
  const question = { id: "r1", state: "publiée", latest_version, published_version: 1, body: body(now), raw: {} };
  const text = contextText({ now: "2026-12-27T12:00:00.000Z", recipes: [], todo: 0, firstSinceOpening: false, saved: [], tapped: null, question, online: page && body(page) });
  return text.slice(text.indexOf("Save nothing and prepare nothing"));
};
const RULE = "Save nothing and prepare nothing unless her words ask for a change.", WAITS = `${RULE} Its last change is not on her site yet: the page she was reading shows the recipe as it was before that change.`;

test("the agent is told, to the letter: the change that waits, what differs, what to do with it; the title alone, or no change waiting, and there is no list", () => {
  assert.equal(told({ serves: "8" }, { serves: "6" }), `${WAITS}\nWhat differs, on her page → now:\n- for how many: 8 → 6\n${LAST}`);
  assert.equal(told({ title: "Tarte" }, { title: "Tarte inventée" }), WAITS);
  assert.equal(told(null, { serves: "6" }, 1), RULE);
});

test("eight at most, and the agent knows that there are more", () => {
  const eleven = Array.from({ length: 11 }, (_, i) => `${i + 1} g de poudre ${"abcdefghijk"[i]}`);
  const lines = told({}, { ingredients: eleven }).split("\n");
  assert.deepEqual([lines[1], lines.length, lines[9], lines[10]], ["What differs, on her page → now (8 of 11):", 11, "- ingredient: not there → 8 g de poudre h", LAST]);
});
