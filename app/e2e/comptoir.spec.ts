// Her chat in the living home's clothes (design/decisions.md), as a browser draws it, against
// the run's second local Worker: the demo's one setting on, so the dress is worn. Her thread is a made-up one, answered
// here: a card in each of its states, a photo being read, her first opening. Held: ONE LIT BUTTON at most, and which, and
// nothing that moves when it lights; her words, « Envoyer » and the question in view at three sizes of phone, with the
// largest letters and the keyboard up; the last thing drawn clear of the curve; the cook, who leaves at her first touch;
// every photo of hers on her card, whose shape stays when its window comes; nothing that moves under reduced motion; the
// colours of a page printed as before. Chromium: not an iPhone.

import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { THEME_COLOURS } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { DEMO_ORIGIN, plain } from "./fixtures.mjs";

test.use({ baseURL: DEMO_ORIGIN, userAgent: devices["iPhone 15"].userAgent });

const ME = "/cuisine/", RED = "rgb(181, 51, 31)", AT = "2026-01-01T00:00:00.000Z";
const id = (n: number) => String(n).padStart(32, "0");
const rgb = (hex: string) => `rgb(${hex.slice(1).match(/../g)!.map((h) => parseInt(h, 16)).join(", ")})`;
const ROUND = "--x:0.25;--y:0;--w:0.5;--h:1;--a:1;--r:50%", WHOLE = "--x:0;--y:0;--w:1;--h:1;--a:2;--r:18px";
const dish = (n: number, frame = ROUND) => ({ id: id(n), kind: "plat", width: 1000, height: 500, frame });
const paper = (n: number) => ({ id: id(n), kind: "recette papier", width: 600, height: 800 });

type Made = { messages?: object[]; cards?: Record<string, unknown>[]; turn?: string | null; corrects?: object };
const message = (n: number, who: "elle" | "chat", text: string, over: object = {}) => ({ id: id(n), who, text, fixed_id: null, photos: [], shapes: [], unreadable: 0, retry: null, turn: who === "chat" ? id(900 + n) : null, at: AT, ...over });
/** A made-up card, a draft unless told otherwise. */
const card = (n: number, over: object = {}) => ({
  id: id(n), kind: "recette", state: "ouverte", recipe: id(n + 500), version: 1, turn: id(902), at: AT, line: "draft", done_at: null, version_at: AT, slug: null, gap: null, doubt: null,
  title: `Tarte inventée ${n}`, category: "Desserts", serves: "4", time: "45 min", ingredients: [{ text: "200 g de farine inventée", unsure: false }, { text: "2 oeufs inventés", unsure: false }], steps: ["Mélanger.", "Cuire."], tip: "", story: "", photos: [dish(80)], ground: "rose", ...over,
});
const TALK = [message(1, "elle", "Des mots inventés."), message(2, "chat", "Voici ce que j'ai noté.")];
const WELCOME = [1, 4, 2].map((n) => message(n, "chat", WORDS[`welcome.${n}` as "welcome.1"], { fixed_id: `welcome.${n}`, turn: null }));

