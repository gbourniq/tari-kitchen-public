// Her page never stops asking for an answer it has not shown. The site's answer to a thread read is torn
// here by the test — neither the turn's reply nor a running turn, as a read made while the turn ended once gave — and
// her page must read again by itself. Chromium at a phone's size: not a phone.

import { expect, test } from "@playwright/test";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const say = (text: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });

test("told neither the reply nor a running turn, her page reads her thread again by itself and shows the reply — spaced, not in a loop; once shown it asks no more, but for one read a moment after a turn's end", async ({ page }) => {
  test.setTimeout(60_000);
  const run = Date.now();
  let torn = 0, tearing = false;
  const reads: number[] = [];
  await page.route("**/cuisine/api/thread*", async (route) => {
    reads.push(Date.now());
    if (!tearing) return route.continue();
    const answer = await route.fetch();
    const j = (await answer.json()) as { turn: string | null; messages: { who: string }[] };
    // Torn: nothing of the chat's after her newest message, and no running turn.
    const hers = j.messages.map((m) => m.who).lastIndexOf("elle");
    torn += 1;
    return route.fulfill({ response: answer, json: { ...j, turn: null, messages: j.messages.slice(0, hers + 1) } });
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // 1. Every read is torn for three seconds: the page has not shown the reply, and it has not stopped asking.
  await script([say(`A made-up reply ${run}.`)]);
  tearing = true;
  await page.fill("#text", `made-up words ${run}`);
  const sent = Date.now();
  await page.click("#send");
  await expect.poll(() => torn).toBeGreaterThan(0);
  // It reads again… (waited for, never counted by the clock: a late timer only makes this longer)
  await expect.poll(() => reads.filter((t) => t >= sent).length, { timeout: 12_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(0);
  // …spaced out, not in a loop: the page's spacing allows three reads in its first six seconds, a loop would make dozens.
  expect(reads.filter((t) => t >= sent && t <= sent + 6000).length).toBeLessThanOrEqual(5);
  // 2. The answer whole again: the page's own next read shows the reply — she did nothing.
  tearing = false;
  // (Found by its words, not as the last line: in the thread every test shares, a reminder's line may follow it.)
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 15_000 });
  // 3. Shown: it stops asking.
  await page.waitForTimeout(2500);
  const quiet = reads.length;
  await page.waitForTimeout(3000);
  expect(reads.length).toBe(quiet);

  // 4. An ordinary turn: the page asks while the answer is written, shows it, then reads once more a moment after
  //    its end (what the site writes right after a turn — the reminder's line — is not left for her next visit).
  const before = reads.length;
  await script([{ ...say(`A made-up second reply ${run}.`), delayMs: 2500 }]);
  await page.fill("#text", `made-up second words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up second reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  const shownAt = reads.length;
  expect(shownAt - before).toBeGreaterThanOrEqual(2);
  // She moves a little while that read is on its way: with nothing new from the site, her view is where she put it.
  const place = await page.evaluate(() => { const s = document.getElementById("scroller")!; s.scrollTop -= 60; return s.scrollTop; });
  await expect.poll(() => reads.length - shownAt, { timeout: 12_000 }).toBe(1);
  await page.waitForTimeout(3000);
  expect(reads.length - shownAt).toBe(1); // and then nothing
  expect(await page.evaluate(() => document.getElementById("scroller")!.scrollTop)).toBe(place);
});

test("her words never leave the screen (K23): from her touch on « Envoyer » until the read that holds her message is drawn — every read of her thread held back a second", async ({ page }) => {
  const run = Date.now(), words = `made-up words that stay ${run}`;
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Every answer to a read is held back a second AFTER the site has given it: an answer on its way when she sends is older than her message.
  await page.route("**/cuisine/api/thread*", async (route) => { const answer = await route.fetch(); await new Promise((done) => setTimeout(done, 1000)); await route.fulfill({ response: answer }); });
  // Watched from inside the page, at every frame: how many frames showed her words in her thread, and how many did not, once they had first shown.
  await page.evaluate((w) => {
    const seen = { with: 0, without: 0 };
    (window as any).__seen = seen;
    const look = () => { const there = [...document.querySelectorAll("#thread li.elle")].some((li) => li.textContent!.includes(w)); if (there) seen.with += 1; else if (seen.with) seen.without += 1; requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, words);
  await script([say(`A made-up reply ${run}.`)]);
  await page.fill("#text", words);
  // A read is on its way as she sends (her return to the page starts one): it will be drawn AFTER her message is stored, and does not hold it.
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  const seen = await page.evaluate(() => (window as any).__seen as { with: number; without: number });
  expect(seen.with).toBeGreaterThan(30); // more than half a second of frames with her words…
  expect(seen.without).toBe(0); // …and not one frame without them
  await expect(page.locator("#thread li.elle").filter({ hasText: words })).toHaveCount(1); // once, as her stored message
});

test("a message of hers with nothing after it is a wait (v2.105): a page that was told of no turn — a reload, a second device — draws the waiting and keeps reading until the chat's line arrives", async ({ page }) => {
  test.setTimeout(60_000);
  const run = Date.now();
  const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const send = (text: string, more: boolean) => page.request.post(`${ME}api/message`, { headers: { origin: new URL(page.url()).origin }, data: { id: id(), text, photo_ids: [], ...(more ? { more: true } : {}) } });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Her message is stored by another device, and no turn runs yet: this page is told of nothing.
  await script([]);
  expect((await send(`made-up words from elsewhere ${run}`, true)).ok()).toBe(true);
  const reads: number[] = [];
  page.on("request", (r) => { if (/\/api\/thread/.test(r.url())) reads.push(Date.now()); });
  await page.reload();
  await expect(page.locator("#thread li.elle").filter({ hasText: `made-up words from elsewhere ${run}` })).toHaveCount(1);
  await expect(page.locator("#wait")).toBeVisible(); // the waiting, under her message
  await expect.poll(() => reads.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3); // it keeps reading, by itself
  // The answer comes — its turn opened by that other device: this page shows it with nothing done here.
  await script([say(`A made-up reply from elsewhere ${run}.`)]);
  expect((await send(`made-up last words from elsewhere ${run}`, false)).ok()).toBe(true);
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply from elsewhere ${run}.` })).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator("#wait")).toHaveCount(0);
});
