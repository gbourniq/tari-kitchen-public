// `her_memories` (design/decisions.md, points 3 and 4), run by the loop against the strict stub: its six
// actions, the site's words each answer ends the reply with, the copy into a recipe, a story she wants for herself; and
// what we thought of to get a memory out by it. Every memory, name, dish and photo is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { newId } from "../src/ids";
import * as memories from "../src/memories";
import { onHerSite } from "../src/memory-held";
import { TOOLS } from "../src/prompt";
import * as recipes from "../src/recipes";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, anon, call, ended, fakeJpeg, publish, rows, send, toolResult, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

const ask = (block: object) => ({ body: message([block], "tool_use") });
const say = (words: string) => ({ body: message([text(words)]) });
const hers = (action: string, input: object = {}) => tool("her_memories", `toolu_${newId().slice(0, 8)}`, { action, recipe_id: "", memory_id: "", words: "", clear: true, ...input });
const save = (input: Record<string, unknown>) => saveDraft(`toolu_${newId().slice(0, 8)}`, input);

/** One turn with these calls: her words, a photo with them if given; what each call gave back. */
async function turn(calls: object[], words = "Un mot inventé.", photo?: Uint8Array) {
  const stub = stubModel([...calls.map(ask), say("Une réponse inventée.")]);
  const sent = await send(words, photo);
  expect((await ended(sent.turn)).status).toBe("fait");
  return { ...sent, stub, results: calls.map((_, i) => toolResult(stub.sent[i + 1]!)) };
}
const one = async (block: object) => (await turn([block])).results[0]!;
let n = 0;
async function dish(more: Record<string, unknown> = {}): Promise<string> {
  return (await one(save({ title: `Plat inventé numéro ${++n}`, ingredients: [{ text: "300 g de farine", unsure: false }], steps: ["Étaler la pâte."], ...more }))).value.id as string;
}
const kept = (id: string) => rows<{ souvenir: string; text: string; how: string; message_id: string | null; turn_id: string | null }>("SELECT souvenir, text, how, message_id, turn_id FROM souvenir WHERE recipe_id = ? ORDER BY id", id);
const story = async (id: string) => (await recipes.recipe(env, id))!.body.story;
const ends = (key: string) => ({ end_your_reply_with: (WORDS as Record<string, string>)[key] });
/** All the versions of every recipe, as one text. */
const bodies = async () => (await rows<{ body: string }>("SELECT body FROM recipe_version")).map((r) => r.body).join("\n");

describe("the tool", () => {
  it("is the eighth, strict, the ruling's to the letter, with no field that may be null", () => {
    expect(TOOLS).toHaveLength(8);
    const it_ = TOOLS.at(-1)!;
    expect([it_.name, it_.strict]).toEqual(["her_memories", true]);
    const p = it_.input_schema.properties as Record<string, { type: unknown; enum?: string[] }>;
    expect(Object.keys(p)).toEqual(["action", "recipe_id", "memory_id", "words", "clear"]);
    expect(p.action!.enum).toEqual(["keep", "list", "change", "take_out", "put_back", "to_recipe"]);
    expect(Object.values(p).map((f) => f.type)).toEqual(["string", "string", "string", "string", "boolean"]);
  });
});

