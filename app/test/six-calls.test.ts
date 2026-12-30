// A turn stopped at its sixth answer (design/architecture.md §6 and design/decisions.md, v2.206): what was saved stays, her message is kept
// with « Réessayer », and the second try is told what the first one saved. All made up.

import { beforeAll, expect, it } from "vitest";
import { isPassing } from "../src/kinds";
import { ME, addHerKey, call, chatLines, ended, rows, send, turns } from "./helpers";
import { message, saveDraft, stubModel, text, type Step } from "./stub-model";

beforeAll(() => addHerKey());

it("three corrections and more in one message: the button, then the rest, and nothing saved twice", async () => {
  const ask = (i: number): Step => ({ body: message([text("Made-up: all is done."), saveDraft(`toolu_${i}`, { title: `Made-up ${i}` })], "tool_use") });
  stubModel(Array.from({ length: 6 }, (_, i) => ask(i)));
  const { turn } = await send("made-up: six things at once");
  expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "six appels, message gardé" });
  expect((await chatLines(turn)).map((l) => l.fixed_id)).toEqual(["err.chat"]);

  const again = stubModel([ask(5), { body: message([text("Made up: the sixth too.")]) }]);
  await call(`${ME}api/turn/${turn}/retry`, { method: "POST" });
  await turns().idle();
  const [next] = await rows<{ id: string }>("SELECT id FROM turn WHERE retry_of = ?", turn);
  expect(await ended(next!.id)).toEqual({ status: "fait", error_kind: null });
  expect(again.sent[0]!.text).toContain("made-up: six things at once");
  expect(again.sent[0]!.text.split("saved by save_draft").length - 1).toBe(5);
  expect(await rows("SELECT 1 FROM recipe")).toHaveLength(6);
});

it("stopped at six again with nothing written: no button, and her next message goes without it; a turn that ended so before the rule never comes back", async () => {
  const look = (i: number): Step => ({ body: message([{ type: "tool_use", id: `toolu_look_${i}`, name: "find_recipe", input: { recipe_id: null, words: `made-up ${i}` } }], "tool_use") });
  const six = () => stubModel(Array.from({ length: 6 }, (_, i) => look(i)));
  six();
  const { turn } = await send("made-up: a message that never ends");
  expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "six appels, message gardé" });
  six();
  await call(`${ME}api/turn/${turn}/retry`, { method: "POST" });
  await turns().idle();
  const [again] = await rows<{ id: string }>("SELECT id FROM turn WHERE retry_of = ?", turn);
  expect(await ended(again!.id)).toEqual({ status: "échoué", error_kind: "six appels" });
  const last = stubModel([{ body: message([text("Made up.")]) }]);
  const next = await send("made-up: another message");
  expect(await ended(next.turn)).toEqual({ status: "fait", error_kind: null });
  expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", next.turn)).map((r) => r.message_id)).toEqual([next.messageId]);
  expect(last.sent).toHaveLength(1);
});

it("a save refused each time is nothing written: the second stop has no button either", async () => {
  const wrong = (i: number): Step => ({ body: message([saveDraft(`toolu_no_${i}`, { recipe_id: "made-up-recipe-that-is-not", title: `Made-up ${i}` })], "tool_use") });
  const six = () => stubModel(Array.from({ length: 6 }, (_, i) => wrong(i)));
  six();
  const { turn } = await send("made-up: a save that never goes through");
  await ended(turn);
  six();
  await call(`${ME}api/turn/${turn}/retry`, { method: "POST" });
  await turns().idle();
  const [again] = await rows<{ id: string }>("SELECT id FROM turn WHERE retry_of = ?", turn);
  expect((await ended(again!.id)).status).toBe("échoué");
  expect(isPassing((await ended(again!.id)).error_kind!)).toBe(false);
  expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id IN (?, ?)", turn, again!.id)).toHaveLength(0);
});