/** Her page with a thread of ours: read again, it is whatever `made` holds then. */
async function open(page: Page, made: Made, body: (html: string) => string = (html) => html) {
  await page.route("**/cuisine/api/thread*", (route) => route.fulfill({ json: { now: new Date().toISOString(), messages: TALK, older: false, cards: [], looks: [], turn: null, todo: [], avis: null, corrects: {}, recalls: {}, wishes: 0, ...made } }));
  await page.route("**/cuisine/api/turn/*", (route) => route.fulfill({ json: { id: "made-up", status: "en cours" } }));
  await page.route("**/cuisine/api/event", (route) => route.fulfill({ json: {} }));
  await page.route("**/cuisine/photo/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="500"><rect width="1000" height="500" fill="#784"/><circle cx="500" cy="250" r="250" fill="#fff"/></svg>` }));
  if (body("") !== "" || body !== undefined) await page.route((url) => url.pathname === ME, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: body(await answer.text()) }); });
  await page.goto(ME);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await expect(page.locator("#thread > li").first()).toBeAttached();
}
const sized = (size: string) => (html: string) => html.replace(/\bsize-(normal|grand|tres-grand)\b(?=[^<>]*">)/, `size-${size}`);
/** What is lit on the page: a control whose ground is the lit one. */
const lit = async (page: Page, colour = RED) => (await page.evaluate((red) => [...document.querySelectorAll("button, a, label")].filter((n) => (n as HTMLElement).offsetParent !== null && getComputedStyle(n).backgroundColor === red).map((n) => n.textContent!.trim()), colour)).map(plain);
/** …once its colours have changed, which takes 0.15 s. */
const lights = (page: Page, wanted: string[], colour?: string) => expect.poll(() => lit(page, colour)).toEqual(wanted);
const keyboard = (page: Page) => page.evaluate(() => {
  const vv = window.visualViewport!, up = Math.min(300, Math.round(innerHeight * .42));
  Object.defineProperty(vv, "height", { value: innerHeight - up, configurable: true });
  vv.dispatchEvent(new Event("resize"));
});

const SAY = WORDS["doubt.say.any"], ONLINE = { state: "faite", line: "published", slug: "tarte-inventee", done_at: AT };
const DOUBT = { doubt: { at: 0, of: null }, ingredients: [{ text: "200 g de farine inventée", unsure: true }] };
const STATES: [string, Record<string, unknown>[], string[]][] = [
  ["no card", [], []],
  ["a draft", [card(10)], [WORDS["btn.publish"]]],
  ["a draft with a figure to check", [card(10, DOUBT)], [SAY]],
  ["a change waiting", [card(10, { line: "pending", slug: "tarte-inventee" })], [WORDS["btn.publish"]]],
  ["on her site, published before today", [card(10, ONLINE)], []],
  ["two drafts: the last alone", [card(10), card(11)], [WORDS["btn.publish"]]],
  ["two drafts, each with a figure to check", [card(10, DOUBT), card(11, DOUBT)], [SAY]],
  ["a draft, then one that is replaced", [card(10), card(11, { state: "remplacée", line: "replaced" })], []],
  ["a withdrawal to answer, after a draft: only a recipe's are lit", [card(10), card(11, { kind: "retrait", line: "open" })], []],
  ["a draft with a figure to check in a step (v2.198 B)", [card(10, { doubtStep: 0, steps: ["Cuire 35 minutes (à vérifier)."] })], [WORDS["doubt.say.step"]]],
  ["a recipe put back at an earlier opening (v2.198 D)", [card(11, { ...ONLINE, kind: "remise", line: "restored" })], []],
  ["a withdrawal done", [card(11, { kind: "retrait", state: "faite", line: "withdrawn" })], []],
];

for (const [name, cards, wanted] of STATES) {
  test(`one lit button at most — ${name}: ${wanted[0] ? `« ${plain(wanted[0])} »` : "none"}; and « Envoyer » alone once her box holds something`, async ({ page }) => {
    await open(page, { cards });
    await lights(page, wanted.map(plain));
    // Every other of the card is there, cream, and can be touched.
    for (const b of await page.locator("#thread .rc-acts .btn").all()) await expect(b).toBeEnabled();
    // Nothing moves when it lights: her words, the row and the box's foot are where they were. Its top comes down as how to speak leaves.
    const at = () => page.evaluate(() => ["#text", ".band-row", "#send", ".boxcard"].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [s === ".boxcard" ? 0 : r.top, r.bottom]; })), before = await at();
    await page.fill("#text", "Des mots inventés.");
    await lights(page, [WORDS["box.send"]]);
    expect(await at()).toEqual(before);
    await page.fill("#text", "");
    await lights(page, wanted.map(plain));
    // A photo on its way: « Envoyer » cannot be touched yet and is not lit, so the card's stays the one that is.
    await page.route("**/cuisine/api/photo/*", () => { /* never answered */ });
    await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    await expect(page.locator("#tray li")).toHaveCount(1);
    await lights(page, await page.locator("#send").evaluate((s) => s.classList.contains("ready")) ? [WORDS["box.send"]] : wanted.map(plain));
  });
}

for (const still of [false, true]) {
  test(`the dish of « Bravo ! » is set down once, in half a second${still ? " — not at all where she has asked for stillness" : ""}: nothing else moves, and her thread drawn again does not play it again`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: still ? "reduce" : "no-preference" });
    // Every movement asked for, as asked; and, frame by frame from the block's arrival, the dish's size to the eye and where all the rest stands.
    await page.addInitScript(() => {
      const w = window as unknown as { asked: object[]; frames: [number, string][] }, animate = Element.prototype.animate;
      w.asked = []; w.frames = [];
      Element.prototype.animate = function (...a) { w.asked.push([this.className, a[0], (a[1] as KeyframeAnimationOptions).duration]); return animate.apply(this, a); };
      const from = () => { const b = document.querySelector("#thread .bravo"); if (b && w.frames.length < 60) { const p = b.querySelector(".plat") as HTMLElement;
        w.frames.push([p.getBoundingClientRect().width / p.offsetWidth, JSON.stringify([b, ...b.querySelectorAll("p"), ...document.querySelectorAll("#thread .rc-acts .btn, #thread .rc-haut")].map((n) => { const r = n.getBoundingClientRect(); return [r.top, r.left, r.width, r.height].map(Math.round); }))]); } requestAnimationFrame(from); };
      requestAnimationFrame(from);
    });
    const photos = [dish(80)], made: Made = { cards: [card(10, { photos })] };
    await open(page, made);
    await page.route("**/cuisine/api/card/*/publish", (route) => { made.cards = [card(10, { ...ONLINE, photos, done_at: new Date().toISOString() })]; return route.fulfill({ json: { tapped: "done" } }); });
    await page.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
    await expect(page.locator("#thread .bravo")).toBeVisible();
    const told = () => page.evaluate(() => { const w = window as unknown as { asked: object[]; frames: [number, string][] }; return { asked: w.asked, frames: w.frames }; });
    await expect.poll(async () => (await told()).frames.length).toBe(60);
    const { asked, frames } = await told(), sizes = frames.map(([s]) => s);
    if (still) expect([asked, Math.min(...sizes)]).toEqual([[], 1]);
    else {
      expect(asked[0]).toEqual(["plat", [{ transform: "scale(.8)" }, { transform: "none" }], 500]);
      expect([sizes[0]! < 0.95, sizes[0]! >= 0.79, sizes.at(-1)]).toEqual([true, true, 1]);
      expect(sizes.every((s, i) => !i || s >= sizes[i - 1]! - 0.001), JSON.stringify(sizes)).toBe(true); // it only grows, whatever is drawn meanwhile
    }
    expect(new Set(frames.map(([, rest]) => rest)).size).toBe(1);
    // Her thread read and drawn again, the card made anew: the dish is down.
    made.cards = [card(10, { ...ONLINE, photos, time: "50 min" })];
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await expect(page.locator("#thread li.card").last().locator(".rc-facts")).toContainText("50 min");
    await expect(page.locator("#thread .bravo .plat")).toHaveCount(1);
    expect((await told()).asked).toHaveLength(asked.length);
  });
}