describe("keep", () => {
  it("said for her: kept word for word, tied to her message and the turn; the answer names it by its id, and never says it again", async () => {
    const id = await dish(), words = "Ma tante Alphonsine\nriait si fort qu'on l'entendait du jardin.";
    const { results, messageId, turn: t } = await turn([hers("keep", { recipe_id: id, words: `  ${words} ` })]);
    const rows_ = await kept(id);
    expect(rows_).toEqual([{ souvenir: expect.any(String), text: words, how: "dit", message_id: messageId, turn_id: t }]);
    expect(results[0]!.value).toEqual({ memory_id: rows_[0]!.souvenir, recipe_id: id, ...ends("memory.kept") });
    expect(await recipes.versions(env, id)).toHaveLength(1); // the recipe is not touched
  });
  it("not said for whom: kept first, then the one question", async () => {
    const id = await dish();
    expect((await one(hers("keep", { recipe_id: id, words: "Le facteur de Morteroche en voulait toujours une part.", clear: false }))).value).toMatchObject(ends("memory.ask"));
    expect(await kept(id)).toHaveLength(1);
  });
  it("no recipe for that dish: its title alone just before, a draft, and it is said; the question first when she has not said for whom; a whole recipe told in the same turn is no recipe « opened »", async () => {
    const words = (i: number) => `Souvenir inventé numéro ${i}, avec Barnabousse et son accordéon.`;
    /** The recipe saved, then its id, known once that call is answered, given to the next. */
    const inOneTurn = async (title: string, more: Record<string, unknown>, clear: boolean, i: number) => {
      const stub: ReturnType<typeof stubModel> = stubModel([ask(save({ title, ...more })),
        { get body() { return message([hers("keep", { recipe_id: toolResult(stub.sent[1]!).value.id, words: words(i), clear })], "tool_use"); } }, say("Une réponse inventée.")]);
      await send("Un mot inventé.");
      return toolResult(stub.sent[2]!).value;
    };
    expect(await inOneTurn("Tourte ouverte, inventée", {}, true, 1)).toMatchObject(ends("memory.opened"));
    const asked = await inOneTurn("Autre tourte ouverte, inventée", {}, false, 2);
    expect(asked).toMatchObject({ ...ends("memory.ask"), note: expect.stringContaining("opened") });
    expect(await inOneTurn("Tourte racontée entière, inventée", { steps: ["Étaler la pâte."] }, true, 3)).toMatchObject(ends("memory.kept"));
    // The same recipe, still empty, in a later turn: it is hers since then, and nothing was opened for this memory.
    const [open] = await rows<{ id: string }>("SELECT recipe_id AS id FROM recipe_version WHERE json_extract(body, '$.title') = 'Tourte ouverte, inventée'");
    expect((await one(hers("keep", { recipe_id: open!.id, words: words(4) }))).value).toMatchObject(ends("memory.kept"));
  });
  it("the same words sent twice, and in two turns: one memory, the same id; two memories in one message: two", async () => {
    const id = await dish(), a = "Le chien Trompignole volait les croûtes.", b = "On mangeait dehors sous la tonnelle de Vermontoux.";
    const { results } = await turn([hers("keep", { recipe_id: id, words: a }), hers("keep", { recipe_id: id, words: a }), hers("keep", { recipe_id: id, words: b })], `${a} ${b}`);
    expect(results.map((r) => r.value.memory_id)).toEqual([results[0]!.value.memory_id, results[0]!.value.memory_id, expect.any(String)]);
    await one(hers("keep", { recipe_id: id, words: a }));
    expect((await kept(id)).map((r) => r.text)).toEqual([a, b]);
  });
  it("on a recipe withdrawn since: kept all the same, and not asked about a recipe that is not there to put it in", async () => {
    const id = await dish();
    await recipes.setAside(env, "a".repeat(32), id, "retirée", "prepare_withdrawal");
    expect((await one(hers("keep", { recipe_id: id, words: "Un souvenir inventé, sur un plat mis de côté.", clear: false }))).value).toMatchObject(ends("memory.kept"));
  });
  it("refused, and nothing kept: no recipe of hers, no words, a placeholder, an action it does not know", async () => {
    const id = await dish(), all = () => rows("SELECT count(*) AS n FROM souvenir"), before = await all();
    for (const block of [hers("keep", { recipe_id: newId(), words: "Un mot inventé." }), hers("keep", { recipe_id: "", words: "Un mot inventé." }), hers("keep", { recipe_id: id, words: "  " }), hers("keep", { recipe_id: id, words: "{null}" }), hers("forget", { recipe_id: id })]) expect((await one(block)).is_error).toBe(true);
    expect(await all()).toEqual(before);
  });
});

