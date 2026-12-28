// « Menu » (design/product.md, v2.136; design/product.md, v2.145), in a real browser: one line at the top of her kitchen, the rest in a
// panel — or on the page of the same rows when the panel's script does not run. (Every page of hers: menu-pages.spec.ts.) What she has typed, where she was reading and the
// keyboard's rest are never touched by it. What waits and how many wishes she has are given by the test. Chromium at a
// phone's size: not a phone — the keyboard itself is a real iPhone's to show.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB, plain, openTodo, whole } from "./fixtures.mjs";

const ME = "/cuisine/";
const FORTY = "Les bonnes recettes de tous les curieux!"; // forty characters, the longest title she may give
const SIZES = ["normal", "grand", "tres-grand"] as const;
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const answer = (text: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
/** Her letters changed under the page; her box takes their height at the next drawing, which is waited for. */
const sized = (page: Page, size: string) => page.evaluate(async (s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); }, size);
const accessible = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

/** Her page opened with so many recipes to complete, so many wishes, and — `tall` — a thread of several screens. */
async function open(page: Page, todo: number, wishes: number, tall = false) {
  await page.unroute("**/cuisine/api/thread*");
  await page.route("**/cuisine/api/thread*", async (route) => {
    const read = await route.fetch({ url: whole(route.request().url()) }), j = (await read.json()) as { messages: { id: string; fixed_id: string | null; text: string }[] };
    const first = j.messages.find((m) => m.fixed_id?.startsWith("welcome."))!;
    const more = tall ? Array.from({ length: 30 }, (_, i) => ({ ...first, id: String(i).padStart(32, "a"), fixed_id: null, text: `A made-up old reply, number ${i}, long enough to take a second line on a phone.` })) : [];
    await route.fulfill({ response: read, json: { ...j, messages: tall ? [first, ...more] : j.messages, turn: null, avis: null, wishes,
      todo: Array.from({ length: todo }, (_, i) => ({ recipe_id: String(i).padStart(32, "b"), title: `Made-up recipe ${i}`, missing: ["steps"], unpublished: false, changed: false })) } });
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  if (todo) await expect(page.locator("#todo-list li")).toHaveCount(todo);
}
/** Scrolled up to read, « Aller en bas » shown: it takes its own room a moment after the scroll, and is waited for before anything is measured. */
const reading = async (page: Page, top: number) => {
  await page.evaluate((y) => { document.getElementById("scroller")!.scrollTop = y; }, top);
  await expect(page.locator("#to-end")).toBeVisible();
};
const where = (page: Page) => page.evaluate(() => { const t = document.getElementById("scroller")!; return [t.clientHeight, Math.round(t.scrollTop), Math.round(t.getBoundingClientRect().top)]; });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.id ?? "");
/** The keyboard, as the page is told of it: the area she sees shorter by so many pixels. */
const keyboard = (page: Page, px: number) => page.evaluate((by) => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - by, configurable: true }); vv.dispatchEvent(new Event("resize")); }, px);
/** What is cut, sideways, too small to read or too small to touch inside a part of the page. */
const faults = (page: Page, inside: string) => page.evaluate((sel) => {
  const root = document.querySelector(sel)!, edge = root.getBoundingClientRect(), out: string[] = [];
  for (const n of root.querySelectorAll<HTMLElement>("*")) {
    if (n.closest("svg, .unseen") || !n.getClientRects().length || !n.checkVisibility({ contentVisibilityAuto: true })) continue; // (a closed list still has its boxes)
    const r = n.getBoundingClientRect(), words = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()), name = n.id || n.className || n.tagName;
    if (words && parseFloat(getComputedStyle(n).fontSize) < 16) out.push(`${name}: small`);
    if (words && (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline" || r.left < edge.left - 0.5 || r.right > Math.min(edge.right, innerWidth) + 0.5)) out.push(`${name}: cut`);
    if (n.matches("a, button, summary") && (r.height < 47.5 || r.width < 47.5)) out.push(`${name}: ${Math.round(r.width)} × ${Math.round(r.height)}`);
  }
  if (document.documentElement.scrollWidth > innerWidth) out.push("sideways");
  return out;
}, inside);

test("the line: « Menu » at the left in the same place whatever waits, the name after it on one line, and nothing else (design/product.md); from 320 to 834 px, in the three text sizes, with nothing, four and twelve to complete", async ({ page }) => {
  test.setTimeout(120_000);
  const place = new Map<string, string>(), told: string[] = [];
  for (const todo of [0, 4, 12]) {
    await open(page, todo, 7);
    if (!todo) await expect(page.locator("#todo")).toBeHidden();
    for (const width of [320, 375, 390, 393, 834]) for (const size of SIZES) {
      await page.setViewportSize({ width, height: width === 834 ? 1112 : 852 });
      await sized(page, size);
      const at = `${width}, ${size}, ${todo} to complete`;
      expect(await faults(page, ".ehead"), at).toEqual([]);
      const seen = await page.evaluate(() => {
        const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect(), t = box(".ebar h1"), m = box("#menu"), mid = (r: DOMRect) => (r.top + r.bottom) / 2;
        const lines = document.createRange(); lines.selectNodeContents(document.querySelector(".ebar h1")!);
        return { menu: [m.left, m.top, m.height].map(Math.round).join(" "), menuThenName: m.right <= lines.getBoundingClientRect().left,together: Math.abs(mid(t) - mid(m)) < 1.5, name: new Set([...lines.getClientRects()].map((r) => Math.round(r.top))).size, stroke: Math.round(box("#menu > svg").left - box(".ebar").left), side: Math.round(m.left - box(".ebar").left),
          under: t.top >= m.bottom - 0.5 && t.left >= 0 && t.right <= innerWidth, head: Math.round(box(".ehead").height) };
      });
      // Under « Menu », whole, only at 320 px, « when both no longer fit. That is right; nothing is shrunk or cut » (design/product.md): the
      // magnifier at the right end (« always there ») takes 48 px of that line, so at the largest text, and at the
      // larger one once there is a number. Never at 375 px and over.
      // In the living dress her title is in larger letters: on one line at the normal text everywhere; at a larger
      // text, with a number on « Menu », it may go under it on a phone.
      const under = seen.under && (CHAT ? width < 720 && size !== "normal" && (todo > 0 || width === 320) : width === 320 && (size === "tres-grand" || (size === "grand" && todo > 0)));
      if (under) expect(seen.name, at).toBe(1);
      else expect([seen.menuThenName, seen.together, seen.name], at).toEqual([true, true, 1]);
      if (width < 720) expect(CHAT ? seen.side : seen.stroke, at).toBe(CHAT ? 14 : 20); // dressed, « Menu » is a pill, 14 px from the side: its strokes are not measured
      if (!under) expect(seen.head, `${at}: ${JSON.stringify(seen)}`).toBe(CHAT ? 68 : 60);
      expect(place.get(`${width}, ${size}`) ?? seen.menu, at).toBe(seen.menu);
      place.set(`${width}, ${size}`, seen.menu);
      told.push(`${at}: ${seen.head}${under ? ", the name under" : ""}`);
    }
  }
  if (process.env.TARI_BAR) console.log(told.join("\n"));
  await page.setViewportSize({ width: 393, height: 852 });
  await sized(page, "normal");
  await accessible(page);
});

test("« À compléter » opens over her thread: neither the line nor the thread moves by a pixel; its list is the window's width, « Fermer » in view, the keyboard up too", async ({ page }) => {
  for (const [width, height] of [[375, 667], [393, 852]] as const) for (const size of ["normal", "tres-grand"]) {
    await page.setViewportSize({ width, height });
    await open(page, 12, 7, true);
    await sized(page, size);
    await reading(page, 300);
    const at = `${width} × ${height}, ${size}`, before = await where(page), head = () => page.evaluate(() => document.querySelector(".ehead")!.getBoundingClientRect().height), line = await head();
    await openTodo(page);
    await expect(page.locator("#todo-list li").first()).toBeVisible();
    expect(await where(page), at).toEqual(before);
    expect(await head(), at).toBe(line);
    expect(await faults(page, ".todo-open"), at).toEqual([]);
    expect(await page.evaluate(() => { const o = document.querySelector(".todo-open")!.getBoundingClientRect(), h = document.querySelector(".ehead")!.getBoundingClientRect(); return [Math.round(o.top - h.bottom), Math.round(o.left), Math.round(innerWidth - o.right)]; }), at).toEqual([0, 0, 0]);
    // What is on top is the list, not her thread; and it ends in the middle of a row, so that it is seen to go on.
    for (const up of [0, 300]) {
      await keyboard(page, up);
      expect(await page.evaluate((by) => { const b = document.getElementById("todo-close")!, r = b.getBoundingClientRect(); return [r.bottom <= innerHeight - by, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b]; }, up), `${at}, keyboard ${up}`).toEqual([true, true]);
    }
    await keyboard(page, 0);
    await page.locator("#todo-close").click();
    await expect(page.locator(".todo-open")).toBeHidden();
    expect(await where(page), at).toEqual(before);
  }
});

test("a touch on her box closes « À compléter », and goes on to what she touched: the text, « Photo » — her box whole in view, the thread where it was; opened with her cursor already in the box and the keyboard up, too; a line of the list still does what it did", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 12, 7, true);
  await reading(page, 300);
  const before = await where(page), list = page.locator(".todo-open"), openIt = async () => { await openTodo(page); await expect(list).toBeVisible(); };
  await openIt();
  await page.locator("#text").click();
  await expect(list).toBeHidden();
  expect(await focused(page)).toBe("text");
  await expect(page.locator("#box")).toBeInViewport({ ratio: 1 });
  expect(await where(page)).toEqual(before);
  // Her cursor in the box, the keyboard up: before the dress the list opens over the top of it, and a touch on what is left
  // in sight closes it; in the dress it gives way by itself.
  await keyboard(page, 300);
  await page.evaluate(() => { document.getElementById("todo")!.setAttribute("open", ""); });
  if (!CHAT) await expect(list).toBeVisible();
  else await expect(list).toBeHidden();
  expect(await focused(page)).toBe("text");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#photo-btn").click()]);
  expect(chooser).toBeTruthy();
  await expect(list).toBeHidden();
  await keyboard(page, 0);
  // A line of the list: its recipe is asked for, the list closes.
  await page.route("**/cuisine/api/todo/*", (route) => route.fulfill({ json: { turn: null, card: null } }));
  await openIt();
  const [asked] = await Promise.all([page.waitForRequest("**/cuisine/api/todo/*"), page.locator("#todo-list .todo-item").first().click()]);
  expect(asked.url()).toContain("b".repeat(31) + "0");
  await expect(list).toBeHidden();
});