for (const [width, height, size] of [[390, 844, "normal"], [375, 667, "tres-grand"], [320, 568, "normal"], [320, 568, "tres-grand"]] as const) {
  test(`just published (v2.185 B), ${width} × ${height}, text ${size}: the dish and « Bravo ! C'est sur ton site. » where the line was, « Voir sur ton site » lit under it and in view with it, nothing cut; the top of the card keeps its plate; no dish, the words alone; at the next opening, the line of today`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let photos: object[] = [dish(80), paper(81)];
    const made: Made = { cards: [card(10, { photos })] };
    await open(page, made, sized(size));
    const last = page.locator("#thread li.card").last(), block = last.locator(".bravo"), top = () => last.locator(".rc-haut .plat").evaluate((s) => (s as HTMLElement).offsetHeight);
    const plate = await top();
    // As on live, without the demo's strip at the top; at the thread's end, where « Publier » is.
    await page.evaluate(() => { document.getElementById("demo-band")?.remove(); const s = document.getElementById("scroller")!; s.scrollTop = s.scrollHeight; });
    await page.route("**/cuisine/api/card/*/publish", (route) => { made.cards = [card(10, { ...ONLINE, photos, done_at: new Date().toISOString() })]; return route.fulfill({ json: { tapped: "done" } }); });
    await page.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
    await expect(block.locator("p")).toHaveCount(2);
    expect((await block.locator("p").allTextContents()).map(plain)).toEqual([WORDS["publish.bravo"], WORDS["publish.on"]]);
    await expect(last).not.toContainText("Sur ton site depuis le");
    await expect(last.locator(".mascot-published")).toHaveCount(0);
    await lights(page, [WORDS["btn.see"]]);
    expect(await top()).toBe(plate);
    const small = width === 320 && size === "tres-grand";
    await block.evaluate((b) => Promise.all(b.getAnimations({ subtree: true }).map((a) => a.finished))); // the dish is down
    const seen = await block.evaluate((b) => {
      const r = b.getBoundingClientRect(), see = b.parentElement!.querySelector(".rc-acts .btn.main")!.getBoundingClientRect(), plat = b.querySelector(".plat")?.getBoundingClientRect(), view = document.getElementById("scroller")!.getBoundingClientRect(), img = b.querySelector("img");
      const words = [...b.querySelectorAll("p")].map((p) => { const range = document.createRange(); range.selectNodeContents(p); return range.getBoundingClientRect(); });
      return { tall: r.height, gap: Math.round(see.top - r.bottom), wide: Math.round(r.width) === Math.round(see.width), fits: see.bottom - r.top <= view.height, inView: r.top >= view.top && see.bottom <= view.bottom,
        whole: words.every((w) => w.right <= r.right - 15 && w.bottom <= r.bottom), apart: !plat || words.every((w) => w.left >= plat.right + 10), dish: plat && [plat.width <= 130.5, Math.round(plat.height)], heard: img && [img.getAttribute("alt"), img.getAttribute("aria-hidden")] };
    });
    // At the thread's end 206 px stand under the lit button. In view from there on a screen of today: nothing moves. On a low
    // one the block's top is put 8 px under the bar — not where « Aller en bas » would then stand on the button.
    expect(seen).toMatchObject({ gap: 14, wide: true, fits: true, inView: !small, whole: true, apart: true, heard: ["", "true"] });
    const at = () => block.evaluate((b) => { const s = document.getElementById("scroller")!; return { under: Math.round(b.getBoundingClientRect().top - s.getBoundingClientRect().top), end: s.scrollHeight - s.scrollTop - s.clientHeight <= 1 }; });
    const moved = height !== 844 && !small, stood = await at();
    expect(stood.end).toBe(!moved);
    if (moved) expect(stood.under).toBe(8);
    expect(seen.tall).toBeGreaterThanOrEqual(small ? 104 : 136);
    expect(seen.dish![0]).toBe(true);
    if (width >= 375 && size === "normal") expect(seen.dish![1]).toBe(96);
    else expect(seen.dish![1]).toBeLessThanOrEqual(small ? 72 : 96); // the dish gives way to the words
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/bravo-${width}-${size}.png` });
    // Read again: the block stays. Then without a dish, a page of paper alone.
    photos = [paper(81)];
    made.cards = [card(10, { ...ONLINE, photos, time: "50 min" })];
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await expect(last.locator(".rc-facts")).toContainText("50 min");
    await expect(block.locator("p")).toHaveCount(2);
    await expect(block.locator(".plat, img")).toHaveCount(0);
    expect(await at()).toEqual({ under: moved ? 8 : expect.any(Number), end: !moved }); // she stays where she was put, or at the end
    // A newer card after it: the line of today, here too.
    made.cards = [card(10, { ...ONLINE, photos }), card(11)];
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await expect(page.locator("#thread li.card")).toHaveCount(2);
    await expect(page.locator(".bravo")).toHaveCount(0);
    made.cards = [card(10, { ...ONLINE, photos })];
    await page.reload();
    await expect(last.locator(".rc-state")).toContainText("Sur ton site depuis le");
    await expect(page.locator(".bravo")).toHaveCount(0);
  });
}

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`an older draft published, ${width} × ${height} (v2.191 D): « Bravo ! » on that card, « Voir sur ton site » the one lit button and in view, the draft under it outlined and still hers to publish; a newer card, and the line of today is back, the newest « Publier » lit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const made: Made = { cards: [card(10), card(11)] };
    await open(page, made);
    await page.evaluate(() => { document.getElementById("demo-band")?.remove(); });
    await page.route("**/cuisine/api/card/*/publish", (route) => { made.cards = [card(10, { ...ONLINE, done_at: new Date().toISOString() }), card(11)]; return route.fulfill({ json: { tapped: "done" } }); });
    const older = page.locator(`#thread li[data-card="${id(10)}"]`), last = page.locator(`#thread li[data-card="${id(11)}"]`), publish = { name: WORDS["btn.publish"], exact: true } as const;
    await lights(page, [WORDS["btn.publish"]]);
    // Her finger is on the older card's « Publier », just over her box: the block that comes would push the next button under it.
    await older.getByRole("button", publish).evaluate((b) => { const s = document.getElementById("scroller")!; s.scrollTop += b.getBoundingClientRect().bottom - s.getBoundingClientRect().bottom + 30; });
    await page.waitForTimeout(200); // the scroll's own event has been heard
    await older.getByRole("button", publish).click();
    await expect(older.locator(".bravo p")).toHaveCount(2);
    await expect(last.locator(".bravo")).toHaveCount(0);
    await lights(page, [WORDS["btn.see"]]);
    await expect(last.getByRole("button", publish)).toBeEnabled();
    const seen = () => older.locator(".bravo").evaluate((b) => {
      const v = document.getElementById("scroller")!.getBoundingClientRect(), see = b.parentElement!.querySelector(".rc-acts .btn.main")!.getBoundingClientRect();
      return { top: b.getBoundingClientRect().top >= v.top, see: see.top >= v.top && see.bottom <= v.bottom - 27 };
    });
    expect(await seen()).toEqual({ top: height > 568, see: true }); // 320 × 568 has no room for both: the button
    // Read again: nothing moves, the block stays.
    const at = await page.locator("#scroller").evaluate((s) => s.scrollTop);
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await page.waitForTimeout(200);
    expect(await page.locator("#scroller").evaluate((s) => s.scrollTop)).toBe(at);
    await expect(older.locator(".bravo")).toHaveCount(1);
    // Words in her box: « Envoyer » alone is lit, as everywhere.
    await page.fill("#text", "Des mots inventés.");
    await lights(page, [WORDS["box.send"]]);
    await page.fill("#text", "");
    // A newer card comes: it is what she looks at.
    made.cards = [card(10, ONLINE), card(11), card(12)];
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await expect(page.locator("#thread li.card")).toHaveCount(3);
    await expect(page.locator(".bravo")).toHaveCount(0);
    await expect(older.locator(".rc-state")).toContainText("Sur ton site depuis le");
    await lights(page, [WORDS["btn.publish"]]);
  });
}

