// What the site does with a text that holds a memory of hers (design/decisions.md, points 2 and 3), by the
// one comparison of memories.ts: which words of a recipe hold one, and the refusal her agent is given; and the sentence
// said in place of a text that would leave for him or for the wish runner. Nothing here ever says a word of a memory that
// the text it was given did not already say.

import { TURNS_BEFORE, alone, together, type Reading } from "./data";
import { counts, holdsMemory, texts, textsReading, type MemoryText, type TextKind } from "./memories";
import { bodyOf, readBody, type Body } from "./recipes";
import { WORDS } from "./words";

/** Words of a text that are a memory of hers, and the field they stand in. */
export type Held = { field: string; words: string };
type Text = { field: string; kind: TextKind; text: string };
/** A recipe's texts, as a version or a card has them. */
export type Texts = Omit<Body, "photos" | "later" | "words">;
/** Every text of a recipe that a page shows, and how each is compared. */
export const textsOf = (b: Texts): Text[] => [
  { field: "title", kind: "title", text: b.title }, ...(["category", "serves", "time"] as const).map((field): Text => ({ field, kind: "short", text: b[field] })),
  { field: "tip", kind: "told", text: b.tip }, { field: "story", kind: "told", text: b.story },
  ...b.ingredients.map((i): Text => ({ field: "an ingredient", kind: "cooking", text: i.text })),
  ...b.steps.map((text): Text => ({ field: "a step", kind: "cooking", text })),
];

/**
 * The words of these texts that are a memory of hers, each with its field. THE ONE PLACE THAT EXCUSES a run which says
 * nothing (« Common words », 2): `title`, the title of the recipe they stand in, never excuses itself; null, no run is
 * excused for saying nothing. `known`: for a field, what may be read already, whose runs do not count either.
 */
function heldOf(some: Text[], memories: readonly { readonly text: string }[], title: string | null, known: (field: string) => readonly string[]): Held[] {
  const found: Held[] = [];
  for (const { field, kind, text } of some) {
    // One by one from the first found: a text may hold several, and all of them are named at once.
    for (let from = 0; text && from < memories.length;) {
      const one = holdsMemory(text, memories.slice(from), { known: known(field), kind, common: title === null ? undefined : field === "title" ? "" : title });
      if (!one) break;
      if (!found.some((f) => f.words === one.words)) found.push({ field, words: one.words });
      from = memories.indexOf(one.memory, from) + 1;
    }
  }
  return found;
}

/** What a recipe's texts hold of these memories; `title`: the one that excuses its own words, everywhere but in the title itself. */
export const heldBy = (body: Texts, memories: readonly { readonly text: string }[], title = body.title) => heldOf(textsOf(body), memories, title, beside(title));
/** The same, its title left out: a dish's name inside a memory of that dish is not one left in the recipe, and her agent is never asked to change it for that. */
export const heldBeside = (body: Texts, memories: readonly { readonly text: string }[], title = body.title) => heldOf(textsOf(body).filter((t) => t.field !== "title"), memories, title, beside(title));
/**
 * What the memory's OWN recipe holds of it, when the site speaks to her of it (« In the memory's own recipe… »): neither
 * the list nor the title's single words excuse anything, or « Il n'est pas sur ton site » would be false of « C'est la
 * recette de ma grand-mère. ». A run that stands whole in the title does not count: the title alone never decides.
 */
export const heldHere = (body: Texts, memories: readonly { readonly text: string }[], title = body.title) => heldOf(textsOf(body).filter((t) => t.field !== "title"), memories, null, () => [title]);
const beside = (title: string, known: readonly string[] = []) => (field: string) => (field === "title" ? known : [...known, title]);
const wordsOf = (b: Texts) => textsOf(b).map((t) => t.text).filter(Boolean);

