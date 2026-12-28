// Her demo kitchen in Chromium (design/decisions.md), against the run's second local Worker —
// the same code with the demo's one setting on (playwright.config.ts). The marks are added by the router to finished
// pages, so what is held here is that they sit where they should and disturb nothing that is measured elsewhere: the
// band a row of its own above every top bar, never over the title's three taps nor « Voir mon site »; the ground
// the kept look's own, as on live; her box at the screen's foot and at the keyboard's edge; a reply landing 12 px under
// her top bar, not under the band; a look's card with its two buttons clear of the fade, its small picture NOT
// dressed; the two fixed lines; the credits; and the band holding at the largest text on a 375 px phone. Desktop
// Chromium only: a real iPhone is another test. Every word, recipe and reply here is made up.

import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { AS_BUILT, THEME_COLOURS, TYPE_SCALE, readersGround, typed } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { DEMO_ORIGIN, DEMO_STATE, DEMO_STUB, openTodo } from "./fixtures.mjs";

/** The credits the demo owes today (src/demo/credits.json): the link at the foot and the page exist only while there is one. */
const CREDITS = JSON.parse(readFileSync(new URL("../src/demo/credits.json", import.meta.url), "utf8")) as { line: string }[];
const OWED = CREDITS.length > 0;

// Presented as an iPhone: the demo opened from its icon, where the page draws no « Parler ».
test.use({ baseURL: DEMO_ORIGIN, userAgent: devices["iPhone 15"].userAgent });

/** The demo's quiet words, 17 px written: at the site's base, and at the largest size. */
const QUIET = 17 * typed(1), QUIET_LARGEST = Math.round(17 * typed(TYPE_SCALE["tres-grand"]!) * 100) / 100;

const ME = "/cuisine/";
/** The band's yellow (src/demo/index.ts: #f5c518), and the ground of a page — the kept look's own, as on live — as a browser reports them. */
const STRONG = "rgb(245, 197, 24)";
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const groundIn = (theme: string) => ({ ground: [rgb(THEME_COLOURS[theme]!.ground), rgb(THEME_COLOURS[theme]!.ground)], frame: THEME_COLOURS[theme]!.ground });
/** …and a page of the readers', which has its own ground in each look: the home, a recipe, a missing address, the credits. */
const siteGroundIn = (theme: string) => { const own = readersGround({ ...AS_BUILT, theme }); return { ground: [rgb(own), rgb(own)], frame: own }; };
const WIDTHS: [number, number][] = [[393, 852], [834, 1194], [1470, 956]];
const usage = { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop = "end_turn", delayMs = 0) => ({
  body: { id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason: stop, stop_sequence: null, usage }, delayMs,
});
const say = (text: string, delayMs = 0) => step([{ type: "text", text }], "end_turn", delayMs);
const use = (name: string, input: object) => step([{ type: "tool_use", id: "toolu_demo", name, input }], "tool_use");
const script = (steps: object[]) => fetch(`${DEMO_STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const accessible = async (page: Page) => {
  // The page is judged as it stands, not in the quarter of a second a new line of the chat's takes to fade in: read
  // then, its words are nearly the ground's colour. What never ends is not waited for.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  // (Each with the element it is about: a red names its cause.)
  expect(result.violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => `${n.html.slice(0, 200)} ${n.any.map((a) => a.message).join(" ")}`).join(" | ")}`)).toEqual([]);
};
const run = () => Math.random().toString(36).slice(2, 8); // a second try of a test reads its own replies, not the first try's

