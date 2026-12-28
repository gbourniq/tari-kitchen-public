// The welcome's third line is written in the wording she reads (design/decisions.md): her page says, on
// its first read of an empty thread, whether it draws the microphone; the server writes the matching wording, once;
// a later read with the other answer changes nothing — and the model's history holds the line she saw. (A first read
// that says nothing gets the keyboard's wording.) All of it where the living dress is not worn: with it the welcome is
// three lines, in other words, and that line is not written (test/taps.test.ts).

import { beforeAll, describe, expect, it } from "vitest";
import { WELCOME_BEFORE, WELCOME_WITH_MIC, WORDS } from "../src/words";
import { ME, addHerKey, call, rows, send, undressed } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

type Thread = { messages: { who: string; text: string; fixed_id: string | null }[] };
const third = async (query: string) => (await (await call(`${ME}api/thread${query}`, undefined, undressed())).json<Thread>()).messages.find((m) => m.fixed_id === "welcome.3")!.text;

describe("the welcome's third line", () => {
  it("is stored in the microphone's wording when her page's first read says it draws one; a later read that says otherwise changes nothing", async () => {
    expect(WELCOME_WITH_MIC).not.toBe(WORDS["welcome.3"]);
    expect(await third("?micro=1")).toBe(WELCOME_WITH_MIC);
    expect(await third("?micro=0")).toBe(WELCOME_WITH_MIC);
    expect(await third("")).toBe(WELCOME_WITH_MIC);
    expect(await rows("SELECT text FROM message WHERE fixed_id = 'welcome.3'")).toEqual([{ text: WELCOME_WITH_MIC }]);
  });

  it("the line about the photo comes before the line about speaking, each under its own id; a welcome already written is never rewritten (v2.69)", async () => {
    const all = (await (await call(`${ME}api/thread`, undefined, undressed())).json<Thread>()).messages.slice(0, 4);
    expect(all.map((m) => [m.fixed_id, m.text])).toEqual([
      ["welcome.1", WELCOME_BEFORE["welcome.1"]], ["welcome.2", WORDS["welcome.2"]], ["welcome.4", WELCOME_BEFORE["welcome.4"]], ["welcome.3", "Pour parler, touche « Parler » en bas et raconte."],
    ]);
    const stored = await rows<{ id: string; at: string }>("SELECT id, at FROM message WHERE fixed_id LIKE 'welcome.%' ORDER BY at");
    await call(`${ME}api/thread?micro=0`);
    expect(await rows("SELECT id, at FROM message WHERE fixed_id LIKE 'welcome.%' ORDER BY at")).toEqual(stored);
  });

  // (until then v2.62, « what she read — never the other wording ») The line stored here names « Parler »:
  // this thread was first read by a page that drew the microphone. On an iPhone no « Parler » is drawn, so
  // the model is sent the keyboard's wording — what a kitchen first opened on an iPhone sends — and the row stays.
  it("what the model is sent of the welcome's third line is the keyboard's wording, whichever was stored; the stored row is as first written", async () => {
    const stub = stubModel([{ body: message([text("A made-up reply.")]) }]);
    await send("made-up first words");
    const sent = JSON.stringify(stub.sent[0]!.body.messages);
    expect(sent).not.toContain("touche « Parler » en bas");
    expect(sent.includes(WELCOME_BEFORE["welcome.1"])).toBe(sent.includes(WORDS["welcome.3"])); // if the welcome is sent at all, its third line is the keyboard's
    expect((await rows<{ text: string }>("SELECT text FROM message WHERE fixed_id = 'welcome.3'")).map((r) => r.text)).toEqual([WELCOME_WITH_MIC]);
  });
});