for (const [width, height] of [[320, 568], [375, 667], [390, 844]] as const) {
  test(`${width} × ${height}: « À compléter » open never covers her box, in the three text sizes: its rows end where the box begins, « Fermer » whole; opened with her cursor in the box and the keyboard up, the cursor leaves it; the cursor back there, the list gives way, and her text, « Photo » and « Envoyer » are under her finger`, async ({ page }) => {
    test.skip(!CHAT, "the living dress alone: the pages of before are kept as they were");
    await page.setViewportSize({ width, height });
    await open(page, 12, 7, true);
    const list = page.locator(".todo-open");
    await page.fill("#text", "made-up words"); // « Envoyer » is there to touch
    /** Hers, each one on top at its middle and at its four corners' inside. */
    const hidden = () => page.evaluate(() => ["text", "photo-btn", "send"].filter((id) => {
      const n = document.getElementById(id)!, r = n.getBoundingClientRect();
      return [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]].some(([x, y]) => { const on = document.elementFromPoint(r.left + r.width * x!, r.top + r.height * y!); return !on || !(on === n || n.contains(on) || (on as HTMLElement).closest("label") === n); });
    }));
    const place = () => page.evaluate(() => { const b = (id: string) => document.getElementById(id)!.getBoundingClientRect(), close = b("todo-close"), rows = b("todo-list"); return { over: Math.round(document.querySelector(".todo-open")!.getBoundingClientRect().bottom - b("box").top), close: document.elementFromPoint(close.left + close.width / 2, close.bottom - 4)?.id, rows: rows.height >= 84 }; });
    for (const size of SIZES) {
      const at = `${width} × ${height}, ${size}`;
      await sized(page, size);
      await openTodo(page);
      await expect(list).toBeVisible();
      await expect.poll(async () => (await place()).over, { message: at }).toBeLessThanOrEqual(0);
      expect(await place(), at).toMatchObject({ close: "todo-close", rows: true });
      expect(await hidden(), at).toEqual([]);
      await page.locator("#todo-close").click();
      await expect(list).toBeHidden();
      // Writing, then « Menu », « À compléter »: her cursor is no longer in the box, so the phone takes its keyboard away.
      await page.locator("#text").focus();
      await keyboard(page, 300);
      await openTodo(page);
      expect(await focused(page), at).toBe("todo-title");
      await expect(list).toBeVisible();
      await keyboard(page, 0);
      await expect.poll(async () => (await place()).over, { message: at }).toBeLessThanOrEqual(0);
      // The cursor back in the box, not by a touch on it, and the keyboard with it.
      await page.evaluate(() => { document.getElementById("text")!.focus(); });
      await keyboard(page, 300);
      await expect(list).toBeHidden();
      expect(await focused(page), at).toBe("text");
      expect(await hidden(), `${at}, keyboard up`).toEqual([]);
      await keyboard(page, 0);
      await page.evaluate(() => { (document.activeElement as HTMLElement).blur(); });
    }
  });
}

