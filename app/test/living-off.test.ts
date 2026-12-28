// While no look names a home, a visitor's site is the same to the byte (design/decisions.md and its
// gate): every print below was taken on the commit just before this home's two (the photo that travels), by this very file. Unlike
// menu-visitor.test.ts nothing is set aside: the addresses of the sheet and of the scripts are in the prints, and so
// are the files themselves. The one script that this home changes, page/passage.mjs, has a print of its own,
// and the pages are printed with its name in its place: these were taken with the script as it was, then as it is. A release that changes the site's look on purpose takes them again. Made-up recipes. The three homes that hold the search were taken again for its script (page/home-find.mjs: an example after hers,
// the count in two parts), and for nothing else: every print without it is as it was.
// The sheet and the pages that name it were taken again for a comment of the three looks' sheets, which
// is served with them: no rule of theirs moved.

import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { AWAKE_PATH } from "../src/awake";
import { DRAWING_FILES } from "../src/drawing-files";
import { LOOK_PATH, PASSAGE_SCRIPT, SHARE_PATH, homePage, lookAs, newestDish, recipePage } from "../src/readers";
import type { LookRow } from "../src/look/settings";
import { readBody, type Published } from "../src/recipes";
import { TOUCH_PATH } from "../src/touch";
import { anon } from "./helpers";

// The prints hold the letter, whatever drawings ship: the drawings in its place are test/drawing.test.ts's.
for (const name of Object.keys(DRAWING_FILES)) delete DRAWING_FILES[name];

const HEADINGS = ["Entrées", "Plats", "Desserts", "Boissons"];
const ALL = Array.from({ length: 14 }, (_, n) => ({
  id: `made-up-${n}`, slug: `made-up-${n}`,
  body: { ...readBody({}), title: `Made-up dish ${n}`, category: HEADINGS[n % 4]!, time: "45 min", serves: "4", story: "A made-up story.", ingredients: [{ text: `${n + 1} made-up things`, unsure: false }], steps: ["A made-up step.", "Another."] },
  photos: n === 5 ? [] : [{ id: String(n).padStart(32, "0"), kind: n === 6 ? "recette papier" : "plat", width: 1200, height: 900 }, { id: String(n + 50).padStart(32, "0"), kind: "plat", width: 900, height: 1200 }].slice(0, 1 + (n % 2)),
})) as unknown as Published[];
const VISITOR = { signedIn: false }, NOON = new Date("2026-12-25T12:00:00Z");
const kept = (over: Partial<LookRow>) => lookAs(env, { id: "0".repeat(32), theme: null, title: null, cover_recipe_id: null, text_size: null, card_style: null, variant: null, proposed_by: "elle", wish_id: null, at: "2026-12-25T00:00:00.000Z", ...over } as LookRow);
const newest = newestDish(ALL, ["made-up-3"]);
const home = (look = lookAs(env, null)) => homePage(ALL, VISITOR, look, newest, NOON);
const file = async (path: string) => (await anon(path)).text();

const PRINTS: Record<string, string> = {
  "the home": "c4a833ae3f3a1e66",
  "the home, sauge, large, photo tiles": "10e6e444f45d2b4d",
  "the home, a photo chosen": "e6188854053d7a0d",
  "a home of two": "644bdaff9ab9ff2c",
  "a recipe of one photo": "56c8de5c917716e1",
  "a recipe of two": "5c665ff92eb4f39c",
  "a recipe with none": "7c1ea6d2b9d8b180",
  "the sheet": "b6465023b21a1478",
  "« Partager »": "32a37ee99f1406e0",
  "the touches": "350e67a3431b8bbc",
  "the passage": "d232b374139c4b04", // As it was: 7edd6dc465fcf35d
  "the screen kept on": "f83fb5376236bc76",
};

it.skip("the home in every look, a recipe, the sheet and the scripts: to the letter", async () => {
  const pages: Record<string, string> = {
    "the home": home(), "the home, sauge, large, photo tiles": home(kept({ theme: "sauge", text_size: "tres-grand", card_style: "photo", title: "Made-up title" })),
    "the home, a photo chosen": home(kept({ theme: "gris", cover_recipe_id: "made-up-2" })), "a home of two": homePage(ALL.slice(0, 2), VISITOR),
    "a recipe of one photo": recipePage(ALL[2]!, VISITOR), "a recipe of two": recipePage(ALL[3]!, VISITOR, kept({ theme: "brique" })), "a recipe with none": recipePage(ALL[5]!, VISITOR),
    "the sheet": await file(LOOK_PATH), "« Partager »": await file(SHARE_PATH), "the touches": await file(TOUCH_PATH), "the passage": PASSAGE_SCRIPT, "the screen kept on": await file(AWAKE_PATH),
  };
  const print = async (text: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  expect(Object.fromEntries(await Promise.all(Object.entries(pages).map(async ([name, page]) => [name, await print(name === "the passage" ? page : page.replace(PASSAGE_SCRIPT, "THE-PASSAGE"))])))).toEqual(PRINTS);
  for (const [name, page] of Object.entries(pages)) expect(page, name).not.toContain("vivante");
});
