// Her touch and her words, when the site is slow or does not take the touch (design/decisions.md): the label
// is there at once; her message leaves only once it is saved — never for another recipe — and not a letter is lost.
// Every recipe and word is made up. Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop_reason = "end_turn", delayMs = 0) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage }, delayMs });
const say = (text: string, delayMs = 0) => step([{ type: "text", text }], "end_turn", delayMs);
const NOT_GIVEN = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
const save = (input: object) => step([{ type: "tool_use", id: "toolu_todo", name: "save_draft", input: { ...NOT_GIVEN, ...input } }], "tool_use");
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const READY = WORDS["ask.ready"];
const sure = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `${i + 1} made-up things`, unsure: false }));
const STEPS = Array.from({ length: 9 }, (_, i) => `A made-up step number ${i + 1}, long enough to take two lines on a phone's screen, and maybe a third.`);

async function send(page: Page, words: string, steps: object[], reply: string) {
  await script(steps);
  await page.fill("#text", words);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: reply })).toHaveCount(1, { timeout: 25_000 });
}
const draft = (page: Page, title: string, input: object) => send(page, `made-up: ${title}`, [save({ title, ...input }), say(`Made-up reply for ${title}.`)], `Made-up reply for ${title}.`);
/** The list opened, the line of that recipe touched in one call; what stands in her view in that very task, before any answer of the site. */
const touch = (page: Page, title: string) => { const o = open.get(page); if (o) o.last = Date.now(); return page.evaluate((name) => {
  const box = document.getElementById("todo") as HTMLDetailsElement;
  box.open = true;
  const line = [...document.querySelectorAll<HTMLElement>("#todo-list .todo-item")].find((b) => b.textContent!.includes(name))!;
  const from = performance.now();
  line.click();
  const view = document.getElementById("scroller")!.getBoundingClientRect(), card = [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === name).at(-1);
  const r = card?.getBoundingClientRect();
  return { closed: !box.open, there: !!r && r.top < view.bottom && r.bottom > view.top, ms: Math.round(performance.now() - from) };
}, title); };
/** What she has before her: the held question, the marked parts, the card's top and « Publier », against her view. */
const before = (page: Page, title: string) => page.evaluate((name) => {
  const view = document.getElementById("scroller")!.getBoundingClientRect(), box = document.querySelector(".asking") as HTMLElement;
  const card = [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === name).at(-1);
  if (!card) return { question: null, about: null, whole: false, marked: [], seen: false, all: false, top: NaN, publish: false, box: false, focus: false, sideways: false }; // her thread is not drawn yet
  const inside = (n: Element | null | undefined) => { if (!n) return false; const r = n.getBoundingClientRect(); return r.height > 0 && r.top >= view.top - 1 && r.bottom <= view.bottom + 1; };
  const marked = [...card.querySelectorAll(".asked")], main = card.querySelector(".btn.main"), whole = (n: Element) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && (!n.matches(".asking-words") || n.scrollWidth <= n.clientWidth + 1); }; // (the tag's own width counts its cross's wider touch: not read)
  return { question: box.hidden ? null : box.querySelector(".asking-words")!.textContent, about: box.hidden ? null : box.querySelector(".about span:not(.unseen)")!.textContent, whole: box.hidden || [...box.querySelectorAll("*")].every((n) => n.closest("svg, button") !== null || whole(n)),
    marked: marked.map((n) => (n.querySelector("h3")?.textContent ?? "row") + (n.querySelector(".rc-lack") ? ` ${n.querySelector(".rc-lack")!.textContent}` : "")), seen: marked.length > 0 && inside(marked[0]) , all: marked.every(inside),
    top: Math.round(card.getBoundingClientRect().top - view.top), publish: inside(main), box: inside(null) || document.getElementById("box")!.getBoundingClientRect().bottom <= innerHeight + 1, focus: document.activeElement?.id === "text",
    sideways: document.documentElement.scrollWidth > innerWidth };
}, title);
/** What the page asked about her list and her thread is all answered, and stays so for a third of a second. */
const open = new WeakMap<Page, { going: Set<object>; last: number }>();
function follow(page: Page) {
  const seen = { going: new Set<object>(), last: Date.now() }, ours = (url: string) => /\/api\/(todo|thread|card)\b/.test(url);
  open.set(page, seen);
  page.on("request", (r) => { if (ours(r.url())) { seen.going.add(r); seen.last = Date.now(); } });
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) { seen.going.clear(); seen.last = Date.now(); } }); // what the page before it had asked is never answered
  page.on("response", (r) => { if (seen.going.delete(r.request())) seen.last = Date.now(); });
  page.on("requestfailed", (r) => { if (seen.going.delete(r)) seen.last = Date.now(); });
}
const still = (page: Page) => expect.poll(() => { const o = open.get(page)!; return o.going.size === 0 && Date.now() - o.last > 330; }, { timeout: 15_000, intervals: [100] }).toBe(true);


