// Her taps (design/architecture.md §6, « Each tap », « Fixed lines in the thread »): the welcome written once; each
// card as her page reads it; « Publier », « Corriger », « Retirer », « Remettre » and a line of « À compléter », each
// tap's writes in one batch; a second tap on a used button an event only. One file, in this order: the welcome needs
// an empty thread. Every recipe and word here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import * as recipes from "../src/recipes";
import { WORDS } from "../src/words";
import { contextText } from "../src/prompt";
import { RENDER } from "../src/request";
import { ME, SESSION, addHerKey, call, post, rows, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
type Thread = { messages: { id: string; who: string; text: string; fixed_id: string | null; turn: string | null }[]; cards: recipes.Card[]; todo: recipes.TodoLine[] };
/** All of her thread, as it stands: a read names the first message it holds, and gives the last forty without it. */
const thread = async () => {
  const [first] = await rows<{ id: string }>("SELECT id FROM message ORDER BY at, id LIMIT 1");
  return (await call(`${ME}api/thread${first ? `?from=${first.id}` : ""}`)).json<Thread>();
};
const tap = async (card: string, action: string) => {
  const res = await post(`${ME}api/card/${card}/${action}`, {});
  return { status: res.status, body: await res.json<{ tapped?: string }>() };
};
const cardOf = async (recipe: string) => (await thread()).cards.filter((c) => c.recipe === recipe).at(-1)!;
const taps = (card: string) => rows<{ data: string; session_id: string | null }>("SELECT data, session_id FROM event WHERE kind = 'tap' AND card_id = ? ORDER BY id", card);

/** One turn that saves a made-up recipe; returns its id and that turn's id. */
async function draft(input: Record<string, unknown>) {
  const stub = stubModel([ask(saveDraft("toolu_t", input)), say("A made-up reply.")]);
  const sent = await send("made-up words");
  return { id: toolResult(stub.sent[1]!).value.id as string, turn: sent.turn! };
}
const WHOLE = { ingredients: [{ text: "3 made-up eggs", unsure: false }], steps: ["Made-up step."] };

describe("the welcome", () => {
  it("is written at the first read of an empty thread, its three lines in order, and never again", async () => {
    const first = await thread();
    expect(first.messages.map((m) => [m.who, m.fixed_id, m.text])).toEqual(
      (["welcome.1", "welcome.4", "welcome.2"] as const).map((id) => ["chat", id, WORDS[id]])); // no line about speaking: her box says it
    expect((await thread()).messages).toHaveLength(3);
    stubModel([say("A made-up reply.")]);
    await send("made-up first words");
    const later = await thread();
    expect(later.messages.filter((m) => m.fixed_id?.startsWith("welcome."))).toHaveLength(3);
    expect(later.messages.slice(0, 3).map((m) => m.fixed_id)).toEqual(["welcome.1", "welcome.4", "welcome.2"]);
  });
});

describe("a recipe set aside before it was ever published", () => {
  it("its last card is not said to be replaced; the one a newer card did replace still is", async () => {
    const r = await draft({ title: "Made-up soup set aside", ...WHOLE });
    const first = await cardOf(r.id);
    stubModel([ask(saveDraft("toolu_t2", { recipe_id: r.id, steps: ["Made-up step.", "Another made-up step."] })), say("A made-up reply.")]);
    await send("made-up: another step");
    const last = await cardOf(r.id);
    expect(last.id).not.toBe(first.id);
    stubModel([ask(tool("prepare_withdrawal", "toolu_a", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: put it aside");
    const now = (await thread()).cards.filter((c) => c.recipe === r.id);
    expect(now.map((c) => [c.id, c.state, c.line])).toEqual([[first.id, "remplacée", "replaced"], [last.id, "remplacée", "aside"]]);
  });
});

describe("« Publier »", () => {
  it("the card under the reply that made it reads the version it is about; her tap puts that version on the site, once", async () => {
    const r = await draft({ title: "Made-up tarte à l'été", category: "Desserts", serves: "6", ...WHOLE });
    const card = await cardOf(r.id);
    expect(card).toMatchObject({
      kind: "recette", state: "ouverte", line: "draft", version: 1, turn: r.turn, slug: null, title: "Made-up tarte à l'été", category: "Desserts",
      serves: "6", ingredients: [{ text: "3 made-up eggs", unsure: false }], steps: ["Made-up step."], photos: [],
    });
    // Its turn's reply is in the thread with the same turn: her page puts the card under it.
    expect((await thread()).messages.filter((m) => m.turn === r.turn).map((m) => m.text)).toEqual(["A made-up reply."]);
    // A brouillon with nothing left to ask on the list is « pas encore publiée ».
    expect((await thread()).todo).toContainEqual({ recipe_id: r.id, title: "Made-up tarte à l'été", missing: [], unpublished: true, changed: false, ask: { fixed_id: "ask.ready", text: WORDS["ask.ready"] }, card: card.id }); // a brouillon never published

    expect(await tap(card.id, "publish")).toEqual({ status: 200, body: { tapped: "done" } });
    expect(await rows("SELECT state, ever_published, published_version, latest_version, slug FROM recipe WHERE id = ?", r.id))
      .toEqual([{ state: "publiée", ever_published: 1, published_version: 1, latest_version: 1, slug: "made-up-tarte-a-l-ete" }]);
    const after = await cardOf(r.id);
    expect(after).toMatchObject({ id: card.id, state: "faite", line: "published", slug: "made-up-tarte-a-l-ete" });
    expect(after.done_at).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect((await taps(card.id)).map((t) => ({ ...JSON.parse(t.data), session: t.session_id }))).toEqual([{ tap: "publish", version: 1, session: SESSION }]);
    expect(await (await call("/recette/made-up-tarte-a-l-ete")).text()).toContain("Made-up tarte à l&#39;été");
    expect((await thread()).todo.find((t) => t.recipe_id === r.id)).toBeUndefined();

    // A second tap on the used button: an event only, nothing of her recipe changes, no version is written.
    expect(await tap(card.id, "publish")).toEqual({ status: 200, body: { tapped: "again" } });
    expect((await taps(card.id)).map((t) => JSON.parse(t.data))).toEqual([{ tap: "publish", version: 1 }, { tap: "publish", again: true, version: 1 }]);
    expect(await rows("SELECT count(*) AS n FROM recipe_version WHERE recipe_id = ?", r.id)).toEqual([{ n: 1 }]);
  });

  it("a second recipe of the same title gets an address of its own; a change after publication waits for her tap", async () => {
    const twin = await draft({ title: "Made-up tarte à l'été", ...WHOLE });
    await tap((await cardOf(twin.id)).id, "publish");
    expect(await rows("SELECT slug FROM recipe WHERE id = ?", twin.id)).toEqual([{ slug: "made-up-tarte-a-l-ete-2" }]);
    // She corrects it: a new card, the older one used and kept; the site still shows the old version.
    stubModel([ask(saveDraft("toolu_c", { recipe_id: twin.id, serves: "8" })), say("Made up.")]);
    await send("made-up correction");
    const pending = await cardOf(twin.id);
    expect(pending).toMatchObject({ state: "ouverte", line: "pending", version: 2, serves: "8", slug: "made-up-tarte-a-l-ete-2" });
    expect((await thread()).todo).toContainEqual(expect.objectContaining({ recipe_id: twin.id, unpublished: true }));
    expect(await (await call("/recette/made-up-tarte-a-l-ete-2")).text()).not.toContain("Pour 8 personnes");
    await tap(pending.id, "publish");
    expect(await rows("SELECT published_version, slug FROM recipe WHERE id = ?", twin.id)).toEqual([{ published_version: 2, slug: "made-up-tarte-a-l-ete-2" }]);
    expect(await (await call("/recette/made-up-tarte-a-l-ete-2")).text()).toContain("Pour 8 personnes");
    // Its address is made once, at its first « Publier »: a corrected title keeps it, and no other recipe takes it.
    stubModel([ask(saveDraft("toolu_t2", { recipe_id: twin.id, title: "Made-up tarte renamed" })), say("Made up.")]);
    await send("made-up: another name for it");
    expect((await tap((await cardOf(twin.id)).id, "publish")).body).toEqual({ tapped: "done" });
    expect(await rows("SELECT published_version, slug FROM recipe WHERE id = ?", twin.id)).toEqual([{ published_version: 3, slug: "made-up-tarte-a-l-ete-2" }]);
    expect(await (await call("/recette/made-up-tarte-a-l-ete-2")).text()).toContain("Made-up tarte renamed");
    expect((await call("/recette/made-up-tarte-renamed")).status).toBe(404);
    const third = await draft({ title: "Made-up tarte à l'été", ...WHOLE });
    await tap((await cardOf(third.id)).id, "publish");
    expect(await rows("SELECT slug FROM recipe WHERE id = ?", third.id)).toEqual([{ slug: "made-up-tarte-a-l-ete-3" }]);
  });

  it("a card folded by a newer one has no button left: its tap is an event only", async () => {
    const r = await draft({ title: "Made-up folded", ...WHOLE });
    const old = await cardOf(r.id);
    stubModel([ask(saveDraft("toolu_n", { recipe_id: r.id, time: "1 h" })), say("Made up.")]);
    await send("made-up change");
    expect((await thread()).cards.find((c) => c.id === old.id)).toMatchObject({ state: "remplacée", line: "replaced" });
    expect((await tap(old.id, "publish")).body).toEqual({ tapped: "again" });
    expect(await rows("SELECT state, published_version FROM recipe WHERE id = ?", r.id)).toEqual([{ state: "brouillon", published_version: null }]);
  });
});

describe("« Corriger »", () => {
  it("writes the chat's fixed line once a card, with no model call; the card stays open", async () => {
    const r = await draft({ title: "Made-up to correct", ...WHOLE });
    const card = await cardOf(r.id);
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    const all = await thread();
    expect(all.messages.filter((m) => m.fixed_id === "correct.ask").map((m) => m.text)).toEqual([WORDS["correct.ask"]]);
    expect(all.messages.at(-1)).toMatchObject({ who: "chat", fixed_id: "correct.ask" });
    expect(all.cards.find((c) => c.id === card.id)).toMatchObject({ state: "ouverte" });
    expect((await taps(card.id)).map((t) => JSON.parse(t.data).tap)).toEqual(["correct", "correct"]);
  });
});

describe("« Corriger » touched as an answer replaces that card (v2.105, K24)", () => {
  it("the tap is honoured for the recipe: the line is written, on the card that replaced the one she touched; her thread names the recipe for it", async () => {
    const r = await draft({ title: "Made-up replaced under her finger", ...WHOLE });
    const old = await cardOf(r.id);
    // An answer replaces her card: a new version, a new card; the one she is touching is folded.
    stubModel([ask(saveDraft("toolu_k24", { recipe_id: r.id, serves: "12" })), say("Made up.")]);
    await send("made-up change");
    const now = await cardOf(r.id);
    expect(now.id).not.toBe(old.id);
    stubModel([]);
    expect((await tap(old.id, "correct")).body).toEqual({ tapped: "done" });
    const all = (await thread()) as unknown as { messages: { id: string; who: string; fixed_id: string | null }[]; corrects: Record<string, { title: string; card: string }> };
    const line = all.messages.at(-1)!;
    expect(line).toMatchObject({ who: "chat", fixed_id: "correct.ask" });
    expect(all.corrects[line.id]).toMatchObject({ title: "Made-up replaced under her finger", card: now.id });
    expect((await taps(now.id)).map((t) => JSON.parse(t.data).tap)).toContain("correct");
    expect(await taps(old.id)).toEqual([]);
  });

  it("a recipe she has withdrawn has no current card (v2.106): « Corriger » on its card is refused, and nothing is written", async () => {
    const r = await draft({ title: "Made-up withdrawn before the touch", ...WHOLE });
    const card = await cardOf(r.id);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(r.id).run();
    const before = (await thread()).messages.length;
    stubModel([]);
    expect((await tap(card.id, "correct")).status).toBe(404);
    expect((await thread()).messages.length).toBe(before);
    expect(await taps(card.id)).toEqual([]);
  });
});

describe("« Retirer » and « Remettre »", () => {
  it("her tap on the withdrawal card takes the recipe off the site, and it stays in her notebook; her tap on the restore card puts it back as it was", async () => {
    const r = await draft({ title: "Made-up to withdraw", serves: "4", ...WHOLE });
    await tap((await cardOf(r.id)).id, "publish");
    const slug = (await rows<{ slug: string }>("SELECT slug FROM recipe WHERE id = ?", r.id))[0]!.slug;
    stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off");
    const retrait = await cardOf(r.id);
    expect(retrait).toMatchObject({ kind: "retrait", state: "ouverte", line: "open", title: "Made-up to withdraw" });
    expect((await call(`/recette/${slug}`)).status).toBe(200); // nothing leaves the site before her tap
    expect((await tap(retrait.id, "publish")).status).toBe(404); // not this card's button
    expect((await tap(retrait.id, "withdraw")).body).toEqual({ tapped: "done" });
    expect(await rows("SELECT state, latest_version FROM recipe WHERE id = ?", r.id)).toEqual([{ state: "retirée", latest_version: 1 }]);
    expect(await cardOf(r.id)).toMatchObject({ id: retrait.id, state: "faite", line: "withdrawn", slug: null });
    expect((await call(`/recette/${slug}`)).status).toBe(404);
    expect((await tap(retrait.id, "withdraw")).body).toEqual({ tapped: "again" });

    stubModel([ask(tool("prepare_restore", "toolu_r", { recipe_id: r.id, version: null })), say("Made up.")]);
    await send("made-up: put it back");
    const remise = await cardOf(r.id);
    expect(remise).toMatchObject({ kind: "remise", state: "ouverte", line: "open", version: 1 });
    expect((await tap(remise.id, "restore")).body).toEqual({ tapped: "done" });
    expect(await rows("SELECT state, latest_version, published_version, slug FROM recipe WHERE id = ?", r.id))
      .toEqual([{ state: "publiée", latest_version: 2, published_version: 2, slug }]);
    const versions = await rows<{ n: number; body: string; made_by: string }>("SELECT n, body, made_by FROM recipe_version WHERE recipe_id = ? ORDER BY n", r.id);
    expect(versions.map((v) => v.made_by)).toEqual(["tool", "tap"]);
    expect(versions[1]!.body).toBe(versions[0]!.body);
    expect(await cardOf(r.id)).toMatchObject({ id: remise.id, state: "faite", line: "restored", slug }); // « Voir sur ton site »
    expect(await (await call(`/recette/${slug}`)).text()).toContain("Pour 4 personnes");
    expect((await tap(remise.id, "restore")).body).toEqual({ tapped: "again" });
    expect(await rows("SELECT count(*) AS n FROM recipe_version WHERE recipe_id = ?", r.id)).toEqual([{ n: 2 }]);

    // Withdrawn again: the card that put it back leads nowhere any more.
    stubModel([ask(tool("prepare_withdrawal", "toolu_w2", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off again");
    await tap((await cardOf(r.id)).id, "withdraw");
    expect((await thread()).cards.find((c) => c.id === remise.id)).toMatchObject({ state: "faite", line: "restored", slug: null });
  });
});

describe("a line of « À compléter »", () => {
  it("« pas encore publiée »: her recipe's card again — the one still open, no new card written (v2.63) — and its label (v2.152); with none open, a new one, its buttons live, and no model call", async () => {
    const r = await draft({ title: "Made-up waiting", ...WHOLE });
    const old = await cardOf(r.id);
    stubModel([]);
    const same = await post(`${ME}api/todo/${r.id}`, { field: null });
    expect([same.status, await same.json()]).toEqual([200, { card: old.id, ask: { id: expect.any(String), fixed_id: "ask.ready", text: WORDS["ask.ready"], title: "Made-up waiting" } }]);
    expect((await taps(old.id)).map((t) => JSON.parse(t.data))).toEqual([{ tap: "correct", line: expect.any(String), field: null, from: "todo", version: 1 }]); // every line she touches is in the record
    // With no card open on its latest version (here folded by hand, as a newer card folds one), the touch writes a new one.
    await env.DB.prepare("UPDATE card SET state = 'remplacée' WHERE id = ?").bind(old.id).run();
    const res = await post(`${ME}api/todo/${r.id}`, { field: null });
    const { card } = await res.json<{ card: string }>();
    expect(res.status).toBe(200);
    expect(card).not.toBe(old.id);
    const all = await thread();
    expect(all.cards.find((c) => c.id === old.id)).toMatchObject({ state: "remplacée" });
    expect(all.cards.find((c) => c.id === card)).toMatchObject({ kind: "recette", state: "ouverte", line: "draft", version: 1, turn: null });
    expect((await taps(card)).map((t) => JSON.parse(t.data).tap)).toEqual(["todo", "correct"]);
    // « Publier »: the label goes with it, by the cross's own event, and nothing is told to the agent.
    const label = (await thread()).messages.at(-1)!;
    expect(label).toMatchObject({ fixed_id: "ask.ready" });
    expect((await tap(card, "publish")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.map((m) => m.id)).not.toContain(label.id);
    expect((await taps(card)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: label.id });
    const stub = stubModel([say("Made up.")]);
    await send("made-up words after publishing");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("just before this message");
    expect(JSON.stringify(stub.sent[0]!.body.messages)).not.toContain(WORDS["ask.ready"]);
  });

  const asks = async () => (await thread()).messages.filter((m) => /^(gap|ask)\./.test(m.fixed_id ?? ""));
  type Shown = { card: string; ask: { id: string; fixed_id: string; text: string; title: string } | null };
  const calls = async () => [(await rows("SELECT 1 FROM model_call")).length, (await rows("SELECT 1 FROM turn")).length];
  const touch = async (recipe: string, field: string | null = "steps") => { const res = await post(`${ME}api/todo/${recipe}`, { field }); return { status: res.status, body: await res.json<Shown>() }; };

  it("something missing (design/decisions.md, A): the recipe's card and the chat's fixed question at once — each kind of line its own, no turn, no model call", async () => {
    stubModel([]);
    const egg = (text: string, unsure = true) => [{ text: "1 made-up sure thing", unsure: false }, { text, unsure }], steps = ["Made-up step."];
    const long = `3 made-up eggs ${"very ".repeat(12)}fresh`;
    for (const [title, input, fixed, field, words] of [
      ["Made-up without ingredients", { steps }, "gap.ingredients", "ingredients", "Il manque les ingrédients — tu me les dis ?"],
      ["Made-up without steps", { ingredients: egg("3 made-up eggs", false) }, "gap.steps", "steps", "Il manque les étapes — tu me les racontes ?"],
      ["Made-up without either", {}, "ask.both", "ingredients", "Il manque les ingrédients et les étapes. Dis-moi d'abord les ingrédients."],
      ["Made-up with a figure to check", { ingredients: egg("$& 3 made-up eggs"), steps }, "ask.figure", "unsure", "À vérifier : « $& 3 made-up eggs ». C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure, the mark in its text", { ingredients: egg("3 made-up eggs (à vérifier)"), steps }, "ask.figure", "unsure", "À vérifier : « 3 made-up eggs ». C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure on a long ingredient", { ingredients: egg(long), steps }, "gap.unsure", "unsure", "Un chiffre est à vérifier — tu me le dis ?"],
      ["Made-up figure in a step", { ingredients: egg("3 made-up eggs", false), steps: ["Made-up 180 °C (à vérifier)."] }, "ask.figure", "unsure", "À vérifier : « Made-up 180 °C ». C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure in a step too long", { ingredients: egg("3 made-up eggs", false), steps: ["Made-up step.", `Made-up ${"very ".repeat(12)}slow 35 minutes (à vérifier).`] }, "ask.step", "unsure", "Un chiffre est à vérifier dans l'étape 2. C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure in both", { ingredients: egg("3 made-up eggs"), steps: ["Made-up 180 °C (à vérifier)."] }, "ask.figure", "unsure", "À vérifier : « 3 made-up eggs ». C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure in the time", { ingredients: egg("3 made-up eggs", false), steps, time: "$& 1 h 30 (à vérifier)" }, "ask.figure", "unsure", "À vérifier : « $& 1 h 30 ». C'est combien ? Tu peux dire « je ne sais pas »."],
      ["Made-up figure in her tip", { ingredients: egg("3 made-up eggs", false), steps, tip: "Made-up tip, 2 days before (à vérifier)." }, "ask.figure", "unsure", "À vérifier : « 2 days before ». C'est combien ? Tu peux dire « je ne sais pas »."],
    ] as const) {
      const r = await draft({ title, ...input }), card = await cardOf(r.id), before = await calls();
      stubModel([]);
      const first = await touch(r.id);
      expect(first, title).toEqual({ status: 200, body: { card: card.id, ask: { id: expect.any(String), fixed_id: fixed, text: words, title } } });
      const all = await thread(), line = all.messages.at(-1)!;
      expect(line, title).toMatchObject({ id: first.body.ask!.id, who: "chat", fixed_id: fixed, text: words, turn: null });
      expect((all as unknown as { corrects: Record<string, unknown> }).corrects[line.id]).toEqual({ title, card: card.id, recipe: r.id });
      expect((await taps(card.id)).map((t) => JSON.parse(t.data)).at(-1)).toEqual({ tap: "correct", line: line.id, field, from: "todo", version: 1 });
      // Touched again, and twice in the same instant: the same question, nothing written but the touch.
      const had = (await asks()).length;
      expect(await touch(r.id), title).toEqual(first);
      expect((await taps(card.id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ line: line.id, shown: true });
      await Promise.all([touch(r.id), touch(r.id)]);
      expect(await asks(), title).toHaveLength(had);
      expect(await calls(), title).toEqual(before);
    }
  }, 30_000); // eleven recipes, each saved then touched four times: 1.5 s alone, past the usual five on a busy computer

  it("a question a message of hers has followed says so (`past`), though the page may hold no message of hers: it waits no more; one that waits says nothing more than before", async () => {
    const r = await draft({ title: "Made-up question answered since" });
    stubModel([]);
    const asked = (await touch(r.id)).body.ask!;
    const told = async () => ((await thread()) as unknown as { corrects: Record<string, object> }).corrects[asked.id];
    expect(await told()).not.toHaveProperty("past");
    stubModel([say("Made up.")]);
    await send("made-up words that answer it");
    expect(await told()).toMatchObject({ recipe: r.id, past: true });
    // Touched again: a new question, which waits; the old one stays past.
    const again = (await touch(r.id)).body.ask!;
    expect(again.id).not.toBe(asked.id);
    const { corrects } = (await thread()) as unknown as { corrects: Record<string, object> };
    expect(corrects[again.id]).not.toHaveProperty("past");
    expect(corrects[asked.id]).toMatchObject({ past: true });
  });

  it("one question waits at a time: another line, « Corriger » on any card, or the first line again takes the waiting one back by the cross's own event", async () => {
    const a = await draft({ title: "Made-up A" }), b = await draft({ title: "Made-up B", steps: ["Made-up step."] });
    const [cardA, cardB] = [await cardOf(a.id), await cardOf(b.id)];
    stubModel([]);
    const waiting = async () => (await asks()).slice(-1).map((m) => m.id);
    const one = (await touch(a.id)).body.ask!, two = (await touch(b.id)).body.ask!;
    expect((await thread()).messages.map((m) => m.id)).not.toContain(one.id);
    expect(await waiting()).toEqual([two.id]);
    expect((await taps(cardA.id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: one.id });
    const three = (await touch(a.id)).body.ask!;
    expect(three.id).not.toBe(one.id);
    expect((await taps(cardB.id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: two.id });
    expect((await tap(cardB.id, "correct")).body).toEqual({ tapped: "done" });
    let all = (await thread()).messages;
    expect(all.map((m) => m.id)).not.toContain(three.id);
    expect(all.at(-1)).toMatchObject({ fixed_id: "correct.ask" });
    // …and « Corriger »'s own line gives way to a question.
    const corrected = all.at(-1)!.id, four = (await touch(a.id)).body.ask!;
    all = (await thread()).messages;
    expect(all.map((m) => m.id)).not.toContain(corrected);
    expect(all.at(-1)!.id).toBe(four.id);
    const stub = stubModel([say("Made up.")]);
    await send("made-up answer for A");
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${a.id}] Made-up A just before this message`);
    expect(stub.sent[0]!.body.system[1].text).not.toContain(`[${b.id}] Made-up B just before`);
    const sent = (await data.runMessages(env, [], 1000)).thread.map((m) => m.id);
    expect([sent.includes(four.id), sent.includes(two.id), sent.includes(corrected)]).toEqual([true, false, false]); // what was taken back is not sent
    // Answered, a question is hers no longer to take back: it stays in her thread.
    expect((await tap(cardA.id, "uncorrect")).body).toEqual({ tapped: "again" });
    await touch(b.id);
    expect((await thread()).messages.map((m) => m.id)).toContain(four.id);
  });

  it("a line that only waits for « Publier » holds its recipe too (v2.152): another's question still waiting is taken back, one she has answered is not; what she writes under it is about that recipe", async () => {
    const a = await draft({ title: "Made-up asked" }), b = await draft({ title: "Made-up ready", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."] });
    stubModel([]);
    const one = (await touch(a.id)).body.ask!;
    expect((await touch(b.id, null)).body).toMatchObject({ card: (await cardOf(b.id)).id, ask: { fixed_id: "ask.ready" } });
    expect((await thread()).messages.map((m) => m.id)).not.toContain(one.id);
    expect((await taps((await cardOf(a.id)).id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: one.id });
    const two = (await touch(a.id)).body.ask!;
    stubModel([say("Made up.")]);
    await send("made-up answer");
    const label = (await touch(b.id, null)).body.ask!;
    expect((await thread()).messages.map((m) => m.id)).toContain(two.id);
    const stub = stubModel([say("Made up.")]);
    await send("made-up: four of them");
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${b.id}] Made-up ready just before this message`);
    expect((await tap((await cardOf(b.id)).id, "publish")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.map((m) => m.id)).toContain(label.id); // answered, it is hers no longer to take back
  });

  it("two first touches in the same instant write one question; touched after its cross, it is written again", async () => {
    const r = await draft({ title: "Made-up touched twice at once" }), card = await cardOf(r.id), had = (await asks()).length;
    stubModel([]);
    await Promise.all([touch(r.id), touch(r.id)]);
    expect((await asks()).length - had).toBe(1);
    expect((await tap(card.id, "uncorrect")).body).toEqual({ tapped: "done" });
    expect(await asks()).toHaveLength(had);
    await touch(r.id);
    expect(await asks()).toHaveLength(had + 1);
  });

  it("her answer is an ordinary message with that recipe held: one turn, the save, and the line says what is left or goes", async () => {
    const r = await draft({ title: "Made-up answered" });
    stubModel([]);
    await touch(r.id);
    let stub = stubModel([ask(saveDraft("toolu_a", { recipe_id: r.id, ingredients: WHOLE.ingredients })), say("Made up.")]);
    await send("made-up ingredients");
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${r.id}] Made-up answered just before this message: her message is about that recipe`);
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She tapped the line of « À compléter »");
    expect((await thread()).todo.find((t) => t.recipe_id === r.id)).toMatchObject({ missing: ["steps"] });
    expect((await touch(r.id)).body).toMatchObject({ card: (await cardOf(r.id)).id, ask: { fixed_id: "gap.steps" } });
    stub = stubModel([ask(saveDraft("toolu_b", { recipe_id: r.id, steps: WHOLE.steps })), say("Made up.")]);
    await send("made-up steps");
    expect((await thread()).todo.find((t) => t.recipe_id === r.id)).toMatchObject({ missing: [], unpublished: true });
    // The message after her answer is no longer about it.
    stub = stubModel([say("Made up.")]);
    await send("made-up other words");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
  });

  it("on her site with something missing: its own card and the question — never a new card that would say a change waits", async () => {
    const r = await draft({ title: "Made-up online, no steps", ingredients: WHOLE.ingredients }), card = await cardOf(r.id);
    expect((await tap(card.id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([]);
    expect(await touch(r.id)).toMatchObject({ status: 200, body: { card: card.id, ask: { fixed_id: "gap.steps" } } });
    expect((await thread()).cards.filter((c) => c.recipe === r.id).map((c) => [c.id, c.line])).toEqual([[card.id, "published"]]);
  });

  // What the agent does with her words is the prompt's, and no stub shows it: here, that the site lets such an answer settle the figure.
  it("a figure she does not know, on a recipe online (v2.189): its card asks nothing; « plus tard » leaves the mark; saved without its figure, the line goes on to what is missing next, and « Publier » puts it on her site", async () => {
    const sure = { text: "3 made-up eggs", unsure: false }, was = "200 g de made-up sugar", title = "Made-up online with a figure";
    const r = await draft({ title, ingredients: [sure, { text: was, unsure: true }] }), card = await cardOf(r.id);
    expect((await tap(card.id, "publish")).body).toEqual({ tapped: "done" });
    expect(await cardOf(r.id)).toMatchObject({ line: "published", gap: null, doubt: null });
    const line = async () => (await thread()).todo.filter((t) => t.recipe_id === r.id), site = async () => (await call("/recette/made-up-online-with-a-figure")).text();
    expect(await line()).toMatchObject([{ missing: ["unsure", "steps"], figure: was, unpublished: false }]);
    const figure = /200\sg/; // her site draws a no-break space in it
    expect(await site()).toContain(WORDS["card.unsure"]);
    expect(await site()).toMatch(figure);
    stubModel([]);
    expect((await touch(r.id, "unsure")).body).toMatchObject({ card: card.id, ask: { fixed_id: "ask.figure" } });
    // « Plus tard »: counted, nothing else moves.
    stubModel([ask(saveDraft("toolu_p", { recipe_id: r.id, later: [{ field: "unsure", asked: 1, later: 1 }] })), say("Made up.")]);
    await send("plus tard");
    expect(await line()).toMatchObject([{ missing: ["unsure", "steps"], figure: was, unpublished: false }]);
    stubModel([]);
    await touch(r.id, "unsure");
    // The figure taken out without the old line named is refused, as any line of hers; named, it is saved.
    const without = { recipe_id: r.id, ingredients: [sure, { text: "made-up sugar", unsure: false }] };
    const stub = stubModel([ask(saveDraft("toolu_q", without)), ask(saveDraft("toolu_r", { ...without, remove: [was] })), say("Made up.")]);
    await send("je ne sais pas");
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${r.id}] ${title} just before this message: her message is about that recipe`);
    expect(toolResult(stub.sent[1]!)).toMatchObject({ is_error: true, value: expect.stringContaining(was) });
    expect(toolResult(stub.sent[2]!).value.missing[0]).toEqual({ field: "steps", ask: true });
    expect(await line()).toMatchObject([{ missing: ["steps"], unpublished: true, changed: true, ask: { fixed_id: "gap.steps" } }]); // still one line, for the steps
    const next = await cardOf(r.id);
    expect(next).toMatchObject({ line: "pending", gap: null, doubt: null, ingredients: [sure, { text: "made-up sugar", unsure: false }] });
    expect(await site()).toContain(WORDS["card.unsure"]); // until her touch
    expect((await tap(next.id, "publish")).body).toEqual({ tapped: "done" });
    const now = await site();
    expect(now).toContain("made-up sugar");
    expect(now).not.toContain(WORDS["card.unsure"]);
    expect(now).not.toMatch(figure);
  });

  it("a figure of a step (v2.198 B): its card's button, the list and the question say the same piece, the first doubt first; « plus tard » leaves the mark; « je ne sais pas » settles that step's figure alone, and the next one comes", async () => {
    const oven = "Made-up oven, 35 minutes (à vérifier), then rest.", syrup = "Made-up syrup: 1,5 l (à vérifier).", title = "Made-up steps to check";
    const r = await draft({ title, ingredients: WHOLE.ingredients, steps: ["Made-up step.", oven, syrup] });
    const line = async () => (await thread()).todo.filter((t) => t.recipe_id === r.id), question = (piece: string) => ({ fixed_id: "ask.figure", text: WORDS["ask.figure"].replace("{ingrédient}", piece) });
    expect(await cardOf(r.id)).toMatchObject({ line: "draft", doubt: null, doubtStep: 1 });
    expect(await line()).toMatchObject([{ missing: ["unsure"], figure: "35 minutes", ask: question("35 minutes") }]);
    stubModel([]);
    expect((await touch(r.id, "unsure")).body).toMatchObject({ ask: question("35 minutes") });
    stubModel([ask(saveDraft("toolu_p", { recipe_id: r.id, later: [{ field: "unsure", asked: 1, later: 1 }] })), say("Made up.")]);
    await send("plus tard");
    expect(await cardOf(r.id)).toMatchObject({ doubtStep: 1, steps: ["Made-up step.", oven, syrup] });
    // The step without its figure is refused until its old line is named, as an ingredient's; the other step keeps its mark.
    stubModel([]);
    await touch(r.id, "unsure");
    const without = { recipe_id: r.id, steps: ["Made-up step.", "Made-up oven, then rest.", syrup] };
    const stub = stubModel([ask(saveDraft("toolu_q", without)), ask(saveDraft("toolu_r", { ...without, remove: [oven] })), say("Made up.")]);
    await send("je ne sais pas");
    expect(stub.sent[0]!.body.system[1].text).toContain(`[${r.id}] ${title} just before this message: her message is about that recipe`);
    expect(toolResult(stub.sent[1]!)).toMatchObject({ is_error: true, value: expect.stringContaining("35 minutes") });
    expect(await cardOf(r.id)).toMatchObject({ doubtStep: 2, steps: without.steps });
    expect(await line()).toMatchObject([{ missing: ["unsure"], figure: "1,5 l", ask: question("1,5 l") }]);
    // Said right as it stands: only the mark goes, and nothing is left to check.
    stubModel([]);
    await touch(r.id, "unsure");
    stubModel([ask(saveDraft("toolu_s", { recipe_id: r.id, steps: [...without.steps.slice(0, 2), "Made-up syrup: 1,5 l."] })), say("Made up.")]);
    await send("made-up: yes, that much");
    const card = await cardOf(r.id);
    expect(card).toMatchObject({ doubtStep: null, steps: ["Made-up step.", "Made-up oven, then rest.", "Made-up syrup: 1,5 l."] });
    expect(await line()).toMatchObject([{ missing: [], unpublished: true }]);
    expect((await tap(card.id, "publish")).body).toEqual({ tapped: "done" });
    const site = await (await call("/recette/made-up-steps-to-check")).text();
    expect(site).toContain("Made-up syrup");
    expect(site).not.toContain(WORDS["card.unsure"]);
  });

  it("one button a card: an ingredient to check has it, its steps have none; a doubt in the time or her tip has none; nor has a card already on her site", async () => {
    const steps = ["Made-up 180 °C (à vérifier)."];
    const both = await draft({ title: "Made-up one button", ingredients: [{ text: "3 made-up eggs", unsure: true }], steps });
    expect(await cardOf(both.id)).toMatchObject({ doubt: { at: 0 }, doubtStep: null });
    const tip = await draft({ title: "Made-up no button", ...WHOLE, time: "1 h (à vérifier)" });
    expect(await cardOf(tip.id)).toMatchObject({ doubt: null, doubtStep: null });
    const online = await draft({ title: "Made-up step online", ingredients: WHOLE.ingredients, steps });
    await tap((await cardOf(online.id)).id, "publish");
    expect(await cardOf(online.id)).toMatchObject({ line: "published", doubt: null, doubtStep: null });
  });

  it("the mark in her own message, kept with the recipe, is no figure to check: a recipe is settled by what it holds", async () => {
    const stub = stubModel([ask(saveDraft("toolu_w", { title: "Made-up mark in her words", ...WHOLE })), say("Made up.")]);
    await send("made-up words she has copied: 200 g (à vérifier)");
    const id = toolResult(stub.sent[1]!).value.id as string;
    expect((await thread()).todo.find((t) => t.recipe_id === id)).toMatchObject({ missing: [], unpublished: true });
  });

  it("every card of it folded: a new one, its buttons live, and the question; a change waiting: its open card, and that its change is ready", async () => {
    const r = await draft({ title: "Made-up all folded" }), old = await cardOf(r.id);
    await env.DB.prepare("UPDATE card SET state = 'remplacée' WHERE id = ?").bind(old.id).run();
    stubModel([]);
    const { body } = await touch(r.id);
    expect(body).toMatchObject({ card: (await cardOf(r.id)).id, ask: { fixed_id: "ask.both" } });
    expect((await cardOf(r.id)).id).not.toBe(old.id);
    expect(await cardOf(r.id)).toMatchObject({ state: "ouverte", line: "draft" });
    const live = await draft({ title: "Made-up change waiting", ...WHOLE });
    await tap((await cardOf(live.id)).id, "publish");
    stubModel([ask(saveDraft("toolu_w", { recipe_id: live.id, time: "40 min" })), say("Made up.")]);
    await send("made-up change");
    expect((await touch(live.id)).body).toMatchObject({ card: (await cardOf(live.id)).id, ask: { fixed_id: "ask.changed", text: "Ton changement est prêt : touche « Publier »." } });
    expect((await thread()).messages.at(-1)).toMatchObject({ fixed_id: "ask.changed" });
  });

  it("a recipe off her list since, set aside, unknown, or no id at all: 404 and nothing written", async () => {
    const r = await draft({ title: "Made-up finished since", ...WHOLE });
    await tap((await cardOf(r.id)).id, "publish");
    const before = (await rows("SELECT 1 FROM event WHERE kind = 'tap'")).length;
    for (const id of [r.id, "0".repeat(32), "not-an-id"]) expect((await touch(id, "steps")).status).toBe(404);
    expect(await rows("SELECT 1 FROM event WHERE kind = 'tap'")).toHaveLength(before);
  });
});

describe("the recall of an unpublished change (§6; S4)", () => {
  const opening = () => post(`${ME}api/event`, { kind: "appareil", data: { ua: "made up" } });
  const reminders = async () => (await thread()).messages.filter((m) => m.fixed_id === "todo.remind").map((m) => m.text);
  const recalled = () => rows<{ recipe_id: string; data: string }>("SELECT recipe_id, data FROM event WHERE kind = 'rappel' ORDER BY id");

  it("after the reply to her first message at a later opening: the app's own line — ONE LINE, no card with it; her touch on it brings the recipe's card; once a version, one recipe an opening (v2.89, K6)", async () => {
    // Every earlier recipe of this file still waiting is recalled first, oldest first: they are counted, not named.
    const waitingBefore = (await thread()).todo.filter((t) => t.unpublished).length;
    const one = await draft({ title: "Made-up waits one", ...WHOLE });
    const two = await draft({ title: "Made-up waits two", ...WHOLE });
    const said = (await reminders()).length;
    // No opening since they were written: her next message recalls nothing.
    stubModel([say("A made-up reply.")]);
    await send("made-up words, same opening");
    expect(await reminders()).toHaveLength(said);

    for (let i = 0; i <= waitingBefore + 1; i++) {
      await opening();
      stubModel([say("A made-up reply.")]);
      const sent = await send("made-up first words of an opening");
      // After the reply, and never a model call of its own.
      const all = await thread();
      const reply = all.messages.findIndex((m) => m.turn === sent.turn);
      expect(all.messages[reply + 1]).toMatchObject({ who: "chat", fixed_id: "todo.remind" });
      // The same opening, a second message: nothing more.
      stubModel([say("A made-up reply.")]);
      await send("made-up second words of that opening");
      expect(await reminders()).toHaveLength(said + i + 1);
    }
    const events = (await recalled()).map((e) => ({ recipe: e.recipe_id, ...JSON.parse(e.data) }));
    expect(events.slice(-2)).toMatchObject([{ recipe: one.id, version: 1 }, { recipe: two.id, version: 1 }]);
    expect((await reminders()).slice(-2)).toEqual(["Made-up waits one attend encore ton « Publier ».", "Made-up waits two attend encore ton « Publier »."]);
    // One line, not the card: the recall wrote no card and folded none — her own card of it is as it was.
    const drawn = (await thread()) as unknown as { messages: { id: string; fixed_id: string | null; text: string }[]; cards: { id: string; recipe: string; state: string; turn: string | null }[]; recalls: Record<string, string> };
    expect(drawn.cards.filter((c) => c.recipe === one.id).map((c) => [c.state, c.turn === null])).toEqual([["ouverte", false]]);
    // The line knows its recipe, and her touch on it brings that recipe's latest card — as a line of « À compléter » does.
    const line = drawn.messages.filter((m) => m.fixed_id === "todo.remind" && m.text.startsWith("Made-up waits one")).at(-1)!;
    expect(drawn.recalls[line.id]).toBe(one.id);
    stubModel([]);
    const touched = await (await post(`${ME}api/todo/${one.id}`, { field: null })).json<{ card: string }>();
    const mine = (await thread()).cards.filter((c) => c.recipe === one.id);
    expect(mine.at(-1)).toMatchObject({ id: touched.card, state: "ouverte" });
    // Recalled once in its life: later openings say nothing more of these versions.
    await opening();
    stubModel([say("A made-up reply.")]);
    await send("made-up words, another opening");
    expect(await recalled()).toHaveLength(events.length);
    // She publishes one: its line is gone; a change to it later waits again, and is recalled at the opening after.
    expect((await tap(mine.at(-1)!.id, "publish")).body).toEqual({ tapped: "done" });
    // Published as it stands: its old line is no longer named as a control, though it stays in her
    // thread; and a forced call writes no card and no tap — it answers as for nothing to show.
    const after = (await thread()) as unknown as typeof drawn;
    expect(after.recalls[line.id]).toBeUndefined();
    expect(after.messages.some((m) => m.id === line.id)).toBe(true);
    const written = async () => (await rows<{ n: number }>("SELECT (SELECT count(*) FROM card) * 100000 + (SELECT count(*) FROM event WHERE kind = 'tap') AS n"))[0]!.n;
    const had = await written();
    stubModel([]);
    expect((await post(`${ME}api/todo/${one.id}`, { field: null })).status).toBe(404);
    expect(await written()).toBe(had);
    stubModel([ask(saveDraft("toolu_ch", { recipe_id: one.id, serves: "12" })), say("Made up.")]);
    await send("made-up change to the first");
    await opening();
    stubModel([say("A made-up reply.")]);
    await send("made-up words at the opening after");
    expect((await recalled()).map((e) => ({ recipe: e.recipe_id, ...JSON.parse(e.data) })).at(-1)).toMatchObject({ recipe: one.id, version: 2 });
  }, 30_000); // an opening for every recipe this file has left waiting: past 5 s on a busy computer

  it("the recall is for a quiet moment (v2.89, K6): a turn that changed a recipe, one that answered « Corriger », and one with a message of hers waiting do not say it — nor spend it: the next quiet turn of that opening does, once", async () => {
    // Every recipe of this file still waiting is recalled first; they are spent here, one opening each, so that what follows is about `waits`.
    for (let i = 0; i < 40; i++) {
      const before = (await reminders()).length;
      await opening();
      stubModel([say("A made-up reply.")]);
      await send("made-up words to spend an older recall");
      if ((await reminders()).length === before) break;
    }
    const waits = await draft({ title: "Made-up waits for a quiet moment", ...WHOLE });
    const other = await draft({ title: "Made-up she works on", ...WHOLE });
    expect((await tap((await cardOf(other.id)).id, "publish")).body).toEqual({ tapped: "done" }); // not waiting: only `waits` is
    const said = (await reminders()).length;
    await opening();
    // 1. A turn that changes a recipe: nothing said.
    stubModel([ask(saveDraft("toolu_q1", { recipe_id: other.id, time: "1 h" })), say("Made up.")]);
    await send("made-up: the other one takes an hour");
    expect(await reminders()).toHaveLength(said);
    expect((await tap((await cardOf(other.id)).id, "publish")).body).toEqual({ tapped: "done" });
    // 2. A turn that answers « Corriger » and changes nothing: nothing said.
    stubModel([]);
    expect((await tap((await cardOf(other.id)).id, "correct")).body).toEqual({ tapped: "done" });
    const corrected = stubModel([say("A made-up question back.")]);
    await send("made-up: something is wrong with it");
    expect(corrected.sent[0]!.body.system[1].text).toContain("She touched « Corriger »");
    expect(await reminders()).toHaveLength(said);
    // 3. Two messages, the second sent while the first is answered: the first turn ends with one waiting — nothing;
    //    the turn that follows is quiet, and says it — after its own reply, the last thing in her thread.
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    stubModel([{ ...say("A made-up first reply."), wait: gate }, say("A made-up second reply.")]);
    await post(`${ME}api/message`, { id: newId(), text: "made-up first of two", photo_ids: [] });
    await post(`${ME}api/message`, { id: newId(), text: "made-up second of two", photo_ids: [] });
    release();
    await turns().idle();
    const all = await thread();
    expect(all.messages.slice(-2).map((m) => [m.fixed_id, m.text])).toEqual([[null, "A made-up second reply."], ["todo.remind", "Made-up waits for a quiet moment attend encore ton « Publier »."]]);
    expect(all.messages.filter((m) => m.text === "A made-up first reply.")).toHaveLength(1);
    expect(await reminders()).toHaveLength(said + 1);
    // Once an opening: a later quiet turn says nothing more.
    stubModel([say("A made-up reply.")]);
    await send("made-up: later, the same opening");
    expect(await reminders()).toHaveLength(said + 1);
    void waits;
  }, 30_000); // an opening for every recipe this file has left waiting: past 5 s on a busy computer

  it("never about the recipe the turn was itself about: a turn that looked that recipe up says nothing of it (v2.89, K6)", async () => {
    for (let i = 0; i < 40; i++) {
      const before = (await reminders()).length;
      await opening();
      stubModel([say("A made-up reply.")]);
      await send("made-up words to spend an older recall, again");
      if ((await reminders()).length === before) break;
    }
    const about = await draft({ title: "Made-up the turn is about", ...WHOLE });
    const said = (await reminders()).length;
    await opening();
    stubModel([ask(tool("find_recipe", "toolu_about", { recipe_id: about.id, words: null })), say("A made-up answer about it.")]);
    await send("made-up: what does it say?");
    expect(await reminders()).toHaveLength(said);
    // The next quiet turn of that opening, about nothing: it is said then.
    stubModel([say("A made-up reply.")]);
    await send("made-up: thank you");
    expect((await reminders()).at(-1)).toBe("Made-up the turn is about attend encore ton « Publier ».");
  });

  it("the line comes with the reply (v2.191 A): from the first instant the reply can be read its turn has ended and the line is there, right after it", async () => {
    const waits = await draft({ title: "Made-up said with the reply", ...WHOLE });
    const said = (await reminders()).length;
    await opening();
    // The database is looked at after every batch of writes, as a page reading at that very instant would.
    const seen: { replied: number; status: string; lines: number }[] = [];
    const d1 = Object.getPrototypeOf(env.DB) as D1Database, batch = d1.batch;
    const spy = vi.spyOn(d1, "batch").mockImplementation(async function (this: D1Database, list: D1PreparedStatement[]) {
      const out = await batch.call(this, list);
      seen.push((await this.prepare(`SELECT (SELECT count(*) FROM message WHERE text = 'A made-up reply with its line.') AS replied,
        (SELECT t.status FROM turn t JOIN message m ON m.turn_id = t.id WHERE m.text = 'A made-up reply with its line.') AS status,
        (SELECT count(*) FROM message WHERE fixed_id = 'todo.remind') AS lines`).first())!);
      return out;
    } as never);
    try {
      stubModel([say("A made-up reply with its line.")]);
      await send("made-up quiet words");
    } finally { spy.mockRestore(); }
    const after = seen.filter((s) => s.replied);
    expect(after.length).toBeGreaterThan(0);
    for (const s of after) expect(s).toEqual({ replied: 1, status: "fait", lines: said + 1 });
    const two = (await rows<{ text: string; at: string }>("SELECT text, at FROM message ORDER BY at DESC, id DESC LIMIT 2")).reverse();
    expect(two.map((m) => m.text)).toEqual(["A made-up reply with its line.", "Made-up said with the reply attend encore ton « Publier »."]);
    expect(two[1]!.at > two[0]!.at).toBe(true); // never of one instant: they would be read in the order of their ids
    expect((await tap((await cardOf(waits.id)).id, "publish")).body).toEqual({ tapped: "done" });
  });

  it("the line never costs her the reply (v2.191 A): refused by the database, the turn ends with its reply all the same, and a later quiet turn says it", async () => {
    await draft({ title: "Made-up refused once", ...WHOLE });
    const said = (await reminders()).length;
    await opening();
    const d1 = Object.getPrototypeOf(env.DB) as D1Database, prepare = d1.prepare;
    const spy = vi.spyOn(d1, "prepare").mockImplementation(function (this: D1Database, sql: string) {
      return prepare.call(this, sql.startsWith("INSERT INTO message") && sql.includes("'todo.remind'") ? "INSERT INTO made_up_missing (a) SELECT ?1 || ?2 || ?3" : sql);
    });
    let turn = "";
    try {
      stubModel([say("A made-up reply, whatever happens.")]);
      turn = (await send("made-up words, the line refused")).turn!;
    } finally { spy.mockRestore(); }
    expect(await rows("SELECT status FROM turn WHERE id = ?", turn)).toEqual([{ status: "fait" }]);
    expect((await thread()).messages.filter((m) => m.turn === turn).map((m) => m.text)).toEqual(["A made-up reply, whatever happens."]);
    expect(await reminders()).toHaveLength(said);
    stubModel([say("A made-up reply.")]);
    await send("made-up words after it");
    expect((await reminders()).slice(said)).toEqual(["Made-up refused once attend encore ton « Publier »."]);
  });

  it("published while the reply was being ended (v2.191 A): the line, read as due, is not written", async () => {
    const one = await draft({ title: "Made-up published meanwhile", ...WHOLE });
    await opening();
    stubModel([]);
    const due = await recipes.recall(env, WORDS["todo.remind"], { id: newId(), corrected: false });
    expect(due).not.toBeNull();
    expect((await tap((await cardOf(one.id)).id, "publish")).body).toEqual({ tapped: "done" });
    const [reply, said] = [(await rows<{ id: string }>("SELECT id FROM message WHERE who = 'chat' ORDER BY at DESC LIMIT 1"))[0]!.id, (await reminders()).length];
    await env.DB.batch(due!(reply, newId()));
    expect(await reminders()).toHaveLength(said);
  });
});

describe("« remets comme avant », from her real taps (the review of 5a–5c, M1)", () => {
  it("two real « Publier », then the model asks for the version before: it is found from the taps' own events, and « Remettre » writes the version it made", async () => {
    const r = await draft({ title: "Made-up as before", serves: "4", ...WHOLE });
    expect((await tap((await cardOf(r.id)).id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([ask(saveDraft("toolu_c", { recipe_id: r.id, serves: "8" })), say("Made up.")]);
    await send("a made-up change");
    expect((await tap((await cardOf(r.id)).id, "publish")).body).toEqual({ tapped: "done" });
    const events = () => rows<{ data: string }>("SELECT data FROM event WHERE kind = 'tap' AND recipe_id = ? ORDER BY id", r.id);
    expect((await events()).map((e) => JSON.parse(e.data))).toEqual([{ tap: "publish", version: 1 }, { tap: "publish", version: 2 }]);
    // Nothing here was written by hand: the version before is read from those two taps.
    const stub = stubModel([ask(tool("prepare_restore", "toolu_r", { recipe_id: r.id, version: null })), say("Made up.")]);
    await send("made-up: put it back as before");
    expect(toolResult(stub.sent[1]!)).toMatchObject({ value: { version: 1 } });
    const back = await cardOf(r.id);
    expect(back).toMatchObject({ kind: "remise", version: 1, state: "ouverte" });
    expect((await tap(back.id, "restore")).body).toEqual({ tapped: "done" });
    expect(await rows("SELECT latest_version, published_version, state FROM recipe WHERE id = ?", r.id)).toEqual([{ latest_version: 3, published_version: 3, state: "publiée" }]);
    expect(JSON.parse((await events()).at(-1)!.data)).toEqual({ tap: "restore", version: 3 });
    // And « comme avant » once more goes back to the 8 servings she had published second.
    const again = stubModel([ask(tool("prepare_restore", "toolu_r2", { recipe_id: r.id, version: null })), say("Made up.")]);
    await send("made-up: as before, again");
    expect(toolResult(again.sent[1]!)).toMatchObject({ value: { version: 2 } });
  });
});

describe("a line of her list tapped late (the review of 5a–5c)", () => {
  it("a withdrawn recipe is not on her list, and a late tap on its old line shows no card to publish", async () => {
    const r = await draft({ title: "Made-up withdrawn since", ...WHOLE });
    expect((await tap((await cardOf(r.id)).id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off");
    expect((await tap((await cardOf(r.id)).id, "withdraw")).body).toEqual({ tapped: "done" });
    const cards = (await thread()).cards.filter((c) => c.recipe === r.id).length;
    expect((await post(`${ME}api/todo/${r.id}`, { field: null })).status).toBe(404);
    expect((await thread()).cards.filter((c) => c.recipe === r.id)).toHaveLength(cards);
    expect(await rows("SELECT state FROM recipe WHERE id = ?", r.id)).toEqual([{ state: "retirée" }]);
  });
});

describe("a long title's address", () => {
  it("a title of seventy characters and more is published — twice: the address cut at sixty, then the same with « -2 »", async () => {
    const title = "Made-up gratin de courgettes et de pommes de terre aux herbes du jardin";
    expect(title.length).toBeGreaterThanOrEqual(70);
    const slugs: string[] = [];
    for (let i = 0; i < 2; i++) {
      const r = await draft({ title, ...WHOLE });
      expect(await tap((await cardOf(r.id)).id, "publish")).toEqual({ status: 200, body: { tapped: "done" } });
      slugs.push((await rows<{ slug: string }>("SELECT slug FROM recipe WHERE id = ?", r.id))[0]!.slug);
    }
    const base = "made-up-gratin-de-courgettes-et-de-pommes-de-terre-aux-herbe"; // the title folded, cut at sixty
    expect(base).toHaveLength(60);
    expect(base.length).toBeGreaterThan(50); // past the length at which the database refuses a LIKE pattern
    expect(slugs).toEqual([base, `${base}-2`]);
    expect((await call(`/recette/${slugs[1]}`)).status).toBe(200);
  });
});

describe("a tap the site could not carry out (design/decisions.md, v2.52)", () => {
  it("her page's `erreur` for a tap raises the alerte `tap échoué` — once for a card and a kind of tap in an hour; another tap or card, its own", async () => {
    const failed = () => rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'tap échoué' ORDER BY id");
    const before = (await failed()).length;
    const tell = (tap: string, card: string) => post(`${ME}api/event`, { kind: "erreur", data: { message: `tap ${tap}: 500`, tap, card, status: 500 } });
    const [one, two] = ["c".repeat(32), "d".repeat(32)];
    for (let i = 0; i < 3; i++) expect((await tell("publish", one)).status).toBe(200);
    await tell("withdraw", one);
    await tell("publish", two);
    expect((await failed()).slice(before).map((a) => JSON.parse(a.data))).toEqual([
      { cause: "tap échoué", tap: "publish", card: one, status: 500 }, { cause: "tap échoué", tap: "withdraw", card: one, status: 500 }, { cause: "tap échoué", tap: "publish", card: two, status: 500 },
    ]);
    expect(await rows("SELECT count(*) AS n FROM event WHERE kind = 'erreur' AND json_extract(data, '$.card') = ?", one)).toEqual([{ n: 4 }]); // every `erreur` is kept
    // An hour later the same tap on the same card tells him again.
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-61 minutes'))").bind(JSON.stringify({ cause: "tap échoué", tap: "restore", card: one, status: 500 })).run();
    await tell("restore", one);
    expect((await failed()).filter((a) => JSON.parse(a.data).tap === "restore")).toHaveLength(2);
    // Any other page error raises none.
    await post(`${ME}api/event`, { kind: "erreur", data: { message: "made-up page error" } });
    expect((await failed()).length).toBe(before + 5);
    // A line of her list answered 500 twice: two `erreur` events, one alerte, counted by its recipe; a tap that names nothing, by its kind.
    const recipe = "e".repeat(32);
    for (let i = 0; i < 2; i++) await post(`${ME}api/event`, { kind: "erreur", data: { message: "tap todo: 500", tap: "todo", recipe, status: 500 } });
    for (let i = 0; i < 2; i++) await post(`${ME}api/event`, { kind: "erreur", data: { message: "tap site: 500", tap: "site", status: 500 } });
    expect((await failed()).slice(before + 5).map((a) => JSON.parse(a.data))).toEqual([{ cause: "tap échoué", tap: "todo", recipe, status: 500 }, { cause: "tap échoué", tap: "site", status: 500 }]);
    expect(await rows("SELECT count(*) AS n FROM event WHERE kind = 'erreur' AND json_extract(data, '$.recipe') = ?", recipe)).toEqual([{ n: 2 }]);
  });
});

describe("the card's quiet line for one missing thing (design/conversation.md §3.7)", () => {
  const opening = () => post(`${ME}api/event`, { kind: "appareil", data: { ua: "made up" } });
  const later = (field: string, asked: number, put: number) => ({ field, asked, later: put });

  it("names the first missing thing, in §6's order, when the reply asked nothing — and never a second question", async () => {
    const r = await draft({ title: "Made-up with gaps", ingredients: [{ text: "2 made-up things", unsure: false }] });
    expect((await cardOf(r.id)).gap).toBe("gap.steps"); // ingredients are there; the steps come before servings
    // The reply asks for the steps and records it: the card of that turn shows no line.
    stubModel([ask(saveDraft("toolu_g", { recipe_id: r.id, time: "20 min", later: [later("steps", 1, 0)] })), say("Made up, asking for the steps.")]);
    await send("made-up: twenty minutes");
    expect((await cardOf(r.id)).gap).toBeNull();
    // Still nothing until she next opens her section; then the line is back, on the card she comes back to.
    await opening();
    expect((await cardOf(r.id)).gap).toBe("gap.steps");
  });

  it("a field at two « plus tard » is never the line; her tip is asked once; a whole recipe has no line; a folded, a withdrawal or a published card has none", async () => {
    const r = await draft({ title: "Made-up later twice", ...WHOLE, serves: "4" });
    expect((await cardOf(r.id)).gap).toBe("gap.time");
    stubModel([ask(saveDraft("toolu_l", { recipe_id: r.id, later: [later("time", 2, 2), later("tip", 1, 0)] })), say("Made up.")]);
    await send("made-up: later for the time");
    await opening();
    // The card she comes back to (a tap on her list shows the one still open): the time is never asked again, her tip was asked once → the story.
    stubModel([]);
    expect((await post(`${ME}api/todo/${r.id}`, { field: null })).status).toBe(200);
    const again = await cardOf(r.id);
    expect([again.state, again.gap]).toEqual(["ouverte", "gap.story"]);
    const all = (await thread()).cards.filter((c) => c.recipe === r.id);
    expect(all.slice(0, -1).every((c) => c.state === "remplacée" && c.gap === null)).toBe(true);
    expect((await tap(again.id, "publish")).body).toEqual({ tapped: "done" });
    expect((await cardOf(r.id)).gap).toBeNull();
    const whole = await draft({ title: "Made-up whole", ...WHOLE, serves: "4", time: "1 h", tip: "Made-up tip.", story: "Made-up story." });
    expect((await cardOf(whole.id)).gap).toBeNull();
  });

  it("a card with a change waiting asks one thing (v2.112): no quiet question on it, though a draft with the same gap has one", async () => {
    // A draft with its story missing, opened again: the quiet question is there.
    const waits = await draft({ title: "Made-up with a change waiting", ...WHOLE, serves: "4", time: "1 h", tip: "Made-up tip." });
    await opening();
    expect((await cardOf(waits.id)).gap).toBe("gap.story");
    // Published, then changed: the card of the change — « Publier », « Corriger » — asks nothing more, at this opening or the next.
    expect((await tap((await cardOf(waits.id)).id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([ask(saveDraft("toolu_w", { recipe_id: waits.id, serves: "8" })), say("Made up.")]);
    await send("made-up change to a published recipe");
    await opening();
    const changed = await cardOf(waits.id);
    expect([changed.state, changed.line, changed.gap]).toEqual(["ouverte", "pending", null]);
    // Another draft, never published, with the same gap: still asked.
    const plain = await draft({ title: "Made-up plain draft", ...WHOLE, serves: "4", time: "1 h", tip: "Made-up tip." });
    await opening();
    expect((await cardOf(plain.id)).gap).toBe("gap.story");
  });
});

describe("the review of 5a–5c, its remaining minors", () => {
  it("a used card says « Sur ton site depuis le … » only while its own version is what the site shows: replaced once a newer one is published, withdrawn once the recipe is (m4); its day is her first tap's (n3)", async () => {
    const r = await draft({ title: "Made-up shown then not", ...WHOLE });
    const first = await cardOf(r.id);
    expect((await tap(first.id, "publish")).body).toEqual({ tapped: "done" });
    const day = (await cardOf(r.id)).done_at;
    expect((await tap(first.id, "publish")).body).toEqual({ tapped: "again" }); // a later touch on the used button
    expect((await thread()).cards.find((c) => c.id === first.id)).toMatchObject({ line: "published", done_at: day });
    stubModel([ask(saveDraft("toolu_v", { recipe_id: r.id, time: "2 h" })), say("Made up.")]);
    await send("made-up change");
    const second = await cardOf(r.id);
    expect((await thread()).cards.find((c) => c.id === first.id)).toMatchObject({ line: "published" }); // still what the site shows
    expect((await tap(second.id, "publish")).body).toEqual({ tapped: "done" });
    const now = (await thread()).cards;
    expect([now.find((c) => c.id === first.id)!.line, now.find((c) => c.id === second.id)!.line]).toEqual(["replaced", "published"]);
    stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off");
    expect((await tap((await cardOf(r.id)).id, "withdraw")).body).toEqual({ tapped: "done" });
    const after = (await thread()).cards;
    expect([after.find((c) => c.id === first.id)!.line, after.find((c) => c.id === second.id)!.line]).toEqual(["withdrawn", "withdrawn"]);
    expect(after.find((c) => c.id === second.id)!.slug).toBeNull();
  });

  it("two taps on « Publier » at once: one does it, the other is an event only, one version (m15)", async () => {
    const r = await draft({ title: "Made-up tapped twice at once", ...WHOLE });
    const card = await cardOf(r.id);
    const both = await Promise.all([tap(card.id, "publish"), tap(card.id, "publish")]);
    expect(both.map((b) => b.body.tapped).sort()).toEqual(["again", "done"]);
    expect(await rows("SELECT count(*) AS n FROM recipe_version WHERE recipe_id = ?", r.id)).toEqual([{ n: 1 }]);
    expect((await taps(card.id)).map((t) => JSON.parse(t.data).again ?? false).sort()).toEqual([false, true]);
  });

  it("a line of her list touched while a turn runs does the same as with none: the card and the question at once, no turn opened (design/decisions.md, A)", async () => {
    const r = await draft({ title: "Made-up tapped while busy", ingredients: [{ text: "1 made-up thing", unsure: false }] });
    const busy = "f".repeat(32);
    await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))").bind(busy).run();
    const before = (await rows("SELECT 1 FROM turn")).length;
    stubModel([]);
    const res = await post(`${ME}api/todo/${r.id}`, { field: "steps" });
    expect([res.status, await res.json()]).toMatchObject([200, { card: (await cardOf(r.id)).id, ask: { fixed_id: "gap.steps" } }]);
    expect(await rows("SELECT 1 FROM turn")).toHaveLength(before);
    expect((await thread()).messages.at(-1)).toMatchObject({ who: "chat", fixed_id: "gap.steps" });
    await env.DB.prepare("UPDATE turn SET status = 'coupé', error_kind = 'made up', ms = 1 WHERE id = ?").bind(busy).run();
  });

  it("two touches on a « pas encore publiée » line within a second make one card: the second shows the one still open and writes no other (v2.63)", async () => {
    const r = await draft({ title: "Made-up touched twice", ...WHOLE });
    stubModel([]);
    const cardsOf = async () => (await thread()).cards.filter((c) => c.recipe === r.id);
    const open = (await cardsOf()).at(-1)!;
    const events = async () => (await rows("SELECT 1 FROM event WHERE kind = 'tap' AND recipe_id = ?", r.id)).length;
    const before = await events();
    const [a, b] = await Promise.all([post(`${ME}api/todo/${r.id}`, { field: null }), post(`${ME}api/todo/${r.id}`, { field: null })]);
    const label = { card: open.id, ask: { id: expect.any(String), fixed_id: "ask.ready", text: WORDS["ask.ready"], title: "Made-up touched twice" } }, answers = [await a.json<{ ask: { id: string } }>(), await b.json<{ ask: { id: string } }>()];
    expect(answers).toEqual([label, label]);
    expect((await cardsOf()).map((c) => [c.id, c.state])).toEqual([[open.id, "ouverte"]]);
    // One label, not two, whichever came first; each touch is in the record.
    expect(answers[0]!.ask.id).toBe(answers[1]!.ask.id);
    expect(await events()).toBe(before + 2);
    // Once that card is used, the line's touch writes a new one — as before.
    expect((await tap(open.id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([ask(saveDraft("toolu_n", { recipe_id: r.id, time: "3 h" })), say("Made up.")]);
    await send("made-up change after publishing");
    const pending = (await cardsOf()).at(-1)!;
    expect((await (await post(`${ME}api/todo/${r.id}`, { field: null })).json())).toMatchObject({ card: pending.id, ask: { fixed_id: "ask.changed" } });
  });

  it("an address that cannot be read is an address that leads nowhere: 404, never a fault (m14)", async () => {
    for (const path of ["/recette/%", "/recette/%E0%A4%A"]) expect((await call(path)).status, path).toBe(404);
  });
});

describe("v2.69's page rulings, the site's side", () => {
  it("her list tells a change waiting on a recipe that IS on her site from a recipe never published — never the other way", async () => {
    const live = await draft({ title: "Made-up on the site, changed", ...WHOLE });
    expect((await tap((await cardOf(live.id)).id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([ask(saveDraft("toolu_c", { recipe_id: live.id, time: "40 min" })), say("Made up.")]);
    await send("made-up change to a published recipe");
    const never = await draft({ title: "Made-up never published", ...WHOLE });
    const list = (await thread()).todo;
    expect(list.find((t) => t.recipe_id === live.id)).toMatchObject({ unpublished: true, changed: true });
    expect(list.find((t) => t.recipe_id === never.id)).toMatchObject({ unpublished: true, changed: false });
    expect(WORDS["todo.changed"]).toBe("{titre} — Ton changement n'est pas encore sur ton site");
  });

  it("« Corriger » on the card of the version her site shows writes the chat's line as on a draft; never on a card whose version the site no longer shows", async () => {
    const r = await draft({ title: "Made-up published, to correct", ...WHOLE });
    const card = await cardOf(r.id);
    expect((await tap(card.id, "publish")).body).toEqual({ tapped: "done" });
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    const all = await thread();
    expect(all.messages.at(-1)).toMatchObject({ who: "chat", fixed_id: "correct.ask", text: WORDS["correct.ask"] });
    expect(all.cards.find((c) => c.id === card.id)).toMatchObject({ state: "faite", line: "published" });
    expect((await taps(card.id)).map((t) => JSON.parse(t.data).tap)).toEqual(["publish", "correct"]);
    // A newer version published: the older card is folded. Her touch on it — only possible as an answer
    // replaces it under her finger — is honoured for the recipe: the line is written, on the card that can be corrected.
    stubModel([ask(saveDraft("toolu_n", { recipe_id: r.id, time: "1 h" })), say("Made up.")]);
    await send("made-up change");
    expect((await tap((await cardOf(r.id)).id, "publish")).body).toEqual({ tapped: "done" });
    const lines = (await thread()).messages.filter((m) => m.fixed_id === "correct.ask").length;
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.filter((m) => m.fixed_id === "correct.ask")).toHaveLength(lines + 1);
    expect((await taps((await cardOf(r.id)).id)).map((t) => JSON.parse(t.data).tap)).toContain("correct");
  });
});

describe("« Corriger », never without effect (design/decisions.md, v2.84 (1))", () => {
  it("writes its line; a second touch while that line is the thread's last writes nothing more; once anything was said since, the line is written again; each line knows its recipe's title", async () => {
    const r = await draft({ title: "Made-up <tarte> d'hier", ...WHOLE });
    const other = await draft({ title: "Made-up other recipe", ...WHOLE });
    const card = await cardOf(r.id);
    const lines = async () => (await thread()).messages.filter((m) => m.fixed_id === "correct.ask");
    const before = (await lines()).length;
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    expect(await lines()).toHaveLength(before + 1);
    // A second touch, the line still last: done, nothing written twice — her page brings her to it.
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    expect(await lines()).toHaveLength(before + 1);
    // Another card's « Corriger » is another line, for its own recipe.
    expect((await tap((await cardOf(other.id)).id, "correct")).body).toEqual({ tapped: "done" });
    expect(await lines()).toHaveLength(before + 1); // one waits at a time: the first card's, unanswered, is taken back
    // Something was said since: the first card's line is written again, at the end.
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    const all = await lines();
    expect(all).toHaveLength(before + 1);
    expect((await thread()).messages.at(-1)!.id).toBe(all.at(-1)!.id);
    // Each line's recipe, by her own title as it is stored — the page escapes it.
    const corrects = ((await thread()) as unknown as { corrects: Record<string, { title: string; card: string }> }).corrects;
    expect(corrects[all.at(-1)!.id]!.title).toBe("Made-up <tarte> d'hier");
    expect((await taps(card.id)).map((t) => JSON.parse(t.data)).filter((d) => d.tap === "correct").map((d) => [typeof d.line, d.shown ?? false])).toEqual([["string", false], ["string", true], ["string", false]]);
  });
});

describe("the turn's context says which recipe she touched « Corriger » on (design/decisions.md, v2.84 (1))", () => {
  const LINE = "She touched « Corriger » on the card of";
  const contextOf = async (words: string) => {
    const stub = stubModel([say("Made up.")]);
    await send(words);
    return stub.sent[0]!.body.system[1].text as string;
  };

  it("the card three recipes back: the next message's context names that recipe by id and title; the message after it does not", async () => {
    const far = await draft({ title: "Made-up far-up recipe", ...WHOLE });
    for (const title of ["Made-up newer one", "Made-up newer two", "Made-up newer three"]) await draft({ title, ...WHOLE });
    expect(await contextOf("made-up: nothing touched yet")).not.toContain(LINE);
    stubModel([]);
    expect((await tap((await cardOf(far.id)).id, "correct")).body).toEqual({ tapped: "done" });
    const context = await contextOf("made-up: 40 minutes plutôt");
    expect(context).toContain(`${LINE} [${far.id}] Made-up far-up recipe just before this message: her message is about that recipe, unless it plainly names another.`);
    expect(context.split(LINE)).toHaveLength(2); // once
    // That message is answered: the touch is older than it, and the line is gone.
    expect(await contextOf("made-up: something else, later")).not.toContain(LINE);
  });

  it("two touches on two cards: the last wins; a touch followed by an unrelated message still gives the line once, and the chat judges", async () => {
    const first = await draft({ title: "Made-up first touched", ...WHOLE });
    const second = await draft({ title: "Made-up second touched", ...WHOLE });
    stubModel([]);
    await tap((await cardOf(first.id)).id, "correct");
    await tap((await cardOf(second.id)).id, "correct");
    const context = await contextOf("made-up: what is the weather like");
    expect(context).toContain(`${LINE} [${second.id}] Made-up second touched`);
    expect(context).not.toContain(`${LINE} [${first.id}]`);
    expect(await contextOf("made-up: and now the recipe")).not.toContain(LINE);
  });

  it("a recipe withdrawn since the touch gives no line; a touch on a folded card is honoured for its recipe (K24)", async () => {
    const r = await draft({ title: "Made-up withdrawn since", serves: "4", ...WHOLE });
    const card = await cardOf(r.id);
    await tap(card.id, "publish");
    stubModel([ask(tool("prepare_withdrawal", "toolu_w", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off");
    const retrait = await cardOf(r.id);
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" }); // the published card's own « Corriger »
    expect((await tap(retrait.id, "withdraw")).body).toEqual({ tapped: "done" });
    expect(await contextOf("made-up: after the withdrawal")).not.toContain(LINE);
    // A folded card: the tap is honoured for the recipe, on the card that replaced it — and the chat is told which recipe.
    const old = await draft({ title: "Made-up folded card", ...WHOLE });
    const folded = await cardOf(old.id);
    stubModel([ask(saveDraft("toolu_f", { recipe_id: old.id, time: "1 h" })), say("Made up.")]);
    await send("made-up: a newer version");
    stubModel([]);
    expect((await tap(folded.id, "correct")).body).toEqual({ tapped: "done" });
    expect(await contextOf("made-up: after a folded card's tap")).toContain(LINE);
  });

  it("a context with no such touch is written as before, to the letter: the replay of an older turn is unchanged", () => {
    const facts = { now: "2026-12-22T10:00:00.000Z", recipes: [], todo: 0, firstSinceOpening: false, saved: [], tapped: null };
    expect(contextText({ ...facts, correcting: null, question: null })).toBe(contextText(facts));
    expect(contextText(facts)).not.toMatch(/Corriger|Poser une question/);
    expect(RENDER).toBe(5); // v2.84 did not move the builder's rule — the context is a row of its own, kept with each turn; it was 4 from v2.108 (the welcome's line) and is 5 since v2.121 (a photo taken out), not for this
  });
});

describe("the way out of « Corriger » (design/decisions.md, v2.85)", () => {
  const messagesOf = async (inputIds: string[] = []) => (await data.runMessages(env, inputIds, 1000)).thread.map((m) => m.id);
  const pageOf = async () => (await thread()).messages.map((m) => m.id);

  it("her thread and the model's thread are two reads with one condition: the same messages before, the same after a line is taken back — and with nothing taken back, every stored message", async () => {
    // (Earlier tests of this file have touched one thing after another: the lines their next touch took back are aside.)
    const aside = new Set((await rows<{ line: string }>("SELECT json_extract(data, '$.line') AS line FROM event WHERE json_extract(data, '$.tap') = 'correct-back'")).map((e) => e.line));
    const stored = async () => (await rows<{ id: string }>("SELECT id FROM message ORDER BY at, id")).map((m) => m.id).filter((id) => !aside.has(id));
    expect(await pageOf()).toEqual(await messagesOf());
    const r = await draft({ title: "Made-up recipe to take back", ...WHOLE });
    const card = await cardOf(r.id);
    stubModel([]);
    await tap(card.id, "correct");
    const line = (await thread()).messages.at(-1)!;
    expect(line.fixed_id).toBe("correct.ask");
    expect(await pageOf()).toEqual(await messagesOf());
    const before = await stored();
    const events = (await rows("SELECT 1 FROM event")).length;
    expect((await tap(card.id, "uncorrect")).body).toEqual({ tapped: "done" });
    // One event; nothing deleted; the line in neither read.
    expect(await stored()).toEqual(before);
    expect((await rows("SELECT 1 FROM event")).length).toBe(events + 1);
    expect((await taps(card.id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: line.id });
    expect(await pageOf()).toEqual(await messagesOf());
    expect(await pageOf()).not.toContain(line.id);
    expect(await pageOf()).toEqual(before.filter((id) => id !== line.id));
    // Taken back once: a second touch on the cross writes nothing.
    expect((await tap(card.id, "uncorrect")).body).toEqual({ tapped: "again" });
    expect((await rows("SELECT 1 FROM event")).length).toBe(events + 1);
  });

  it("touch, take back, then « enlève le sel »: the context names no recipe and the thread sent holds no « Dis-moi ce qui ne va pas. »; « Corriger » touched afterwards starts again", async () => {
    const r = await draft({ title: "Made-up salted recipe", ...WHOLE });
    const card = await cardOf(r.id);
    stubModel([]);
    // (Other tests of this file left « Corriger » lines of their own in her thread, rightly still sent: they are counted.)
    const linesSent = async () => (await data.runMessages(env, [], 30)).thread.filter((m) => m.text === WORDS["correct.ask"]).length;
    const others = await linesSent();
    await tap(card.id, "correct");
    expect(await linesSent()).toBeGreaterThanOrEqual(1); // her touch's line is in what would be sent
    await tap(card.id, "uncorrect");
    expect(await linesSent()).toBe(others);
    const stub = stubModel([say("Made up.")]);
    await send("made-up: enlève le sel");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
    expect(JSON.stringify(stub.sent[0]!.body.messages).split(WORDS["correct.ask"]).length - 1).toBe(others);
    // Afterwards: the line is written anew, and the next message's context names the recipe again.
    stubModel([]);
    expect((await tap(card.id, "correct")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.at(-1)).toMatchObject({ fixed_id: "correct.ask" });
    const again = stubModel([say("Made up.")]);
    await send("made-up: et le poivre");
    expect(again.sent[0]!.body.system[1].text).toContain(`She touched « Corriger » on the card of [${r.id}] Made-up salted recipe`);
    // Once she has answered, the line can no longer be taken back: it is the record of which recipe the correction was for.
    expect((await tap(card.id, "uncorrect")).body).toEqual({ tapped: "again" });
  });

  it("a recipe put back by « Remettre »: « Corriger » on the restore's own card, then its cross — the line in neither thread, and the recipe no longer named", async () => {
    const r = await draft({ title: "Made-up put back, then left alone", ...WHOLE });
    await tap((await cardOf(r.id)).id, "publish");
    stubModel([ask(tool("prepare_withdrawal", "toolu_pw", { recipe_id: r.id })), say("Made up.")]);
    await send("made-up: take it off");
    expect((await tap((await cardOf(r.id)).id, "withdraw")).body).toEqual({ tapped: "done" });
    stubModel([ask(tool("prepare_restore", "toolu_pr", { recipe_id: r.id, version: null })), say("Made up.")]);
    await send("made-up: put it back");
    const remise = await cardOf(r.id);
    expect((await tap(remise.id, "restore")).body).toEqual({ tapped: "done" });
    expect(await cardOf(r.id)).toMatchObject({ id: remise.id, kind: "remise", state: "faite", line: "restored" });
    stubModel([]);
    // (Lines other tests of this file left in her thread are rightly still sent: they are counted, over what a turn sends.)
    const linesSent = async () => (await data.runMessages(env, [], 30)).thread.filter((m) => m.text === WORDS["correct.ask"]).length;
    const [pageBefore, sentBefore, linesBefore] = [await pageOf(), await messagesOf(), await linesSent()];
    // « Corriger »: the line is written, on the restore's own card, in her thread and in the model's.
    expect((await tap(remise.id, "correct")).body).toEqual({ tapped: "done" });
    const line = (await thread()).messages.at(-1)!;
    expect(line).toMatchObject({ who: "chat", fixed_id: "correct.ask" });
    expect(await messagesOf()).toContain(line.id);
    expect(await recipes.correcting(env)).toEqual({ recipe: r.id, wish: null, question: false });
    // Its cross: one event on that card, and both threads are what they were before the touch.
    expect((await tap(remise.id, "uncorrect")).body).toEqual({ tapped: "done" });
    expect((await taps(remise.id)).map((t) => JSON.parse(t.data)).at(-1)).toMatchObject({ tap: "correct-back", line: line.id });
    expect(await pageOf()).toEqual(pageBefore);
    expect(await messagesOf()).toEqual(sentBefore);
    expect(await recipes.correcting(env)).toBeNull();
    // What the model is given with her next words: no such line more than before, and no recipe named.
    expect(await linesSent()).toBe(linesBefore);
    const stub = stubModel([say("Made up.")]);
    await send("made-up: something else altogether");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
    expect(JSON.stringify(stub.sent[0]!.body.messages).split(WORDS["correct.ask"]).length - 1).toBe(linesBefore);
    // The recipe itself did not move: still on her site, as « Remettre » left it.
    expect(await rows("SELECT state, latest_version, published_version FROM recipe WHERE id = ?", r.id)).toEqual([{ state: "publiée", latest_version: 2, published_version: 2 }]);
  });

  it("« Corriger », then « Publier » on the same recipe: its label goes with the tap, and her next words are about no recipe; another recipe's label stays (v2.152)", async () => {
    const one = await draft({ title: "Made-up corrected then published", ...WHOLE });
    const two = await draft({ title: "Made-up published meanwhile", ...WHOLE });
    stubModel([]);
    await tap((await cardOf(one.id)).id, "correct");
    const line = (await thread()).messages.at(-1)!;
    expect(line.fixed_id).toBe("correct.ask");
    expect((await tap((await cardOf(two.id)).id, "publish")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.map((m) => m.id)).toContain(line.id);
    expect((await tap((await cardOf(one.id)).id, "publish")).body).toEqual({ tapped: "done" });
    expect((await thread()).messages.map((m) => m.id)).not.toContain(line.id);
    const stub = stubModel([say("Made up.")]);
    await send("made-up: something else");
    expect(stub.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
  });

  it("a touch taken back right after another recipe's « Corriger »: the newest of the two decides", async () => {
    const one = await draft({ title: "Made-up one, taken back", ...WHOLE });
    const two = await draft({ title: "Made-up two, kept", ...WHOLE });
    stubModel([]);
    await tap((await cardOf(one.id)).id, "correct");
    await tap((await cardOf(one.id)).id, "uncorrect");
    await tap((await cardOf(two.id)).id, "correct");
    const stub = stubModel([say("Made up.")]);
    await send("made-up: change it");
    expect(stub.sent[0]!.body.system[1].text).toContain(`She touched « Corriger » on the card of [${two.id}]`);
  });
});

describe("a tap that names nothing", () => {
  it("an unknown card, an id of another shape, an action that does not exist: 404, nothing written", async () => {
    const r = await draft({ title: "Made-up last" });
    const card = await cardOf(r.id);
    const count = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event"))[0]!.n;
    const before = await count();
    for (const path of [`card/${"0".repeat(32)}/publish`, "card/not-an-id/publish", `card/${card.id}/explode`]) expect((await post(`${ME}api/${path}`, {})).status).toBe(404);
    expect(await count()).toBe(before);
    expect(await rows("SELECT state FROM card WHERE id = ?", card.id)).toEqual([{ state: "ouverte" }]);
  });
});
