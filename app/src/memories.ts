// Her memories (design/decisions.md): what she keeps of a dish for herself, in the table `souvenir`, and
// the one comparison that says whether a text holds one. They are hers alone: nothing here may be read for a page, a
// preview, a message or a file that anyone else opens, but to ask `holdsMemory` and hold the text back. A memory is
// several rows, each whole; the newest is what it is now. Every write is one statement that holds its own conditions,
// so two at the same moment write once.

import { alone, type Reading } from "./data";
import { newId } from "./ids";
import { fold, unaccented } from "./recipes";
import { wordsOf } from "./search";

/** Where a row comes from: the message she told it in, the turn, her sign-in. */
export type From = { message?: string | null; turn?: string | null; session?: string | null };
/** A memory as it is now. `title`: its recipe's title of the day, "" when it has none. `out`: she took it out. `told_at`: the day she told it; `at`: its last change. */
export type Memory = { id: string; recipe_id: string; title: string; text: string; out: boolean; told_at: string; at: string };
/** One text a memory has, or once had. */
export type MemoryText = { id: string; recipe_id: string; text: string };

/** The row `m` is the newest of its memory. */
const NEWEST = "m.id = (SELECT max(n.id) FROM souvenir n WHERE n.souvenir = m.souvenir)";
const FIRST = "(SELECT min(f.id) FROM souvenir f WHERE f.souvenir = m.souvenir)";
const ROW = "INSERT INTO souvenir (souvenir, recipe_id, text, how, message_id, turn_id, session_id)";
const binds = (from: From) => [from.message ?? null, from.turn ?? null, from.session ?? null];

/**
 * Keeps her words for a recipe, letter for letter but for the blanks around them. `new`: a memory was made. The same
 * words are already one of that recipe's: its id, `here` when nothing was written, `out` when she had taken it out — it is
 * back. null, nothing written: no words, or no such recipe.
 */
export async function keep(env: Env, recipeId: string, words: string, from: From = {}): Promise<{ id: string; was: "new" | "here" | "out" } | null> {
  const text = words.trim(), id = newId();
  if (!text) return null;
  const same = `SELECT m.souvenir, m.how FROM souvenir m WHERE m.recipe_id = ?1 AND m.text = ?2 AND ${NEWEST} ORDER BY m.how = 'retiré', ${FIRST} LIMIT 1`;
  const [made, now] = await env.DB.batch<{ souvenir: string }>([
    env.DB.prepare(`${ROW} SELECT coalesce(s.souvenir, ?3), ?1, ?2, CASE WHEN s.how IS NULL THEN 'dit' ELSE 'remis' END, ?4, ?5, ?6
      FROM recipe r LEFT JOIN (${same}) s ON 1 WHERE r.id = ?1 AND (s.how IS NULL OR s.how = 'retiré')`).bind(recipeId, text, id, ...binds(from)),
    env.DB.prepare(same).bind(recipeId, text),
  ]);
  const kept = now!.results[0]?.souvenir;
  if (!kept) return null;
  return { id: kept, was: kept === id ? "new" : made!.meta.changes === 1 ? "out" : "here" };
}

/** Why a touch wrote nothing. */
async function why(env: Env, id: string): Promise<"none" | "out" | "in"> {
  const how = await env.DB.prepare(`SELECT m.how FROM souvenir m WHERE m.souvenir = ? AND ${NEWEST}`).bind(id).first<string>("how");
  return how === null ? "none" : how === "retiré" ? "out" : "in";
}

/**
 * Corrects a memory: a new row, whole; what it said before stays kept. `again`: it already says that, or there are no
 * words. `out`: she took it out, and a correction never brings one back. `none`: no such memory. Only `done` wrote.
 */
export async function change(env: Env, id: string, words: string, from: From = {}): Promise<"done" | "again" | "out" | "none"> {
  const done = await env.DB.prepare(`${ROW} SELECT m.souvenir, m.recipe_id, ?2, 'corrigé', ?3, ?4, ?5 FROM souvenir m
    WHERE m.souvenir = ?1 AND ${NEWEST} AND m.how <> 'retiré' AND ?2 <> '' AND m.text <> ?2`).bind(id, words.trim(), ...binds(from)).run();
  if (done.meta.changes === 1) return "done";
  const now = await why(env, id);
  return now === "in" ? "again" : now;
}

/** Takes a memory out (`out`), or puts it back: a new row, nothing deleted. `again`: it was already so. `none`: no such memory. Only `done` wrote. */
export async function take(env: Env, id: string, out: boolean, from: From = {}): Promise<"done" | "again" | "none"> {
  const done = await env.DB.prepare(`${ROW} SELECT m.souvenir, m.recipe_id, m.text, ?2, ?3, ?4, ?5 FROM souvenir m
    WHERE m.souvenir = ?1 AND ${NEWEST} AND m.how ${out ? "<>" : "="} 'retiré'`).bind(id, out ? "retiré" : "remis", ...binds(from)).run();
  return done.meta.changes === 1 ? "done" : (await why(env, id)) === "none" ? "none" : "again";
}