describe("list, change, take_out, put_back", () => {
  it("list gives a recipe's own, whole, with their ids and their day, those taken out marked; the other actions work by those ids", async () => {
    const id = await dish(), other = await dish();
    const first = (await one(hers("keep", { recipe_id: id, words: "La nappe de Quillebœuf avait une tâche en forme de lune." }))).value.memory_id as string;
    const second = (await one(hers("keep", { recipe_id: id, words: "Oncle Barnabé sonnait la cloche." }))).value.memory_id as string;
    await one(hers("keep", { recipe_id: other, words: "Celui d'un autre plat, inventé." }));
    expect((await one(hers("change", { memory_id: first, words: "La nappe de Quillebœuf avait une tache en forme de lune." }))).value).toEqual({ memory_id: first, ...ends("memory.fixed") });
    expect((await one(hers("take_out", { memory_id: second }))).value).toEqual({ memory_id: second, ...ends("memory.out") });
    const day = expect.stringMatching(/^\d{4}-\d\d-\d\d$/);
    const listed = (await one(hers("list", { recipe_id: id }))).value;
    expect(listed.memories).toEqual([
      { memory_id: second, words: "Oncle Barnabé sonnait la cloche.", told: day, taken_out: true },
      { memory_id: first, words: "La nappe de Quillebœuf avait une tache en forme de lune.", told: day, taken_out: false },
    ]);
    expect((await one(hers("put_back", { memory_id: second }))).value).toEqual({ memory_id: second, ...ends("memory.again") });
    // Asked twice, or by a turn that takes up a cut one: the same answer, and no row more.
    const before = await kept(id);
    expect((await one(hers("put_back", { memory_id: second }))).value).toMatchObject(ends("memory.again"));
    expect((await one(hers("change", { memory_id: first, words: "La nappe de Quillebœuf avait une tache en forme de lune." }))).value).toMatchObject(ends("memory.fixed"));
    expect(await kept(id)).toEqual(before);
    expect((await one(hers("list", { recipe_id: newId() }))).is_error).toBe(true);
  });
  it("one taken out is not corrected, nor copied into a recipe: put back first, and only if she asks; an id that is none of hers is refused; nothing written", async () => {
    const id = await dish(), memory = (await one(hers("keep", { recipe_id: id, words: "Le poêle de Gérondine ronflait tout l'hiver." }))).value.memory_id as string;
    await one(hers("take_out", { memory_id: memory }));
    const before = [await kept(id), await recipes.versions(env, id)];
    for (const block of [hers("change", { memory_id: memory, words: "Autre chose." }), hers("to_recipe", { memory_id: memory })]) {
      const r = await one(block);
      expect([r.is_error, String(r.value)]).toEqual([true, expect.stringContaining("put_back first, only if she asks")]);
      expect(String(r.value)).not.toContain("Gérondine");
    }
    for (const action of ["change", "take_out", "put_back", "to_recipe"]) for (const memory_id of ["", newId()]) expect((await one(hers(action, { memory_id, words: "Un mot." }))).is_error, action).toBe(true);
    expect([await kept(id), await recipes.versions(env, id)]).toEqual(before);
  });
});

describe("to_recipe", () => {
  const MEMORY = "Le dimanche, grand-père Eustachon ouvrait la bouteille ;\non chantait jusqu'à la nuit.";
  it("copied by the site at the end of the story, letter for letter, as a new version with its card: nothing on her site before « Publier »; the memory stays hers; asked twice, once", async () => {
    const id = await dish({ story: "Une histoire inventée." });
    await publish(id);
    const memory = (await one(hers("keep", { recipe_id: id, words: MEMORY }))).value.memory_id as string;
    const r = await one(hers("to_recipe", { memory_id: memory }));
    expect(r.value).toMatchObject({ recipe_id: id, version: 2, ...ends("memory.shared") });
    expect(JSON.stringify(r.value)).not.toContain("Eustachon"); // her agent never carries the words
    expect(await story(id)).toBe(`Une histoire inventée.\n\n${MEMORY}`);
    expect(await rows("SELECT kind, version, state FROM card WHERE recipe_id = ? AND state = 'ouverte'", id)).toEqual([{ kind: "recette", version: 2, state: "ouverte" }]);
    const page = async () => (await anon(`/recette/${(await rows<{ slug: string }>("SELECT slug FROM recipe WHERE id = ?", id))[0]!.slug}`)).text();
    expect(await page()).not.toContain("Eustachon");
    expect((await one(hers("to_recipe", { memory_id: memory }))).value).toMatchObject(ends("memory.shared"));
    expect(await story(id)).toBe(`Une histoire inventée.\n\n${MEMORY}`);
    // The next save is not refused for it: the newest version holds it already.
    expect((await one(save({ recipe_id: id, serves: "6" }))).is_error).toBeFalsy();
    await publish(id);
    expect(await page()).toContain("Eustachon");
    const last = await one(hers("to_recipe", { memory_id: memory }));
    expect(last.value).toMatchObject({ note: expect.stringContaining("already on her site") });
    expect(last.value).not.toHaveProperty("end_your_reply_with");
    expect((await memories.list(env, id)).map((m) => [m.text, m.out])).toEqual([[MEMORY, false]]);
  });
  it("the story it is copied into is the newest version's, what else that version holds kept as it is; an empty story is the memory alone", async () => {
    const id = await dish({ tip: "Une astuce inventée.", serves: "4" }), memory = (await one(hers("keep", { recipe_id: id, words: MEMORY }))).value.memory_id as string;
    await one(hers("to_recipe", { memory_id: memory }));
    expect((await recipes.recipe(env, id))!.body).toMatchObject({ story: MEMORY, tip: "Une astuce inventée.", serves: "4", ingredients: [{ text: "300 g de farine", unsure: false }], steps: ["Étaler la pâte."] });
  });
  it("the order of the photos she asked for stays through the copy", async () => {
    const { photoIds, results } = await turn([save({ title: "Plat inventé en photo" })], "Une photo inventée.", fakeJpeg(1024, 768, [JFIF])), id = results[0]!.value.id as string;
    await one(save({ recipe_id: id, photos: [{ id: photoIds[0], kind: "plat" }], photos_in_her_order: true }));
    const memory = (await one(hers("keep", { recipe_id: id, words: MEMORY }))).value.memory_id as string;
    await one(hers("to_recipe", { memory_id: memory }));
    expect((await recipes.recipe(env, id))!.raw).toMatchObject({ story: MEMORY, photos: [{ id: photoIds[0], kind: "plat" }], photos_in_her_order: true });
  });
  it("a recipe withdrawn is not written to: said, and nothing changes", async () => {
    const id = await dish(), memory = (await one(hers("keep", { recipe_id: id, words: MEMORY }))).value.memory_id as string;
    await recipes.setAside(env, "b".repeat(32), id, "retirée", "prepare_withdrawal");
    expect((await one(hers("to_recipe", { memory_id: memory }))).is_error).toBe(true);
    expect(await recipes.versions(env, id)).toHaveLength(1);
  });
});

