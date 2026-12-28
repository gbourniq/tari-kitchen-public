// Her chat holds still (design/decisions.md): what the page adds or takes away by itself never moves the
// line she reads. Chromium at a phone's size, the keyboard simulated: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const say = (text: string) => body([{ type: "text", text }], "end_turn");
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const long = (words: string) => `${words}\n\n${"A made-up line that fills the screen. ".repeat(14)}`;
const reply = (page: Page, words: string) => page.locator("#thread li.chat").filter({ hasText: words });

async function open(page: Page) {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
}
async function exchange(page: Page, words: string, answer: string, steps: object[] = [say(long(answer))]) {
  await script(steps);
  await page.fill("#text", words);
  await page.click("#send");
  await expect(reply(page, answer)).toHaveCount(1, { timeout: 25_000 });
  await expect(page.locator("#wait")).toHaveCount(0);
}

for (const up of [true, false]) {
  test(`the waiting's row is there as she sends (v2.168 E); the turn's answer comes late, the read of her thread held back: ${up ? "she has scrolled up more than 80 px, and her place does not move" : "she has not scrolled, and the row is in view"} (v2.129)`, async ({ page }) => {
    test.setTimeout(90_000);
    const run = Date.now();
    await open(page);
    for (const n of [1, 2, 3]) await exchange(page, `made-up words ${run} ${n}`, `A made-up reply ${run} number ${n}.`);
    // From her send on, the read of her thread is held back; the page's question « is the turn over? » too, until she is where the test wants her.
    let read = () => {}, ask = () => {};
    const readHeld = new Promise<void>((done) => (read = done)), askHeld = new Promise<void>((done) => (ask = done));
    await page.route("**/cuisine/api/thread*", async (route) => { await readHeld; await route.continue(); });
    await page.route("**/cuisine/api/turn/*", async (route) => { await askHeld; await route.continue(); });
    await script([{ ...say(`A made-up late reply ${run}.`), delayMs: 12_000 }]);
    await page.fill("#text", `made-up last words ${run}`);
    const asked = page.waitForRequest("**/cuisine/api/turn/*");
    await page.click("#send");
    await asked; // her message is stored, its turn runs, and the page has asked about it
    await expect(page.locator("#wait")).toHaveCount(1); // at once, before anything of the site's is read
    const below = () => page.evaluate(() => { const s = document.getElementById("scroller")!; return Math.round(s.scrollHeight - s.scrollTop - s.clientHeight); });
    expect(await below()).toBeLessThanOrEqual(1); // her send has shown the thread's end
    if (up) await page.evaluate(() => { document.getElementById("scroller")!.scrollTop -= 200; });
    await settle(page);
    const place = () => page.evaluate(() => document.getElementById("scroller")!.scrollTop);
    const before = await place();
    const answered = page.waitForResponse("**/cuisine/api/turn/*");
    ask();
    await answered;
    await settle(page);
    await expect(page.locator("#wait")).toHaveCount(1); // one row, whatever the page has learnt since
    await settle(page);
    if (up) expect(await place()).toBe(before);
    else await expect(page.locator("#wait .waiting")).toBeInViewport({ ratio: 1 });
    read();
    await expect(reply(page, `A made-up late reply ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  });
}

test("the waiting's row is the same element from one read to the next, and after her thread is drawn again (db37)", async ({ page }) => {
  test.setTimeout(60_000);
  const run = Date.now();
  await open(page);
  await script([{ ...say(`A made-up slow reply ${run}.`), delayMs: 14_000 }, say(`A made-up second reply ${run}.`)]);
  await page.fill("#text", `made-up words awaited ${run}`);
  await page.click("#send");
  await expect(page.locator("#wait")).toHaveCount(1);
  await page.evaluate(() => { (window as unknown as { row: Element }).row = document.getElementById("wait")!; });
  const same = () => page.evaluate(() => (window as unknown as { row: Element }).row === document.getElementById("wait"));
  // Two reads of the turn, and the ten seconds after which the words change.
  await expect(page.locator("#wait .wait-words")).toHaveText("Encore un instant…", { timeout: 13_000 });
  expect(await same()).toBe(true);
  // A second message of hers draws her whole thread again, under the same waiting.
  await page.fill("#text", `made-up words added ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li").filter({ hasText: `made-up words added ${run}` })).toHaveCount(1);
  expect(await same()).toBe(true);
  await expect(reply(page, `A made-up second reply ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator("#wait")).toHaveCount(0);
});
