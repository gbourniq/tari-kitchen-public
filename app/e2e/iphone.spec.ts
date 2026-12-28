// Her page on an iPhone (design/decisions.md): no « Parler » — her voice there is the keyboard's own
// microphone. The other tests present an Android phone, where the microphone is drawn; these present an iPhone, a
// real Mac, and an iPad that says it is a Mac. Chromium at an iPhone's size: not an iPhone.

import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { WELCOME_WITH_MIC, WORDS } from "../src/words.ts";
import { STUB, plain, whole } from "./fixtures.mjs";

const ME = "/cuisine/";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Safari/605.1.15";
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
/** The phone has a speech service: every recogniser the page makes is counted — on an iPhone it must make none. */
const SERVICE = () => {
  const made: unknown[] = [];
  (window as any).__recognisers = made;
  (window as any).webkitSpeechRecognition = class { constructor() { made.push(this); } start() {} stop() {} abort() {} };
};
const events = (page: Page) => {
  const seen: { kind: string; data: Record<string, unknown> }[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/event")) seen.push(JSON.parse(r.postData() ?? "{}")); });
  return seen;
};
const reads = (page: Page) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/api\/thread\?/.test(r.url())) asked.push(new URL(r.url()).search); });
  return asked;
};

test.describe("an iPhone", () => {
  test.use({ userAgent: devices["iPhone 15"].userAgent, viewport: { width: 375, height: 812 } });

  test("no « Parler » in her box at 375 px: « Photo », her box, « Envoyer »; her page tells the site no microphone is drawn, so the welcome is the keyboard's wording; nothing listens", async ({ page }) => {
    await page.addInitScript(SERVICE);
    const seen = events(page), asked = reads(page);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#mic")).toBeHidden();
    for (const part of ["#photo-btn", "#text", "#send"]) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["box.hint"]);
    // The row of her box holds two things, side by side, nothing wider than the screen.
    expect(await page.evaluate(() => {
      const shown = [...document.querySelectorAll("#box .band-row button, #box .band-row label")].filter((n) => (n as HTMLElement).offsetParent !== null).map((n) => n.id);
      return { shown, fits: document.documentElement.scrollWidth <= innerWidth };
    })).toEqual({ shown: ["photo-btn", "send"], fits: true });
    // What the site is told: no microphone drawn — it is what chooses the welcome's wording at the first read — and the device's own record says so.
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((q) => q.startsWith("?micro=0&part=1"))).toBe(true);
    await expect.poll(() => seen.filter((e) => e.kind === "appareil").length).toBeGreaterThan(0);
    expect(seen.find((e) => e.kind === "appareil")!.data).toMatchObject({ mic: false });
    expect(await page.evaluate(() => (window as any).__recognisers.length)).toBe(0);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    // (A picture for the look's gate, only when asked for: TARI_KEEP_SHOT names where it goes.)
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: process.env.TARI_KEEP_SHOT });
  });

  test("the row with two buttons is the design's own for a phone with no speech service — the same widths, the same space between; and her box rises above the keyboard with its row under it", async ({ page }) => {
    const row = () => page.evaluate(() => {
      const r = (id: string) => { const b = document.getElementById(id)!.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const [photo, send] = [r("photo-btn"), r("send")];
      return { photo, send, gap: send[0]! - (photo[0]! + photo[2]!), sameLine: Math.abs(photo[1]! - send[1]!) <= 1, tall: Math.min(photo[3]!, send[3]!) >= 48,
        inside: photo[0]! >= 0 && send[0]! + send[2]! <= innerWidth, micShown: (document.getElementById("mic") as HTMLElement).offsetParent !== null };
    });
    // This iPhone, which HAS a speech service the page does not offer…
    await page.addInitScript(SERVICE);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    const here = await row();
    expect({ mic: here.micShown, sameLine: here.sameLine, tall: here.tall, inside: here.inside, apart: here.gap > 0 }, JSON.stringify(here)).toEqual({ mic: false, sameLine: true, tall: true, inside: true, apart: true });
    // …and a phone with no speech service at all — the branch the design already had: the same row, to the pixel.
    await page.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true }); Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true }); });
    await page.reload();
    await expect(page.locator("#thread li").first()).toBeVisible();
    expect(await row()).toEqual(here);
    // The keyboard open (the visible area 300 px shorter): her box sits above it, « Photo » and « Envoyer » under her words, all in view.
    await page.locator("#text").focus();
    await page.evaluate(() => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, "height", { value: window.innerHeight - 300, configurable: true });
      vv.dispatchEvent(new Event("resize"));
    });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--kb"))).toBe("300px");
    expect(await page.evaluate(() => {
      const box = document.getElementById("box")!.getBoundingClientRect(), text = document.getElementById("text")!.getBoundingClientRect();
      const under = ["photo-btn", "send"].map((id) => document.getElementById(id)!.getBoundingClientRect());
      return [Math.round(innerHeight - box.bottom), under.every((b) => b.top >= text.bottom - 1 && b.bottom <= innerHeight - 300), text.top >= 0];
    })).toEqual([300, true, true]);
  });

  test("how to speak stands above her box (v2.160 A): at rest, gone with her first word (v2.188) and under a notice, back after; on a small screen with the keyboard up, five lines of hers where they fit (v2.188: three until then), fewer where they do not", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(SERVICE);
    await page.goto(ME);
    const line = page.locator("#speak"), text = page.locator("#text");
    await expect(line).toHaveText(WORDS["box.speak"]);
    await expect(line).toBeInViewport({ ratio: 1 });
    await expect(text).toHaveAttribute("aria-describedby", "speak");
    await expect(text).toHaveAttribute("placeholder", WORDS["box.hint"]);
    await text.fill("made-up\none\ntwo\nthree\nfour\nfive");
    await expect(line).toBeHidden();
    await expect(text).not.toHaveAttribute("aria-describedby", "speak");
    const tall = () => text.evaluate((n) => Math.round(n.getBoundingClientRect().height));
    const five = await tall();
    await text.focus();
    const seen = (height: number) => page.evaluate((height) => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, "height", { value: height, configurable: true });
      vv.dispatchEvent(new Event("resize"));
    }, height);
    await seen(667 - 260);
    await expect.poll(tall).toBe(five);
    await seen(250);
    await expect.poll(tall).toBeLessThan(five - 30);
    await text.fill("");
    await expect(line).toBeVisible();
    await expect(text).toHaveAttribute("aria-describedby", "speak");
    await page.setInputFiles("#photo", Array.from({ length: 6 }, (_, i) => ({ name: `made-up-${i}.txt`, mimeType: "image/jpeg", buffer: Buffer.from("made-up") })));
    await expect(page.locator("#note")).toBeVisible();
    await expect(line).toBeHidden();
    await expect(text).not.toHaveAttribute("aria-describedby", "speak");
  });

  test("a card's quiet line puts the cursor in her box, inside the touch — it starts no listening", async ({ page }) => {
    await page.addInitScript(SERVICE);
    await script([
      body([{ type: "tool_use", id: "toolu_gap", name: "save_draft", input: { recipe_id: null, title: "Made-up with a quiet line, on an iPhone", category: null, serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: null, tip: null, story: null, photos: null, later: null, remove: [] } }], "tool_use"),
      body([{ type: "text", text: "A made-up reply that asks nothing, on an iPhone." }], "end_turn"),
    ]);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await page.fill("#text", "made-up: a recipe with gaps, from an iPhone");
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply that asks nothing, on an iPhone." })).toHaveCount(1, { timeout: 25_000 });
    await page.reload(); // the line is quiet until she next opens her section
    const quiet = page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: "Made-up with a quiet line, on an iPhone" }) }).last().locator("button.rc-gap");
    await expect(quiet).toBeVisible();
    // No microphone's mark on the line where no « Parler » is drawn; its words start at the line's own left edge, and it is as tall to touch as it was.
    expect(await quiet.evaluate((b) => { const words = b.querySelector("span")!.getBoundingClientRect(), box = b.getBoundingClientRect(); return [b.querySelectorAll("svg").length, Math.round(words.left - box.left - parseFloat(getComputedStyle(b).paddingLeft)), Math.round(box.height) >= 48]; })).toEqual([0, 0, true]);
    await page.locator("#text").blur();
    // In the touch itself: read in the same task as the click.
    expect(await quiet.evaluate((b: HTMLButtonElement) => { b.click(); return document.activeElement === document.getElementById("text"); })).toBe(true);
    expect(await page.evaluate(() => (window as any).__recognisers.length)).toBe(0);
    await expect(page.locator("#mic")).toBeHidden();
    await expect(page.locator("#note")).toBeHidden();
  });
});