describe("a story she now wants for herself", () => {
  // One of its own for each case: kept for one dish, a story is refused to every other.
  it("on her site: the answer names what is left in the recipe until it is gone, then the reply says to touch « Publier »", async () => {
    const STORY = "Cousine Bertholène avait gagné la recette aux cartes, un soir de neige à Pontarloup.";
    const id = await dish({ story: `Une phrase inventée. ${STORY}`, tip: "Cousine Bertholène avait gagné la recette aux cartes." });
    await publish(id);
    const { results } = await turn([hers("keep", { recipe_id: id, words: STORY }), save({ recipe_id: id, story: "Une phrase inventée." }), save({ recipe_id: id, tip: "" })]);
    expect(results[0]!.value).not.toHaveProperty("end_your_reply_with");
    expect(results[0]!.value.still_in_the_recipe).toEqual([
      { field: "tip", words: "Cousine Bertholène avait gagné la recette aux cartes" }, { field: "story", words: STORY.slice(0, -1) },
    ]);
    expect(results[1]!.value.still_in_the_recipe).toEqual([{ field: "tip", words: "Cousine Bertholène avait gagné la recette aux cartes" }]);
    expect(results[1]!.value).not.toHaveProperty("end_your_reply_with");
    expect(results[2]!.value).toMatchObject(ends("memory.leaves"));
    expect(results[2]!.value).not.toHaveProperty("still_in_the_recipe");
    // It does not come back by a save.
    expect((await one(save({ recipe_id: id, story: STORY }))).is_error).toBe(true);
  });
  it("never published: the first sentence alone; and in a later turn, after a cut, the save that takes it out says it too", async () => {
    const STORY = "La marmite d'Ondelette venait d'une brocante, payée trois francs un matin de pluie.";
    const id = await dish({ story: STORY });
    await one(hers("keep", { recipe_id: id, words: STORY }));
    expect((await one(save({ recipe_id: id, story: "" }))).value).toMatchObject(ends("memory.moved"));
  });
  it("taken out of the recipe before, and not published since: her site still shows it, and it is said", async () => {
    const STORY = "Chez les Farigoule, personne ne touchait au plat avant que le carillon ne sonne.";
    const id = await dish({ story: STORY });
    await publish(id);
    await one(save({ recipe_id: id, story: "" }));
    expect((await one(hers("keep", { recipe_id: id, words: STORY }))).value).toMatchObject(ends("memory.leaves"));
  });
  it("the same when she has not said for whom: nothing to ask, only « Publier » is missing", async () => {
    const STORY = "Le carillon de Froufignol sonnait midi quand la pâte avait fini de lever.";
    const id = await dish({ story: STORY });
    await publish(id);
    await one(save({ recipe_id: id, story: "" }));
    const r = (await one(hers("keep", { recipe_id: id, words: STORY, clear: false }))).value;
    expect(r).toEqual({ memory_id: expect.any(String), recipe_id: id, ...ends("memory.leaves") });
  });
  it("she has not said for whom, and the recipe holds it already, not on her site: one true question; yes: kept again, the same one, then the save without it; no: nothing changes", async () => {
    const STORY = "Perlimpine gardait ce secret dans une boîte à boutons depuis le mariage de sa sœur.";
    const id = await dish({ story: STORY }), r = (await one(hers("keep", { recipe_id: id, words: STORY, clear: false }))).value;
    expect(r).toMatchObject({ ...ends("memory.here.draft"), still_in_the_recipe: [{ field: "story", words: STORY.slice(0, -1) }], note: expect.stringContaining("clear true") });
    // Until she answers, a save of something else says nothing of it, and takes nothing out.
    const other = (await one(save({ recipe_id: id, time: "1 h" }))).value;
    expect(other).not.toHaveProperty("still_in_the_recipe");
    expect(other).not.toHaveProperty("end_your_reply_with");
    expect(await story(id)).toBe(STORY);
    const { results } = await turn([hers("keep", { recipe_id: id, words: STORY }), save({ recipe_id: id, story: "" })], "Oui.");
    expect(results[0]!.value).toMatchObject({ memory_id: r.memory_id, still_in_the_recipe: [{ field: "story" }] });
    expect(results[0]!.value).not.toHaveProperty("end_your_reply_with");
    expect(results[1]!.value).toMatchObject(ends("memory.moved"));
    expect(await kept(id)).toHaveLength(1);
  });
  it("made of common words, on her site: the recipe holds it, and it is said; with « pour moi », named until it is gone, then « Publier »; not said for whom, the question that says everyone can read it", async () => {
    for (const [title, words] of [["Plat du dimanche, inventé", "C'est la recette de ma grand-mère."], ["Gâteau au chocolat de ma grand-mère", "C'est le gâteau au chocolat de ma grand-mère."]] as const) {
      const id = await dish({ title, story: words });
      await publish(id);
      expect((await one(hers("keep", { recipe_id: id, words, clear: false }))).value, title).toMatchObject({ ...ends("memory.here.site"), still_in_the_recipe: [{ field: "story", words: words.slice(0, -1) }] });
      const { results } = await turn([hers("keep", { recipe_id: id, words }), save({ recipe_id: id, time: "1 h" }), save({ recipe_id: id, story: "" })]);
      for (const r of results.slice(0, 2)) {
        expect(r.value.still_in_the_recipe, title).toEqual([{ field: "story", words: words.slice(0, -1) }]);
        expect(r.value, title).not.toHaveProperty("end_your_reply_with");
      }
      expect(results[2]!.value, title).toMatchObject(ends("memory.leaves"));
      // Kept once more while her site still shows it: only « Publier » is missing.
      expect((await one(hers("keep", { recipe_id: id, words }))).value, title).toMatchObject(ends("memory.leaves"));
    }
  });
  it("an old memory of common words: an ordinary correction of its recipe, in another turn, does not end on it", async () => {
    const words = "C'est la recette de ma grand-mère.", id = await dish({ story: words });
    await one(hers("keep", { recipe_id: id, words, clear: false }));
    for (const more of [{ story: "Une histoire inventée, toute neuve." }, { time: "1 h" }]) {
      const r = (await one(save({ recipe_id: id, ...more }))).value;
      expect(r).not.toHaveProperty("end_your_reply_with");
      expect(r).not.toHaveProperty("still_in_the_recipe");
    }
  });
  it("the lengths stay: a short step is found in a tip and not in a step; a dish's name, in its own title, has nothing to take out", async () => {
    // Both recipes are written before the memory: after it, that tip would be refused.
    const id = await dish({ steps: ["Cuire à feu doux."] }), tipped = await dish({ tip: "Toujours cuire à feu doux." }), words = "Cuire à feu doux";
    expect((await one(hers("keep", { recipe_id: id, words }))).value).toMatchObject(ends("memory.kept"));
    expect((await one(hers("keep", { recipe_id: tipped, words }))).value.still_in_the_recipe).toEqual([{ field: "tip", words: "cuire à feu doux" }]);
    const tart = await dish({ title: "Tarte aux pommes", story: "Une tarte aux pommes toute simple." });
    expect((await one(hers("keep", { recipe_id: tart, words: "Tarte aux pommes" }))).value).toMatchObject(ends("memory.kept"));
  });
  it("a dish's own long name inside a memory of that dish: never said to be left in the recipe, asked about, nor said to have left it; its story decides", async () => {
    const title = "Gratin de blettes du passeur Hippolyte Vergencourt sur Ondaine", words = `${title}, on en mangeait sur la barque.`, id = await dish({ title });
    await publish(id);
    expect((await one(hers("keep", { recipe_id: id, words, clear: false }))).value).toEqual({ memory_id: expect.any(String), recipe_id: id, ...ends("memory.ask") });
    const { results } = await turn([hers("keep", { recipe_id: id, words }), save({ recipe_id: id, time: "1 h" }), save({ recipe_id: id, title: "Gratin de blettes" })]);
    expect(results[0]!.value).toMatchObject(ends("memory.kept"));
    for (const r of results) expect(r.value).not.toHaveProperty("still_in_the_recipe");
    for (const r of results.slice(1)) expect(r.value).not.toHaveProperty("end_your_reply_with");
    // The same words in its story are left there, and the title is not named beside them.
    const other = await dish({ title: "Autre gratin inventé" }), told = "Le passeur Hippolyte chantait sur la barque en épluchant les blettes.";
    await one(save({ recipe_id: other, story: told }));
    expect((await one(hers("keep", { recipe_id: other, words: told }))).value.still_in_the_recipe).toEqual([{ field: "story", words: told.slice(0, -1) }]);
  });
  it("asked, then taken out in the same turn: two sentences on one memory, and her agent is told to say the last alone", async () => {
    const STORY = "Le notaire Ambroisin cuisinait en gants blancs, le jeudi, chez les Tourneboule.", id = await dish({ story: STORY });
    const { results } = await turn([hers("keep", { recipe_id: id, words: STORY, clear: false }), save({ recipe_id: id, story: "" })]);
    expect(results[0]!.value).toMatchObject(ends("memory.here.draft"));
    expect(results[1]!.value).toMatchObject({ ...ends("memory.moved"), instead_of: `« ${WORDS["memory.here.draft"]} »: say the new sentence alone, never both` });
  });
  it("the same, her site showing it, a part of it being enough: the question says that everyone can read it; yes ends on « Publier »", async () => {
    const STORY = "Tonton Grimaldine jetait une poignée de sel derrière la porte de la grange.";
    const id = await dish({ story: STORY });
    await publish(id);
    const words = `${STORY} C'était pour les loups.`;
    expect((await one(hers("keep", { recipe_id: id, words, clear: false }))).value).toMatchObject({ ...ends("memory.here.site"), still_in_the_recipe: [{ field: "story" }] });
    const { results } = await turn([hers("keep", { recipe_id: id, words }), save({ recipe_id: id, story: "" })], "Oui.");
    expect(results[1]!.value).toMatchObject(ends("memory.leaves"));
  });
  it("one she has shared beside one that leaves: only the second is named, and the end is said though the first stays", async () => {
    const [stays, leaves] = ["La nappe à carreaux de Pimpreline servait aussi de voile au bateau.", "Le parrain Oscarbille cachait la recette dans son képi de pompier."];
    const id = await dish({ story: leaves }), memory = (await one(hers("keep", { recipe_id: id, words: stays }))).value.memory_id as string;
    await one(hers("to_recipe", { memory_id: memory }));
    const { results } = await turn([hers("keep", { recipe_id: id, words: leaves }), save({ recipe_id: id, time: "1 h" }), save({ recipe_id: id, story: stays })]);
    expect(results[1]!.value.still_in_the_recipe).toEqual([{ field: "story", words: leaves.slice(0, -1) }]);
    expect(results[2]!.value).toMatchObject(ends("memory.moved"));
    expect(results[2]!.value).not.toHaveProperty("still_in_the_recipe");
  });
  it("a memory she shared is not « left »: a later save of that recipe says nothing of it", async () => {
    const STORY = "Un marin nommé Zibelin nous l'avait apprise, contre deux bols de café brûlant.";
    const id = await dish(), memory = (await one(hers("keep", { recipe_id: id, words: STORY }))).value.memory_id as string;
    await one(hers("to_recipe", { memory_id: memory }));
    const r = (await one(save({ recipe_id: id, time: "1 h" }))).value;
    expect(r).not.toHaveProperty("still_in_the_recipe");
    expect(r).not.toHaveProperty("end_your_reply_with");
  });
});