/**
 * Her memories as they are now, those taken out too, the last one told first — so the recipes, in the order they are
 * first met, are « the one last added to first ». Of one recipe when it is named. HER WORDS: for her, signed in, alone.
 */
export const list = (env: Env, recipeId: string | null = null) => alone(env, listReading(env, recipeId));
export const listReading = (env: Env, recipeId: string | null = null): Reading<Memory[]> => ({
  ask: [env.DB.prepare(`SELECT m.souvenir AS id, m.recipe_id, m.text, m.how, m.at, f.at AS told_at, CASE WHEN json_valid(v.body) THEN json_extract(v.body, '$.title') END AS title
    FROM souvenir m JOIN souvenir f ON f.id = ${FIRST} LEFT JOIN recipe r ON r.id = m.recipe_id
    LEFT JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version
    WHERE ${NEWEST} AND (?1 IS NULL OR m.recipe_id = ?1) ORDER BY f.id DESC`).bind(recipeId)],
  tell: ([rows]) => (rows as (Omit<Memory, "title" | "out"> & { title: unknown; how: string })[]).map(({ id, recipe_id, title, text, how, told_at, at }) =>
    ({ id, recipe_id, title: typeof title === "string" ? title.trim() : "", text, out: how === "retiré", told_at, at })),
});

/** How many memories each recipe has, by its id, those taken out left aside; a recipe with none is absent. Numbers only: what her agent is given. */
export const counts = (env: Env) => alone(env, countsReading(env));
export const countsReading = (env: Env): Reading<Map<string, number>> => ({
  ask: [env.DB.prepare(`SELECT m.recipe_id, count(*) AS n FROM souvenir m WHERE ${NEWEST} AND m.how <> 'retiré' GROUP BY m.recipe_id`)],
  tell: ([rows]) => new Map((rows as { recipe_id: string; n: number }[]).map((r) => [r.recipe_id, r.n])),
});

/**
 * Every text ever kept, of every recipe, corrected and taken out ones too, each once: what `holdsMemory` is asked with. A
 * database that fails throws: never take it for « no memory », hold the text back.
 */
export const texts = (env: Env) => alone(env, textsReading(env));
export const textsReading = (env: Env): Reading<MemoryText[]> => ({
  ask: [env.DB.prepare("SELECT souvenir AS id, recipe_id, text FROM souvenir GROUP BY souvenir, text ORDER BY min(id)")],
  tell: ([rows]) => rows as MemoryText[],
});

/**
 * What the text is. `told`: the story, the tip, a Telegram text. `cooking`: an ingredient, a step, where cooking words
 * repeat. `title`: a recipe's. `short`: the site's title, a recipe's category, its time, its servings.
 */
export type TextKind = "told" | "cooking" | "title" | "short";
/** Words in a row that make a text hold a memory; in `told` alone a shorter memory counts, whole, from three words. */
const RUN = { told: 6, cooking: 8, title: 8, short: 6 } as const, SHORTEST = 3;

/**
 * The words that say nothing by themselves of whose memory it is, folded: the ruling's list, word for word (
 * « Common words », 2). Not one is added without a ruling: a name or a place here would let every memory of it out.
 */
export const COMMON_WORDS = ("a au aux c ce cette d de des du en est et l la le les ma mes mon que un une vient fait faisait "
  + "grand mere maman mamie pere papa papi papy tante tata tatie oncle tonton soeur frere cousin cousine belle beau famille "
  + "recette recettes plat plats cuisine").split(" ");
/** Those of them that name a relative, the ruling's too: two in what a text shares with a memory, the same one twice included, tell something of the readers. */
export const RELATIVES = "mere maman mamie pere papa papi papy tante tata tatie oncle tonton soeur frere cousin cousine".split(" ");
/** Whether, where the text holds the memory's words from `from` to `to`, all that they share around it names two relatives. */
function namesTwo(words: string[], from: number, to: number, all: string[]): boolean {
  for (let at = 0; at + to - from <= all.length; at++) {
    if (words.slice(from, to).some((w, i) => all[at + i] !== w)) continue;
    let a = 0, b = to - from;
    while (from + a > 0 && at + a > 0 && words[from + a - 1] === all[at + a - 1]) a--;
    while (from + b < words.length && at + b < all.length && words[from + b] === all[at + b]) b++;
    if (words.slice(from + a, from + b).filter((w) => RELATIVES.includes(w)).length > 1) return true;
  }
  return false;
}