for (const next of ["a new reply", "a message of hers"]) {
  test(`« Bravo ! » brought in view on a low screen (v2.185 B): ${next} after it behaves as from the thread's end`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const made: Made = { messages: TALK, cards: [card(10)] };
    await open(page, made);
    await page.evaluate(() => { document.getElementById("demo-band")?.remove(); const s = document.getElementById("scroller")!; s.scrollTop = s.scrollHeight; });
    await page.route("**/cuisine/api/card/*/publish", (route) => { made.cards = [card(10, { ...ONLINE, done_at: new Date().toISOString() })]; return route.fulfill({ json: { tapped: "done" } }); });
    await page.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
    const under = (of: string) => page.locator(of).last().evaluate((n) => Math.round(n.getBoundingClientRect().top - document.getElementById("scroller")!.getBoundingClientRect().top));
    await expect.poll(() => under("#thread .bravo").catch(() => null)).toBe(8);
    if (next === "a new reply") {
      made.messages = [...TALK, message(3, "chat", Array(40).fill("Une réponse inventée, assez longue.").join(" "), { at: new Date().toISOString() })];
      await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
      await expect(page.locator("#thread li.chat").last()).toContainText("assez longue");
      await expect.poll(() => under("#thread li.chat")).toBe(12); // read from its first line
    } else {
      await page.route("**/cuisine/api/message", (route) => { made.messages = [...TALK, message(3, "elle", "Un mot inventé.", { at: new Date().toISOString() })]; made.turn = id(903); return route.fulfill({ json: { turn: id(903) } }); });
      await page.fill("#text", "Un mot inventé.");
      await page.click("#send");
      await expect(page.locator("#thread li.elle").last()).toContainText("Un mot inventé.");
      await expect.poll(() => page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight <= 1; })).toBe(true);
      return;
    }
    // Moved by her own hand, then read again: her place is kept.
    await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 40; });
    await page.waitForTimeout(200); // the scroll's own event has been heard
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.getElementById("scroller")!.scrollTop)).toBe(40);
  });
}

