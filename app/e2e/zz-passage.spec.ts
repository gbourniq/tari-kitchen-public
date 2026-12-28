// The photo that travels to its recipe, and back (design/decisions.md): which touches have a passage
// and which have none, one name at a time and none left, the same place on the way back, and nothing with reduced
// movement. What each page saw is written by the test's own listeners, beside the page's.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, TOKEN } from "./fixtures.mjs";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
/** Recipes of its own: five with the photo of their dish, one with none. The list is then longer than a phone's screen. */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ storageState: { cookies: [{ name: "cuisine", value: TOKEN, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] } });
  const page = await context.newPage(), run = Date.now();
  await page.goto("/cuisine/");
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const [i, file] of ["basquaise-1", "daube-1", "ratatouille-1", "tarte-tatin-1", "pain-perdu-1", null].entries()) {
    const title = `Made-up passage ${run} number ${i}`;
    let photo: string | null = null;
    if (file) {
      const put = page.waitForResponse((r) => r.url().includes("/api/photo/") && r.request().method() === "PUT" && r.ok());
      await page.setInputFiles("#photo", new URL(`./showcase-photos/${file}.jpg`, import.meta.url).pathname);
      photo = /photo\/(\w{32})/.exec((await put).url())![1]!;
    }
    const input = { recipe_id: null, title, category: ["Entrées", "Plats", "Desserts"][i % 3], serves: null, time: null, ingredients: Array.from({ length: 6 }, (_, k) => ({ text: `${k + 1} made-up things`, unsure: false })), steps: ["A made-up step."], tip: null, story: null, photos: photo && [{ id: photo, kind: "plat" }], later: null, remove: [] };
    await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_passage", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]) });
    await page.fill("#text", `made-up: ${title}`);
    await expect(page.locator("#send")).toBeEnabled();
    await page.click("#send");
    await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply: ${title}.`, { timeout: 25_000 });
    const card = page.locator("#thread li.card").last();
    await card.getByRole("button", { name: WORDS["btn.publish"] }).click();
    await expect(card.getByRole("link", { name: WORDS["btn.see"] })).toBeVisible();
  }
  await context.close();
});

type Seen = { at: string; page: string; way: boolean; name: number; skipped?: boolean };
/** Written in the tab at each leaving and each arrival, after the page's own listener has run. */
const watch = (page: Page) => page.addInitScript(() => {
  if (window !== top) return;
  const w = window as any, tell = (at: string) => (e: any) => {
    const seen = JSON.parse(sessionStorage.getItem("seen") || "[]"), named = [...document.querySelectorAll("*")].filter((n) => (n as HTMLElement).style?.getPropertyValue("view-transition-name")).length;
    seen.push({ at, page: location.pathname === "/" ? "home" : location.pathname.split("/")[1], way: !!e.viewTransition, name: named });
    sessionStorage.setItem("seen", JSON.stringify(seen));
  };
  // The page's own listeners are added after these: « pageswap » is heard from the end of the parsing, « pagereveal » is read a task later.
  addEventListener("DOMContentLoaded", () => w.addEventListener("pageswap", tell("leaves")));
  const add = w.addEventListener.bind(w);
  add("pagereveal", (e: any) => { setTimeout(() => tell("arrives")(e)); });
});
const seen = async (page: Page): Promise<Seen[]> => { const all = await page.evaluate(() => { const s = sessionStorage.getItem("seen"); sessionStorage.removeItem("seen"); return JSON.parse(s || "[]"); }); return all; };
const named = (page: Page) => page.evaluate(() => [...document.querySelectorAll("*")].filter((n) => (n as HTMLElement).style?.getPropertyValue("view-transition-name")).length);
const still = async (page: Page) => { await expect.poll(() => named(page)).toBe(0); await page.waitForTimeout(100); };
const WENT = [{ at: "leaves", page: "home", way: true, name: 1 }, { at: "arrives", page: "recette", way: true, name: 1 }];
const CAME = [{ at: "leaves", page: "recette", way: true, name: 1 }, { at: "arrives", page: "home", way: true, name: 1 }];
/** A dish's row or card whose photo is there and on the screen. */
const dishes = async (page: Page, sel: string) => { const all = page.locator(sel); await expect(all.first()).toBeVisible(); return all; };

async function loaded(page: Page, link: ReturnType<Page["locator"]>) {
  await link.scrollIntoViewIfNeeded();
  await expect.poll(() => link.evaluate((a) => { const p = a.querySelector("img")!; return p.complete && p.naturalWidth > 1; })).toBe(true);
  return link;
}

test("from the list, far down, and back by the phone's way and by « Recettes »: the photo has the name on both pages, then none; the way back is the same place to the pixel", async ({ page }) => {
  await watch(page);
  await page.goto("/");
  const rows = await dishes(page, "a.rrow:has(.thumb.dish)"), row = await loaded(page, rows.last());
  await page.waitForTimeout(200);
  const y = await page.evaluate(() => scrollY), at = await row.evaluate((a) => a.getBoundingClientRect().top);
  await seen(page);
  await row.click();
  await page.waitForURL(/recette/);
  await still(page);
  expect(await seen(page)).toEqual(WENT);
  await page.goBack();
  await expect(rows.last()).toBeVisible();
  await still(page);
  expect(await seen(page)).toEqual(CAME);
  expect([await page.evaluate(() => scrollY), await rows.last().evaluate((a) => a.getBoundingClientRect().top)]).toEqual([y, at]);
  // By the link of the page the home opens at its top, as before: the row is not on the screen, and nothing flies to it.
  await rows.last().click();
  await page.waitForURL(/recette/);
  await still(page);
  await seen(page);
  await page.locator("header .back").click();
  await page.waitForURL((u) => u.pathname === "/");
  await still(page);
  const back = await seen(page);
  expect(back[0]).toEqual(CAME[0]);
  expect(back[1]!.name).toBe(y > 400 ? 0 : 1);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("a recipe opened by a link, then « Recettes »; « Menu »'s place, a letter, two touches in a row, back during the passage: the right page, no name left, no error", async ({ page }) => {
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(String(e)));
  await watch(page);
  await page.goto("/");
  const rows = await dishes(page, "a.rrow:has(.thumb.dish)"), path = (await rows.first().getAttribute("href"))!, other = (await rows.last().getAttribute("href"))!;
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(path);
  await seen(page);
  await page.locator("header .back").click();
  await page.waitForURL((u) => u.pathname === "/");
  await still(page);
  expect((await seen(page)).map((s) => s.name)).toEqual([0, 0]);
  const letters = page.locator("a.rrow:has(.thumb.letter)");
  if (await letters.count()) {
    await letters.first().click();
    await page.waitForURL(/recette/);
    expect((await seen(page)).map((s) => s.name)).toEqual([0, 0]);
    await page.goBack();
    await still(page);
    await seen(page);
  }
  // Two quick touches: the second is the one that is opened.
  await loaded(page, rows.first());
  await page.evaluate(([a, b]) => { for (const p of [a, b]) (document.querySelector(`a.rrow[href="${p}"]`) as HTMLElement).click(); }, [path, other]);
  await expect.poll(() => new URL(page.url()).pathname).toBe(other);
  await still(page);
  // Back while it still moves.
  await page.goBack();
  await loaded(page, rows.first());
  await rows.first().click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
  await page.goBack();
  await expect(rows.first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
  await still(page);
  expect(wrong).toEqual([]);
});

test("« Réduire les animations »: no passage at all; the photo itself is the size the page gives it, and the corners go from the row's to the page's", async ({ page, browser }) => {
  const calm = await (await browser.newContext({ storageState: { cookies: [], origins: [] }, reducedMotion: "reduce" })).newPage();
  await watch(calm);
  await calm.goto("/");
  await (await loaded(calm, calm.locator("a.rrow:has(.thumb.dish)").first())).click();
  await calm.waitForURL(/recette/);
  expect((await seen(calm)).filter((s) => s.way)).toEqual([]);
  await calm.context().close();
  await watch(page);
  await page.goto("/");
  await (await loaded(page, page.locator("a.rrow:has(.thumb.dish)").first())).click();
  await page.waitForURL(/recette/);
  await still(page);
  expect(await page.evaluate(() => ["--de", "--vers"].map((v) => document.documentElement.style.getPropertyValue(v)))).toEqual([expect.stringMatching(/^[1-9]\d*(\.\d+)?px$/), expect.stringMatching(/^\d+(\.\d+)?px$/)]);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("passage")!))).toMatchObject({ from: "", photo: expect.stringMatching(/^\w{32}$/) });
});
