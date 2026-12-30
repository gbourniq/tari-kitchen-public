// The tools, run (design/architecture.md §8): each checks its input itself — a strict schema cannot say every
// rule — writes through recipes.ts in one batch with its `turn_recipe` row, and returns a `tool_result`; a call that
// fails returns `is_error` and never throws into the loop. Publishing is her tap, never a tool.

import { isPlaceholder } from "./kinds";
import { proposeLook } from "./look/propose";
import type Anthropic from "@anthropic-ai/sdk";
import * as data from "./data";
import { EXAMPLES, exampleOf, type Example } from "./examples/index";
import * as kept from "./examples/kept";
import { isId } from "./ids";
import { PHOTOS_IN_HER_ORDER, standing, thing, unmarked } from "./lines";
import * as memories from "./memories";
import { heldBySiteTitle, newlyHeld, refusal } from "./memory-held";
import { LONGEST, afterSave, herMemories } from "./memory-tool";
import * as recipes from "./recipes";
import { WORDS } from "./words";
import * as wishCard from "./wish-card";
import { GAP_FIELDS, MAX_PHOTOS, PHOTO_KINDS, askable, missing, readBody, type Body, type GapField } from "./recipes";

/** What a tool may use of the run it is called in. */
export type RunFacts = {
  turnId: string;
  /** The photos sent as images in this run — her new ones and those shown again: the only paper pages a save may add. */
  photoIds: string[];
  /** Her last message of this run, for a wish. */
  messageId: string | null;
  /** The card of a wish she touched « Corriger » on just before (recipes.ts, `correcting`): her words then say that wish otherwise, whatever the age of the card. */
  fixing?: string | null;
  now: string;
  /** The saves this turn's guard refused, as they were asked: the same one twice ends the turn's tool calls. */
  refusedSaves?: string[];
  /** The memories that are to leave their recipe, asked for in this turn: each save of one that holds them says what is left. */
  leaving?: Set<string>;
  /** The site's last sentence on each memory this turn touched, which the reply is to end with; null, something is left to do for it first. */
  sentences?: Map<string, string | null>;
};

/** `end`: the fixed line that ends the turn, with no further call when nothing is left to say (`wish.relay`, §8). */
/** `closed`: a step on her memories that gave the site's own sentence: `whole`, nothing more is to be done or said; `noted`, a note goes with it, for her agent. */
/** `last`: the same save was refused a second time in this turn — the turn takes one more call, for words only. */
export type ToolOutcome = { result: Anthropic.ToolResultBlockParam; end?: "wish.relay"; closed?: "whole" | "noted"; last?: true };

type Input = Record<string, unknown>;

class Refused extends Error {}
/** A refusal that is COUNTED: the same call refused twice ends the turn's saving, instead of looping to the turn's cap. */
class Counted extends Refused {}
/** A save refused for what it would drop or reword of hers. */
class Unnamed extends Counted {}
/** A text that is a placeholder, not her words: counted the same way. */
class Placeheld extends Counted {}
/** A text that holds a memory she keeps for herself. */
class Hers extends Counted {}
const notHers = (words: string[]): void => {
  if (words.length) throw new Hers(refusal(words));
};
const refuse = (why: string): never => {
  throw new Refused(why);
};
const strOrNull = (v: unknown, max: number, name: string): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" || v.length > max) refuse(`${name}: a text of ${max} characters at most`);
  // Before anything is written: a placeholder is refused, by the field's name, so that the model corrects
  // within the turn. Nothing is guessed or cleaned in her place.
  if (isPlaceholder(v as string)) throw new Placeheld(`${name}: this holds a placeholder (${JSON.stringify((v as string).trim().slice(0, 20))}), not her words — send her words, or null where the field allows it`);
  return (v as string).trim();
};