/** A letter or a figure the fold loses: another alphabet, « ø », « ß ». */
const LOST = /(?![a-z0-9])[\p{L}\p{Nd}]/u;
/** One character as it is compared when the fold loses it: no capital, no accent composed or apart; blanks and punctuation are nothing. */
const bare = (char: string) => char.toUpperCase().toLowerCase().normalize("NFD").replace(/[^\p{L}\p{M}\p{N}]/gu, "");
/** A text so compared, and where each of its letters comes from. */
function written(text: string): { text: string; at: number[]; to: number[] } {
  const out = { text: "", at: [] as number[], to: [] as number[] };
  let at = 0;
  for (const char of text) {
    const kept = bare(char);
    out.text += kept;
    for (let i = 0; i < kept.length; i++) { out.at.push(at); out.to.push(at + char.length); }
    at += char.length;
  }
  return out;
}

/** What is compared of a memory, worked out once for the many texts of a save: its words folded and, when the fold loses a letter of it, itself as she wrote it, with how many words that is. */
type Compared = { words: string[]; whole: { text: string; size: number } | null };
const compared = new WeakMap<object, Compared>();
function comparedOf(memory: { readonly text: string }): Compared {
  let c = compared.get(memory);
  if (!c) compared.set(memory, (c = {
    words: fold(memory.text).split(" ").filter(Boolean),
    whole: LOST.test(unaccented(memory.text)) ? { text: written(memory.text).text, size: memory.text.match(/[\p{L}\p{M}\p{N}]+/gu)!.length } : null,
  }));
  return c;
}

/**
 * The first of these memories the text holds, with the words it holds, as the text writes them; null when it holds none.
 * Held: six words of it in a row (`cooking`, `title`: eight) or, in `told` alone, the whole memory when it is shorter,
 * three words at least; folded as the search folds. A memory with even one letter the fold loses is ALSO compared as she wrote it,
 * whole, capitals, blanks and punctuation aside: in `told` whatever its length, elsewhere when it has as many words as
 * the run asked there. It sees her words, not her words told otherwise.
 * NOTHING IS EXCUSED UNLESS THE CALLER ASKS FOR IT, by one of two: memory-held.ts alone does, for a recipe or a title of
 * her site; what leaves for him, for the runner or for the context never does. A run excused is passed over, and the
 * memory's next runs are still looked for.
 * `known`: what may be read already; a run whole in one of these texts does not count.
 * `common`: given, a run that says nothing does not count: each of its words is in COMMON_WORDS or in this title, that of
 * the recipe the text stands in; "" when the text is a title itself, which its own words never excuse. Unless what the
 * text shares with the memory there names two relatives: « Tata est la mère de mon cousin » is a readers' secret.
 */
export function holdsMemory<M extends { readonly text: string }>(text: string, memories: readonly M[], { known = [], kind = "told", common }: { known?: readonly string[]; kind?: TextKind; common?: string } = {}): { memory: M; words: string } | null {
  const all = fold(text).split(" "), own = ` ${all.join(" ")} `, there = new Set(all);
  const plain = common === undefined ? null : new Set([...COMMON_WORDS, ...fold(common).split(" ")]);
  // Folded once a run is found, not before: for a save or a card these are the texts of every page of her site.
  let folded: string[] | undefined;
  const open = (run: string) => (folded ??= known.map((k) => ` ${fold(k)} `)).some((k) => k.includes(run));
  let asWritten: ReturnType<typeof written> | undefined;
  for (const memory of memories) {
    const { words, whole } = comparedOf(memory);
    if (whole && (kind === "told" || whole.size >= RUN[kind])) {
      asWritten ??= written(text);
      const at = asWritten.text.indexOf(whole.text);
      if (at >= 0 && !known.some((k) => written(k).text.includes(whole.text))) return { memory, words: text.slice(asWritten.at[at], asWritten.to[at + whole.text.length - 1]) };
    }
    const need = kind === "told" ? Math.min(RUN.told, words.length) : RUN[kind];
    if (need < SHORTEST || need > words.length || need > all.length) continue;
    // Only where as many words in a row are in the text at all, wherever they stand: the rest is never compared.
    for (let to = 1, streak = 0; to <= words.length; to++) {
      streak = there.has(words[to - 1]!) ? streak + 1 : 0;
      if (streak < need) continue;
      const from = to - need;
      let run = ` ${words.slice(from, to).join(" ")} `;
      if (!own.includes(run) || (plain && words.slice(from, to).every((w) => plain.has(w)) && !namesTwo(words, from, to, all)) || open(run)) continue;
      while (to < words.length && own.includes(`${run}${words[to]} `)) run += `${words[to++]} `;
      const at = own.slice(0, own.indexOf(run)).split(" ").length - 1, letters = wordsOf(text);
      return { memory, words: text.slice(letters[at]!.at[0], letters[at + to - from - 1]!.to.at(-1)) };
    }
  }
  return null;
}
