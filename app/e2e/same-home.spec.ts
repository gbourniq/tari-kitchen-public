// The home is the same page for everybody: signed in, « Menu » is added and nothing else changes. Each page is read in its two states, a visitor's and
// hers, at the top, in the middle and at the foot, and every element is compared: its order, its place (hers lower by
// the bar's height), its size, its ground. Drawn by the site's own functions (e2e/living-site.mjs), everything made
// up. Chromium at a phone's size: the pull past the top of a real iPhone is seen on a real iPhone alone;
// what is held here is the ground it shows, the one of <body>.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { livingSite } from "./living-site.mjs";

const ORIGIN = "http://127.0.0.1:1"; // nothing answers there: every request is answered below
const ORANGE = "rgb(249, 174, 61)";
let site: Awaited<ReturnType<typeof livingSite>>;
test.beforeAll(async () => { site = await livingSite(); });

/** The site as one reader has it; `n`: the examples' own site, with so many recipes of hers. */
async function reader(browser: Browser, hers: boolean, width: number, height: number, n?: number) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width, height }, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage(), answer = n === undefined ? site : site.of(n, hers);
  await context.route("**/*", async (route) => { await route.fulfill((await answer(route.request().url())) as Parameters<typeof route.fulfill>[0]); });
  return { context, page };
}

/** Every element drawn outside her bar, in order; a place is measured from the window's top, less the bar where nothing has been scrolled. */
const drawn = (page: Page, bar: number) => page.evaluate((lower) => [...document.querySelectorAll("body > :not(header, script, dialog, #panel), body > :not(header, script, dialog, #panel) *")].filter((e) => !e.matches("script, style, svg *") && e.checkVisibility()).map((e) => {
  const r = e.getBoundingClientRect(), s = getComputedStyle(e), before = getComputedStyle(e, "::before"), after = getComputedStyle(e, "::after");
  return [`${e.tagName}.${e.getAttribute("class") ?? ""}#${e.id}`, `${Math.round(r.left)} ${Math.round(r.top - lower)} ${Math.round(r.width)} ${Math.round(r.height)}`, s.position, s.backgroundColor, s.color, s.fontSize, s.opacity, s.borderImageSource, before.content, before.backgroundColor, after.content].join(" | ");
}), bar);
/** The ground behind the page: what a phone shows where the page is pulled past its end. Safari takes <body>'s, laid over <html>'s: both are read. */
const behind = (page: Page) => page.evaluate(() => [document.body, document.documentElement].map((e) => getComputedStyle(e).backgroundColor));
const to = async (page: Page, y: number) => {
  await page.evaluate((at) => scrollTo(0, at), y);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

for (const [width, height] of [[390, 844], [375, 667], [834, 1112]] as const) {
  test(`${width} px: a visitor's page and hers are one page, at the top, in the middle and at the foot, but for « Menu »; pulled down, the ground of the top; at the foot, the site's own`, async ({ browser }) => {
    test.setTimeout(90_000);
    for (const [name, path, n] of [["the home", "/?n=46", undefined], ["a colour she kept", "/?n=46&theme=sauge", undefined], ["the home and its examples", "/", 4], ["the examples alone", "/", 1], ["a recipe", "/recette/made-up-1", undefined], ["an example", `/exemple/${site.EXAMPLES[0]!.id}`, 4]] as const) {
      const dish = /^\/(recette|exemple)\//.test(path), [one, two] = [await reader(browser, false, width, height, n), await reader(browser, true, width, height, n)];
      await one.page.goto(ORIGIN + path);
      await two.page.goto(ORIGIN + path + (n === undefined ? (path.includes("?") ? "&hers" : "?hers") : ""));
      for (const { page } of [one, two]) await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => { i.loading = "eager"; return i.decode().catch(() => {}); })]));
      // What she alone can do there: correct a recipe, at its end; make an example hers or take it away. Taken out, the rest is the same.
      await two.page.evaluate(() => { for (const n of document.querySelectorAll(".bout .acts > a.act, .x-box form")) n.remove(); });
      // …and what a visitor alone can: say « Je l'ai faite », never told to her by a phone.
      await one.page.evaluate(() => { for (const n of document.querySelectorAll(".bout .acts > button:not(#partager)")) n.remove(); });
      const main = (page: Page) => page.evaluate(() => document.querySelector("main")!.getBoundingClientRect().top + scrollY), bar = (await main(two.page)) - (await main(one.page));
      // A recipe has a bar for everybody; hers, with « Menu » in it, is 6 px taller.
      expect(bar, `${name}: her bar`).toBe(dish ? 6 : 60);
      const end = await one.page.evaluate(() => document.documentElement.scrollHeight - innerHeight), own = await one.page.evaluate(() => getComputedStyle(document.querySelector("main")!).backgroundColor);
      expect(end).toBeGreaterThan(200);
      for (const [where, y] of [["top", 0], ["middle", Math.round(end / 2) + 100], ["foot", end]] as const) {
        // Scrolled by her bar's height more, her page shows the same thing at the same place.
        await to(one.page, y);
        await to(two.page, y ? y + bar : 0);
        const at = `${name}, ${where}`, seen = await drawn(one.page, 0);
        expect(seen.length, at).toBeGreaterThan(10);
        expect(await drawn(two.page, y ? 0 : bar), at).toEqual(seen);
        const ground = await behind(one.page);
        expect(await behind(two.page), at).toEqual(ground);
        // The band's orange, or the dish's own ground: the very colour that touches the top of the window.
        const first = dish ? await one.page.evaluate(() => getComputedStyle(document.querySelector("header.bar")!).backgroundColor) : ORANGE;
        expect(ground, `${at}: behind the page`).toEqual(where === "top" ? [first, first] : [own, own]);
      }
      for (const { context } of [one, two]) await context.close();
    }
  });
}

test("the box goes up with the page, whoever reads it; during a search it stays at the top, under her « Menu », and emptied, the home is where it was read", async ({ browser }) => {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const hers of [false, true]) {
    const { context, page } = await reader(browser, hers, width, height), says = `${width}, ${hers ? "hers" : "a visitor's"}`, bar = hers ? 60 : 0;
    await page.goto(`${ORIGIN}/?n=46${hers ? "&hers" : ""}`);
    const top = () => page.locator("#hfind").evaluate((b) => Math.round(b.getBoundingClientRect().top));
    const first = await top();
    await to(page, 1500);
    expect(await top(), says).toBe(first - 1500);
    await to(page, 60);
    expect(await top(), says).toBe(first - 60);
    await page.locator("#hfind-word").fill("made-up");
    await expect(page.locator("#hfind-list > li").nth(12)).toBeVisible();
    await expect.poll(top, `${says}, typed`).toBe(Math.max(bar + 8, first - 60));
    await to(page, 700);
    expect(await top(), `${says}, the results read`).toBe(bar + 8);
    await page.locator("#hfind-clear").click();
    await expect(page.locator(".tuiles")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY), `${says}, emptied`).toBe(60);
    expect(await page.locator("#hfind").evaluate((b) => b.classList.contains("colle")), says).toBe(false);
    await context.close();
  }
});
