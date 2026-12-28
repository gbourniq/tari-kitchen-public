// « Quoi de neuf ? » as drawn (design/decisions.md): the dot after « Menu » and after its row, gone once
// the page is served to that phone and still there on another; « Menu » with the number of « À compléter » has no dot;
// the panel whole on a small phone; the page at 320, 375 and 390 px in the three text sizes. Each phone here has a sign-in
// of its own (fixtures.mjs, `PHONES`), so that no other test has read for it. Chromium at a phone's size: not a phone.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { typed } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { PHONES } from "./fixtures.mjs";

const ME = "/cuisine/", HERE = "/cuisine/nouveautes", WISHES = "/cuisine/souhaits";
const SIZES = [["normal", 1], ["grand", 1.15], ["tres-grand", 1.3]] as const;
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
const waits = (page: Page, n: number) => page.evaluate((k) => (window as unknown as { menuWaiting: (n: number) => void }).menuWaiting(k), n);
const onMenu = (page: Page) => page.locator("#menu > .neuf"), onRow = (page: Page) => page.locator(`#panel a[href="${HERE}"] > .neuf`);

/** The nth of those phones. */
async function phone(browser: Browser, baseURL: string, n: 0 | 1 | 2) {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [{ name: "cuisine", value: PHONES[n]!, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] } });
  return { context, page: await context.newPage() };
}

test("the dot, on two phones: after « Menu » and after its row until that phone is served the page; the other phone keeps its own", async ({ browser, baseURL }) => {
  const one = await phone(browser, baseURL!, 0), two = await phone(browser, baseURL!, 1);
  for (const { page } of [one, two]) {
    await page.goto(WISHES);
    await waits(page, 0); // the recipes that other files' tests have left waiting put their number there
    await expect(onMenu(page)).toBeVisible();
    expect(await onMenu(page).evaluate((d) => [d.getBoundingClientRect().width, d.getBoundingClientRect().height, getComputedStyle(d).borderRadius])).toEqual([10, 10, "50%"]);
    await expect(page.locator("#menu")).toHaveText(`${WORDS["head.menu"]} · ${WORDS["news.new"]}`);
    // With the number of « À compléter », the number alone; without it again, the dot.
    await waits(page, 2);
    await expect(onMenu(page)).toHaveCount(0);
    await expect(page.locator("#menu .wait-n")).toHaveText("2");
    await page.locator("#menu").click();
    await expect(onRow(page)).toBeVisible();
    await page.locator("#panel-close").click();
    await waits(page, 0);
    await expect(onMenu(page)).toBeVisible();
  }
  await one.page.locator("#menu").click();
  await one.page.locator(`#panel a[href="${HERE}"]`).click();
  await expect(one.page.locator("h1")).toHaveText(/Quoi de neuf/);
  await expect(one.page.locator(".neuf")).toHaveCount(0);
  await one.page.goto(WISHES);
  await waits(one.page, 0);
  await expect(one.page.locator(".neuf")).toHaveCount(0);
  await two.page.goto(WISHES);
  await waits(two.page, 0);
  await expect(onMenu(two.page)).toBeVisible();
  await one.context.close();
  await two.context.close();
});

