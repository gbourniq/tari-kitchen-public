// Her chat opened on its last forty messages (design/decisions.md), in a real browser: the older ones come
// as she goes up, nothing moves in her view, and whatever leads to something older brings her to it. Her thread is
// this file's own, a thousand made-up messages answered in the browser by the site's own rule (test/long-chat.test.ts
// holds the site to it): nothing is written in the thread the other browser tests share.
// Chromium at a phone's size, scrolled by script: not a phone, and no fling of a finger.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
type Message = { id: string; who: string; text: string; fixed_id: string | null; photos: string[]; shapes: [number, number][]; unreadable: number; retry: string | null; turn: string | null; at: string };
type Card = { id: string; recipe: string; turn: string | null; at: string; state: string; line: string; steps: string[]; title: string } & Record<string, unknown>;
type Look = { look: string; preview: string; turnId: string; after: string; state: string };

const idOf = (k: number) => k.toString(16).padStart(32, "0");
const at = (k: number) => new Date(Date.UTC(2020, 0, 1) + k * 60_000).toISOString();
const CARD = "c".repeat(32), RECIPE = "d".repeat(32), LOOK = "e".repeat(32), TITLE = "Made-up old tart";
/** Lines of every height, a photo of hers now and then. */
const line = (k: number): Message => {
  const hers = k % 2 === 0, photo = k % 14 === 0;
  return { id: idOf(k), who: hers ? "elle" : "chat", text: `Made-up line ${k}.${" It goes on a little, for a second line or a third.".repeat(k % 4)}`, fixed_id: null,
    photos: photo ? [`f${idOf(k).slice(1)}`] : [], shapes: photo ? [[900, 1200]] : [], unreadable: 0, retry: null, turn: hers ? null : `a${idOf(k).slice(1)}`, at: at(k) };
};
const fixed = (id: string, fixed_id: string, text: string, when: string): Message => ({ ...line(1), id, fixed_id, text, photos: [], shapes: [], turn: null, at: when });
const card = (more: Partial<Card> = {}): Card => ({
  id: CARD, kind: "recette", state: "ouverte", recipe: RECIPE, version: 1, turn: line(5).turn, at: at(4), line: "draft", done_at: null, version_at: at(4), slug: null, gap: null, title: TITLE, category: "Desserts",
  serves: "6", time: "", ingredients: Array.from({ length: 6 }, (_, i) => ({ text: `${i + 1} made-up things`, unsure: false })), steps: [], tip: "", story: "", photos: [], ...more,
});

/** Her site, made up: its thread, and what each read asked. */
class Site {
  messages: Message[];
  cards: Card[] = [];
  looks: Look[] = [];
  todo: object[] = [];
  corrects: Record<string, { title: string; card: string; recipe: string; past?: boolean }> = {};
  recalls: Record<string, string> = {};
  turn: string | null = null;
  /** The reads of her thread, as asked: `from`, `older`, `around`; and every other request, by its path. */
  reads: { from: string | null; older: boolean; around: string | null }[] = [];
  posts: string[] = [];
  /** A read is held by this before it is answered; and those it cuts. */
  hold: ((read: Site["reads"][number]) => Promise<void>) | null = null;
  cut: ((read: Site["reads"][number]) => boolean | Promise<boolean>) | null = null;
  private going = 0;
  private last = Date.now();
  constructor(messages: Message[]) { this.messages = messages; }

  private standsAt(id: string): number {
    const { messages } = this, of = (turn: string | null) => (turn ? messages.findLastIndex((m) => m.who === "chat" && m.turn === turn) : -1);
    const own = messages.findIndex((m) => m.id === id), c = this.cards.find((x) => x.id === id), l = this.looks.find((x) => x.look === id);
    if (own >= 0) return own;
    if (c) return of(c.turn) >= 0 ? of(c.turn) : messages.findLastIndex((m) => m.at <= c.at);
    return l ? messages.findIndex((m) => m.id === l.after) : -1;
  }
  answer(read: Site["reads"][number]) {
    const from = read.from ? this.messages.findIndex((m) => m.id === read.from) : -1, stood = read.around ? this.standsAt(read.around) : -1;
    const ends = [from, from >= 0 && read.older ? Math.max(0, from - 40) : -1, stood >= 0 ? Math.max(0, stood - 20) : -1].filter((i) => i >= 0);
    const begin = ends.length ? Math.min(...ends) : Math.max(0, this.messages.length - 40), messages = this.messages.slice(begin), since = messages[0]!.at, turns = new Set(messages.map((m) => m.turn));
    return { now: new Date().toISOString(), messages, older: begin > 0, cards: this.cards.filter((c) => c.at >= since || turns.has(c.turn)), looks: this.looks.filter((l) => messages.some((m) => m.id === l.after)),
      turn: this.turn, todo: this.todo, avis: null, corrects: this.corrects, recalls: this.recalls, wishes: 0 };
  }
  async open(page: Page, address = ME) {
    const follow = (go: (route: Route) => Promise<void>) => async (route: Route) => { this.going += 1; try { await go(route); } finally { this.going -= 1; this.last = Date.now(); } };
    await page.route("**/cuisine/photo/**", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") }));
    await page.route("**/cuisine/api/event", (route) => route.fulfill({ json: {} }));
    await page.route("**/cuisine/api/thread*", follow(async (route) => {
      const q = new URL(route.request().url()).searchParams, read = { from: q.get("from"), older: q.get("older") === "1", around: q.get("around") };
      this.reads.push(read);
      if (await this.cut?.(read)) return route.abort("connectionfailed");
      // As the site does: a read that does not say « part » is an older page's, and has her whole thread.
      const answer = this.answer(q.get("part") === "1" ? read : { from: this.messages[0]!.id, older: false, around: null });
      await this.hold?.(read);
      await route.fulfill({ json: answer });
    }));
    await page.goto(address);
    await expect(page.locator("#thread li").first()).toBeVisible();
  }
  /** A request of hers other than a read: what it writes, and its answer after `ms`. */
  async on(page: Page, path: string, write: () => object, ms = 0) {
    await page.route(`**/cuisine/api/${path}`, async (route) => {
      this.going += 1;
      this.posts.push(new URL(route.request().url()).pathname);
      if (ms) await new Promise((r) => setTimeout(r, ms));
      await route.fulfill({ json: write() });
      this.going -= 1;
      this.last = Date.now();
    });
  }
  /** How many reads asked for what stands above. */
  up = () => this.reads.filter((r) => r.older).length;
  /** Everything asked is answered, and nothing new was asked for long enough for a drawing to have had its rest. */
  settled = () => expect.poll(() => this.going === 0 && Date.now() - this.last > 500, { timeout: 15_000, intervals: [50] }).toBe(true);
}
const thread = (n: number) => Array.from({ length: n }, (_, k) => line(k));

/** The messages in the page, in order. */
const held = (page: Page) => page.locator("#thread > li[data-id]").evaluateAll((all) => all.map((li) => (li as HTMLElement).dataset.id!));
const row = (page: Page) => page.locator("#thread .older");
const place = (page: Page) => page.evaluate(() => { const s = document.getElementById("scroller")!; return { top: s.scrollTop, below: s.scrollHeight - s.scrollTop - s.clientHeight, view: s.clientHeight }; });
/** Her view put there, in one task; the first whole line she then reads, and where it stands. */
const scrollTo = (page: Page, top: number) => page.evaluate((y) => {
  const s = document.getElementById("scroller")!;
  s.scrollTop = y;
  const view = s.getBoundingClientRect(), li = [...document.querySelectorAll<HTMLElement>("#thread > li[data-id]")].find((l) => l.getBoundingClientRect().top >= view.top)!;
  return { id: li.dataset.id!, top: li.getBoundingClientRect().top - view.top };
}, top);
/** Where that row stands now, against the top of her view. */
const topOf = (page: Page, id: string, of = "id") => page.evaluate(([i, o]) => {
  const li = document.querySelector(`#thread li[data-${o}="${i}"]`);
  return li ? li.getBoundingClientRect().top - document.getElementById("scroller")!.getBoundingClientRect().top : NaN;
}, [id, of]);
const still = async (page: Page, was: { id: string; top: number }, what = "") => expect(Math.abs((await topOf(page, was.id)) - was.top), what).toBeLessThanOrEqual(1);
const online = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event("online")); });
/** Whether that card or look is before her: 40 px of it at least. */
const seen = (page: Page, id: string, of = "card") => page.evaluate(([i, o]) => {
  const li = document.querySelector(`#thread li[data-${o}="${i}"]`), view = document.getElementById("scroller")!.getBoundingClientRect();
  if (!li) return "not in the page";
  const r = li.getBoundingClientRect();
  return r.top < view.bottom - 40 && r.bottom > view.top + 40 ? "in her view" : "out of her view";
}, [id, of]);
const about = async (page: Page) => ((await page.locator(".asking").isVisible()) ? plain(await page.locator(".asking .about span:not(.unseen)").textContent()) : null);

