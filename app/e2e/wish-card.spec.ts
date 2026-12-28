// The card that offers a wish (design/decisions.md), as a browser draws it, in the living dress: landed by
// its foot with the keyboard up, at three widths and three sizes of letters, the wish and its three touches above her box as
// far as that box leaves room; which button is lit; her answer in the buttons' place; « Corriger », its cross, and the card that replaces the first.
// The first tests answer her thread here; the last goes through the run's own Worker, its model a stand-in. All made up.
// Chromium: not an iPhone.

import { execFileSync } from "node:child_process";
import { devices, expect, test, type Page } from "@playwright/test";
import { typed } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { DEMO_ORIGIN, DEMO_STUB_PORT, plain } from "./fixtures.mjs";

test.use({ baseURL: DEMO_ORIGIN, userAgent: devices["iPhone 15"].userAgent });

const ME = "/cuisine/", RED = "rgb(181, 51, 31)", AT = "2026-01-01T00:00:00.000Z";
const id = (n: number) => String(n).padStart(32, "0");
const YES = WORDS["btn.wish"], NO = WORDS["btn.nothanks"], FIX = WORDS["btn.correct"];
type Made = { messages: object[]; turn?: string | null; cards?: object[]; wishAsks?: object[]; corrects?: object };
const message = (n: number, who: "elle" | "chat", text: string, over: object = {}) => ({ id: id(n), who, text, fixed_id: null, photos: [], shapes: [], unreadable: 0, retry: null, turn: who === "chat" ? id(902) : null, at: AT, ...over });
const TALK = [message(1, "elle", "Tu peux changer les couleurs ?"), message(2, "chat", "Je ne peux pas donner une couleur à chaque chapitre. Je peux changer celle de tout le site.")];
const wish = (n: number, over: object = {}) => ({ card: id(n), summary: "Choisir une couleur pour chaque chapitre", state: "ouverte", turnId: id(902), ...over });
const recipe = (n: number, over: object = {}) => ({
  id: id(n), kind: "recette", state: "ouverte", recipe: id(n + 500), version: 1, turn: id(902), at: AT, line: "draft", done_at: null, version_at: AT, slug: null, gap: null, doubt: null, title: "Tarte inventée", category: "Desserts", serves: "4", time: "45 min",
  ingredients: [{ text: "200 g de farine inventée", unsure: false }], steps: ["Mélanger."], tip: "", story: "", photos: [], ground: "rose", ...over,
});

async function open(page: Page, made: Made, size = "normal") {
  await page.route("**/cuisine/api/thread*", (route) => route.fulfill({ json: { now: new Date().toISOString(), older: false, cards: [], looks: [], wishAsks: [], turn: null, todo: [], avis: null, corrects: {}, recalls: {}, wishes: 0, ...made } }));
  await page.route("**/cuisine/api/turn/*", (route) => route.fulfill({ json: { status: made.turn ? "en cours" : "fait" } }));
  await page.route("**/cuisine/api/event", (route) => route.fulfill({ json: {} }));
  await page.route((url) => url.pathname === ME, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replace(/\bsize-(normal|grand|tres-grand)\b(?=[^<>]*">)/, `size-${size}`) }); });
  await page.goto(ME);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await expect(page.locator("#thread > li").first()).toBeAttached();
}
/** What a keyboard leaves of the screen: a guess, as in zz-hers.spec.ts. The demo's band is taken off: her page has none. */
const keyboard = (page: Page, visible: number) => page.evaluate((px) => {
  document.getElementById("demo-band")!.style.display = "none";
  document.documentElement.style.setProperty("--demo-band", "0px");
  const vv = window.visualViewport!;
  Object.defineProperty(vv, "height", { value: px, configurable: true });
  vv.dispatchEvent(new Event("resize"));
}, visible);
const lights = (page: Page, wanted: string[]) => expect.poll(async () => (await page.evaluate((red) => [...document.querySelectorAll("button, a, label")].filter((n) => (n as HTMLElement).offsetParent !== null && getComputedStyle(n).backgroundColor === red).map((n) => n.textContent!.trim()), RED)).map(plain)).toEqual(wanted.map(plain));
const again = (page: Page) => Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); })]);