describe("the page of another recipe shows its words", () => {
  /** A recipe on her site with this story, and another one, with none. */
  const two = async (words: string, more: Record<string, unknown> = {}) => {
    const shows = await dish({ story: words });
    await publish(shows);
    return { shows, id: await dish(more) };
  };
  it("said for her, or not said for whom: that it is on her site, and no question; her agent has the id of that recipe, and never the words again", async () => {
    for (const [clear, words] of [[true, "La voisine Capucinelle comptait les cuillerées en patois de Rocamère."], [false, "Le grand-oncle Tartempoil battait les œufs au son du tambour."]] as const) {
      const { shows, id } = await two(words), r = (await one(hers("keep", { recipe_id: id, words, clear }))).value;
      expect(r).toEqual({ memory_id: expect.any(String), recipe_id: id, also_on_her_site: [shows], ...ends("memory.elsewhere"), note: expect.stringContaining("ask her nothing") });
      expect(await kept(id)).toHaveLength(1);
    }
  });
  it("a save of that other recipe, without them: another dish's memory ends no correction; her site shows them until that recipe is published again", async () => {
    const words = "La postière Ursulinette goûtait la sauce avant d'ouvrir son sac.", { shows, id } = await two(words);
    await one(hers("keep", { recipe_id: id, words }));
    const out = (await one(save({ recipe_id: shows, story: "" }))).value;
    expect(out).not.toHaveProperty("end_your_reply_with");
    expect(out).not.toHaveProperty("also_on_her_site");
    // Her site shows it until she touches the card; then a memory kept again is on no page.
    await publish(shows);
    expect((await one(hers("keep", { recipe_id: id, words }))).value).toEqual({ memory_id: expect.any(String), recipe_id: id, ...ends("memory.kept") });
  });
  it("a memory of a recipe withdrawn is looked for there too", async () => {
    const words = "Mémé Falbalette refusait qu'on ouvre le four avant la fin du feuilleton.", { shows, id } = await two(words);
    await recipes.setAside(env, "b".repeat(32), id, "retirée", "prepare_withdrawal");
    expect((await one(hers("keep", { recipe_id: id, words, clear: false }))).value).toMatchObject({ ...ends("memory.elsewhere"), also_on_her_site: [shows] });
  });
  it("a recipe opened for it: said for her, the ruling's sentence stays; not said for whom, no question, and that it was opened is still said", async () => {
    const open = async (words: string, clear: boolean) => {
      const shows = await dish({ story: words });
      await publish(shows);
      const stub: ReturnType<typeof stubModel> = stubModel([ask(save({ title: `Plat ouvert, inventé ${++n}` })),
        { get body() { return message([hers("keep", { recipe_id: toolResult(stub.sent[1]!).value.id, words, clear })], "tool_use"); } }, say("Une réponse inventée.")]);
      await send("Un mot inventé.");
      return { shows, value: toolResult(stub.sent[2]!).value };
    };
    const one_ = await open("Le garde champêtre Bonifacieux mangeait debout, son chapeau sur la tête.", true);
    expect(one_.value).toMatchObject({ ...ends("memory.opened"), also_on_her_site: [one_.shows] });
    const other = await open("La cantinière Mirobolande chantait faux exprès pour faire lever le soufflé.", false);
    expect(other.value).toMatchObject({ ...ends("memory.elsewhere"), also_on_her_site: [other.shows], note: expect.stringMatching(/opened.*ask her nothing/s) });
  });
  it("its own recipe holds it too, not yet on her site: never « pas encore sur ton site »", async () => {
    const words = "Le rémouleur Casimirot aiguisait nos couteaux contre une assiette chaude.", { shows, id } = await two(words, { story: words });
    expect((await one(hers("keep", { recipe_id: id, words, clear: false }))).value).toMatchObject({ ...ends("memory.here.site"), also_on_her_site: [shows] });
  });
  it("each page by its published version and its own published title: a draft, a page withdrawn and a dish's name of seven words show nothing; a name of eight of them does", async () => {
    const words = "Tarte des trois cousines de Sainte Gudulette", titled = await dish({ title: words });
    await publish(titled);
    const long = "Soupe aux orties du vieux moulin de Trépignard";
    const named = await dish({ title: long });
    await publish(named);
    expect((await onHerSite(env))({ text: `${long}, un lundi.` })).toEqual([named]);
    const draft = await dish({ story: words }), withdrawn = await dish({ story: words });
    await publish(withdrawn);
    expect((await onHerSite(env))({ text: words })).toEqual([withdrawn]);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(withdrawn).run();
    expect((await onHerSite(env))({ text: words })).toEqual([]);
    await publish(draft);
    await one(save({ recipe_id: draft, story: "" }));
    expect((await onHerSite(env))({ text: words })).toEqual([draft]); // what is published, not the newest version
  });
});

