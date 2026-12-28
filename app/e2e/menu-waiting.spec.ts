// What waits on « Menu », and the ring of the keyboard (design/product.md, v2.152), in a real browser. The number is
// this test site's own, written by the server; the other numbers are put on the page by the panel's own script, whose
// marks are first shown to be the server's to the letter. The list the row opens is todo.spec.ts's. Chromium at a
// phone's size: not a phone — when an iPhone draws a ring by itself is not seen here.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { AGENT_PATH } from "../src/agent-words.ts";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB } from "./fixtures.mjs";

const ME = "/cuisine/", ROWS = "/cuisine/menu", TODO = WORDS["head.todo"].split(" · ")[0]!;
const SIZES = ["normal", "grand", "tres-grand"] as const;
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
const says = (page: Page, n: number) => page.evaluate((k) => (window as unknown as { menuWaiting: (n: number) => void }).menuWaiting(k), n);
const count = async (page: Page) => ((await (await page.request.get("/cuisine/api/thread")).json()) as { todo: unknown[] }).todo.length;

/** A recipe on her site with nothing in it but its name: it is on her list, and has a page of its own. */
async function publish(page: Page, title: string) {
  const input = { recipe_id: null, title, category: null, serves: null, time: null, ingredients: [], steps: [], tip: null, story: null, photos: [] };
  await script([body([{ type: "tool_use", id: "toolu_waits", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const replies = page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` }), there = await replies.count(); // after a red, one try's are there already
  await page.fill("#text", `made-up: ${title}`);
  await page.click("#send");
  await expect(replies).toHaveCount(there + 1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
}
let pages: string[] = [];
test.beforeEach(async ({ page }) => {
  await page.goto("/cuisine/nouveautes"); // « Quoi de neuf ? » read: « Menu » holds the number alone, or nothing (news.spec.ts draws the dot)
  if (pages.length) return;
  // Published once: after a red this file starts again in a new process, on the same site.
  const onSite = async () => /href="(\/recette\/made-up-name-alone[^"]*)"/.exec(await (await page.request.get("/")).text())?.[1];
  if (!(await onSite())) await publish(page, "Made-up name alone");
  const recipe = (await onSite())!;
  pages = ["/", recipe, ME, "/cuisine/souhaits", "/cuisine/belle-photo", `/cuisine/${AGENT_PATH}`];
});

test("the server's number on every page of hers, the same marks as the panel's script draws; nothing beside it moves after the page's first drawing; at none, « Menu » alone and no row", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { moved: number }).moved = 0;
    new PerformanceObserver((all) => { for (const e of all.getEntries() as unknown as { sources: { node: Element | null }[] }[]) if (e.sources.some((s) => s.node instanceof Element && s.node.closest("header"))) (window as unknown as { moved: number }).moved++; }).observe({ type: "layout-shift", buffered: true });
  });
  const n = await count(page);
  expect(n).toBeGreaterThan(0);
  for (const path of pages) {
    await page.goto(path);
    await page.waitForLoadState("load");
    const marks = () => page.evaluate(() => [document.getElementById("menu")!.outerHTML, document.getElementById("todo-row")!.outerHTML]);
    const served = await marks();
    expect(served[0], path).toContain(`<span class="wait-n">${n}</span>`);
    await says(page, n + 1);
    expect((await marks())[0], path).toContain(`<span class="wait-n">${n + 1}</span>`);
    await says(page, n);
    expect(await marks(), path).toEqual(served);
    expect(await page.locator("#menu").evaluate((m) => (m as HTMLElement).textContent), path).toBe(`${WORDS["head.menu"]} · ${TODO} · ${n}`);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved), path).toBe(0);
    await says(page, 0);
    expect(await page.locator("#menu").evaluate((m) => [(m as HTMLElement).textContent, m.children.length]), path).toEqual([WORDS["head.menu"], 1]);
    await page.locator("#menu").click();
    await expect(page.locator("#panel .rows-menu > li").first(), path).toBeHidden();
  }
});

test("its size and its place: 0, 1, 4 and 12 waiting, from 320 to 1,200 px, in the three text sizes, on every page: « Menu » never moves, nothing cut or sideways, 48 px to touch; the disc round, 6 px after the word", async ({ page }) => {
  test.setTimeout(240_000);
  const wrong: string[] = [];
  for (const path of pages) for (const width of [320, 375, 393, 834, 1200]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    if (path === ME) await expect(page.locator("#thread li").first()).toBeVisible();
    for (const size of SIZES) {
      await sized(page, size);
      const words = new Set<string>();
      for (const n of [0, 1, 4, 12]) {
        await says(page, n);
        const seen = await page.evaluate(() => {
          const m = document.getElementById("menu")!, r = m.getBoundingClientRect(), d = m.querySelector(".wait-n"), out: string[] = [], word = document.createRange();
          word.selectNode([...m.childNodes].find((c) => c.nodeType === 3)!);
          const w = word.getBoundingClientRect();
          if (r.height < 47.5) out.push(`${r.height} px to touch`);
          if (r.right > innerWidth + 0.5 || document.documentElement.scrollWidth > innerWidth) out.push("sideways");
          for (const t of m.closest("header")!.querySelectorAll<HTMLElement>("h1, a")) {
            const b = t.getBoundingClientRect();
            if (t.scrollWidth > t.clientWidth + 1 || b.right > innerWidth + 0.5) out.push(`cut: ${t.textContent}`);
            if (t !== m && b.width && b.left + parseFloat(getComputedStyle(t).paddingLeft) < r.right - 0.5&& b.right > r.left && b.top < r.bottom - 0.5 && b.bottom > r.top + 0.5) out.push(`over « Menu »: ${t.textContent}`);
          }
          if (d) {
            const b = d.getBoundingClientRect(), type = parseFloat(getComputedStyle(d).fontSize);
            if (Math.abs(b.left - w.right - 6) > 1) out.push(`the disc ${b.left - w.right} px after the word`);
            if (Math.abs(b.height - 1.55 * type) > 0.6 || b.width < b.height - 0.6) out.push(`the disc ${b.width} × ${b.height}`);
            if (Math.abs((b.top + b.bottom) / 2 - (r.top + r.bottom) / 2) > 1) out.push("the disc not at the middle");
            if (parseFloat(getComputedStyle(d).borderTopLeftRadius) < b.height / 2) out.push("the disc not round");
          }
          return { word: [r.left, r.top, w.left, w.top, w.width].map((v) => Math.round(v * 10) / 10).join(" "), out };
        });
        words.add(seen.word);
        wrong.push(...seen.out.map((o) => `${path}, ${width}, ${size}, ${n}: ${o}`));
      }
      if (words.size > 1) wrong.push(`${path}, ${width}, ${size}: « Menu » moves: ${[...words].join(" | ")}`);
    }
  }
  expect(wrong).toEqual([]);
});

test("the row: first, bold, its disc on the icons' column, 16 px of ground after it; the same on the page of the rows; whole at 320 px in the largest text; held to the same contrast", async ({ page }) => {
  for (const path of ["/", ME, ROWS]) for (const [width, size] of [[393, "normal"], [320, "tres-grand"]] as const) {
    await page.setViewportSize({ width, height: 852 });
    await page.goto(path);
    if (path === ME) await expect(page.locator("#thread li").first()).toBeVisible();
    await sized(page, size);
    if (path !== ROWS) { await says(page, 12); await page.locator("#menu").click(); }
    const at = `${path}, ${width}, ${size}`;
    expect(await page.evaluate(() => {
      const [first, next] = document.querySelectorAll<HTMLElement>(".rows-menu > li"), a = first!.querySelector("a")!, other = next!.querySelector("a")!;
      const d = first!.querySelector(".wait-n")!.getBoundingClientRect(), icon = next!.querySelector("svg")!.getBoundingClientRect(), b = a.getBoundingClientRect(), words = a.firstElementChild!.getBoundingClientRect(), type = (n: Element) => parseFloat(getComputedStyle(n).fontSize);
      return { id: a.id, weight: [getComputedStyle(a).fontWeight, getComputedStyle(other).fontWeight], larger: Math.round((type(a) / type(other)) * 100) / 100, centred: Math.abs((d.left + d.right) / 2 - (icon.left + icon.right) / 2) < 1 && Math.abs((d.top + d.bottom) / 2 - (b.top + b.bottom) / 2) < 1,
        clear: d.right <= words.left && d.left >= 0, ground: Math.round(next!.getBoundingClientRect().top - first!.getBoundingClientRect().bottom), line: getComputedStyle(next!).borderTopWidth, touch: b.height >= 48, whole: a.scrollWidth <= a.clientWidth + 1 };
    }), at).toEqual({ id: "todo-row", centred: true, clear: true, ground: 16, touch: true, whole: true,
      ...(CHAT && path !== "/" ? { weight: ["700", "700"], larger: 1, line: "0px" } : { weight: ["700", "600"], larger: 1.05, line: "1px" }) }); // every row 20 px and bold, no line between two; the first is outlined
    expect((await new AxeBuilder({ page }).include(".rows-menu").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`), at).toEqual([]);
  }
});

test("a touch on it: from her site, her chat at the list's mark; in her chat nothing is loaded, what she typed is kept and the panel is closed; while the panel is open the row neither comes nor goes", async ({ page }) => {
  await page.goto("/");
  await page.locator("#menu").click();
  const [asked] = await Promise.all([page.waitForRequest((r) => r.isNavigationRequest()), page.locator("#todo-row").click()]);
  expect(new URL(asked.url()).pathname).toBe(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const address of [ME, `${ME}?made-up=1`]) {
    await page.goto(address);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await page.fill("#text", "half-written");
    await page.evaluate(() => { const w = window as unknown as { here: number; marks: string[] }; w.here = 1; w.marks = []; addEventListener("hashchange", (e) => { w.marks.push(new URL(e.newURL).hash); }); });
    await says(page, 4);
    await page.locator("#menu").click();
    await says(page, 0);
    await expect(page.locator("#todo-row"), address).toBeVisible(); // it waits for the closing
    await expect(page.locator("#menu .wait-n"), address).toHaveText("4");
    await says(page, 5);
    await expect(page.locator("#todo-row .wait-n"), address).toHaveText("4");
    await page.locator("#todo-row").click();
    await expect(page.locator("#panel"), address).toBeHidden();
    await expect(page.locator("#menu .wait-n"), address).toHaveText("5");
    await expect.poll(() => page.evaluate(() => (window as unknown as { marks: string[] }).marks[0]), address).toBe("#a-completer");
    expect(await page.evaluate(() => (window as unknown as { here?: number }).here), address).toBe(1);
    await expect(page.locator("#text"), address).toHaveValue("half-written");
  }
});

/** What draws a ring on the page as it stands: every control given the focus in turn, as a script gives it. `known`: how many the browser itself takes for a keyboard's. */
const rings = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  let known = 0;
  // What stands there at rest is no ring: a photo of her thread has its hairline, an outline of 1 px inside its edge.
  const line = (n: Element) => { const s = getComputedStyle(n); return s.outlineStyle === "none" ? "" : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; };
  const shade = (n: Element | null) => (n ? [line(n), getComputedStyle(n).boxShadow] : ["", ""]);
  for (const n of document.querySelectorAll<HTMLElement>("a[href], button, input, textarea, summary, [tabindex]")) {
    if (!n.checkVisibility({ visibilityProperty: true }) || (n as HTMLButtonElement).disabled) continue;
    (document.activeElement as HTMLElement | null)?.blur();
    const near = [n, n.parentElement, n.closest(".photo-btn"), n.closest(".boxcard"), n.nextElementSibling], before = near.map(shade);
    n.focus({ preventScroll: true });
    if (document.activeElement !== n) continue;
    if (n.matches(":focus-visible")) known++;
    near.forEach((b, i) => { const [ring, shadow] = shade(b), was = before[i]!; if ((ring && ring !== was[0]) || shadow !== was[1]) out.push(`${n.id || n.className || n.tagName}, ${i}`); });
  }
  (document.activeElement as HTMLElement | null)?.blur();
  return { out, known };
});