/** A recipe as her site shows it now: its published version; `next`: its newest one, when that is another, which her next « Publier » would show. */
export type Page = { id: string; body: Body; next: Body | null };
/** Every page of her site; `forCards`: none when no card waits for her touch or she has no memory, where nothing is compared. */
export const pagesReading = (env: Env, forCards = false): Reading<Page[]> => ({
  ask: [env.DB.prepare(`SELECT r.id, v.body, w.body AS next FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version
    LEFT JOIN recipe_version w ON w.recipe_id = r.id AND w.n = r.latest_version AND w.n <> v.n
    WHERE r.state = 'publiée'${forCards ? " AND EXISTS (SELECT 1 FROM souvenir) AND EXISTS (SELECT 1 FROM card WHERE state = 'ouverte' AND kind IN ('recette', 'remise'))" : ""} ORDER BY r.at, r.id`)],
  tell: ([rows]) => rows!.map((row) => ({ id: String(row.id), body: readBody(bodyOf(row.body)), next: row.next === null ? null : readBody(bodyOf(row.next)) })),
});
/**
 * What any visitor can read already on the pages of the other recipes, AND WILL STILL READ after her next « Publier »
 * there (« Common words », 3): a text that the newest version changed or took out excuses nothing, since the memory may
 * be about to leave. NEVER this recipe's own page: a story just taken out of it, not yet unpublished, would come back.
 */
const onOtherPages = (pages: readonly Page[], recipeId: string | null) => pages.flatMap((p) => {
  if (p.id === recipeId) return [];
  const stays = p.next && new Set(wordsOf(p.next));
  return wordsOf(p.body).filter((t) => !stays || stays.has(t));
});

/**
 * Which recipes' pages on her site show the words of a memory, by their ids; none: her site does not show it. Each page
 * by its own published title, and another page excuses nothing (« Aussi sur ton site », and the end of a reply). A
 * reading: for a page that asks other things at once. `own`: the memory's own recipe, whose page is read with no excuse.
 */
export type OnHerSite = (memory: { readonly text: string }, own?: string) => string[];
export const onHerSite = (env: Env) => alone(env, onHerSiteReading(env));
export const onHerSiteReading = (env: Env): Reading<OnHerSite> => {
  const { ask, tell } = pagesReading(env);
  return { ask, tell: (rows) => { const pages = tell(rows); return (memory, own) => pages.filter((p) => (p.id === own ? heldHere : heldBy)(p.body, [memory]).length > 0).map((p) => p.id); } };
};

/**
 * What a save would put into a recipe of a memory of hers: neither in its newest version, `before` (null: a new recipe),
 * nor on another recipe's page. Her site is read only when something is found. A database that fails throws: nothing is
 * then taken for « no memory », and the save fails.
 */
export async function newlyHeld(env: Env, recipeId: string | null, after: Body, before: Body | null): Promise<string[]> {
  const memories = await texts(env), was = before ? wordsOf(before) : [];
  const held = (known: string[]) => heldOf(textsOf(after), memories, after.title, () => known).map((h) => h.words);
  const found = held(was);
  return found.length ? held([...was, ...onOtherPages(await alone(env, pagesReading(env)), recipeId)]) : found;
}

/** Whether the touch on a card would put on her site a memory it does not show now, on that recipe's page or on another. */
export function exposes(card: Texts & { recipe: string }, memories: readonly MemoryText[], pages: readonly Page[]): boolean {
  const now = pages.find((p) => p.id === card.recipe);
  return heldOf(textsOf(card), memories, card.title, beside(card.title, [...(now ? wordsOf(now.body) : []), ...onOtherPages(pages, card.recipe)])).length > 0;
}

/** Her site's own title: read by everyone, in no recipe, so that only the common words are excused. */
export const heldBySiteTitle = (title: string, memories: readonly MemoryText[]) => heldOf([{ field: "title", kind: "short", text: title }], memories, "", () => []).map((h) => h.words);

/** The ruling's own text. It quotes the words found, as the refused text writes them: her agent had just sent them. */
export const refusal = (words: string[]) =>
  `Refused: nothing was saved. These words are a memory she keeps for herself: « ${words.join(" » · « ")} ». Save again without them. `
  + "If she has said she wants everyone to read them in this recipe: once it is saved, her_memories, keep them for this recipe, clear true, then to_recipe. "
  + `If she gave them for the recipe and has not been told, end your reply with: « ${WORDS["memory.left"]} »`;

// --- what leaves for him, or for the runner's machine

