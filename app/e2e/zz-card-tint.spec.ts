// A recipe's card in her chat follows the theme: its steps' discs and its
// category's label stand on the tint of her own words, in ink, whatever the category and whatever the theme; a mark
// of state has one colour for its state, the same on every dish: what waits for her is amber. Everything is made up. Chromium at a phone's size: not a phone.
//
// « zz- »: this file runs last. It leaves drafts and changes unpublished, and her page reminds her of one after the
// first quiet reply of each opening: run earlier, it put that line under the replies cards.spec.ts reads as the last.

import { expect, test, type Page } from "@playwright/test";
import { THEME_COLOURS } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB } from "./fixtures.mjs";

/** A card's state in the living dress: one cream pill, in ink, whatever the state and the dish. */
const PILL = ["rgb(255, 245, 227)", "rgb(43, 24, 16)"];

const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const rgb = (hex: string) => `rgb(${hex.slice(1).match(/../g)!.map((h) => parseInt(h, 16)).join(", ")})`;

/**
 * The last card of each title, in one theme: dressed, found and read in ONE call. Her page draws its whole thread again
 * and puts the kept theme back whenever it reads the site; between two calls, a card already found is out of the page,
 * its colours empty strings.
 */
const worn = (page: Page, theme: string, titles: string[]) => page.evaluate(([t, wanted]) => {
  document.body.className = document.body.className.replace(/\btheme-\S+/g, "").trim() + ` theme-${t}`;
  const cards = [...document.querySelectorAll("#thread li.card")], two = (s: CSSStyleDeclaration) => [s.backgroundColor, s.color];
  return wanted.map((title) => {
    const li = cards.filter((c) => c.textContent!.includes(title)).at(-1);
    if (!li) throw new Error(`no card of « ${title} » in the thread`);
    const tag = li.querySelector(".rc-tag")!, state = getComputedStyle(tag);
    return { said: tag.textContent, state: two(state), edge: state.boxShadow, label: two(getComputedStyle(li.querySelector(".tag")!)), disc: two(getComputedStyle(li.querySelector(".steps > li")!, "::before")) };
  });
}, [theme, titles] as const);

test("a recipe's card: the steps' discs and the category's label on the theme's tint, in ink, for every category in the four themes; the mark of state keeps its colours", async ({ page }) => {
  test.setTimeout(90_000);
  const run = Math.random().toString(36).slice(2, 8), categories = ["Plats", "Desserts", "Soupes", "Entrées", "Confitures"];
  await page.goto("/cuisine/");
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const category of categories) {
    const input = { recipe_id: null, title: `Made-up ${category} ${run}`, category, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["A made-up step.", "Another."], tip: null, story: null, photos: null, later: null, remove: [] };
    await script([body([{ type: "tool_use", id: "toolu_tint", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${category} ${run}.` }], "end_turn")]);
    await page.fill("#text", `made-up: ${category} ${run}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${category} ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  }
  const states = new Set<string>(), titles = categories.map((category) => `Made-up ${category} ${run}`);
  for (const title of titles) await expect(page.locator("#thread li.card").filter({ hasText: title }).last().locator(".rc-tag")).toHaveText(WORDS["card.draft"]);
  for (const [theme, { hers }] of Object.entries(THEME_COLOURS)) {
    for (const [i, seen] of (await worn(page, theme, titles)).entries()) {
      // In the living dress neither has a ground: a ring, and words on the heading's own; whose colours are test/comptoir.test.ts's.
      if (CHAT) expect([seen.said, seen.disc[0], seen.label[0], ...seen.state], `${categories[i]}, ${theme}`).toEqual([WORDS["card.draft"], "rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)", ...PILL]);
      else expect({ said: seen.said, disc: seen.disc, label: seen.label }, `${categories[i]}, ${theme}`).toEqual({ said: WORDS["card.draft"], disc: [rgb(hers), "rgb(23, 24, 26)"], label: [rgb(hers), "rgb(23, 24, 26)"] });
      states.add(`${theme} ${[...seen.state, seen.edge].join()}`);
    }
  }
  expect(states.size).toBe(Object.keys(THEME_COLOURS).length); // one mark of state a theme, the same for every category
});

test("what waits for her is amber on every dish: « Changement à publier » on a dessert and on a side dish, in the four themes", async ({ page }) => {
  test.setTimeout(90_000);
  const run = Math.random().toString(36).slice(2, 8), amber = CHAT ? PILL : ["rgb(253, 235, 211)", "rgb(138, 75, 8)"];
  const base = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
  const save = async (input: object, words: string) => {
    await script([body([{ type: "tool_use", id: "toolu_amber", name: "save_draft", input: { ...base, ...input } }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${words} ${run}.` }], "end_turn")]);
    await page.fill("#text", `made-up: ${words} ${run}`);
    await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${words} ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  };
  await page.goto("/cuisine/");
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Published for real, so they stay on the home for the specs that run after: no title holds the category's 15 letters.
  const titles = [["Desserts", "dessert"], ["Accompagnements", "side dish"]].map(([category, dish]) => ({ category: category!, title: `Made-up amber ${dish} ${run}` }));
  for (const { category, title } of titles) {
    await save({ title, category, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["A made-up step."] }, `first ${category}`);
    await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
    await expect(page.locator("#thread li.card").last().locator(".rc-tag")).toHaveText(WORDS["card.live"]);
    const recipe = await page.evaluate(async (t) => ((await (await fetch("api/thread")).json()).cards as { recipe: string; title: string }[]).find((c) => c.title === t)!.recipe, title);
    await save({ recipe_id: recipe, time: "2 h" }, `change ${category}`);
    await expect(page.locator("#thread li.card").last().locator(".rc-tag")).toHaveText(WORDS["card.changed"]);
  }
  for (const theme of Object.keys(THEME_COLOURS)) {
    for (const [i, seen] of (await worn(page, theme, titles.map((t) => t.title))).entries()) expect([seen.said, ...seen.state], `${titles[i]!.title}, ${theme}`).toEqual([WORDS["card.changed"], ...amber]);
  }
});
