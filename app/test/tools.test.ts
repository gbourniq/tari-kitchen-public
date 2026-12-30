// The tools (design/architecture.md §8), each run by the loop against the strict stub: what it writes, in one
// batch with its `turn_recipe` row, and what it returns. Her recipes, words and photos below are made up.

import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { isPlaceholder } from "../src/kinds";
import { recipeLine } from "../src/prompt";
import * as recipes from "../src/recipes";
import { env } from "cloudflare:workers";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, alertes, call, chatLines, ended, fakeJpeg, post, publish, putPhoto, rows, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
const body = async (id: string, n: number) =>
  JSON.parse((await rows<{ body: string }>("SELECT body FROM recipe_version WHERE recipe_id = ? AND n = ?", id, n))[0]!.body);

/** One turn that saves a made-up recipe; returns its id. */
async function draft(input: Record<string, unknown>, words = "made-up words", photo?: Uint8Array) {
  const stub = stubModel([ask(saveDraft("toolu_d", input)), say("A made-up reply.")]);
  const sent = await send(words, photo);
  return { ...sent, id: toolResult(stub.sent[1]!).value.id as string, result: toolResult(stub.sent[1]!).value };
}

describe("a placeholder is never stored as her recipe's words (design/decisions.md, v2.109)", () => {
  const counts = async () => JSON.stringify(await rows("SELECT (SELECT count(*) FROM recipe) AS r, (SELECT count(*) FROM recipe_version) AS v, (SELECT count(*) FROM card) AS c"));

  it("the one check: the four words in any case, bare or in braces, brackets, angle marks or quotes, and wrapping with nothing in it; a real phrase holding one of them is hers; a plain empty text is not judged here", () => {
    for (const word of ["null", "undefined", "none", "n/a"]) {
      for (const shown of [word, word.toUpperCase(), ` ${word} `, `{${word}}`, `{{ ${word} }}`, `[${word}]`, `<${word}>`, `"${word}"`, `'${word}'`, `« ${word} »`, `{"${word}"}`]) expect(isPlaceholder(shown), shown).toBe(true);
    }
    for (const empty of ["{}", "[]", "<>", '""', "{ }", "« »"]) expect(isPlaceholder(empty), empty).toBe(true);
    for (const hers of ["Tarte Tatin", "Pain naan", "Made-up none-such cake", "Gâteau {de fête}", "Soupe de l'oncle Nan", "null et non avenu", "Made-up tart, n/a for the nuts", "N", "", "   ", "Nan", "nan", "NaN", "« Nan »"]) expect(isPlaceholder(hers), hers).toBe(false); // « nan » is naan in a French dictionary: hers
  });

  it("save_draft refuses one in any field, names the field, and stores nothing — no recipe, no version, no card; the model corrects within the turn", async () => {
    const cases: [string, Record<string, unknown>][] = [
      ["title", { title: "{null}" }], ["title", { title: "null" }], ["title", { title: " Undefined " }], ["title", { title: "{}" }],
      ["tip", { title: "Made-up real title", tip: "N/A" }], ["story", { title: "Made-up real title", story: "<none>" }],
      ["serves", { title: "Made-up real title", serves: "None" }], ["time", { title: "Made-up real title", time: "[null]" }], ["category", { title: "Made-up real title", category: '"none"' }],
      ["an ingredient", { title: "Made-up real title", ingredients: [{ text: "200 g made-up", unsure: false }, { text: "{null}", unsure: false }] }],
      ["a step", { title: "Made-up real title", steps: ["Made-up step.", "undefined"] }],
    ];
    for (const [field, input] of cases) {
      const before = await counts();
      const stub = stubModel([ask(saveDraft("toolu_ph", input)), say("A made-up reply after the refusal.")]);
      await send(`made-up words for ${field}`);
      const refused = toolResult(stub.sent[1]!);
      expect([field, refused.is_error]).toEqual([field, true]);
      expect(String(refused.content)).toMatch(new RegExp(`^${field}: this holds a placeholder`));
      expect(String(refused.content)).toContain("send her words, or null where the field allows it");
      expect(await counts(), field).toBe(before);
    }
    // Within the turn: refused once, then sent right — one recipe, one version, one card, under its real title.
    const before = JSON.parse(await counts())[0] as { r: number; v: number; c: number };
    const stub = stubModel([ask(saveDraft("toolu_ph1", { title: "{null}" })), ask(saveDraft("toolu_ph2", { title: "Made-up corrected within the turn" })), say("Made up.")]);
    await send("made-up words, corrected");
    expect(toolResult(stub.sent[1]!).is_error).toBe(true);
    expect(toolResult(stub.sent[2]!).is_error).toBeFalsy();
    expect(JSON.parse(await counts())[0]).toEqual({ r: before.r + 1, v: before.v + 1, c: before.c + 1 });
    expect(await rows("SELECT 1 FROM recipe_version WHERE json_extract(body, '$.title') IN ('{null}', 'null')")).toEqual([]);
  });

  it("the same placeholder sent twice ends the turn's saving, as a save refused twice does: one more call for her reply, never a loop to the turn's cap", async () => {
    const before = await counts();
    const same = { title: "{null}" };
    const stub = stubModel([ask(saveDraft("toolu_p1", same)), ask(saveDraft("toolu_p2", same)), say("A made-up reply in words.")]);
    const { turn } = await send("made-up words, the placeholder twice");
    expect(stub.sent).toHaveLength(3); // refused, refused and told to stop, then her reply — no fourth call
    const second = toolResult(stub.sent[2]!);
    expect(second.is_error).toBe(true);
    expect(String(second.content)).toMatch(/^title: this holds a placeholder.*refused a second time: do not call a tool again in this turn\. Reply to her now in words: nothing was saved\.$/);
    expect(await ended(turn)).toMatchObject({ status: "fait" });
    expect(await counts()).toBe(before);
  });

  it("a real title that holds one of the words inside a longer phrase is kept; and an empty text still clears a field, as the tool says", async () => {
    const { id } = await draft({ title: "Made-up none-such tart", tip: "Made-up tip, n/a for the nuts.", serves: "6" });
    expect(await body(id, 1)).toMatchObject({ title: "Made-up none-such tart", tip: "Made-up tip, n/a for the nuts.", serves: "6" });
    const stub = stubModel([ask(saveDraft("toolu_clear", { recipe_id: id, serves: "" })), say("Made up.")]);
    await send("made-up: clear the servings");
    expect(toolResult(stub.sent[1]!).is_error).toBeFalsy();
    expect((await body(id, 2)).serves).toBe("");
  });

  it("« Nan » is a bread, not a placeholder: a recipe titled exactly so is saved, found by that word, and published", async () => {
    const { id } = await draft({ title: "Nan", ingredients: [{ text: "500 g made-up flour", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h" });
    expect(await body(id, 1)).toMatchObject({ title: "Nan" });
    const found = stubModel([ask(tool("find_recipe", "toolu_nan", { recipe_id: null, words: "nan" })), say("Made up.")]);
    await send("made-up: where is my nan");
    expect(toolResult(found.sent[1]!).is_error).toBeFalsy();
    await publish(id);
    expect(await rows("SELECT state FROM recipe WHERE id = ?", id)).toEqual([{ state: "publiée" }]);
  });

  it("the same check at « Publier »: a version stored before this rule under a placeholder's title is not published — the tap is refused and nothing changes", async () => {
    const id = newId(), card = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(id),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "{null}", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."] })),
      env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").bind(card, id),
    ]);
    const res = await post(`${ME}api/card/${card}/publish`, {});
    expect(res.status).toBe(404);
    expect(await rows("SELECT state, published_version, slug FROM recipe WHERE id = ?", id)).toEqual([{ state: "brouillon", published_version: null, slug: null }]);
    expect(await rows("SELECT state FROM card WHERE id = ?", card)).toEqual([{ state: "ouverte" }]);
  });
});

describe("save_draft", () => {
  it("changes a recipe by id: version n+1, fields left out kept, a list given replaces the list, the older card folded", async () => {
    const { id } = await draft({ title: "Made-up tart", serves: "6", ingredients: [{ text: "200 g made-up", unsure: false }, { text: "made-up spice", unsure: false }] });
    const stub = stubModel([ask(saveDraft("toolu_c", { recipe_id: id, ingredients: [{ text: "150 g made-up", unsure: false }], steps: ["Made-up step."], remove: ["200 g made-up", "made-up spice"] })), say("Made up.")]);
    const { turn } = await send("a made-up correction");
    expect(toolResult(stub.sent[1]!).value).toMatchObject({ id, version: 2, state: "brouillon" });
    expect(await body(id, 2)).toMatchObject({
      title: "Made-up tart", serves: "6", ingredients: [{ text: "150 g made-up", unsure: false }], steps: ["Made-up step."],
    });
    // Not a word of her messages in a version, the first or the next: they are whole beside it, and the version names its turn.
    for (const n of [1, 2]) expect(await body(id, n)).not.toHaveProperty("words");
    expect((await body(id, 1)).ingredients).toHaveLength(2); // version 1 is never rewritten
    expect(await rows("SELECT version, state FROM card WHERE recipe_id = ? ORDER BY version", id))
      .toEqual([{ version: 1, state: "remplacée" }, { version: 2, state: "ouverte" }]);
    expect(await rows("SELECT latest_version, published_version, state FROM recipe WHERE id = ?", id))
      .toEqual([{ latest_version: 2, published_version: null, state: "brouillon" }]);
    expect(await rows("SELECT how FROM turn_recipe WHERE turn_id = ? AND recipe_id = ?", turn, id)).toEqual([{ how: "save_draft" }]);
  });

  it("a correction of a published recipe stays invisible to the readers: published_version does not move", async () => {
    const { id } = await draft({ title: "Made-up published" });
    await publish(id);
    stubModel([ask(saveDraft("toolu_c", { recipe_id: id, time: "1 h" })), say("Made up.")]);
    await send("a made-up change");
    expect(await rows("SELECT latest_version, published_version, state FROM recipe WHERE id = ?", id))
      .toEqual([{ latest_version: 2, published_version: 1, state: "publiée" }]);
    expect(recipes.todoOf(await recipes.recipes(env))).toContainEqual({ recipe_id: id, title: "Made-up published", missing: ["ingredients", "steps"], unpublished: true, changed: true, ask: { fixed_id: "ask.both", text: WORDS["ask.both"] } }); // on her site, a change waiting
  });

  it("two photos, two turns, one recipe: the second page goes into the same recipe with its photo and its kind", async () => {
    /** As her page does: the photo stored first, then her message; the stub answers with a save_draft naming that photo. */
    async function page(recipeId: string | null, kind: string, width: number, has: { id: string; kind: string }[] = []) {
      const [messageId, photoId] = [newId(), newId()];
      await putPhoto(photoId, messageId, fakeJpeg(width, 500, [JFIF]));
      const stub = stubModel([ask(saveDraft("toolu_p", { recipe_id: recipeId, title: "Made-up album", photos: [...has, { id: photoId, kind }] })), say("Made up.")]);
      await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [photoId] });
      await turns().idle();
      // The request names each new photo by its id, before its image (§8).
      expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain(`Photo ${photoId}, sent with her new messages:`);
      return { photoId, result: toolResult(stub.sent[1]!).value };
    }
    const one = await page(null, "plat", 700);
    const id = one.result.id as string;
    // The photos given are the recipe's whole list: a second page comes with the first, as her recipe list shows it.
    const kept = [one.photoId];
    const list = () => kept.map((photoId, i) => ({ id: photoId, kind: i ? "recette papier" : "plat" }));
    for (let i = 1; i < 5; i++) kept.push((await page(id, "recette papier", 700 + i, list())).photoId);
    expect((await body(id, 5)).photos).toEqual(list());
    expect(recipeLine((await recipes.recipes(env)).find((r) => r.id === id)!, false)).toContain(`photos : ${kept[0]} (plat), ${kept[1]} (recette papier)`);
    expect(await rows("SELECT count(*) AS n FROM recipe WHERE id = ?", id)).toEqual([{ n: 1 }]);
    // Five photos a recipe at most: a sixth is not attached, and the tool says so.
    const sixth = await page(id, "recette papier", 706, list());
    expect(sixth.result).toMatchObject({ version: 6, photos_not_attached: 1, photos: list() });
    expect((await body(id, 6)).photos.map((p: { id: string }) => p.id)).toEqual(kept);
    // Null keeps the photos; a list given replaces them — a shorter one takes a photo off, an empty one all of them
    // (the test run of an earlier commit, N6). A photo taken off a recipe stays with her message.
    const change = async (photos: unknown, more: Record<string, unknown> = {}) => {
      const stub = stubModel([ask(saveDraft("toolu_x", { recipe_id: id, photos, ...more })), say("Made up.")]);
      await send("made-up words about the album");
      return toolResult(stub.sent[1]!).value;
    };
    expect((await change(null, { serves: "2" })).photos).toEqual(list());
    expect((await change(list().slice(1, 3))).photos).toEqual(list().slice(1, 3));
    expect(await change([])).toMatchObject({ version: 9, photos: [] });
    expect((await body(id, 9)).photos).toEqual([]);
    expect(await rows("SELECT count(*) AS n FROM photo WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(kept))).toEqual([{ n: 5 }]);
    // Any redrawn photo of hers, by its id — not only this run's (gap 7): a photo of an earlier turn, which she
    // reads as « [photo <id>] » in the thread, is attached to another recipe now.
    const late = stubModel([ask(saveDraft("toolu_late", { title: "Made-up other", photos: [{ id: one.photoId, kind: "plat" }] })), say("Made up.")]);
    await send("made-up words");
    const other = toolResult(late.sent[1]!);
    expect(other.is_error).toBeFalsy();
    expect((await body(other.value.id as string, 1)).photos).toEqual([{ id: one.photoId, kind: "plat" }]);
    // An id that is no photo of hers, or one kept as an original, is refused, and nothing is saved.
    const [messageId, originalId] = [newId(), newId()];
    await putPhoto(originalId, messageId, new TextEncoder().encode("made-up bytes, no image"), "original", "image/heic");
    for (const id of [newId(), originalId]) {
      const none = stubModel([ask(saveDraft("toolu_none", { title: "Made-up never saved", photos: [{ id, kind: "plat" }] })), say("Made up.")]);
      await send("made-up words again");
      expect(toolResult(none.sent[1]!)).toMatchObject({ is_error: true });
    }
    expect(await rows("SELECT 1 FROM recipe_version WHERE body LIKE '%Made-up never saved%'")).toHaveLength(0);
  });

  it("a paper page is attached only by a run that can read it; a photo of the dish at any time; a page the recipe holds is given again freely (v2.27)", async () => {
    // A page and a photo of the dish, sent and left in no recipe; then four of her turns: neither is shown any more.
    stubModel([say("A made-up question.")]);
    const page = await send("", fakeJpeg(900, 700, [JFIF]));
    stubModel([say("A made-up question.")]);
    const dish = await send("", fakeJpeg(901, 700, [JFIF]));
    for (let i = 0; i < 4; i++) {
      stubModel([say("A made-up reply.")]);
      await send("made-up words about something else");
    }
    const late = stubModel([
      ask(saveDraft("toolu_n1", { title: "Made-up late page", steps: ["Made-up step."], photos: [{ id: page.photoIds[0], kind: "recette papier" }] })),
      ask(saveDraft("toolu_n2", { title: "Made-up late page", photos: [{ id: dish.photoIds[0], kind: "plat" }] })),
      say("Made up."),
    ]);
    await send("made-up: put that page in a new recipe");
    expect(JSON.stringify(late.sent[0]!.body.messages[0].content)).not.toContain(`Photo ${page.photoIds[0]},`);
    // The page: refused, even with a step beside it; nothing saved. The dish: attached.
    expect(toolResult(late.sent[1]!)).toMatchObject({
      is_error: true, content: "This page is no longer shown to you, so its words cannot be read: nothing was saved. Tell her plainly that you no longer see that page — not that something failed or that you could not do it — and ask her, in the same short reply, to send it again.",
    });
    expect(await rows("SELECT 1 FROM recipe_version WHERE body LIKE '%Made-up step.%' AND body LIKE '%Made-up late page%'")).toHaveLength(0);
    const id = toolResult(late.sent[2]!).value.id as string;
    expect((await body(id, 1)).photos).toEqual([{ id: dish.photoIds[0], kind: "plat" }]);
    expect(await rows("SELECT count(*) AS n FROM card WHERE recipe_id = ?", id)).toEqual([{ n: 1 }]);
    // Sent again, the page is among this run's images: saved. And the recipe, given its own page again later with a new step: saved.
    const [messageId, again] = [newId(), newId()];
    await putPhoto(again, messageId, fakeJpeg(902, 700, [JFIF]));
    const now = stubModel([ask(saveDraft("toolu_n3", { recipe_id: id, photos: [{ id: dish.photoIds[0], kind: "plat" }, { id: again, kind: "recette papier" }] })), say("Made up.")]);
    await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [again] });
    await turns().idle();
    expect(toolResult(now.sent[1]!).value.photos).toEqual([{ id: dish.photoIds[0], kind: "plat" }, { id: again, kind: "recette papier" }]);
    for (let i = 0; i < 4; i++) {
      stubModel([say("A made-up reply.")]);
      await send("made-up words about something else again");
    }
    const own = stubModel([ask(saveDraft("toolu_n4", { recipe_id: id, steps: ["Made-up new step."], photos: [{ id: dish.photoIds[0], kind: "plat" }, { id: again, kind: "recette papier" }] })), say("Made up.")]);
    await send("made-up: a new step for it");
    expect(toolResult(own.sent[1]!).value).toMatchObject({ version: 3, photos: [{ id: dish.photoIds[0], kind: "plat" }, { id: again, kind: "recette papier" }] });
  });

  it("the photos' order (v2.109 (c)): stored as given, never sorted by the site; an order she asked for is remembered by the recipe, in the line the chat reads, through later saves and a version brought back, until no photo is left", async () => {
    const photo = async (width: number) => {
      const [messageId, id] = [newId(), newId()];
      expect((await putPhoto(id, messageId, fakeJpeg(width, 640, [JFIF]))).status).toBe(200);
      return { messageId, id };
    };
    /** Her message with these photos, the stub answering with one call; the request it read, and what the tool returned. */
    const turn = async (block: object, photos: { messageId: string; id: string }[] = []) => {
      const stub = stubModel([ask(block), say("Made up.")]);
      await post(`${ME}api/message`, { id: photos[0]?.messageId ?? newId(), text: "made-up words about the photos", photo_ids: photos.map((p) => p.id) });
      await turns().idle();
      return { context: stub.sent[0]!.body.system[1].text as string, result: toolResult(stub.sent[1]!) };
    };
    const [page, dish, dish2] = [await photo(810), await photo(811), await photo(812)];
    const [P, D, D2] = [{ id: page.id, kind: "recette papier" }, { id: dish.id, kind: "plat" }, { id: dish2.id, kind: "plat" }];

    // A page, then a photo of the dish: the list is kept as the chat gave it, here the dish first, with no mark.
    const id = (await turn(saveDraft("toolu_o1", { title: "Made-up ordered", photos: [P] }), [page])).result.value.id as string;
    await turn(saveDraft("toolu_o2", { recipe_id: id, photos: [D, P] }), [dish]);
    expect((await body(id, 2)).photos).toEqual([D, P]);
    expect(await body(id, 2)).not.toHaveProperty("photos_in_her_order");

    // She asks for the page first: stored so — no sort undoes it — and marked. The line read before it carried no mark.
    const asked = await turn(saveDraft("toolu_o3", { recipe_id: id, photos: [P, D], photos_in_her_order: true }));
    expect(asked.context).toContain(`photos : ${dish.id} (plat), ${page.id} (recette papier)`);
    expect(await body(id, 3)).toMatchObject({ photos: [P, D], photos_in_her_order: true });

    // Her next turns' line says so; a save of another field keeps list and mark, and so does one that adds a photo and forgets the mark.
    const time = await turn(saveDraft("toolu_o4", { recipe_id: id, time: "1 h" }));
    expect(time.context).toContain(`photos (in her order) : ${page.id} (recette papier), ${dish.id} (plat)`);
    expect(await body(id, 4)).toMatchObject({ photos: [P, D], photos_in_her_order: true });
    await turn(saveDraft("toolu_o5", { recipe_id: id, photos: [P, D, D2] }), [dish2]);
    expect(await body(id, 5)).toMatchObject({ photos: [P, D, D2], photos_in_her_order: true });

    // The mark given with no photos says nothing; no photo left, no order left; and the version brought back has its own again.
    await turn(saveDraft("toolu_o6", { recipe_id: id, photos: [] }));
    expect(await body(id, 6)).not.toHaveProperty("photos_in_her_order");
    await turn(saveDraft("toolu_o7", { recipe_id: id, time: "2 h", photos_in_her_order: true }));
    expect(await body(id, 7)).not.toHaveProperty("photos_in_her_order");
    expect((await turn(tool("prepare_restore", "toolu_o8", { recipe_id: id, version: 5 }))).result.is_error).toBeFalsy();
    expect(await body(id, 8)).toMatchObject({ photos: [P, D, D2], photos_in_her_order: true });
  });

  it("keeps « later » counts that never go back; twice « plus tard » and the chat stops asking, « À compléter » does not", async () => {
    const s2 = stubModel([
      ask(saveDraft("toolu_l1", { title: "Made-up soup", later: [{ field: "ingredients", asked: 1, later: 1 }] })),
      ask(saveDraft("toolu_l2", { recipe_id: "0".repeat(32) })),
      say("Made up."),
    ]);
    await send("more made-up words");
    const id = toolResult(s2.sent[1]!).value.id as string;
    expect(toolResult(s2.sent[2]!)).toMatchObject({ is_error: true, content: "no recipe of hers has this id" });
    const s3 = stubModel([ask(saveDraft("toolu_l3", { recipe_id: id, later: [{ field: "ingredients", asked: 0, later: 2 }, { field: "tip", asked: 1, later: 0 }] })), say("Made up.")]);
    await send("still made up");
    // The counts are events, never a version: the later-only save wrote two events and nothing else.
    expect(await rows("SELECT latest_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 1 }]);
    expect(await body(id, 1)).not.toHaveProperty("later");
    const later = (await recipes.recipe(env, id))!.body.later;
    expect(later.ingredients).toMatchObject({ asked: 1, later: 2 });
    expect(later.ingredients!.last_asked).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(later.tip).toMatchObject({ asked: 1, later: 0 });
    // Her tip, asked once, is never asked again (design/conversation.md §3.7).
    expect(toolResult(s3.sent[1]!).value.missing).toEqual(expect.arrayContaining([{ field: "ingredients", ask: false }, { field: "tip", ask: false }, { field: "steps", ask: true }]));
    expect(recipes.todoOf(await recipes.recipes(env))).toContainEqual({ recipe_id: id, title: "Made-up soup", missing: ["ingredients", "steps"], unpublished: false, changed: false, ask: { fixed_id: "ask.both", text: WORDS["ask.both"] } });
    const row = (await recipes.recipe(env, id))!;
    // The line the model reads, as design/conversation.md §3.7 writes it.
    expect(recipeLine(row, false)).toContain("Made-up soup — brouillon — manque : ingrédients (demandé ×1, plus tard ×2, ne plus demander)");
    const next = stubModel([say("Made up.")]);
    await send("made up again");
    expect(next.sent[0]!.body.system[1].text).toContain("manque : ingrédients (demandé ×1, plus tard ×2, ne plus demander)");
  });

  it("says what a save took from a recipe that already existed — each line gone or changed that `remove` named, each figure that differs — and nothing when nothing was lost (v2.21, v2.74)", async () => {
    const { id } = await draft({
      title: "Made-up clafoutis", serves: "6",
      ingredients: [{ text: "3 made-up eggs", unsure: false }, { text: "200 g made-up flour", unsure: false }, { text: "made-up vanilla", unsure: false }],
      steps: ["Made-up step one.", "Made-up step two, 30 min.", "Made-up step three.", "Made-up step four."],
    });
    const change = async (input: Record<string, unknown>) => {
      const stub = stubModel([ask(saveDraft("toolu_v", { recipe_id: id, ...input })), say("Made up.")]);
      await send("made-up words on the clafoutis");
      return toolResult(stub.sent[1]!).value;
    };
    // Two ingredients of three, one with another figure; three steps of four, one with another figure; another count —
    // each line named in `remove`, as it was written.
    const result = await change({
      serves: "8", ingredients: [{ text: "4 made-up eggs", unsure: false }, { text: "200 g made-up flour", unsure: false }],
      steps: ["Made-up step one.", "Made-up step two, 40 min.", "Made-up step four."],
      remove: ["made-up vanilla", "Made-up step three.", "3 made-up eggs", "Made-up step two, 30 min."],
    });
    expect(result.removed).toEqual({ ingredients: ["made-up vanilla"], steps: ["Made-up step three."] });
    expect(result.changed).toEqual([
      { was: "3 made-up eggs", now: "4 made-up eggs" }, { was: "Made-up step two, 30 min.", now: "Made-up step two, 40 min." },
      { was: "serves: 6", now: "serves: 8" },
    ]);
    // What the lists lost was stated; a figure of « for how many » is in no list, and is still an order.
    expect(result.note).toBe("This save removed, as remove named: made-up vanilla · Made-up step three. "
      + "This save changed, as remove named: 3 made-up eggs → 4 made-up eggs · Made-up step two, 30 min. → Made-up step two, 40 min. "
      + "This save changed: serves: 6 → serves: 8. Unless that is what she said, call save_draft again now with these as they were written.");
    // Lists given whole with one thing added, a field given for the first time: nothing is said.
    const added = await change({
      time: "1 h", ingredients: [{ text: "4 made-up eggs", unsure: false }, { text: "200 g made-up flour", unsure: false }, { text: "made-up sugar", unsure: false }],
    });
    expect(added).not.toHaveProperty("removed");
    expect(added).not.toHaveProperty("changed");
    expect(added).not.toHaveProperty("note");
    // A line that only gains its doubt mark, or loses it, is the same line: nothing to name, nothing said.
    const marked = await change({ steps: ["Made-up step one.", "Made-up step two, 40 min (à vérifier).", "Made-up step four."] });
    expect(marked).not.toHaveProperty("removed");
    expect(marked).not.toHaveProperty("changed");
    const milk = await change({ ingredients: [{ text: "4 made-up eggs", unsure: false }, { text: "75 cl de made-up milk", unsure: false }], remove: ["200 g made-up flour", "made-up sugar"] });
    expect(milk.removed).toEqual({ ingredients: ["200 g made-up flour", "made-up sugar"] });
    // A unit that changes with its figure is a figure that differs, not a line removed (the test run of an earlier commit, n-p).
    const litre = await change({ ingredients: [{ text: "4 made-up eggs", unsure: false }, { text: "1 l de made-up milk", unsure: true }], remove: ["75 cl de made-up milk"] });
    expect(litre).not.toHaveProperty("removed");
    expect(litre.changed).toEqual([{ was: "75 cl de made-up milk", now: "1 l de made-up milk" }]);
    // A line that only grew is changed, said with what it is now — never « removed »; named without its capitals, it is named.
    const grown = await change({ ingredients: [{ text: "4 made-up eggs", unsure: false }, { text: "1 l de made-up milk entier", unsure: false }], remove: ["1 L de Made-up milk"] });
    expect(grown).not.toHaveProperty("removed");
    expect(grown.changed).toEqual([{ was: "1 l de made-up milk", now: "1 l de made-up milk entier" }]);
    expect(grown.note).toBe("This save changed, as remove named: 1 l de made-up milk → 1 l de made-up milk entier.");
    // « For how many » and the time are held to the same rule: gaining the mark is no change; another figure is one.
    const doubt = await change({ serves: "8 (à vérifier)", time: "1 h (à vérifier)" });
    expect(doubt).not.toHaveProperty("changed");
    expect(doubt).not.toHaveProperty("note");
    expect((await change({ serves: "10 (à vérifier)" })).changed).toEqual([{ was: "serves: 8 (à vérifier)", now: "serves: 10 (à vérifier)" }]);
    // A new recipe has nothing to lose.
    expect((await draft({ title: "Made-up new one" })).result).not.toHaveProperty("removed");
  });

  it("refuses a save that drops or rewords a line `remove` does not name, and writes nothing: one thing added, a step split and a unit dropped — the suite's AV3 (v2.25, v2.74)", async () => {
    const { id } = await draft({
      title: "Made-up quiche", ingredients: [{ text: "3 made-up eggs", unsure: false }, { text: "20 cl de made-up cream", unsure: false }],
      steps: ["Battre les made-up eggs avec la crème et verser.", "Cuire 35 min à 180 °C."],
    });
    const versions = async () => (await rows<{ n: number }>("SELECT n FROM recipe_version WHERE recipe_id = ? ORDER BY n", id)).length;
    const before = await versions();
    const ingredients = [{ text: "3 made-up eggs", unsure: false }, { text: "20 cl de made-up cream", unsure: false }, { text: "100 g de made-up gruyère", unsure: false }];
    // The first save adds what she asked and rewrites two steps she never touched; the second gives them back, as written.
    const stub = stubModel([
      ask(saveDraft("toolu_1", { recipe_id: id, ingredients, steps: ["battre les made-up eggs avec la crème.", "verser.", "cuire 35 minutes à 180."] })),
      ask(saveDraft("toolu_2", { recipe_id: id, ingredients, steps: ["Battre les made-up eggs avec la crème et verser.", "Cuire 35 min à 180 °C."] })),
      say("Made up."),
    ]);
    const { turn } = await send("made-up: the gruyère is missing");
    const refused = toolResult(stub.sent[1]!);
    expect(refused.is_error).toBe(true);
    expect(refused.value).toBe("Refused: nothing was saved. This save drops or rewords lines that remove does not name: "
      + "Battre les made-up eggs avec la crème et verser. · Cuire 35 min à 180 °C. "
      + "— call save_draft again with each of them back exactly as written here; only a line she asked to take out or to change goes in remove, as written here. To join steps, copy each old step whole, one after the other in their order, a full stop between two, nothing changed or added; any other change goes in a second save.");
    const saved = toolResult(stub.sent[2]!).value;
    expect(saved).not.toHaveProperty("removed");
    expect(saved).not.toHaveProperty("changed");
    expect(await versions()).toBe(before + 1); // the refused save wrote no version
    expect((await recipes.recipes(env)).find((r) => r.id === id)!.body.steps).toEqual(["Battre les made-up eggs avec la crème et verser.", "Cuire 35 min à 180 °C."]);
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await alertes(turn)).toEqual([]);
    // Naming one of two is not naming both; a new recipe and a list left as it was (null) have nothing to refuse.
    const half = stubModel([ask(saveDraft("toolu_3", { recipe_id: id, steps: ["Cuire 35 min à 180 °C."], ingredients: [], remove: ["3 made-up eggs", "20 cl de made-up cream", "100 g de made-up gruyère"] })), say("Made up.")]);
    await send("made-up: half named");
    expect(toolResult(half.sent[1]!).value).toContain("does not name: Battre les made-up eggs avec la crème et verser. — call");
    expect(await versions()).toBe(before + 1);
    const kept = stubModel([ask(saveDraft("toolu_4", { recipe_id: id, time: "45 min" })), say("Made up.")]);
    await send("made-up: the time only");
    expect(toolResult(kept.sent[1]!).is_error).toBeUndefined();
    expect(await versions()).toBe(before + 2);
  });

  it("steps copied whole into one lose nothing and need no naming; a figure, a time, a thing or a « sans » missing is still refused (v2.208)", async () => {
    const steps = ["Préparation : couper les carottes en rondelles.", "Préparation : couper les navets en dés.", "Cuisson : dorer le lard 5 minutes.", "Cuisson : verser 2 l d'eau.", "Cuisson : cuire 1 h, sans remuer."];
    const { id } = await draft({ title: "Made-up potée", steps });
    const save = async (now: string[], remove: string[] = []) => {
      const stub = stubModel([ask(saveDraft("toolu_j", { recipe_id: id, steps: now, remove })), say("Made up.")]);
      await send("made-up: regroupe les étapes");
      return toolResult(stub.sent[1]!);
    };
    const cut = "Couper les carottes en rondelles. Couper les navets en dés.", cook = "Verser 2 l d'eau. Cuire 1 h, sans remuer.";
    // Each of these loses one thing she gave, and names that line.
    for (const [now, line] of [
      [["Couper les carottes. Couper les navets en dés.", "Dorer le lard 5 minutes.", cook], steps[0]],
      [[cut, "Dorer le lard. Verser 2 l d'eau. Cuire 1 h, sans remuer."], steps[2]],
      [[cut, "Dorer le lard 5 minutes. Verser 3 l d'eau. Cuire 1 h, sans remuer."], steps[3]],
      [[cut, "Dorer le lard 5 minutes. Verser 2 l d'eau. Cuire 1 h."], steps[4]],
      [["Couper les carottes en rondelles. Griller les navets en dés.", "Dorer le lard 5 minutes. Verser 2 l d'eau. Cuire 1 h, sans remuer."], steps[1]],
    ] as [string[], string][]) {
      const refused = await save(now);
      expect(refused.is_error).toBe(true);
      expect(refused.value).toContain(line);
    }
    const joined = await save([cut, "Dorer le lard 5 minutes. Verser 2 l d'eau. Cuire 1 h, sans remuer."]);
    expect(joined.is_error).toBeUndefined();
    for (const said of ["removed", "changed", "note"]) expect(joined.value).not.toHaveProperty(said);
    // One step alone, reworded or grown, is no joining.
    expect((await save([cut, "Dorer le lard 5 minutes. Verser 2 l d'eau. Cuire 1 h, sans remuer, à couvert."])).is_error).toBe(true);
  });

  it("the same save refused twice: the second refusal says to reply in words, and the turn ends on that reply — three calls, nothing written, no alerte (v2.25's caution)", async () => {
    const { id } = await draft({ title: "Made-up loop", steps: ["Made-up step, as she said it."] });
    const versions = async () => (await rows("SELECT 1 FROM recipe_version WHERE recipe_id = ?", id)).length;
    const before = await versions();
    const same = { recipe_id: id, steps: ["made-up step, reworded."] };
    const stub = stubModel([ask(saveDraft("toolu_a", same)), ask(saveDraft("toolu_b", same)), say("A made-up reply in words.")]);
    const { turn } = await send("made-up words");
    expect(toolResult(stub.sent[1]!).value).not.toContain("second time");
    expect(toolResult(stub.sent[2]!).value).toMatch(/^Refused: nothing was saved\. .* This is the same save, refused a second time: do not call a tool again in this turn\. Reply to her now in words: her recipe is as it was\.$/);
    expect(stub.sent).toHaveLength(3);
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await chatLines(turn)).toEqual([{ text: "A made-up reply in words.", fixed_id: null }]);
    expect(await alertes(turn)).toEqual([]);
    expect(await versions()).toBe(before);
  });

  it("a tool asked for again after the same save was refused twice: the turn ends there, never at the sixth call — err.chat, one alerte, nothing written", async () => {
    const { id } = await draft({ title: "Made-up loop, again", steps: ["Made-up step, as she said it."] });
    const before = (await rows("SELECT 1 FROM recipe_version WHERE recipe_id = ?", id)).length;
    const same = { recipe_id: id, steps: ["made-up step, reworded."] };
    const stub = stubModel(Array.from({ length: 6 }, (_, i) => ask(saveDraft(`toolu_${i}`, same))));
    const { turn } = await send("made-up words");
    expect(stub.sent).toHaveLength(3);
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "sauvegarde refusée" });
    expect((await chatLines(turn)).map((l) => l.fixed_id)).toEqual(["err.chat"]);
    expect(await alertes(turn)).toEqual([{ cause: "sauvegarde refusée" }]);
    // A passing failure: the line carries « Réessayer » for that turn.
    const drawn = await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null; retry: string | null }[] }>();
    expect(drawn.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: turn });
    expect(await rows("SELECT 1 FROM recipe_version WHERE recipe_id = ?", id)).toHaveLength(before);
    // A different save refused after a first is not « the same »: the chat may mend its save more than once.
    const other = stubModel([ask(saveDraft("toolu_x", same)), ask(saveDraft("toolu_y", { recipe_id: id, steps: ["another made-up rewording."] })), ask(saveDraft("toolu_z", { recipe_id: id, steps: ["Made-up step, as she said it.", "Made-up new step."] })), say("Made up.")]);
    const mended = await send("made-up words, again");
    expect(toolResult(other.sent[2]!).value).not.toContain("second time");
    expect(await ended(mended.turn)).toEqual({ status: "fait", error_kind: null });
    expect(await rows("SELECT 1 FROM recipe_version WHERE recipe_id = ?", id)).toHaveLength(before + 1);
  });

  it("a « plus tard » is history, not a version: on a published recipe, a later-only save writes one event and nothing else (v2.22)", async () => {
    const { id } = await draft({ title: "Made-up flan", ingredients: [{ text: "made-up milk", unsure: false }] }, "made-up words of the flan");
    await publish(id);
    const cards = () => rows("SELECT kind, version, state FROM card WHERE recipe_id = ? ORDER BY version", id);
    const events = () => rows<{ data: string; turn_id: string }>("SELECT data, turn_id FROM event WHERE kind = 'plus tard' AND recipe_id = ? ORDER BY id", id);
    const before = await cards();
    const later = stubModel([ask(saveDraft("toolu_pt", { recipe_id: id, later: [{ field: "steps", asked: 1, later: 1 }] })), say("Made up.")]);
    const sent = await send("made-up words about another recipe, la mienne");
    expect(toolResult(later.sent[1]!).value).toMatchObject({ id, version: 1, state: "publiée" });
    expect(await rows("SELECT latest_version, published_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 1, published_version: 1 }]);
    expect(await cards()).toEqual(before); // no card, and the open one not folded
    expect(await rows("SELECT 1 FROM turn_recipe WHERE turn_id = ? AND recipe_id = ?", sent.turn, id)).toHaveLength(0);
    expect((await events()).map((e) => JSON.parse(e.data))).toEqual([expect.objectContaining({ field: "steps", asked: 1, later: 1 })]);
    expect(recipes.todoOf(await recipes.recipes(env)).find((t) => t.recipe_id === id)).toMatchObject({ unpublished: false });
    // The same field asked again: the context's line shows the new totals, and after two « plus tard », no more asking.
    const again = stubModel([ask(saveDraft("toolu_pt2", { recipe_id: id, later: [{ field: "steps", asked: 2, later: 2 }] })), say("Made up.")]);
    await send("made-up: plus tard");
    expect(toolResult(again.sent[1]!).value.missing).toContainEqual({ field: "steps", ask: false });
    const next = stubModel([say("Made up.")]);
    await send("made up again");
    expect(next.sent[0]!.body.system[1].text).toContain("Made-up flan — publiée — manque : étapes (demandé ×2, plus tard ×2, ne plus demander)");
    expect(await rows("SELECT latest_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 1 }]);
    // A save that gives a step and a `later`: one version, one card, one event, and none of her messages with it.
    const field = stubModel([ask(saveDraft("toolu_f", { recipe_id: id, steps: ["Made-up step."], later: [{ field: "tip", asked: 1, later: 0 }] })), say("Made up.")]);
    await send("made-up: a step for the flan");
    expect(toolResult(field.sent[1]!).value.version).toBe(2);
    expect(await body(id, 2)).not.toHaveProperty("later");
    expect(await body(id, 2)).not.toHaveProperty("words");
    expect((await cards()).filter((c) => c.version === 2)).toEqual([{ kind: "recette", version: 2, state: "ouverte" }]);
    expect((await events()).map((e) => JSON.parse(e.data).field)).toEqual(["steps", "steps", "tip"]);
    // Nothing given at all: refused, nothing written.
    const none = stubModel([ask(saveDraft("toolu_0", { recipe_id: id })), say("Made up.")]);
    await send("made-up words once more");
    expect(toolResult(none.sent[1]!)).toMatchObject({ is_error: true });
    expect(await rows("SELECT latest_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 2 }]);
  });

  it("refuses a new recipe with no title", async () => {
    const stub = stubModel([ask(saveDraft("toolu_n", { category: "Made-up" })), say("Made up.")]);
    await send("made-up words");
    expect(toolResult(stub.sent[1]!)).toMatchObject({ is_error: true, content: "a new recipe needs its title" });
  });
});

describe("find_recipe", () => {
  it("finds by her words, accents and case folded, the fields of the first match, and ties the turn to it", async () => {
    const { id } = await draft({ title: "Gâteau made-up aux œufs", steps: ["Made-up step."] });
    const stub = stubModel([ask(tool("find_recipe", "toolu_f", { words: "le GATEAU aux oeufs" })), say("Made up.")]);
    const { turn } = await send("made-up question");
    const found = toolResult(stub.sent[1]!).value;
    expect(found.matches[0]).toMatchObject({ id, title: "Gâteau made-up aux œufs", state: "brouillon", latest_version: 1, published_version: null });
    expect(found.first).toMatchObject({ id, steps: ["Made-up step."], versions: [{ n: 1, made_by: "tool" }] });
    expect(found.matches.length).toBeLessThanOrEqual(5);
    expect(await rows("SELECT recipe_id, how FROM turn_recipe WHERE turn_id = ?", turn)).toEqual([{ recipe_id: id, how: "find_recipe" }]);
  });

  it("reads any recipe whole by its id, and a search puts the title her words name whole before a longer, newer one (v2.24)", async () => {
    const mine = await draft({ title: "Blanquette imaginaire", ingredients: [{ text: "3 made-up carrots", unsure: false }] });
    const hers = await draft({ title: "Blanquette imaginaire de Ginette", ingredients: [{ text: "9 made-up things", unsure: false }] });
    const stub = stubModel([
      ask(tool("find_recipe", "toolu_s1", { words: "ma blanquette imaginaire", recipe_id: null })),
      ask(tool("find_recipe", "toolu_s2", { words: "la blanquette imaginaire de ginette", recipe_id: null })),
      ask(tool("find_recipe", "toolu_i1", { words: null, recipe_id: mine.id })),
      ask(tool("find_recipe", "toolu_i2", { words: null, recipe_id: hers.id })),
      ask(tool("find_recipe", "toolu_e1", { words: null, recipe_id: null })),
      say("Made up."),
    ]);
    const { turn } = await send("made-up: dans ma blanquette");
    const results = [1, 2, 3, 4].map((n) => toolResult(stub.sent[n]!).value);
    // Her plain title is the older recipe: it comes first, whole; the longer title when her words name it.
    expect(results[0].matches.map((m: { id: string }) => m.id)).toEqual([mine.id, hers.id]);
    expect(results[0].first).toMatchObject({ id: mine.id, ingredients: [{ text: "3 made-up carrots", unsure: false }] });
    expect(results[1].first).toMatchObject({ id: hers.id });
    // By id: each its own, whatever its title.
    expect(results[2]).toMatchObject({ matches: [{ id: mine.id }], first: { id: mine.id, ingredients: [{ text: "3 made-up carrots", unsure: false }] } });
    expect(results[3]).toMatchObject({ matches: [{ id: hers.id }], first: { id: hers.id, ingredients: [{ text: "9 made-up things", unsure: false }] } });
    // Both null, or both given: an error, each in a turn of its own so that each result is read (n-t).
    expect(toolResult(stub.sent[5]!)).toMatchObject({ is_error: true });
    const both = stubModel([ask(tool("find_recipe", "toolu_e2", { words: "blanquette", recipe_id: mine.id })), say("Made up.")]);
    const second = await send("made-up: dans la blanquette");
    expect(toolResult(both.sent[1]!)).toMatchObject({ is_error: true, content: "give words or recipe_id: one of the two, the other null" });
    expect(await rows("SELECT 1 FROM turn_recipe WHERE turn_id = ?", second.turn)).toHaveLength(0);
    expect(await rows("SELECT recipe_id FROM turn_recipe WHERE turn_id = ? ORDER BY recipe_id", turn)).toEqual([mine.id, hers.id].sort().map((recipe_id) => ({ recipe_id })));
  });

  it.each([
    // [her words, the titles in her notebook oldest first, the one that must come first] — the test run of an earlier commit, n-s.
    ["la tourte de Colette", ["Tourte", "Tourte aux poires de Colette"], "Tourte aux poires de Colette"],
    ["le biscuit au citron de mamie", ["Biscuit au citron", "Biscuit au citron de Mamie Lou"], "Biscuit au citron de Mamie Lou"],
    ["la galette aux noix de ma marraine", ["Galette aux noix", "Galette aux noix de ma marraine Odette"], "Galette aux noix de ma marraine Odette"],
    ["ma galette aux noix", ["Galette aux noix", "Galette aux noix de ma marraine Odette"], "Galette aux noix"],
    ["mon biscuit au citron", ["Biscuit au citron de Mamie Lou", "Biscuit au citron"], "Biscuit au citron"],
  ])("a search by « %s » puts the title that holds all her words first, the exact one before any", (words, titles, first) => {
    const all = titles.map((title, i) => ({ id: String(i), body: recipes.readBody({ title }) }) as recipes.RecipeRow);
    expect(recipes.findIn(all, words)[0]!.body.title).toBe(first);
  });

  it("finds nothing: no match, no tie", async () => {
    const stub = stubModel([ask(tool("find_recipe", "toolu_f", { words: "zzzzqqqq" })), say("Made up.")]);
    const { turn } = await send("made-up question");
    expect(toolResult(stub.sent[1]!).value).toEqual({ matches: [] });
    expect(await rows("SELECT 1 FROM turn_recipe WHERE turn_id = ?", turn)).toHaveLength(0);
  });
});

describe("prepare_withdrawal and prepare_restore", () => {
  it("a published recipe gets a « retrait » card and stays on the site until her tap", async () => {
    const { id } = await draft({ title: "Made-up mousse" });
    await publish(id);
    const stub = stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: id })), say("Made up.")]);
    const { turn } = await send("made-up words");
    const result = toolResult(stub.sent[1]!).value;
    expect(await rows("SELECT id, kind, version, state FROM card WHERE recipe_id = ? AND state = 'ouverte'", id))
      .toEqual([{ id: result.card, kind: "retrait", version: 1, state: "ouverte" }]);
    expect(await rows("SELECT state FROM recipe WHERE id = ?", id)).toEqual([{ state: "publiée" }]);
    expect(await rows("SELECT how FROM turn_recipe WHERE turn_id = ?", turn)).toEqual([{ how: "prepare_withdrawal" }]);
  });

  it("a brouillon is set aside and brought back on her words alone: no card either way", async () => {
    const { id } = await draft({ title: "Made-up soup aside" });
    const out = stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: id })), say("Made up.")]);
    await send("made-up words");
    expect(toolResult(out.sent[1]!).value.done).toBe("mise de côté");
    expect(await rows("SELECT state FROM recipe WHERE id = ?", id)).toEqual([{ state: "retirée" }]);
    expect(await rows("SELECT 1 FROM card WHERE recipe_id = ? AND state = 'ouverte'", id)).toHaveLength(0);
    expect((recipes.todoOf(await recipes.recipes(env))).map((t) => t.recipe_id)).not.toContain(id);
    const back = stubModel([ask(tool("prepare_restore", "toolu_r", { recipe_id: id, version: null })), say("Made up.")]);
    await send("more made-up words");
    expect(toolResult(back.sent[1]!).value.done).toBe("ressortie");
    expect(await rows("SELECT state FROM recipe WHERE id = ?", id)).toEqual([{ state: "brouillon" }]);
    expect(await rows("SELECT 1 FROM card WHERE recipe_id = ? AND kind <> 'recette'", id)).toHaveLength(0);
  });

  it("a brouillon never published is put back at once as it was before the turn that last changed it: whole, photos included, the ordinary card (v2.18)", async () => {
    const [messageId, photoId] = [newId(), newId()];
    await putPhoto(photoId, messageId, fakeJpeg(640, 480, [JFIF]));
    const made = stubModel([ask(saveDraft("toolu_a", {
      title: "Made-up apple tart", ingredients: [{ text: "3 made-up apples", unsure: false }], photos: [{ id: photoId, kind: "plat" }], later: [{ field: "steps", asked: 1, later: 0 }],
    })), say("Made up.")]);
    await post(`${ME}api/message`, { id: messageId, text: "made-up words for the tart", photo_ids: [photoId] });
    await turns().idle();
    const id = toolResult(made.sent[1]!).value.id as string;
    // One later turn puts another page into it by mistake, in two saves: other ingredients, another photo, a count.
    const wrong = stubModel([
      ask(saveDraft("toolu_w1", { recipe_id: id, ingredients: [{ text: "9 made-up things of another recipe", unsure: false }], remove: ["3 made-up apples"] })),
      ask(saveDraft("toolu_w2", { recipe_id: id, photos: [], later: [{ field: "steps", asked: 2, later: 1 }] })),
      say("Made up."),
    ]);
    await send("made-up words of another recipe");
    expect(toolResult(wrong.sent[2]!).value.version).toBe(3);

    const stub = stubModel([ask(tool("prepare_restore", "toolu_b", { recipe_id: id, version: null })), say("Made up.")]);
    const { turn } = await send("made-up: you put it in the wrong one");
    const result = toolResult(stub.sent[1]!).value;
    expect(result).toMatchObject({ done: "revenue à la version 1", version: 4, state: "brouillon", now: { title: "Made-up apple tart", ingredients: 1, steps: 0, photos: 1 } });
    expect(await rows("SELECT count(*) AS n FROM card WHERE recipe_id = ? AND kind = 'remise'", id)).toEqual([{ n: 0 }]);
    expect(await body(id, 4)).toEqual(await body(id, 1));
    // The counts are not in a body: they stay as they are now, and never go back.
    expect((await recipes.recipe(env, id))!.body.later.steps).toMatchObject({ asked: 2, later: 1 });
    expect(await rows("SELECT kind, version, state FROM card WHERE recipe_id = ? ORDER BY version", id)).toEqual([
      { kind: "recette", version: 1, state: "remplacée" }, { kind: "recette", version: 2, state: "remplacée" },
      { kind: "recette", version: 3, state: "remplacée" }, { kind: "recette", version: 4, state: "ouverte" },
    ]);
    expect(await rows("SELECT how FROM turn_recipe WHERE turn_id = ? AND recipe_id = ?", turn, id)).toEqual([{ how: "prepare_restore" }]);
    expect(await rows("SELECT state, ever_published, published_version FROM recipe WHERE id = ?", id)).toEqual([{ state: "brouillon", ever_published: 0, published_version: null }]);

    // A version named: that one. The latest itself, or one it does not have: refused, nothing written.
    const named = stubModel([
      ask(tool("prepare_restore", "toolu_n", { recipe_id: id, version: 2 })),
      ask(tool("prepare_restore", "toolu_n2", { recipe_id: id, version: 5 })),
      ask(tool("prepare_restore", "toolu_n3", { recipe_id: id, version: 9 })),
      say("Made up."),
    ]);
    await send("made-up: as it was the second time");
    expect(toolResult(named.sent[1]!).value).toMatchObject({ version: 5, done: "revenue à la version 2" });
    expect((await body(id, 5)).ingredients).toEqual([{ text: "9 made-up things of another recipe", unsure: false }]);
    expect(toolResult(named.sent[2]!)).toMatchObject({ is_error: true });
    expect(toolResult(named.sent[3]!)).toMatchObject({ is_error: true });
    expect(await rows("SELECT latest_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 5 }]);
  });

  it("asked by the turn that made the wrong save: the version before it; a recipe with no earlier version: an error, nothing written", async () => {
    const stub = stubModel([
      ask(saveDraft("toolu_o1", { title: "Made-up only one" })),
      ask(tool("prepare_restore", "toolu_o2", { recipe_id: "0".repeat(32), version: null })),
      say("Made up."),
    ]);
    await send("made-up words");
    const id = toolResult(stub.sent[1]!).value.id as string;
    const again = stubModel([ask(saveDraft("toolu_o3", { recipe_id: id, serves: "4" })), ask(tool("prepare_restore", "toolu_o4", { recipe_id: id, version: null })), say("Made up.")]);
    const sent = await send("made-up words again");
    // Asked by the very turn that wrote the latest version: the one before that turn's save is brought back.
    expect(toolResult(again.sent[2]!).value).toMatchObject({ version: 3, done: "revenue à la version 1" });
    // A recipe whose every version is one turn's has none.
    const one = stubModel([ask(saveDraft("toolu_o5", { title: "Made-up single turn" })), say("Made up.")]);
    await send("made-up words once more");
    const single = toolResult(one.sent[1]!).value.id as string;
    const none = stubModel([ask(tool("prepare_restore", "toolu_o6", { recipe_id: single, version: null })), say("Made up.")]);
    await send("made-up: put it back");
    expect(toolResult(none.sent[1]!)).toMatchObject({ is_error: true, content: "this recipe has no earlier version to bring back" });
    expect(await rows("SELECT latest_version FROM recipe WHERE id = ?", single)).toEqual([{ latest_version: 1 }]);
    expect(sent.turn).not.toBeNull();
  });

  it("« comme avant »: a « remise » card on the version her site showed before; nothing moves before her tap", async () => {
    const { id } = await draft({ title: "Made-up restored tart", serves: "4" });
    await publish(id);
    stubModel([ask(saveDraft("toolu_c", { recipe_id: id, serves: "8" })), say("Made up.")]);
    await send("a made-up change");
    await publish(id);
    const stub = stubModel([ask(tool("prepare_restore", "toolu_r", { recipe_id: id, version: null })), say("Made up.")]);
    await send("made-up words");
    const result = toolResult(stub.sent[1]!).value;
    expect(result).toMatchObject({ version: 1 });
    expect(await rows("SELECT kind, version FROM card WHERE id = ?", result.card)).toEqual([{ kind: "remise", version: 1 }]);
    expect(await rows("SELECT latest_version, published_version FROM recipe WHERE id = ?", id)).toEqual([{ latest_version: 2, published_version: 2 }]);
    const none = stubModel([ask(tool("prepare_restore", "toolu_r2", { recipe_id: id, version: 9 })), say("Made up.")]);
    await send("made-up words again");
    expect(toolResult(none.sent[1]!)).toMatchObject({ is_error: true });
    expect(result).not.toHaveProperty("left_out"); // every change of hers was published: nothing to tell
  });

  it("a change she never published, then the recipe withdrawn: the result names what the card leaves out and gives the reply's end; that change asked for by its number, nothing is left out", async () => {
    const { id } = await draft({ title: "Made-up put back without its change", serves: "4" });
    await publish(id);
    stubModel([ask(saveDraft("toolu_c", { recipe_id: id, serves: "8" })), say("Made up.")]);
    await send("a made-up change, never published");
    const restore = async (version: number | null) => {
      const stub = stubModel([ask(tool("prepare_restore", "toolu_r", { recipe_id: id, version })), say("Made up.")]);
      await send("made-up: put it back");
      return toolResult(stub.sent[1]!).value;
    };
    const told = { version: 1, left_out: { version: 2 }, end_your_reply_with: WORDS["restore.without"] };
    const dropped = await restore(1); // still on her site, that very version: she is getting rid of her change, which is not offered back
    expect(dropped).toMatchObject({ version: 1 });
    expect(dropped).not.toHaveProperty("left_out");
    expect(dropped).not.toHaveProperty("end_your_reply_with");
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(id).run();
    const back = await restore(null);
    expect(back).toMatchObject(told);
    expect(await rows("SELECT kind, version FROM card WHERE id = ?", back.card)).toEqual([{ kind: "remise", version: 1 }]);
    const whole = await restore(2);
    expect(whole).toMatchObject({ version: 2 });
    expect(whole).not.toHaveProperty("left_out");
    expect(whole).not.toHaveProperty("end_your_reply_with");
    expect((await body(id, 2)).serves).toBe("8"); // her change is kept
    expect(await rows("SELECT state, latest_version, published_version FROM recipe WHERE id = ?", id)).toEqual([{ state: "retirée", latest_version: 2, published_version: 1 }]);
  });
});