// « whole »: the wish and the three touches. « touches »: these three, and the wish's last line at least. « first »:
// « Oui, note-le » whole, the two others one short scroll away. The least the ruling asks, not what was measured.
const LONG = "Choisir une couleur pour chaque chapitre", SHORT = "Titres plus gros, en rouge";
const ROOMS: [number, number, number, string, string, "whole" | "touches" | "first"][] = [
  [320, 700, 430, "normal", SHORT, "whole"], [320, 700, 430, "normal", LONG, "touches"], [320, 700, 430, "grand", LONG, "first"], [320, 700, 430, "tres-grand", LONG, "first"],
  [320, 700, 390, "normal", LONG, "touches"], [320, 700, 390, "grand", LONG, "first"], [320, 700, 390, "tres-grand", LONG, "first"], [320, 700, 700, "normal", LONG, "whole"], [320, 700, 700, "tres-grand", LONG, "whole"],
  [375, 667, 407, "normal", SHORT, "whole"], [375, 667, 407, "normal", LONG, "touches"], [375, 667, 407, "grand", LONG, "first"], [375, 667, 407, "tres-grand", LONG, "first"],
  [390, 844, 508, "normal", LONG, "whole"], [390, 844, 508, "grand", LONG, "whole"], [390, 844, 508, "tres-grand", LONG, "whole"],
];
/** What stands above her words in the box, and in it while it is empty. */
const box = (page: Page) => page.evaluate(() => { const t = document.getElementById("text") as HTMLTextAreaElement; return { strip: !document.getElementById("speak")!.hidden, hint: t.placeholder, spoken: t.getAttribute("aria-label") }; });
const NONE = { strip: false, hint: WORDS["box.hint"], spoken: WORDS["box.hint"] }, STRIP = { strip: true, hint: WORDS["demo.hint"], spoken: WORDS["demo.hint"] };
for (const [width, height, visible, size, summary, room] of ROOMS) {
  test(`${width} × ${height}, ${visible} px seen, letters ${size}, « ${summary} »: the reply lands with the card by its foot — ${room} — nothing cut, no line sliced by the bar, « Oui, note-le » alone on its line and lit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const made: Made = { messages: [TALK[0]!], turn: id(902) };
    await open(page, made, size);
    await page.locator("#text").focus();
    await keyboard(page, visible);
    Object.assign(made, { messages: TALK, turn: null, wishAsks: [wish(10, { summary })] });
    const card = page.locator(`#thread li[data-wish="${id(10)}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card.locator("h2")).toHaveText("Je le note pour Guillaume ?");
    await expect(card.locator(".btn")).toHaveText([YES, NO, FIX]);
    await lights(page, [YES]);
    // The strip has given way, and the hint is on one line, the demo's own words gone from it — while the keyboard is up.
    expect(await box(page)).toEqual(visible < height ? NONE : STRIP);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wish-${width}-${visible}-${size}-${summary.length}.png` });
    const at = await card.evaluate((li) => {
      const view = document.getElementById("scroller")!.getBoundingClientRect(), box = (n: Element) => { const r = n.getBoundingClientRect(); return { top: r.top - view.top, foot: view.bottom - r.bottom, h: r.height, w: r.width, cut: n.scrollWidth > n.clientWidth + 1 }; };
      const css = (s: string) => { const c = getComputedStyle(li.querySelector(s)!); return [parseFloat(c.fontSize), c.fontWeight]; };
      const [yes, no, fix] = [...li.querySelectorAll(".btn")].map(box);
      // Every line of its words, as the bar meets it: two pixels of blank at each edge are no letter.
      const lines = [...li.querySelectorAll(".rc-kicker, .w-wish")].flatMap((n) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()].map((c) => [c.top - view.top + 2, c.bottom - view.top - 2] as const); });
      return { sliced: lines.filter(([top, foot]) => top < 0 && foot > 0), wish: box(li.querySelector(".w-wish")!), yes: yes!, no: no!, fix: fix!, title: css("h2"), line: css(".w-wish"), wide: document.documentElement.scrollWidth <= innerWidth };
    }), said = JSON.stringify(at);
    if (process.env.SHOTS) console.log("ROOM", width, visible, size, summary.length, said);
    const whole = (b: { top: number; foot: number }) => b.top >= 0 && b.foot >= 0, touches = [at.yes, at.no, at.fix];
    expect([at.wide, at.wish.cut, ...touches.map((b) => b.cut)], said).toEqual([true, false, false, false, false]);
    expect(at.sliced, said).toEqual([]); // whole, or fully under the bar
    if (room === "whole") expect([at.wish, ...touches].map(whole), said).toEqual([true, true, true, true]);
    if (room === "touches") expect([at.wish.top + at.wish.h / 2 >= -1, ...touches.map(whole)], said).toEqual([true, true, true, true]);
    if (room === "first") expect(whole(at.yes), said).toBe(true);
    expect([at.yes.h >= 52, at.no.h >= 48, at.fix.h >= 48, at.yes.w > 0.99 * at.wish.w], said).toEqual([true, true, true, true]);
    expect(Math.abs(at.no.top - at.fix.top) < 1 || Math.abs(at.no.w - at.yes.w) < 1, said).toBe(true); // side by side, or one under the other as wide as the first
    if (size === "normal") expect([at.title, at.line, Math.abs(at.no.top - at.fix.top) < 1], said).toEqual([[typed(17), "700"], [typed(21), "800"], true]);
  });
}

test("how to speak above her box: there before the wish's card, gone while it waits for a touch with the keyboard up, back when the keyboard goes or she has answered; a letter typed and taken away brings nothing back; a recipe's card keeps it (v2.196)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const made: Made = { messages: TALK, cards: [recipe(20)] }, card = page.locator("#thread li.w-ask");
  await open(page, made);
  await page.locator("#text").focus();
  await keyboard(page, 390);
  expect(await box(page)).toEqual(STRIP); // a recipe's card is the last
  made.wishAsks = [wish(10)];
  await again(page);
  await expect(card).toBeVisible();
  expect(await box(page)).toEqual(NONE);
  await page.locator("#text").pressSequentially("a");
  await expect(page.locator("#speak")).toBeHidden();
  await page.locator("#text").press("Backspace");
  expect(await box(page)).toEqual(NONE);
  // The keyboard goes, and comes again over the card: its three touches are above her box at once.
  await keyboard(page, 700);
  await expect.poll(() => box(page)).toEqual(STRIP);
  await keyboard(page, 390);
  await expect.poll(() => box(page)).toEqual(NONE);
  const room = () => card.evaluate((li) => { const v = document.getElementById("scroller")!.getBoundingClientRect(); return [...li.querySelectorAll(".btn")].every((b) => { const r = b.getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom; }); });
  await expect.poll(room).toBe(true);
  await page.waitForTimeout(400); // what watches her thread's height has had its turn
  expect(await room()).toBe(true);
  made.wishAsks = [wish(10, { state: "refusée" })];
  await again(page);
  await expect(card.locator(".rc-state")).toHaveText(WORDS["wish.no"]);
  expect(await box(page)).toEqual(STRIP);
});

test("two wishes in one reply (v2.198 E): the view is on the first card, and the strip gives way until both are answered, whichever she answers first", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const made: Made = { messages: [TALK[0]!], turn: id(902) }, two = (one: string, other: string) => [wish(10, { state: one }), wish(11, { state: other, summary: "Un autre souhait inventé" })];
  await open(page, made);
  await page.locator("#text").focus();
  await keyboard(page, 430);
  Object.assign(made, { messages: TALK, turn: null, wishAsks: two("ouverte", "ouverte") });
  const first = page.locator(`#thread li[data-wish="${id(10)}"]`);
  await expect(page.locator("#thread li.w-ask")).toHaveCount(2, { timeout: 15_000 });
  const room = () => first.evaluate((li) => { const v = document.getElementById("scroller")!.getBoundingClientRect(); return [...li.querySelectorAll(".btn")].every((b) => { const r = b.getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom; }); });
  await expect.poll(room).toBe(true);
  expect(await box(page)).toEqual(NONE);
  await keyboard(page, 700);
  await expect.poll(() => box(page)).toEqual(STRIP);
  await keyboard(page, 430); // the keyboard again: still the first of the two
  await expect.poll(room).toBe(true);
  for (const [one, other, wanted] of [["ouverte", "notée", NONE], ["refusée", "ouverte", NONE], ["refusée", "notée", STRIP]] as const) {
    made.wishAsks = two(one, other);
    await again(page);
    await expect.poll(() => box(page), `${one}, ${other}`).toEqual(wanted);
  }
});