/** The band as drawn, and what the page around it must keep: read in one go. */
const band = (page: Page) => page.evaluate(() => {
  const b = document.getElementById("demo-band")!, r = b.getBoundingClientRect(), cs = getComputedStyle(b);
  const words = document.createRange(); words.selectNodeContents(b);
  const w = words.getBoundingClientRect();
  return {
    words: b.textContent, top: Math.round(r.top), left: Math.round(r.left), wide: Math.round(r.width) === document.documentElement.clientWidth, bottom: Math.round(r.bottom),
    yellow: cs.backgroundColor, type: parseFloat(cs.fontSize), whole: b.scrollWidth <= b.clientWidth + 1 && w.left >= 0 && w.right <= window.innerWidth + 1 && w.bottom <= r.bottom + 1,
    links: b.querySelectorAll("a, button").length, ground: [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor],
    told: getComputedStyle(document.documentElement).getPropertyValue("--demo-band").trim(), sideways: document.documentElement.scrollWidth > window.innerWidth,
    frame: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
  };
});
const marked = { words: WORDS["demo.band"], top: 0, left: 0, wide: true, yellow: STRONG, whole: true, links: 0, sideways: false, ...groundIn("creme") };
/** Her pages in the living dress: its cream until she keeps a colour; one orange, page and frame, at her first opening and at the door. */
const inOne = (hex: string) => ({ ground: [rgb(hex), rgb(hex)], frame: hex }), ORANGE = inOne("#f9ae3d"), CREAM = inOne("#fff5e3");
/** Her chat's: orange while her thread holds no message of hers and no card — which test of this server ran before is not this one's to know. */
const chatGround = async (page: Page) => ((await page.locator("body.premiere").count()) ? ORANGE : CREAM);
const markedSite = { ...marked, ...siteGroundIn("creme") };
/** …and an address that leads nowhere: the living home's orange, page and frame. */
const markedLost = { ...marked, ground: [rgb("#f9ae3d"), rgb("#f9ae3d")], frame: "#f9ae3d" };
/** A home that lists a recipe has its band at the top, and the phone's frame takes the band's colour; the living home's, the ground behind the page too: what is seen when it is pulled down. */
const homeFrame = async (page: Page) => ((await page.locator(".page > .cat").count()) ? ORANGE : {});
const ready = (page: Page) => page.waitForFunction(() => document.documentElement.dataset.ready === "1");
/** Her section's frame under the band: the top bar right under it, « Menu » whole and under it, her box at the screen's foot, the page itself still. */
const frame = (page: Page) => page.evaluate(() => {
  const b = document.getElementById("demo-band")!.getBoundingClientRect(), bar = document.querySelector(".ebar")!.getBoundingClientRect(), menu = document.getElementById("menu")!.getBoundingClientRect();
  return { barUnderBand: Math.round(bar.top - b.bottom), menuUnderBand: menu.top >= b.bottom, boxAtFoot: Math.round(window.innerHeight - document.getElementById("box")!.getBoundingClientRect().bottom),
    still: document.documentElement.scrollHeight <= window.innerHeight && window.scrollY === 0 };
});

test("the readers' pages at three widths: the band a row of its own at the top — never over the title — the look's own ground, the way to the credits at the foot; the title's three taps still open the door", async ({ page }) => {
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const b = await band(page);
    expect(b, `${width}`).toMatchObject({ ...markedSite, ...(await homeFrame(page)) });
    expect(b.told, `${width}`).toBe(`${b.bottom}px`); // the stylesheet is told the band's true height
    expect(b.type).toBeCloseTo(QUIET, 2);
    expect(b.type).toBeGreaterThanOrEqual(16); // the floor of v2.102
    // The title starts under the band, whole; the foot's link is 48 px to touch.
    expect(await page.evaluate(() => Math.round(document.querySelector("#titre .large")!.getBoundingClientRect().top - document.getElementById("demo-band")!.getBoundingClientRect().bottom))).toBeGreaterThanOrEqual(16); // 16 px above the site's title
    const foot = page.locator("footer.demo-foot a");
    if (OWED) {
      await expect(foot).toHaveText(WORDS["demo.credits"]);
      expect(await foot.evaluate((a) => Math.round(a.getBoundingClientRect().height))).toBeGreaterThanOrEqual(48);
    } else await expect(page.locator("footer.demo-foot")).toHaveCount(0); // no credit owed: no link
    await accessible(page);
  }
  // An address that leads nowhere: the same marks, the same foot.
  await page.goto("/recette/a-made-up-address-that-leads-nowhere");
  expect(await band(page)).toMatchObject(markedLost);
  if (OWED) await expect(page.locator("footer.demo-foot a")).toHaveText(WORDS["demo.credits"]);
  else await expect(page.locator("footer.demo-foot")).toHaveCount(0);
  // The three taps, on an iPhone's width: the title is not under the band, and the taps are the title's (her signed-in phone is sent on to her section).
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/");
  const title = (await page.locator("#titre .large").boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("#titre .large") !== null, [title.x + 30, title.y + 8])).toBe(true);
  for (let n = 0; n < 3; n++) await page.mouse.click(title.x + 30, title.y + 8);
  await expect(page).toHaveURL(/\/cuisine\/$/);
});