export async function runTool(env: Env, call: Anthropic.ToolUseBlock, run: RunFacts): Promise<ToolOutcome> {
  const input = (call.input ?? {}) as Input;
  try {
    const tool = TOOL_RUNNERS[call.name];
    if (!tool) refuse(`unknown tool ${call.name}`);
    const { end, about, ...value } = await tool!(env, input, run);
    const line = value.end_your_reply_with;
    if (about && (typeof line === "string" || "still_in_the_recipe" in value)) {
      // Two steps on one memory each give a sentence: the last alone is said, and her agent is told so.
      const said = (run.sentences ??= new Map()), before = about.map((id) => said.get(id)).find((s) => typeof s === "string" && s !== line);
      for (const id of about) said.set(id, typeof line === "string" ? line : null);
      if (before && line) value.instead_of = `« ${before} »: say the new sentence alone, never both`;
    }
    const closed: ToolOutcome["closed"] = call.name !== "her_memories" || typeof line !== "string" ? undefined : "note" in value ? "noted" : "whole";
    return { result: { type: "tool_result", tool_use_id: call.id, content: JSON.stringify(value) }, end, closed };
  } catch (e) {
    if (!(e instanceof Refused)) console.error("tool", call.name, e instanceof Error ? e.message : String(e));
    const why = e instanceof Refused ? e.message : "the notebook could not be written just now";
    if (e instanceof Counted) {
      // The same save, refused twice: a third would be refused too, and a turn can loop so to its cap.
      const same = JSON.stringify(input);
      const again = (run.refusedSaves ??= []).includes(same);
      run.refusedSaves.push(same);
      if (again) {
        const content = e instanceof Placeheld
          ? `${why} This is the same call, refused a second time: do not call a tool again in this turn. Reply to her now in words: nothing was saved.`
          : `${why} This is the same save, refused a second time: do not call a tool again in this turn. Reply to her now in words: her recipe is as it was.`;
        return { result: { type: "tool_result", tool_use_id: call.id, is_error: true, content }, last: true };
      }
    }
    return { result: { type: "tool_result", tool_use_id: call.id, is_error: true, content: why } };
  }
}

/** `end` and `about`, the memories a step touched, are for the turn alone: neither is in what her agent is given. */
type Runner = (env: Env, input: Input, run: RunFacts) => Promise<Record<string, unknown> & { end?: "wish.relay"; about?: string[] }>;

async function knownRecipe(env: Env, id: unknown) {
  if (!isId(id)) refuse("recipe_id: an id from her recipe list or from find_recipe");
  return (await recipes.recipe(env, id as string)) ?? refuse("no recipe of hers has this id");
}

const stillMissing = (body: Body, raw: Record<string, unknown>) =>
  missing(body, raw).map((field) => ({ field, ask: askable(field, body) }));

/**
 * What a save took from a recipe that already existed: each ingredient and each step that was there and
 * is not there now, in their words, and each figure that differs — so the chat cannot lose something of hers without
 * being told, in the same run, in time to put it back. Nothing lost: nothing said.
 */
type Loss = { removed: Record<string, string[]>; changed: { was: string; now: string }[] };

/** Each ingredient and each step that was there and is not there now as it was written: gone, or there in another form. */
function lostLines(before: Body, after: Body): Loss {
  const removed: Record<string, string[]> = {};
  const changed: { was: string; now: string }[] = [];
  const lists: [string, string[], string[]][] = [
    ["ingredients", before.ingredients.map((i) => i.text), after.ingredients.map((i) => i.text)],
    ["steps", before.steps, after.steps],
  ];
  for (const [name, was, now] of lists) {
    // Steps joined into one, their words kept (« regroupe les étapes »): nothing lost, nothing to name.
    const together = name === "steps" ? standing(was, now).at : null;
    for (const [i, line] of was.entries()) {
      if (together?.has(i)) continue;
      // There still, marked or unmarked: nothing lost.
      if (!together && now.some((n) => unmarked(n) === unmarked(line))) continue;
      // The same thing with another figure — or the same line grown (« 1 gousse de vanille » → « 1 gousse de vanille
      // fendue »): changed, said with what it is now, never « removed » (the verification of the run of an earlier commit).
      const held = recipes.fold(unmarked(line));
      const same = (thing(line) ? now.find((n) => !was.includes(n) && thing(n) === thing(line)) : undefined)
        ?? (held ? now.find((n) => !was.includes(n) && ` ${recipes.fold(unmarked(n))} `.includes(` ${held} `)) : undefined);
      if (same !== undefined) changed.push({ was: line, now: same });
      else (removed[name] ??= []).push(line);
    }
  }
  return { removed, changed };
}

