// Search in her chat (design/decisions.md, part D), in a real browser: the screen over her thread, a found
// message, the way back. Her thread and the site's answers are this file's own, made up and answered in the browser;
// what the site finds is test/search.test.ts's. Chromium at a phone's size: not a phone, and whether an iPhone gives
// its keyboard at the first touch is for a real one.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, plain } from "./fixtures.mjs";

const ME = "/cuisine/", CARD = "c".repeat(32), RECIPE = "d".repeat(32);
type Span = [number, number];
type Message = { id: string; who: string; text: string; fixed_id: null; photos: string[]; shapes: Span[]; unreadable: number; retry: null; turn: string | null; at: string };
const idOf = (k: number) => k.toString(16).padStart(32, "0");
const at = (k: number) => new Date(Date.UTC(2020, 0, 1) + k * 60_000).toISOString();
const line = (k: number, text = `Made-up line ${k}.${" It goes on a little, for a second line or a third.".repeat(k % 4)}`): Message =>
  ({ id: idOf(k), who: k % 2 ? "chat" : "elle", text, fixed_id: null, photos: [], shapes: [], unreadable: 0, retry: null, turn: k % 2 ? `a${idOf(k).slice(1)}` : null, at: at(k) });
const places = (text: string, word: string): Span[] => [...text.matchAll(new RegExp(word, "gi"))].map((m) => [m.index, m.index + word.length]);
const card = { id: CARD, kind: "recette", state: "ouverte", recipe: RECIPE, version: 1, turn: line(5).turn, at: at(4), line: "draft", done_at: null, version_at: at(4), slug: null, gap: null, title: "Made-up old tart", category: "Desserts",
  serves: "6", time: "", ingredients: [{ text: "6 poires", unsure: false }], steps: [], tip: "", story: "", photos: [] };

type Row = { id: string; title: string; marks: Span[]; line: { text: string; marks: Span[] } | null; where: string; slug: string | null; card: string | null };
const recipe = (n: number, title: string, more: Partial<Row> = {}): Row => ({ id: `e${idOf(n).slice(1)}`, title, marks: places(title, "poire"), line: null, where: "live", slug: `made-up-${n}`, card: null, ...more });

/** Her site, made up. */
class Site {
  asked: string[] = [];
  events: { kind: string; data: Record<string, unknown> }[] = [];
  recipes: Row[] = [];
  found: { recipes?: number; messages?: number } = {};
  /** Before a search is answered; it may answer in its place. */
  before: (word: string, route: Route) => Promise<boolean | void> = async () => {};
  posted: string[] = [];
  avis: { message: string; value: null } | null = null;
  /** Before a read of her thread is answered. */
  held: (q: URLSearchParams) => Promise<void> = async () => {};
  messages: Message[];
  constructor(messages: Message[]) { this.messages = messages; }

