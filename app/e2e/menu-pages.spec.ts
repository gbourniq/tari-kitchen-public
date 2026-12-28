// « Menu » on every page of hers (design/product.md, v2.145), in a real browser: at the same place on each, still there
// at the foot of a long page, and from any page to any section in two touches. The pages are not written here: they are
// found by following every link her phone is given, so a page made tomorrow without « Menu » turns this red. What her
// own chat does with it is menu.spec.ts's. Chromium at a phone's size: not a phone.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { AGENT_PATH } from "../src/agent-words.ts";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB } from "./fixtures.mjs";

const ME = "/cuisine/", ROWS = "/cuisine/menu";
const SIZES = ["normal", "grand", "tres-grand"] as const;
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
const links = (html: string) => [...html.matchAll(/<a\b[^>]* href="([^"#]+)"/g)].map((m) => m[1]!);

/** Every page her phone is led to, from her site's home and her chat, one recipe standing for all; the page of the rows, which is the menu itself, apart. */
async function pagesOfHers(page: Page): Promise<string[]> {
  const found: string[] = [], next = ["/", ME];
  let recipe = "";
  while (next.length) {
    const path = next.shift()!;
    if (found.includes(path) || path === ROWS) continue;
    if (path.startsWith("/recette/")) { if (recipe) continue; recipe = path; }
    const answer = await page.request.get(path);
    if (!(answer.headers()["content-type"] ?? "").startsWith("text/html")) continue; // a photo, opened whole
    expect(answer.status(), path).toBe(200);
    found.push(path);
    for (const href of links(await answer.text())) { const to = new URL(href, new URL(path, "http://made.up")); if (to.host === "made.up") next.push(to.pathname); }
  }
  return found;
}

/** A recipe on the site: the first there, or one published here when this file runs alone. */
test.beforeEach(async ({ page }) => {
  await page.goto("/cuisine/nouveautes"); // « Quoi de neuf ? » read, so that « Menu » is the same on every page (news.spec.ts draws the dot)
  if (links(await (await page.request.get("/")).text()).some((href) => href.startsWith("/recette/"))) return;
  const input = { recipe_id: null, title: "Made-up long page", category: null, serves: null, time: null, ingredients: Array.from({ length: 24 }, (_, i) => ({ text: `${i + 1} made-up things`, unsure: false })), steps: Array.from({ length: 12 }, (_, i) => `Made-up step ${i + 1}, long enough to take a second line on a phone.`), tip: null, story: null, photos: null, later: null, remove: [] };
  await script([body([{ type: "tool_use", id: "toolu_menu", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: "A made-up reply: the long page." }], "end_turn")]);
  await page.goto(ME);
  await page.fill("#text", "made-up: the long page");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply: the long page." })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
});

test("from every page of hers to every section, two touches: « Menu », then the row; the row of the page she is on closes the panel and loads nothing", async ({ page }) => {
  test.setTimeout(240_000);
  const pages = await pagesOfHers(page);
  // What her phone is led to today. A new page joins by itself; one of these missing is a link lost.
  expect(pages).toEqual(expect.arrayContaining(["/", ME, "/cuisine/belle-photo", "/cuisine/souhaits", "/cuisine/souvenirs", `/cuisine/${AGENT_PATH}`, expect.stringMatching(/^\/recette\//)]));
  const sections = ["/", ME, "/cuisine/belle-photo", "/cuisine/souhaits", "/cuisine/souvenirs", "/cuisine/nouveautes", `/cuisine/${AGENT_PATH}`];
  await page.goto(ROWS); // every row on that page is a section, and every section a row (her wishes' from her first wish)
  expect(await page.locator(".rows-menu a:not(#todo-row)").evaluateAll((all) => all.map((a) => a.getAttribute("href")).sort())).toEqual([...sections].sort()); // what waits is menu-waiting.spec.ts's
  await page.route(`**${ME}api/thread*`, async (route) => { const read = await route.fetch(); await route.fulfill({ response: read, json: { ...(await read.json()), wishes: 7 } }); });
  await page.route(`**${ROWS}`, async (route) => { const read = await route.fetch(); await route.fulfill({ response: read, body: (await read.text()).replace(/(<a id="wishes"[^>]*?) hidden>/, `$1>${WORDS["wishes.title"]}`) }); });
  for (const from of pages) for (const to of sections) {
    const at = `${from} → ${to}`;
    await page.goto(from);
    await expect(page.locator(`#panel a[href="${to}"]`), at).not.toHaveAttribute("hidden"); // her wishes' row, a moment after the page
    await page.evaluate(() => { (window as unknown as { here: number }).here = 1; });
    await page.locator("#menu").click();
    await page.locator(`#panel a[href="${to}"]`).click();
    await expect(page, at).toHaveURL((url) => url.pathname === to);
    await page.waitForLoadState("load");
    await expect(page.locator("#panel"), at).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { here?: number }).here ?? 0), `${at}: loaded again`).toBe(from === to ? 1 : 0);
  }
});

// Two dresses: her own pages in the living one hold « Menu » as a pill 14 px from the side and 10 from
// the top; the site's pages, and hers undressed, keep its strokes at 20, on the page's own words. The place is compared within a dress.
test("at the same place to the pixel on every page of hers in the same dress on a phone, at the page's own left edge on a wide window, from 320 to 1,200 px at the three text sizes, and still there at the foot; nothing sideways, nothing cut, 48 px to touch, no heading under the bar", async ({ page }) => {
  test.setTimeout(300_000);
  const pages = await pagesOfHers(page), wrong: string[] = [];
  for (const width of [320, 375, 393, 834, 1200]) for (const size of SIZES) {
    await page.setViewportSize({ width, height: width < 800 ? 667 : 900 });
    const places = new Map<string, string>();
    for (const path of pages) {
      await page.goto(path);
      if (path === ME) await expect(page.locator("#thread li").first()).toBeVisible();
      await sized(page, size);
      const at = `${path}, ${width}, ${size}`, dressed = CHAT && path.startsWith(ME);
      const seen = () => page.evaluate((dressed) => {
        const m = document.getElementById("menu")!, r = m.getBoundingClientRect(), s = m.querySelector("svg")!.getBoundingClientRect(), bar = m.closest("header")!, b = bar.getBoundingClientRect(), out: string[] = [];
        for (const n of bar.querySelectorAll<HTMLElement>("a, h1, summary")) {
          if (!n.getClientRects().length) continue;
          const t = n.getBoundingClientRect();
          if (n.scrollWidth > n.clientWidth + 1 || t.left < 0 || t.right > innerWidth + 0.5) out.push(`cut: ${n.textContent}`);
          if (n.matches("a, summary") && (t.height < 47.5 || t.width < 47.5)) out.push(`${Math.round(t.width)} × ${Math.round(t.height)} to touch: ${n.textContent}`);
        }
        const over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!over || !m.contains(over)) out.push("something over « Menu »");
        if (document.documentElement.scrollWidth > innerWidth) out.push("sideways");
        // What is held in place while the page moves stays clear of the bar; at the top of the page, every heading does.
        for (const n of document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, .lines")) {
          if (n.closest("#scroller")) continue; // her thread scrolls in its own frame, which begins under the bar
          const t = n.getBoundingClientRect(), held = getComputedStyle(n).position === "sticky" && Math.abs(t.top - parseFloat(getComputedStyle(n).top)) < 1;
          if (t.height && (scrollY === 0 || held) && t.top < b.bottom - 0.5 && t.bottom > b.top) out.push(`under the bar: ${n.textContent!.slice(0, 30)}`);
        }
        const ground = getComputedStyle(bar.matches(".bar") ? bar : bar.querySelector(".ebar")!).backgroundColor;
        if (!/^rgb\(/.test(ground)) out.push(`seen through: ${ground}`);
        // Where the page's own words begin: on a wide window the bar's begin there too (design/product.md), and pages differ in it.
        const words = document.getElementById("thread") ?? document.querySelector("main")!, edge = words.getBoundingClientRect().left + parseFloat(getComputedStyle(words).paddingLeft);
        if (!dressed && Math.abs(s.left - edge) > 1) out.push(`its strokes at ${Math.round(s.left)}, the page's words at ${Math.round(edge)}`);
        return { place: [innerWidth < 720 ? r.left : 0, r.top, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(" "), stroke: Math.round(s.left), centre: Math.round(s.top + s.height / 2), left: Math.round(r.left), top: Math.round(r.top), out };
      }, dressed);
      const first = await seen();
      wrong.push(...first.out.map((o) => `${at}: ${o}`));
      if (dressed && (first.top !== 10 || (width < 720 && first.left !== 14))) wrong.push(`${at}: its pill at ${first.left}, ${first.top}`);
      if (!dressed && width < 720 && (first.stroke !== 20 || first.centre !== 30)) wrong.push(`${at}: its strokes at ${first.stroke}, ${first.centre}`);
      await page.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); });
      const foot = await seen();
      wrong.push(...foot.out.map((o) => `${at}, at the foot: ${o}`));
      // Where « Ingrédients · Étapes » leave it no room, « Menu » lets its number go: narrower, never elsewhere.
      const tight = await page.locator(".bar.tight").count(), of = (place: string) => (tight ? place.split(" ").toSpliced(2, 1).join(" ") : place);
      if (of(foot.place) !== of(first.place)) wrong.push(`${at}: at the foot ${foot.place}, not ${first.place}`);
      places.set(path, `${dressed ? "hers" : "site"} ${first.place}`);
    }
    for (const dress of ["hers", "site"]) if (new Set([...places.values()].filter((v) => v.startsWith(dress))).size > 1) wrong.push(`${width}, ${size}: ${JSON.stringify([...places])}`);
  }
  expect(wrong).toEqual([]);
});

test("over her home and over a recipe, read half way down: the panel opens and closes, and the page has not moved; its words are held to the same contrast", async ({ page }) => {
  for (const path of (await pagesOfHers(page)).filter((p) => p === "/" || p.startsWith("/recette/"))) for (const width of [393, 1200]) {
    await page.setViewportSize({ width, height: 420 });
    await page.goto(path);
    await page.locator("main").evaluate((m) => { m.style.minHeight = "1600px"; }); // long, however few recipes this test's site holds
    const top = await page.evaluate(() => { scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2); return scrollY; });
    expect(top, path).toBeGreaterThan(0);
    for (const close of [() => page.locator("#panel-close").click(), () => page.keyboard.press("Escape"), () => page.mouse.click(width - 8, 200)]) {
      await page.locator("#menu").click();
      await expect(page.locator("#panel")).toBeVisible();
      expect(await page.evaluate(() => [document.querySelector("#panel h2")!.textContent, Math.round(document.getElementById("panel")!.getBoundingClientRect().left)])).toEqual([WORDS["head.menu"], 0]);
      await close();
      await expect(page.locator("#panel")).toBeHidden();
      expect(await page.evaluate(() => scrollY), `${path}, ${width}`).toBe(top);
    }
    await page.locator("#menu").click();
    expect((await new AxeBuilder({ page }).include("#panel").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`), path).toEqual([]);
  }
});

test("the wishes' row comes after the page, never under her finger: asked once, held while the panel is open, there at the next opening; refused or unreachable, it stays absent and nothing breaks", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let asked = 0, let_go = () => {};
  const held = new Promise<void>((done) => { let_go = done; });
  await page.route(`**${ROWS}`, async (route) => {
    asked += 1;
    await held;
    await route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><ul class="rows-menu"><li><a id="wishes" href="/cuisine/souhaits"><span>${WORDS["wishes.title"]}</span><span class="unseen"> · </span><span class="todo-n">3</span></a></li></ul>` });
  });
  const row = page.locator("#panel #wishes");
  await page.goto("/");
  await page.locator("#menu").click();
  await expect(page.locator("#panel")).toBeVisible();
  await expect.poll(() => asked).toBe(1);
  await Promise.all([page.waitForResponse(`**${ROWS}`), let_go()]);
  await page.waitForTimeout(300);
  await expect(row).toBeHidden();
  await page.locator("#panel-close").click();
  await page.locator("#menu").click();
  await expect(row).toBeVisible();
  await expect(row).toHaveText(`${WORDS["wishes.title"]} · 3`);
  expect(await row.locator(".unseen").evaluate((dot) => [dot.getBoundingClientRect().width, getComputedStyle(dot).position])).toEqual([1, "absolute"]); // the dot is said, not seen: the site's sheet did not know it
  expect(asked).toBe(1);
  for (const refused of [(route: import("@playwright/test").Route) => route.abort(), (route: import("@playwright/test").Route) => route.fulfill({ status: 503, body: "" })]) {
    await page.unroute(`**${ROWS}`);
    await page.route(`**${ROWS}`, refused);
    const over = page.waitForEvent("requestfinished", (r) => r.url().endsWith(ROWS)).catch(() => null), failed = page.waitForEvent("requestfailed", (r) => r.url().endsWith(ROWS)).catch(() => null);
    await page.goto("/");
    await Promise.race([over, failed]);
    await page.locator("#menu").click();
    await expect(page.locator("#panel")).toBeVisible();
    await expect(row).toBeHidden();
    await expect(page.locator("#panel a[href='/cuisine/']")).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("with no script at all, « Menu » leads from every page of hers to the page of the same rows", async ({ page, browser, baseURL }) => {
  const pages = await pagesOfHers(page), plain = await browser.newContext({ baseURL, javaScriptEnabled: false, storageState: await page.context().storageState() }), quiet = await plain.newPage();
  for (const path of pages) {
    await quiet.goto(path);
    await expect(quiet.locator("#panel"), path).toBeHidden();
    await quiet.locator("#menu").click();
    await expect(quiet, path).toHaveURL((url) => url.pathname === ROWS);
    await expect(quiet.locator(".rows-menu a:not(#todo-row)").first(), path).toHaveText(WORDS["fam.mine"]);
  }
  await plain.close();
});

test("a visitor's phone: no « Menu », no word or address of her section, and nothing of it asked of the network, on the home and on a recipe", async ({ page, browser, baseURL }) => {
  const recipe = (await pagesOfHers(page)).find((p) => p.startsWith("/recette/"))!, visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } }), theirs = await visitor.newPage(), asked: string[] = [];
  theirs.on("request", (r) => asked.push(new URL(r.url()).pathname));
  for (const path of ["/", recipe]) {
    await theirs.goto(path, { waitUntil: "networkidle" });
    expect(await theirs.content(), path).not.toMatch(/\/cuisine|<dialog|id="menu|hbar|rows-menu/);
    expect(await theirs.locator("body").innerText(), path).not.toContain(WORDS["fam.mine"]);
  }
  expect(asked.filter((path) => path.startsWith("/cuisine"))).toEqual([]);
  await visitor.close();
});