test("« À compléter » giving way to her writing takes nothing from her: every letter typed while it closes, her cursor in the box, her thread where it was; the keyboard's own row and an iPad turned round close no list she has opened; the measure failing, it still covers nothing of her box", async ({ page }) => {
  test.skip(!CHAT, "the living dress alone: the pages of before are kept as they were");
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 12, 7, true);
  await reading(page, 300);
  const list = page.locator(".todo-open"), opened = () => page.evaluate(() => (document.getElementById("todo") as HTMLDetailsElement).open);
  const over = () => page.evaluate(() => Math.round(document.querySelector(".todo-open")!.getBoundingClientRect().bottom - document.getElementById("box")!.getBoundingClientRect().top));
  await page.locator("#text").focus();
  await keyboard(page, 300);
  await page.keyboard.type("made-up ");
  const before = await where(page);
  // Forced open with the cursor there, between two letters: it closes by itself while she goes on.
  await page.evaluate(() => { document.getElementById("todo")!.setAttribute("open", ""); });
  await page.keyboard.type("words, a line half written", { delay: 5 });
  await expect(list).toBeHidden();
  expect(await focused(page)).toBe("text");
  await expect(page.locator("#text")).toHaveValue("made-up words, a line half written");
  expect(await page.locator("#text").evaluate((t: HTMLTextAreaElement) => t.selectionStart === t.value.length)).toBe(true);
  expect(await where(page)).toEqual(before);
  // Opened by her touch, her cursor out of the box: the keyboard's row alone, then an iPad turned round, twice. It stays.
  await keyboard(page, 0);
  await page.setViewportSize({ width: 820, height: 1180 });
  await openTodo(page);
  for (const [width, height, up] of [[820, 1180, 55], [820, 1180, 0], [1180, 820, 55], [1180, 820, 0], [820, 1180, 0]] as const) {
    await page.setViewportSize({ width, height });
    await keyboard(page, up);
    await page.waitForTimeout(100); // the frame in which it would close
    expect(await opened(), `${width} × ${height}, ${up}`).toBe(true);
    expect(await focused(page)).not.toBe("text");
    if (!up) await expect.poll(over, { message: `${width} × ${height}` }).toBeLessThanOrEqual(0);
  }
  await page.locator("#todo-close").click();
  // The measure never made: the sheet's own height.
  for (const [width, height] of [[320, 568], [375, 667], [390, 844]] as const) for (const size of SIZES) {
    await page.setViewportSize({ width, height });
    await sized(page, size);
    await openTodo(page);
    await expect(list).toBeVisible();
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => { const s = document.querySelector<HTMLElement>(".todo-open")!, had = s.style.getPropertyValue("--room") !== ""; s.style.removeProperty("--room"); document.getElementById("todo-list")!.style.maxHeight = ""; return had; })).toBe(true);
    expect(await over(), `${width} × ${height}, ${size}, not measured`).toBeLessThanOrEqual(0);
    await page.locator("#todo-close").click();
    await expect(list).toBeHidden();
  }
});