test("« Crédits photos »: while a credit is owed, from the foot of the home to a line for each, the keeper's words with its two links 48 px to touch, the page's bar under the band as it scrolls; with none owed, no link and the address leads nowhere; the code's screen has the band, and no foot", async ({ page, browser }) => {
  await page.setViewportSize({ width: 393, height: 600 });
  await page.goto("/");
  if (OWED) {
    await page.locator("footer.demo-foot a").click();
    await expect(page).toHaveURL(/\/credits$/);
    await expect(page.locator("h1.large")).toHaveText(WORDS["demo.credits"]);
    // Only the photos whose licence requires a name, and no sentence about the others.
    await expect(page.locator(".demo-credits > li")).toHaveCount(CREDITS.length);
    await expect(page.locator(".demo-credits > li").first()).toHaveText(CREDITS[0]!.line);
    await expect(page.locator("#demo-credits-ai")).toHaveCount(0);
    const links = await page.locator(".demo-credits a").evaluateAll((all) => all.map((a) => [(a as HTMLAnchorElement).protocol, Math.round(a.getBoundingClientRect().height)] as const));
    expect(links).toHaveLength(CREDITS.length * 2);
    for (const [protocol, tall] of links) { expect(protocol).toBe("https:"); expect(tall).toBeGreaterThanOrEqual(48); }
    await expect(page.locator("footer.demo-foot")).toHaveCount(0); // its own page does not lead to itself
    expect(await band(page)).toMatchObject(markedSite);
    await accessible(page);
    // Scrolled: the band stays at the top, the page's bar right under it — neither over the other.
    await page.mouse.wheel(0, 500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect(await page.evaluate(() => { const b = document.getElementById("demo-band")!.getBoundingClientRect(), bar = document.querySelector(".bar")!.getBoundingClientRect(); return [Math.round(b.top), Math.round(bar.top - b.bottom)]; })).toEqual([0, 0]);
    await page.locator("a.backrow").click();
    await expect(page).toHaveURL(/\/$/);
  } else {
    // No credit owed: no link at the foot of the home, and the page's address is one that leads nowhere — the band still there.
    await expect(page.locator("footer.demo-foot")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(WORDS["demo.credits"]);
    const answer = await page.goto("/credits");
    expect(answer!.status()).toBe(404);
    await expect(page.locator(".demo-credits")).toHaveCount(0);
    await expect(page.locator(".emptyline")).toHaveText(WORDS["readers.missing"].replace("n'", "n’"));
    await expect(page.locator("footer.demo-foot")).toHaveCount(0);
    expect(await band(page)).toMatchObject(markedLost);
    await accessible(page);
    await page.locator("a.backrow").click();
    await expect(page).toHaveURL(/\/$/);
  }
  // The code's screen, for a phone that is not signed in: the band, its keys whole in the screen, no foot.
  const stranger = await browser.newContext({ baseURL: DEMO_ORIGIN, storageState: { cookies: [], origins: [] }, viewport: { width: 393, height: 852 } });
  const door = await stranger.newPage();
  await door.goto("/porte");
  expect(await band(door)).toMatchObject({ ...marked, ...ORANGE });
  await expect(door.locator("footer.demo-foot")).toHaveCount(0);
  await expect(door.locator(".key")).toHaveCount(11);
  for (const key of await door.locator(".key").all()) await expect(key).toBeInViewport({ ratio: 1 });
  await accessible(door);
  await stranger.close();
});

test("her kitchen under the band, at three widths: her top bar right under it, « Menu » whole, her box at the screen's foot and at the keyboard's edge; no line of the demo's above her box (v2.108); a reply lands 12 px under her top bar", async ({ page }) => {
  test.setTimeout(90_000);
  const id = run();
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height });
    await page.goto(ME);
    await ready(page);
    await expect(page.locator("#thread li").first()).toBeVisible();
    expect(await band(page), `${width}`).toMatchObject({ ...marked, ...(await chatGround(page)), wide: true });
    expect(await frame(page), `${width}`).toEqual({ barUnderBand: 0, menuUnderBand: true, boxAtFoot: 0, still: true });
    for (const part of ["#menu", "#text", "#send", "#photo-btn"]) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(ME);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Her thread is the last thing in its frame, as on live: no line of the demo's under it, and she opens at its end.
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return [s.lastElementChild?.id, s.scrollHeight - s.scrollTop - s.clientHeight < 2]; })).toEqual(["thread", true]);
  await expect(page.locator("body")).not.toContainText(WORDS["demo.here"]);
  // Her empty box says it is the demo — whole, on as many lines as it takes, at every text size and on the narrowest phone.
  await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["demo.hint"]);
  await expect(page.locator("#text")).toHaveAttribute("aria-label", WORDS["demo.hint"]);
  for (const [width, size] of [[393, "normal"], [375, "normal"], [375, "grand"], [375, "tres-grand"], [320, "tres-grand"]] as const) {
    await page.setViewportSize({ width, height: 852 });
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; const t = document.getElementById("text")!; t.dispatchEvent(new Event("input", { bubbles: true })); }, size);
    const seen = await page.locator("#text").evaluate((t: HTMLTextAreaElement) => {
      const cs = getComputedStyle(t), m = document.createElement("div");
      m.textContent = t.placeholder; m.style.cssText = `position:absolute;visibility:hidden;width:${t.clientWidth}px;font:${cs.font};line-height:${cs.lineHeight};overflow-wrap:break-word`;
      document.body.append(m); const words = m.getBoundingClientRect().height; m.remove();
      return { words: Math.round(words), room: Math.round(t.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) };
    });
    expect(seen.words, `${width}, ${size}: ${JSON.stringify(seen)}`).toBeLessThanOrEqual(seen.room + 1);
  }
  await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-normal"; });
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(ME);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await accessible(page);
  // The keyboard open (the visible area 300 px shorter): her box sits at its edge, the bar still in view under the band.
  await page.evaluate(() => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - 300, configurable: true }); vv.dispatchEvent(new Event("resize")); });
  expect(await page.locator("#box").evaluate((b) => Math.round(window.innerHeight - b.getBoundingClientRect().bottom))).toBe(300);
  await expect(page.locator("#menu")).toBeInViewport({ ratio: 1 });
  expect((await frame(page)).barUnderBand).toBe(0);
  await page.evaluate(() => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight, configurable: true }); vv.dispatchEvent(new Event("resize")); });
  expect((await frame(page)).boxAtFoot).toBe(0);
  // She sends: the reply lands from its first line, 12 px under her top bar — under the band and the bar, never behind them.
  await script([say(`A made-up tall reply ${id} that asks something first?\n\n${"A made-up line that fills the screen. ".repeat(40)}`, 1500)]);
  await page.fill("#text", `made-up words ${id}`);
  await page.click("#send");
  const reply = page.locator("#thread li.chat").filter({ hasText: `A made-up tall reply ${id}` });
  await expect(reply).toBeVisible({ timeout: 30_000 });
  const place = () => reply.evaluate((li) => {
    const s = document.getElementById("scroller")!.getBoundingClientRect(), r = li.getBoundingClientRect();
    const head = document.querySelector(".ehead")!.getBoundingClientRect(), b = document.getElementById("demo-band")!.getBoundingClientRect();
    return { under: Math.round(r.top - s.top), clearOfBar: r.top >= head.bottom, clearOfBand: r.top >= b.bottom + 60 };
  });
  await expect.poll(async () => (await place()).under).toBe(12);
  expect(await place()).toEqual({ under: 12, clearOfBar: true, clearOfBand: true });
  expect(await frame(page)).toEqual({ barUnderBand: 0, menuUnderBand: true, boxAtFoot: 0, still: true });
});

