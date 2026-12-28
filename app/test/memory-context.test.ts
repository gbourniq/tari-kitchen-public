// What her agent is given of her memories at each turn (design/decisions.md, point 3): how many a recipe
// has, and never a word of one — nor in what the context repeats of her wishes, of a reply, or of what a cut turn had
// done; and, when a turn takes up a cut one, that a memory is already kept. The memories are planted as rows of their
// own. Every memory, name and dish is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as memories from "../src/memories";
import { ME, addHerKey, call, chatLines, ended, post, rows, send, toolResult, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, tool } from "./stub-model";

const MEMORY = "La valise verte d'Hermentrude sentait la vanille et le train de nuit.";
const holds = (words: string) => /hermentrude|valise verte/i.test(words);
const UNSAID = "(not repeated here: part of it may be a memory she keeps for herself)";
const ask = (block: object) => ({ body: message([block], "tool_use") });
const say = (words: string) => ({ body: message([text(words)]) });
const DOWN = [1, 2, 3].map(() => apiError(500, "api_error", "made up"));
const contextOf = (stub: ReturnType<typeof stubModel>) => stub.sent[0]!.body.system[1].text as string;
/** The context of a turn of made-up words; `reply`: what her agent then says. */
async function context(reply = "Une réponse inventée."): Promise<string> {
  const stub = stubModel([say(reply)]);
  await send("Un mot inventé.");
  return contextOf(stub);
}
const lineOf = (all: string, id: string) => all.split("\n").find((l) => l.startsWith(`- [${id}]`))!;
let DISH = "";

beforeAll(async () => {
  await addHerKey();
  const stub = stubModel([ask(saveDraft("toolu_new", { title: "Plat inventé" })), say("Une réponse inventée.")]);
  await send("Un plat inventé.");
  DISH = toolResult(stub.sent[1]!).value.id as string;
});

describe("the context", () => {
  it("a recipe's line says how many, those taken out left aside; nothing where there is none", async () => {
    expect(lineOf(await context(), DISH)).not.toContain("souvenirs");
    const kept = await memories.keep(env, DISH, MEMORY);
    await memories.keep(env, DISH, "Un autre souvenir, inventé lui aussi.");
    expect(lineOf(await context(), DISH)).toMatch(/ — souvenirs : 2(?: —|$)/);
    await memories.take(env, kept!.id, true);
    expect(lineOf(await context(), DISH)).toMatch(/ — souvenirs : 1(?: —|$)/);
  });

  it("the wishes it lists — to answer, older, refused, waiting — and the reply she did not like: one that holds a memory, even one taken out, is not repeated", async () => {
    const offer = async (summary: string) => { const stub = stubModel([ask(tool("note_wish", "toolu_w", { words: "made up", summary, kind: "souhait", step: "offer", card: "" })), say("Une réponse inventée.")]); await send("Un souhait inventé."); return toolResult(stub.sent[1]!).value.card as string; };
    const refused = await offer("La valise verte d'Hermentrude sentait la vanille"), noted = await offer("la VALISE VERTE d'Hermentrude sentait la vanille, en bleu");
    await post(`${ME}api/card/${refused}/nothanks`, {});
    await post(`${ME}api/card/${noted}/note`, {});
    await offer("Un bouton rond, inventé"); // so that the next is not the only one
    const open = await offer("Hermentrude sentait la vanille et le train");
    const now = await context(`Voilà. ${MEMORY}`);
    expect(now).toContain(`- [${open}] ${UNSAID} — offered `);
    expect(now).toContain("Un bouton rond, inventé");
    expect(now).toContain(`Her wishes that wait, in « Mes souhaits »: ${UNSAID}.`);
    expect(holds(now)).toBe(false);
    const [last] = await rows<{ id: string }>("SELECT id FROM message WHERE who = 'chat' AND fixed_id IS NULL ORDER BY at DESC, rowid DESC LIMIT 1");
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('avis', 'elle', ?)").bind(JSON.stringify({ message: last!.id, value: "down" })).run();
    const after = await context();
    expect(after).toContain(`That reply was: « ${UNSAID} »`);
    expect((await rows<{ text: string }>("SELECT text FROM turn_context")).filter((r) => holds(r.text))).toEqual([]);
  });

  it("a turn that takes up a cut one is told of the memory already kept, by its id, and that a problem was noted: no word of either", async () => {
    stubModel([ask(tool("note_wish", "toolu_p", { words: `${MEMORY} La page ne répond pas.`, summary: "Une page", kind: "problème", step: "offer", card: "" })), ...DOWN]);
    const { turn } = await send(`${MEMORY} La page ne répond pas.`);
    expect((await ended(turn)).status).toBe("échoué");
    const kept = await memories.keep(env, DISH, "Un troisième souvenir, inventé et gardé juste avant la coupure.", { turn });
    const stub = stubModel([say("Une réponse inventée.")]);
    await call(`${ME}api/turn/${turn}/retry`, { method: "POST" });
    await turns().idle();
    const saved = contextOf(stub).split("That turn already saved:\n")[1]!;
    expect(saved).toContain(`- a memory [${kept!.id}] for recipe [${DISH}], kept by her_memories; if she asked for it to leave the recipe, that is still to do: check, then save_draft without it\n`);
    expect(saved).toContain(`- noted with note_wish (problème): ${UNSAID}\n`);
    expect(saved).not.toMatch(/troisième|coupure/);
    expect(holds(saved)).toBe(false);
  });

  it("her memories cannot be read: her message is answered all the same, with no number, and none of her wishes repeated", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await env.DB.prepare("ALTER TABLE souvenir RENAME TO souvenir_away").run();
    try {
      const stub = stubModel([say("Une réponse inventée.")]), { turn } = await send("Un mot inventé.");
      expect((await ended(turn)).status).toBe("fait");
      expect(await chatLines(turn)).toHaveLength(1);
      expect(contextOf(stub)).not.toMatch(/souvenirs :|bouton rond/);
      expect(contextOf(stub)).toContain(UNSAID);
    } finally {
      await env.DB.prepare("ALTER TABLE souvenir_away RENAME TO souvenir").run();
      quiet.mockRestore();
    }
  });
});