for (const [width, height] of [[320, 568], [375, 667], [390, 844]] as const) for (const size of ["normal", "tres-grand"]) {
  test(`${width} × ${height}, text ${size}: nothing goes off the side; the thread keeps its height but for the bar's 8 px and the box's line; « Publier » at the very end is clear of the curve; with the keyboard up, the question, her words and « Envoyer » are in view`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const line = message(3, "chat", WORDS["correct.ask"], { fixed_id: "correct.ask", turn: null });
    await open(page, { messages: [...TALK, line], cards: [card(10, { photos: [dish(80), paper(81)], ...DOUBT })], corrects: { [line.id]: { title: "Tarte inventée 10", card: id(10), recipe: id(510) } } }, sized(size));
    const view = () => page.evaluate(() => document.getElementById("scroller")!.clientHeight);
    const both = async (at: string) => {
      const on = await view();
      await page.evaluate(() => { (document.querySelector('link[href*="comptoir"]') as HTMLLinkElement).disabled = true; });
      const off = await view();
      await page.evaluate(() => { (document.querySelector('link[href*="comptoir"]') as HTMLLinkElement).disabled = false; });
      // The bar is 8 px taller and the box's line 2 px thicker in all, 2 more on the smallest screens: v2.181's measures, and nothing else.
      expect(on, `${at}: the thread's height, ${off} without the dress`).toBeGreaterThanOrEqual(off - 12);
    };
    await both("at rest");
    // The 44 px under the last thing drawn are today's; the curve takes the last 24 of them, so its 20 are left at the middle.
    expect(await page.evaluate(() => {
      const view = document.getElementById("scroller")!, band = document.querySelector(".band")!;
      view.scrollTop = view.scrollHeight;
      const last = document.getElementById("thread")!.lastElementChild!.getBoundingClientRect().bottom, curve = band.getBoundingClientRect().top + parseFloat(getComputedStyle(band, "::before").top);
      return [Math.abs(view.getBoundingClientRect().bottom - last - 44) <= 1, curve - last >= 19];
    })).toEqual([true, true]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById("scroller")!.scrollWidth <= document.getElementById("scroller")!.clientWidth)).toBe(true);
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/comptoir-${width}-${size}.png` });
    await page.locator("#text").focus();
    await page.fill("#text", "Des mots inventés, assez longs pour deux lignes de sa case.");
    await keyboard(page);
    await both("the keyboard up");
    // Measured as on live, without the demo's strip at the top. On the smallest phone with the largest letters « Envoyer » is
    // under the keyboard without this dress too: what is in view without it must be with it, and everywhere else all three.
    const seen = (dress: boolean) => page.evaluate((dress) => {
      document.getElementById("demo-band")?.remove();
      (document.querySelector('link[href*="comptoir"]') as HTMLLinkElement).disabled = !dress;
      const vv = window.visualViewport!, foot = vv.height, inside = (sel: string) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return r.top >= 0 && r.bottom <= foot + 1 && r.left >= 0 && r.right <= innerWidth; };
      return { question: inside(".asking-words"), words: inside("#text"), send: inside("#send"), curve: getComputedStyle(document.querySelector(".band")!, "::before").top };
    }, dress);
    const smallest = width === 320 && size === "tres-grand", bare = await seen(false);
    expect(await seen(true)).toEqual({ question: true, words: true, send: smallest ? bare.send : true, curve: "0px" });
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/comptoir-${width}-${size}-clavier.png` });
  });
}