type Sent = { body: { system: { text: string }[]; messages: unknown[] } };
/** What the model was told of the recipe she touched, for her last message. */
const told = async () => { const { sent } = (await (await fetch(`${STUB}/__stub/sent`)).json()) as { sent: (Sent & Sent["body"])[] }; const last = sent.at(-1); if (!last) return undefined; return (/She touched « Corriger » on the card of \[[^\]]+\] (.*?) just before this message/.exec((last.body ?? last).system[1]!.text) ?? [null, null])[1]; };
const LABEL = "**/cuisine/api/{todo/*,card/*/correct}";
const correct = (page: Page, title: string) => page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".rc-acts .btn:not(.main)")!.click(); }, title);

test("the label is there while its save is slow, and her message waits for it; a save that fails is said, keeps her words, and is done before they leave, after a reload too; refused, they are back in her box; the cross lets them go alone", async ({ page }) => {
  test.setTimeout(180_000);
  const run = Date.now(), name = (what: string) => `Made-up ${what} ${run}`, [older, wanted] = [name("older"), name("wanted")];
  const order: string[] = [];
  page.on("request", (r) => { const m = /\/api\/(todo|message|card)\b.*?(uncorrect|correct)?$/.exec(r.url()); if (m && r.method() === "POST") order.push(m[2] ?? m[1]!); });
  follow(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await draft(page, older, { ingredients: sure(3) });
  await draft(page, wanted, { ingredients: sure(4) });
  const box = page.locator("#text"), note = page.locator("#note"), about = async () => (await before(page, wanted)).about;
  const reply = async (n: string) => { await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer ${n} ${run}.` })).toHaveCount(1, { timeout: 40_000 }); await still(page); };
  const answer = (n: string) => script([say(`Made-up answer ${n} ${run}.`)]);
  /** Another recipe's question waits on the site: the one her words must never reach. */
  const olderWaits = async () => { await touch(page, older); await still(page); expect((await before(page, older)).about).toBe(older); };

  // Slow: the label in the touch itself; she sends at once; the touch reaches the site first, and her words are about it.
  for (const how of ["list", "corriger"]) {
    await olderWaits();
    await answer(how);
    await page.route(LABEL, async (route) => { await new Promise((r) => setTimeout(r, 2000)); await route.continue(); });
    order.length = 0;
    const from = Date.now();
    if (how === "list") await touch(page, wanted); else await correct(page, wanted);
    expect(await about(), how).toBe(wanted);
    expect(Date.now() - from, how).toBeLessThan(1000);
    await box.fill(`made-up words sent at once, ${how} ${run}`);
    await page.click("#send");
    await reply(how);
    expect(order, how).toEqual([how === "list" ? "todo" : "correct", "message"]);
    expect(await told(), how).toBe(wanted);
    await page.unroute(LABEL);
  }

  // It fails, by the site or for want of a network: said, the label and her words stay, the line is hers to touch; she sends, the site
  // still down: nothing leaves; the page is read again, the line is back: the label first, then her words, on the right recipe.
  for (const how of ["list", "corriger"]) {
    await olderWaits();
    await answer(`late ${how}`);
    await page.route(LABEL, (route) => (how === "list" ? route.fulfill({ status: 500, json: {} }) : route.abort("connectionfailed")));
    await box.fill(`made-up words begun, ${how}`);
    if (how === "list") await touch(page, wanted); else await correct(page, wanted);
    await expect(note, how).toHaveText(WORDS["err.tap"]);
    await still(page);
    expect([await about(), await box.inputValue()], how).toEqual([wanted, `made-up words begun, ${how}`]);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>("#todo-list .todo-item, #thread .rc-acts .btn")].filter((b) => b.disabled).length), how).toBe(0);
    order.length = 0;
    await page.click("#send");
    await expect(note, how).toHaveText(WORDS["err.offline"]);
    await expect(page.locator("#thread li.elle").last(), how).toContainText(`made-up words begun, ${how}`);
    expect(order, how).not.toContain("message");
    await page.unroute(LABEL);
    order.length = 0;
    await page.reload();
    await reply(`late ${how}`);
    expect(order, how).toEqual([how === "list" ? "todo" : "correct", "message"]);
    expect(await told(), how).toBe(wanted);
    await expect(page.locator("#thread li.elle").filter({ hasText: `made-up words begun, ${how}` }), how).toHaveCount(1);
  }

  // What she is answering stays under every line, its question and its cross in view: a cross that fails, no
  // connection, a photo that cannot be read; and the cross then works.
  await olderWaits();
  const stays = async (words: string, what: string) => {
    await expect(note, what).toHaveText(words);
    const [asking, cross] = [page.locator(".asking"), page.locator(".asking .about-x")];
    await expect(asking, what).toBeInViewport({ ratio: 0.99 });
    await expect(asking.locator(".about"), what).toContainText(older);
    await expect(asking.locator(".asking-words"), what).toHaveText(WORDS["gap.steps"]);
    await expect(cross, what).toBeEnabled();
    expect(await page.evaluate(() => document.getElementById("note")!.getBoundingClientRect().bottom <= document.querySelector(".asking")!.getBoundingClientRect().top + 1), what).toBe(true);
    await expect(page.locator("#speak"), what).toBeHidden();
  };
  await page.route("**/cuisine/api/card/*/uncorrect", (route) => route.fulfill({ status: 500, json: {} }));
  await page.locator(".asking .about-x").click();
  await stays(WORDS["err.tap"], "a touch that fails");
  await page.unroute("**/cuisine/api/card/*/uncorrect");
  await page.setInputFiles("#photo", { name: "made-up.txt", mimeType: "image/jpeg", buffer: Buffer.from("made-up") });
  await stays(WORDS["err.photo.kind"], "a photo that cannot be read");
  await page.locator("#tray .unpick").first().click();
  await expect(note).toBeHidden();
  await page.route("**/cuisine/api/photo/*", (route) => route.abort("connectionfailed"));
  await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await stays(WORDS["err.offline.photo"], "no connection");
  await page.locator("#tray .unpick").first().click();
  await page.unroute("**/cuisine/api/photo/*");
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
  await still(page);

  // The site refuses the label itself: nothing is sent, her words are in her box again, and she is told.
  await olderWaits();
  await page.route(LABEL, (route) => route.fulfill({ status: 500, json: {} }));
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await page.unroute(LABEL);
  await page.route(LABEL, (route) => route.fulfill({ status: 404, json: { error: "not_found" } }));
  await box.fill("made-up words that stay hers");
  order.length = 0;
  await page.click("#send");
  await expect(box).toHaveValue("made-up words that stay hers");
  await expect(note).toHaveText(WORDS["err.tap"]);
  await expect.poll(() => order).toEqual(["todo", "uncorrect"]); // the older question goes too
  await page.unroute(LABEL);
  await still(page);

  // The label not saved, and its cross: it goes at once, with what waited before it; her words leave alone, about no recipe.
  await olderWaits();
  await page.route("**/cuisine/api/{todo/*,card/*/uncorrect}", (route) => route.fulfill({ status: 500, json: {} }));
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
  await still(page);
  await expect(page.locator(".asking")).toBeHidden();
  await page.unroute("**/cuisine/api/{todo/*,card/*/uncorrect}");
  await answer("alone");
  await page.click("#send");
  await reply("alone");
  expect(await told()).toBeNull();

  const publish = (title: string) => page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".btn.main")!.click(); return document.querySelector<HTMLElement>(".asking")!.hidden; }, title);
  // Neither saved, the one then the other: « Publier » failed, the label « Corriger » had put is there again, and it goes before her words.
  await page.route("**/cuisine/api/card/*/*", (route) => route.fulfill({ status: 500, json: {} }));
  await correct(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await still(page);
  expect(await publish(wanted)).toBe(true);
  await still(page);
  await expect(page.locator(".asking")).toBeVisible();
  expect(await about()).toBe(wanted);
  await page.unroute("**/cuisine/api/card/*/*");
  await answer("after both");
  order.length = 0;
  await box.fill(`made-up words after both ${run}`);
  await page.click("#send");
  await reply("after both");
  expect(order).toEqual(["correct", "message"]);
  expect(await told()).toBe(wanted);

  // « Corriger », then « Publier »: another recipe's leaves the label there; its own takes it off in the touch, and it does not come back.
  await script([]);
  await correct(page, wanted);
  await still(page);
  expect(await publish(older)).toBe(false);
  await still(page);
  expect(await about()).toBe(wanted);
  expect(await publish(wanted)).toBe(true);
  await still(page);
  await expect(page.locator(".asking")).toBeHidden();
  await expect(box).toHaveAttribute("placeholder", WORDS["box.hint"]);

  // Nothing of this test is left waiting for a later one.
  for (const title of [older, wanted]) {
    await expect.poll(() => page.evaluate((t) => [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector(".rc-tag")!.textContent, title)).toBe(WORDS["card.live"]);
  }
});

test("the site fails on her touch three times over a minute: her words are back in her box, the label and its cross with them; before that they are held, and with no connection for as long as it lasts (v2.172 B)", async ({ page }) => {
  test.setTimeout(120_000);
  const run = Date.now(), title = `Made-up held ${run}`, words = `made-up words held ${run}`, order: string[] = [];
  page.on("request", (r) => { const m = /\/api\/(todo|message)\b/.exec(r.url()); if (m && r.method() === "POST") order.push(m[1]!); });
  follow(page);
  await page.clock.install();
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await draft(page, title, { ingredients: sure(3) });
  const box = page.locator("#text"), note = page.locator("#note"), hers = page.locator("#thread li.elle").filter({ hasText: words });
  const online = async (n: number) => { await page.evaluate(() => window.dispatchEvent(new Event("online"))); await expect.poll(() => order.length).toBeGreaterThanOrEqual(n); await still(page); };
  await still(page);

  // No connection: five minutes, nothing given back; at its return, the touch, then her words.
  order.length = 0;
  await page.route(LABEL, (route) => route.abort("connectionfailed"));
  await touch(page, title);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await box.fill(`${words} first`);
  await page.click("#send");
  await expect(note).toHaveText(WORDS["err.offline"]);
  await page.clock.runFor(300_000);
  await expect(note).toHaveText(WORDS["err.offline"]);
  await expect(box).toHaveValue("");
  expect(order).not.toContain("message");
  await script([say(`Made-up answer first ${run}.`)]);
  await page.unroute(LABEL);
  order.length = 0;
  await page.clock.runFor(21_000);
  await expect.poll(() => order).toEqual(["todo", "message"]);
  for (let i = 0; i < 10 && !(await page.locator("#thread li.chat").filter({ hasText: `Made-up answer first ${run}.` }).count()); i++) { await page.clock.runFor(2000); await page.waitForTimeout(200); }
  await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer first ${run}.` })).toHaveCount(1);
  await still(page);

  // The site's own fault: three times in a few seconds, still held; once a minute has passed, hers again.
  await page.route(LABEL, (route) => route.fulfill({ status: 503, json: {} }));
  await touch(page, title);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await box.fill(words);
  order.length = 0;
  await page.click("#send");
  await expect(note).toHaveText(WORDS["err.offline"]);
  for (const n of [2, 3]) await online(n);
  await expect(note).toHaveText(WORDS["err.offline"]);
  await expect(box).toHaveValue("");
  // It is tried every 20 seconds: the first try after the minute gives them back.
  for (let i = 0; i < 5 && !(await box.inputValue()); i++) { await page.clock.runFor(21_000); await still(page); await page.waitForTimeout(200); }
  await expect(note).toHaveText(WORDS["err.tap"]);
  await expect(box).toHaveValue(words);
  expect(order).not.toContain("message");
  expect(await page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
  expect((await before(page, title)).about).toBe(title);
  await expect(page.locator(".asking .about-x")).toBeEnabled();
  await expect(hers).toHaveCount(1); // the first alone

  // Sent again once the site is well: the touch first, then her words, about that recipe.
  await page.unroute(LABEL);
  await script([say(`Made-up answer again ${run}.`)]);
  order.length = 0;
  await page.click("#send");
  await expect.poll(() => order).toEqual(["todo", "message"]);
  await expect.poll(told).toBe(title);
});

