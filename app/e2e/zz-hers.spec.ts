// Her side's small true gains (design/decisions.md): the figure to check answered under it, the three
// things under a published card, the wait on a photo, a touch with no network. The page is her own; the model a stand-in.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const plain = (s: string | null) => (s ?? "").replace(/\s/g, " ").replaceAll("’", "'");
type Line = { text: string; unsure: boolean };

/** A made-up draft in her thread: its card. */
async function draft(page: Page, title: string, ingredients: Line[], more: object = {}) {
  const input = { recipe_id: null, title, category: null, serves: null, time: null, ingredients, steps: ["A made-up step."], tip: null, story: null, photos: null, later: null, remove: [], ...more };
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_hers", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply about ${title}.` }], "end_turn")]) });
  await page.goto("/cuisine/");
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply about ${title}.`, { timeout: 25_000 });
  return cardOf(page, title);
}
const cardOf = (page: Page, title: string) => page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title }) }).last();
const sure = (text: string): Line => ({ text, unsure: false }), doubt = (text: string): Line => ({ text, unsure: true });
const top = (page: Page, sel: string) => page.locator(sel).last().evaluate((n) => Math.round(n.getBoundingClientRect().top));

test("a figure to check has one button under it, the first alone, with the name lifted from her line; touched: the label, the mark, the box's focus, nothing moved, no turn; touched again: one label (v2.168 C)", async ({ page }) => {
  const title = `Made-up doubt ${Date.now()}`, turns: string[] = [], posts: string[] = [];
  const card = await draft(page, title, [sure("3 made-up eggs"), doubt("? g de sucre"), doubt("de la farine")]);
  page.on("request", (r) => { if (r.method() === "POST") (r.url().endsWith("/api/message") ? turns : posts).push(new URL(r.url()).pathname); });
  await expect(card.locator(".doubt-say")).toHaveCount(1);
  const say = card.locator(".rc-list > li").nth(1).locator(".doubt-say");
  expect(plain(await say.textContent())).toBe("Dire combien de sucre");
  expect((await say.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(card.locator(".btn.main")).toHaveText([WORDS["btn.publish"]]); // the one dark button
  await say.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);
  const was = await top(page, ".doubt-say");
  await say.click();
  await expect(page.locator(".asking-words")).toBeVisible();
  expect(plain(await page.locator(".asking-words").textContent())).toBe(WORDS["ask.figure"].replace("{ingrédient}", "? g de sucre"));
  await expect(page.locator(".asking .about")).toContainText(title);
  await expect(page.locator("#text")).toBeFocused();
  await expect(card.locator(".rc-figure")).toHaveCount(2); // as a touch on « À compléter » marks them
  await expect.poll(() => posts.filter((p) => p.includes("/api/todo/")).length).toBe(1);
  await page.waitForTimeout(600);
  expect(Math.abs((await top(page, ".doubt-say")) - was)).toBeLessThanOrEqual(1);
  await page.locator("#text").blur();
  await card.locator(".doubt-say").click();
  await expect(page.locator("#text")).toBeFocused();
  await page.waitForTimeout(300);
  expect([turns, posts.filter((p) => p.includes("/api/todo/")).length, await page.locator(".asking .about").count()]).toEqual([[], 1, 1]);
  await page.reload();
  await expect(page.locator(".asking .about")).toContainText(title);
  await page.locator(".asking .about-x").click(); // nothing waits after this test
  await expect(page.locator(".asking")).toBeHidden();
});

// The heights left by its keyboard are guesses (Chromium, not a phone).
test("320 × 700, the keyboard up, three sizes: the question on a figure whole, « je ne sais pas » in it, and the two buttons whole (v2.189)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const title = `Made-up small screen ${Date.now()}`; // three lines in the largest letters
  const card = await draft(page, title, [sure("3 made-up eggs"), doubt("200 g de sucre")]);
  await card.locator(".doubt-say").click();
  await expect(page.locator(".asking-words")).toContainText("ne sais pas");
  for (const size of ["normal", "grand", "tres-grand"]) for (const visible of [430, 390]) {
    await page.evaluate(([s, px]) => {
      document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`;
      const vv = window.visualViewport!;
      Object.defineProperty(vv, "height", { value: px, configurable: true });
      vv.dispatchEvent(new Event("resize"));
    }, [size, visible] as const);
    await expect.poll(() => page.evaluate((px) => {
      const at = (sel: string) => document.querySelector(sel)!.getBoundingClientRect(), words = document.querySelector(".asking-words")!;
      return {
        question: at(".asking").top >= at(".ehead").bottom - 1 && words.scrollWidth <= words.clientWidth + 1 && at(".asking-words").bottom <= at("#text").top + 1,
        buttons: Math.max(at("#photo-btn").bottom, at("#send").bottom) <= px,
      };
    }, visible), `${size}, ${visible} px seen`).toEqual({ question: true, buttons: true });
    // At the box's closest the name keeps to one line, cut; whole in the page, and its cross as easy to touch as ever.
    const name = await page.locator(".asking .about").evaluate((n) => {
      const words = n.querySelector("span")!, cross = n.querySelector(".about-x")!.getBoundingClientRect(), x = cross.left + cross.width / 2, y = cross.top + cross.height / 2;
      return { whole: words.textContent, one: words.getBoundingClientRect().height < 1.6 * parseFloat(getComputedStyle(words).lineHeight), cut: words.scrollWidth > words.clientWidth, closest: !!n.closest(".closest"), cross: Math.round(cross.width), touched: document.elementFromPoint(x - 20, y)?.closest(".about-x") !== null };
    });
    expect(name).toMatchObject({ whole: title, cross: 27, touched: true });
    if (name.closest) expect(name.one, `${size}, ${visible}`).toBe(true);
    if (size === "tres-grand" && visible === 390) expect(name).toMatchObject({ closest: true, cut: true });
  }
  await page.locator(".asking .about-x").click(); // nothing waits after this test
  await expect(page.locator(".asking")).toBeHidden();
});

