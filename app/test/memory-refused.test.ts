// What the site refuses by itself (design/decisions.md, point 3): a save, or a title of her site, that holds
// a memory of hers. The memories are planted as rows of their own, so that nothing here rests on her agent's tool. Every
// memory, name and dish is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import * as memories from "../src/memories";
import { ME, addHerKey, call, ended, publish, rows, send, toolResult } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

const ask = (block: object) => ({ body: message([block], "tool_use") });
const say = (words: string) => ({ body: message([text(words)]) });
/** A turn of made-up words with these calls, one after the other: what each gave back, and how many calls the model took. */
async function turn(...calls: object[]) {
  const stub = stubModel([...calls.map(ask), say("Une réponse inventée.")]);
  const { turn: id } = await send("Un mot inventé.");
  expect((await ended(id)).status).toBe("fait");
  return { results: calls.map((_, i) => toolResult(stub.sent[i + 1]!)), calls: stub.sent.length };
}
const save = async (input: Record<string, unknown>) => (await turn(saveDraft("toolu_s", input))).results[0]!;
let n = 0;
/** A recipe of its own, with a memory of its own. */
async function dish(memory: string | null, more: object = {}, title = `Plat inventé numéro ${++n}`): Promise<string> {
  const id = (await save({ title, ingredients: [{ text: "300 g de farine", unsure: false }], steps: ["Étaler la pâte."], ...more })).value.id as string;
  if (memory) expect(await memories.keep(env, id, memory)).toMatchObject({ was: "new" });
  return id;
}
const latest = async (id: string) => (await rows<{ n: number }>("SELECT latest_version AS n FROM recipe WHERE id = ?", id))[0]!.n;
const written = async () => (await rows("SELECT (SELECT count(*) FROM recipe) AS r, (SELECT count(*) FROM recipe_version) AS v, (SELECT count(*) FROM card) AS c, (SELECT count(*) FROM look) AS l, (SELECT count(*) FROM event) AS e"))[0];
const refusal = (words: string) => `Refused: nothing was saved. These words are a memory she keeps for herself: « ${words} ». Save again without them. If she has said she wants everyone to read them in this recipe: once it is saved, her_memories, keep them for this recipe, clear true, then to_recipe. If she gave them for the recipe and has not been told, end your reply with: « J'ai laissé de côté des mots d'un de tes souvenirs. Si tu les veux dans la recette, pour tout le monde, dis-le-moi. »`;