test("answered in words, the card loses its touches and writes nothing in their place: the sentence is once on the screen, in the reply (v2.196)", async ({ page }) => {
  const made: Made = { messages: TALK, wishAsks: [wish(10)] }, card = page.locator("#thread li.w-ask");
  await open(page, made);
  for (const [state, words] of [["notée", WORDS["wish.noted"]], ["refusée", WORDS["wish.no"]]] as const) {
    made.messages = [...TALK, message(3, "elle", "des mots inventés"), message(4, "chat", words, { turn: id(903) })];
    made.wishAsks = [wish(10, { state, said: true })];
    await again(page);
    await expect(card.locator(".w-wish")).toHaveText("Choisir une couleur pour chaque chapitre");
    await expect(card.locator(".btn, .rc-state, .demo-stays")).toHaveCount(0);
    await expect(page.locator("#thread").getByText(words)).toHaveCount(1);
  }
});

test("one lit button: the last card's — an open wish's, not an answered one's; « Bravo ! » keeps it; two wishes are two cards, the last one lit", async ({ page }) => {
  const made: Made = { messages: TALK, cards: [recipe(20)], wishAsks: [wish(10)] };
  await open(page, made);
  await lights(page, [YES]); // under the recipe's card, drawn after it
  expect(await page.locator("#thread > li.card").evaluateAll((all) => all.map((li) => (li as HTMLElement).dataset.wish ? "wish" : "recipe"))).toEqual(["recipe", "wish"]);
  made.wishAsks = [wish(10, { state: "notée" })];
  await again(page);
  await lights(page, [WORDS["btn.publish"]]);
  made.wishAsks = [wish(10), wish(11, { summary: "Un autre souhait inventé" })];
  await again(page);
  await expect(page.locator("#thread li.w-ask")).toHaveCount(2);
  await lights(page, [YES]);
  expect(await page.locator("#thread .btn.main").evaluateAll((all, red) => all.map((b) => getComputedStyle(b).backgroundColor === red), RED)).toEqual([false, false, true]);
  // She publishes the recipe above an open wish: « Voir sur ton site » alone.
  await page.route("**/cuisine/api/card/*/publish", (route) => { made.cards = [recipe(20, { state: "faite", line: "published", slug: "tarte-inventee", done_at: new Date().toISOString() })]; return route.fulfill({ json: { tapped: "done" } }); });
  await page.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(page.locator("#thread .bravo")).toBeVisible();
  await lights(page, [WORDS["btn.see"]]);
});

