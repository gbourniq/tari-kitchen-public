// Her side's small true gains (design/decisions.md), as far as her page's own text says: the
// lines its script shows are in it, by id, and the three dots stand in the chat's place, outside the empty thread. What
// the script does with them is app/e2e's.

import { beforeAll, expect, it } from "vitest";
import { WORDS } from "../src/words";
import { ME, addHerKey, call } from "./helpers";

beforeAll(() => addHerKey());

const page = async () => (await call(ME)).text();
const words = async () => JSON.parse(/<script>window\.W=(.*?);<\/script>/s.exec(await page())![1]!) as Record<string, string>;

it("her page's script is given every new line, as the site's own words have it", async () => {
  const W = await words();
  expect([W.ready, W.photoComing, W.photosComing, W.siteFault, W.takeoff, W.lookUndo, W.photoPublic])
    .toEqual([WORDS["box.ready"], WORDS["photo.coming"], WORDS["photos.coming"], WORDS["readers.fault"], WORDS["btn.takeoff"], WORDS["look.undo"], WORDS["card.photo.public"]]);
});

it("the line for no connection promises only what the page does: her message is kept, and leaves by itself while the page is open", async () => {
  const { offline } = await words();
  expect(offline).toContain("Ton message est gardé : laisse cette page ouverte");
  expect(offline).not.toMatch(/dès que ça revient/);
});

it("the three dots stand where her thread will be, before it and not in it, and are not read aloud", async () => {
  expect(await page()).toMatch(/<main class="thread"[^>]*><p class="them waiting opening" aria-hidden="true">.*?<\/p><ol class="flow" id="thread"><\/ol><\/main>/s);
});