  result(word: string) {
    const messages = this.messages.filter((m) => m.text.toLowerCase().includes(word.toLowerCase())).reverse().map((m) => {
      const first = m.text.toLowerCase().indexOf(word.toLowerCase()), from = Math.max(0, first - 50), text = m.text.slice(from, from + 140).replace(/\n/g, " ");
      return { id: m.id, who: m.who, at: m.at, text, marks: places(text, word), inText: places(m.text, word) };
    });
    return { recipes: this.recipes.slice(0, 30), messages: messages.slice(0, 30), found: { recipes: this.found.recipes ?? this.recipes.length, messages: this.found.messages ?? messages.length } };
  }
  async open(page: Page, address = ME) {
    await page.route("**/cuisine/api/event", async (route) => { this.events.push(route.request().postDataJSON()); await route.fulfill({ json: {} }); });
    await page.route("**/cuisine/api/message", async (route) => {
      const { id, text } = route.request().postDataJSON();
      this.posted.push(text);
      this.messages.push({ ...line(0, text), id, at: new Date().toISOString() });
      await route.fulfill({ json: { stored: true, turn: null } });
    });
    await page.route("**/cuisine/api/avis", (route) => route.fulfill({ json: {} }));
    await page.route("**/cuisine/api/thread*", async (route) => {
      const q = new URL(route.request().url()).searchParams;
      await this.held(q);
      const all = this.messages, of = (id: string | null) => (id === CARD ? 5 : all.findIndex((m) => m.id === id));
      const from = of(q.get("from")), around = of(q.get("around")), ends = [from < 0 ? -1 : Math.max(0, from - (q.get("older") ? 40 : 0)), around < 0 ? -1 : Math.max(0, around - 20)].filter((i) => i >= 0);
      const begin = ends.length ? Math.min(...ends) : Math.max(0, all.length - 40), messages = all.slice(begin);
      return route.fulfill({ json: { now: new Date().toISOString(), messages, older: begin > 0, cards: begin <= 5 ? [card] : [], looks: [], turn: null, todo: [], avis: this.avis, corrects: {}, recalls: {}, wishes: 0 } });
    });
    await page.route("**/cuisine/api/search", async (route) => {
      const { q } = route.request().postDataJSON();
      this.asked.push(q);
      if (await this.before(q, route)) return;
      await route.fulfill({ json: this.result(q) }).catch(() => {}); // dropped by the page meanwhile
    });
    await page.goto(address);
    await expect(page.locator("#thread li").first()).toBeAttached();
  }
}
const thread = (n: number, more: Record<number, string> = {}) => Array.from({ length: n }, (_, k) => line(k, more[k]));
const settle = (page: Page, ms = 400) => page.waitForTimeout(ms);
const rows = (page: Page, what = "messages") => page.locator(`section[aria-labelledby="find-${what}"] .find-row`);
const look = async (page: Page, word: string) => { await page.click("#find-open"); await page.fill("#find-word", word); };
/** The first whole line of her thread in view, and where. */
const reading = (page: Page) => page.evaluate(() => {
  const view = document.getElementById("scroller")!.getBoundingClientRect(), li = [...document.querySelectorAll<HTMLElement>("#thread > li[data-id]")].find((l) => l.getBoundingClientRect().top >= view.top)!;
  return { id: li.dataset.id!, top: li.getBoundingClientRect().top };
});
const topOf = (page: Page, id: string) => page.evaluate((i) => document.querySelector(`#thread li[data-id="${i}"]`)?.getBoundingClientRect().top ?? NaN, id);
/** How far down her view the first word marked in the thread stands, from 0 to 1. */
const down = (page: Page) => page.evaluate(() => { const v = document.getElementById("scroller")!.getBoundingClientRect(), m = document.querySelector("#thread mark.found"); return m ? (m.getBoundingClientRect().top - v.top) / v.height : NaN; });
const marks = (page: Page) => page.locator("#thread mark.found").allTextContents();
const menuAt = (page: Page) => page.locator("#menu").evaluate((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top]; });

test("the screen: the field has the focus in the touch, « Menu » does not move, each state its words, one read once she stops", async ({ page }) => {
  const site = new Site(thread(60, { 40: "Des poires au sirop", 41: "Trois poires, puis une poire." }));
  site.recipes = [recipe(1, "Tarte aux poires"), recipe(2, "Crumble", { line: { text: "2 poires", marks: [[2, 7]] }, where: "draft", slug: null, card: CARD }),
    recipe(3, "Poires au vin", { where: "withdrawn", slug: null, card: CARD }), recipe(4, "Poires oubliées", { where: "aside", slug: null, card: CARD })];
  await site.open(page);
  const menu = await menuAt(page);
  // The very touch: before anything is awaited.
  expect(await page.evaluate(() => { document.getElementById("find-open")!.click(); return document.activeElement!.id; })).toBe("find-word");
  expect(await menuAt(page)).toEqual(menu);
  await expect(page.locator(".ehead h1")).toHaveText(WORDS["find.name"]);
  for (const id of ["scroller", "to-end", "box"]) expect(await page.locator(`#${id}`).evaluate((n) => (n as HTMLElement).inert), id).toBe(true);
  await expect(page.locator("#find-out")).toHaveText(WORDS["find.ask"] + WORDS["find.where"]);
  await page.keyboard.type("p");
  await expect(page.locator("#find-out")).toHaveText(WORDS["find.one"]);
  await page.keyboard.type("oire", { delay: 60 });
  await expect(rows(page)).toHaveCount(2);
  expect(site.asked).toEqual(["poire"]);
  await expect(rows(page, "recipes")).toHaveCount(3);
  expect((await rows(page).allTextContents()).map(plain)).toEqual([`${WORDS["find.agent"]} 1er janvier 2020 Trois poires, puis une poire.`, `${WORDS["find.you"]} 1er janvier 2020 Des poires au sirop`]);
  await page.getByRole("button", { name: WORDS["find.more.recipes"] }).click();
  expect((await rows(page, "recipes").allTextContents()).map((t) => plain(t).trim())).toEqual(["Tarte aux poires", `Crumble 2 poires ${WORDS["card.draft"]}`, `Poires au vin ${WORDS["withdraw.done"]}`, `Poires oubliées ${WORDS["card.aside"]}`]);
  await expect(rows(page, "recipes").nth(3)).toBeFocused();
  expect(await rows(page, "recipes").nth(1).locator("mark").allTextContents()).toEqual(["poire"]);
  await expect(page.locator("#find-said")).toHaveText(`${WORDS["find.recipes"]} : 4. ${WORDS["find.messages"]} : 2`);
  await page.keyboard.press("Tab");
  // The keyboard's own key: the keyboard down, the results there.
  await page.locator("#find-word").press("Enter");
  expect(await page.evaluate(() => document.activeElement!.id)).not.toBe("find-word");
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole("button", { name: WORDS["find.clear"] }).click();
  await expect(page.locator("#find-out")).toHaveText(WORDS["find.ask"] + WORDS["find.where"]);
  await expect(page.locator("#find-word")).toBeFocused();
  site.recipes = []; // the made-up site gives the same recipes whatever the word: here it has none
  await page.fill("#find-word", "introuvable");
  await expect(page.locator("#find-out")).toHaveText(WORDS["find.none"] + WORDS["find.none.how"]);
});