test("« À compléter » opened under the band, twelve lines of it: its last line is reached and « Fermer » is in view, above the keyboard too, at 375 and 393 px, the normal text and the largest (design/product.md, v2.136)", async ({ page }) => {
  await page.route("**/cuisine/api/thread*", async (route) => {
    const read = await route.fetch();
    await route.fulfill({ response: read, json: { ...((await read.json()) as object), todo: Array.from({ length: 12 }, (_, i) => ({ recipe_id: String(i).padStart(32, "b"), title: `Made-up recipe ${i}`, missing: ["steps"], unpublished: false, changed: false })) } });
  });
  for (const [width, height] of [[375, 667], [393, 852]] as const) for (const size of ["normal", "tres-grand"]) {
    await page.setViewportSize({ width, height });
    await page.goto(ME);
    await ready(page);
    await expect(page.locator("#todo-list li")).toHaveCount(12);
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
    await openTodo(page);
    await expect(page.locator("#todo-close")).toBeVisible();
    for (const up of [0, 300]) {
      await page.evaluate((by) => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - by, configurable: true }); vv.dispatchEvent(new Event("resize")); }, up);
      const seen = await page.evaluate((by) => {
        const list = document.getElementById("todo-list")!, close = document.getElementById("todo-close")!.getBoundingClientRect();
        list.scrollTop = list.scrollHeight;
        const last = list.lastElementChild!.getBoundingClientRect(), place = list.getBoundingClientRect(), edge = innerHeight - by;
        return { lastLine: last.bottom <= place.bottom + 1.5 && last.bottom <= edge, close: close.bottom <= edge, foot: Math.round(close.bottom), edge };
      }, up);
      expect([seen.lastLine, seen.close], `${width} × ${height}, ${size}, keyboard ${up}: ${JSON.stringify(seen)}`).toEqual([true, true]);
    }
    await page.evaluate(() => { const vv = window.visualViewport as unknown as Record<string, unknown>; delete vv.height; });
  }
});

