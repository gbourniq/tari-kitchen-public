// How to speak, where « Parler » is not drawn (design/decisions.md): the words stand above her box, so
// the welcome's line about speaking is not written there; a thread that has it keeps it. Every word is the site's own.

import { beforeAll, expect, it } from "vitest";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, rows, undressed } from "./helpers";

beforeAll(() => addHerKey());

/** Without the living dress: with it that line is written for no page (test/taps.test.ts). */
const ids = async (query: string) => (await (await call(`${ME}api/thread${query}`, undefined, undressed())).json<{ messages: { fixed_id: string | null }[] }>()).messages.map((m) => m.fixed_id);

it("a page that says it draws no microphone gets the welcome without its line about speaking, at its first read and for good", async () => {
  expect(await ids("?micro=0")).toEqual(["welcome.1", "welcome.2", "welcome.4"]);
  // …and before her first message no other read puts it back: a page with « Parler », or one that says nothing.
  expect(await ids("?micro=1")).toEqual(["welcome.1", "welcome.2", "welcome.4"]);
  expect(await ids("")).toEqual(["welcome.1", "welcome.2", "welcome.4"]);
  expect(await rows("SELECT 1 AS n FROM message WHERE fixed_id = 'welcome.3'")).toEqual([]);
});

it("her page holds the words above her box, hidden until its script knows no microphone is drawn", async () => {
  // In the living dress they are the top of the box itself, its label; without it, a line above it.
  expect(await (await call(ME)).text()).toContain(`<form class="band" id="box"><div class="boxcard"><label class="speak" id="speak" for="text" hidden>${WORDS["box.speak"]}</label>`);
  expect(await (await call(ME, undefined, undressed())).text()).toContain(`<form class="band" id="box"><p class="speak" id="speak" hidden>${WORDS["box.speak"]}</p><div class="boxcard">`);
});