test("her answer stands in the buttons' place, the wish still said; a touch the site refuses leaves the three buttons, and says so", async ({ page }) => {
  const made: Made = { messages: TALK, wishAsks: [wish(10)] }, card = page.locator("#thread li.w-ask"), asked: string[] = [];
  let status = 500;
  await open(page, made);
  await page.route("**/cuisine/api/card/**", (route) => {
    const action = route.request().url().split("/").at(-1)!;
    asked.push(action);
    if (status === 200) made.wishAsks = [wish(10, { state: action === "note" ? "notée" : "refusée" })];
    return route.fulfill({ status, json: status === 200 ? { tapped: "done" } : { error: "made up" } });
  });
  await card.getByRole("button", { name: YES }).click();
  await expect(page.locator("#note")).toContainText(plain(WORDS["err.tap"]).slice(0, 12));
  await expect(card.locator(".btn")).toHaveCount(3);
  await expect(card.getByRole("button", { name: YES })).toBeEnabled();
  status = 200;
  await card.getByRole("button", { name: YES }).click();
  await expect(card.locator(".btn")).toHaveCount(0);
  await expect(card.locator(".rc-state")).toHaveText(WORDS["wish.noted"]);
  await expect(card.locator(".w-wish")).toHaveText("Choisir une couleur pour chaque chapitre");
  await expect(card.locator(".demo-stays")).toHaveText(WORDS["demo.stays"]); // the demo's own line, under the card
  made.wishAsks = [wish(11, { summary: "Un autre souhait inventé" })];
  await again(page);
  await card.getByRole("button", { name: NO }).click();
  await expect(card.locator(".rc-state")).toHaveText(WORDS["wish.no"]);
  await expect(card.locator(".demo-stays")).toHaveCount(0);
  expect(asked).toEqual(["note", "note", "nothanks"]);
});

test.skip("a page kept from release 3: it reads her thread without `souhaits=1`, draws no card, and shows the question as the reply's last paragraph (v2.200 B); today's page asks with it, and shows the card alone", async ({ page }) => {
  const sentence = WORDS["wish.old"].replace("{souhait}", "Un souhait inventé"), asked: string[] = [];
  const old = execFileSync("git", ["show", "<A_COMMIT_OF_THAT_RELEASE>:app/src/page/cuisine.mjs"], { encoding: "utf8", maxBuffer: 1 << 24 });
  const made: Made = { messages: TALK, wishAsks: [wish(10)] };
  await open(page, made);
  await page.route("**/cuisine/api/thread*", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("souhaits") ?? "none");
    const kept = asked.at(-1) === "none" ? [TALK[0]!, { ...TALK[1]!, text: `Je ne peux pas.\n\n${sentence}` }] : TALK;
    return route.fulfill({ json: { now: new Date().toISOString(), older: false, cards: [], looks: [], turn: null, todo: [], avis: null, corrects: {}, recalls: {}, wishes: 0, ...made, messages: kept } });
  });
  await again(page);
  await expect(page.locator("#thread li.w-ask")).toHaveCount(1);
  await expect(page.locator("#thread")).not.toContainText("Dis-moi oui ou non");
  // Its script in the place of today's, with the files it names under the names they are served by.
  await page.route(/\/page\/(comptoir-)?cuisine-[0-9a-f]+\.mjs$/, async (route) => {
    const now = await (await route.fetch()).text(), names = new Map([...now.matchAll(/from "\.\/([a-z-]+?)-[0-9a-f]+\.mjs"/g)].map((m) => [m[1]!, m[0]]));
    await route.fulfill({ contentType: "text/javascript", body: old.replace(/from "\.\/([a-z-]+)\.mjs"/g, (as, name: string) => names.get(name) ?? as) });
  });
  await page.reload();
  await expect(page.locator("#thread li.chat .para").last()).toHaveText(plain(sentence));
  await expect(page.locator("#thread li.w-ask")).toHaveCount(0);
  expect([asked[0], asked.at(-1)]).toEqual(["1", "none"]);
});