test("a Safari with no `inert` (before 15.5): what lies under her search is unseen while it is open, and seen again once closed", async ({ page }) => {
  await page.addInitScript(() => { delete (HTMLElement.prototype as { inert?: boolean }).inert; });
  const site = new Site(thread(12));
  await site.open(page);
  const under = () => page.evaluate(() => ["scroller", "to-end", "box"].map((id) => document.getElementById(id)!.style.visibility));
  await page.click("#find-open");
  expect(await under()).toEqual(["hidden", "hidden", "hidden"]);
  await page.locator("#find-close").click();
  expect(await under()).toEqual(["", "", ""]);
});

test("an answer to « po » that comes after the one to « poulet » changes nothing; over 400 ms the wait is said, the results before it still there and not moved", async ({ page }) => {
  const site = new Site(thread(40, { 10: "du poulet", 12: "un poireau" }));
  await site.open(page);
  site.before = async (word) => { if (word === "po") await new Promise((r) => setTimeout(r, 1500)); };
  await look(page, "po");
  await expect.poll(() => site.asked).toEqual(["po"]);
  await page.fill("#find-word", "poulet");
  await expect(rows(page)).toHaveCount(1);
  await settle(page, 1600);
  await expect(rows(page)).toHaveCount(1);
  site.before = () => new Promise((r) => setTimeout(r, 1200));
  const top = () => rows(page).first().evaluate((n) => n.getBoundingClientRect().top), was = await top();
  await page.fill("#find-word", "poulets");
  await expect(page.locator("#find-wait")).toHaveText(WORDS["find.wait"]);
  await expect(rows(page)).toHaveCount(1);
  expect(await top()).toBe(was);
  await expect(page.locator("#find-out")).toContainText(WORDS["find.none"]);
  await expect(page.locator("#find-wait")).toHaveText("");
});

test("the network cut, then « Réessayer »; a word the site refuses is nothing found; signed out: the door", async ({ page }) => {
  const site = new Site(thread(40, { 10: "du poulet" }));
  await site.open(page);
  site.before = async (_, route) => { await route.abort("connectionfailed"); return true; };
  await look(page, "poulet");
  await expect(page.locator("#find-out")).toContainText(WORDS["find.failed"]);
  site.before = async () => {};
  await page.locator("#find-out").getByRole("button", { name: WORDS["btn.retry"] }).click();
  await expect(rows(page)).toHaveCount(1);
  site.before = async (_, route) => { await route.fulfill({ status: 400, json: { error: "bad_search" } }); return true; };
  await page.fill("#find-word", "un deux trois quatre cinq six sept huit neuf");
  await expect(page.locator("#find-out")).toContainText(WORDS["find.none.how"]);
  await page.route("**/porte", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: "made-up door" }));
  site.before = async (_, route) => { await route.fulfill({ status: 401, json: { error: "signin" } }); return true; };
  await page.fill("#find-word", "tarte");
  await page.waitForURL("**/porte");
});