let faults: string[] = [];
test.beforeEach(({ page }) => { faults = []; page.on("pageerror", (e) => faults.push(String(e))); });
test.afterEach(() => { expect(faults).toEqual([]); });

test("a thousand messages: her page opens on the last forty, at their end; up to the very first, each comes once, in order, and the line at the top of her view never moves — photos and cards among them", async ({ page }) => {
  test.setTimeout(120_000);
  const site = new Site(thread(1000));
  site.cards = Array.from({ length: 12 }, (_, i) => card({ id: `c${idOf(i).slice(1)}`, recipe: `d${idOf(i).slice(1)}`, turn: line(81 * (i + 1) + (81 * (i + 1) % 2 ? 0 : 1)).turn, at: at(81 * (i + 1) - 1), title: `Made-up tart ${i}` }));
  await site.open(page);
  expect(site.reads[0]).toEqual({ from: null, older: false, around: null });
  expect(await held(page)).toEqual(site.messages.slice(-40).map((m) => m.id));
  expect((await place(page)).below).toBeLessThan(2);
  // The row.
  await expect(row(page)).toHaveText(WORDS["thread.older"]);
  expect(await row(page).evaluate((b) => [b.getBoundingClientRect().height >= 48, parseFloat(getComputedStyle(b).fontSize) >= 16, b.closest("li") === document.querySelector("#thread > li")])).toEqual([true, true, true]);
  await row(page).evaluate((b) => b.scrollIntoView({ block: "center" }));
  await site.settled();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  for (let parts = 0; (await held(page)).length < 1000; parts++) {
    expect(parts).toBeLessThan(30);
    const had = (await held(page)).length, was = await scrollTo(page, 0);
    await expect.poll(async () => (await held(page)).length, { intervals: [50] }).toBeGreaterThan(had);
    await still(page, was, `${had} messages held`);
  }
  await site.settled();
  expect(await held(page)).toEqual(site.messages.map((m) => m.id));
  await expect(row(page)).toHaveCount(0);
  await expect(page.locator("#thread li.card")).toHaveCount(12);
  // Each asked from what the page held, forty at a time; and nothing is asked once the first is there.
  const asked = site.up();
  expect(asked).toBeGreaterThanOrEqual(24);
  expect(site.reads.every((r) => !r.older || r.from !== null)).toBe(true);
  await scrollTo(page, 300);
  await scrollTo(page, 0);
  await page.waitForTimeout(600);
  expect(site.up()).toBe(asked);
  // « Aller en bas », from the very first line.
  await page.locator("#to-end").click();
  expect((await place(page)).below).toBeLessThan(2);
});

test("older messages are drawn only while she rests: not under a finger, not while her thread moves; the touch gone or the thread still, they are there", async ({ page }) => {
  const site = new Site(thread(400));
  await site.open(page);
  const finger = (kind: string) => page.evaluate((k) => {
    const target = document.querySelector<HTMLElement>("#thread li[data-id] p")!, touch = new Touch({ identifier: 1, target, clientX: 100, clientY: 300 });
    target.dispatchEvent(new TouchEvent(k, { bubbles: true, cancelable: true, touches: k === "touchstart" ? [touch] : [], changedTouches: [touch] }));
  }, kind);
  await finger("touchstart");
  const was = await scrollTo(page, 0);
  await site.settled();
  expect([site.up(), (await held(page)).length]).toEqual([1, 40]); // here, and waiting
  await finger("touchend");
  await expect.poll(async () => (await held(page)).length).toBe(80);
  await still(page, was);
  // Moving: a little at every frame for a second, the answer long there.
  const moved = await page.evaluate(async () => {
    const s = document.getElementById("scroller")!, count = () => document.querySelectorAll("#thread > li[data-id]").length;
    let most = 0;
    for (let i = 0; i < 60; i++) { s.scrollTop = 400 - i * 4; most = Math.max(most, count()); await new Promise((r) => requestAnimationFrame(r)); }
    const top = s.getBoundingClientRect().top, li = [...document.querySelectorAll<HTMLElement>("#thread > li[data-id]")].find((l) => l.getBoundingClientRect().top >= top)!;
    return { most, id: li.dataset.id!, top: li.getBoundingClientRect().top - top };
  });
  expect([moved.most, site.up()]).toEqual([80, 2]);
  await expect.poll(async () => (await held(page)).length).toBe(120);
  await still(page, moved);
});