test.describe("a computer with no speech service", () => {
  test.use({ userAgent: MAC, viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
  test("is told of no keyboard's microphone", async ({ page }) => {
    await page.addInitScript(() => { for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, name, { value: undefined, configurable: true }); });
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#mic")).toBeHidden();
    await expect(page.locator("#speak")).toBeHidden();
  });
});

test.describe("a real Mac, and an iPad that says it is one", () => {
  test.use({ userAgent: MAC, viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });

  test("a Mac with no touch screen draws « Parler », as before; the same agent with a touch screen is an iPad: none", async ({ page }) => {
    await page.addInitScript(SERVICE);
    const asked = reads(page);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#mic")).toBeVisible();
    await expect(page.locator("#speak")).toBeHidden(); // no words on speaking where « Parler » is drawn
    await expect(page.locator("#text")).not.toHaveAttribute("aria-describedby", "speak");
    expect(asked.every((q) => q.startsWith("?micro=1&part=1"))).toBe(true);
    // The iPad that presents itself as a Mac: known by its touch screen.
    await page.addInitScript(() => Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 }));
    const again: string[] = [];
    page.on("request", (r) => { if (/\/api\/thread\?/.test(r.url())) again.push(new URL(r.url()).search); });
    await page.reload();
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#mic")).toBeHidden();
    expect(again.length).toBeGreaterThan(0);
    expect(again.every((q) => q.startsWith("?micro=0&part=1"))).toBe(true);
  });
});