test("ten more rows at a touch, the focus on the first new one; « Tu peux préciser le mot. » once all that was sent is shown and more was found", async ({ page }) => {
  const site = new Site(thread(60, Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, `rutabaga ${i}`]))));
  site.found = { messages: 80 };
  await site.open(page);
  await look(page, "rutabaga");
  const more = page.getByRole("button", { name: WORDS["find.more.messages"] }), many = page.getByText(WORDS["find.many"]);
  for (const [n, next] of [[3, 13], [13, 23], [23, 24]] as const) {
    await expect(rows(page)).toHaveCount(n);
    await expect(many).toBeHidden();
    await more.click();
    await expect(rows(page)).toHaveCount(next);
    await expect(rows(page).nth(n)).toBeFocused();
  }
  await expect(more).toBeHidden();
  await expect(many).toBeVisible();
  expect(site.asked).toEqual(["rutabaga"]);
});

test("a message at number 5 of 1,000: in view, a third of the way down, marked; « ‹ Résultats »: the same rows, the same place; « Derniers messages »: the end, nothing marked", async ({ page }) => {
  const words = "Alors, la mirabelle : lave-la.\n\n  Puis coupe la mirabelle en deux, dis-moi.  \n\nEt une demi-mirabelle « pour voir »";
  const site = new Site(thread(1000, { 5: words, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [900 + i, `mirabelle ${i}`])) }));
  await site.open(page);
  await look(page, "mirabelle");
  for (const n of [13, 21]) { await page.getByRole("button", { name: WORDS["find.more.messages"] }).click(); await expect(rows(page)).toHaveCount(n); }
  await rows(page).last().scrollIntoViewIfNeeded();
  const place = () => page.evaluate(() => document.getElementById("find-out")!.scrollTop), was = await place();
  expect(was).toBeGreaterThan(0);
  await rows(page).last().click();
  await expect(page.locator("#find")).toBeHidden();
  await settle(page);
  expect(await marks(page)).toEqual(["mirabelle", "mirabelle", "mirabelle"]);
  const text = await page.locator(`#thread li[data-id="${idOf(5)}"]`).evaluate((n) => n.textContent);
  expect(plain(text)).toBe(words.split(/\n\s*\n/).map((p) => p.trim()).join(""));
  expect(Math.abs((await down(page)) - 1 / 3)).toBeLessThan(0.02);
  const end = page.locator("#to-end");
  await expect(end).toHaveText(WORDS["find.end"]);
  await expect(page.locator("#find-back")).toHaveText(WORDS["find.back"]);
  // Older messages come above, and a new one lands: she is not moved, the marks are put back.
  const first = await topOf(page, idOf(5));
  site.messages.push(line(1001, "Made-up new reply."));
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect(page.locator("#thread")).toContainText("Made-up new reply.");
  await settle(page);
  expect(Math.abs((await topOf(page, idOf(5))) - first)).toBeLessThanOrEqual(1);
  expect(await marks(page)).toHaveLength(3);

  await page.click("#find-back");
  await expect(rows(page)).toHaveCount(21);
  expect(await place()).toBe(was);
  expect(await page.evaluate(() => document.activeElement!.id)).not.toBe("find-word");
  await rows(page).last().click();
  await end.click();
  await expect(end).toBeHidden();
  expect(await marks(page)).toEqual([]);
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight; })).toBeLessThanOrEqual(1);
  await expect(page.locator("#find-open")).toBeVisible();
  await expect(page.locator(".ehead h1")).toHaveText(WORDS["head.title"]);
  expect(site.events.filter((e) => e.kind === "recherche").map((e) => e.data)).toEqual(Array(2).fill({ words: "mirabelle", recipes: 0, messages: 21, opened: idOf(5) }));
});

test("a row touched while a read of her thread is failing: the read that follows brings the message, and nothing says it did not work", async ({ page }) => {
  const site = new Site(thread(300, { 5: "du poulet" }));
  await site.open(page);
  await look(page, "poulet");
  await expect(rows(page)).toHaveCount(1);
  let fail = () => {}, caught = false;
  const failing = new Promise<void>((done) => { fail = done; });
  await page.route("**/cuisine/api/thread*", async (route) => {
    if (caught) return route.fallback();
    caught = true;
    await failing;
    await route.abort("connectionfailed");
  });
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect.poll(() => caught).toBe(true);
  await rows(page).first().click();
  fail();
  await expect(page.locator(`#thread li[data-id="${idOf(5)}"] mark.found`)).toBeInViewport();
  await expect(page.locator("#note")).toBeHidden();
});

