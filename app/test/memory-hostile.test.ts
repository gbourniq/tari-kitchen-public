// Her memories, by the ways one could be lost, doubled or handed on (design/decisions.md): a correction,
// one shared and then corrected, one taken out that her site still shows, and a wish offered anew after a memory was
// refused. Every memory, name and dish is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as memories from "../src/memories";
import * as recipes from "../src/recipes";
import { answer } from "../src/wish-card";
import { SESSION, addHerKey, ended, publish, rows, send, toolResult } from "./helpers";
import { message, saveDraft, stubModel, text, tool, type Step } from "./stub-model";
import { withBot } from "./stub-telegram";
import { addHisKey, claim } from "./wish-helpers";

beforeAll(async () => {
  await addHerKey();
  await addHisKey();
});

let n = 0;
const ask = (...blocks: object[]): Step => ({ body: message(blocks, "tool_use") });
const say = (words: string): Step => ({ body: message([text(words)]) });
const hers = (action: string, input: object) => tool("her_memories", `toolu_hostile_${++n}`, { action, recipe_id: "", memory_id: "", words: "", clear: true, ...input });
/** One turn that makes this call alone; what the call gave back. */
async function one(block: object) {
  const stub = stubModel([ask(block), say("Une réponse inventée.")]);
  expect((await ended((await send("Un mot inventé.")).turn)).status).toBe("fait");
  return toolResult(stub.sent[1]!);
}
const dish = async (more: object = {}): Promise<string> =>
  (await one(saveDraft(`toolu_hostile_${++n}`, { title: `Plat inventé, lecture hostile ${++n}`, steps: ["Étaler la pâte."], ...more }))).value.id as string;
const keep = async (recipe: string, words: string): Promise<string> => (await one(hers("keep", { recipe_id: recipe, words }))).value.memory_id as string;

describe("a correction never loses a memory", () => {
  const WHOLE = "En juillet, Anselmine Roudoudou cuisait les prunes sur le quai de Bellegrave, et tout le village attendait devant la porte.";
  it("only the words to change, sent in place of the whole memory: refused, and the memory is what it was; the whole of it, corrected: written", async () => {
    const id = await dish(), memory = await keep(id, WHOLE);
    const r = await one(hers("change", { memory_id: memory, words: "C'était en juin, pas en juillet." }));
    expect(r.is_error).toBe(true);
    expect(String(r.value)).not.toMatch(/Anselmine|Bellegrave/); // a refusal repeats nothing of hers
    expect((await memories.list(env, id)).map((m) => m.text)).toEqual([WHOLE]);
    const fixed = WHOLE.replace("juillet", "juin");
    expect((await one(hers("change", { memory_id: memory, words: fixed }))).is_error).toBeFalsy();
    expect((await memories.list(env, id)).map((m) => m.text)).toEqual([fixed]);
  });
});

describe("a memory that is also in its recipe", () => {
  it("shared, corrected, then shared again: the corrected words take the place of the old ones in the story, never beneath them", async () => {
    const was = "En juillet, Ferdinande Clapotis battait la crème sur les marches du lavoir.", now = was.replace("juillet", "juin");
    const id = await dish({ story: "Une histoire inventée." }), memory = await keep(id, was);
    await one(hers("to_recipe", { memory_id: memory }));
    await one(hers("change", { memory_id: memory, words: now }));
    await one(hers("to_recipe", { memory_id: memory }));
    expect((await recipes.recipe(env, id))!.body.story).toBe(`Une histoire inventée.\n\n${now}`);
  });
  it("taken out while her site shows it: her agent is told which recipe still does", async () => {
    const words = "Le tambour Isidorin annonçait la soupe depuis le clocher de Montfroid.";
    const id = await dish(), memory = await keep(id, words);
    await one(hers("to_recipe", { memory_id: memory }));
    await publish(id);
    expect((await one(hers("take_out", { memory_id: memory }))).value).toMatchObject({ also_on_her_site: [id] });
  });
});

describe("a wish offered anew", () => {
  it("the first offer held a memory the tool refused to keep; she says the wish otherwise, then yes: the runner is not handed it", async () => {
    const memory = "La couturière Hortensiane Pimbêchou dansait au bal des pompiers de Grisonville.";
    const offer = (card: string, words: string) => tool("note_wish", `toolu_hostile_${++n}`, { words, summary: `Un résumé inventé ${n}`, kind: "souhait", step: "offer", card });
    const cards = () => rows<{ card: string; turn: string }>("SELECT card_id AS card, turn_id AS turn FROM event WHERE kind = 'souhait proposé' ORDER BY id");
    stubModel([ask(hers("keep", { recipe_id: "0".repeat(32), words: memory }), offer("", `${memory} Je voudrais une page inventée.`)), say("Une réponse inventée.")]);
    expect((await ended((await send(`${memory} Je voudrais une page inventée.`)).turn)).status).toBe("fait");
    expect(await rows("SELECT 1 FROM souvenir WHERE text = ?", memory)).toEqual([]);
    const [first] = await cards();
    stubModel([ask(offer(first!.card, "Plutôt une page inventée en bleu.")), say("Une réponse inventée.")]);
    await ended((await send("Plutôt une page inventée en bleu.")).turn);
    const second = (await cards()).at(-1)!;
    expect(second.card).not.toBe(first!.card);
    expect(await answer(env, second.card, true, { session: SESSION })).toBe("done");
    // The new wish holds her words of both messages, and the turn it names is the second one, where no memory was asked for.
    expect((await rows<{ text: string }>("SELECT text FROM wish WHERE id = ?", second.card))[0]!.text).toContain("Hortensiane");
    expect(await claim(withBot())).toBeNull();
  });
});
