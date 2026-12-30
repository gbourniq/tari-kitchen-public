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

// --- steps joined into one. Compared, never understood.

/** A step as it is compared: one space, one case, one apostrophe, without its last full stop. */
const plain = (step: string) => step.normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase().replace(/ ?\.$/, "");
/** What may go from the front of a step: its number, and a stage's heading — never « Sauce : » or « À feu doux : ». */
const stripped = (step: string) => step.replace(/^\d{1,2} ?[.)-] (?=\p{L})/u, "").replace(/^(?:préparation|preparation|cuisson|finitions?|dressage|montage|assemblage) ?: ?/, "");
/** The part a step names, « sauce : »: said once where several of its steps follow each other. */
const part = (step: string) => /^[^:.,;\d]{1,40}? ?: ?(?=\S)/.exec(step)?.[0] ?? "";

const alike = (a: string, b: string) => unmarked(a) === unmarked(b);
/**
 * Where each step of `was` stands in `now`, by its place: as it was, or whole inside a joined step. A joined step is
 * nothing but neighbouring steps of hers, in her order, each to the letter, with a full stop between two; only a number,
 * a stage's heading, a capital, or a part's name already said just before may go. `joined`: the new steps that are one.
 */
export function standing(was: string[], now: string[]): { at: Map<number, number>; joined: Set<number> } {
  const at = new Map<number, number>(), joined = new Set<number>(), olds = was.map(plain);
  let from = 0; // her steps before it are placed, or passed over: none goes back
  now.forEach((step, j) => {
    const same = was.findIndex((w, i) => i >= from && alike(w, step));
    if (same >= 0) { at.set(same, j); from = same + 1; return; }
    const whole = stripped(plain(step));
    for (let i = from; i < olds.length; i++) {
      // The texts the steps from `i` on may make, end to end: with their headings again, or without.
      let made = [stripped(olds[i]!)];
      for (let k = i; made.length; ) {
        if (made.includes(whole)) { for (let n = i; n <= k; n++) at.set(n, j); joined.add(j); from = k + 1; return; }
        if (++k === olds.length) break;
        const next = olds[k]!, name = part(next), again = [next, stripped(next), ...(name !== "" && name === part(olds[k - 1]!) ? [next.slice(name.length)] : [])];
        made = made.flatMap((text) => [...new Set(again)].map((more) => `${text}${/[!?…]$/.test(text) ? "" : "."} ${more}`)).filter((text) => whole.startsWith(text));
      }
    }
  });
  if (joined.size) return { at, joined };
  // No step was joined: one that only changed places still stands, and of two alike, one left is one lost.
  const count = (some: string[], line: string) => some.filter((s) => alike(s, line)).length;
  was.forEach((line, i) => { if (!at.has(i) && count(now, line) > count(was.slice(0, i), line)) at.set(i, now.findIndex((n) => alike(n, line))); });
  return { at, joined };
}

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
  // Steps only joined are no difference either: what she reads on her page is what the recipe says.
  const { at, joined } = standing(page.steps.map(unmarked), now.steps.map(unmarked)), alone = (i: number) => !joined.has(at.get(i) ?? -1);
  return [
    ...said("for how many", one(page.serves, now.serves)), ...said("time", one(page.time, now.time)),
    ...said("ingredient", moved(page.ingredients.map((i) => i.text), now.ingredients.map((i) => i.text))), ...said("step", moved(page.steps.filter((_, i) => alone(i)), now.steps.filter((_, j) => !joined.has(j)))),
  ];
}

/**
 * Whether the photos stand in an order she asked for (v2.109 (c)): a field of the version's body, so it follows a
 * copied or restored version by itself; a body without it — every one written before the field — records no order of hers.
 */
export const PHOTOS_IN_HER_ORDER = "photos_in_her_order";
export const inHerOrder = (raw: Record<string, unknown>): boolean => raw[PHOTOS_IN_HER_ORDER] === true;