test("a message of 3,000 characters whose word is at its end: a third of the way down, never the message's top; a word marked across a compound", async ({ page }) => {
  const long = `${"Made-up words that go on. ".repeat(115)}Et le sous-chef 180g-x arrive.${" Fin.".repeat(60)}`;
  const site = new Site(thread(200, { 101: long }));
  await site.open(page);
  site.before = async (_, route) => {
    const at = (w: string): Span => [long.indexOf(w), long.indexOf(w) + w.length];
    await route.fulfill({ json: { recipes: [], messages: [{ id: idOf(101), who: "chat", at: at_(101), text: "… le sous-chef 180g-x arrive", marks: [[5, 14]], inText: [at("sous-chef"), at("180g")] }], found: { recipes: 0, messages: 1 } } });
    return true;
  };
  const at_ = at;
  await look(page, "sous-chef 180");
  await rows(page).first().click();
  await settle(page);
  expect((await marks(page)).join("")).toBe("sous-chef180g");
  expect(Math.abs((await down(page)) - 1 / 3)).toBeLessThan(0.02);
  expect(await topOf(page, idOf(101))).toBeLessThan(0);
});

test("« Fermer »: the line she was reading, to the pixel, whatever landed meanwhile; her half-written words are there; a message sent from a found one ends the search", async ({ page }) => {
  const site = new Site(thread(120, { 100: "du poulet" }));
  await site.open(page);
  await page.fill("#text", "made-up half-written");
  await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 900; });
  await settle(page, 700);
  const was = await reading(page);
  await look(page, "poulet");
  site.messages.push(line(121, "Made-up reply under the cover."));
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect(page.locator("#thread")).toContainText("Made-up reply under the cover.");
  await page.click("#find-close");
  await settle(page);
  expect(Math.abs((await topOf(page, was.id)) - was.top)).toBeLessThanOrEqual(1);
  expect(await page.inputValue("#text")).toBe("made-up half-written");
  // …and through a found message.
  await look(page, "poulet");
  await rows(page).first().click();
  await expect(page.locator("#find-back")).toBeVisible();
  await page.click("#find-back");
  await page.click("#find-close");
  await settle(page);
  expect(Math.abs((await topOf(page, was.id)) - was.top)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => sessionStorage.getItem("cuisine.find"))).toBeNull();
  await look(page, "poulet");
  expect(await page.locator("#find-word").inputValue()).toBe("poulet");
  await rows(page).first().click();
  await expect(page.locator("#find-back")).toBeVisible();
  await page.click("#send");
  await expect(page.locator("#find-back")).toBeHidden();
  expect(await marks(page)).toEqual([]);
  await expect.poll(() => site.posted).toEqual(["made-up half-written"]);
});

test("a recipe that is not online: its card in her thread, by its top; a message that has left since: her thread at its end, the search ended, nothing said", async ({ page }) => {
  const site = new Site(thread(300, { 20: "du poulet" }));
  site.recipes = [recipe(1, "Made-up old tart", { where: "draft", slug: null, card: CARD })];
  await site.open(page);
  await look(page, "poulet");
  await rows(page, "recipes").first().click();
  await expect(page.locator(`#thread li[data-card="${CARD}"]`)).toBeInViewport();
  await page.click("#find-back");
  site.messages = site.messages.filter((m) => m.id !== idOf(20));
  // The page may hold it still: her thread is loaded again from its end, as on another day.
  await page.reload();
  await look(page, "poulet");
  site.before = async () => {};
  await expect(page.locator("#find-out")).toContainText("Made-up old tart");
  site.messages.splice(20, 0, line(20, "du poulet"));
  await page.fill("#find-word", "du poulet");
  await expect(rows(page)).toHaveCount(1);
  site.messages = site.messages.filter((m) => m.id !== idOf(20));
  await rows(page).first().click();
  await expect(page.locator("#find-open")).toBeFocused();
  await expect(page.locator("#note")).toBeHidden();
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight; })).toBeLessThanOrEqual(1);
});

