// Small screens and heavy threads (design/decisions.md; design/product.md, v2.136). On a small phone nothing
// in her kitchen's head covers anything, and each part of it is whole and 48 px to touch. And her photos are asked for when she comes near them:
// opening her page asks only for the last screen's. Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB, openTodo } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
function sql(command: string): any[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test("her kitchen's head on a small screen, with something to complete and a wish: the name, « Menu » and « À compléter » whole, 48 px to touch, never sharing a pixel — at 320 × 568, 375 × 667 and the three sizes where one covered another; her wishes a row of « Menu »", async ({ page }) => {
  const run = Date.now();
  // Something to complete (a draft with no steps) and one wish, both real: read from the site, not made up by the test.
  const input = { recipe_id: null, title: `Made-up with a gap ${run}`, category: null, serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
  await script([body([{ type: "tool_use", id: "toolu_small", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply ${run}.` }], "end_turn")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  sql(`INSERT INTO wish (id, kind, text, summary) VALUES ('${run.toString(16).padStart(32, "0").slice(-32)}', 'souhait', 'Un souhait inventé ${run}', 'a made-up summary')`);
  for (const [width, height, size] of [[320, 568, "normal"], [320, 568, "tres-grand"], [375, 667, "normal"], [375, 645, "normal"], [375, 700, "normal"], [320, 600, "normal"], [393, 852, "normal"]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(ME);
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
    await expect(page.locator("#todo-list li")).not.toHaveCount(0);
    await settle(page);
    const seen = await page.evaluate((dressed) => {
      const box = (sel: string) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      // The name by its letters: its box begins 10 px before them, under « Menu », so that on a second line it starts under the strokes.
      const letters = document.createRange(); letters.selectNodeContents(document.querySelector(".ebar h1")!);
      const name = letters.getBoundingClientRect();
      const parts = { title: { left: name.left, right: name.right, top: name.top, bottom: name.bottom }, menu: box("#menu"), search: box("#find-open") };
      const names = Object.keys(parts) as (keyof typeof parts)[];
      return { shared: names.flatMap((a, i) => names.slice(i + 1).filter((b) => parts[a].left < parts[b].right && parts[b].left < parts[a].right && parts[a].top < parts[b].bottom && parts[b].top < parts[a].bottom).map((b) => `${a} / ${b}`)),
        tall: Math.round(parts.menu.bottom - parts.menu.top) >= 48, inside: names.every((n) => parts[n].left >= 0 && parts[n].right <= innerWidth),
        menuLeft: Math.round(document.querySelector(dressed ? "#menu" : "#menu > svg")!.getBoundingClientRect().left), sideways: document.documentElement.scrollWidth > innerWidth };
    }, CHAT);
    expect(seen, `${width} × ${height}, ${size}: ${JSON.stringify(seen)}`).toEqual({ shared: [], tall: true, inside: true, menuLeft: CHAT ? 14 : 20, sideways: false }); // dressed: « Menu » is a pill 14 px from the side; else its strokes at 20
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/head-${width}x${height}-${size}.png` });
    // « À compléter » opens its list; « Mes souhaits » is a row of « Menu », a link to her wishes, 48 px to touch.
    await openTodo(page);
    await expect(page.locator("#todo")).toHaveAttribute("open", "");
    await expect(page.locator("#todo-close")).toBeInViewport({ ratio: 1 });
    await page.locator("#todo-close").click();
    await page.locator("#menu").click();
    await expect(page.locator("#wishes")).toBeVisible();
    await expect(page.locator("#wishes")).toHaveAttribute("href", "/cuisine/souhaits");
    expect(await page.locator("#wishes").evaluate((a) => a.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
    await page.locator("#panel-close").click();
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
});

test("her photos are asked for when she comes near them: opening a thread of many asks only for the last screen's; scrolling up asks for more; no line of her thread changes height when a photo arrives", async ({ page }) => {
  test.setTimeout(120_000);
  const run = Date.now();
  const PHOTOS = readdirSync(new URL("./showcase-photos/", import.meta.url)).filter((f) => f.endsWith(".jpg")).sort().slice(0, 10);
  expect(PHOTOS).toHaveLength(10);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Ten messages of hers, each with a photo, each answered at some length: a thread several screens tall.
  for (let i = 0; i < 10; i++) {
    await script([body([{ type: "text", text: `A made-up reply ${run} number ${i}.\n\n${"A made-up line that fills the screen. ".repeat(10)}` }], "end_turn")]);
    await page.setInputFiles("#photo", new URL(`./showcase-photos/${PHOTOS[i]}`, import.meta.url).pathname); // ten different pictures: the same one sent twice is one photo
    await expect(page.locator("#tray .ring")).toHaveCount(0, { timeout: 30_000 });
    await page.fill("#text", `made-up words ${run} number ${i}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run} number ${i}.` })).toHaveCount(1, { timeout: 30_000 });
  }
  const mine = page.locator("#thread li.elle").filter({ hasText: `made-up words ${run} number` });
  await expect(mine).toHaveCount(10);
  // Opened again, every photo's answer held back: what the page asks for, and what her thread measures before any has arrived.
  const asked = new Set<string>();
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/cuisine/photo/**", async (route) => { asked.add(new URL(route.request().url()).pathname); await held; await route.continue(); });
  await page.reload();
  await expect(mine).toHaveCount(10);
  await settle(page);
  await page.waitForTimeout(800);
  const total = await page.locator("#thread li.elle img").count();
  expect(total).toBeGreaterThanOrEqual(10);
  const atOpening = asked.size;
  expect(atOpening).toBeGreaterThan(0); // the last screen's are asked at once…
  expect(atOpening).toBeLessThan(total - 3); // …and the rest are not
  const drawn = await page.evaluate(() => [...document.querySelectorAll("#thread li.elle img")].map((img) => [(img as HTMLImageElement).loading, (img as HTMLImageElement).decoding, (img as HTMLImageElement).complete] as const));
  expect(drawn.slice(0, 3).every(([loading, decoding]) => loading === "lazy" && decoding === "async")).toBe(true);
  expect(drawn.at(-1)![0]).toBe("eager"); // the last screen: at once
  const heights = () => page.evaluate(() => [...document.querySelectorAll("#thread > li")].map((li) => Math.round(li.getBoundingClientRect().height)));
  const before = await heights();
  release();
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("#thread li.elle img")].filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0).length), { timeout: 20_000 }).toBeGreaterThan(0);
  await settle(page);
  expect(await heights()).toEqual(before); // nothing moved when they arrived
  // She scrolls up to the first of these messages: the photo she comes to is asked for then. (Not to the thread's top:
  // what stands there is another test's, and when this file runs alone it holds no photo.)
  await mine.first().evaluate((li) => li.scrollIntoView({ block: "start" }));
  await expect.poll(() => asked.size, { timeout: 20_000 }).toBeGreaterThan(atOpening);
  await settle(page);
  expect(await heights()).toEqual(before);
});

test("ten lines « À compléter » opened, then the keyboard comes up: the list takes its short height again, « Fermer » and her whole box stay above the keyboard; the keyboard gone, the list as it was", async ({ page }) => {
  await page.route("**/cuisine/api/thread*", async (route) => {
    const read = await route.fetch();
    await route.fulfill({ response: read, json: { ...((await read.json()) as object), todo: Array.from({ length: 10 }, (_, i) => ({ recipe_id: String(i).padStart(32, "b"), title: `Made-up recipe ${i}`, missing: ["steps"], unpublished: false, changed: false })) } });
  });
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(ME);
  await expect(page.locator("#todo-list li")).toHaveCount(10);
  await openTodo(page);
  await expect(page.locator("#todo-close")).toBeVisible();
  // The page has written the list's own height on it: the case is the one where the list is longer than its place.
  await expect.poll(() => page.evaluate(() => document.getElementById("todo-list")!.style.maxHeight)).toMatch(/^\d+px$/);
  const tall = () => page.evaluate(() => document.getElementById("todo-list")!.getBoundingClientRect().height);
  const keyboard = (up: number) => page.evaluate((by) => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - by, configurable: true }); vv.dispatchEvent(new Event("resize")); }, up);
  const before = await tall();
  await keyboard(336);
  await settle(page);
  expect(await tall()).toBeLessThan(before);
  expect(await page.evaluate(() => ["todo-close", "box"].filter((id) => document.getElementById(id)!.getBoundingClientRect().bottom > innerHeight - 336 + 0.5))).toEqual([]);
  await keyboard(0);
  await settle(page);
  expect(await tall()).toBe(before);
});