test("a read cut on the way up says nothing and is not asked again and again; the row stays, a touch on it brings the rest at once — and says so when that fails too", async ({ page }) => {
  const site = new Site(thread(200));
  site.cut = (r) => r.older;
  await site.open(page);
  await scrollTo(page, 0);
  await site.settled();
  await scrollTo(page, 200);
  await scrollTo(page, 0);
  await page.waitForTimeout(600);
  expect(site.up()).toBe(1);
  await expect(page.locator("#note")).toBeHidden();
  await expect(row(page)).toBeVisible();
  await row(page).click();
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  await expect(row(page)).toBeVisible();
  // Mended, and slow: the row keeps its pressed ground, the one line of waiting shows; then the messages, her line where it was.
  site.cut = null;
  site.hold = (r) => (r.older ? new Promise((done) => setTimeout(done, 900)) : Promise.resolve());
  const was = await scrollTo(page, 0);
  await row(page).click();
  await expect(page.locator(".older.going")).toHaveCount(1);
  await expect(page.locator(".going-line")).toHaveCount(1);
  await expect.poll(async () => (await held(page)).length).toBeGreaterThanOrEqual(80);
  await still(page, was);
  await expect(page.locator("#note")).toBeHidden();
  await expect(page.locator(".going, .going-line")).toHaveCount(0);
});

test("high up her thread: a reply lands, and a card there is published at that very instant — her line and that card stay where they are, and nothing the page held is lost", async ({ page }) => {
  const site = new Site(thread(300));
  site.cards = [card({ turn: line(205).turn, at: at(204), steps: ["Made-up step."] })];
  await site.open(page);
  for (const n of [80, 120]) { await scrollTo(page, 0); await expect.poll(async () => (await held(page)).length).toBe(n); }
  await site.settled();
  const first = (await held(page))[0];
  await site.on(page, "card/*/publish", () => {
    site.messages.push({ ...line(301), id: idOf(301), text: "Made-up reply that lands.", at: new Date().toISOString() });
    site.cards = [{ ...site.cards[0]!, state: "faite", line: "published", done_at: new Date().toISOString(), slug: "made-up" }];
    return { tapped: "done" };
  }, 500);
  await page.evaluate((id) => document.querySelector(`#thread li[data-id="${id}"]`)!.scrollIntoView({ block: "start" }), idOf(203)); // two lines above the card: they stay as tall as they are
  await site.settled();
  const was = await scrollTo(page, (await place(page)).top), stood = await topOf(page, CARD, "card");
  await page.locator(`#thread li[data-card="${CARD}"]`).getByRole("button", { name: WORDS["btn.publish"], exact: true }).evaluate((b) => { (b as HTMLElement).click(); });
  await online(page); // the phone's own signal, while the touch is on its way
  await expect(page.locator(`#thread li[data-card="${CARD}"]`).getByRole("button", { name: WORDS["btn.publish"], exact: true })).toHaveCount(0);
  await site.settled();
  expect(site.reads.at(-1)!.from).not.toBeNull();
  const now = await held(page);
  expect(now.indexOf(first!)).toBeGreaterThanOrEqual(0);
  expect(now).toEqual(site.messages.slice(-now.length).map((m) => m.id)); // to the reply, each once
  await still(page, was);
  expect(Math.abs((await topOf(page, CARD, "card")) - stood)).toBeLessThanOrEqual(1);
});

test("fifty messages from a tablet: at her thread's end the page starts again from the last forty and shows the first new reply; higher up it keeps all it held, and them — no hole, none twice", async ({ page }) => {
  const site = new Site(thread(300)), more = () => { const n = site.messages.length; for (let k = n; k < n + 50; k++) site.messages.push(line(k)); };
  await site.open(page);
  more();
  await online(page);
  await expect.poll(async () => (await held(page)).at(-1)).toBe(idOf(349));
  expect(site.reads.find((r, i) => i > 0 && !r.older)!.from).toBeNull();
  await site.settled();
  expect(Math.abs((await topOf(page, idOf(311))) - 12)).toBeLessThanOrEqual(1); // the chat's first line of the last forty, from its first word
  let now = await held(page);
  expect(now).toEqual(site.messages.slice(-now.length).map((m) => m.id));
  // Back at the end, then high up, and the iPad again.
  await scrollTo(page, 1e6);
  await scrollTo(page, 0);
  await expect.poll(async () => (await held(page)).length).toBeGreaterThan(now.length);
  await site.settled();
  const was = await scrollTo(page, 1500), first = (await held(page))[0]!;
  await site.settled();
  more();
  await online(page);
  await expect.poll(async () => (await held(page)).at(-1)).toBe(idOf(399));
  now = await held(page);
  expect(now).toContain(first);
  expect(now).toEqual(site.messages.slice(-now.length).map((m) => m.id));
  await still(page, was);
});

test("held at the top of a short reply, then fifty messages from a tablet: nothing she had before her is left in the page, so the first new reply is shown, never some place in the middle", async ({ page }) => {
  const site = new Site(thread(300));
  await site.open(page);
  site.messages.push({ ...line(301), id: idOf(300), at: at(300) }); // a short reply: brought to the top, and her thread's own end stops it
  await online(page);
  await expect.poll(async () => (await held(page)).at(-1)).toBe(idOf(300));
  await site.settled();
  expect((await place(page)).below).toBeLessThanOrEqual(80);
  for (let k = 302; k < 352; k++) site.messages.push(line(k));
  await online(page);
  await expect.poll(async () => (await held(page)).at(-1)).toBe(idOf(351));
  await site.settled();
  expect(Math.abs((await topOf(page, idOf(313))) - 12)).toBeLessThanOrEqual(1); // the first of the chat's among the last forty, 312 to 351
});