describe("a duration in the steps stands for the time (v2.89, K9)", () => {
  it("a recipe whose steps say how long is not counted as lacking its time, nor asked for it — the field stays empty; one whose steps say nothing of time still lacks it", async () => {
    const body = (steps: string[], time = "") => recipes.readBody({ title: "Made-up", ingredients: [{ text: "1 made-up thing", unsure: false }], steps, serves: "4", time, tip: "x", story: "x" });
    for (const step of ["Cuire 40 minutes à 180 °C.", "Laisser reposer 20 min.", "Mijoter 1 h 30.", "Cuire 2 heures.", "Cuire 1h.", "Saisir 3 mn de chaque côté.", "Cuire 45 MINUTES."]) {
      expect(recipes.missing(body(["Made-up step.", step])), step).not.toContain("time");
    }
    for (const step of ["Cuire à 180 °C.", "Ajouter 4 herbes et 2 hampes.", "Verser 20 cl de lait.", "Couper en 8 morceaux.", "Ajouter 100 g de miel.", "Cuire à feu doux, 3 minutieusement."]) {
      expect(recipes.missing(body([step])), step).toContain("time");
    }
    expect(recipes.missing(body(["Made-up step."], "1 h"))).not.toContain("time");
    // Saved through the tool: the time stays empty, her list does not name it, and the context's line for that recipe does not either.
    const stub = stubModel([ask(saveDraft("toolu_k9", { title: "Made-up timed by its steps", serves: "4", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Cuire 40 minutes à 180 °C."] })), say("Made up.")]);
    await send("made-up: a recipe whose step says how long");
    const saved = toolResult(stub.sent[1]!).value;
    expect(saved.missing.map((m: { field: string }) => m.field)).toEqual(["tip", "story"]);
    const [stored] = await rows<{ body: string }>("SELECT body FROM recipe_version WHERE recipe_id = ?", saved.id);
    expect(JSON.parse(stored!.body).time ?? "").toBe("");
    const next = stubModel([say("Made up.")]);
    await send("made-up: and then?");
    const line = (next.sent[0]!.body.system[1].text as string).split("\n").find((l) => l.includes("Made-up timed by its steps"))!;
    expect(line.replace("Made-up timed by its steps", "")).not.toMatch(/\btime\b/); // (the title itself holds the letters)
  });
});

describe("note_wish", () => {
  // A wish: offered on its card, and written at her yes alone (test/wish-card.test.ts).
  it("a message for Guillaume: the turn ends on wish.relay, stored as a fixed line, with no further call", async () => {
    stubModel([ask(tool("note_wish", "toolu_n", { words: "made-up message for him", summary: "made up", kind: "pour Guillaume" }))]);
    const { turn } = await send("made-up message for him");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await chatLines(turn)).toEqual([{ text: WORDS["wish.relay"], fixed_id: "wish.relay" }]);
    expect(await rows("SELECT kind FROM wish WHERE turn_id = ?", turn)).toEqual([{ kind: "pour Guillaume" }]);
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", turn)).toHaveLength(1);
  });
});

describe("a skeleton body, read by the spine (§5)", () => {
  it("a version whose body is not a JSON object — null, a list, text that does not parse — reads as an empty recipe and never stops her chat", async () => {
    const ids = [newId(), newId(), newId()];
    const bodies = ["null", "[1, 2]", "not json at all"];
    await env.DB.batch(ids.flatMap((id, i) => [
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(id),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, bodies[i]),
    ]));
    for (const id of ids) expect((await recipes.recipe(env, id))!.body).toMatchObject({ title: "", ingredients: [], steps: [], photos: [] });
    expect(recipeLine((await recipes.recipe(env, ids[0]!))!, false)).toContain("(no title)");
    // Her next turn runs, its context listing them, and the readers' home still answers.
    const stub = stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words with odd rows about");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${ids[0]}] (no title)`);
    expect((await call("/")).status).toBe(200);
  });

  it("reads as a recipe with gaps, is listed, and is never rewritten", async () => {
    const id = "5".repeat(32);
    const old = JSON.stringify({ title: "Made-up skeleton recipe", recipe: "made-up free text", words: "made-up words", photos: [{ id: "6".repeat(32) }] });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version) VALUES (?, 'brouillon', 0, 1)").bind(id),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, old),
    ]);
    const r = (await recipes.recipe(env, id))!;
    expect(r.body).toMatchObject({ title: "Made-up skeleton recipe", ingredients: [], steps: [], words: ["made-up words"], photos: [{ id: "6".repeat(32), kind: null }] });
    expect(recipes.missing(r.body, r.raw)).toEqual(["ingredients", "steps", "serves", "time", "tip", "story"]);
    expect(recipes.todoOf(await recipes.recipes(env))).toContainEqual({ recipe_id: id, title: "Made-up skeleton recipe", missing: ["ingredients", "steps"], unpublished: false, changed: false, ask: { fixed_id: "ask.both", text: WORDS["ask.both"] } });
    stubModel([ask(saveDraft("toolu_s", { recipe_id: id, steps: ["Made-up step."] })), say("Made up.")]);
    await send("made-up words, later");
    expect((await rows<{ body: string }>("SELECT body FROM recipe_version WHERE recipe_id = ? AND n = 1", id))[0]!.body).toBe(old);
    expect(await body(id, 2)).toMatchObject({ recipe: "made-up free text", steps: ["Made-up step."], words: "made-up words" }); // what an older version held of her messages stays as it was: nothing is added
  });
});