test("her first opening: the page is the counter, the cook's paws on her box and the whole welcome in view with him; he leaves at her first touch and does not come back; the page is the site's cream once she has written", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const made: Made = { messages: WELCOME };
  await open(page, made);
  const frame = () => page.evaluate(() => [document.querySelector('meta[name="theme-color"]')!.getAttribute("content"), getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor]);
  await expect.poll(frame).toEqual(["#f9ae3d", "rgb(249, 174, 61)", "rgb(249, 174, 61)"]);
  // Three lines, and one thing lit, the way to speak: a button to the eye, the label of her box still.
  await expect(page.locator("#thread .them")).toHaveText([WORDS["welcome.1"], WORDS["welcome.4"], WORDS["welcome.2"]].map((w) => new RegExp(`^${w.replace(/[.?!]/g, "\\$&").replace(/ /g, "\\s")}$`)));
  const strip = page.locator("#speak"), pale = rgb("#ffe9c2");
  await lights(page, [WORDS["box.speak"]]);
  expect(await strip.evaluate((s) => { const cs = getComputedStyle(s); return [cs.color, cs.fontWeight, cs.boxShadow, s.getBoundingClientRect().height >= 56]; })).toEqual([rgb("#fff8ec"), "700", "rgb(130, 31, 16) 0px -4px 0px 0px inset", true]);
  await expect(page.locator(".cuisinier")).toHaveCount(1);
  await expect(page.locator(".mascot-welcome")).toHaveCount(0);
  const stands = await page.evaluate(() => {
    const cat = document.querySelector(".cuisinier")!.getBoundingClientRect(), top = document.querySelector(".boxcard")!.getBoundingClientRect().top;
    const last = document.getElementById("thread")!.lastElementChild!.getBoundingClientRect(), bar = document.querySelector(".ebar")!.getBoundingClientRect(), first = document.getElementById("thread")!.firstElementChild!.getBoundingClientRect();
    return { tall: Math.round(cat.height), over: Math.round(cat.bottom - top), right: Math.round(innerWidth - cat.right), clear: last.bottom <= cat.top, whole: first.top >= bar.bottom };
  });
  expect(stands).toEqual({ tall: 120, over: 3, right: 26, clear: true, whole: true });
  await expect(page.locator("#thread li.bonjour .them")).toHaveCSS("font-weight", "900");
  await strip.click();
  await expect(page.locator(".cuisinier")).toHaveCount(0); // the box touched: he goes
  await expect(page.locator("#text")).toBeFocused(); // …the keyboard comes, and the strip is the pale one of everywhere else
  await expect(strip).toHaveCSS("background-color", pale);
  await page.locator("#text").blur();
  await lights(page, [WORDS["box.speak"]]);
  // « Envoyer » lit without the box touched, as when a photo is chosen first: it alone is.
  await page.locator("#send").evaluate((s) => s.classList.add("ready"));
  await lights(page, [WORDS["box.send"]]);
  await expect(strip).toHaveCSS("background-color", pale);
  await page.locator("#send").evaluate((s) => s.classList.remove("ready"));
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect(page.locator(".cuisinier")).toHaveCount(0);
  made.messages = [...WELCOME, message(5, "elle", "Des mots inventés."), message(6, "chat", "Bien noté.")];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect(page.locator("#thread")).toContainText("Bien noté.");
  await expect.poll(frame).toEqual(["#fff5e3", "rgb(255, 245, 227)", "rgb(255, 245, 227)"]); // in 0.4 s
});

// A welcome of four lines kept from before the dress is given to her page as these same three, whatever follows it, its rows
// untouched: test/welcome-kept.test.ts holds the site's answer; here is what the page draws of it.
test("the three lines, then her messages after them (v2.185 A): with nothing of hers, the strip lit; then hers all there in their order, no strip lit, the three lines as they were, and nothing moves when her thread is read again", async ({ page }) => {
  const old = WELCOME, made: Made = { messages: old };
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, made, (html) => html.replace(/ comptoir( premiere)?"/, ' comptoir premiere"'));
  const drawn = async () => (await page.locator("#thread .them, #thread .me").allTextContents()).map(plain), three = [WORDS["welcome.1"], WORDS["welcome.4"], WORDS["welcome.2"]].map(plain);
  expect(await drawn()).toEqual(three);
  await lights(page, [WORDS["box.speak"]]);
  await expect(page.locator(".cuisinier")).toHaveCount(1);
  // Her first message, kept: the three lines stay as they were, to the pixel, and hers follows.
  const tops = () => page.evaluate(() => [...document.querySelectorAll("#thread .them")].slice(0, 3).map((n) => n.getBoundingClientRect().height));
  const before = await tops(), talk = [message(30, "elle", "Un premier mot inventé."), message(31, "chat", "Bien noté."), message(32, "elle", "Un second mot inventé."), message(33, "chat", "Noté aussi.")];
  made.messages = [...old, ...talk];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect(page.locator("#thread .me")).toHaveCount(2);
  expect(await drawn()).toEqual([...three, ...talk.map((m) => plain(m.text))]);
  expect(await tops()).toEqual(before);
  await lights(page, []);
  const at = await page.locator("#scroller").evaluate((s) => s.scrollTop);
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  expect(await page.locator("#scroller").evaluate((s) => s.scrollTop)).toBe(at);
});

test("her first opening where « Parler » is drawn: no strip, « Parler » is lit; on a computer with no speech service, nothing is (v2.185 A)", async ({ browser, storageState }) => {
  for (const service of [true, false]) {
    const context = await browser.newContext({ baseURL: DEMO_ORIGIN, storageState, userAgent: devices["Desktop Chrome"].userAgent, viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }), page = await context.newPage();
    await page.addInitScript((service) => { for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window, name, { value: service ? class { start() {} stop() {} } : undefined, configurable: true }); }, service);
    await open(page, { messages: WELCOME });
    await expect(page.locator("#speak")).toBeHidden();
    await lights(page, service ? [`${WORDS["box.mic"]}${WORDS["box.stop"]}`] : []);
    await context.close();
  }
});

test("how to speak, where it is drawn: the first thing in her box and its label — touched, it opens it; a line of the box takes its place", async ({ page }) => {
  await open(page, {});
  await page.evaluate(() => { document.getElementById("speak")!.hidden = false; }); // whether this browser is told of it is box.spec's
  expect(await page.evaluate(() => { const s = document.getElementById("speak")!, b = document.querySelector(".boxcard")!; return [b.firstElementChild === s, Math.round(s.getBoundingClientRect().width) === Math.round(b.clientWidth)]; })).toEqual([true, true]);
  await page.locator("#speak").click();
  await expect(page.locator("#text")).toBeFocused();
});