test("a card of three photos, high in her view: older messages come, and what she was looking at has not moved; undressed, the photo she had swiped to is still the one shown; dressed, the plate and the two others stand there", async ({ page }) => {
  const site = new Site(thread(200)), photo = (n: number) => ({ id: String(n).repeat(32), kind: null, width: 1200, height: 900 });
  site.cards = [card({ turn: line(165).turn, at: at(164), photos: [photo(1), photo(2), photo(3)] })];
  site.hold = (r) => (r.older ? new Promise((done) => setTimeout(done, 900)) : Promise.resolve()); // time to swipe before they come
  await site.open(page);
  if (CHAT) {
    // No strip to swipe: the first photo on its plate, the others in a row of 64 px under the top.
    const mine = page.locator(`#thread li[data-card="${CARD}"]`), photos = mine.locator(".rc-haut .plat, .rangee > img");
    await expect(photos).toHaveCount(3);
    await mine.locator(".rangee").evaluate((r) => r.scrollIntoView({ block: "center" }));
    const was = await topOf(page, CARD, "card"), before = (await held(page)).length;
    await expect.poll(async () => (await held(page)).length).toBeGreaterThan(before);
    await site.settled();
    expect(Math.abs((await topOf(page, CARD, "card")) - was)).toBeLessThanOrEqual(1);
    await expect(photos).toHaveCount(3);
    expect(await mine.locator(".rangee > img").evaluateAll((all) => all.map((i) => (i as HTMLElement).offsetHeight))).toEqual([64, 64]);
    return;
  }
  const strip = page.locator(`#thread li[data-card="${CARD}"] .strip`), on = () => page.locator(`#thread li[data-card="${CARD}"] .dots > i`).evaluateAll((dots) => dots.findIndex((d) => d.className === "on"));
  await strip.evaluate((s) => { s.scrollIntoView({ block: "center" }); s.scrollLeft = s.scrollWidth; });
  await expect.poll(on).toBe(2);
  const left = await strip.evaluate((s) => s.scrollLeft), had = (await held(page)).length;
  await expect.poll(async () => (await held(page)).length).toBeGreaterThan(had);
  await site.settled();
  expect(Math.abs((await strip.evaluate((s) => s.scrollLeft)) - left)).toBeLessThanOrEqual(1);
  expect(await on()).toBe(2);
});

test("an old question she has answered does not come back above her box when none of the messages held is hers", async ({ page }) => {
  for (const past of [true, false]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const site = new Site([...thread(100), ...Array.from({ length: 60 }, (_, i) => fixed(`6${idOf(i).slice(1)}`, "", `Made-up line of the chat's ${i}.`, at(100 + i)))]);
    const question = site.messages[130] = fixed("5".repeat(32), "correct.ask", WORDS["correct.ask"], at(130));
    site.corrects = { [question.id]: { title: TITLE, card: CARD, recipe: RECIPE, ...(past ? { past } : {}) } };
    await site.open(page);
    await site.settled();
    expect(await about(page)).toBe(past ? null : TITLE);
  }
});

/** Her thread with « Dis-moi ce qui ne va pas. » waiting on a card whose reply is message `k`. */
function correctingAt(k: number): Site {
  const site = new Site(thread(160)), ask = "5".repeat(32);
  site.messages.push(fixed(ask, "correct.ask", WORDS["correct.ask"], at(160)));
  site.cards = [card({ turn: line(k).turn, at: at(k - 1) })];
  site.corrects = { [ask]: { title: TITLE, card: CARD, recipe: RECIPE } };
  return site;
}
const name = (page: Page) => page.locator(".asking .about-see");

test("the recipe's name above her box brings its card back by its top, 12 px under the bar, from the thread's end and from far above it; what she typed, where she was in it and the box's focus stay (v2.201, 2)", async ({ page }) => {
  const site = correctingAt(141), typed = "made-up words already typed";
  await site.on(page, "card/*/uncorrect", () => { site.corrects = {}; return { tapped: "done" }; });
  await site.open(page);
  await site.settled();
  // What she sees is the name alone; what is heard begins with it.
  await expect(name(page).locator("span:not(.unseen)")).toHaveText(TITLE);
  await expect(name(page)).toHaveAccessibleName(`${TITLE} : ${WORDS["recipe.see"]}`);
  expect((await name(page).locator(".unseen").boundingBox())!.width).toBeLessThanOrEqual(1);
  expect(await name(page).evaluate((b) => getComputedStyle(b).textDecorationLine)).toBe("underline");
  await page.fill("#text", typed);
  await page.locator("#text").evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(4, 7));
  for (const from of [1e6, 0]) {
    await scrollTo(page, from);
    await site.settled();
    await expect.poll(() => seen(page, CARD)).toBe("out of her view");
    await name(page).click();
    await expect.poll(async () => Math.abs((await topOf(page, CARD, "card")) - 12)).toBeLessThanOrEqual(1);
    await site.settled();
    expect(Math.abs((await topOf(page, CARD, "card")) - 12)).toBeLessThanOrEqual(1); // and she stays there
    expect(await page.locator("#text").evaluate((t: HTMLTextAreaElement) => [t.value, t.selectionStart, t.selectionEnd, document.activeElement === t])).toEqual([typed, 4, 7, true]);
    expect(await about(page)).toBe(TITLE); // the question still waits
  }
  expect(site.posts).toEqual([]); // nothing asked of the site
  // The cross still takes the question back, and her words are still there.
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
  expect([site.posts.length, await page.inputValue("#text")]).toEqual([1, typed]);
});

test("the recipe's name above her box, its card older than the page holds: her thread is read from there and the card shown; that read cut, it is said, and the next touch does it (v2.201, 2)", async ({ page }) => {
  const site = correctingAt(41);
  await site.open(page);
  await site.settled();
  expect(await seen(page, CARD)).toBe("not in the page");
  await page.fill("#text", "made-up words");
  site.cut = (r) => r.around !== null;
  await name(page).click();
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  await expect(page.locator(".about-see.going")).toHaveCount(0);
  site.cut = null;
  await name(page).click();
  await expect.poll(async () => Math.abs((await topOf(page, CARD, "card")) - 12)).toBeLessThanOrEqual(1);
  await expect(page.locator("#note")).toBeHidden();
  expect(site.reads.some((r) => r.around === CARD)).toBe(true);
  expect(await page.locator("#text").evaluate((t: HTMLTextAreaElement) => [t.value, document.activeElement === t])).toEqual(["made-up words", true]);
});

test("come by « Corriger cette recette », far up in her thread: the name above her box brings its card back, its top 12 px under the bar (v2.201, 2)", async ({ page }) => {
  const site = new Site(thread(160)), ask = "5".repeat(32), typed = "made-up words about it";
  site.cards = [card({ turn: line(41).turn, at: at(40) })];
  await site.on(page, "recette/made-up/corriger", () => {
    site.messages.push(fixed(ask, "correct.ask", WORDS["correct.ask"], at(160)));
    site.corrects = { [ask]: { title: TITLE, card: CARD, recipe: RECIPE } };
    return { tapped: "done" };
  });
  await site.open(page, `${ME}?recette=made-up`);
  await expect.poll(() => about(page)).toBe(TITLE);
  await expect.poll(() => seen(page, CARD)).toBe("in her view");
  await page.fill("#text", typed);
  await scrollTo(page, 0);
  await site.settled();
  await scrollTo(page, 0);
  await site.settled();
  await expect.poll(() => seen(page, CARD)).not.toBe("in her view");
  await name(page).click();
  await expect.poll(async () => Math.abs((await topOf(page, CARD, "card")) - 12)).toBeLessThanOrEqual(1);
  await site.settled();
  expect(await page.locator("#text").evaluate((t: HTMLTextAreaElement) => [t.value, document.activeElement === t])).toEqual([typed, true]);
  expect([await about(page), asks(site)]).toEqual([TITLE, ["recette/made-up/corriger"]]);
});

