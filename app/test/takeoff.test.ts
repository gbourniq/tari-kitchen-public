// « La retirer de ton site » under a published card (design/decisions.md), on the server: a touch writes
// the one question of S8 and its event, and takes nothing off.

import { beforeAll, expect, it } from "vitest";
import { addVersion, cards, createRecipe, readBody } from "../src/recipes";
import { env } from "cloudflare:workers";
import { ME, addHerKey, anon, post, publish, rows } from "./helpers";
import { newId } from "../src/ids";

beforeAll(() => addHerKey());
const online = async (id: string) => (await anon(`/recette/${id}`)).status;
const open = (id: string) => rows<{ id: string; turn_id: string | null; version: number }>("SELECT id, turn_id, version FROM card WHERE recipe_id = ? AND kind = 'retrait' AND state = 'ouverte'", id);
/** A recipe is always made by a turn. */
const turn = async () => { const id = newId(); await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'fini', '2026-12-25T10:00:00.000Z')").bind(id).run(); return id; };

it("the first touch asks, the second shows the same question; the recipe stays on her site until « Retirer »; a draft, a recipe already off, an unknown card: not found, nothing written", async () => {
  const made = await createRecipe(env, await turn(), readBody({ title: "Made-up taken off", ingredients: [{ text: "3 made-up eggs", unsure: false }], steps: ["A made-up step."] }));
  const takeoff = (card: string) => post(`${ME}api/card/${card}/takeoff`, {});
  expect((await takeoff(made.card)).status).toBe(404); // a draft has nothing to take off
  await publish(made.id);
  const first = await takeoff(made.card), again = await takeoff(made.card);
  const { card } = (await first.json()) as { card: string };
  expect([first.status, again.status, ((await again.json()) as { card: string }).card]).toEqual([200, 200, card]);
  expect(await open(made.id)).toEqual([{ id: card, turn_id: null, version: made.version }]);
  expect(await rows("SELECT json_extract(data, '$.tap') AS tap FROM event WHERE card_id = ? ORDER BY id", card)).toEqual([{ tap: "takeoff" }, { tap: "takeoff" }]);
  expect(await online(made.id)).toBe(200);
  expect((await cards(env)).filter((c) => c.recipe === made.id).map((c) => [c.kind, c.line])).toEqual([["recette", "published"], ["retrait", "open"]]);
  expect((await post(`${ME}api/card/${card}/withdraw`, {})).status).toBe(200);
  expect([await online(made.id), (await takeoff(made.card)).status, (await takeoff("0".repeat(32))).status, (await open(made.id)).length]).toEqual([404, 404, 404, 0]);
});

it("a change that waits for « Publier » keeps its card and its button while the question stands, and can be published; « Retirer » folds it", async () => {
  const body = (what: string) => readBody({ title: "Made-up with a change", ingredients: [{ text: `eggs ${what}`, unsure: false }], steps: ["A made-up step."] });
  const made = await createRecipe(env, await turn(), body("made-up one"));
  await publish(made.id);
  const state = async () => (await cards(env)).filter((c) => c.recipe === made.id).map((c) => [c.kind, c.line]);
  const ask = async () => ((await (await post(`${ME}api/card/${made.card}/takeoff`, {})).json()) as { card: string }).card;
  const change = await addVersion(env, await turn(), made.id, body("made-up two"));
  await ask();
  expect(await state()).toEqual([["recette", "published"], ["recette", "pending"], ["retrait", "open"]]);
  expect((await post(`${ME}api/card/${change.card}/publish`, {})).status).toBe(200);
  expect(await (await anon(`/recette/${made.id}`)).text()).toContain("eggs made-up two");
  const next = await addVersion(env, await turn(), made.id, body("made-up three")); // a new card of the chat's folds what is open, the question too
  expect(await open(made.id)).toEqual([]);
  const question = await ask();
  expect((await post(`${ME}api/card/${question}/withdraw`, {})).status).toBe(200);
  expect(await rows("SELECT id, state FROM card WHERE id IN (?, ?) ORDER BY id = ? DESC", next.card, question, next.card)).toEqual([{ id: next.card, state: "remplacée" }, { id: question, state: "faite" }]);
  expect(await online(made.id)).toBe(404);
});
