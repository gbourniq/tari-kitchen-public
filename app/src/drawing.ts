// The drawing that stands for a recipe without a photo (design/decisions.md, 8: fourteen, and that is
// the whole). It takes the letter's place in the home's rows, and nowhere else. The choice is from the published title
// and category alone, nothing stored. A drawing never contradicts the title: every word of it must be known to the
// drawing (its own words, the small words, the free words), else the letter — a word we do not know is taken for a food.
// The casserole alone stands for a title that names no dish of the table and nothing never cooked in one, in « Plats »
// and « Accompagnements » only. A drawing whose file is not there keeps the letter too.

import { DRAWING_FILES } from "./drawing-files";
import { esc } from "./pages";
import { fold } from "./recipes";

/** The names of the fourteen, each the name of its file. */
export const DRAWINGS = [
  "tarte", "tarte-salee", "gateau", "crepes", "clafoutis", "creme", "biscuits", "confiture",
  "gratin", "salade", "pates", "soupes", "boissons", "cocotte",
] as const;
export type Drawing = (typeof DRAWINGS)[number];

/** Where the casserole may stand; any other category keeps the letter, one we do not know too (her agent makes up its name). */
const CASSEROLE = new Set(["plats", "accompagnements"]);
/** Never cooked in a casserole: one of these words in the title gives the letter. */
const NO_CASSEROLE = [
  "pizza calzone focaccia fougasse bruschetta pissaladière flammekueche pain brioche baguette sandwich croque panini burger hamburger dog hotdog wrap tacos burrito fajita quesadilla kebab naan galette blini gaufre pancake cake feuilleté feuilletée friand nem samoussa beignet accra rouleau",
  "œuf omelette tortilla frittata soufflé",
  "sushi maki sashimi carpaccio tartare ceviche poke cru crue râpé râpée crudité coleslaw rémoulade taboulé gaspacho houmous guacamole tzatziki tapenade terrine vinaigrette mayonnaise aïoli ketchup pesto",
  "steak entrecôte bavette escalope brochette frite chips nugget frit pané panée poêlé poêlée grillé grillée barbecue plancha wok four papillote raclette",
].join(" ");

/** The ruling's table: the drawing, the words that name its dish, the other words it knows, and where it stands — `only` there, or anywhere `but` there. */
const DISHES: { drawing: Drawing; dish: string; other?: string; any?: boolean; only?: string[]; but?: string[] }[] = [
  { drawing: "tarte", dish: "tarte tartelette", other: "fruit", only: ["desserts"] },
  { drawing: "tarte-salee", dish: "tarte quiche tourte", only: ["aperitifs", "entrees", "plats", "accompagnements"] },
  { drawing: "gateau", dish: "gateau", other: "yaourt vanille citron orange", only: ["desserts"] },
  { drawing: "crepes", dish: "crepe", other: "sucre", only: ["desserts"] },
  { drawing: "clafoutis", dish: "clafoutis", other: "cerise", only: ["desserts"] },
  { drawing: "creme", dish: "mousse", other: "chocolat", only: ["desserts"] },
  { drawing: "biscuits", dish: "biscuit", only: ["desserts"] },
  { drawing: "confiture", dish: "confiture", other: "fraise framboise cerise groseille", but: ["entrees", "plats"] },
  { drawing: "pates", dish: "pâtes tagliatelle", other: "tomate basilic", but: ["desserts"] },
  { drawing: "salade", dish: "salade", other: "composee tomate concombre", but: ["desserts"] },
  { drawing: "soupes", dish: "soupe veloute potage", other: "potiron courge citrouille butternut carotte legume creme", but: ["desserts"] },
  { drawing: "boissons", dish: "cassis", only: ["boissons"] },
  { drawing: "gratin", dish: "gratin parmentier lasagne", any: true, but: ["desserts", "soupes", "sauces", "boissons"] }, // only its crust is seen
];

/** Read with its accent, or « pâtés » would be pasta. */
const ACCENTED = "pâtes";
/** The small words, as they are written without accents: no plural is made of them. */
const SMALL = new Set("de du des d a au aux la le les l et en ma mon mes".split(" "));
const FREE = "maison facile simple rapide traditionnel lundi mardi mercredi jeudi vendredi samedi dimanche printemps ete automne hiver saison fete noel paques anniversaire chandeleur";
/** Whoever gave the recipe: the one word that follows is taken for their name, whatever it is (« grand-mère » is read apart). */
const PEOPLE = "maman mamie papa papi tante oncle";