/** In place of a text that holds a memory; and of any text at all when her memories could not be read. */
export const NOT_QUOTED = "Her words are not quoted here: part of them is a memory she keeps for herself.";
export const NOT_CHECKED = "Her words are not quoted here: the site could not check them.";
/**
 * A turn that is not known to have finished what it had to keep: it runs, it failed or was cut, or it was stopped while it
 * still asked for tools. A memory she told in it may be in no table, so what it noted cannot be compared: `NOT_CHECKED`
 * stands for it. SQL, `turn` naming the turn's id; a row with no turn, or whose turn is gone, is not one.
 */
export const UNSETTLED = (turn: string) => `EXISTS (SELECT 1 FROM turn u WHERE u.id = ${turn} AND (u.status <> 'fait'
  OR EXISTS (SELECT 1 FROM event s WHERE s.kind = 'alerte' AND s.turn_id = u.id AND json_extract(s.data, '$.cause') IN ('six appels', 'sauvegarde refusée'))))`;

/**
 * Every text that may not leave: her memories (`texts`), and the words her agent asked to keep in a turn that also noted a
 * wish, a problem or a message for him, whether they were kept or refused. Throws when they cannot be read.
 */
export async function guarded(env: Env): Promise<{ readonly text: string }[]> {
  const asked: Reading<{ text: string }[]> = {
    ask: [env.DB.prepare(`SELECT DISTINCT json_extract(b.value, '$.input.words') AS text FROM model_call c, json_each(CASE WHEN json_valid(c.reply) THEN c.reply ELSE '[]' END) b
      WHERE c.turn_id IN (SELECT turn_id FROM wish UNION SELECT turn_id FROM event WHERE kind = 'souhait proposé') AND b.type = 'object' AND json_extract(b.value, '$.name') = 'her_memories' AND json_type(b.value, '$.input.words') = 'text'`)],
    tell: ([rows]) => rows as { text: string }[],
  };
  const all = await together(env, { kept: textsReading(env), asked });
  return [...all.kept, ...all.asked];
}

/** The sentence that takes the place of these texts, or null when they may leave. Asked with each text WHOLE, before it is shortened. */
export type InPlace = (...whole: string[]) => string | null;

/** Reads her memories once, for the texts of one message. Here nothing is excused, neither common words nor what her site shows: the cost is one sentence not quoted. Never throws: what cannot be read is said, and nothing is quoted. */
export async function quoting(env: Env): Promise<InPlace> {
  const all = await guarded(env).catch((e) => { console.error("memories", e instanceof Error ? e.message : String(e)); return null; });
  return (...whole) => (all === null ? NOT_CHECKED : whole.some((text) => holdsMemory(text, all)) ? NOT_QUOTED : null);
}

// --- what her agent is given at each turn, and kept with it (`turn_context`)

/** In place of a text of hers, or of a reply, that the context would repeat. */
export const UNSAID = "(not repeated here: part of it may be a memory she keeps for herself)";
const DONE: Record<string, string> = { dit: "kept", remis: "put back", "corrigé": "corrected", "retiré": "taken out" };
/** Of one kept, again or not, by a turn cut before the save that was to take its words out of the recipe. */
const TO_LEAVE = "; if she asked for it to leave the recipe, that is still to do: check, then save_draft without it";

/**
 * How many memories each recipe has; what the turns that took these messages before this one did with a memory, by its
 * id; and `unsaid`, which every text of hers in the context goes through. Her memories unreadable: no number, nothing
 * repeated, and her message is answered all the same.
 */
export async function forContext(env: Env, turnId: string): Promise<{ counts: Map<string, number>; saved: string[]; unsaid: (text: string) => string }> {
  const instead = await quoting(env);
  const unsaid = (text: string) => (instead(text) ? UNSAID : text);
  try {
    const { results } = await env.DB.prepare(`SELECT souvenir, recipe_id, how FROM souvenir WHERE turn_id IN ${TURNS_BEFORE} ORDER BY id`).bind(turnId).all<{ souvenir: string; recipe_id: string; how: string }>();
    return { counts: await counts(env), saved: results.map((r) => `a memory [${r.souvenir}] for recipe [${r.recipe_id}], ${DONE[r.how] ?? "changed"} by her_memories${r.how === "dit" || r.how === "remis" ? TO_LEAVE : ""}`), unsaid };
  } catch (e) {
    console.error("memories", e instanceof Error ? e.message : String(e));
    return { counts: new Map(), saved: [], unsaid };
  }
}