test("a wish in the demo: its card, and under it, once she has said yes, the second fixed line — there after every redraw, under no reply but a message's for him", async ({ page }) => {
  test.setTimeout(90_000);
  const id = run();
  await page.goto(ME);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const offer = { kind: "souhait", step: "offer", card: "" };
  await script([use("note_wish", { ...offer, words: `un souhait inventé ${id}`, summary: `made-up summary ${id}` }), say(`A made-up reply ${id}.`)]);
  await page.fill("#text", `un souhait inventé ${id}`);
  await page.click("#send");
  const wished = page.locator("#thread li.w-ask").filter({ hasText: `Made-up summary ${id}` });
  await expect(wished.locator(".btn")).toHaveCount(3, { timeout: 30_000 });
  await expect(wished.locator(".demo-stays")).toHaveCount(0); // offered: nothing is kept yet
  await wished.getByRole("button", { name: WORDS["btn.wish"] }).click();
  await expect(wished.locator(".demo-stays")).toHaveText(WORDS["demo.stays"]);
  await expect(wished.locator(".rc-state")).toHaveText(WORDS["wish.noted"]); // the card's own sentence, untouched
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${id}.` }).locator(".demo-stays")).toHaveCount(0);
  expect(await wished.locator(".demo-stays").evaluate((p) => [Math.round(parseFloat(getComputedStyle(p).fontSize) * 100) / 100, p.previousElementSibling?.classList.contains("rcard")])).toEqual([Math.round(QUIET * 100) / 100, true]);
  // A plain message after it: her thread is drawn again, the line is still under the wish's card, and under that one alone.
  await script([say(`A made-up plain reply ${id}.`)]);
  await page.fill("#text", `made-up plain words ${id}`);
  await page.click("#send");
  const plain = page.locator("#thread li.chat").filter({ hasText: `A made-up plain reply ${id}.` });
  await expect(plain).toBeVisible({ timeout: 30_000 });
  await expect(wished.locator(".demo-stays")).toHaveCount(1);
  await expect(plain.locator(".demo-stays")).toHaveCount(0);
  // A message « pour Guillaume »: the chat's fixed line, and the same line under it.
  await script([use("note_wish", { words: `un message inventé pour lui ${id}`, summary: "made up", kind: "pour Guillaume" })]);
  await page.fill("#text", `un message inventé pour lui ${id}`);
  await page.click("#send");
  // (The reply to THIS message: the fixed line is the same at every run, so it is found after her own words.)
  const relayed = page.locator("#thread li.elle").filter({ hasText: `un message inventé pour lui ${id}` }).locator("xpath=following-sibling::li[1]");
  await expect(relayed.locator(".them")).toHaveText(WORDS["wish.relay"], { timeout: 30_000 });
  await expect(relayed.locator(".demo-stays")).toHaveText(WORDS["demo.stays"]);
  // However many such lines her thread holds, they move nothing: they stand in it before her page places her view, so a
  // reply still lands from its first line, 12 px under her top bar — sent right after an opening, where it failed
  // (the lines put back after, four of them left the reply 535 px down).
  for (let n = 0; n < 5; n++) {
    await script([use("note_wish", { ...offer, words: `un autre souhait ${n} ${id}`, summary: `another summary ${n} ${id}` }), say(`A made-up reply ${n} to a wish ${id}.`)]);
    await page.fill("#text", `un autre souhait ${n} ${id}`);
    await page.click("#send");
    const one = page.locator("#thread li.w-ask").filter({ hasText: `Another summary ${n} ${id}` });
    await one.getByRole("button", { name: WORDS["btn.wish"] }).click({ timeout: 30_000 });
    await expect(one.locator(".demo-stays")).toHaveCount(1);
  }
  await page.reload();
  await ready(page);
  await expect(page.locator("#thread .demo-stays").nth(6)).toBeAttached(); // the seven of this test, at least
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight < 2; })).toBe(true); // …and she is still at her thread's end
  await script([say(`A made-up tall reply ${id} that asks something first?\n\n${"A made-up line that fills the screen. ".repeat(40)}`, 1500)]);
  await page.fill("#text", `made-up last words ${id}`);
  await page.click("#send");
  const tall = page.locator("#thread li.chat").filter({ hasText: `A made-up tall reply ${id}` });
  await expect(tall).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => tall.evaluate((li) => Math.round(li.getBoundingClientRect().top - document.getElementById("scroller")!.getBoundingClientRect().top))).toBe(12);
  // At the next opening they are drawn again, with no message of hers needed.
  await page.reload();
  await ready(page);
  await expect(wished.locator(".demo-stays")).toHaveCount(1);
  await accessible(page);
});

test("a recipe's foot in the demo, at 375 px and each text size: « Partager » and, for her, « Corriger cette recette », then the way back, then « Crédits photos » on its own line, each 48 px and none over another; a visitor has « Partager », which works, and « Je l'ai faite »; « Corriger cette recette » opens her kitchen under the band, its line at the foot of the thread, its chip outlined", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const title = `Made-up gratin ${run()}`;
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(ME);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await script([use("save_draft", { recipe_id: null, title, category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [] }), say(`A made-up reply about ${title}.`)]);
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toContainText(`A made-up reply about ${title}.`, { timeout: 30_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  const path = new URL((await see.getAttribute("href"))!, page.url()).pathname;

  /** The foot, top to bottom: every control with its words, its height, whether it is whole in the screen's width, and whether each row starts under the one before. */
  const foot = (p: Page) => p.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLElement>(".acts > .act:not([hidden]), .backrow, .demo-foot > a")], r = all.map((e) => e.getBoundingClientRect());
    const over = r.some((a, i) => r.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    const backs = r[all.findIndex((e) => e.classList.contains("backrow"))]!, acts = r.filter((_, i) => all[i]!.classList.contains("act"));
    // The credits' link, when one is owed, is the last thing and stands under the way back; with none, the way back is the last.
    const credits = all.at(-1)!.closest(".demo-foot") ? r.at(-1)! : null;
    return { words: all.map((e) => e.textContent!.trim()), touch: r.every((b) => b.height >= 47.9), inside: r.every((b) => b.left >= 0 && b.right <= innerWidth), over,
      ordered: acts.every((a) => a.bottom <= backs.top) && (credits === null || backs.bottom <= credits.top), sideways: document.documentElement.scrollWidth > innerWidth, alike: getComputedStyle(all.at(-1)!).fontSize === getComputedStyle(all[0]!).fontSize };
  });
  const standing = { touch: true, inside: true, over: false, ordered: true, sideways: false, alike: true };
  const stranger = await browser.newContext({ baseURL: DEMO_ORIGIN, storageState: { cookies: [], origins: [] }, viewport: { width: 375, height: 667 } });
  const visitor = await stranger.newPage();
  await visitor.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t: string) => { (window as any).__copied = t; return Promise.resolve(); } } });
  });
  for (const [p, mine] of [[page, [WORDS["fam.edit"], WORDS["fam.ask"]]], [visitor, [WORDS["fam.cooked"]]]] as const) {
    await p.goto(path);
    await expect(p.locator("#partager")).toBeVisible();
    for (const size of Object.keys(TYPE_SCALE)) {
      await p.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
      expect(await foot(p), size).toEqual({ words: [WORDS["fam.share"], ...mine, WORDS["fam.back"], ...(OWED ? [WORDS["demo.credits"]] : [])], ...standing });
      // Under the living home the phone's frame takes the ground at the top of the recipe: this one has no heading.
      expect(await band(p), size).toMatchObject((await p.locator("body.pleine").count()) ? { ...markedSite, ...inOne("#f5c653") } : markedSite);
    }
    await accessible(p);
  }
  // The visitor's « Partager », with no share sheet: the bare address copied, its word changed — the foot stands as it was.
  await visitor.locator("#partager").click();
  await expect(visitor.locator("#partager")).toHaveText(WORDS["fam.copied"]);
  expect(await visitor.evaluate(() => (window as any).__copied)).toBe(`${DEMO_ORIGIN}${path}`);
  expect(await foot(visitor)).toMatchObject(standing);
  await stranger.close();

  // Hers: her kitchen under the band, « Corriger »'s own line above her box.
  await page.getByRole("link", { name: WORDS["fam.edit"] }).click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  await expect(page.locator(".asking-words")).toHaveText(WORDS["correct.ask"]);
  await expect(page.locator(".asking .about")).toContainText(title);
  expect(await frame(page)).toEqual({ barUnderBand: 0, menuUnderBand: true, boxAtFoot: 0, still: true });
  // She reads, top to bottom: the recipe's chip, outlined in the look's accent, the chat's question, then her
  // box's hint, the correction's — all in one screen under the band, at each text size.
  for (const size of Object.keys(TYPE_SCALE)) {
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; const f = document.getElementById("scroller")!; f.scrollTop = f.scrollHeight; }, size);
    expect(await page.evaluate(() => {
      const chip = document.querySelector(".asking .about.open")!, box = document.getElementById("text")!, view = document.getElementById("scroller")!.getBoundingClientRect();
      const ask = document.querySelector(".asking-words")!;
      const [c, h, b] = [chip.getBoundingClientRect(), ask.getBoundingClientRect(), box.getBoundingClientRect()], cs = getComputedStyle(chip), probe = document.body.appendChild(document.createElement("i"));
      probe.style.color = "var(--link)"; const accent = getComputedStyle(probe).color; probe.remove();
      return { ordered: c.bottom <= h.top && h.bottom <= b.top, seen: c.top >= view.bottom - 1 && b.bottom <= innerHeight, edge: [cs.borderTopWidth, cs.borderTopColor === accent], hint: (document.getElementById("text") as HTMLTextAreaElement).placeholder };
    }), size).toEqual({ ordered: true, seen: true, edge: ["2px", true], hint: WORDS["box.hint.fix"] });
  }
  await accessible(page);
});

test("a look in the demo: its card's small picture is her site as the look would draw it — no band, the look's own ground; its two buttons clear of the fade; « Je garde » dresses the demo in the look whole, its ground too, and leaves the band; the band holds at the largest text on a 375 px phone", async ({ page }) => {
  test.setTimeout(120_000);
  const id = run();
  const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
  const propose = async (input: object, words: string) => {
    await script([use("propose_look", { ...NOTHING, ...input }), say(`A made-up reply ${id}: ${words}.`)]);
    await page.fill("#text", `made-up ${id}: ${words}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${id}: ${words}.` })).toBeVisible({ timeout: 30_000 });
    return page.locator("#thread li[data-look]").last();
  };
  await page.goto(ME);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const card = await propose({ theme: "creme", size: "tres-grand" }, "cream, the largest text");
  // The small picture: her home as that look draws it, judged true — the look's own ground, no band, no mark at all.
  const small = card.frameLocator("iframe");
  await expect(small.locator("#titre .large")).toBeVisible({ timeout: 15_000 });
  // (Polled: its title shows before its stylesheet has come.)
  await expect.poll(() => small.locator("body").evaluate((b) => [b.className, getComputedStyle(b.querySelector(".page")!).backgroundColor, document.getElementById("demo-band"), document.getElementById("demo"), document.querySelector(".demo-foot")]))
    .toEqual(["home vivante theme-creme size-tres-grand cards-ligne", siteGroundIn("creme").ground[0], null, null, null]);
  // Its two buttons stand clear of the fade, as on any copy: the one inset of every landing.
  await expect.poll(() => card.evaluate((li) => { const s = document.getElementById("scroller")!.getBoundingClientRect(); return Math.round(s.bottom - li.querySelector(".rc-acts")!.getBoundingClientRect().bottom) >= 44; })).toBe(true);
  for (const name of [WORDS["btn.keep"], WORDS["btn.nothanks"]]) await expect(card.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  // « Je garde »: her kitchen wears the look at once — its accent, its size, its ground — under the demo's band.
  await card.getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(page.locator("#thread li[data-look]").last().locator(".rc-state")).toHaveText(WORDS["look.kept"]);
  await expect(page.locator("body")).toHaveClass(/theme-creme/);
  await expect.poll(async () => (await band(page)).ground).toEqual(groundIn("creme").ground); // its ground comes in 0.4 s
  const worn = await band(page);
  expect(worn).toMatchObject({ ...marked, ...groundIn("creme"), type: QUIET_LARGEST }); // 17 px at the largest text: the band's words follow her size
  // Crème's accent, on the button that is lit; « Menu », outlined, is in ink.
  expect(await page.evaluate(() => { const probe = document.body.appendChild(document.createElement("i")); probe.style.color = "var(--feu)"; const lit = getComputedStyle(probe).color; probe.remove(); return [lit, document.body.classList.contains("a-elle")]; })).toEqual(["rgb(138, 75, 8)", true]);
  await accessible(page);
  // The site, for the readers too: the look's classes, the look's ground.
  await page.goto("/");
  await expect(page.locator("body")).toHaveClass("home vivante theme-creme size-tres-grand cards-ligne");
  expect(await band(page)).toMatchObject({ ...marked, ...siteGroundIn("creme"), ...(await homeFrame(page)), type: QUIET_LARGEST });
  await accessible(page);
  // The tightest screen: 375 px at the largest text. The band's words are whole — on two lines if they must be — and nothing is pushed sideways or cut.
  // (The credits' page is one of them only while a credit is owed: with none, its address leads nowhere, and an address
  // that leads nowhere is the site's own orange, as on live — not a page of the kept look.)
  for (const path of ["/", ME, ...(OWED ? ["/credits"] : [])]) {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(path);
    if (path === ME) { await ready(page); await expect(page.locator("#thread li").first()).toBeVisible(); }
    const tight = await band(page);
    expect(tight, path).toMatchObject({ ...marked, ...(path === ME ? groundIn("creme") : siteGroundIn("creme")), ...(path === "/" ? await homeFrame(page) : {}), type: QUIET_LARGEST });
    expect(tight.told, path).toBe(`${tight.bottom}px`);
    if (path === ME) {
      expect(await frame(page)).toEqual({ barUnderBand: 0, menuUnderBand: true, boxAtFoot: 0, still: true });
      for (const part of ["#menu", "#text", "#send", "#photo-btn"]) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
    }
  }
});

// The demo as built again, for a second try of this file and for the files after it: no look kept, which no card of hers can
// ask for — « crème » kept is a colour of hers, and the living dress then takes it for its own red.
test.afterAll(() => {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", DEMO_STATE, "--command", `INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '{"look":null}')`], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(done.stderr);
});
