// `her_memories`, run (design/decisions.md, points 3 and 4): a memory kept, listed, corrected, taken out,
// put back, or copied by the site into its recipe. What a step gives back ends her agent's reply with the site's own words
// (`end_your_reply_with`), or says what is left to do; only `list` says a word of a memory. The input is checked by
// tools.ts; a refusal is given back as `refused`, as look/propose.ts does, and holds nothing of hers either.

import * as data from "./data";
import { isId } from "./ids";
import { PHOTOS_IN_HER_ORDER } from "./lines";
import * as memories from "./memories";
import { heldBeside, heldHere, onHerSite, type Held } from "./memory-held";
import * as recipes from "./recipes";
import { parisTime } from "./request";
import { WORDS } from "./words";

type Run = { turnId: string; messageId: string | null };
type Answer = Record<string, unknown> | { refused: string };
const refused = (why: string) => ({ refused: why });
/** As long as a recipe's story may be: tools.ts holds both to it. */
export const LONGEST = 8000;

const NONE = "memory_id: an id from list; no memory of hers has this one";
const OUT = "she took this memory out: nothing was changed. put_back first, only if she asks for it";

/** What is left for her agent to do when a recipe still holds the words of a memory. */
const left = (held: Held[], note: string) => ({ still_in_the_recipe: held, note });
const TAKE_OUT = "It is kept. The newest version of that recipe still holds these words: call save_draft for it now without them, an empty string where nothing is left. The answer says when they are gone.";
const HERE = "It is kept, and that recipe already holds these words. If she answers yes: keep again, the same words, clear true, then save_draft that recipe without them. If no: change nothing.";
const ELSEWHERE = "Pages of her other recipes (also_on_her_site) show these words: ask her nothing. Only if she then wants them out, save_draft such a recipe without them.";
const OPENED = "You opened a recipe with its title alone for it: say so in a few words, before that sentence.";

/** That recipe was opened for this memory: its first version, still its title alone, saved in this turn or in one that took the same messages. */
async function opened(env: Env, r: recipes.RecipeRow, turnId: string): Promise<boolean> {
  const { ingredients, steps, tip, story } = r.body;
  if (r.latest_version !== 1 || ingredients.length || steps.length || tip || story) return false;
  return (await env.DB.prepare(`SELECT 1 FROM recipe_version WHERE recipe_id = ?2 AND n = 1 AND (turn_id = ?1 OR turn_id IN ${data.TURNS_BEFORE})`).bind(turnId, r.id).first()) !== null;
}

/** The other recipes whose pages on her site show a memory: their ids, for her agent alone, should she then want the words out of there. */
const elsewhere = (others: string[]) => (others.length ? { also_on_her_site: others } : {});

/**
 * A memory kept, and the site's words that are true of it: where the recipe holds these words already, where her site
 * shows them. `clear`: she has said for whom. `leaving`: the recipe still holds the words, and she wants them for herself
 * (tools.ts says, at each save, what is left).
 */
async function keep(env: Env, r: recipes.RecipeRow, words: string, clear: boolean, run: Run): Promise<Answer & { leaving?: true }> {
  // Read before anything is written: a fault here never says of a memory that was kept that it was not.
  const shown = (await onHerSite(env))({ text: words }, r.id), here = shown.includes(r.id), others = shown.filter((id) => id !== r.id);
  const kept = await memories.keep(env, r.id, words, { message: run.messageId, turn: run.turnId });
  if (!kept) return refused("words: the memory, in her own words");
  type End = "memory.kept" | "memory.ask" | "memory.opened" | "memory.leaves" | "memory.elsewhere" | "memory.here.site" | "memory.here.draft";
  const its = { memory_id: kept.id, recipe_id: r.id, ...elsewhere(others) }, end = (key: End) => ({ ...its, end_your_reply_with: WORDS[key] });
  // What another page already shows needs no question, and « Il n'est pas sur ton site » would be false.
  const another = () => ({ ...end("memory.elsewhere"), note: ELSEWHERE });
  if (r.state === "retirée") return others.length ? another() : end("memory.kept"); // on no page, and nothing to put it into
  const held = heldHere(r.body, [{ text: words }]);
  if (held.length) {
    if (clear) return { ...its, ...left(held, TAKE_OUT), leaving: true };
    // « mais pas encore sur ton site » would be false too when another page shows them.
    return { ...end(here || others.length ? "memory.here.site" : "memory.here.draft"), ...left(held, HERE) };
  }
  if (here) return end("memory.leaves"); // whatever `clear` says: they have left the recipe, and only her « Publier » is missing
  // The memory is written: a fault here never says that it was not. That a recipe was opened for it is then left unsaid.
  const fresh = await opened(env, r, run.turnId).catch((e) => { console.error("memories", e instanceof Error ? e.message : String(e)); return false; });
  if (fresh && clear) return end("memory.opened");
  const said = others.length ? another() : end(clear ? "memory.kept" : "memory.ask");
  return fresh ? { ...said, note: [OPENED, ...("note" in said ? [said.note] : [])].join(" ") } : said;
}

/**
 * What a save that has just been written changed for the memories she keeps OF THIS RECIPE, another dish's memory never
 * ending a correction: `end_your_reply_with` when its newest version held one and holds it no more. `leaving`: the memories she asked, in this
 * turn, to have leave a recipe; what is left of them in this one is named, until it is gone. `about`: the memories it speaks of.
 */
