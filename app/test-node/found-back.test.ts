// « Résultats » on a recipe opened from the home's search (src/page/found-back.mjs; design/decisions.md),
// against a made-up page: when it takes the place of « Toutes les recettes », and that it then goes back as the phone does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { foundBack } from "../src/page/found-back.mjs";

type Tap = { preventDefault: () => void; metaKey?: boolean };
/** The page as it is opened: what the first way back says after the script, and what a tap on it does. */
function opened({ hash = "#trouve", referrer = "https://made-up.test/", length = 2 } = {}) {
  let tap: ((e: Tap) => void) | undefined, backs = 0, prevented = 0;
  const word = { textContent: "Toutes les recettes" };
  Object.assign(globalThis, {
    document: { referrer, querySelector: () => ({ lastChild: word, addEventListener: (_: string, f: (e: Tap) => void) => { tap = f; } }) },
    location: { hash, origin: "https://made-up.test" },
    history: { length, back: () => { backs++; } },
  });
  foundBack("Résultats");
  return { says: word.textContent, touch: (more: object = {}) => { tap?.({ preventDefault: () => { prevented++; }, ...more }); return [prevented, backs]; } };
}

test("with the mark and the home as the page before: « Résultats », and a tap goes back as the phone does", () => {
  const page = opened();
  assert.equal(page.says, "Résultats");
  assert.deepEqual(page.touch({ metaKey: true }), [0, 0]); // a new tab is left to the browser
  assert.deepEqual(page.touch(), [1, 1]);
});

test("without the mark, without a page before, or after another page: « Toutes les recettes », the link as served", () => {
  for (const how of [{ hash: "" }, { referrer: "" }, { length: 1 }, { referrer: "https://elsewhere.test/" }, { referrer: "https://made-up.test/recette/made-up" }]) {
    const page = opened(how);
    assert.equal(page.says, "Toutes les recettes", JSON.stringify(how));
    assert.deepEqual(page.touch(), [0, 0]);
  }
});