test("a low screen, or the largest letters: no cook where the welcome would not be whole with him", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, { messages: WELCOME }, sized("tres-grand"));
  await expect(page.locator(".cuisinier")).toHaveCount(0);
});

test("a photo being read: an empty plate as large as the card's, the three dots in it, the same lines under it; words alone, the dots as they are", async ({ page }) => {
  const made: Made = { messages: [message(1, "elle", "", { photos: [id(80)], shapes: [[1000, 500]], at: new Date().toISOString() })], turn: id(901) };
  await open(page, made);
  await expect(page.locator("#wait.assiette .pill i")).toHaveCount(3);
  await expect(page.locator("#wait .wait-words")).toHaveText(WORDS["wait.photo"]);
  expect(await page.locator("#wait .pill").evaluate((p) => { const r = p.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2]; })).toEqual([116, 116, true]);
  made.messages = [message(1, "elle", "Des mots inventés.", { at: new Date().toISOString() })];
  await page.reload();
  await expect(page.locator("#wait .wait-words")).toHaveText(WORDS["wait.words"]);
  await expect(page.locator("#wait.assiette")).toHaveCount(0);
});

test("a card's photos: the dish in its window, her page of paper behind it, all her other photos in a row; a window that comes later changes no height; no photo, no plate; an older card has its own at the left", async ({ page }) => {
  const made: Made = { cards: [card(10, { photos: [dish(80, WHOLE), paper(81)] })] };
  await open(page, made);
  const last = page.locator("#thread li.card").last();
  expect(await last.locator("img").evaluateAll((all) => all.map((i) => i.getAttribute("aria-label")))).toEqual([WORDS["card.photo.dish"], WORDS["card.photo.paper"]]);
  await expect(last.locator(".rc-public")).toBeVisible();
  const height = () => last.evaluate((li) => Math.round(li.getBoundingClientRect().height)), window = () => last.locator(".vue").first().evaluate((v) => { const r = v.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  const before = await height();
  expect(await window()).toEqual([232, 116]);
  // Seen: the plate, the name, where it is filed, for how many, its state. Heard: today's order, « Voici la recette » first.
  expect(await last.evaluate((li) => [".plat", ".rc-title", ".rc-cat", ".rc-facts", ".rc-tag"].map((s) => li.querySelector(s)!.getBoundingClientRect().top).every((y, i, all) => !i || y > all[i - 1]!))).toBe(true);
  expect(await last.locator(".rc-haut").evaluate((h) => [...h.querySelectorAll(".rc-kicker, .rc-tag, .rc-title, .plat, .rc-cat, .rc-facts")].map((n) => n.className.split(" ")[0]))).toEqual(["rc-kicker", "rc-tag", "rc-title", "plat", "rc-cat", "rc-facts"]);
  made.cards = [card(10, { photos: [dish(80), paper(81)] })];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect.poll(window).toEqual([116, 116]);
  expect(await height()).toBe(before);
  // The leaning page opens large, as today.
  await last.locator(".feuille").click({ position: { x: 8, y: 40 } });
  await expect(page.locator("#viewer")).toHaveAttribute("aria-label", WORDS["card.photo.paper"]);
  await page.keyboard.press("Escape");
  // Three dishes and two pages: the first of each at the top, the three others in a row, each 64 px and opening large; none is lost.
  made.cards = [card(10, { photos: [dish(80), dish(82), paper(81), dish(84), paper(83)] })];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect(last.locator(".rangee > img")).toHaveCount(3);
  expect((await last.locator("img").evaluateAll((all) => all.map((i) => Number((i as HTMLImageElement).src.slice(-2))))).sort()).toEqual([80, 81, 82, 83, 84]);
  expect(await last.locator(".rangee > img").evaluateAll((all) => all.every((i) => i.getAttribute("role") === "button" && i.getBoundingClientRect().height === 64))).toBe(true);
  made.cards = [card(10, { state: "remplacée", line: "replaced" }), card(11, { photos: [] })];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await expect(page.locator("#thread .folded .petit")).toHaveCount(1);
  expect(await page.locator("#thread .folded").evaluate((f) => { const p = f.querySelector(".petit")!.getBoundingClientRect(), t = f.querySelector(".rc-title")!.getBoundingClientRect(); return [Math.round(p.width), Math.round(f.querySelector(".plat")!.getBoundingClientRect().height), p.right <= t.left]; })).toEqual([88, 62, true]);
  await expect(last.locator("img, .plat")).toHaveCount(0);
});

test("the dress never costs her a card: a picture missing, a card it did not expect, an opening that throws — her thread is drawn, the card whole as without the dress, « Publier » works, and each fault is told once with no word of hers", async ({ page }) => {
  // Made-up faults, in what the dress alone reads: one picture of the first card is not found, and the opening cannot tell where it is.
  await page.addInitScript(() => {
    const all = Element.prototype.querySelectorAll, has = DOMTokenList.prototype.contains;
    Element.prototype.querySelectorAll = function (this: Element, sel: string) { const found = all.call(this, sel); return (sel === ".strip > img" && this.textContent!.includes("Tarte inventée 10") ? [...found].slice(1) : found) as NodeListOf<Element>; } as typeof all;
    DOMTokenList.prototype.contains = function (name: string) { if (name === "premiere") throw new TypeError("a made-up fault"); return has.call(this, name); };
  });
  const told: { kind: string; data: object }[] = [], published: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/cuisine/api/event")) { const e = r.postDataJSON(); if (e.kind === "erreur") told.push(e); } });
  const made: Made = { cards: [card(10, { photos: [dish(80), paper(81)] })] };
  await open(page, made);
  const row = page.locator("#thread li.card").last(), stands = async (title: string) => {
    await expect(row.locator(".rc-title")).toHaveText(title);
    await expect(row.locator(".rc-list li")).toHaveCount(2);
    await expect(row.locator(".strip > img")).toHaveCount(2);
    for (const words of [WORDS["btn.publish"], WORDS["btn.correct"]]) await expect(row.getByRole("button", { name: words, exact: true })).toBeVisible();
    await expect(row.locator(".rc-haut, .plat")).toHaveCount(0); // nothing of it moved
  };
  await stands("Tarte inventée 10");
  await expect(page.locator("#thread > li")).toHaveCount(3); // her words, the reply, the card
  // The first card, then one whose ground is no name of a class: two cards the dress gives back, one line for both.
  made.cards = [card(10, { photos: [dish(80), paper(81)] }), card(11, { ground: "deux mots", photos: [dish(82), paper(83)] })];
  await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);
  await stands("Tarte inventée 11");
  await page.route("**/cuisine/api/card/*/publish", (route) => { published.push(new URL(route.request().url()).pathname); made.cards = [card(11, { ...ONLINE, ground: "deux mots", photos: [dish(82), paper(83)] })]; return route.fulfill({ json: { tapped: "done" } }); });
  await row.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(row.getByRole("link", { name: WORDS["btn.see"], exact: true })).toBeVisible();
  expect(published).toEqual([`/cuisine/api/card/${id(11)}/publish`]);
  expect(told.map((e) => e.data).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))).toEqual([{ message: "comptoir card: Error", card: id(10) }, { message: "comptoir opening: TypeError" }]);
});