test("the dot goes as its row is touched, from the row and from « Menu », on the page she leaves (v2.200 D); not served, the next load puts it back", async ({ browser, baseURL }) => {
  const { context, page } = await phone(browser, baseURL!, 2);
  // Not on the page of the rows itself: it is for a phone without the panel, has no script of « Menu »'s, and is loaded anew.
  await page.goto(WISHES);
  await waits(page, 0);
  const dots = page.locator(".neuf");
  await expect(dots.first()).toBeAttached();
  await page.locator("#menu").click();
  await page.evaluate(() => addEventListener("click", (e) => e.preventDefault(), { once: true })); // the page is never asked for: she stays where she was
  await page.locator(`.rows-menu a[href="${HERE}"]:visible`).click();
  await expect(dots).toHaveCount(0);
  await waits(page, 0); // her thread read again brings none back
  await expect(dots).toHaveCount(0);
  await page.goto(WISHES);
  await waits(page, 0);
  await expect(onMenu(page)).toBeVisible();
  // Served, and the way back: no dot, whether the phone gives the page back as it was or loads it again.
  await page.locator("#menu").click();
  await page.locator(`#panel a[href="${HERE}"]`).click();
  await expect(page.locator("h1")).toHaveText(/Quoi de neuf/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${WISHES}$`));
  await waits(page, 0);
  await expect(page.locator(".neuf")).toHaveCount(0);
  await context.close();
});

test("at 320 × 700 and normal text the whole panel fits, every row in it, « À compléter » included", async ({ browser, baseURL }) => {
  const { context, page } = await phone(browser, baseURL!, 2);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(WISHES);
  await waits(page, 3);
  // The two rows this site may not have yet, as the server writes them: her wishes' and « Mes vidéos ».
  await page.evaluate(([wishes, videos]) => {
    const row = document.querySelector<HTMLAnchorElement>("#panel #wishes")!;
    row.hidden = false;
    row.textContent = wishes;
    const films = row.parentElement!.cloneNode(true) as HTMLElement, a = films.querySelector("a")!;
    a.removeAttribute("id");
    a.textContent = videos;
    row.parentElement!.nextElementSibling!.after(films);
  }, [WORDS["wishes.title"], WORDS["videos.title"]] as const);
  await page.locator("#menu").click();
  await expect(page.locator("#panel .rows-menu > li:visible")).toHaveCount(9);
  expect(await page.evaluate(() => { const p = document.getElementById("panel")!; return p.scrollHeight - p.clientHeight; })).toBeLessThanOrEqual(0);
  await context.close();
});

test("the page at 320, 375 and 390 px in the three text sizes: the cards, their days and headings, nothing sideways or cut, its size following her text", async ({ browser, baseURL }) => {
  const { context, page } = await phone(browser, baseURL!, 2);
  await page.goto(HERE);
  await expect(page.locator(".n-day")).toHaveCount(2);
  for (const [width, height] of [[320, 700], [375, 667], [390, 844]] as const) for (const [size, figure] of SIZES) {
    await page.setViewportSize({ width, height });
    await sized(page, size);
    const seen = await page.evaluate(() => {
      const words = [...document.querySelectorAll<HTMLElement>(".wishes *:not(.unseen)")], px = (s: string) => Math.round(parseFloat(getComputedStyle(document.querySelector(s)!).fontSize) * 100) / 100;
      const cards = [...document.querySelectorAll(".n-day")].map((c) => c.getBoundingClientRect()), card = getComputedStyle(document.querySelector(".n-day")!);
      return { sideways: document.documentElement.scrollWidth > innerWidth, cut: words.filter((n) => getComputedStyle(n).display !== "inline" && n.scrollWidth > n.clientWidth + 1).length,
        gap: Math.round(cards[1]!.top - cards[0]!.bottom), corners: card.borderTopLeftRadius, inside: card.paddingLeft, day: px(".n-day h2"), heading: px(".n-day h3") };
    });
    const by = (n: number) => Math.round(n * typed(figure) * 100) / 100;
    expect(seen, `${width} px, ${size}`).toEqual({ sideways: false, cut: 0, gap: 14, corners: "26px", inside: width < 360 ? "14px" : "18px", day: by(27), heading: by(17) });
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/news-${width}-${size}.png`, fullPage: true });
  }
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(found.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await context.close();
});

test("the row is in the panel between « Mes souvenirs », itself under « Mes souhaits » (v2.202), and the page about her agent, and on the page of the rows", async ({ page }) => {
  for (const path of [ME, "/cuisine/menu"]) {
    await page.goto(path);
    const rows = await page.locator(".rows-menu a").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    expect(rows.slice(rows.indexOf(WISHES)), path).toEqual([WISHES, "/cuisine/souvenirs", HERE, expect.any(String)]);
  }
});