test("words given back stay under the recipe they were about: what she sent after them comes back with them, in her order, and a page closed then opens on the same label; sent again, the touch goes first, and never the older question", async ({ page }) => {
  test.setTimeout(120_000);
  const run = Date.now(), [older, wanted] = [`Made-up waiting ${run}`, `Made-up touched ${run}`], first = `made-up words given back ${run}`, after = `made-up words after them ${run}`, order: string[] = [];
  page.on("request", (r) => { const m = /\/api\/(todo|message)\b/.exec(r.url()); if (m && r.method() === "POST") order.push(m[1]!); });
  follow(page);
  await page.clock.install();
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await draft(page, older, { ingredients: sure(3) });
  await draft(page, wanted, { ingredients: sure(4) });
  const box = page.locator("#text"), note = page.locator("#note");
  await touch(page, older);
  await still(page);
  expect((await before(page, older)).about).toBe(older);

  await page.route(LABEL, (route) => route.fulfill({ status: 503, json: {} }));
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  order.length = 0;
  for (const words of [first, after]) {
    await box.fill(words);
    await page.click("#send");
    await expect(note).toHaveText(WORDS["err.offline"]);
    await expect(box).toHaveValue("");
  }
  for (let i = 0; i < 5 && !(await box.inputValue()); i++) { await page.clock.runFor(21_000); await still(page); await page.waitForTimeout(200); }
  await expect(box).toHaveValue(`${first}\n${after}`);
  expect((await before(page, wanted)).about).toBe(wanted);
  expect(await page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();

  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  await still(page);
  await expect(box).toHaveValue(`${first}\n${after}`);
  expect((await before(page, wanted)).about).toBe(wanted);
  expect(order).not.toContain("message");

  await page.unroute(LABEL);
  await script([say(`Made-up answer given back ${run}.`)]);
  order.length = 0;
  await page.click("#send");
  await expect.poll(() => order).toEqual(["todo", "message"]);
  await expect.poll(told).toBe(wanted);
  // Sent: nothing of it is a draft any more, its label neither.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("cuisine.draft"))).toBeNull();
});

test("a touch the site refuses: her words, sent or only typed, stand under no question, what she sent after them comes back with them, and nothing leaves before the older question is taken back; the box empty, that question stands again (v2.173)", async ({ page }) => {
  test.setTimeout(180_000);
  const run = Date.now(), [older, wanted, third] = ["waits", "refused", "third"].map((w) => `Made-up ${w} ${run}`) as [string, string, string], order: string[] = [];
  page.on("request", (r) => { const m = /\/api\/(todo|message|card)\b.*?(uncorrect)?$/.exec(r.url()); if (m && r.method() === "POST") order.push(m[2] ?? m[1]!); });
  follow(page);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const [i, title] of [older, wanted, third].entries()) await draft(page, title, { ingredients: sure(3 + i) });
  const box = page.locator("#text"), note = page.locator("#note"), asking = page.locator(".asking");
  const answers = async (status: number) => { await page.unroute(LABEL); await page.route(LABEL, (route) => route.fulfill({ status, json: { error: "made up" } })); };
  const olderWaits = async () => { await page.unroute(LABEL); await touch(page, older); await still(page); expect((await before(page, older)).about).toBe(older); };
  const sends = async (words: string) => { await box.fill(words); await page.click("#send"); await expect(note).toHaveText(WORDS["err.offline"]); };
  const online = () => page.evaluate(() => window.dispatchEvent(new Event("online")));
  const goes = async (n: string, about: string | null) => {
    await script([say(`Made-up answer ${n} ${run}.`)]);
    order.length = 0;
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer ${n} ${run}.` })).toHaveCount(1, { timeout: 40_000 });
    expect(await told(), n).toBe(about);
    await still(page);
  };

  // Sent, held, a second one behind them, then refused: both in the box, in order, no question above; the older one's taking back fails, and holds them; a reload changes nothing.
  await olderWaits();
  await answers(503);
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await sends("made-up first words");
  await sends("made-up second words");
  await page.route("**/cuisine/api/card/*/uncorrect", (route) => route.fulfill({ status: 503, json: {} }));
  await answers(404);
  order.length = 0;
  await online();
  await expect(box).toHaveValue("made-up first words\nmade-up second words");
  await expect(note).toHaveText(WORDS["err.tap"]);
  await still(page);
  await expect(asking).toBeHidden();
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  await still(page);
  await expect(asking).toBeHidden();
  await expect(box).toHaveValue("made-up first words\nmade-up second words");
  await page.click("#send");
  await expect(note).toHaveText(WORDS["err.offline"]);
  expect(order).not.toContain("message");
  await page.unroute("**/cuisine/api/card/*/uncorrect");
  await script([say(`Made-up answer held ${run}.`)]);
  await online();
  await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer held ${run}.` })).toHaveCount(1, { timeout: 40_000 });
  expect(order.slice(-2)).toEqual(["uncorrect", "message"]);
  expect(await told()).toBeNull();
  await still(page);

  // Another recipe touched while they were held: they are not about that one either.
  await olderWaits();
  await answers(503);
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await sends("made-up words, then another touch");
  await touch(page, third);
  await answers(404);
  await online();
  await expect(box).toHaveValue("made-up words, then another touch");
  await still(page);
  await expect(asking).toBeHidden();
  await page.unroute(LABEL);
  await goes("after another touch", null);

  // One behind them with a label of its own: it leaves under its own recipe; the first stays in the box, under none.
  await olderWaits();
  await answers(503);
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await sends("made-up words refused");
  await touch(page, third);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await sends("made-up words of the third");
  await script([say(`Made-up answer third ${run}.`)]);
  let first = true;
  await page.unroute(LABEL);
  await page.route(LABEL, (route) => { if (!first) return route.continue(); first = false; return route.fulfill({ status: 404, json: { error: "made up" } }); });
  await online();
  await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer third ${run}.` })).toHaveCount(1, { timeout: 40_000 });
  expect(await told()).toBe(third);
  await still(page);
  await expect(box).toHaveValue("made-up words refused");
  await expect(asking).toBeHidden();
  await goes("the first at last", null);

  // Only typed: the older question does not come back above them. The box empty: it does.
  await olderWaits();
  await answers(404);
  await box.fill("made-up words only typed");
  await touch(page, wanted);
  await expect(note).toHaveText(WORDS["err.tap"]);
  await still(page);
  await expect(asking).toBeHidden();
  await expect(box).toHaveValue("made-up words only typed");
  await goes("only typed", null);
  await olderWaits();
  await answers(404);
  await touch(page, wanted);
  await still(page);
  expect((await before(page, older)).about).toBe(older);
});