export async function afterSave(env: Env, before: recipes.RecipeRow, after: recipes.Body, leaving: ReadonlySet<string>): Promise<Record<string, unknown> & { about?: string[] }> {
  // Both by the title from before: words the new title would excuse have not left the recipe. Nothing else is excused for
  // those she asked to leave it; for the others the common words are, so that an ordinary correction does not end on one.
  const title = before.body.title, held = (body: recipes.Body, m: memories.Memory) => (leaving.has(m.id) ? heldHere : heldBeside)(body, [m], title).length > 0;
  const some = (await memories.list(env, before.id)).filter((m) => !m.out && held(before.body, m));
  const asked = some.filter((m) => leaving.has(m.id)), still = heldHere(after, asked, title);
  if (still.length) return { ...left(still, TAKE_OUT), about: asked.map((m) => m.id) };
  const gone = some.filter((m) => !held(after, m));
  if (!gone.length) return {};
  const site = await onHerSite(env), shown = [...new Set(gone.flatMap((m) => site(m, before.id)))];
  return { ...elsewhere(shown.filter((id) => id !== before.id)), about: gone.map((m) => m.id), end_your_reply_with: WORDS[shown.includes(before.id) ? "memory.leaves" : "memory.moved"] };
}

/** The site copies it, letter for letter, at the end of the newest version's story: a new version with its card. Her agent never carries the words. */
async function toRecipe(env: Env, memory: memories.Memory, run: Run): Promise<Answer> {
  if (memory.out) return refused(OUT);
  const r = await recipes.recipe(env, memory.recipe_id);
  if (!r || r.state === "retirée") return refused("the recipe of this memory is withdrawn or set aside: nothing was changed. prepare_restore first, only if she asks for it");
  const its = { memory_id: memory.id, recipe_id: r.id };
  if (r.body.story.includes(memory.text)) {
    return r.state === "publiée" && r.published_version === r.latest_version ? { ...its, note: "Nothing to do: it is already on her site, in the story of that recipe." }
      : { ...its, version: r.latest_version, end_your_reply_with: WORDS["memory.shared"] };
  }
  // What this memory said before a correction gives its place to what it says now; a few words alone may stand there by chance.
  const was = (await memories.texts(env)).filter((t) => t.id === memory.id && recipes.fold(t.text).split(" ").length >= 6 && r.body.story.includes(t.text)).at(-1);
  const story = was ? r.body.story.replace(was.text, () => memory.text) : r.body.story ? `${r.body.story}\n\n${memory.text}` : memory.text;
  if (story.length > LONGEST) return refused("the story of that recipe has no room left for it: nothing was changed");
  // As for any save: the counts are no part of a version, and a photo she has taken out since is left off (tools.ts).
  const out = new Set((await data.photoRows(env, r.body.photos.map((p) => p.id))).filter((p) => p.taken_out).map((p) => p.id));
  const photos = r.body.photos.filter((p) => !out.has(p.id));
  const { later: _later, ...body } = { ...r.raw, story, photos } as Record<string, unknown>;
  if (!photos.length) delete body[PHOTOS_IN_HER_ORDER];
  const saved = await recipes.addVersion(env, run.turnId, r.id, body, "her_memories");
  return { ...its, version: saved.version, state: saved.state, note: "The site copied it, with its card: her « Publier » decides.", end_your_reply_with: WORDS["memory.shared"] };
}

/** One call of the tool. `recipe` and `memory`: ids as given; `words`: trimmed. */
export async function herMemories(env: Env, asked: { action: unknown; recipe: string; memory: string; words: string; clear: boolean }, run: Run): Promise<Answer & { leaving?: true }> {
  const { action, words } = asked, from = { message: run.messageId, turn: run.turnId };
  if (action === "keep" || action === "list") {
    const r = isId(asked.recipe) ? await recipes.recipe(env, asked.recipe) : null;
    if (!r) return refused("recipe_id: an id from her recipe list. If she has no recipe for that dish, save_draft its title alone first");
    if (action === "keep") return words ? keep(env, r, words, asked.clear, run) : refused("words: the memory, in her own words");
    const all = await memories.list(env, r.id);
    return { recipe_id: r.id, memories: all.map((m) => ({ memory_id: m.id, words: m.text, told: parisTime(m.told_at).slice(0, 10), taken_out: m.out })), note: "Never repeat one in your reply." };
  }
  const memory = isId(asked.memory) ? (await memories.list(env)).find((m) => m.id === asked.memory) : undefined;
  if (action !== "change" && action !== "take_out" && action !== "put_back" && action !== "to_recipe") return refused("action: keep, list, change, take_out, put_back or to_recipe");
  if (!memory) return refused(NONE);
  const end = (key: "memory.fixed" | "memory.out" | "memory.again") => ({ memory_id: memory.id, end_your_reply_with: WORDS[key] });
  if (action === "to_recipe") return toRecipe(env, memory, run);
  if (action === "change") {
    if (!words) return refused("words: the whole memory again, corrected");
    // A fragment sent in place of the whole would hide the rest from her for good: at least half of its words must still be there.
    const now = new Set(recipes.fold(words).split(" ")), was = recipes.fold(memory.text).split(" ").filter(Boolean);
    if (!memory.out && was.filter((w) => now.has(w)).length * 2 < was.length) return refused("nothing was changed: most of this memory is missing from words. Send the whole of it, corrected. If she wants it told quite differently: keep the new one, then take_out this one");
    return (await memories.change(env, memory.id, words, from)) === "out" ? refused(OUT) : end("memory.fixed");
  }
  const out = action === "take_out", shown = out ? (await onHerSite(env))(memory, memory.recipe_id) : [];
  await memories.take(env, memory.id, out, from);
  return { ...end(out ? "memory.out" : "memory.again"), ...(shown.length ? { ...elsewhere(shown), note: "Her site still shows these words, in the recipes of also_on_her_site: say so in a few words before that sentence, and that you can take them out if she asks." } : {}) };
}
