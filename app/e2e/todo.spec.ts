// A touch on « À compléter » (design/decisions.md), in a real browser: her recipe's card at once,
// what is missing marked on it and in view, one question held above her box; a line that only waits for « Publier » shows
// that button; what else happens meanwhile does not carry her away, and nothing is lost. No touch here calls the model.
// Every recipe and word is made up. Chromium at a phone's size: not a phone.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop_reason = "end_turn", delayMs = 0) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage }, delayMs });
const say = (text: string, delayMs = 0) => step([{ type: "text", text }], "end_turn", delayMs);
const NOT_GIVEN = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
const save = (input: object) => step([{ type: "tool_use", id: "toolu_todo", name: "save_draft", input: { ...NOT_GIVEN, ...input } }], "tool_use");
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const asked = async () => ((await (await fetch(`${STUB}/__stub/sent`)).json()) as { sent: unknown[] }).sent.length;
const READY = new RegExp(`^${WORDS["ask.ready"].replace(/ /g, "\\s")}$`); // drawn with its French spaces tied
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
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
const inThread = (page: Page, words: string) => page.locator("#thread .para").filter({ hasText: words });

test("each kind of line, far up a long thread: the card in the touch itself; what is missing marked and in view, its question above her box and nowhere else; « Publier » in view where nothing is missing; two touches close together; an answer to something else", async ({ page }) => {
  test.setTimeout(240_000);
  const run = Date.now(), name = (what: string) => `Made-up ${what} ${run}`;
  follow(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const [figure, noSteps, neither, ready, online] = [name("figure"), name("no steps"), name("neither"), name("ready, under a title long enough to take a second line"), name("online")];
  await draft(page, figure, { ingredients: [...sure(9), { text: "made-up flour", unsure: true }], steps: STEPS });
  await draft(page, noSteps, { ingredients: sure(12) });
  await draft(page, neither, {});
  await draft(page, ready, { ingredients: sure(9), steps: STEPS });
  await draft(page, online, { ingredients: sure(3) });
  await page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".btn.main")!.click(); }, online);
  await expect(page.locator("#thread li.card").last().locator(".rc-tag")).toHaveText(WORDS["card.live"]);
  for (let i = 0; i < 3; i++) await send(page, `made-up words ${i} ${run}`, [say(`Made-up long reply ${i} ${run}.\n\n${"A made-up line that fills her screen. ".repeat(14)}`)], `Made-up long reply ${i} ${run}.`);
  await script([]); // from here, any call of the model's would be counted
  // The list's words.
  const lines = () => page.locator("#todo-list .todo-item").evaluateAll((all) => all.map((b) => b.textContent!));
  const list = (await lines()).map(plain);
  for (const [title, words] of [[figure, "Un chiffre à vérifier : made-up flour"], [noSteps, "Il manque les étapes"], [neither, "Il manque les ingrédients et les étapes"], [ready, "Prête : il ne reste qu'à la publier"], [online, "Il manque les étapes"]] as const) expect(list).toContain(`${title} — ${words}`);

  const cases = [
    [figure, "À vérifier : « made-up flour ». C'est combien ? Tu peux dire « je ne sais pas ».", ["row"]], [noSteps, WORDS["gap.steps"], ["Les étapes À compléter"]],
    [neither, WORDS["ask.both"], ["Les ingrédients À compléter", "Les étapes À compléter"]], [online, WORDS["gap.steps"], ["Les étapes À compléter"]],
  ] as const;
  const told: string[] = [], had = new Map<string, number>(); // questions an earlier run on this site has left answered in the thread are theirs
  for (const [, words] of cases) had.set(words, await inThread(page, words).count());
  for (const [title, words, marks] of cases) {
    const at = await touch(page, title);
    expect(at, title).toMatchObject({ closed: true, there: true });
    told.push(`${title}: ${at.ms} ms`);
    expect(at.ms, title).toBeLessThan(100);
    await expect.poll(async () => plain((await before(page, title)).question ?? ""), title).toBe(words);
    const seen = await before(page, title);
    expect({ ...seen, question: 0, about: plain(seen.about ?? ""), marked: seen.marked.map((m) => plain(m).replace(/^Ingrédients/, "Les ingrédients").replace(/^Étapes/, "Les étapes")), top: 0 }, title)
      .toEqual({ question: 0, about: title, whole: true, marked: marks, seen: true, all: true, top: 0, publish: seen.publish, box: true, focus: false, sideways: false });
    expect(seen.top, title).toBeLessThanOrEqual(12);
    await expect(inThread(page, words), title).toHaveCount(had.get(words)!); // one question, in one place
    await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["box.hint"]);
  }
  console.log(`touch to card, her thread of ${await page.locator("#thread > li").count()} rows: ${told.join(" · ")}`);
  // The same line again: the same place, no second question.
  await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 0; });
  await touch(page, online);
  await still(page);
  expect((await before(page, online)).seen).toBe(true);
  // « Menu » and a line of the list, one after the other: the question held through the panel, the card where it was; and
  // with the keyboard up, the question whole and her box above the keyboard.
  await touch(page, noSteps);
  await expect.poll(async () => (await before(page, noSteps)).about).toBe(noSteps);
  await still(page);
  const held = await before(page, noSteps);
  await page.locator("#menu").click();
  await expect(page.locator("#panel")).toBeVisible();
  await page.locator("#panel-close").click();
  await expect(page.locator("#panel")).toBeHidden();
  expect(await before(page, noSteps)).toEqual(held);
  await page.locator("#menu").click();
  await page.locator("#panel-close").click();
  expect(await touch(page, neither)).toMatchObject({ closed: true, there: true });
  await expect.poll(async () => (await before(page, neither)).about).toBe(neither);
  const keyboard = (px: number) => page.evaluate((by) => { const vv = window.visualViewport!; Object.defineProperty(vv, "height", { value: window.innerHeight - by, configurable: true }); vv.dispatchEvent(new Event("resize")); }, px);
  await still(page);
  await page.locator("#text").focus();
  await keyboard(300);
  await expect.poll(() => page.evaluate(() => { const a = document.querySelector(".asking")!.getBoundingClientRect(), b = document.getElementById("box")!.getBoundingClientRect(), head = document.querySelector(".ehead")!.getBoundingClientRect(); return [a.top >= head.bottom, a.height > 0, b.bottom <= innerHeight - 300 + 1]; })).toEqual([true, true, true]);
  if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/clavier.png` });
  await keyboard(0);
  await page.locator("#text").blur();
  // At the three text sizes and three widths: the question whole, her box in view, the marked part too.
  for (const width of [320, 375, 393]) for (const size of ["normal", "grand", "tres-grand"]) {
    await page.setViewportSize({ width, height: 667 });
    await sized(page, size);
    await touch(page, noSteps);
    await expect.poll(async () => (await before(page, noSteps)).about, `${width}, ${size}`).toBe(noSteps);
    await still(page);
    expect(await before(page, noSteps), `${width}, ${size}`).toMatchObject({ whole: true, all: true, box: true, sideways: false });
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/etapes-${width}-${size}.png` });
    await touch(page, neither);
    await still(page);
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/les-deux-${width}-${size}.png` });
    await touch(page, figure);
    await still(page);
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/chiffre-${width}-${size}.png` });
    // Nothing missing: its own label, in the touch itself, « Publier » in her view, the line above it beginning with the title.
    expect(await touch(page, ready), `${width}, ${size}`).toMatchObject({ closed: true, there: true });
    expect(await before(page, ready), `${width}, ${size}`).toMatchObject({ publish: true, about: ready, question: expect.stringMatching(READY), sideways: false });
    await still(page);
    expect(await before(page, ready), `${width}, ${size}`).toMatchObject({ publish: true, about: ready, question: expect.stringMatching(READY) });
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/publier-${width}-${size}.png` });
  }
  await page.setViewportSize({ width: 375, height: 667 });
  await sized(page, "normal");

  // « Elle est prête » held: its card does not ask for how many beside it — in the touch, after the site's answer,
  // after a reload; the cross takes the label off, and the card's own question is back.
  const quiet = () => page.evaluate((t) => [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector(".rc-gap")?.textContent ?? null, ready);
  await touch(page, ready);
  expect(await quiet()).toBeNull();
  await still(page);
  expect([(await before(page, ready)).about, await quiet()]).toEqual([ready, null]);
  await page.reload();
  await expect.poll(async () => (await before(page, ready)).about).toBe(ready);
  expect(await quiet()).toBeNull();
  await still(page);
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
  await expect.poll(async () => plain((await quiet()) ?? "")).toBe(WORDS["gap.serves"]);

  // Two lines 1.5 s apart, then two at once: she ends on the second, its question alone.
  for (const pause of [1500, 0]) {
    await touch(page, noSteps);
    if (pause) await page.waitForTimeout(pause);
    await touch(page, figure);
    await still(page);
    await expect.poll(async () => (await before(page, figure)).about).toBe(figure);
    expect(await before(page, figure)).toMatchObject({ seen: true, marked: ["row"] });
    expect((await before(page, noSteps)).marked).toEqual([]);
    await expect(inThread(page, WORDS["gap.steps"])).toHaveCount(had.get(WORDS["gap.steps"])!);
  }
  // A line that lacks something, then at once one that only waits for « Publier », the first answer late: the last label alone, « Publier » in view.
  await page.route("**/cuisine/api/todo/*", async (route) => { if (route.request().postData()!.includes("steps")) await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
  await touch(page, noSteps);
  expect(await touch(page, ready)).toMatchObject({ closed: true, there: true });
  for (let i = 0; i < 12; i++) { expect(await before(page, ready)).toMatchObject({ publish: true, about: ready }); await page.waitForTimeout(100); }
  await still(page);
  expect(await before(page, ready)).toMatchObject({ publish: true, about: ready });
  await page.unroute("**/cuisine/api/todo/*");
  // A read of her thread begun before a touch, landing after its answer: the question asked last stays, the older one never comes back.
  await touch(page, figure);
  await still(page);
  let slow = 1;
  await page.route("**/cuisine/api/thread*", async (route) => { const read = await route.fetch(); if (slow-- > 0) await new Promise((r) => setTimeout(r, 1200)); await route.fulfill({ response: read }); });
  await touch(page, figure); // its read of her thread is the slow one
  await page.waitForTimeout(400);
  await touch(page, noSteps);
  await expect.poll(async () => (await before(page, noSteps)).about).toBe(noSteps);
  for (let i = 0; i < 15; i++) { expect((await before(page, noSteps)).about).toBe(noSteps); await page.waitForTimeout(100); }
  expect(slow).toBeLessThan(1);
  await still(page);
  expect(await before(page, noSteps)).toMatchObject({ about: noSteps, seen: true });
  await page.unroute("**/cuisine/api/thread*");
  // From one recipe to another, the site slow: the label is the new one in the touch itself, whatever the kind
  // of line, and the old one never comes back.
  await page.route("**/cuisine/api/todo/*", async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  for (const title of [ready, neither, online]) {
    await touch(page, title);
    for (let i = 0; i < 12; i++) { expect((await before(page, title)).about).toBe(title); await page.waitForTimeout(100); }
    await still(page);
    expect((await before(page, title)).about).toBe(title);
  }
  await touch(page, figure);
  expect(await before(page, figure)).toMatchObject({ about: figure, seen: true, marked: ["row"] });
  for (let i = 0; i < 12; i++) { expect((await before(page, figure)).about).toBe(figure); await page.waitForTimeout(100); }
  await still(page);
  await page.unroute("**/cuisine/api/todo/*");
  expect(await asked()).toBe(0); // no touch of all these called the model
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(" | ")}`)).toEqual([]);

  // A reload holds it still; its cross takes it away — nothing held, nothing marked, her view where it was.
  await page.reload();
  await expect.poll(async () => (await before(page, figure)).about).toBe(figure);
  expect((await before(page, figure)).marked).toEqual(["row"]);
  await touch(page, figure);
  await still(page);
  const place = () => page.evaluate((t) => Math.round([...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.getBoundingClientRect().top), figure);
  const stood = await place();
  await page.locator(".asking .about-x").click();
  await expect(page.locator(".asking")).toBeHidden();
  expect((await before(page, figure)).marked).toEqual([]);
  expect(Math.abs((await place()) - stood)).toBeLessThanOrEqual(1);

  // A line touched while the agent answers something else she wrote: that card at once; the answer lands and does not carry her away.
  await script([say(`Made-up answer to something else ${run}.`, 3000)]);
  await page.fill("#text", `made-up other question ${run}`);
  await page.click("#send");
  await expect(page.locator("#wait")).toBeVisible();
  expect(await touch(page, noSteps)).toMatchObject({ closed: true, there: true });
  await expect.poll(async () => (await before(page, noSteps)).about).toBe(noSteps);
  const top = (await before(page, noSteps)).top;
  await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer to something else ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await still(page);
  expect(await before(page, noSteps)).toMatchObject({ about: noSteps, question: expect.any(String), seen: true });
  expect(Math.abs((await before(page, noSteps)).top - top)).toBeLessThanOrEqual(1);

  // A line touched just after « Envoyer », her message still on its way and the read that shows it late: the page's own
  // question about the turn comes between and draws the dots — it carried her to the thread's end; the card stays in her view.
  await touch(page, figure); // (the question her words will leave in the thread is this one, not the steps', counted below)
  await still(page);
  await script([say(`Made-up answer after a slow read ${run}.`, 6000)]);
  let late = 1;
  await page.route("**/cuisine/api/thread*", async (route) => { const read = await route.fetch(); if (late-- > 0) await new Promise((r) => setTimeout(r, 3500)); await route.fulfill({ response: read }); });
  await page.route("**/cuisine/api/message", async (route) => { await new Promise((r) => setTimeout(r, 1400)); await route.continue(); });
  const polled = page.waitForResponse((r) => r.url().includes("/api/turn/"));
  await page.fill("#text", `made-up words before a touch ${run}`);
  await page.click("#send");
  await page.waitForTimeout(1200);
  expect(await touch(page, figure)).toMatchObject({ closed: true, there: true });
  for (let i = 0; i < 48; i++) { const { top, seen } = await before(page, figure); expect(top).toBeLessThanOrEqual(13); expect(seen, `the card's top at ${top}`).toBe(true); await page.waitForTimeout(100); }
  await polled; // the page did ask about the turn meanwhile
  expect(late).toBeLessThan(1);
  await expect.poll(async () => (await before(page, figure)).about).toBe(figure);
  await still(page);
  expect(await before(page, figure)).toMatchObject({ about: figure, seen: true });
  await page.unroute("**/cuisine/api/thread*");
  await page.unroute("**/cuisine/api/message");
  await expect(page.locator("#thread li.chat").filter({ hasText: `Made-up answer after a slow read ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await still(page);
  expect(await before(page, figure)).toMatchObject({ about: figure, seen: true });

  // « Corriger » held the same way: its recipe's name above her box in the touch, wherever she is — scrolled away,
  // after a reload — and never « Dis-moi ta correction » without it; a line of the list touched next: that name, that hint, at once.
  const hint = () => page.locator("#text").getAttribute("placeholder");
  await page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".rc-acts .btn:not(.main)")!.click(); }, ready);
  const named = { about: ready, question: WORDS["correct.ask"] };
  expect([await before(page, ready), await hint()]).toMatchObject([named, WORDS["box.hint.fix"]]);
  await still(page);
  for (const top of [0, 400, 1e6]) { await page.evaluate((y) => { document.getElementById("scroller")!.scrollTop = y; }, top); expect([await before(page, ready), await hint()]).toMatchObject([named, WORDS["box.hint.fix"]]); }
  await page.reload();
  await expect.poll(async () => (await before(page, ready)).about).toBe(ready);
  expect([await before(page, ready), await hint()]).toMatchObject([named, WORDS["box.hint.fix"]]);
  await touch(page, figure);
  expect([(await before(page, figure)).about, await hint()]).toEqual([figure, WORDS["box.hint"]]);
  await still(page);
  expect([(await before(page, figure)).about, await hint()]).toEqual([figure, WORDS["box.hint"]]);

  // A card that is not in the page, the site slow: the list stays open and the line keeps its ground until she is there. The read that brings the card leaves in the touch, beside the touch's own request: both are slow here.
  await page.route("**/cuisine/api/todo/*", async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  await page.route("**/cuisine/api/thread*", async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
  const waited = await page.evaluate(async (t) => {
    const box = document.getElementById("todo") as HTMLDetailsElement;
    document.querySelectorAll("#thread li.card").forEach((li) => { if (li.querySelector(".rc-title")?.textContent === t) li.remove(); });
    box.open = true;
    const line = [...document.querySelectorAll<HTMLButtonElement>("#todo-list .todo-item")].find((b) => b.textContent!.includes(t))!;
    line.click();
    await new Promise((r) => setTimeout(r, 500));
    return [box.open, line.classList.contains("going"), getComputedStyle(line).backgroundColor !== "rgba(0, 0, 0, 0)", document.querySelectorAll(".going-line").length];
  }, neither);
  expect(waited).toEqual([true, true, true, 1]);
  await expect.poll(async () => (await before(page, neither)).about).toBe(neither);
  await still(page);
  expect(await page.evaluate(() => [(document.getElementById("todo") as HTMLDetailsElement).open, document.querySelectorAll(".going, .going-line").length])).toEqual([false, 0]);
  await page.unroute("**/cuisine/api/todo/*");
  await page.unroute("**/cuisine/api/thread*");
  await touch(page, noSteps);
  await still(page);

  // Her answer: the question takes its place in the thread, above her words; the recipe is saved, and what is left is said once.
  const id = await page.evaluate(async (t) => ((await (await fetch("api/thread")).json()).todo as { recipe_id: string; title: string }[]).find((x) => x.title === t)!.recipe_id, noSteps);
  await send(page, `made-up steps ${run}`, [save({ recipe_id: id, steps: ["Made-up step."] }), say(`Made-up steps noted ${run}.`)], `Made-up steps noted ${run}.`);
  await expect(page.locator(".asking")).toBeHidden();
  await expect(inThread(page, WORDS["gap.steps"])).toHaveCount(had.get(WORDS["gap.steps"])! + 1);
  const others = (await lines()).filter((t) => !t.startsWith(noSteps)).length;
  const left = page.locator("#thread .left");
  await expect(left).toHaveText(others === 1 ? WORDS["todo.left"] : `Encore ${others} autres recettes à compléter`);
  expect(await left.evaluate((b) => [b.getBoundingClientRect().height >= 48, b.closest("li")!.previousElementSibling!.classList.contains("card"), getComputedStyle(b).borderTopWidth, getComputedStyle(b).backgroundColor])).toEqual([true, true, "0px", "rgba(0, 0, 0, 0)"]); // a line of words, never a browser's own button
  if (process.env.TARI_KEEP_SHOT) { await left.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/encore.png` }); }
  await left.click();
  await expect(page.locator(".todo-open")).toBeVisible();
  if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/liste.png` });
  await page.locator("#todo-close").click();
  await send(page, `made-up next words ${run}`, [say(`Made-up next reply ${run}.`)], `Made-up next reply ${run}.`);
  await expect(left).toHaveCount(0);

  // No connection: she is on the card, the line says it did not work and is hers to touch again.
  await page.route("**/cuisine/api/todo/*", (route) => route.abort("connectionfailed"));
  expect(await touch(page, neither)).toMatchObject({ there: true });
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>("#todo-list .todo-item")].filter((b) => b.disabled).length)).toBe(0);
  await page.unroute("**/cuisine/api/todo/*");

  // « Publier » under its own label: the label goes in the touch; refused, it comes back; done, nothing is held.
  await touch(page, ready);
  await still(page);
  const publish = () => page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".btn.main")!.click(); return document.querySelector<HTMLElement>(".asking")!.hidden; }, ready);
  await page.route("**/cuisine/api/card/*/publish", (route) => route.fulfill({ status: 500, json: {} }));
  expect(await publish()).toBe(true);
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  expect((await before(page, ready)).about).toBe(ready);
  await page.unroute("**/cuisine/api/card/*/publish");
  expect(await publish()).toBe(true);
  await still(page);
  await expect(page.locator(".asking")).toBeHidden();

  // The list is opened by the end of the address, from another page too, and the address then loses it.
  await page.goto("/");
  await page.goto(`${ME}#a-completer`);
  await expect(page.locator(".todo-open")).toBeVisible();
  expect(await page.evaluate(() => [location.hash, document.activeElement?.id, document.querySelector("#todo summary")!.getClientRects().length])).toEqual(["", "todo-title", 0]);
  await page.locator("#todo-close").click();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("menu");

  // Nothing of this test is left waiting for a later one: the five are published, or taken off the list by hand.
  await script([]);
  for (const title of [figure, noSteps, neither]) {
    await page.evaluate((t) => { [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector<HTMLElement>(".btn.main")!.click(); }, title);
    await expect.poll(() => page.evaluate((t) => [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === t).at(-1)!.querySelector(".rc-tag")!.textContent, title)).toBe(WORDS["card.live"]);
  }
});