test("no ring after a touch, on any control of any page of hers and of a visitor's, not even where the browser would draw one; a real keyboard's Tab brings it back, the next touch takes it away", async ({ page }) => {
  test.setTimeout(120_000);
  for (const path of [...pages, ROWS]) {
    await page.goto(path);
    if (path === ME) await expect(page.locator("#thread li").first()).toBeVisible();
    await page.mouse.click(2, 300);
    await page.keyboard.press("Escape"); // the browser now takes what a script focuses for a keyboard's; `hands` does not
    const touched = await rings(page);
    expect(touched.out, path).toEqual([]);
    expect(touched.known, path).toBeGreaterThan(0); // else this test would show nothing
    if (path !== ROWS) {
      await page.locator("#menu").click();
      await expect(page.locator("#panel")).toBeVisible();
      expect((await rings(page)).out, `${path}, the panel`).toEqual([]);
      await page.locator("#panel-close").click();
      expect(await page.evaluate(() => [document.activeElement!.id, getComputedStyle(document.activeElement!).outlineStyle]), path).toEqual(["menu", "none"]);
    }
    await page.keyboard.press("Tab");
    const typed = await rings(page);
    expect(typed.out.length, `${path}, by Tab`).toBeGreaterThan(0);
    await page.mouse.click(2, 300);
    await page.keyboard.press("Escape");
    expect((await rings(page)).out, `${path}, touched again`).toEqual([]);
  }
  await page.context().clearCookies(); // and now a visitor
  for (const path of pages.slice(0, 2)) {
    await page.goto(path);
    await expect(page.locator("#menu"), path).toHaveCount(0);
    await page.mouse.click(2, 300);
    await page.keyboard.press("Escape");
    const touched = await rings(page);
    expect([touched.out, touched.known > 0], `${path}, a visitor`).toEqual([[], true]);
    await page.keyboard.press("Tab");
    expect((await rings(page)).out.length, `${path}, a visitor, by Tab`).toBeGreaterThan(0);
  }
});

test("her box while she writes: its edge keeps its colour under her fingers, and is marked in ink by Tab", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const edge = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector(".boxcard")!), t = getComputedStyle(document.getElementById("text")!); return [document.activeElement!.id, c.borderTopColor, c.boxShadow, t.outlineStyle]; });
  const rest = (await edge()).slice(1);
  const ink = CHAT && !(await page.locator("body.a-elle").count()) ? "rgb(43, 24, 16)" : "rgb(23, 24, 26)"; // the dress's, or the one of a look the tests before this one kept
  expect(rest[0]).toBe(CHAT ? ink : "rgb(138, 138, 134)"); // dressed, in ink from the start: by Tab, a second line comes round it
  await page.locator("#text").click();
  await page.keyboard.type("made-up words");
  expect(await edge()).toEqual(["text", ...rest]);
  await page.keyboard.press("Tab");
  await page.locator("#text").focus();
  const typed = await edge();
  expect([typed[0], typed[1] === ink, typed[2] !== rest[1]]).toEqual(["text", true, true]);
});