test("no name to lift: « Dire la quantité »; a doubt in the time: no button, and the line at the card's foot answers in the same way and stays (v2.168 C)", async ({ page }) => {
  const one = await draft(page, `Made-up bare ${Date.now()}`, [doubt("sel, poivre")]);
  await expect(one.locator(".doubt-say")).toHaveText(WORDS["doubt.say.any"]);
  const title = `Made-up time in doubt ${Date.now()}`;
  await draft(page, title, [sure("3 made-up eggs")], { serves: "4", time: "1 h (à vérifier)" });
  await page.reload();
  const card = cardOf(page, title), gap = card.locator(".rc-gap");
  await expect(card.locator(".doubt-say")).toHaveCount(0);
  await expect(gap).toBeVisible();
  await gap.click();
  await expect(page.locator("#text")).toBeFocused();
  await expect(page.locator(".asking .about")).toContainText(title);
  await expect(page.locator(".asking-words")).toHaveText(plain(WORDS["ask.figure"].replace("{ingrédient}", "1 h")));
  await expect(gap).toBeVisible();
  await page.waitForTimeout(600);
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
});

test("a doubt in a step (v2.198 B): « Dire le bon chiffre » under that step, on the amber, whole at 320 px and in the largest letters; a touch asks for that piece of it, and her list says the same", async ({ page }) => {
  const title = `Made-up step in doubt ${Date.now()}`;
  const card = await draft(page, title, [sure("3 made-up eggs")], { steps: ["A made-up step.", "Made-up oven, 20 min at 180 °C (à vérifier), then rest.", "Made-up 5 min (à vérifier)."], serves: "4", time: "1 h" });
  const row = card.locator(".steps > li").nth(1), button = row.locator(".doubt-say");
  await expect(card.locator(".doubt-say")).toHaveText([WORDS["doubt.say.step"]]);
  for (const [width, size] of [[390, "normal"], [320, "normal"], [320, "tres-grand"]] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/size-[\w-]+/, `size-${s}`); }, size);
    if (process.env.SHOTS) { await button.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/step-${width}-${size}.png` }); }
    const at = await row.evaluate((li) => {
      const b = li.querySelector(".doubt-say")!, words = li.querySelector("span")!.getBoundingClientRect(), r = b.getBoundingClientRect(), l = li.getBoundingClientRect();
      return { under: r.top >= words.bottom, inside: r.left >= l.left && r.right <= l.right && r.bottom <= l.bottom, wide: r.width > 0.8 * l.width, tall: r.height >= 47.5, cut: b.scrollWidth > b.clientWidth + 1, amber: getComputedStyle(li).backgroundColor !== "rgba(0, 0, 0, 0)", page: document.documentElement.scrollWidth <= innerWidth };
    });
    expect(at, `${width} ${size}`).toEqual({ under: true, inside: true, wide: true, tall: true, cut: false, amber: true, page: true });
  }
  await button.click();
  await expect(page.locator("#text")).toBeFocused();
  await expect(page.locator(".asking-words")).toHaveText(plain(WORDS["ask.figure"].replace("{ingrédient}", "at 180 °C")));
  await expect(page.locator(".asking .about")).toContainText(title);
  expect(await page.evaluate(async (t) => (await (await fetch("api/thread")).json()).todo.find((l: { title: string }) => l.title === t).figure, title)).toBe("at 180 °C");
  await page.waitForTimeout(600);
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
});

test("published: « Voir sur ton site » dark and alone on its row, « Corriger » under it, « La retirer… » apart; its touch takes nothing off, twice is one card; « Retirer » takes it off; at 320 px and the largest text too (v2.168 D)", async ({ page, browser }) => {
  const title = `Made-up taken off ${Date.now()}`, card = await draft(page, title, [sure("3 made-up eggs")]);
  await card.getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = card.getByRole("link", { name: WORDS["btn.see"] }), off = card.getByRole("button", { name: WORDS["btn.takeoff"] });
  await expect(see).toBeVisible();
  const path = (await see.getAttribute("href"))!, visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const online = async () => (await visitor.request.get(path)).status();
  for (const [width, size] of [[390, "normal"], [320, "tres-grand"]] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/size-[\w-]+/, `size-${s}`); }, size);
    // Her thread is read again behind the publishing, and the card drawn anew: one let go in that instant measures nothing.
    let at: { left: number; top: number; bottom: number; right: number }[] = [];
    await expect.poll(async () => {
      at = await card.evaluate((li) => (li.isConnected ? [".rc-acts > a", ".rc-acts > button", ".takeoff > button"] : []).map((sel) => { const r = li.querySelector(sel)!.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom, right: r.right }; }));
      return at.length;
    }).toBe(3);
    const [first, second, third] = at as [typeof at[0], typeof at[0], typeof at[0]];
    expect(second.top, size).toBeGreaterThanOrEqual(first.bottom);
    expect(third.top - second.bottom, size).toBeGreaterThanOrEqual(20);
    expect([first.left, first.right], size).toEqual([second.left, second.right]);
    expect(at.every((r) => r.bottom - r.top >= 47.5 && r.right <= width), size).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), size).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(card.locator(".rc-acts .btn.main")).toHaveText([WORDS["btn.see"]]);
  const asks = page.locator("#thread li.card").filter({ hasText: WORDS["card.withdraw"] }).filter({ hasText: title });
  await off.click();
  await expect(asks).toHaveCount(1);
  await expect(asks.getByRole("button", { name: WORDS["btn.withdraw"] })).toBeInViewport();
  expect(await online()).toBe(200);
  const published = page.locator("#thread li.card").filter({ hasText: title }).filter({ has: page.locator(".takeoff") });
  await published.getByRole("button", { name: WORDS["btn.takeoff"] }).click();
  await page.waitForTimeout(600);
  await expect(asks).toHaveCount(1);
  await page.reload();
  await expect(published.locator(".btn.main")).toHaveCount(0); // the dark one is of the card she has just published
  await asks.getByRole("button", { name: WORDS["btn.withdraw"] }).click();
  await expect(asks).toContainText(WORDS["withdraw.done"]);
  expect(await online()).toBe(404);
  await expect(page.locator(".takeoff")).toHaveCount(await page.locator("#thread li.card .rc-tag.live").count()); // gone with the recipe
  await visitor.close();
});

test("with no network, « Publier » and « La retirer… » say so, and are hers to touch again (v2.168 F)", async ({ page }) => {
  const title = `Made-up no network ${Date.now()}`, card = await draft(page, title, [sure("3 made-up eggs")]), note = page.locator("#note");
  const publish = card.getByRole("button", { name: WORDS["btn.publish"] });
  await page.route("**/api/card/**", (route) => route.abort("connectionfailed"));
  await publish.click();
  await expect(note).toHaveText(WORDS["door.offline"]);
  await expect(publish).toBeEnabled();
  await page.unroute("**/api/card/**");
  await publish.click();
  const off = card.getByRole("button", { name: WORDS["btn.takeoff"] });
  await expect(off).toBeVisible();
  await expect(note).toBeHidden();
  await page.route("**/api/card/**", (route) => route.abort("connectionfailed"));
  await off.click();
  await expect(note).toHaveText(WORDS["door.offline"]);
  await expect(off).toBeEnabled();
  await expect(page.locator("#thread li.card").filter({ hasText: WORDS["card.withdraw"] }).filter({ hasText: title })).toHaveCount(0);
});