/** A recipe's page as her signed-in phone gets it: its first way back, the foot's, « Menu » and its script, taken from her chat's own page. */
async function recipePages(page: Page) {
  const script = await page.locator('script[src*="menu-"]').getAttribute("src"), panel = await page.locator("#panel").evaluate((n) => n.outerHTML);
  await page.route("**/recette/*", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><a class="menu" id="menu" href="/cuisine/menu">Menu</a><a class="back" href="/" data-find="${WORDS["find.back"]}"><svg></svg>${WORDS["fam.back"]}</a><p>made up</p>`
    + `<a class="group backrow" href="/">${WORDS["fam.back"]}</a>${panel}<script src="/cuisine/${script}"></script>` }));
}

test("a recipe online: its page, « Résultats » in the place of its first way back, then the same rows, the same place; « Fermer » after it: the line she was reading", async ({ page }) => {
  const site = new Site(thread(300));
  site.recipes = Array.from({ length: 12 }, (_, i) => recipe(i, `Poires ${i}`));
  await site.open(page);
  await recipePages(page);
  await page.fill("#text", "made-up half-written");
  await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 1500; });
  await settle(page, 700);
  const was = await reading(page);
  await look(page, "poire");
  await page.getByRole("button", { name: WORDS["find.more.recipes"] }).click();
  await rows(page, "recipes").nth(10).scrollIntoViewIfNeeded();
  const top = await page.evaluate(() => document.getElementById("find-out")!.scrollTop);
  await rows(page, "recipes").nth(10).click();
  await page.waitForURL("**/recette/made-up-10");
  expect(page.url()).not.toContain("poire");
  const back = page.locator(".back");
  await expect(back).toHaveText(WORDS["find.back"]);
  await expect(page.locator(".backrow")).toHaveText(WORDS["fam.back"]);
  await back.click();
  await expect(rows(page, "recipes")).toHaveCount(12);
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.inputValue("#find-word")).toBe("poire");
  expect(await page.evaluate(() => [document.getElementById("find-out")!.scrollTop, document.activeElement!.id])).toEqual([top, ""]);
  await page.click("#find-close");
  await settle(page, 900);
  expect(Math.abs((await topOf(page, was.id)) - was.top)).toBeLessThanOrEqual(1);
  expect(await page.inputValue("#text")).toBe("made-up half-written");

  // The browser's own way back finds the results too; another recipe, or the foot's row, knows nothing of the search.
  await look(page, "poire");
  await rows(page, "recipes").first().click();
  await page.waitForURL("**/recette/made-up-0");
  await page.goBack();
  await expect(rows(page, "recipes").first()).toBeVisible();
  await rows(page, "recipes").first().click();
  await page.waitForURL("**/recette/made-up-0");
  await page.goto("/recette/made-up-5");
  await expect(back).toHaveText(WORDS["fam.back"]);
  await page.goto("/recette/made-up-0");
  await expect(back).toHaveText(WORDS["find.back"]);
  await page.evaluate(() => { document.addEventListener("click", (e) => e.preventDefault()); });
  await page.locator(".backrow").click();
  expect(await page.evaluate(() => sessionStorage.getItem("cuisine.find"))).toBeNull();
});

for (const writes of [false, true]) {
  test(`« Fermer » at once after a recipe's page, her thread still on its way: her words and her photo are there, ${writes ? "and a message she sends meanwhile keeps her at the end" : "then the line she was reading, older than the last forty"}`, async ({ page }) => {
    const site = new Site(thread(300));
    site.recipes = [recipe(1, "Poires")];
    await site.open(page);
    await recipePages(page);
    for (let up = 0; up < 2; up++) { await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 0; }); await settle(page, 700); }
    await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 200; });
    await settle(page, 700);
    const was = await reading(page);
    expect(parseInt(was.id, 16)).toBeLessThan(255);
    await page.fill("#text", "made-up half-written");
    await page.evaluate(([message, photo]) => localStorage.setItem("cuisine.draft", JSON.stringify({ text: "made-up half-written", message, photos: [{ id: photo, state: "stored" }] })), [idOf(9000), idOf(9001)]);
    await look(page, "poire");
    await rows(page, "recipes").first().click();
    await page.waitForURL("**/recette/made-up-1");

    let first = () => {}, second = () => {};
    const [firstHeld, secondHeld] = [new Promise<void>((done) => (first = done)), new Promise<void>((done) => (second = done))];
    site.held = (q) => (q.get("around") ? secondHeld : firstHeld);
    await page.locator(".back").click();
    await expect(page.locator("#find-close")).toBeVisible();
    await expect(page.locator("#thread > li")).toHaveCount(0);
    await page.click("#find-close");
    expect(await page.inputValue("#text")).toBe("made-up half-written");
    await expect(page.locator("#tray > li")).toHaveCount(1);
    first();
    await expect(page.locator("#thread > li[data-id]").first()).toBeAttached();
    if (writes) {
      await page.click("#send");
      await expect.poll(() => site.posted).toEqual(["made-up half-written"]);
    }
    second();
    await settle(page, 900);
    if (writes) await expect(page.locator("#thread .me.said").filter({ hasText: "made-up half-written" })).toBeInViewport();
    else expect(Math.abs((await topOf(page, was.id)) - was.top)).toBeLessThanOrEqual(1);
  });
}