test.describe("her published card on an iPhone, 375 px (design/decisions.md, v2.101)", () => {
  test.use({ userAgent: devices["iPhone 15"].userAgent, viewport: { width: 375, height: 812 } });
  test("two buttons, one under the other (v2.168 D) — « Voir sur ton site », « Corriger » — inside the card, 48 px tall, and no « Partager »", async ({ page }) => {
    const run = Date.now();
    const input = { recipe_id: null, title: `Made-up gratin ${run}`, category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [] };
    await script([body([{ type: "tool_use", id: "toolu_iphone", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply ${run}.` }], "end_turn")]);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await page.fill("#text", `made-up words ${run}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply ${run}.`, { timeout: 25_000 });
    await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
    const card = page.locator("#thread li.card").last();
    await expect(card.getByRole("link", { name: WORDS["btn.see"] })).toBeVisible();
    expect(await card.evaluate((li) => {
      const acts = li.querySelector(".rc-acts")!, [see, correct] = [...acts.querySelectorAll(":scope > .btn")].map((b) => b.getBoundingClientRect()), box = li.getBoundingClientRect();
      return { names: [...acts.querySelectorAll(":scope > .btn")].map((b) => b.textContent), row: Math.abs(see!.left - correct!.left) < 1, apart: correct!.top >= see!.bottom,
        inside: see!.left >= box.left && correct!.right <= box.right && correct!.right <= innerWidth, tall: Math.round(Math.min(see!.height, correct!.height)) >= 48 };
    })).toEqual({ names: [WORDS["btn.see"], WORDS["btn.correct"]], row: true, apart: true, inside: true, tall: true });
    await expect(card).not.toContainText(WORDS["fam.share"]);
  });
});

test.describe("the welcome's third line follows the device that reads (v2.106, row 13)", () => {
  const wordings = { mic: WELCOME_WITH_MIC, keys: WORDS["welcome.3"] };
  /** Her thread as the site gives it, its welcome's third line stored in one of the two wordings — by whichever device opened first. */
  const stored = (page: Page, text: string) => page.route("**/cuisine/api/thread*", async (route) => {
    const answer = await route.fetch({ url: whole(route.request().url()) }), j = (await answer.json()) as { messages: { fixed_id: string | null; text: string }[] };
    // A thread first read by an iPhone holds no `welcome.3`: one is then put where it stood, in the answer alone.
    const messages = j.messages.some((m) => m.fixed_id === "welcome.3") ? j.messages.map((m) => (m.fixed_id === "welcome.3" ? { ...m, text } : m))
      : j.messages.flatMap((m) => (m.fixed_id === "welcome.4" ? [m, { ...m, id: "3".repeat(32), fixed_id: "welcome.3", text }] : [m]));
    expect(messages.some((m) => m.fixed_id === "welcome.3")).toBe(true);
    return route.fulfill({ response: answer, json: { ...j, messages } });
  });
  const read = async (page: Page) => (await page.locator("#thread li.chat").allTextContents()).map(plain);
  for (const [device, agent, reads, other] of [["an iPhone", devices["iPhone 15"].userAgent, "keys", "mic"], ["a Mac", MAC, "mic", "keys"]] as const) {
    test(`${device}: whichever wording is stored, it reads its own`, async ({ browser, baseURL, storageState }) => {
      const context = await browser.newContext({ userAgent: agent, viewport: { width: 393, height: 812 }, hasTouch: device === "an iPhone", storageState, baseURL });
      const page = await context.newPage();
      await page.addInitScript(SERVICE);
      for (const which of ["mic", "keys"] as const) {
        await page.unroute("**/cuisine/api/thread*");
        await stored(page, wordings[which]);
        await page.goto(ME);
        await expect(page.locator("#thread li").first()).toBeVisible();
        const lines = await read(page);
        expect([which, lines.includes(wordings[reads]), lines.includes(wordings[other])]).toEqual([which, true, false]);
      }
      await context.close();
    });
  }
});
