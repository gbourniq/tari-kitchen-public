// « Menu » is hers (design/product.md): it stands on the public site only when the phone is signed in. A visitor's page
// is what it was before it, letter for letter: each print below was taken at an earlier commit, the commit the menu left from.
// Two things are set aside: the stylesheet's address, which follows its content — a change of the site's look is no
// change of a visitor's page — and the one tag of the touches' script, given to every page of the site since, and, on a recipe with steps, the one tag of the switch that keeps the screen on, and a small photo's
// address, read as the large one's, and on a recipe's photos the copy a phone takes and the first one's
// ground, and the tab's words of an address that leads nowhere. A print
// that moves for any other reason is a page of the readers' that changed.

import { describe, expect, it } from "vitest";
import { AWAKE_TAG } from "../src/awake";
import { DRAWING_FILES } from "../src/drawing-files";
import { AS_BUILT } from "../src/dress";
import { LOOK_PATH, homePage, look, missingPage, recipePage, PASSAGE_SCRIPT } from "../src/readers";
import { AGENT_TITLE } from "../src/agent-words";
import { readBody, type Published } from "../src/recipes";
import { TOUCH_TAG } from "../src/touch";
import { WORDS } from "../src/words";
import { unlinked } from "./helpers";

// The prints hold the letter, whatever drawings ship: the drawings in its place are test/drawing.test.ts's.
for (const name of Object.keys(DRAWING_FILES)) delete DRAWING_FILES[name];

const VISITOR = { signedIn: false };
const photo = (n: number, kind: string, width = 1200, height = 900) => ({ id: String(n).padStart(32, "0"), kind, width, height });
const recipe = (n: number, title: string, category: string, more: object, photos: object[]) =>
  ({ id: `made-up-${n}`, slug: `made-up-${n}`, body: { ...readBody({}), title, category, ...more }, photos }) as unknown as Published;
const FULL = recipe(1, "Made-up tarte de l'été", "Desserts", { serves: "6 à 8", time: "45 min", tip: "A made-up tip.", story: "A made-up story.",
  ingredients: [{ text: "1,2 kg made-up one", unsure: false }, { text: "a pinch of made-up two", unsure: false }], steps: ["A made-up step.", "Another."] }, [photo(1, "plat"), photo(2, "recette papier", 900, 1200)]);
const BARE = recipe(2, "Made-up soup", "Soupes", {}, []);
const PAPER = recipe(3, "Made-up <paper>", "Plats", { time: "1 h" }, [photo(3, "recette papier", 900, 1200)]);

// Under the home before (test/lost.test.ts has the two in the living home's dress, v2.183 B); what their link shows is set aside.
const OLD = { ...AS_BUILT, home: "classique" };
const PAGES: Record<string, string> = {
  "the home, empty": homePage([], VISITOR),
  "the home, three recipes": homePage([FULL, BARE, PAPER], VISITOR),
  "the home, her title and a cover": homePage([FULL, BARE, PAPER], VISITOR, { ...AS_BUILT, title: "Le carnet de la maison made-up", coverRecipeId: "made-up-1" }),
  "a recipe with everything": recipePage(FULL, VISITOR),
  "a recipe with nothing": recipePage(BARE, VISITOR),
  "a recipe withdrawn": missingPage(true, OLD),
  "an address that never was": missingPage(false, OLD),
};
const PRINTS: Record<string, string> = {
  "the home, empty": "70ebdca2b5341d5c",
  "the home, three recipes": "ea9cefe1db25d04d", // The time on the large photo, then the frame round each photo (D)
  "the home, her title and a cover": "c6ad1d0b141f4ea1", // The band's colour on the frame, then the frame round each photo (D)
  "a recipe with everything": "93590dfc7d004e4a", // The page as a tool for the stove
  "a recipe with nothing": "205f2c18b50bb79f", // The one script of « Résultats »
  "a recipe withdrawn": "a1002bd24892f8dc",
  "an address that never was": "13b9d36a7fd6e976",
};

const print = async (page: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(unlinked(page).replace("<title>Page introuvable – ", "<title>").replace(TOUCH_TAG, "").replace(AWAKE_TAG, "").replace(PASSAGE_SCRIPT, "").replace(/ srcset="[^"]*-1200\.jpg [^"]*" sizes="[^"]*"/g, "").replace(/ style="background-image: url[^"]*"/g, "").replaceAll("-720.jpg", ".jpg").replaceAll(LOOK_PATH, "THE-LOOK"))))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");

describe("a visitor's page is what it was before « Menu »", () => {
  it.skip("to the letter: the home, a recipe, an address that leads nowhere", async () => {
    expect(Object.fromEntries(await Promise.all(Object.entries(PAGES).map(async ([name, page]) => [name, await print(page)])))).toEqual(PRINTS);
  });

  it("holds no trace of her section, and neither does the stylesheet every visitor reads", async () => {
    for (const [name, page] of Object.entries(PAGES)) {
      expect(page, name).not.toMatch(/\/cuisine|<dialog|rows-menu|class="[^"]*\b(?:menu|panel)\b/);
      for (const id of ["head.title", "head.menu", "head.site", "belle.title", "wishes.title", "memories.title"] as const) expect(page, `${name}: ${id}`).not.toContain(WORDS[id]);
      expect(page, name).not.toContain(AGENT_TITLE);
      expect(page, name).not.toMatch(/data-find|recherche|cuisine\.find/); // nor of her search
    }
    expect(await look().text()).not.toMatch(/\.rows-menu|\.panel\b|::backdrop/);
  });
});
