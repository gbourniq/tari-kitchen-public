// The legal line at the foot of the home, as drawn (design/decisions.md), on the demo's server: whole at
// every width in the largest text, 16 px at least, the last thing there, at the foot of the window at least on an empty
// home, still there during a search, not on paper. Chromium at a phone's size: not a phone.

import { expect, test } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { DEMO_ORIGIN } from "./fixtures.mjs";

for (const path of ["/", "/accueil-vide"]) for (const [width, height] of [[320, 568], [390, 844], [834, 1194], [1470, 956]] as const) {
  test(`${path} at ${width}: the strip from side to side, its words whole in the three sizes of text`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(DEMO_ORIGIN + path);
    await expect(page.locator(".legal")).toHaveText(WORDS["fam.legal"]);
    for (const size of ["normal", "grand", "tres-grand"]) {
      const seen = await page.evaluate((s) => {
        document.body.className = document.body.className.replace(/\bsize-\S+/g, `size-${s}`);
        const strip = document.querySelector(".legal")!, p = strip.querySelector("p")!, box = strip.getBoundingClientRect(), words = document.createRange(), foot = document.querySelector(".demo-foot");
        words.selectNodeContents(p);
        const w = words.getBoundingClientRect(), last = (foot ?? strip).getBoundingClientRect();
        return { wide: [Math.round(box.left), Math.round(box.right - document.documentElement.clientWidth)], inside: w.left >= 19 && w.right <= innerWidth - 19 && w.width <= 561, type: parseFloat(getComputedStyle(p).fontSize) >= 16,
          under: Math.round(box.top - document.querySelector("main")!.getBoundingClientRect().bottom), low: Math.round(last.bottom + scrollY) >= innerHeight && Math.abs(last.bottom + scrollY - document.documentElement.scrollHeight) <= 1,
          sameStrip: !foot || (getComputedStyle(foot).backgroundColor === getComputedStyle(strip).backgroundColor && Math.abs(foot.getBoundingClientRect().top - box.bottom) <= 1), touched: strip.querySelectorAll("a, button").length, sideways: document.documentElement.scrollWidth > innerWidth };
      }, size);
      expect(seen, size).toEqual({ wide: [0, 0], inside: true, type: true, under: 0, low: true, sameStrip: true, touched: 0, sideways: false });
    }
  });
}

test("a search leaves it at the foot; paper does not have it", async ({ page }) => {
  await page.goto(DEMO_ORIGIN + "/");
  await page.locator("#hfind input").fill("zzzz");
  await expect(page.locator(".page.finding")).toBeVisible();
  await expect(page.locator(".legal")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".legal")).toBeHidden();
});

test("the home with nothing on it, the examples off: one screen, the strip at the foot of the window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(DEMO_ORIGIN + "/accueil-vide");
  await page.locator(".x-on button").click();
  await expect(page.locator(".vide")).toBeVisible();
  const seen = await page.evaluate(() => ({ foot: Math.round((document.querySelector(".demo-foot") ?? document.querySelector(".legal")!).getBoundingClientRect().bottom), tall: document.documentElement.scrollHeight }));
  expect(seen).toEqual({ foot: 844, tall: 844 });
  await page.locator(".x-on button").click(); // the examples back on, as every other test finds them
  await expect(page.locator(".vide")).toHaveCount(0);
});
