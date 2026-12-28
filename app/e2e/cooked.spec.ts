// « Je l'ai faite » (design/decisions.md) in Chromium, in the home before the living one: the touch, the
// question, the thanks; no script, no button; her signed-in phone, none; her line, after a question held above her box;
// 320 px at the largest text. The same foot in the living dress is e2e/living.spec.ts's. Her line comes once a day: in a
// run's one database only the first test here may look for it. Desktop Chromium: a real iPhone is another test. All made up.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const visitor = (browser: Browser, more: object = {}) => browser.newContext({ storageState: { cookies: [], origins: [] }, ...more });

/** A made-up recipe of hers, published from her kitchen: its title and its public path. */
async function published(page: Page, name: string) {
  const title = `${name} ${Date.now()}`;
  const input = { recipe_id: null, title, category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [] };
  await script([body([{ type: "tool_use", id: "toolu_cooked", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply about ${title}.` }], "end_turn")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply about ${title}.`, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  return { title, path: new URL((await see.getAttribute("href"))!, page.url()).pathname };
}
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });

test("the touch, the question, the thanks — « Non » puts the button back; no script, no button; her phone has none; then one line in her chat, the question held above her box still there", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const made = await published(page, "Made-up tarte <b>« x »</b>");
  // She asks to correct it: a question is held above her box.
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect(page.locator(".asking")).toBeVisible();

  const still = await visitor(browser, { javaScriptEnabled: false });
  const without = await still.newPage();
  await without.goto(made.path);
  await expect(without.getByText(WORDS["fam.cooked"])).toHaveCount(0);
  await still.close();

  await page.goto(made.path);
  await expect(button(page, WORDS["fam.edit"]).or(page.getByRole("link", { name: WORDS["fam.edit"] }))).toBeVisible();
  await expect(button(page, WORDS["fam.cooked"])).toHaveCount(0);

  const context = await visitor(browser);
  const p = await context.newPage();
  await p.goto(made.path);
  await button(p, WORDS["fam.cooked"]).click();
  await expect(p.getByText(WORDS["cooked.ask"])).toBeVisible();
  await button(p, WORDS["cooked.no"]).click();
  await expect(p.getByText(WORDS["cooked.ask"])).toHaveCount(0);
  await button(p, WORDS["fam.cooked"]).click();
  await button(p, WORDS["cooked.yes"]).click();
  await expect(p.getByText(WORDS["cooked.thanks"])).toBeVisible();
  await expect(button(p, WORDS["fam.cooked"])).toHaveCount(0);
  await expect(p.locator(".acts")).not.toContainText(/[0-9]/); // no number is ever shown
  await context.close();

  await page.goto(ME);
  const news = page.locator("#thread li.chat").last();
  await expect.poll(async () => plain(await news.textContent())).toContain(made.title);
  await expect(news.locator("b")).toHaveCount(0);
  await expect(page.locator(".asking")).toBeVisible();
});

test("320 px at the largest text: the button, the question and its two answers are whole, 48 px, with no sideways scroll; a touch that does not get through says so and can be made again", async ({ page, browser }) => {
  const made = await published(page, "Made-up gratin");
  const context = await visitor(browser, { viewport: { width: 320, height: 568 } });
  const p = await context.newPage();
  await p.goto(made.path);
  await p.evaluate(() => { document.body.className += " size-tres-grand"; });
  const fits = () => p.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > innerWidth,
    small: [...document.querySelectorAll<HTMLElement>(".acts button:not([hidden])")].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 47.9 || r.left < 0 || r.right > innerWidth; }).length,
  }));
  expect(await fits()).toEqual({ sideways: false, small: 0 });
  await button(p, WORDS["fam.cooked"]).click();
  expect(await fits()).toEqual({ sideways: false, small: 0 });
  await p.route("**/faite", (route) => route.abort());
  await button(p, WORDS["cooked.yes"]).click();
  await expect(p.getByText(WORDS["avis.failed"])).toBeVisible();
  await p.unroute("**/faite");
  await button(p, WORDS["cooked.yes"]).click();
  await expect(p.getByText(WORDS["cooked.thanks"])).toBeVisible();
  expect(await fits()).toEqual({ sideways: false, small: 0 });
  await context.close();
});

test("the recipe has left the site while the question was open: « Oui, lui dire » gives way to one line, read aloud, the focus on it, and no button (v2.201, 9); any other 404 says to touch again; put back and loaded again, the button is there", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const made = await published(page, "Made-up clafoutis"), card = page.locator("#thread li.card").last();
  const context = await visitor(browser, { viewport: { width: 320, height: 568 } });
  const p = await context.newPage();
  await p.goto(made.path);
  const share = async () => p.locator("#partager").evaluate((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top + scrollY]; }), was = await share();
  await button(p, WORDS["fam.cooked"]).click();
  // Not the site's own word: it may work at a second touch.
  for (const answer of [{ status: 404, contentType: "text/html", body: "<p>Made up.</p>" }, { status: 404, json: { error: "made up" } }]) {
    await p.route("**/faite", (route) => route.fulfill(answer));
    await button(p, WORDS["cooked.yes"]).click();
    await expect(p.locator(".cooked [role=status]")).toHaveText(plain(WORDS["avis.failed"]));
    await p.unroute("**/faite");
  }
  await card.getByRole("button", { name: WORDS["btn.takeoff"] }).click();
  await card.getByRole("button", { name: WORDS["btn.withdraw"], exact: true }).click();
  await expect.poll(async () => (await p.request.get(made.path)).status()).toBe(404);
  await button(p, WORDS["cooked.yes"]).click();
  const line = p.locator(".acts p[role=status]");
  await expect(line).toHaveText(plain(WORDS["readers.gone"]));
  await expect(line).toBeFocused();
  for (const id of ["cooked.yes", "cooked.no", "fam.cooked"] as const) await expect(button(p, WORDS[id])).toHaveCount(0);
  await expect(p.getByText(WORDS["cooked.ask"])).toHaveCount(0);
  expect([await share(), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]).toEqual([was, true]);
  const reply = `A made-up reply to put ${made.title} back.`;
  const recipe = await page.evaluate(async () => (await (await fetch("api/thread")).json()).cards.at(-1).recipe);
  await script([body([{ type: "tool_use", id: "toolu_back", name: "prepare_restore", input: { recipe_id: recipe, version: null } }], "tool_use"), body([{ type: "text", text: reply }], "end_turn")]);
  await page.fill("#text", "made-up words to put it back");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(reply, { timeout: 25_000 });
  await card.getByRole("button", { name: WORDS["btn.restore"], exact: true }).click();
  await expect.poll(async () => (await p.request.get(made.path)).status()).toBe(200);
  await p.reload();
  await expect(button(p, WORDS["fam.cooked"])).toBeVisible();
  await context.close();
});
