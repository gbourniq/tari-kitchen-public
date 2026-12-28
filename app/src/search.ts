// Search, the server's part (design/decisions.md, part D): one word of hers, or several, looked for in
// her recipes and in the messages of her chat. No copy of the text, no index: everything is read in one batch, then
// folded and compared here, by the `fold` that already finds a recipe by its title. Her words come in the body of a
// POST and go nowhere else — no address, no log, no error, no query to the database. What goes back is plain text and
// offsets, counted as JavaScript counts a string: never HTML. Nothing is written.

import { NOT_TAKEN_BACK, together, type Reading } from "./data";
import { json } from "./pages";
import { bodyOf, fold, readBody, unaccented } from "./recipes";

/** What her page may ask, and how many of each it gets. */
const MIN_LETTERS = 2, MAX_CHARS = 200, MAX_WORDS = 8, MAX_FOUND = 30;
/** An extract: some 140 characters, of which some 50 before the word it is cut around. */
const EXTRACT = 140, BEFORE = 50;

/** From a character to another, the second left out. */
export type Span = [number, number];
/** A piece of her text, and where the words found stand in it. */
export type Marked = { text: string; marks: Span[] };
export type Found = {
  /**
   * `marks`: in the title; `line`: the first place that holds a word the title does not, null when it holds them all.
   * `where`: « aside » is a draft she set aside, never on her site: « Retirée de ton site. » would be untrue of it;
   * « changed » is on her site with a change not published: found in its latest text, so it leads to its card.
   */
  recipes: { id: string; title: string; marks: Span[]; line: Marked | null; where: "live" | "changed" | "draft" | "withdrawn" | "aside"; slug: string | null; card: string | null }[];
  /** `marks`: in `text`, the extract; `inText`: in the whole message, for her page to mark it there. */
  messages: ({ id: string; who: string; at: string; inText: Span[] } & Marked)[];
  /** How many there are, those not sent included. */
  found: { recipes: number; messages: number };
  /** More than eight words were typed: the first eight were looked for. Absent otherwise. */
  cut?: true;
};

/** A word of a text, folded; its i-th letter comes from what stands between `at[i]` and `to[i]` in the text as written. */
export type Word = { text: string; at: number[]; to: number[] };

/**
 * The words of `fold(text)`, each letter with where it came from: folded one character at a time. Joined by spaces they
 * ARE `fold(text)` — test-node/search-fold.test.ts holds the two together. An accent written apart belongs to the
 * letter before it, so that a mark never ends between the two.
 */
export function wordsOf(text: string): Word[] {
  const words: Word[] = [], known = new Map<string, string>();
  let word: Word | null = null, at = 0;
  for (const char of text) {
    const to = at + char.length;
    let plain = known.get(char);
    if (plain === undefined) known.set(char, (plain = unaccented(char)));
    if (plain === "" && word) word.to[word.to.length - 1] = to;
    for (const letter of plain) {
      if (!/[a-z0-9]/.test(letter)) { word = null; continue; }
      if (!word) words.push((word = { text: "", at: [], to: [] }));
      word.text += letter;
      word.at.push(at);
      word.to.push(to);
    }
    at = to;
  }
  return words;
}