test("the whole road, through the Worker: offered; « Corriger » holds its line above her box at once, its cross lets it go; her next words make a new card, the first reads « Remplacée »; her yes, said, is one wish", async ({ page }) => {
  test.setTimeout(90_000);
  const run = Date.now().toString(36), usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const step = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
  const say = (text: string) => step([{ type: "text", text }], "end_turn");
  const note = (input: object) => step([{ type: "tool_use", id: "toolu_w", name: "note_wish", input: { kind: "souhait", step: "offer", card: "", ...input } }], "tool_use");
  const script = (steps: object[]) => fetch(`http://127.0.0.1:${DEMO_STUB_PORT}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
  const send = async (words: string) => { await page.fill("#text", words); await page.click("#send"); };
  await page.goto(ME);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await expect(page.locator("#thread > li").first()).toBeVisible();
  const had = await page.evaluate(async () => (await (await fetch("api/thread")).json()).wishes as number);
  await script([note({ words: `made-up wish ${run}`, summary: `Souhait un ${run}` }), say(`A made-up reply one ${run}.`)]);
  await send(`made-up wish ${run}`);
  const first = page.locator("#thread li.w-ask").filter({ hasText: `Souhait un ${run}` }), second = page.locator("#thread li.w-ask").filter({ hasText: `Souhait deux ${run}` });
  await expect(first.locator(".btn")).toHaveCount(3, { timeout: 30_000 });
  const held = page.locator(".asking");
  for (const cross of [true, false]) {
    await first.getByRole("button", { name: FIX }).click();
    await expect(held.locator(".asking-words")).toHaveText(plain(WORDS["wish.fix"]));
    await expect(held.locator(".about")).toContainText(`Souhait un ${run}`);
    await expect(held.locator(".about button")).toHaveCount(1); // the cross alone: a wish's name is plain text
    await expect(page.locator("#text")).toBeFocused();
    await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["box.hint.fix"]);
    if (!cross) continue;
    await held.locator(".about-x").click();
    await expect(held).toBeHidden();
    await expect(first.locator(".btn")).toHaveCount(3);
  }
  const card = await first.getAttribute("data-wish");
  await script([note({ words: `made-up correction ${run}`, summary: `Souhait deux ${run}`, card }), say(`A made-up reply two ${run}.`)]);
  await send(`made-up correction ${run}`);
  await expect(second.locator(".btn")).toHaveCount(3, { timeout: 30_000 });
  await expect(first.locator(".btn")).toHaveCount(0);
  await expect(first.locator(".rc-state")).toHaveText(WORDS["wish.replaced"]);
  await expect(held).toBeHidden();
  await script([note({ words: "oui", summary: "made up", step: "yes", card: await second.getAttribute("data-wish") }), say(`A made-up reply three ${run}. ${WORDS["wish.noted"]}`)]);
  await send(`oui ${run}`);
  // She said it: her agent's reply answers, with the demo's line under it, and the card says no more than the wish.
  const reply = page.locator("#thread li.chat").filter({ hasText: `reply three ${run}` });
  for (const reloaded of [false, true]) {
    if (reloaded) await page.reload();
    await expect(reply.locator(".demo-stays")).toHaveText(WORDS["demo.stays"], { timeout: 30_000 });
    await expect(reply).toContainText(WORDS["wish.noted"]);
    await expect(second.locator(".w-wish")).toHaveText(`Souhait deux ${run}`);
    await expect(second.locator(".btn, .rc-state, .demo-stays")).toHaveCount(0);
  }
  expect(await page.evaluate(async () => (await (await fetch("api/thread")).json()).wishes as number)).toBe(had + 1);
});