describe("save_draft refuses a memory of hers", () => {
  const MEMORY = "Le chat de Brindelune dormait toujours dans le panier à linge pendant que la soupe cuisait.";
  const RUN = "Le chat de Brindelune dormait toujours dans le panier à linge"; // more than eight words in a row
  const SHORT = "Le chat de Brindelune dormait toujours dans"; // and what the shorter fields have room for
  it("in any field that a page shows, by the ruling's words, quoting only those found; nothing is written, and the next save without them goes", async () => {
    const id = await dish(MEMORY);
    for (const [field, value] of [
      ["story", `Une histoire inventée. ${RUN}, voilà.`], ["tip", `${RUN}.`], ["title", RUN], ["category", SHORT], ["serves", SHORT], ["time", SHORT],
      ["steps", ["Étaler la pâte.", `${RUN}.`]], ["ingredients", [{ text: "300 g de farine", unsure: false }, { text: RUN, unsure: false }]],
    ] as const) {
      const before = await written(), found = value === SHORT ? SHORT : RUN;
      const r = await save({ recipe_id: id, [field]: value });
      expect([field, r.is_error, r.value]).toEqual([field, true, refusal(found)]);
      expect(await written(), field).toEqual(before);
    }
    expect(await save({ recipe_id: id, story: "Une histoire inventée, sans rien d'elle." })).toMatchObject({ value: { version: 2 } });
  });
  it("in another recipe's save, and in a new recipe's: a memory is hers, whatever the dish", async () => {
    const id = await dish(null), before = await written();
    for (const input of [{ recipe_id: id, story: MEMORY }, { title: "Un plat tout neuf, inventé", story: MEMORY }]) expect((await save(input)).value).toBe(refusal(MEMORY.slice(0, -1)));
    expect(await written()).toEqual(before);
  });
  it("in capitals, without accents or punctuation, and only a part of it", async () => {
    const id = await dish("Mémé Ondine pétrissait à l'aube, en chantant une berceuse de Vaucresson.");
    const r = await save({ recipe_id: id, tip: "MEME ONDINE PETRISSAIT A L AUBE EN CHANTANT, bien sûr" });
    expect(r.value).toBe(refusal("MEME ONDINE PETRISSAIT A L AUBE EN CHANTANT"));
  });
  it("two of them in one text: both are named, each as the text writes it", async () => {
    const one = "Tonton Gaspardin apportait des cerises de son jardin.", two = "Il pleuvait à verse le dimanche de Sornebrume.";
    const id = await dish(one);
    await memories.keep(env, id, two);
    expect((await save({ recipe_id: id, story: `${two} Et puis ${one.toLowerCase()}`, tip: one })).value)
      .toBe(refusal([one.slice(0, -1), one.toLowerCase().slice(0, -1), two.slice(0, -1)].join(" » · « ")));
  });
  it("one of three words: refused in the story and the tip; let into a step and a title, where cooking words repeat", async () => {
    const id = await dish("Cuire à Zirgonde");
    expect((await save({ recipe_id: id, story: "On disait : cuire à Zirgonde, toujours." })).value).toBe(refusal("cuire à Zirgonde"));
    expect((await save({ recipe_id: id, steps: ["Étaler la pâte.", "Cuire à Zirgonde."] })).is_error).toBeFalsy();
  });
  it("one that holds the recipe's own title, long as it is: the title excuses its own words, and not the rest", async () => {
    const title = "La grande tarte aux prunes de Quetschendorf", id = await dish(`${title}, je la faisais le soir des vendanges avec Odilonde.`, {}, title);
    expect((await save({ recipe_id: id, tip: `${title} se mange froide.` })).is_error).toBeFalsy();
    expect((await save({ recipe_id: id, story: `${title}, je la faisais le soir des vendanges.` })).is_error).toBe(true);
    // The title as saved excuses the rest; itself, never: of eight words of a memory it is refused.
    const other = await dish("Les beignets du mercredi avec cousine Philaminte Troudeau"), seven = "Les beignets du mercredi avec cousine Philaminte";
    expect((await save({ recipe_id: other, title: `${seven} Troudeau` })).value).toBe(refusal(`${seven} Troudeau`));
    expect((await save({ recipe_id: other, title: seven, story: `${seven}.` })).is_error).toBeFalsy();
  });
  it("one corrected or taken out since: still hers, still refused", async () => {
    const id = await dish("Grand-tante Ursuline cachait la clé sous le pot de basilic.");
    const [kept] = await memories.list(env, id);
    await memories.change(env, kept!.id, "Autre chose, inventé et bien plus court.");
    await memories.take(env, kept!.id, true);
    expect((await save({ recipe_id: id, story: "Grand-tante Ursuline cachait la clé sous le pot de basilic." })).is_error).toBe(true);
  });
  it("words the newest version already held are not refused; once taken out of it, they are", async () => {
    const story = "Le vieux four de Malvoisin fumait dès qu'on ouvrait la fenêtre.";
    const id = await dish(null, { story });
    await memories.keep(env, id, story);
    expect((await save({ recipe_id: id, serves: "6" })).is_error).toBeFalsy(); // the story as it was, kept by a null
    expect((await save({ recipe_id: id, story: `${story} Et voilà.` })).is_error).toBeFalsy();
    expect((await save({ recipe_id: id, story: "" })).is_error).toBeFalsy();
    expect((await save({ recipe_id: id, story })).value).toBe(refusal(story.slice(0, -1)));
  });
  it("the same save refused twice ends the turn's saves: one more call, for her reply", async () => {
    const id = await dish("Les cousins de Fontremblay jouaient aux cartes sous la table."), input = { recipe_id: id, story: "Les cousins de Fontremblay jouaient aux cartes sous la table." };
    const at = await latest(id), { results, calls } = await turn(saveDraft("toolu_1", input), saveDraft("toolu_2", input));
    expect(calls).toBe(3);
    expect(results[1]!.value).toMatch(/refused a second time: do not call a tool again in this turn\. Reply to her now in words/);
    expect(await latest(id)).toBe(at);
  });
  it("her memories cannot be read: refused as an ordinary failure, nothing written, and her message answered all the same", async () => {
    const id = await dish(null);
    await env.DB.prepare("ALTER TABLE souvenir RENAME TO souvenir_away").run();
    try {
      const before = await written();
      expect((await save({ recipe_id: id, serves: "8" })).value).toBe("the notebook could not be written just now");
      expect(await written()).toEqual(before);
    } finally { await env.DB.prepare("ALTER TABLE souvenir_away RENAME TO souvenir").run(); }
  });
  it("a published recipe with a memory beside it is corrected as any other", async () => {
    const id = await dish("Une phrase inventée, longue, qui ne dit rien de la cuisine.");
    await publish(id);
    expect((await save({ recipe_id: id, time: "2 h" })).value).toMatchObject({ version: 2, state: "publiée" });
  });
});

