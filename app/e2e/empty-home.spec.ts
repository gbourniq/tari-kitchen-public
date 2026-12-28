// The empty home on a phone (design/decisions.md; design/product.md): its two lines whole at every
// text size on a small phone, one under the other, and the button the second one names under them, which opens her chat.
// The tests' site holds recipes, so the page's middle is put there as readers.ts writes it (test/readers.test.ts holds
// the writing). Chromium, not a phone.

import { expect, test } from "@playwright/test";
import { WORDS } from "../src/words.ts";

test("the empty home on a phone: both lines whole at 320, 375 and 393 px and at the three text sizes, one under the other, the button they name under them; it opens her chat", async ({ page }) => {
  const how = WORDS["fam.empty.how"].replace("{fam.mine}", WORDS["fam.mine"]);
  await page.route((url) => url.pathname === "/", async (route) => {
    const answer = await route.fetch(), html = await answer.text(), title = /<div class="titleline"[\s\S]*?<\/div>/.exec(html)![0];
    await route.fulfill({ response: answer, body: html.replace(/<main[\s\S]*<\/main>/, `<main class="page">${title}<p class="group emptyline">${WORDS["fam.empty.hers"]}</p>`
      + `<p class="group emptyline" style="margin-top:12px;max-width:19em;font-weight:400">${how}</p><a class="btn main" href="/cuisine/">${WORDS["fam.mine"]}</a></main>`) });
  });
  await page.goto("/");
  await expect(page.locator(".emptyline")).toHaveCount(2);
  for (const width of [320, 375, 393]) for (const size of ["normal", "grand", "tres-grand"]) {
    await page.setViewportSize({ width, height: 667 });
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
    expect(await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll<HTMLElement>(".emptyline")], [ra, rb] = [a!.getBoundingClientRect(), b!.getBoundingClientRect()], go = document.querySelector<HTMLElement>("main > .btn")!, g = go.getBoundingClientRect();
      return { whole: [a!, b!, go].every((n) => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().left >= 0 && n.getBoundingClientRect().right <= innerWidth), under: Math.round(rb.top - ra.bottom), read: parseFloat(getComputedStyle(b!).fontSize) >= 16,
        button: g.top > rb.bottom && g.height >= 48, middle: Math.abs(g.left + g.right - rb.left - rb.right) < 2, reached: document.documentElement.scrollHeight >= Math.floor(g.bottom), sideways: document.documentElement.scrollWidth > innerWidth };
    }), `${width} px, ${size}`).toEqual({ whole: true, under: 12, read: true, button: true, middle: true, reached: true, sideways: false });
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/vide-${width}-${size}.png` });
  }
  await page.locator("main > .btn").click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
});