/** An iPhone's keyboard, as the page hears of it: what is seen is shorter by so much. Not a phone. */
const keyboard = (page: Page, px: number) => page.evaluate((k) => {
  Object.defineProperty(window.visualViewport!, "height", { configurable: true, get: () => window.innerHeight - k });
  window.visualViewport!.dispatchEvent(new Event("resize"));
}, px);
/** A finger's touch on an iPhone: the field keeps the focus until the page's own script takes it away. */
const finger = (page: Page, what: string) => page.evaluate((sel) => document.querySelector<HTMLElement>(sel)!.click(), what);
const slides = async (page: Page) => { for (const px of [200, 100, 0]) { await settle(page, 80); await keyboard(page, px); } await settle(page); };

test("a found message touched with the keyboard up: a third of the way down her view once the keyboard has gone; the screen reader's place is « Résultats »", async ({ page }) => {
  const site = new Site(thread(200, { 101: `${"Made-up words that go on. ".repeat(60)}du poulet` }));
  await site.open(page);
  await look(page, "poulet");
  await expect(rows(page)).toHaveCount(1);
  await keyboard(page, 300);
  await finger(page, "#find-out .find-row");
  await expect(page.locator("#find")).toBeHidden();
  await slides(page);
  expect(Math.abs((await down(page)) - 1 / 3)).toBeLessThan(0.02);
  await expect(page.locator("#find-back")).toBeFocused();
});

test("« Fermer » while the keyboard slides away, from the thread's end: she is at its end, and the next reply is shown to her", async ({ page }) => {
  const site = new Site(thread(120));
  await site.open(page);
  await look(page, "introuvable");
  await keyboard(page, 300);
  await finger(page, "#find-close");
  await slides(page);
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight; })).toBeLessThanOrEqual(1);
  await expect(page.locator("#to-end")).toBeHidden();
  site.messages.push(line(121, "Made-up next reply."));
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect(page.locator("#thread li").filter({ hasText: "Made-up next reply." })).toBeInViewport();
});

test("a reason touched under the thumb down is a message of hers: it ends the search", async ({ page }) => {
  const site = new Site(thread(60, { 58: "du poulet" }));
  site.avis = { message: idOf(59), value: null };
  await site.open(page);
  await look(page, "poulet");
  await rows(page).first().click();
  await expect(page.locator("#find-back")).toBeVisible();
  await page.locator(".thumb.down").click();
  await page.locator(".avis-choice").first().click();
  await expect.poll(() => site.posted.length).toBe(1);
  await expect(page.locator("#find-back")).toBeHidden();
  expect(await marks(page)).toEqual([]);
});

test("the phone refuses the tab's store: the way back is « Toutes les recettes », and nothing else breaks", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "sessionStorage", { get() { throw new Error("made-up refusal"); } }); });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const site = new Site(thread(60));
  site.recipes = [recipe(1, "Poires")];
  await site.open(page);
  await recipePages(page);
  await look(page, "poire");
  await rows(page, "recipes").first().click();
  await page.waitForURL("**/recette/*");
  await expect(page.locator(".back")).toHaveText(WORDS["fam.back"]);
  await page.locator("#menu").click();
  await expect(page.locator("#panel")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the row of « Menu » she is on closes the search and puts her back; marks and titles are text, never read as HTML", async ({ page }) => {
  const nasty = `poulet <img src=x onerror="document.title='broken'"> & <b>gras</b>`;
  const site = new Site(thread(60, { 50: nasty, 51: nasty }));
  site.recipes = [recipe(1, nasty, { marks: [[0, 6]] })];
  await site.open(page);
  const was = await reading(page);
  await look(page, "poulet");
  await expect(rows(page)).toHaveCount(2);
  expect(await page.locator("#find-out img, #find-out .find-text b b").count()).toBe(0);
  expect(plain(await rows(page, "recipes").first().textContent())).toContain(nasty);
  await rows(page).first().click();
  expect(await marks(page)).toEqual(["poulet"]);
  expect(await page.locator("#thread img").count()).toBe(0);
  await page.click("#find-back");
  await page.click("#menu");
  await page.locator('#panel a[aria-current="page"]').click();
  await expect(page.locator("#find")).toBeHidden();
  await settle(page);
  expect(Math.abs((await topOf(page, was.id)) - was.top)).toBeLessThanOrEqual(1);
});