test("the panel closed in each of its five ways, the row of the page she is on among them: what she typed is still there, her thread where she was reading, the focus on « Menu » and never in her box — even opened, as an iPhone does it, with her box still holding the focus", async ({ page }) => {
  await open(page, 4, 7, true);
  const words = "made-up words, a correction half written";
  await page.fill("#text", words);
  await reading(page, 200);
  const before = await where(page), panel = page.locator("#panel");
  await expect(panel).toBeHidden();
  const ways: [string, () => Promise<void>][] = [
    ["« Fermer »", () => page.locator("#panel-close").click()],
    ["Escape", () => page.keyboard.press("Escape")],
    ["the shaded part", () => page.mouse.click(385, 500)],
    ["a row", () => page.evaluate(() => { const a = document.getElementById("site")!; a.addEventListener("click", (e) => e.preventDefault(), { once: true }); a.click(); })],
    ["the row of this page, which loads nothing", () => page.locator(`.rows-menu a[aria-current="page"]`).click()],
  ];
  const loads: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest()) loads.push(r.url()); });
  for (const [how, close] of ways) for (const [as, touch] of [["a click", () => page.locator("#menu").click()], ["a touch that moves no focus", () => page.evaluate(() => { document.getElementById("text")!.focus(); document.getElementById("menu")!.click(); })]] as const) {
    const at = `${as}, closed by ${how}`;
    await page.locator("#text").focus();
    await touch();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/\/cuisine\/$/);
    expect(await focused(page), at).not.toBe("text"); // the keyboard has nothing to stay up for
    await close();
    await expect(panel).toBeHidden();
    expect(await focused(page), at).toBe("menu");
    await expect(page.locator("#text")).toHaveValue(words);
    expect(await where(page), at).toEqual(before);
  }
  expect(loads).toEqual([]);
  await page.fill("#text", "");
});