/** A little word cut short before another, with either apostrophe: « l' », « d' », « qu' », « jusqu' »… never the « d' » of « aujourd'hui ». */
const ELIDED = /(?<![\p{L}\p{M}\p{N}])(?:[ldjnscmt]|(?:lors|jus|puis)?qu)['’]/giu;

/**
 * What she typed, folded, without its elided little words: « l'ortie » asks for « ortie », and finds « Tisane d'ortie ». When nothing else is left, what she typed as it is.
 */
export const askedFor = (typed: string): string => fold(typed.replace(ELIDED, " ")) || fold(typed);

/** Little words are neither asked for beside another word nor found; the home's search has the same (page/home-find.mjs). */
const LITTLE = new Set("a au aux avec d de des du en et l la le les un une".split(" "));
/** Not asked for beside another word either (« recette de crêpes »), yet found when it is asked for alone: she may look for a message that says it. */
const ASIDE = new Set([...LITTLE, "recette", "recettes"]);
/** The words looked for. Little words alone: the last is kept, as the beginning of another (« la » of « lait »). « recette de », half typed, is still « recette », never « de ». */
export function askedWords(typed: string): string[] {
  const all = askedFor(typed).split(" ").filter(Boolean), own = all.filter((word) => !ASIDE.has(word));
  if (own.length) return own;
  const said = all.filter((word) => !LITTLE.has(word));
  return (said.length ? said : all).slice(-1);
}

/**
 * How many letters of a word one asked for covers, 0 for none: its beginning — « oeuf » in « des oeufs », never in
 * « un boeuf » —, or the whole word when a plural of four letters or more was asked (« poireaux » finds « poireau »,
 * « pois » never « poivre »). No slip is forgiven here: her messages are read too.
 */
export function covers(word: string, asked: string): number {
  if (LITTLE.has(word)) return 0;
  if (word.startsWith(asked)) return asked.length;
  return asked.length > 3 && /[sx]$/.test(asked) && word === asked.slice(0, -1) ? word.length : 0;
}
const holds = (folded: string, asked: string) => folded.split(" ").some((word) => covers(word, asked) > 0);

/**
 * The words that are marked, and that an extract is cut around: all but a letter alone, unless there is nothing else.
 * « soupe à l'ail » asks for « a » too: marked, it would light « ajoute » and « avec », and the extract would be cut
 * around the first of them. A figure alone counts: « 4 oeufs ».
 */
export function telling(asked: string[]): string[] {
  const kept = asked.filter((word) => word.length > 1 || /\d/.test(word));
  return kept.length ? kept : asked;
}

/** One word found: the part of it she typed, and where the whole word ends. */
export type Hit = { mark: Span; end: number };

/** Each word of a text that a word asked for covers, in the text's order; two that fit the same word: the longer. */
export function hitsIn(text: string, asked: string[]): Hit[] {
  return wordsOf(text).flatMap((word) => {
    const letters = Math.max(0, ...asked.map((a) => covers(word.text, a)));
    return letters ? [{ mark: [word.at[0]!, word.to[letters - 1]!] as Span, end: word.to.at(-1)! }] : [];
  });
}
const marksOf = (hits: Hit[]): Span[] => hits.map((h) => h.mark);

const isSpace = (char: string | undefined) => char !== undefined && /\s/.test(char);

/**
 * Some 140 characters around one word found — the first, unless another is named — cut at a space, so never through an
 * emoji nor through a word; with no space near, right at the word found. Each line break becomes one space, so no
 * offset moves but by where the extract begins.
 */
export function extractOf(text: string, hits: Hit[], around: Hit = hits[0]!): Marked {
  const { mark: [start, stop], end } = around;
  let from = Math.max(0, Math.min(start - BEFORE, text.length - EXTRACT));
  let to = Math.max(Math.min(text.length, from + EXTRACT), stop);
  while (from > 0 && from < start && !isSpace(text[from - 1])) from++;
  // The word found is whole in the extract, unless it is longer than the extract itself: then what she typed of it is.
  const least = end <= to ? end : stop;
  while (to < text.length && to > least && !isSpace(text[to])) to--;
  while (from < start && isSpace(text[from])) from++;
  while (to > least && isSpace(text[to - 1])) to--;
  const before = text.slice(0, from).trim() ? "… " : "", after = text.slice(to).trim() ? " …" : "", moved = before.length - from;
  return {
    text: before + text.slice(from, to).replace(/[\n\r\v\f\u0085\u2028\u2029]/g, " ") + after,
    marks: marksOf(hits).filter(([a, b]) => a >= from && b <= to).map(([a, b]) => [a + moved, b + moved]),
  };
}

type MessageRow = { id: string; who: string; at: string; text: string };
type RecipeRow = { id: string; state: string; ever_published: number; published_version: number | null; latest_version: number; slug: string | null; body: string; card: string | null };

/** What she and the chat said, the newest first: neither the fixed lines nor what was taken back. */
const messagesReading = (env: Env): Reading<MessageRow[]> => ({
  ask: [env.DB.prepare(`SELECT m.id, m.who, m.at, m.text FROM message m WHERE m.fixed_id IS NULL AND ${NOT_TAKEN_BACK("m")} ORDER BY m.at DESC, m.id DESC`)],
  tell: ([rows]) => rows as MessageRow[],
});

/** Every recipe of hers, the withdrawn ones too, as its latest version has it, with its latest card. */
const recipesReading = (env: Env): Reading<RecipeRow[]> => ({
  ask: [env.DB.prepare(`SELECT r.id, r.state, r.ever_published, r.published_version, r.latest_version, r.slug, v.body, (SELECT c.id FROM card c WHERE c.recipe_id = r.id ORDER BY c.at DESC, c.id DESC LIMIT 1) AS card
    FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version`)],
  tell: ([rows]) => rows as RecipeRow[],
});

/** The recipes that hold every word, in the order they are shown; her words may be spread: one in the title, another in a step. */
export function recipesIn(rows: RecipeRow[], asked: string[]): Found["recipes"] {
  return rows.flatMap((r) => {
    const body = readBody(bodyOf(r.body)), ingredients = body.ingredients.map((i) => i.text);
    const places = [body.title, ingredients.join("\n"), body.steps.join("\n"), body.tip, body.story].map(fold);
    // How far one must read to have met every word: 0, the title is enough; 1, with the ingredients; up to 4, her story.
    let left = asked;
    const rank = places.findIndex((place) => (left = left.filter((word) => !holds(place, word))).length === 0);
    if (rank < 0) return [];
    // A letter alone never makes a line of its own: « soupe à l'ail », « Soupe d'ail » in the title, is not « Ajoute l'ail ».
    const told = telling(asked), beyond = told.filter((word) => !holds(places[0]!, word));
    const waiting = r.published_version !== null && r.published_version < r.latest_version;
    const where = r.state === "publiée" ? (waiting ? "changed" as const : "live" as const) : r.state !== "retirée" ? "draft" as const : r.ever_published ? "withdrawn" as const : "aside" as const;
    return [{ rank, found: {
      id: r.id, title: body.title, marks: marksOf(hitsIn(body.title, told)),
      line: beyond.length ? lineOf([...ingredients, ...body.steps, body.tip, body.story], told, beyond) : null,
      // An address only while it leads to the recipe, as on its card: a withdrawn one keeps its slug, and shows nothing there.
      where, slug: where === "live" ? r.slug : null, card: r.card,
    } }];
  }).sort((a, b) => a.rank - b.rank || a.found.title.localeCompare(b.found.title, "fr") || (a.found.id < b.found.id ? -1 : 1)).map((r) => r.found);
}

/** The first of these places that holds a word the title does not, cut around that word; every word found in it is marked. */
function lineOf(places: string[], asked: string[], beyond: string[]): Marked | null {
  for (const text of places) {
    const [first] = hitsIn(text, beyond);
    if (first) return extractOf(text, hitsIn(text, asked), first);
  }
  return null;
}

async function find(env: Env, asked: string[], cut: boolean): Promise<Found> {
  const all = await together(env, { recipes: recipesReading(env), messages: messagesReading(env) });
  const recipes = recipesIn(all.recipes, asked);
  const messages = all.messages.filter((m) => { const folded = fold(m.text); return asked.every((word) => holds(folded, word)); });
  return {
    recipes: recipes.slice(0, MAX_FOUND),
    messages: messages.slice(0, MAX_FOUND).map(({ id, who, at, text }) => {
      const hits = hitsIn(text, telling(asked));
      return { id, who, at, ...extractOf(text, hits), inText: marksOf(hits) };
    }),
    found: { recipes: recipes.length, messages: messages.length },
    ...(cut ? { cut } : {}),
  };
}

/** Her words, folded and split, the first eight of them (`cut` when there were more); null when there is nothing one may look for. A body that cannot be read says nothing of itself. */
async function askedIn(request: Request): Promise<{ words: string[]; cut: boolean } | null> {
  if (new URL(request.url).search) return null; // her words are never in an address
  const body = await request.json<{ q?: unknown } | null>().catch(() => null);
  if (typeof body?.q !== "string" || body.q.length > MAX_CHARS) return null;
  const words = askedWords(body.q);
  return words.join(" ").length < MIN_LETTERS ? null : { words: words.slice(0, MAX_WORDS), cut: words.length > MAX_WORDS };
}

/** `POST /cuisine/api/search`, `{ "q": "…" }`, behind her sign-in (her.ts). Refused, nothing of hers is read. */
export async function search(request: Request, env: Env): Promise<Response> {
  const asked = await askedIn(request);
  return asked ? json(await find(env, asked.words, asked.cut)) : json({ error: "bad_search" }, 400);
}

/** What her page reports of a search, the event `recherche`: kept as it is, her words cut at the length a search may have. */
export function searchEvent(data: object): object {
  const words = (data as { words?: unknown }).words;
  return typeof words === "string" ? { ...data, words: words.slice(0, MAX_CHARS) } : data;
}