for (const width of [320, 375, 393, 834]) for (const size of ["normal", "grand", "tres-grand"]) {
  test(`${width} px, the text ${size}, the keyboard's strip up: the field and the way out in view, nothing sideways, « Menu » at its place, each touch 48 px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const site = new Site(thread(120, { 100: `du poulet ${"tresLongMotSansEspace".repeat(9)}` }));
    site.recipes = [recipe(1, `Poulet ${"tresLongMotSansEspace".repeat(6)}`, { marks: [[0, 6]] }), recipe(2, "Made-up", { line: { text: "un poulet", marks: [[3, 9]] }, where: "withdrawn", slug: null, card: CARD })];
    await site.open(page);
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/size-\S+/, `size-${s}`); }, size);
    const menu = await menuAt(page);
    await look(page, "poulet");
    await expect(rows(page)).toHaveCount(1);
    // The keyboard as the page is told of it: a strip written on the page alone goes at the first focus lost, under the very touch on a row.
    await page.evaluate(() => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - 300, configurable: true }); vv.dispatchEvent(new Event("resize")); });
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--kb"))).toBe("300px");
    const fits = () => page.evaluate(() => {
      const seen = [...document.querySelectorAll<HTMLElement>("#find-word, .find-acts > button, .find-row, .find-more, #find-clear")].filter((n) => n.offsetParent);
      return { wide: document.documentElement.scrollWidth <= innerWidth && document.getElementById("find-out")!.scrollWidth <= document.getElementById("find-out")!.clientWidth,
        small: seen.filter((n) => n.getBoundingClientRect().height < 47.5).map((n) => n.id || n.className),
        out: seen.filter((n) => { const r = n.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5; }).map((n) => n.id || n.className),
        under: document.getElementById("find")!.getBoundingClientRect().top - document.querySelector(".ehead")!.getBoundingClientRect().bottom };
    });
    // The search's name stays beside « Menu » on one line, everywhere but 320 px with larger letters (two lines before the dress too).
    if (width > 320 || size === "normal") expect(await page.locator(".ehead").evaluate((e) => e.getBoundingClientRect().height)).toBe(CHAT ? 68 : 60);
    expect(await fits()).toEqual({ wide: true, small: [], out: [], under: 0 });
    expect(await menuAt(page)).toEqual(menu);
    await expect(page.locator("#find-word")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#find-close")).toBeInViewport({ ratio: 1 });
    // The name in the bar and the touch beside it never lie on each other.
    const apart = () => page.evaluate(() => { const [h, b] = [document.querySelector(".ehead h1")!, [...document.querySelectorAll<HTMLElement>(".find-acts > button")].find((n) => !n.hidden)!].map((n) => n.getBoundingClientRect()); return h!.width < 2 || h!.right <= b!.left || h!.top >= b!.bottom - 12; });
    expect(await apart()).toBe(true);
    await rows(page).first().click();
    await expect(page.locator("#find-back")).toBeVisible();
    expect(await menuAt(page)).toEqual(menu);
    expect(await apart()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("read by a machine: the screen with its results, and a found message", async ({ page }) => {
  const site = new Site(thread(60, { 50: "du poulet" }));
  site.recipes = [recipe(1, "Poulet rôti", { marks: [[0, 6]] })];
  await site.open(page);
  // Her chat before any search, by every rule the tool has: a found message adds nothing to it.
  const faults = async () => (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
  const chat = await faults();
  await look(page, "poulet");
  await expect(rows(page)).toHaveCount(1);
  expect(await faults()).toEqual([]);
  await rows(page).first().click();
  await expect(page.locator("#find-back")).toBeVisible();
  expect(await faults()).toEqual(chat);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
});