test("the recipe's name above her box, touched: the photos waiting in her box stay, and so do her words (v2.201, 2)", async ({ page }) => {
  const site = correctingAt(141);
  await page.route("**/cuisine/api/photo/*", (route) => route.fulfill({ json: {} }));
  await site.open(page);
  await site.settled();
  const jpeg = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; c.getContext("2d")!.fillRect(0, 0, 150, 200); return c.toDataURL("image/jpeg").split(",")[1]!; });
  await page.setInputFiles("#photo", [1, 2].map((n) => ({ name: `made-up-${n}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") })));
  await expect(page.locator("#tray .tile")).toHaveCount(2);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await page.fill("#text", "made-up words");
  await scrollTo(page, 0);
  await site.settled();
  const tiles = () => page.locator("#tray .tile img").evaluateAll((all) => all.map((i) => (i as HTMLImageElement).src));
  const before = await tiles();
  await name(page).click();
  await expect.poll(async () => Math.abs((await topOf(page, CARD, "card")) - 12)).toBeLessThanOrEqual(1);
  await site.settled();
  expect(await tiles()).toEqual(before);
  expect([before.length, await page.inputValue("#text"), site.posts]).toEqual([2, "made-up words", []]);
});

test("the recipe's name above her box, to touch: 44 px high at least, 8 px clear of the cross; at 320 px a name on two lines is touched on both (v2.201, 2)", async ({ page }) => {
  const site = correctingAt(141), long = "Made-up tart of apples and walnuts, slowly baked";
  site.cards[0]!.title = long;
  for (const c of Object.values(site.corrects)) c.title = long;
  await page.setViewportSize({ width: 320, height: 700 });
  await site.open(page);
  await site.settled();
  const seenAt = await name(page).evaluate((b) => {
    const r = b.getBoundingClientRect(), cross = document.querySelector(".asking .about-x")!.getBoundingClientRect(), touch = getComputedStyle(b, "::after");
    const on = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("button")?.className ?? "";
    const words = document.createRange(); words.selectNodeContents(b.querySelector("span:not(.unseen)")!);
    const lines = [...new Map([...words.getClientRects()].map((l) => [Math.round(l.top), l])).values()];
    const middle = (r.top + r.bottom) / 2;
    return { height: parseFloat(touch.height), clear: Math.round(cross.left - (r.right - parseFloat(touch.right))), lines: lines.length, each: lines.map((l) => on(l.left + 5, (l.top + l.bottom) / 2)), over: on(r.left + 5, middle - 21), under: on(r.left + 5, middle + 21), cross: on(cross.left + cross.width / 2, cross.top + cross.height / 2) };
  });
  expect(seenAt).toMatchObject({ clear: 8, lines: 2, each: ["about-see", "about-see"], over: "about-see", under: "about-see", cross: "about-x" });
  expect(seenAt.height).toBeGreaterThanOrEqual(44);
});

/** A message of hers waits in the page's store at each opening. */
const oneWaits = (page: Page) => page.addInitScript((i) => localStorage.setItem("cuisine.unsent", JSON.stringify([{ parts: [{ id: i, text: "made-up words that waited", stored: false }], photos: [], unreadable: [] }])), "7".repeat(32));
const asks = (site: Site) => site.posts.map((p) => p.split("/api/")[1]);

test("she comes by « Corriger cette recette » with a message that waits: it leaves first, at once; the read after the touch fails, and her thread is read again", async ({ page }) => {
  const site = new Site(thread(100));
  let asked = false, cut = 0;
  await site.on(page, "recette/made-up/corriger", () => { asked = true; return { tapped: "done" }; });
  await site.on(page, "message", () => ({ stored: true, turn: null }));
  site.cut = () => asked && !cut && (cut = site.reads.length) > 0;
  await oneWaits(page);
  await site.open(page, `${ME}?recette=made-up`);
  await expect.poll(() => asks(site), { timeout: 5_000 }).toEqual(["message", "recette/made-up/corriger"]); // far under the 20 s of the next try
  await expect.poll(() => cut > 0 && site.reads.length > cut, { timeout: 5_000 }).toBe(true);
});

test("she comes by « Poser une question » with a message that waits: it leaves first, then the question's own call, once, and the address is cleaned", async ({ page }) => {
  const site = new Site(thread(100));
  await site.on(page, "recette/made-up/question", () => ({ tapped: "done" }));
  await site.on(page, "message", () => ({ stored: true, turn: null }));
  await oneWaits(page);
  await site.open(page, `${ME}?question=made-up`);
  await expect.poll(() => asks(site), { timeout: 5_000 }).toEqual(["message", "recette/made-up/question"]);
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("« Corriger cette recette » with a message that waits and cannot leave: the recipe is not asked for before it, and the address is kept; opened again, her message first, then the recipe", async ({ page }) => {
  const site = new Site(thread(100));
  let down = true;
  await site.on(page, "recette/made-up/corriger", () => ({ tapped: "done" }));
  await site.on(page, "message", () => ({ stored: true, turn: null }));
  await page.route("**/cuisine/api/message", (route) => (down ? route.abort("connectionfailed") : route.fallback()));
  await oneWaits(page);
  await site.open(page, `${ME}?recette=made-up`);
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await site.settled();
  expect(asks(site)).toEqual([]);
  expect(new URL(page.url()).search).toBe("?recette=made-up");
  down = false;
  await page.reload();
  await expect.poll(() => asks(site)).toEqual(["message", "recette/made-up/corriger"]);
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

/** She comes for a recipe while a message of hers cannot leave: her site as it then is, and how it is let through. */
async function comesWhileOneWaits(page: Page, refused = false) {
  const site = new Site(thread(100)), now = () => new Date().toISOString(), ask = "5".repeat(32);
  let down = true;
  site.cards = [card({ turn: line(75).turn, at: at(74) })];
  await site.on(page, "recette/made-up/corriger", () => {
    site.messages.push(fixed(ask, "correct.ask", WORDS["correct.ask"], now()));
    site.corrects = { [ask]: { title: TITLE, card: CARD, recipe: RECIPE } };
    return { tapped: "done" };
  });
  await page.route("**/cuisine/api/message", async (route) => {
    if (down) return route.abort("connectionfailed");
    const sent = route.request().postDataJSON() as { id: string; text: string };
    site.posts.push("/cuisine/api/message");
    if (refused) return route.fulfill({ status: 400, json: { error: "bad_message" } });
    site.messages.push({ ...line(0), id: sent.id, text: sent.text, photos: [], shapes: [], at: now() });
    return route.fulfill({ json: { stored: true, turn: null } });
  });
  await oneWaits(page);
  await site.open(page, `${ME}?recette=made-up`);
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await site.settled();
  expect(asks(site)).toEqual([]);
  expect(await about(page)).toBeNull();
  return { site, back: async () => { down = false; await online(page); } };
}
const address = (page: Page) => new URL(page.url()).search;

test("« Corriger cette recette » with a message that cannot leave, then can: the page asks for the recipe by itself once that message is stored, once in all; its label is there, its card before her", async ({ page }) => {
  const { site, back } = await comesWhileOneWaits(page);
  expect(address(page)).toBe("?recette=made-up");
  await back();
  await expect.poll(() => about(page)).toBe(TITLE);
  await expect.poll(() => seen(page, CARD)).toBe("in her view");
  await expect(page.locator("#note")).not.toHaveText(WORDS["err.offline"]);
  await online(page);
  await site.settled();
  expect(asks(site)).toEqual(["message", "recette/made-up/corriger"]);
  expect(address(page)).toBe("");
});

test("…with words she has typed since she came: they stay, the label comes above them, and nothing moves under her eyes", async ({ page }) => {
  const { site, back } = await comesWhileOneWaits(page);
  await page.fill("#text", "made-up words about that recipe");
  await back();
  await expect.poll(() => about(page)).toBe(TITLE);
  await site.settled();
  await expect(page.locator("#text")).toHaveValue("made-up words about that recipe");
  expect(await seen(page, CARD)).not.toBe("in her view");
  expect((await place(page)).below).toBeLessThanOrEqual(80); // still at her thread's end
});

test("…and she has scrolled up to read: the label comes, the line she reads stays where it is", async ({ page }) => {
  const { site, back } = await comesWhileOneWaits(page);
  const was = await scrollTo(page, 1200);
  expect((await place(page)).below).toBeGreaterThan(200);
  await back();
  await expect.poll(() => about(page)).toBe(TITLE);
  await site.settled();
  await still(page, was);
});

test("…and she has gone on, by another message, or the one that waited comes back refused to her box: the recipe is not asked for, now or when she opens again", async ({ page }) => {
  for (const refused of [false, true]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const { site, back } = await comesWhileOneWaits(page, refused);
    if (!refused) {
      await page.fill("#text", "made-up words about something else");
      // Her touch tries at once and fails: the network comes back after that, or the page waits for its next try, 20 s at most.
      await Promise.all([page.waitForEvent("requestfailed", (r) => r.url().endsWith("/cuisine/api/message")), page.click("#send")]);
      expect(address(page)).toBe("");
    }
    await back();
    await expect.poll(() => asks(site)).toEqual(refused ? ["message"] : ["message", "message"]);
    await expect.poll(() => address(page)).toBe("");
    await site.settled();
    expect(asks(site)).not.toContain("recette/made-up/corriger");
    expect(await about(page)).toBeNull();
    if (refused) await expect(page.locator("#text")).toHaveValue("made-up words that waited");
  }
});

test("…and she has touched « Corriger » on another recipe's card: that one's label stays, and the first is not asked for", async ({ page }) => {
  const { site, back } = await comesWhileOneWaits(page);
  await site.on(page, "card/*/correct", () => ({ tapped: "done" }));
  await page.locator(`#thread li[data-card="${CARD}"]`).getByRole("button", { name: WORDS["btn.correct"], exact: true }).evaluate((b) => { (b as HTMLElement).click(); });
  await expect.poll(() => about(page)).toBe(TITLE);
  expect(address(page)).toBe("");
  await back();
  await expect.poll(() => asks(site)).toContain("message");
  await site.settled();
  expect(asks(site)).not.toContain("recette/made-up/corriger");
});

test("the first read of her thread fails and one asked meanwhile brings it: no « Pas de connexion » over a thread that is there", async ({ page }) => {
  const site = new Site(thread(20));
  let release = () => {};
  const gate = new Promise<void>((done) => { release = done; });
  site.cut = async () => { if (site.reads.length > 1) return false; await gate; return true; };
  const opening = site.open(page);
  await expect.poll(() => site.reads.length).toBe(1);
  await expect(page.locator("html")).toHaveAttribute("data-ready", "1");
  await online(page); // asked while the first is on its way
  release();
  await opening;
  await site.settled();
  expect(site.reads.length).toBeGreaterThan(1);
  await expect(page.locator("#note")).toBeHidden();
});

test("« Publier » on a recipe whose label waits, the card that label names far above the page: the label goes in the touch itself; another recipe's stays", async ({ page }) => {
  for (const same of [true, false]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const site = new Site(thread(300)), question = fixed("5".repeat(32), "correct.ask", WORDS["correct.ask"], at(300)), low = "1".repeat(32);
    site.messages.push(question);
    site.corrects = { [question.id]: { title: TITLE, card: CARD, recipe: RECIPE } };
    site.cards = [card({ state: "faite", line: "published", slug: "made-up", done_at: at(6) }), card({ id: low, recipe: same ? RECIPE : "2".repeat(32), turn: line(299).turn, at: at(298), steps: ["Made-up step."] })];
    await site.on(page, "card/*/publish", () => ({ tapped: "done" }), 800);
    await site.open(page);
    await expect(page.locator(`#thread li[data-card="${CARD}"]`)).toHaveCount(0);
    await expect.poll(() => about(page)).toBe(TITLE);
    const shown = await page.locator(`#thread li[data-card="${low}"]`).getByRole("button", { name: WORDS["btn.publish"], exact: true }).evaluate((b) => { (b as HTMLElement).click(); return !(document.querySelector(".asking") as HTMLElement).hidden; });
    expect(shown).toBe(!same);
    await site.settled();
  }
});

test.describe("each way to something at the very start of her thread: the right one, in her view, its question held above her box — and there still after a reload", () => {
  const ASK = { fixed_id: "gap.steps", text: WORDS["gap.steps"] };
  /** What a touch about that recipe writes: the chat's line that waits, at the end. */
  const waits = (site: Site, fixed_id: string, text: string) => {
    const id = `b${idOf(site.messages.length).slice(1)}`;
    site.messages.push(fixed(id, fixed_id, text, new Date().toISOString()));
    site.corrects[id] = { title: TITLE, card: CARD, recipe: RECIPE };
    return id;
  };
  const again = async (page: Page, site: Site) => { await page.goto(ME); await expect.poll(() => about(page)).toBe(TITLE); await site.settled(); expect(await about(page)).toBe(TITLE); };

  test("a line of « À compléter », the site slow: the read that brings the card leaves in the touch, and she is there before the touch is answered", async ({ page }) => {
    const site = new Site(thread(300));
    site.cards = [card()];
    site.todo = [{ recipe_id: RECIPE, title: TITLE, missing: ["steps"], unpublished: false, changed: false, ask: ASK, card: CARD }];
    await site.on(page, `todo/${RECIPE}`, () => ({ card: CARD, ask: { id: waits(site, ASK.fixed_id, ASK.text), ...ASK, title: TITLE } }), 1500);
    await site.open(page);
    await page.evaluate(() => { location.hash = "a-completer"; });
    await page.locator("#todo-list .todo-item").click();
    expect(await about(page)).toBe(TITLE); // the label in the touch itself
    await expect.poll(() => seen(page, CARD), { timeout: 1200, intervals: [30] }).toBe("in her view");
    expect(await page.evaluate(() => (document.getElementById("todo") as HTMLDetailsElement).open)).toBe(false);
    expect(site.reads.at(-1)).toMatchObject({ around: CARD });
    expect(await about(page)).toBe(TITLE); // a read begun before the touch was answered takes no label away
    const stood = await topOf(page, CARD, "card");
    await site.settled();
    expect([await seen(page, CARD), await about(page)]).toEqual(["in her view", TITLE]);
    expect(Math.abs((await topOf(page, CARD, "card")) - stood)).toBeLessThanOrEqual(1);
    await expect(page.locator(".going, .going-line")).toHaveCount(0);
    const now = await held(page);
    expect(now).toEqual(site.messages.filter((m) => !m.fixed_id).slice(-now.length).map((m) => m.id)); // no hole; the question is above her box, not there
    await again(page, site);
  });

  test("the recall's sentence", async ({ page }) => {
    const site = new Site(thread(300)), said = fixed("9".repeat(32), "todo.remind", WORDS["todo.remind"].replace("{titre}", TITLE), at(300));
    site.cards = [card({ steps: ["Made-up step."] })];
    site.messages.push(said);
    site.recalls = { [said.id]: RECIPE };
    await site.on(page, `todo/${RECIPE}`, () => ({ card: CARD, ask: { id: waits(site, "ask.ready", WORDS["ask.ready"]), fixed_id: "ask.ready", text: WORDS["ask.ready"], title: TITLE } }));
    await site.open(page);
    await page.locator("#thread .recall").click();
    await expect.poll(() => page.locator(`#thread li[data-card="${CARD}"]`).count()).toBe(1);
    await site.settled();
    await expect(page.locator(`#thread li[data-card="${CARD}"]`).getByRole("button", { name: WORDS["btn.publish"], exact: true })).toBeInViewport({ ratio: 1 });
    expect(await about(page)).toBe(TITLE);
    await again(page, site);
  });

  for (const [words, param, road, asks] of [[WORDS["fam.edit"], "recette", "corriger", "correct.ask"], [WORDS["fam.ask"], "question", "question", "question.ask"]] as const) {
    test(`« ${words} », from the recipe's own page`, async ({ page }) => {
      const site = new Site(thread(300));
      site.cards = [card({ state: "faite", line: "published", slug: "made-up", done_at: at(6), steps: ["Made-up step."] })];
      await site.on(page, `recette/*/${road}`, () => { waits(site, asks, WORDS[asks]); return { tapped: "done" }; });
      await site.open(page, `${ME}?${param}=made-up`);
      await expect.poll(() => seen(page, CARD)).toBe("in her view");
      await site.settled();
      expect([await seen(page, CARD), await about(page), new URL(page.url()).search]).toEqual(["in her view", TITLE, ""]);
      await expect(page.locator(".asking-words")).toHaveText(plain(WORDS[asks]));
      await again(page, site);
    });
  }

  test("a wish « À regarder »: the page's first read already goes to its card", async ({ page }) => {
    const site = new Site(thread(300));
    site.messages[5] = fixed(idOf(5), "wish.ready", "Made-up: here it is.", at(5));
    site.looks = [{ look: LOOK, preview: `/?apercu=${LOOK}`, turnId: "", after: idOf(5), state: "ouverte" }];
    await site.open(page, `${ME}#regarder-${LOOK}`);
    expect(site.reads[0]).toEqual({ from: null, older: false, around: LOOK });
    await expect.poll(() => seen(page, LOOK, "look")).toBe("in her view");
    await site.settled();
    await expect(page.locator(`#thread li[data-look="${LOOK}"]`).getByRole("button", { name: WORDS["btn.keep"], exact: true })).toBeInViewport({ ratio: 1 });
  });
});

test("the waiting row brings her to the end only from the end (v2.129): a read held back, she goes up, the row arrives and her place does not move; without moving, the row is in her view", async ({ page }) => {
  for (const up of [true, false]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const site = new Site(thread(60)), failed = "7".repeat(32), again = "8".repeat(32);
    site.messages.push({ ...fixed("6".repeat(32), "err.chat", WORDS["err.chat"], at(60)), retry: failed, turn: failed });
    await site.on(page, `turn/${failed}/retry`, () => ({ turn: again }));
    await site.on(page, `turn/${again}`, () => ({ status: "en cours" }));
    await site.open(page);
    await site.settled();
    let release = () => {};
    const gate = new Promise<void>((done) => { release = done; });
    site.hold = () => gate; // the read that would show the turn is held back: only the page's own question about it answers
    site.turn = again;
    await page.locator("#thread .retry").click();
    const was = up ? await scrollTo(page, (await place(page)).top - 300) : null;
    await expect(page.locator("#wait")).toBeAttached({ timeout: 5000 });
    await page.waitForTimeout(200);
    if (was) { await still(page, was); expect((await place(page)).below).toBeGreaterThan(80); }
    else { await expect(page.locator("#wait")).toBeInViewport({ ratio: 1 }); expect((await place(page)).below).toBeLessThan(2); }
    release();
    site.hold = null;
  }
});

test("« Réessayer » answered by a fault of the site: held as « Publier » is while it waits, then said, and hers to touch again (v2.168)", async ({ page }) => {
  const site = new Site(thread(20)), failed = "7".repeat(32), again = page.locator("#thread .retry");
  site.messages.push({ ...fixed("6".repeat(32), "err.chat", WORDS["err.chat"], at(20)), retry: failed, turn: failed });
  await site.open(page);
  await site.settled();
  let answer = () => {};
  const waits = new Promise<void>((done) => { answer = done; });
  await page.route(`**/cuisine/api/turn/${failed}/retry`, async (route) => { await waits; await route.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await again.click();
  await expect(again).toHaveClass(/\bgoing\b/);
  await expect(again).toBeDisabled();
  answer();
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  await expect(again).toBeEnabled();
  await expect(again).not.toHaveClass(/\bgoing\b/);
});

test("a message that waited unsent, stored long ago and far above — its answer had been lost: shown once, where it stands, and no longer as waiting", async ({ page }) => {
  const site = new Site(thread(300)), mine = line(6);
  await page.addInitScript(([id, text]) => {
    if (sessionStorage.getItem("made-up")) return;
    sessionStorage.setItem("made-up", "1");
    localStorage.setItem("cuisine.unsent", JSON.stringify([{ parts: [{ id, text, stored: false }], photos: [], unreadable: [], since: Date.now() }]));
  }, [mine.id, mine.text]);
  await site.on(page, "message", () => ({ stored: true, turn: null }));
  await site.open(page);
  await expect.poll(async () => (await held(page)).filter((id) => id === mine.id).length).toBe(1);
  await site.settled();
  await expect(page.locator("#thread .unsent, #thread .waiting-out")).toHaveCount(0);
  await expect(page.locator("#thread li.elle").filter({ hasText: /^Made-up line 6\./ })).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
});

test("a message that had waited, far above, and a line of her list touched, both asked while a read is on its way: both are brought, neither takes the other's place", async ({ page }) => {
  const site = new Site(thread(300)), mine = line(6);
  site.cards = [card({ turn: line(201).turn, at: at(200) })];
  site.todo = [{ recipe_id: RECIPE, title: TITLE, missing: ["steps"], unpublished: false, changed: false, ask: { fixed_id: "gap.steps", text: WORDS["gap.steps"] }, card: CARD }];
  await page.addInitScript(([id, text]) => {
    localStorage.setItem("cuisine.unsent", JSON.stringify([{ parts: [{ id, text, stored: false }], photos: [], unreadable: [], since: Date.now() }]));
  }, [mine.id, mine.text]);
  await site.on(page, "message", () => ({ stored: true, turn: null }), 1500);
  await site.on(page, `todo/${RECIPE}`, () => ({ card: CARD, ask: null }));
  await site.open(page);
  let release = () => {};
  const gate = new Promise<void>((done) => { release = done; });
  site.hold = () => gate;
  await online(page); // a read on its way, held back while the two others are asked
  await expect.poll(() => page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull(); // her message is stored: the first of them
  await page.evaluate(() => { location.hash = "a-completer"; });
  await page.locator("#todo-list .todo-item").click(); // the second, whose card stands lower than her message
  site.hold = null;
  release();
  await expect.poll(async () => (await held(page)).filter((id) => id === mine.id).length).toBe(1);
  await site.settled();
  expect([...new Set(site.reads.map((r) => r.around).filter(Boolean))]).toEqual([mine.id, CARD]); // (the card once more, maybe: after her touch is answered)
  await expect(page.locator("#thread .unsent, #thread .waiting-out")).toHaveCount(0);
  expect(await seen(page, CARD)).toBe("in her view");
});

test("a short thread: a handful of messages, and exactly forty, have no row and ask for nothing above", async ({ page }) => {
  const welcome = (["welcome.1", "welcome.2", "welcome.4", "welcome.3"] as const).map((id, k) => fixed(idOf(k), id, WORDS[id], at(k)));
  for (const messages of [welcome, thread(40)]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const site = new Site(messages);
    await site.open(page);
    if (messages === welcome) expect((await place(page)).top).toBe(0);
    else await scrollTo(page, 0);
    await site.settled();
    await expect(row(page)).toHaveCount(0);
    expect(await held(page)).toEqual(messages.map((m) => m.id));
    expect(site.up()).toBe(0);
  }
});

test("the last forty are all the chat's: the page opens on them, and goes up as any other", async ({ page }) => {
  const site = new Site([...thread(100), ...Array.from({ length: 40 }, (_, i) => ({ ...line(101 + 2 * i), id: idOf(1000 + i), at: at(200 + i) }))]);
  await site.open(page);
  expect(await held(page)).toEqual(site.messages.slice(-40).map((m) => m.id));
  await expect(page.locator("#wait")).toHaveCount(0);
  const was = await scrollTo(page, 0);
  await expect.poll(async () => (await held(page)).length).toBe(80);
  await still(page, was);
});

test("the page begins in the middle of a turn: a card replaced within that turn is still not drawn, and the one that stayed is under the turn's last line", async ({ page }) => {
  const site = new Site(thread(101)), turn = line(59).turn; // the page begins at 61
  site.messages[61] = { ...line(61), turn };
  site.cards = [card({ id: "1".repeat(32), turn, at: at(58), state: "remplacée", line: "replaced" }), card({ turn, at: at(58) })];
  await site.open(page);
  expect((await held(page))[0]).toBe(idOf(61));
  await expect(page.locator("#thread li.card")).toHaveCount(1);
  expect(await page.locator("#thread li.card").evaluate((li) => (li.previousElementSibling as HTMLElement).dataset.id)).toBe(idOf(61));
});

test("the card of a recipe set aside before it was ever published: folded, « Mise de côté » (v2.159), and no line says a newer one took its place", async ({ page }) => {
  const site = new Site(thread(41));
  site.cards = [card({ turn: line(39).turn, at: at(39), state: "remplacée", line: "aside" })];
  await site.open(page);
  const folded = page.locator(`#thread li[data-card="${CARD}"] .rcard.folded`);
  await expect(folded.locator(".rc-title")).toHaveText(TITLE);
  await expect(folded.locator(".rc-state")).toHaveText(WORDS["card.aside"]); // « Mise de côté », a new string […], on its card and in the search
  await expect(folded).not.toContainText(WORDS["card.old"]);
  await expect(folded.locator("button")).toHaveCount(0);
});

test("« Encore n autres… » after her answer, though the card she was asked about is far above the page", async ({ page }) => {
  const site = new Site(thread(300)), question = fixed("5".repeat(32), "gap.steps", WORDS["gap.steps"], at(300)), reply = { ...line(303), id: idOf(303) };
  site.messages.push(question, { ...line(302), text: "Made-up steps." }, reply);
  site.corrects = { [question.id]: { title: TITLE, card: CARD, recipe: RECIPE } };
  site.cards = [card({ state: "remplacée", line: "replaced" }), card({ id: "1".repeat(32), version: 2, turn: reply.turn, at: at(302), steps: ["Made-up step."] })];
  site.todo = [{ recipe_id: "2".repeat(32), title: "Made-up other", missing: ["steps"], unpublished: false, changed: false, ask: { fixed_id: "gap.steps", text: WORDS["gap.steps"] }, card: null }];
  await site.open(page);
  await expect(page.locator(`#thread li[data-card="${CARD}"]`)).toHaveCount(0);
  await expect(page.locator("#thread .left")).toHaveText(WORDS["todo.left"]);
});
