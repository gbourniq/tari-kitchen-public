// « Tari Studio » as four short lines, then one card (design/decisions.md), in a browser, on the run's
// second local Worker, which wears the living dress: opened, « Copier » lit; copied, the card in the steps' place, its
// sentence held for a voice, « Ouvrir ChatGPT » lit; left for ChatGPT, the card she finds on coming back, « Revenir »
// lit; « Recommencer », the page as she arrived; the copy refused; without the script everything readable and nothing lit; the card on the smallest
// phone with the largest letters. What the page shares with the one of three steps is photo-page.spec.ts's, run on both.
// Nothing leaves this machine. Chromium: not a phone.

import { devices, expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { DEMO_ORIGIN, plain } from "./fixtures.mjs";

test.use({ baseURL: DEMO_ORIGIN, userAgent: devices["iPhone 15"].userAgent });

const HERE = "/cuisine/belle-photo", BACK = WORDS["belle.back"].replace("{fam.mine}", WORDS["fam.mine"]), DONE = "C'est copié.";
const lit = async (page: Page) => (await page.evaluate(() => [...document.querySelectorAll("button, a")].filter((n) => (n as HTMLElement).offsetParent !== null && getComputedStyle(n).backgroundColor === "rgb(181, 51, 31)").map((n) => n.textContent!))).map(plain);
const clipboard = (page: Page, yes: boolean) => page.addInitScript((said) => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => (said ? Promise.resolve() : Promise.reject(new Error("made up: refused"))) } });
  document.execCommand = (() => false) as typeof document.execCommand;
}, yes);
/** What she reads in the page, without the menu's closed panel. */
const read = async (page: Page) => plain(await page.locator("main").innerText());
const keep = async (page: Page, name: string) => {
  if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/studio-${name}.png`, fullPage: true });
};

test("arrived: four short lines, « Copier » lit, no card; copied: the card alone in the steps' place, « Ouvrir ChatGPT » lit, the focus on its sentence; left for ChatGPT, which opens as before, the next card, « Revenir à Tari Agent » lit and « Ouvrir ChatGPT » outlined; « Recommencer », the page as she arrived; loaded again, it begins again", async ({ page, context }) => {
  await context.route("https://chatgpt.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }));
  await clipboard(page, true);
  await page.goto(HERE);
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.copy"]]);
  await expect(page.locator(".b-steps > li")).toHaveCount(4);
  await expect(page.locator(".b-card:visible")).toHaveCount(0);
  expect(await read(page)).not.toContain(DONE);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.locator("#copier").click();
  await expect(page.locator("#avant")).toBeHidden();
  await expect(page.locator(".b-card:visible")).toHaveCount(1);
  await expect(page.locator("#dit")).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(plain(await page.locator("#dit").innerText())).toBe(WORDS["belle.now"]);
  await expect(page.locator("#maintenant .b-do > li")).toHaveCount(3);
  // The way back to her site, on this card alone: under the three lines, before the button that leaves.
  await expect(page.locator(".b-return")).toHaveCount(1);
  expect(plain(await page.locator("#maintenant .b-do + .b-return + #chatgpt").evaluate((a) => (a.previousElementSibling as HTMLElement).innerText))).toBe(plain(WORDS["belle.return"]));
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.open"]]);
  await expect(page.locator("#retour")).toBeHidden(); // no way back on this card
  expect((await page.locator("#maintenant .b-again").boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await keep(page, "copie");
  const [outside] = await Promise.all([context.waitForEvent("page"), page.locator("#chatgpt").click()]);
  await outside.waitForLoadState();
  expect(outside.url()).toBe("https://chatgpt.com/#native");
  await outside.close();
  await expect(page).toHaveURL(/\/cuisine\/belle-photo$/);
  await expect(page.locator(".b-card:visible")).toHaveCount(1);
  await expect(page.locator("#puis")).toBeFocused();
  expect(plain(await page.locator("#puis").innerText())).toBe(WORDS["belle.three"]);
  await expect(page.locator("#avant")).toBeHidden();
  await expect(page.locator("#retour")).toHaveText(BACK);
  await expect.poll(() => lit(page)).toEqual([BACK]);
  await expect(page.locator("#apres").getByRole("link", { name: WORDS["belle.open"] })).toBeVisible();
  expect(await read(page)).not.toContain(DONE);
  await keep(page, "retour");
  await page.locator("#apres .b-again").click();
  await expect(page.locator("#avant")).toBeVisible();
  await expect(page.locator(".b-card:visible")).toHaveCount(0);
  await expect(page.locator("#copier")).toHaveText(WORDS["belle.copy"]);
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.copy"]]);
  expect(await read(page)).not.toContain(DONE);
  await page.locator("#copier").click();
  const [second] = await Promise.all([context.waitForEvent("page"), page.locator("#chatgpt").click()]);
  await second.close();
  await expect(page.locator("#apres")).toBeVisible();
  await page.reload();
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.copy"]]); // kept in the page alone
  await expect(page.locator(".b-card:visible")).toHaveCount(0);
  await page.locator("#copier").click();
  const [third] = await Promise.all([context.waitForEvent("page"), page.locator("#chatgpt").click()]);
  await third.close();
  await page.locator("#retour").click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
});

test("the copy refused: the steps stay, the text shown and selected under step 2, the card under them without « C'est copié. », « Ouvrir ChatGPT » lit; « Recommencer » puts the text away", async ({ page }) => {
  await clipboard(page, false);
  await page.goto(HERE);
  await page.locator("#copier").click();
  await expect(page.locator(".b-steps > li").nth(1).locator("#demande")).toBeVisible();
  await expect(page.locator("#a-la-main")).toBeVisible();
  expect((await page.locator("#a-la-main").boundingBox())!.y).toBeLessThan((await page.locator("#demande").boundingBox())!.y); // how to copy it, above the text
  await expect(page.locator("#maintenant")).toBeVisible();
  await expect(page.locator(".b-steps")).toBeVisible();
  expect(await read(page)).not.toContain(DONE);
  expect(await read(page)).not.toContain(WORDS["belle.copied"]);
  expect((await page.evaluate(() => getSelection()!.toString())).trim()).toBe(WORDS["belle.ask"].split("¶").join("\n"));
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.open"]]); // its colour takes 0.15 s
  await keep(page, "refused");
  await page.locator("#maintenant .b-again").click();
  await expect(page.locator("#demande")).toBeHidden();
  await expect(page.locator("#maintenant")).toBeHidden();
  await expect.poll(() => lit(page)).toEqual([WORDS["belle.copy"]]);
});

test("no script: the four steps and the two cards, all of it in view, nothing lit, no « C'est copié. » and no button that does nothing", async ({ page, browser, baseURL }) => {
  await page.goto(HERE);
  const bare = await browser.newContext({ baseURL, javaScriptEnabled: false, storageState: await page.context().storageState() }), still = await bare.newPage();
  await still.goto(HERE);
  await expect(still.locator(".b-steps > li")).toHaveCount(4);
  await expect(still.locator("#demande")).toBeVisible();
  await expect(still.locator(".b-card:visible")).toHaveCount(2);
  await expect(still.getByRole("button")).toHaveCount(0);
  expect(await read(still)).not.toContain(DONE);
  for (const words of [WORDS["belle.three"], WORDS["belle.notes"].split("¶")[1]!]) expect(await read(still)).toContain(words);
  expect(await lit(still)).toEqual([]);
  await keep(still, "no-script");
  await bare.close();
});

for (const [width, height] of [[320, 568], [375, 667], [390, 844]] as const) for (const size of ["normal", "tres-grand"]) {
  test(`${width} × ${height}, text ${size}: the page as she arrives holds in its width, the two pictures side by side and drawn; copied, the card's sentence, its three lines and « Ouvrir ChatGPT » are in one view under the bar (at 320 px in the largest letters the button is a scroll away)`, async ({ page }) => {
    await clipboard(page, true);
    await page.setViewportSize({ width, height });
    await page.goto(HERE);
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/, `size-${s}`); }, size);
    expect(await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll<HTMLImageElement>(".b-two img")], box = (n: Element) => n.getBoundingClientRect();
      return { drawn: a!.naturalWidth > 0 && b!.naturalWidth > 0, side: Math.abs(box(a!).top - box(b!).top) < 1 && box(a!).right < box(b!).left, sideways: document.documentElement.scrollWidth > innerWidth };
    })).toEqual({ drawn: true, side: true, sideways: false });
    await keep(page, `${width}-${size}-arrived`);
    await page.locator("#copier").click();
    await expect(page.locator("#dit")).toBeFocused();
    expect(await page.evaluate(() => {
      const box = (id: string) => document.getElementById(id)!.getBoundingClientRect();
      return { top: box("dit").top >= document.querySelector(".ehead")!.getBoundingClientRect().bottom, end: box("chatgpt").bottom <= innerHeight, sideways: document.documentElement.scrollWidth > innerWidth };
    })).toEqual({ top: true, end: !(width === 320 && size === "tres-grand"), sideways: false });
    // On the smallest screen in the largest letters alone, the way back's sentence no longer lets the card
    // stand in one view: « Ouvrir ChatGPT » ends 700 px down, on a screen of 568. Nothing is cut, and a scroll brings the button, whole.
    if (width === 320 && size === "tres-grand") {
      await page.locator("#chatgpt").scrollIntoViewIfNeeded();
      expect(await page.locator("#chatgpt").evaluate((a) => { const r = a.getBoundingClientRect(); return r.top >= document.querySelector(".ehead")!.getBoundingClientRect().bottom && r.bottom <= innerHeight; })).toBe(true);
      await page.evaluate(() => scrollTo(0, 0));
    }
    // The way back: the size of the steps, whole, on three lines at most in the normal size.
    const back = await page.locator("#maintenant .b-return").evaluate((p) => {
      const words = document.createRange(), cs = getComputedStyle(p), steps = getComputedStyle(document.querySelector("#maintenant .b-do")!);
      words.selectNodeContents(p);
      return { lines: Math.round(words.getBoundingClientRect().height / parseFloat(cs.lineHeight)), same: [cs.fontSize, cs.fontFamily, cs.fontWeight].join() === [steps.fontSize, steps.fontFamily, steps.fontWeight].join(), cut: p.scrollWidth > p.clientWidth + 1 };
    });
    expect(back).toMatchObject({ same: true, cut: false });
    if (size === "normal") expect(back.lines).toBeLessThanOrEqual(3);
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/studio-${width}-${size}-card.png` });
    // A button's words on two lines keep their room inside it: 10 px above and below.
    await page.evaluate(() => document.getElementById("chatgpt")!.click());
    await expect(page.locator("#retour")).toBeVisible();
    expect(await page.locator("#retour").evaluate((n) => {
      const words = document.createRange();
      words.selectNodeContents(n);
      const inner = words.getBoundingClientRect(), outer = n.getBoundingClientRect();
      return Math.min(inner.top - outer.top, outer.bottom - inner.bottom) >= 10;
    })).toBe(true);
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/studio-${width}-${size}-retour.png` });
  });
}