test("the panel: her site's title of forty characters whole, every row whole and 48 px to touch, its foot reached, from 320 to 834 px in the three text sizes; no wish, no row for them", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, 0, 12);
  await page.evaluate((title) => { document.querySelector("#site > small")!.textContent = title; }, FORTY);
  await page.locator("#menu").click();
  await expect(page.locator("#panel")).toBeVisible();
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [393, 852], [834, 1112]] as const) for (const size of SIZES) {
    await page.setViewportSize({ width, height });
    await sized(page, size);
    const at = `${width} × ${height}, ${size}`;
    expect(await faults(page, "#panel"), at).toEqual([]);
    expect(await page.evaluate(() => {
      const p = document.getElementById("panel")!, r = p.getBoundingClientRect(), title = document.querySelector("#site > small")!;
      p.scrollTop = p.scrollHeight;
      const last = document.querySelector(".rows-menu > li:last-child")!.getBoundingClientRect(), seen = last.bottom <= innerHeight + 0.5;
      p.scrollTop = 0;
      return { left: r.left, tall: Math.round(r.height) === innerHeight, wide: Math.abs(r.width - Math.min(360, innerWidth * 0.9)) < 1, seen, whole: title.scrollWidth <= title.clientWidth + 1,
        aside: [...document.querySelectorAll(".rows-menu > li:not(.row-waits)")].every((li) => { const [s, a] = [li.querySelector("svg")!.getBoundingClientRect(), li.querySelector("a")!]; const words = document.createRange(); words.selectNodeContents(a); return s.right + 8 <= words.getBoundingClientRect().left && s.top >= li.getBoundingClientRect().top; }) };
    }), at).toEqual({ left: 0, tall: true, wide: true, seen: true, whole: true, aside: true });
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await sized(page, "normal");
  await accessible(page);
  await expect(page.locator("#wishes")).toHaveText(`${WORDS["wishes.title"]} · 12`);
  // Her very first visit: nothing to complete, no wish.
  await open(page, 0, 0);
  await expect(page.locator("#todo")).toBeHidden();
  await page.locator("#menu").click();
  await expect(page.locator(".rows-menu > li:visible")).toHaveCount(6);
  await expect(page.locator("#wishes")).toBeHidden();
});