const stop = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`); // her line may end the sentence itself
/** A line as `remove` names it: its doubt mark, its capitals and its accents aside — the chat states the loss; it is not held to a comma. */
const named = (line: string) => recipes.fold(unmarked(line));

/**
 * The guard on her words (v2.25's next step, built on the suite's AV3; v2.74): a save of a recipe that already
 * existed which drops or rewords an ingredient or a step that `remove` does not name is refused, and writes nothing —
 * a loss needs the chat to state it, where before it needed only silence.
 */
function guard(before: Body, after: Body, remove: string[]): void {
  const stated = new Set(remove.map(named));
  const { removed, changed } = lostLines(before, after);
  const unnamed = [...Object.values(removed).flat(), ...changed.map((c) => c.was)].filter((line) => !stated.has(named(line)));
  if (!unnamed.length) return;
  throw new Unnamed(`Refused: nothing was saved. This save drops or rewords lines that remove does not name: ${unnamed.join(" · ")} `
    + "— call save_draft again with each of them back exactly as written here; only a line she asked to take out or to change goes in remove, as written here. "
    + "To join steps, copy each old step whole, one after the other in their order, a full stop between two, nothing changed or added; any other change goes in a second save.");
}

/**
 * What a save took from a recipe that already existed: each ingredient and each step that was there and
 * is not there now — each of them named by the chat in `remove`, or the save was refused — and each figure of « for
 * how many » and the time that differs, which no list holds: that one is still an order.
 */
function lost(before: Body, after: Body): Record<string, unknown> {
  const { removed, changed } = lostLines(before, after);
  const figures: { was: string; now: string }[] = [];
  for (const field of ["serves", "time"] as const) {
    if (before[field] && unmarked(before[field]) !== unmarked(after[field])) figures.push({ was: `${field}: ${before[field]}`, now: `${field}: ${after[field]}` });
  }
  const gone = Object.values(removed).flat();
  if (!gone.length && !changed.length && !figures.length) return {};
  const arrows = (list: { was: string; now: string }[]) => list.map((c) => `${c.was} → ${c.now}`).join(" · ");
  const note = [
    ...(gone.length ? [stop(`This save removed, as remove named: ${gone.join(" · ")}`)] : []),
    ...(changed.length ? [stop(`This save changed, as remove named: ${arrows(changed)}`)] : []),
    ...(figures.length ? [stop(`This save changed: ${arrows(figures)}`), "Unless that is what she said, call save_draft again now with these as they were written."] : []),
  ].join(" ");
  return { ...(gone.length ? { removed } : {}), ...(changed.length || figures.length ? { changed: [...changed, ...figures] } : {}), note };
}

const saveDraft: Runner = async (env, input, run) => {
  const given = {
    title: strOrNull(input.title, 200, "title"), category: strOrNull(input.category, 60, "category"),
    serves: strOrNull(input.serves, 60, "serves"), time: strOrNull(input.time, 60, "time"),
    tip: strOrNull(input.tip, 4000, "tip"), story: strOrNull(input.story, LONGEST, "story"),
  };
  const existing = input.recipe_id === null || input.recipe_id === undefined ? null : await knownRecipe(env, input.recipe_id);
  if (existing?.state === "retirée") refuse("this recipe is withdrawn or set aside: prepare_restore first");
  if (!existing && !given.title) refuse("a new recipe needs its title");
  const before = existing?.body ?? readBody({});
  // What the spine does not know of an older body is left in the new version too (§5, « A body is read field by field »).
  const body: Record<string, unknown> = { ...(existing?.raw ?? {}) };
  for (const [field, value] of Object.entries(given)) body[field] = value ?? before[field as keyof typeof given];
  if (!body.title) refuse("a recipe keeps a title");

  body.ingredients = before.ingredients;
  if (Array.isArray(input.ingredients)) {
    body.ingredients = input.ingredients.map((i: { text?: unknown; unsure?: unknown }) => {
      const text = strOrNull(i?.text, 300, "an ingredient") || refuse("an ingredient needs its text");
      return { text, unsure: i.unsure === true };
    });
  }
  body.steps = before.steps;
  if (Array.isArray(input.steps)) body.steps = input.steps.map((s) => strOrNull(s, 2000, "a step") || refuse("a step needs its text"));
  // Before anything is written: a line of hers that this save drops or rewords is one `remove` names, or the save is refused.
  const remove = (Array.isArray(input.remove) ? input.remove : []).map((line) => strOrNull(line, 2000, "a line of remove") ?? "");
  if (existing) guard(before, readBody(body), remove);

  // A list given replaces the whole list, as for the ingredients and the steps — an empty one takes every photo off
  // the recipe (the test run of an earlier commit, N6); null keeps them. A photo taken off stays with her message. An older version brought back may still name a photo she has taken out since: any save leaves it off,
  // given or not, and neither refuses it nor says it.
  const out = new Set((await data.photoRows(env, before.photos.map((p) => p.id))).filter((p) => p.taken_out).map((p) => p.id));
  let photos = before.photos.filter((p) => !out.has(p.id));
  let dropped = 0;
  if (Array.isArray(input.photos)) {
    photos = [];
    for (const p of input.photos as { id?: unknown; kind?: unknown }[]) {
      if (!isId(p?.id) || !(PHOTO_KINDS as readonly unknown[]).includes(p.kind)) refuse("a photo needs its id and its kind");
      const id = p.id as string;
      const kind = p.kind as string;
      if (out.has(id) || photos.some((q) => q.id === id)) continue;
      // Any redrawn photo of hers, by its id — not only this run's (gap 7): one she sent before can be attached now.
      const held = before.photos.some((q) => q.id === id);
      // Nor is one she took out of her thread put on a recipe behind her back: refused in the words this
      // refusal always had — the model is told nothing of a photo taken out.
      const [row] = held ? [] : await data.photoRows(env, [id]);
      if (!held && (row?.original !== 0 || row.taken_out)) refuse(`photo ${id} is not a photo of hers that can be shown`);
      // A paper page is attached only by a run that can read it: one no longer shown would go in with
      // none of its words. A photo of the dish has no words to lose; a page the recipe already holds is given freely.
      if (!held && kind === "recette papier" && !run.photoIds.includes(id)) {
        refuse("This page is no longer shown to you, so its words cannot be read: nothing was saved. Tell her plainly that you no longer see that page — not that something failed or that you could not do it — and ask her, in the same short reply, to send it again.");
      }
      if (photos.length >= MAX_PHOTOS) dropped += 1;
      else photos.push({ id, kind });
    }
  }
  body.photos = photos;
  // (v2.109 (c)) The list is stored as given, never sorted here: only the chat knows whether she said an order.
  // Once she has, the recipe remembers it — a later save that forgets to say so does not lose it — until it has no photo.
  if (Array.isArray(input.photos) && input[PHOTOS_IN_HER_ORDER] === true) body[PHOTOS_IN_HER_ORDER] = true;
  if (!photos.length) delete body[PHOTOS_IN_HER_ORDER];

  // The counts never go back, and the time a field was last asked is the server's (§5, « later »). They are history,
  // not a version: each one given is written as an event, and never into the body.
  const later: Body["later"] = { ...before.later };
  const told: Body["later"] = {};
  for (const l of Array.isArray(input.later) ? (input.later as { field?: unknown; asked?: unknown; later?: unknown }[]) : []) {
    if (!(GAP_FIELDS as readonly unknown[]).includes(l?.field)) refuse("later: a field of the list");
    const field = l.field as GapField;
    const old = later[field] ?? { asked: 0, later: 0, last_asked: null };
    const asked = Math.max(old.asked, Number.isInteger(l.asked) ? (l.asked as number) : 0);
    later[field] = { asked, later: Math.max(old.later, Number.isInteger(l.later) ? (l.later as number) : 0), last_asked: asked > old.asked ? run.now : old.last_asked };
    told[field] = later[field];
  }
  delete body.later;
  // A save that gives `later` alone writes its events and nothing more: no version, no card, none of her words.
  const givesAField = Object.values(given).some((v) => v !== null) || [input.ingredients, input.steps, input.photos].some(Array.isArray);
  if (existing && !givesAField) {
    if (!Object.keys(told).length) refuse("nothing to save: give a field of the recipe, or later");
    await recipes.addLater(env, run.turnId, existing.id, told);
    return {
      id: existing.id, version: existing.latest_version, state: existing.state, missing: stillMissing({ ...before, later }, existing.raw), photos: before.photos,
      note: "Recorded. The recipe itself is unchanged: no new version, no card.",
    };
  }
  // Nothing of her messages goes into a version: they are kept whole beside it, and the version names its
  // turn. A memory told in the same breath as a quantity would go with them, into every night's `recettes/*.md`. What an
  // older version holds of them stays as it is, with the rest the spine does not know.

  // The whole body, not the fields given alone: what her newest version already held is set aside. Memories that cannot
  // be read are no « no memory »: the reading throws, and the save fails as an ordinary failure.
  notHers(await newlyHeld(env, existing?.id ?? null, readBody(body), existing ? before : null));

  const saved = existing ? await recipes.addVersion(env, run.turnId, existing.id, body, "save_draft", told) : await recipes.createRecipe(env, run.turnId, body, told);
  const after = { ...readBody(body), later };
  return {
    id: saved.id, version: saved.version, state: saved.state, missing: stillMissing(after, body), photos,
    ...(dropped ? { photos_not_attached: dropped, why: `a recipe holds ${MAX_PHOTOS} photos at most` } : {}),
    ...(existing ? lost(before, after) : {}),
    // The save is written: a fault here never says that it was not.
    ...(existing ? await afterSave(env, existing, after, run.leaving ?? new Set<string>()).catch((e) => { console.error("memories", e instanceof Error ? e.message : String(e)); return {}; }) : {}),
  };
};

const findRecipe: Runner = async (env, input, run) => {
  // By id — that recipe whole, whatever its title — or by her words; one of the two, never both (§8, v2.24).
  const words = strOrNull(input.words, 300, "words");
  const byId = input.recipe_id !== null && input.recipe_id !== undefined;
  if (byId === Boolean(words)) refuse("give words or recipe_id: one of the two, the other null");
  const found = byId ? [await knownRecipe(env, input.recipe_id)] : recipes.findIn(await recipes.recipes(env), words as string);
  const [first] = found;
  if (!first) return { matches: [] };
  await recipes.touchRecipe(env, run.turnId, first.id, "find_recipe");
  const { later: _later, words: _words, ...fields } = first.body;
  return {
    matches: found.map((r) => ({
      id: r.id, title: r.body.title, state: r.state, latest_version: r.latest_version, published_version: r.published_version,
    })),
    first: { id: first.id, ...fields, missing: stillMissing(first.body, first.raw), versions: await recipes.versions(env, first.id) },
  };
};

const prepareWithdrawal: Runner = async (env, input, run) => {
  const r = await knownRecipe(env, input.recipe_id);
  if (r.state === "retirée") refuse("this recipe is already withdrawn or set aside");
  if (r.ever_published === 0) {
    await recipes.setAside(env, run.turnId, r.id, "retirée", "prepare_withdrawal");
    return { done: "mise de côté", note: "No card and no tap: it was never on her site." };
  }
  const card = await recipes.prepareCard(env, run.turnId, "retrait", r.id, r.published_version ?? r.latest_version, "prepare_withdrawal");
  return { card, note: "The card is shown; nothing leaves her site before her tap." };
};

const prepareRestore: Runner = async (env, input, run) => {
  const r = await knownRecipe(env, input.recipe_id);
  if (r.ever_published === 0 && r.state === "retirée") {
    await recipes.setAside(env, run.turnId, r.id, "brouillon", "prepare_restore");
    return { done: "ressortie", note: "No card and no tap: it is a brouillon again." };
  }
  if (r.ever_published === 0) {
    // Never published (§8, v2.18): nothing is on her site, so the version is brought back at once — copied whole as
    // the next version, photos included, under the ordinary card. The « later » counts are not in a body.
    const named = input.version === null || input.version === undefined ? null : input.version;
    if (named !== null && (!Number.isInteger(named) || (named as number) < 1 || (named as number) >= r.latest_version)) refuse("version: an earlier version of this recipe");
    const was = (await recipes.versionBefore(env, r.id, named as number | null)) ?? refuse("this recipe has no earlier version to bring back");
    const { later: _old, ...body } = was.body;
    const saved = await recipes.addVersion(env, run.turnId, r.id, body, "prepare_restore");
    // What it now holds, by number: the reply cannot say more than is true.
    const holds = { ...readBody(body), later: r.body.later };
    // A photo she has taken out of her thread is on no card: it is not counted.
    const out = (await data.photoRows(env, holds.photos.map((p) => p.id))).filter((p) => p.taken_out).length;
    return {
      done: `revenue à la version ${was.n}`, version: saved.version, state: saved.state,
      now: { title: holds.title, ingredients: holds.ingredients.length, steps: holds.steps.length, photos: holds.photos.length - out },
      missing: stillMissing(holds, body), note: "Done at once, no tap: it was never on her site.",
    };
  }
  let version: number | null = null;
  if (input.version !== null && input.version !== undefined) {
    if (!Number.isInteger(input.version) || (input.version as number) < 1 || (input.version as number) > r.latest_version) refuse("version: one of this recipe's versions");
    version = input.version as number;
  } else if (r.state === "retirée") version = r.published_version; // a withdrawn recipe: its last published version (§5)
  else version = await recipes.publishedBefore(env, r.id, r.published_version);
  if (version === null) refuse("her site never showed another version of this recipe: give the version to bring back");
  if (r.state === "publiée" && version === r.published_version && r.latest_version === r.published_version) refuse("her site already shows this version");
  const was = await recipes.versionBody(env, r.id, version as number);
  const card = await recipes.prepareCard(env, run.turnId, "remise", r.id, version as number, "prepare_restore");
  const done = { card, version, as_it_was_on: was?.at ?? null, note: "The card is shown; nothing changes on her site before her tap." };
  // Her tap makes this version the newest: a later change she never published then leaves « À compléter ». It is kept, and she is told —
  // but not when it is the version her site shows: she is getting rid of that change (v2.192 A 4).
  if ((r.state === "publiée" && version === r.published_version) || r.latest_version <= (r.published_version ?? 0) || (version as number) >= r.latest_version) return done;
  return { ...done, left_out: { version: r.latest_version, why: "her last change, never published: this card brings the recipe back without it; it is kept, and can be brought back by its number" }, end_your_reply_with: WORDS["restore.without"] };
};

const noteWish: Runner = async (env, input, run) => {
  const words = strOrNull(input.words, 4000, "words") || refuse("words: her words, verbatim");
  const summary = strOrNull(input.summary, 300, "summary") ?? "";
  if (input.kind !== "souhait" && input.kind !== "problème" && input.kind !== "pour Guillaume") refuse("kind: souhait, problème or pour Guillaume");
  const kind = input.kind as string;
  if (kind === "souhait") return wishStep(env, input, run, words as string, summary);
  await recipes.addWish(env, run.turnId, run.messageId, kind, words as string, summary);
  // The note is read only when the turn goes on, for another step of the same answer (turn.ts).
  if (kind === "pour Guillaume") return { noted: true, note: "The site tells her so itself, before your reply: do not say it. Say what else you did for her in this turn, in a sentence, and end as end_your_reply_with says where a step gave one.", end: "wish.relay" };
  // Something that does not work: as for a wish, the chat speaks again — the help first, then this
  // sentence. A message for him ends the turn on its line, with no room for help. He is told from him.ts.
  return { noted: true, end_your_reply_with: WORDS["wish.problem"] };
};
/** A wish: offered on its card, and written only at her answer — never in the turn that offers it (wish-card.ts). */
async function wishStep(env: Env, input: Input, run: RunFacts, words: string, summary: string): Promise<Record<string, unknown>> {
  const card = strOrNull(input.card, 64, "card") || null;
  if (input.step === "offer") {
    if (!summary) refuse("summary: the wish in three to seven words, for its card");
    const made = await wishCard.offer(env, run, { words, summary, replaces: card }) ?? refuse("card: the id of an open card, from the wish cards listed, or empty for a new wish; nothing was offered");
    return { offered: true, card: made, note: "Its card stands under your reply, with the wish and the question: repeat neither. Nothing is noted yet: never say that it is." };
  }
  if (input.step !== "yes" && input.step !== "no") refuse("step: offer, yes or no");
  if (!card) refuse("card: the id of the open card she answers");
  const yes = input.step === "yes", done = await wishCard.answer(env, card!, yes, run);
  // Open, and offered before this turn: it is not the card she has just been shown.
  if (done === "none" && await wishCard.openBefore(env, card!, run.turnId)) refuse("this card is too old to be answered in words, only by her touch: nothing was written. If this message of hers asks for that wish to be noted now, offer it again with note_wish, step offer and this card's id; otherwise her yes or no is about something else: leave the card alone");
  if (done === "none") refuse("no such card was open before this message of hers: only she says yes or no, after she has seen the card; nothing was noted");
  // Answered already, by her touch or in a turn that was cut: the same answer is a yes, or a no, all the same.
  if (done === "again" && await wishCard.stateOf(env, card!) !== (yes ? "notée" : "refusée")) refuse("that card is no longer open; nothing was changed. If she wants this wish noted now, offer it again");
  // One sentence ends the reply, whatever she answered to each of two cards: a wish noted is the one to say.
  return { noted: yes, end_your_reply_with: WORDS[yes || await wishCard.saidYes(env, run.turnId) ? "wish.noted" : "wish.no"] };
}

