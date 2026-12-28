// The example recipes: content of the code, read-only, on the site for everyone until her own recipes fill it. They came with the site: never a row of `recipe`, `card`, `photo` or
// `message`, nothing in the bucket. texts.json is the texts and pictures.json each picture's size, maker and proven right
// (scripts/example-pictures.mjs); a text with no picture row is not in the feature. What she chose — all or none, one
// removed, one copied — is in kept.ts; how they are drawn, in draw.ts. This file imports nothing that runs.
//
// The size: Cloudflare's own page says 64 MiB a Worker, uncompressed, and « There is no compressed size limit »; 1 second
// for the global scope. The pictures are data
// modules: bytes beside the script, never parsed.

import PICTURES from "./pictures.json";
import TEXTS from "./texts.json";

export type Example = {
  id: string; title: string; category: string; serves: string; time: string; ingredients: readonly string[]; steps: readonly string[];
  /** `made_by`: « IA » or « photo » — what is said under it, on its page (words.ts). */
  picture: { width: number; height: number; made_by: "IA" | "photo" };
};

/** The order of a meal, for all that is not among FIRST; inside a category, the order of texts.json. */
export const MEAL = ["Apéritifs", "Entrées", "Soupes", "Plats", "Accompagnements", "Sauces", "Desserts", "Confitures", "Boissons"] as const;
/** The ones the list opens on, in this order; the others come behind one touch. One that leaves is not replaced: twelve become eleven. */
export const FIRST: readonly string[] = [
  "cake-au-jambon-et-aux-olives", "oeufs-mimosa", "veloute-de-poireaux", "poulet-basquaise-aux-poivrons-et-aux-tomates", "tomates-farcies", "quiche-aux-lardons",
  "haricots-verts-a-l-ail", "sauce-tomate", "tarte-aux-pommes", "gateau-au-yaourt", "confiture-de-fraises", "cassis",
];

const mealRank = (e: Example) => (MEAL as readonly string[]).indexOf(e.category) + 1 || MEAL.length + 1;
const firstRank = (e: Example) => (FIRST.includes(e.id) ? FIRST.indexOf(e.id) : FIRST.length);

/** Every example, in the order they are offered: FIRST, then the rest as a meal runs. (A sort keeps the file's order between equals.) */
export const EXAMPLES: readonly Example[] = TEXTS.flatMap((text): Example[] => {
  const p = PICTURES.find((row) => row.id === text.id);
  return p ? [{ ...text, picture: { width: p.width, height: p.height, made_by: p.made_by as "IA" | "photo" } }] : [];
}).sort((a, b) => firstRank(a) - firstRank(b) || mealRank(a) - mealRank(b));

const BY_ID = new Map(EXAMPLES.map((e) => [e.id, e]));
/** By its id and nothing else: a recipe of hers may bear the same title. */
export const exampleOf = (id: unknown): Example | undefined => (typeof id === "string" ? BY_ID.get(id) : undefined);