describe("common words (the ruling's table, each row through a real save)", () => {
  const passes = async (input: Record<string, unknown>) => { const r = await save(input); expect(r.is_error, JSON.stringify([input, r.value])).toBeFalsy(); };
  const refused = async (input: Record<string, unknown>) => { const r = await save(input); expect([r.is_error, String(r.value)], JSON.stringify(input)).toEqual([true, expect.stringContaining("These words are a memory she keeps for herself")]); };
  const on = (title: string) => dish(null, {}, title);
  /** Whether the open card of a recipe's newest version has the line, as her chat is given it. */
  const exposed = async (id: string) => {
    const { cards } = (await (await call(`${ME}api/thread`)).json()) as { cards: { recipe: string; state: string; kind: string; version: number; exposes?: true }[] }, at = await latest(id);
    const card = cards.find((c) => c.recipe === id && c.kind === "recette" && c.state === "ouverte" && c.version === at);
    expect(card, "an open card on the newest version").toBeDefined();
    return card!.exposes;
  };

  it("« la recette de ma grand-mère » says nothing, though a memory begins so; a memory whose first run is excused and whose second is not is refused all the same", async () => {
    await dish("C'est la recette de ma grand-mère, elle la faisait quand mon frère était malade.");
    const id = await dish(null);
    await passes({ recipe_id: id, story: "C'est la recette de ma grand-mère." });
    await refused({ recipe_id: id, tip: "La recette de ma grand-mère, elle la faisait toujours." });
    await refused({ recipe_id: id, tip: "Elle la faisait quand mon frère était malade." });
    await refused({ recipe_id: id, tip: "C'est la recette de ma grand-mère. Et elle la faisait quand mon frère était malade." });
    expect(await latest(id)).toBe(2);
  });
  it("the words of the title a text stands under say nothing there; in another recipe they are refused; there too they pass once another page shows them, and the rest of that memory does not, page or no page", async () => {
    await dish("Le gâteau au chocolat de ma grand-mère, on le mangeait en cachette le dimanche soir.");
    const run = "Le gâteau au chocolat de ma grand-mère.", rest = "On le mangeait en cachette le dimanche soir.";
    await passes({ title: "Gâteau au chocolat de ma grand-mère" });
    const cake = await on("Gâteau au chocolat"), pears = await on("Tarte aux poires");
    await passes({ recipe_id: cake, story: run });
    await refused({ recipe_id: pears, story: run });
    await publish(cake);
    await passes({ recipe_id: pears, story: run });
    await refused({ recipe_id: pears, tip: rest });
    await refused({ recipe_id: cake, tip: rest });
  });
  it("never by this recipe's own page: a story just taken out for herself, not yet unpublished, does not come back; nor does that page, about to lose it, let it into another recipe, whose card has its line", async () => {
    const story = "Le vannier Sosthène Brindavoine tressait des couronnes de laurier.", id = await dish(null, { story });
    await memories.keep(env, id, story);
    await publish(id);
    await passes({ recipe_id: id, story: "" });
    await refused({ recipe_id: id, story });
    const other = await dish(null);
    await refused({ recipe_id: other, story });
    // A card that holds them all the same (a copy the site made, or one older than the memory): the line is on it.
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) SELECT recipe_id, 2, json_set(body, '$.story', ?2), 'tool' FROM recipe_version WHERE recipe_id = ?1 AND n = 1").bind(other, story),
      env.DB.prepare("UPDATE recipe SET latest_version = 2 WHERE id = ?").bind(other),
      env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 2, 'ouverte')").bind(newId(), other),
    ]);
    expect(await exposed(other)).toBe(true);
  });
  it("another page excuses only what it will still show: changed since for another reason, it does; the story reworded or gone there, or the recipe withdrawn, it does not", async () => {
    const story = "Le meunier Barthélemy Fricotel sifflait dans un sac de farine vide.", page = await dish(null, { story }), id = await dish(null);
    await dish(story);
    await refused({ recipe_id: id, story });
    await publish(page);
    await passes({ recipe_id: page, time: "2 h" }); // a change that waits, the story as it was
    await passes({ recipe_id: id, story });
    expect(await exposed(id)).toBeUndefined();
    await passes({ recipe_id: page, story: "" });
    expect(await exposed(id)).toBe(true);
    await passes({ recipe_id: id, story: "" });
    await refused({ recipe_id: id, story });
    await passes({ recipe_id: id, tip: "Une astuce inventée." });
    await publish(page);
    await refused({ recipe_id: id, story });
    const gone = await dish(null, { story: "Le rétameur Célestin Bourrichon jouait du tambour sur ses casseroles." });
    await dish("Le rétameur Célestin Bourrichon jouait du tambour sur ses casseroles.");
    await publish(gone);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(gone).run();
    await refused({ recipe_id: id, story: "Le rétameur Célestin Bourrichon jouait du tambour sur ses casseroles." });
  });
  it("six words with one that is not in the list: refused; the same six as a title pass", async () => {
    await dish("Il est mort dans mes bras, un soir de novembre.");
    await dish("La recette de ma grand-mère Zélie, à Farfelonde.");
    const id = await dish(null);
    await refused({ recipe_id: id, story: "Il est mort dans mes bras." });
    await passes({ title: "Il est mort dans mes bras" });
    await refused({ recipe_id: id, story: "La recette de ma grand-mère Zélie." });
  });
  it("short memories: those of the list's words alone pass; a verb, a day or a place, and they are refused", async () => {
    for (const memory of ["La recette de maman", "de ma mère", "Papa est parti", "Jour de son mariage", "Chez ma tante, à Lyon"]) await dish(memory);
    const id = await dish(null);
    for (const story of ["La recette de maman.", "Un plat de ma mère."]) await passes({ recipe_id: id, story });
    for (const story of ["Papa est parti, ce jour-là.", "Le jour de son mariage.", "Chez ma tante, à Lyon."]) await refused({ recipe_id: id, story });
  });
  it("a run that names two relatives is a readers' secret, though each of its words is in the list; one relative passes", async () => {
    const secrets = ["Tata est la mère de mon cousin.", "Papa est le père de ma cousine.", "Tata en est en fait la mère.", "Le père de mon père.", "Un plat de mon grand-père et de ma grand-mère.", "Maman et mamie faisaient ce plat."];
    const plain = ["C'est la recette de ma belle-mère.", "Une recette de famille, de ma grand-mère."];
    for (const words of [...secrets, ...plain]) await dish(words);
    const id = await dish(null);
    for (const story of secrets) await refused({ recipe_id: id, story });
    for (const story of [...plain, "Un plat de mon grand-père."]) await passes({ recipe_id: id, story });
    // Accepted by the ruling: the title already names her.
    await dish("Rose est ma mère");
    await refused({ recipe_id: id, story: "Rose est ma mère." });
    await passes({ recipe_id: await on("Tarte de Rose"), story: "Rose est ma mère." });
  });
  it("a dish's name kept as a memory: it passes under that title, and is refused as a tip under another", async () => {
    await dish("Tarte aux pommes");
    await passes({ recipe_id: await on("Tarte aux pommes"), story: "Tarte aux pommes de mamie, tiède." });
    await refused({ recipe_id: await on("Glace vanille"), tip: "Servir avec une tarte aux pommes." });
  });
  it("« si, écris-le »: kept for that recipe too, then copied by the site into its story, with its card; nothing else her agent can send lets it in", async () => {
    const words = "Le sonneur Évariste Clapotin buvait son café dans une cloche.", id = await dish(null);
    await dish(words);
    await refused({ recipe_id: id, story: words });
    const hers = (action: string, input: object) => tool("her_memories", `toolu_${action}`, { action, recipe_id: "", memory_id: "", words: "", clear: true, ...input });
    const memory = (await turn(hers("keep", { recipe_id: id, words }))).results[0]!.value.memory_id as string;
    expect((await turn(hers("to_recipe", { memory_id: memory }))).results[0]!.value).toMatchObject({ recipe_id: id, version: 2 });
    expect(await rows("SELECT json_extract(body, '$.story') AS story FROM recipe_version WHERE recipe_id = ? AND n = 2", id)).toEqual([{ story: words }]);
  });
});

describe("propose_look refuses a title that holds one", () => {
  it("six words of it in a row; no look, no card; twice the same ends the turn's calls; a dish's name of a few words, kept as a memory, refuses no title", async () => {
    await dish("Chez Pimprenelle on dansait jusqu'à minuit.");
    await dish("Tarte aux pommes");
    const look = (title: string) => tool("propose_look", `toolu_${title.length}`, { theme: "inchange", title, cover: "", size: "inchange", cards: "inchange" });
    const before = await written(), held = look("Chez Pimprenelle on dansait jusqu'à"), { results, calls } = await turn(held, held);
    expect(results[0]).toMatchObject({ is_error: true, value: refusal("Chez Pimprenelle on dansait jusqu'à") });
    expect([results[1]!.is_error, calls]).toEqual([true, 3]);
    expect(await written()).toEqual(before);
    expect((await turn(look("Tarte aux pommes et compagnie"))).results[0]!.is_error).toBeFalsy();
  });
});