test("seen by the architect (v2.181 C8): under 360 px the bar is one line, two figures on « Menu » too; the thread fades at its end while « Aller en bas » is shown and only then", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const made: Made = { cards: [card(10, { photos: [dish(80), paper(81)] })] };
  await open(page, made);
  const bar = (n: string) => page.evaluate((n) => { const m = document.getElementById("menu")!; m.querySelector(".waits")?.remove(); if (n) m.insertAdjacentHTML("beforeend", `<span class="waits"><span class="wait-n">${n}</span></span>`); return Math.round(document.querySelector(".hbar")!.getBoundingClientRect().height); }, n);
  for (const n of ["", "4", "12"]) expect(await bar(n), `« ${n} » on « Menu »`).toBe(68);
  const fades = () => page.evaluate(() => [getComputedStyle(document.getElementById("scroller")!).maskImage !== "none", !document.getElementById("to-end")!.hidden]);
  await page.locator("#scroller").evaluate((s) => { s.scrollTop = s.scrollHeight; });
  await expect.poll(fades).toEqual([false, false]);
  await page.locator("#scroller").evaluate((s) => { s.scrollTop = 0; });
  await expect.poll(fades).toEqual([true, true]);
});

test("the four looks she may keep: their grounds, their link on the lit button, and every word readable — so on the five grounds of the headings", async ({ page }) => {
  const heads = ["jaune", "orange", "rouge", "rose", "prune"], cards = heads.map((ground, i) => card(10 + i, { ground, title: `Tarte ${ground}`, ...(i % 2 ? DOUBT : {}) }));
  for (const theme of ["", ...Object.keys(THEME_COLOURS)]) {
    await page.unrouteAll();
    await open(page, { cards }, (html) => (theme ? html.replace(/theme-\w+([^"]*) comptoir(?: premiere)?"/, `theme-${theme}$1 comptoir a-elle"`) : html));
    expect(await lit(page, theme ? rgb(THEME_COLOURS[theme]!.accent) : RED), theme || "as built").toHaveLength(1);
    const wrong = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(wrong.violations.flatMap((v) => v.nodes.map((n) => `${theme}: ${n.html.slice(0, 160)} ${n.any.map((a) => a.message).join(" ")}`))).toEqual([]);
  }
});

test("motion reduced: nothing is animated and a pressed button stays in its place; printed: her page as it is without the dress", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, { cards: [card(10, { photos: [dish(80), paper(81)] })] });
  const b = page.getByRole("button", { name: WORDS["btn.publish"], exact: true }), box = (await b.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  expect(await b.evaluate((n) => [getComputedStyle(n).transform, document.getAnimations().length])).toEqual([expect.stringMatching(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/), 0]);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await page.emulateMedia({ media: "print" });
  const drawn = () => page.evaluate(() => [".band", ".hbar", ".rcard", ".rc-title", ".btn.main", ".me.said"].map((sel) => { const n = document.querySelector(sel)!, s = getComputedStyle(n); return [sel, s.backgroundColor, s.color, s.fontFamily, Math.round(n.getBoundingClientRect().height)]; }));
  const on = await drawn();
  await page.evaluate(() => { (document.querySelector('link[href*="comptoir"]') as HTMLLinkElement).disabled = true; });
  for (const [i, row] of (await drawn()).entries()) expect(on[i]!.slice(0, 4), String(row[0])).toEqual(row.slice(0, 4));
});
