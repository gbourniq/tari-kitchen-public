// A thread begun before the living dress holds the welcome of four lines (design/decisions.md). Her page
// is given the three of today, as a new thread's, whatever follows them, and every message of hers in its order; no row
// is touched, and the model is sent the lines as they are kept. Made-up data only.

import { beforeAll, expect, it } from "vitest";
import { openingLines } from "../src/data";
import { WELCOME_BEFORE, WELCOME_WITH_MIC, WORDS } from "../src/words";
import { ME, addHerKey, call, rows, send, undressed } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

type Line = { id: string; who: string; text: string; fixed_id: string | null };
const read = async (query = "?micro=0&part=1", withEnv?: Env) => (await (await call(`${ME}api/thread${query}`, undefined, withEnv)).json<{ messages: Line[]; older: boolean }>());
const kept = () => rows("SELECT * FROM message ORDER BY at, id");
const TODAY = (["welcome.1", "welcome.4", "welcome.2"] as const).map((id) => [id, WORDS[id]]);
const FOUR = [["welcome.1", WELCOME_BEFORE["welcome.1"]], ["welcome.2", WORDS["welcome.2"]], ["welcome.4", WELCOME_BEFORE["welcome.4"]], ["welcome.3", WELCOME_WITH_MIC]];
const said = (lines: Line[]) => lines.map((m) => [m.fixed_id, m.text]);

it("the four old lines alone: her page is given the three of today, whatever it asks; without the dress, the four; and no row has changed", async () => {
  expect(said((await read("?micro=1", undressed())).messages)).toEqual(FOUR); // begun before the dress
  const before = await kept();
  expect(before).toHaveLength(4);
  for (const query of ["?micro=0&part=1", "?micro=1&part=1", "", `?part=1&from=${(before[0] as { id: string }).id}`]) {
    const a = await read(query);
    expect([said(a.messages), a.older], query).toEqual([TODAY, false]);
  }
  expect(await (await call(ME)).text()).toMatch(/<body class="[^"]* premiere"/); // the page itself is that of a first opening
  expect(said((await read("?micro=1", undressed())).messages)).toEqual(FOUR);
  expect(await kept()).toEqual(before);
});

it("her messages after it: all there, in their order, after the same three lines; the page is no first opening; without the dress, the four; the model is sent the lines as they are kept", async () => {
  const before = await kept();
  const stub = stubModel([{ body: message([text("A made-up reply.")]) }]);
  await send("made-up first words");
  stubModel([{ body: message([text("A second made-up reply.")]) }]);
  await send("made-up second words");
  const talk = [["elle", "made-up first words"], ["chat", "A made-up reply."], ["elle", "made-up second words"], ["chat", "A second made-up reply."]];
  const { messages } = await read();
  expect(said(messages.slice(0, 3))).toEqual(TODAY);
  expect(messages.slice(3).map((m) => [m.who, m.text])).toEqual(talk);
  const undone = (await read("?part=1", undressed())).messages;
  expect(said(undone.slice(0, 4))).toEqual(FOUR);
  expect(undone.slice(4).map((m) => m.id)).toEqual(messages.slice(3).map((m) => m.id));
  expect(await (await call(ME)).text()).not.toContain("premiere");
  const sent = JSON.stringify(stub.sent[0]!.body.messages);
  for (const line of [WELCOME_BEFORE["welcome.1"], WORDS["welcome.2"], WELCOME_BEFORE["welcome.4"], WORDS["welcome.3"]]) expect(sent, line).toContain(line); // (the last in the keyboard's wording: v2.108)
  for (const line of [WORDS["welcome.1"], WORDS["welcome.4"]]) expect(sent, line).not.toContain(line);
  expect((await kept()).slice(0, 4)).toEqual(before);
});

it("a part of her thread that begins inside the welcome begins on the same line, whichever it is: her page asks from there and loses nothing", () => {
  const line = (fixed_id: string | null, i: number) => ({ id: String(i), who: "chat", text: "made up", fixed_id, photos: [], shapes: [], unreadable: 0, out: [], held: [], resend: [], at: String(i), retry: null, turn: null });
  const all = ["welcome.1", "welcome.2", "welcome.4", "welcome.3", null, "ex.done"].map(line), ids = (from: number) => openingLines(all.slice(from)).map((m) => m.id);
  expect([0, 1, 2, 3, 4].map(ids)).toEqual([["0", "2", "1", "4", "5"], ["1", "2", "4", "5"], ["2", "4", "5"], ["4", "5"], ["4", "5"]]);
});