/**
 * The examples that came with the site (src/examples/): the titles reach the model here, by `list`, in the one turn that
 * needs them, and never in its context. An example is known by its id: a recipe of hers may bear the same title.
 */
const exampleRecipes: Runner = async (env, input, run) => {
  const by = { turn: run.turnId }, action = input.action;
  const one = () => exampleOf(input.example_id) ?? refuse("example_id: an id from this tool's list");
  const titles = (some: Example[]) => Object.fromEntries(some.map((e) => [e.id, e.title]));
  if (action === "copy") {
    const example = one(), done = await kept.copy(env, example, { turn: run.turnId }), r = await knownRecipe(env, done.id);
    const { later: _later, words: _words, ...fields } = r.body;
    return {
      id: r.id, version: r.latest_version, state: r.state, ...fields, missing: stillMissing(r.body, r.raw),
      note: done.made ? "Her copy, line for line, with its card. Make the change she asked for, if any, with save_draft. End your reply without a question."
        : "She already has a copy of this example: this one, as it now is. No second one was made.",
    };
  }
  if (action === "hide") await kept.hide(env, one().id, by);
  else if (action === "bring_back") await kept.bringBack(env, by, input.example_id ? one().id : null);
  else if (action === "show_all") await kept.showAll(env, by);
  else if (action === "remove_all") await kept.removeAll(env, by);
  else if (action !== "list") refuse("action: list, copy, hide, bring_back, show_all or remove_all");
  const now = await kept.shelf(env);
  if (action !== "list") return { done: action, all_removed: now.allRemoved, left_on_her_site: now.shown.length, removed_one_by_one: now.removed.length };
  // With all of them removed, each may still be copied: their titles are given all the same.
  const free = EXAMPLES.filter((e) => !now.copied.has(e.id) && !now.removed.includes(e));
  return { all_removed: now.allRemoved, examples: titles(free), removed_one_by_one: titles(now.removed), copied_into: Object.fromEntries(now.copied) };
};

