// Two versions of a recipe compared line by line: what makes two lines the same thing with another figure (the guard on
// her words, tools.ts), and what differs between her site and the newest version (design/decisions.md).

import { fold, type Body } from "./recipes";

/** A line without its doubt mark: « Cuire 35 minutes (à vérifier). » is the line it marks, not another one. */
export const unmarked = (line: string) => line.replace(/\s*\(à vérifier\)/g, "").replace(/\s+/g, " ").trim();
/**
 * A line without its figures and their units, folded: « 3 œufs » and « 4 œufs », « 75 cl de lait » and « 1 l de lait »
 * are the same thing with another figure (the test run of an earlier commit, n-p).
 */
export const thing = (line: string) => fold(unmarked(line).replace(/[½¼¾]/g, "1"))
  .replace(/\b[0-9]+(?: [0-9]+)?(?: (?:kg|g|mg|cl|ml|dl|l|litres?|c a (?:soupe|cafe)|cuilleres? a (?:soupe|cafe)|min|minutes?|h|heures?|c|degres?)\b)?/g, " ")
  .replace(/\s+/g, " ").trim();

/** …and without the link before its name: « 100 g de beurre » and « beurre ». */
const name = (line: string) => thing(line).replace(/^(?:de l|de la|de|du|des|d) /, "");
const NONE = "not there";

/** Each line of `was` that is no longer there as it was, with the one that stands for it now; then what is new. One line stands for one line only. */
function moved(was: string[], now: string[]): [string, string][] {
  const free = new Set(now.keys()), to = new Map<number, number>();
  const pair = (same: (a: string, b: string) => boolean) => was.forEach((a, i) => {
    const j = to.has(i) ? undefined : [...free].find((k) => same(a, now[k]!));
    if (j !== undefined) { to.set(i, j); free.delete(j); }
  });
  const alike = (a: string, b: string) => unmarked(a).toLowerCase() === unmarked(b).toLowerCase();
  pair(alike);
  pair((a, b) => name(a) !== "" && name(a) === name(b));
  pair((a, b) => fold(unmarked(a)) !== "" && fold(unmarked(b)).startsWith(`${fold(unmarked(a))} `)); // the same line, grown
  return [
    ...was.flatMap((a, i): [string, string][] => { const j = to.get(i); return j === undefined ? [[a, NONE]] : alike(a, now[j]!) ? [] : [[a, now[j]!]]; }),
    ...[...free].map((j): [string, string] => [NONE, now[j]!]),
  ];
}

/** What differs between the version her page shows and the newest: for how many, the time, the ingredients, the steps, each « on her page → now ». A doubt mark alone is no difference. */
export function differences(page: Body, now: Body): string[] {
  const one = (a: string, b: string): [string, string][] => (unmarked(a) === unmarked(b) ? [] : [[a || NONE, b || NONE]]);
  const said = (what: string, pairs: [string, string][]) => pairs.map((p) => `${what}: ${p.map((line) => line.replace(/\s+/g, " ").trim()).join(" → ")}`);
  return [
    ...said("for how many", one(page.serves, now.serves)), ...said("time", one(page.time, now.time)),
    ...said("ingredient", moved(page.ingredients.map((i) => i.text), now.ingredients.map((i) => i.text))), ...said("step", moved(page.steps, now.steps)),
  ];
}

/**
 * Whether the photos stand in an order she asked for (v2.109 (c)): a field of the version's body, so it follows a
 * copied or restored version by itself; a body without it — every one written before the field — records no order of hers.
 */
export const PHOTOS_IN_HER_ORDER = "photos_in_her_order";
export const inHerOrder = (raw: Record<string, unknown>): boolean => raw[PHOTOS_IN_HER_ORDER] === true;
