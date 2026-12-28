// A recipe printed (src/site-print.css), in Chromium's print media, on the demo — the one copy whose pages carry a
// band as well as a bar. Desktop Chromium only: no sheet of paper, no iPhone. Every word here is made up.

import { expect, test } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { DEMO_ORIGIN, DEMO_STUB } from "./fixtures.mjs";

test.use({ baseURL: DEMO_ORIGIN });

const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });

test("a recipe's page printed: no bar, no band, no button and no way elsewhere; the title, the ingredients and the steps stay, and one photo of a swiped row", async ({ page }) => {
  test.setTimeout(90_000);
  const title = `Made-up printed tart ${Date.now()}`;
  const input = { recipe_id: null, title, category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: "Made-up tip.", story: "Made-up story.", photos: null, later: null, remove: [] };
  await fetch(`${DEMO_STUB}/__stub/script`, { method: "POST", body: JSON.stringify([step([{ type: "tool_use", id: "toolu_print", name: "save_draft", input }], "tool_use"), step([{ type: "text", text: `A made-up reply about ${title}.` }], "end_turn")]) });
  await page.goto("/cuisine/");
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toContainText(`A made-up reply about ${title}.`, { timeout: 30_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  // A phone that has a wake lock, whatever this browser has: the switch and its line are then on the page.
  await page.addInitScript(() => Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: () => Promise.reject(new Error("made-up")) } }));
  await page.goto(new URL((await see.getAttribute("href"))!, page.url()).pathname);

  // On the screen first: what print hides is there to be hidden.
  const gone = ["header.bar", "#demo-band", "#partager", ".acts", "a.backrow", ".awake", ".awake-no", ".how >> nth=0", ".how >> nth=1", ".lines input"];
  for (const part of gone) await expect(page.locator(part), part).toBeVisible();
  // A made-up swiped row of two, put in the page: the recipe above has no photo.
  await page.evaluate(() => {
    const dot = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    document.querySelector("h1.large")!.insertAdjacentHTML("beforebegin",
      `<figure class="hero group photos"><div class="strip"><img src="${dot}" alt="" width="800" height="600"><img src="${dot}" alt="" width="800" height="600"></div><div class="dots"><i class="on"></i><i></i></div></figure>`);
  });

  // Printed the same whatever was touched: the sheet as it is, then a line ticked and a step lit.
  const sheet = async () => { await page.emulateMedia({ media: "print" }); const seen = (await page.screenshot({ fullPage: true })).toString("base64"); await page.emulateMedia({ media: "screen" }); return seen; };
  const before = await sheet();
  await page.locator(".lines label").click();
  await page.locator(".steps label").click();
  await expect(page.locator(".steps :checked")).toHaveCount(1);
  expect(await sheet() === before).toBe(true);

  await page.emulateMedia({ media: "print" });
  for (const part of [...gone, ".dots", ".strip > img:nth-child(2)"]) await expect(page.locator(part), part).toBeHidden();
  await expect(page.locator("h1.large")).toHaveText(title);
  await expect(page.locator(".lines label > span")).toBeVisible();
  await expect(page.locator(".steps label > span")).toBeVisible();
  await expect(page.locator(".say.story")).toBeVisible();
  await expect(page.locator(".strip > img:first-child")).toBeVisible();
  expect(await page.locator(".lines > li").evaluate((li) => [getComputedStyle(li).color, getComputedStyle(document.body).backgroundColor])).toEqual(["rgb(0, 0, 0)", "rgb(255, 255, 255)"]);
});