/** Her memories: its input checked here, the rest in memory-tool.ts. */
const memoriesOfHers: Runner = async (env, input, run) => {
  const given = (key: string, max: number) => strOrNull(input[key], max, key) ?? "";
  const { leaving, ...r } = await herMemories(env, {
    action: input.action, recipe: given("recipe_id", 64), memory: given("memory_id", 64), words: given("words", LONGEST), clear: input.clear === true,
  }, run);
  if ("refused" in r) return refuse(String(r.refused));
  const { memory_id } = r as Record<string, unknown>;
  if (leaving) (run.leaving ??= new Set()).add(String(memory_id));
  return { ...r, ...(memory_id ? { about: [String(memory_id)] } : {}) };
};

const TOOL_RUNNERS: Record<string, Runner> = {
  her_memories: memoriesOfHers,
  example_recipes: exampleRecipes,
  save_draft: saveDraft, find_recipe: findRecipe, prepare_withdrawal: prepareWithdrawal, prepare_restore: prepareRestore, note_wish: noteWish,
  // The five settings: a proposed look and its card — a tool never approves; only her tap keeps a look.
  propose_look: async (env, input, run) => {
    // Her site's title is read by everyone, on every page: six words of a memory are enough, where a recipe's takes eight.
    if (typeof input.title === "string" && input.title.trim()) notHers(heldBySiteTitle(input.title, await memories.texts(env)));
    const r = await proposeLook(env, input, run.turnId);
    return "refused" in r ? refuse(r.refused) : r;
  },
};