describe("a memory told with something else, in one message", () => {
  const MEMORY = "Marraine Clothilaine dansait la polka avec son rouleau à pâtisserie.";
  it("with a quantity, and a photo: the quantity and the photo go into the recipe, and nothing of the memory in any version", async () => {
    const id = await dish();
    const { results, photoIds } = await turn([hers("keep", { recipe_id: id, words: MEMORY })], `${MEMORY} Mets 350 g de farine.`, fakeJpeg(1024, 768, [JFIF]));
    expect(results[0]!.is_error).toBeFalsy();
    const r = await one(save({ recipe_id: id, ingredients: [{ text: "350 g de farine", unsure: false }], remove: ["300 g de farine"], photos: [{ id: photoIds[0], kind: "plat" }] }));
    expect(r.value).toMatchObject({ version: 2, photos: [{ id: photoIds[0], kind: "plat" }] });
    expect(await bodies()).not.toMatch(/Clothilaine/i);
  });
  it("her agent that puts it where it should not: the category, the servings, a step, the title of a new recipe", async () => {
    const id = await dish();
    const { results } = await turn([
      hers("keep", { recipe_id: id, words: MEMORY }), save({ recipe_id: id, category: "Marraine Clothilaine dansait la polka avec" }), save({ recipe_id: id, serves: "marraine clothilaine dansait la polka avec 6" }),
      save({ recipe_id: id, steps: ["Étaler la pâte.", MEMORY.toUpperCase()] }), save({ title: "MARRAINE CLOTHILAINE DANSAIT LA POLKA AVEC SON ROULEAU" }), // eight: a title of seven is let in
    ]);
    expect(results.map((r) => r.is_error === true)).toEqual([false, true, true, true, true]);
    expect(await bodies()).not.toMatch(/Clothilaine/i);
  });
  it("the turn cut between the memory and the save: the retry is told of the memory by its id; asked to keep it again, it is the same one, and the save goes", async () => {
    const id = await dish(), down = [1, 2, 3].map(() => apiError(500, "api_error", "made up")), words = "Le grenier de Saint-Fourneuil sentait la pomme et la poussière.";
    stubModel([ask(hers("keep", { recipe_id: id, words })), ...down]);
    const cut = await send(`${words} Et mets pour huit.`);
    expect((await ended(cut.turn)).status).toBe("échoué");
    const [row] = await kept(id);
    const stub = stubModel([ask(hers("keep", { recipe_id: id, words })), ask(save({ recipe_id: id, serves: "8" })), say("Une réponse inventée.")]);
    await call(`${ME}api/turn/${cut.turn}/retry`, { method: "POST" });
    await turns().idle();
    expect(stub.sent[0]!.body.system[1].text).toContain(`a memory [${row!.souvenir}] for recipe [${id}], kept by her_memories`);
    expect(toolResult(stub.sent[1]!).value).toMatchObject({ memory_id: row!.souvenir, ...ends("memory.kept") });
    expect(toolResult(stub.sent[2]!).value).toMatchObject({ version: 2 });
    expect(await kept(id)).toHaveLength(1);
  });
});

describe("a fault", () => {
  it("while a memory is kept: her message is answered, and neither the answer nor the log has a word of it", async () => {
    const id = await dish(), logged: string[] = [];
    const heard = vi.spyOn(console, "error").mockImplementation((...said: unknown[]) => { logged.push(said.map(String).join(" ")); });
    await env.DB.prepare("CREATE TRIGGER made_up_fault BEFORE INSERT ON souvenir BEGIN SELECT RAISE(ABORT, 'made up'); END").run();
    try {
      const r = await one(hers("keep", { recipe_id: id, words: "La cabane de Ravinouche prenait l'eau." }));
      expect([r.is_error, r.value]).toEqual([true, "the notebook could not be written just now"]);
      expect(logged.some((l) => l.startsWith("tool her_memories"))).toBe(true);
      expect(logged.filter((l) => /Ravinouche/i.test(l))).toEqual([]);
    } finally {
      await env.DB.prepare("DROP TRIGGER made_up_fault").run();
      heard.mockRestore();
    }
    expect(await kept(id)).toEqual([]);
  });
});