/** A word of the title: as the search reads it, and as it is written, accents kept. */
type Word = { read: string; written: string };
/** Whether a word is one of the list, its plural too. */
const one = (list: string) => {
  const each = list.split(" ").map((w) => ({ accented: w === ACCENTED, word: new RegExp(`^${fold(w)}[sx]?$`) }));
  return ({ read, written }: Word) => each.some((e) => e.word.test(read) && (!e.accented || written === ACCENTED));
};
const free = one(FREE), person = one(PEOPLE), grand = one("grand"), mere = one("mere"), fruits = one("fruit"), rouges = one("rouge");
const never = one(NO_CASSEROLE), parmentier = one("parmentier"), hachis = one("hachis"), crusted = one("gratin lasagne");
const READ = DISHES.map((d) => ({
  ...d, named: one(d.dish), own: one(d.other ? `${d.dish} ${d.other}` : d.dish),
  stands: (where: string) => (d.only ? d.only.includes(where) : !d.but?.includes(where)),
}));

/** Every word known to this drawing: its own, a small one, a free one, or the name after whoever gave the recipe. */
function allKnown(words: Word[], d: (typeof READ)[number]): boolean {
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!, next = words[i + 1];
    if (next && grand(w) && mere(next)) i += 2; // « grand-mère Lise »: the two, then the name
    else if (person(w)) i += 1;
    else if (next && d.drawing === "confiture" && fruits(w) && rouges(next)) i += 1; // « fruits rouges », the two together
    else if (!d.own(w) && !SMALL.has(w.read) && !free(w)) return false;
  }
  return true;
}

/** « Parmentier » is the dish when it comes first, small words aside, or right after « hachis »; elsewhere it means « with potatoes ». */
const isGratin = (words: Word[]) => words.some(crusted)
  || words.some((w, i) => parmentier(w) && (words.slice(0, i).every((b) => SMALL.has(b.read)) || hachis(words[i - 1]!)));

/** The drawing for a recipe, from its title and its category alone; null: the letter. */
export function drawingOf(title: string, category: string): Drawing | null {
  const folded = fold(category), where = folded === "dessert" ? "desserts" : folded;
  // The title's words as the search parts them, their accents kept; then the same words without.
  const words = [...title.toLowerCase().normalize("NFC")].map((c) => (fold(c) ? c : " ")).join("").trim().split(/ +/)
    .map((written) => ({ written, read: fold(written) }));
  const dishes = READ.filter((d) => words.some(d.named));
  if (!dishes.length) return CASSEROLE.has(where) && !words.some(never) ? "cocotte" : null;
  // A dish of the table that is refused gives the letter, never the casserole.
  return dishes.find((d) => d.stands(where) && (d.any ? isGratin(words) : allKnown(words, d)))?.drawing ?? null;
}

const named = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16);
/** Each file read once: a home draws a row for each recipe. */
const prints = new Map<string, string>();
const pathOf = (name: string, file: string) => {
  if (!prints.has(file)) prints.set(file, named(file));
  return `/dessin-${name}-${prints.get(file)}.webp`;
};

/** A drawing's address, or null when its file is not there. */
export function drawingPath(name: Drawing): string | null {
  const file = DRAWING_FILES[name];
  return file === undefined ? null : pathOf(name, file);
}

/** A drawing's file at its address, or null for any other: kept a year, its name changing with its bytes. */
export function drawingFile(path: string): Response | null {
  const file = DRAWINGS.map((n) => DRAWING_FILES[n]).find((f, i) => f !== undefined && pathOf(DRAWINGS[i]!, f) === path);
  return file === undefined ? null
    : new Response(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
}

/**
 * A drawing's size, 82 % of the letter's ground, written on the picture: a rule in the site's sheet would change the
 * address of that sheet, and so every page, for a drawing most pages do not have (test/living-off.test.ts).
 * Its height is asked as the least one: a photo tile (`cards-photo`) then keeps its 4 to 3, which a height in % stretched.
 */
const SIZE = "display:block;width:82%;height:0;min-height:82%;margin:auto;object-fit:contain";

/**
 * What stands in a row for a recipe without a photo: its drawing where there is one, else its letter. `ground`: the
 * letter's own colour class; `later`: the attributes of a photo asked for late. A drawing that does not arrive gives
 * the letter back.
 */
export function letterThumb(title: string, category: string, ground = "", later = ""): string {
  const letter = esc((title[0] ?? "").toUpperCase()), name = drawingOf(title, category), path = name && drawingPath(name);
  if (!path) return `<span class="thumb letter${ground}" aria-hidden="true">${letter}</span>`;
  return `<span class="thumb letter${ground}" aria-hidden="true" data-l="${letter}">`
    + `<img class="dessin" src="${path}" alt="" width="208" height="208" style="${SIZE}"${later} onerror="this.parentNode.textContent=this.parentNode.dataset.l"></span>`;
}