test("a row leads where it says, and she comes back to her thread, the panel closed, her unsent words in her box: « Tari Studio », her site, her wishes", async ({ page }) => {
  const words = `made-up words not sent ${Date.now()}`;
  await open(page, 4, 7);
  await page.fill("#text", words);
  for (const [row, there] of [["#belle-photo", /\/cuisine\/belle-photo$/], ["#site", /:\d+\/$/], ["#wishes", /\/cuisine\/souhaits$/]] as const) {
    await page.locator("#menu").click();
    await page.locator(row).click();
    await expect(page).toHaveURL(there);
    await page.locator("#menu").click();
    await page.locator(`.rows-menu a[href="${ME}"]`).click();
    await expect(page).toHaveURL(/\/cuisine\/$/);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#panel")).toBeHidden();
    await expect(page.locator("#text")).toHaveValue(words);
    // By the browser's own way back too: her thread, not an open panel.
    await page.locator("#menu").click();
    await page.locator(row).click();
    await expect(page).toHaveURL(there);
    await page.goBack();
    await expect(page).toHaveURL(/\/cuisine\/$/);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#panel")).toBeHidden();
    await expect(page.locator("#text")).toHaveValue(words);
  }
  await page.fill("#text", "");
});

test("without the panel's script — not served, or a phone with no `showModal` — « Menu » opens the page of the same rows, and the chat works", async ({ page }) => {
  const rows = () => page.locator(".rows-menu > li:visible").evaluateAll((all) => all.map((li) => [li.querySelector("a")!.getAttribute("href"), li.querySelector("a")!.textContent!.replace(/\d+$/, "")]));
  await page.goto("/cuisine/nouveautes"); // « Quoi de neuf ? » read: its row carries no dot, whether this file is run alone or after others
  await open(page, 4, 7);
  await page.locator("#menu").click();
  await expect(page.locator("#panel")).toBeVisible();
  const inPanel = await rows();
  for (const without of ["the script", "showModal"]) {
    if (without === "the script") await page.route("**/cuisine/page/menu-*.mjs", (route) => route.abort());
    else { await page.unroute("**/cuisine/page/menu-*.mjs"); await page.addInitScript(() => { delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal; }); }
    await open(page, 0, 0);
    // The chat: a message, its reply.
    const run = `${Date.now()}`;
    await page.unroute("**/cuisine/api/thread*");
    await script([answer(`A made-up reply ${run}.`)]);
    await page.fill("#text", `made-up words ${run}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
    await page.locator("#menu").click();
    await expect(page).toHaveURL(/\/cuisine\/menu$/);
    // Loaded, its stylesheet with it. After a touch the address and the words are there first: on a loaded computer this test
    // read the page before its styles, and found no line between any two rows (twice in the gate of an earlier commit).
    await page.waitForLoadState("load");
    await expect(page.locator("h1")).toHaveText(WORDS["head.menu"]);
    const onPage = await rows();
    // « Mes souhaits » is there from her first wish, « À compléter » from the first recipe that lacks something: on this test's site, or not yet
    const there = (path: string) => onPage.some(([href]) => href === path), may = ["/cuisine/souhaits", "/cuisine/#a-completer"];
    expect(onPage, without).toEqual(inPanel.filter(([href]) => !may.includes(href!) || there(href!)));
    expect(plain(await page.locator("#site").textContent())).toContain(WORDS["head.site"]);
    expect(await page.locator(".rows-menu > li").evaluateAll((all) => all.slice(0, 2).map((li) => getComputedStyle(li).borderTopWidth))).toEqual(["0px", CHAT ? "0px" : "1px"]); // one line under the head, not two; none in the living dress, whose rows are pills
    for (const width of [320, 393, 834]) for (const size of SIZES) {
      await page.setViewportSize({ width, height: 852 });
      await sized(page, size);
      expect(await faults(page, "body"), `the page, ${width}, ${size}`).toEqual([]);
    }
    await page.setViewportSize({ width: 393, height: 852 });
    await accessible(page);
    await page.locator(`.rows-menu a[href="${ME}"]`).click();
    await expect(page).toHaveURL(/\/cuisine\/$/);
  }
});
