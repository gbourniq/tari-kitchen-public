// A recipe's page as a tool for the stove (design/decisions.md; src/page/stove.mjs, src/site-stove.css), in
// a real browser: the ticks, the step in hand, what is kept in the tab, the bar's two parts. Named « zz » as the home's
// search is: it leaves two recipes more. Chromium at a phone's size: not a phone, and not Apple's engine.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });

const LINES = ["1,2 kg de made-up plums", "4 c. à soupe de made-up sugar, a line long enough to need two of them on a phone", "une pincée de made-up salt", "made-up pepper", "2 made-up eggs"];
const STEPS = Array.from({ length: 9 }, (_, i) => `Made-up step ${i + 1}, with words enough to stand on two lines of a narrow phone, and to be read from a metre away.`);

/** A made-up recipe published from her kitchen: its public path. */
async function published(page: Page, title: string, ingredients: string[], steps: string[]) {
  const input = { recipe_id: null, title, category: null, serves: "4", time: "1 h", ingredients: ingredients.map((text) => ({ text, unsure: false })), steps, tip: "Made-up tip.", story: null, photos: null, later: null, remove: [] };
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_stove", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply about ${title}.` }], "end_turn")]) });
  await page.goto("/cuisine/");
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply about ${title}.`, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  return new URL((await see.getAttribute("href"))!, page.url()).pathname;
}
const visitor = (browser: Browser, more: object = {}) => browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: "reduce", ...more });
/** What stands on the page: the lines ticked, the step lit, the heights of every line. */
const seen = (p: Page) => p.evaluate(() => {
  const on = (sel: string) => [...document.querySelectorAll<HTMLInputElement>(sel)].flatMap((b, i) => (b.checked ? [i] : []));
  return { ticks: on(".lines input"), lit: on(".steps input") };
});
const drawn = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".lines li, .steps li")].map((li) => { const s = li.querySelector("span")!, cs = getComputedStyle(s); return [li.offsetHeight, s.textContent, cs.textDecorationLine, cs.opacity]; }));
const bar = (p: Page) => p.evaluate(() => {
  const line = document.querySelector<HTMLElement>(".bar-in")!, shown = [...line.querySelectorAll<HTMLElement>("a, button")].filter((n) => n.offsetWidth);
  return { words: shown.map((n) => n.innerText.trim().split("\n")[0]), on: line.querySelector("[aria-current]")?.textContent ?? null, tall: document.querySelector<HTMLElement>(".bar")!.offsetHeight,
    oneLine: shown.every((n) => { const r = n.getBoundingClientRect(), f = shown[0]!.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - f.top - f.height / 2) <= 1; }), inside: line.scrollWidth <= line.clientWidth && document.documentElement.scrollWidth <= innerWidth, touch: shown.every((n) => n.offsetHeight >= 48) };
});
/** The first line under the bar after a jump: the top of what was asked for, whole. */
const under = (p: Page, sel: string) => p.evaluate((s) => Math.round(document.querySelector(s)!.getBoundingClientRect().top - document.querySelector(".bar")!.getBoundingClientRect().bottom), sel);

let path = "", other = "";
test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await browser.newPage();
  path = await published(page, `Made-up stove ${Date.now()}`, LINES, STEPS);
  other = await published(page, `Made-up other stove ${Date.now()}`, ["3 made-up onions"], []);
  await page.close();
});

test("a line is ticked and a step lit by a touch anywhere on it, one step at a time, out at the second touch; no word fades, is struck or moves; a reload finds them, another recipe has its own, six hours or a line changed and nothing is put back; nothing is sent", async ({ browser }) => {
  const context = await visitor(browser), p = await context.newPage();
  await p.goto(path);
  const before = await drawn(p), sent: string[] = [];
  p.on("request", (r) => sent.push(r.url()));
  const line = p.locator(".lines li").nth(1), box = (await line.boundingBox())!;
  await p.mouse.click(box.x + box.width - 4, box.y + box.height - 4); // its far corner: the whole line answers
  await p.getByRole("checkbox", { name: "made-up pepper", exact: true }).click();
  await p.locator(".steps li").nth(2).click();
  await p.locator(".steps li").nth(4).click();
  expect(await seen(p)).toEqual({ ticks: [1, 3], lit: [4] });
  expect(await drawn(p)).toEqual(before);
  expect(sent).toEqual([]);
  expect(await p.locator(".steps li").nth(4).locator("label").evaluate((n) => [getComputedStyle(n).backgroundColor, Math.round(n.getBoundingClientRect().left), Math.round(n.getBoundingClientRect().width) === innerWidth])).toEqual(["rgb(247, 203, 133)", 0, true]);

  await p.reload();
  expect(await seen(p)).toEqual({ ticks: [1, 3], lit: [4] });
  await p.locator(".steps li").nth(4).click(); // the second touch, after a reload too
  expect(await seen(p)).toEqual({ ticks: [1, 3], lit: [] });
  await p.locator(".steps li").nth(0).click();
  await p.goto(other);
  expect(await seen(p)).toEqual({ ticks: [], lit: [] });
  await p.goto(path);
  expect(await seen(p)).toEqual({ ticks: [1, 3], lit: [0] });

  const kept = (change: string) => p.evaluate((how) => {
    const key = "recette:" + location.pathname, was = JSON.parse(sessionStorage.getItem(key)!);
    if (how === "six hours") was.at -= 6 * 3600_000; else was.words = was.words.replace("plums", "pears");
    sessionStorage.setItem(key, JSON.stringify(was));
  }, change);
  for (const change of ["six hours", "a line changed"]) {
    await kept(change);
    await p.reload();
    expect(await seen(p), change).toEqual({ ticks: [], lit: [] });
    await p.locator(".lines li").nth(0).click();
  }
  await context.close();
});

test("without a script the lines are ticked and the bar is today's; where the tab's store is refused, all works and nothing is kept", async ({ browser }) => {
  const still = await visitor(browser, { javaScriptEnabled: false }), plain = await still.newPage();
  await plain.goto(path);
  await plain.locator(".lines li").nth(0).click();
  await expect(plain.locator(".lines input").nth(0)).toBeChecked();
  await expect(plain.locator(".parts")).toBeHidden();
  await expect(plain.locator("header .back")).toHaveText(WORDS["fam.back"]);
  await still.close();

  const context = await visitor(browser), p = await context.newPage(), faults: string[] = [];
  p.on("pageerror", (e) => faults.push(e.message));
  await p.addInitScript(() => Object.defineProperty(window, "sessionStorage", { get() { throw new Error("made-up"); } }));
  await p.goto(path);
  await p.locator(".lines li").nth(0).click();
  await p.locator(".steps li").nth(1).click();
  expect(await seen(p)).toEqual({ ticks: [0], lit: [1] });
  expect(faults).toEqual([]);
  await context.close();
});

test("the bar, a visitor's: today's while the title shows; then « Recettes · Ingrédients · Étapes » on one line of the same height, the part being read full; a jump lands whole under it, goes to the step in hand, and adds nothing to the way back; one kind of part alone, or a wide window: today's bar", async ({ browser }) => {
  const context = await visitor(browser), p = await context.newPage();
  await p.goto("/");
  await p.goto(path);
  for (const width of [320, 390, 820]) for (const size of ["normal", "grand", "tres-grand"]) {
    const where = `${width}, ${size}`;
    await p.setViewportSize({ width, height: 700 });
    await p.evaluate((s) => { document.body.className = document.body.className.replace(/size-[\w-]+/, `size-${s}`); scrollTo(0, 0); }, size);
    await expect.poll(() => p.locator(".bar.up").count()).toBe(0);
    const rest = await bar(p);
    expect(rest.words, where).toEqual([WORDS["fam.back"]]);
    await p.evaluate(() => { const t = document.querySelector(".large")!; scrollTo(0, t.getBoundingClientRect().bottom + scrollY); });
    await expect(p.locator(".bar.up")).toHaveCount(1);
    await p.getByRole("button", { name: WORDS["card.ingredients"] }).click();
    expect(await bar(p), where).toMatchObject({ on: WORDS["card.ingredients"], tall: rest.tall, oneLine: true, inside: true, touch: true });
    expect(await under(p, ".lines"), where).toBeGreaterThan(0);
    expect(await p.locator("header .back").getAttribute("aria-label")).toBe(WORDS["fam.back"]);
    await p.getByRole("button", { name: WORDS["card.steps"] }).click();
    expect(await bar(p), where).toMatchObject({ on: WORDS["card.steps"], tall: rest.tall, oneLine: true, inside: true, touch: true });
    expect(await under(p, ".steps"), where).toBeGreaterThan(0);
  }
  await p.setViewportSize({ width: 390, height: 700 });
  await p.locator(".steps li").nth(5).click();
  await p.getByRole("button", { name: WORDS["card.ingredients"] }).click();
  await p.getByRole("button", { name: WORDS["card.steps"] }).click();
  const gap = await under(p, ".steps li:nth-child(6)");
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(24);
  expect(new URL(p.url()).hash).toBe("");

  await p.setViewportSize({ width: 1440, height: 700 });
  await expect(p.locator(".bar.up")).toHaveCount(0);
  await expect(p.locator("header .back")).toHaveText(WORDS["fam.back"]);
  await p.goBack(); // one step, whatever was jumped to
  expect(new URL(p.url()).pathname).toBe("/");
  await p.goto(other);
  await expect(p.locator(".parts")).toHaveCount(0);
  await context.close();
});

test("the bar on her signed-in phone: « Menu » stays in both its states and opens, even at 320 px and the largest text; from her site's search, a visitor's « Résultats » stays its word", async ({ page, browser }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  for (const width of [320, 390]) for (const size of ["normal", "tres-grand"]) {
    const where = `${width}, ${size}`;
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/size-[\w-]+/, `size-${s}`); scrollTo(0, 0); }, size);
    await expect(page.locator(".bar.up")).toHaveCount(0);
    const rest = await bar(page);
    await page.evaluate(() => { const t = document.querySelector(".large")!; scrollTo(0, t.getBoundingClientRect().bottom + scrollY); });
    await expect(page.locator(".bar.up")).toHaveCount(1);
    const now = await bar(page);
    expect(now, where).toMatchObject({ tall: rest.tall, oneLine: true, inside: true, touch: true });
    expect(now.words, where).toEqual([expect.stringContaining(WORDS["head.menu"]), WORDS["card.ingredients"], WORDS["card.steps"]]);
    // The number of « À compléter » may leave the eye where there is no room, never the ear.
    expect(await page.evaluate(() => [...document.querySelectorAll(".bar .waits")].every((n) => getComputedStyle(n).display !== "none")), where).toBe(true);
    await page.locator("#menu").click();
    await expect(page.locator("#panel")).toBeVisible();
    await page.keyboard.press("Escape");
  }
  const context = await visitor(browser), p = await context.newPage();
  await p.goto("/");
  await p.evaluate((to) => { const a = document.createElement("a"); a.href = `${to}#trouve`; a.id = "made-up"; a.textContent = "made-up"; document.body.prepend(a); }, path);
  await p.locator("#made-up").click();
  await expect(p.locator("header .back")).toHaveText(WORDS["find.back"]);
  await p.evaluate(() => { const t = document.querySelector(".large")!; scrollTo(0, t.getBoundingClientRect().bottom + scrollY); });
  await expect(p.locator(".bar.up")).toHaveCount(1);
  await expect(p.locator("header .back")).toHaveText(WORDS["find.back"]);
  await p.getByRole("button", { name: WORDS["card.steps"] }).click();
  expect(new URL(p.url()).hash).toBe("#trouve");
  await p.locator("header .back").click();
  await expect.poll(() => new URL(p.url()).pathname).toBe("/");
  await context.close();
});
