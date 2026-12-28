// The search on the readers' home, in a real browser (design/decisions.md, which amends v2.158 A and v2.160 B): made-up
// recipes published (the box shows from four; twenty here), one kept as a draft and one withdrawn, both absent from the page's source; nothing is asked of the
// site while a visitor types. Named « zz » to run last: it leaves the shared site with twenty recipes more, and
// the home's other tests are written for a few. Chromium at a phone's size: not a phone.

import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });

type Card = { id: string; kind: string; state: string; recipe: string; title: string };
const api = (page: Page, path: string, json?: object) => page.evaluate(async ([path, json]) => {
  const res = await fetch(`/cuisine/api/${path}`, json === null ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: json as string });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}, [path, json ? JSON.stringify(json) : null] as const);

/** One turn that calls one tool, and the open card it leaves. */
async function turn(page: Page, name: string, input: object, title: string, kind: string) {
  await script([body([{ type: "tool_use", id: "toolu_find", name, input }], "tool_use"), body([{ type: "text", text: "A made-up reply." }], "end_turn")]);
  await api(page, "message", { id: randomBytes(16).toString("hex"), text: "made-up words", photo_ids: [] });
  let card: Card | undefined;
  await expect.poll(async () => {
    const thread = (await api(page, "thread?micro=1")) as { cards: Card[]; turn: unknown };
    card = thread.cards.find((c) => c.title === title && c.kind === kind && c.state === "ouverte");
    return !!card && !thread.turn;
  }, { timeout: 25_000 }).toBe(true);
  return card!;
}
const draft = (page: Page, title: string, ingredient: string) => turn(page, "save_draft", { recipe_id: null, title, category: null, serves: null, time: null,
  ingredients: [{ text: ingredient, unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [] }, title, "recette");

test("the home's search: found in the phone, a draft and a withdrawn recipe nowhere in the page, nothing sent while typing", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const run = `b${randomBytes(3).toString("hex")}`; // a letter first: a figure would answer « 5 » below
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (let i = 0; i < 20; i++) {
    // The last begins with another word: under « nothing found », three different first words are offered.
    const card = await draft(page, `${i === 19 ? "Pretend" : "Made-up"} shelf ${run} ${i}`, `made-up leek${run} ${i}`);
    await api(page, `card/${card.id}/publish`, {});
  }
  await draft(page, `Made-up kept ${run}`, `made-up kept${run}`);
  const gone = await draft(page, `Made-up gone ${run}`, `made-up gone${run}`);
  await api(page, `card/${gone.id}/publish`, {});
  const off = await turn(page, "prepare_withdrawal", { recipe_id: gone.recipe }, `Made-up gone ${run}`, "retrait");
  await api(page, `card/${off.id}/withdraw`, {});

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const home = await context.newPage();
  const source = await (await context.request.get("/")).text();
  expect(source).toContain(`data-ing="made-up leek${run} 0"`);
  for (const absent of [`Made-up kept ${run}`, `made-up kept${run}`, `Made-up gone ${run}`, `made-up gone${run}`]) expect(source).not.toContain(absent);

  await home.goto("/", { waitUntil: "networkidle" });
  const sent: string[] = [];
  home.on("request", (r) => { if (r.resourceType() !== "image") sent.push(`${r.method()} ${r.url()}`); });
  const box = home.getByRole("searchbox", { name: WORDS["fam.find.name"] }), found = home.locator("#hfind-list li");
  await expect(box).toBeVisible();
  await box.pressSequentially(`leek${run}`);
  await expect(found).toHaveCount(20);
  await expect(home.locator("#hfind-n")).toHaveText(WORDS["fam.find.many"].replace("{n}", "20"));
  await expect(found.first().locator(".hfind-line mark")).toHaveText(`leek${run}`);
  await expect(home.locator(".page > .cat").first()).toBeHidden();
  // The line for a screen reader is not drawn: the count is read on the page once.
  expect(await home.locator("#hfind-aloud").evaluate((n) => Math.round(n.getBoundingClientRect().width))).toBeLessThanOrEqual(1);
  await box.fill(`gone${run}`);
  await expect(found).toHaveCount(0);
  expect(plain(await home.locator("#hfind-said").textContent())).toBe(WORDS["fam.find.none"].replace("{mot}", `gone${run}`));
  await expect(home.locator("#hfind-aloud")).toHaveText(await home.locator("#hfind-said").textContent() ?? "", { useInnerText: false }); // told a second after the last letter
  // Under it, three words the names begin with; each is a button that looks for it.
  const offered = await home.locator("#hfind-words .hfind-word").count(); // three at most: as many as this book has first words
  expect(offered).toBeGreaterThanOrEqual(1);
  expect(offered).toBeLessThanOrEqual(3);
  await home.locator("#hfind-all").click();
  await expect(box).toHaveValue("");
  // One letter: the names that begin with it, no ingredient line. A little word alone never says « Aucune recette ».
  await box.fill("m");
  await expect(found.first()).toBeVisible();
  await expect(home.locator("#hfind-list .hfind-line")).toHaveCount(0);
  await box.fill("la");
  await home.waitForTimeout(500);
  await expect(home.locator("#hfind-none")).toBeHidden();
  // A slip, forgiven when nothing was found: the count says what was understood. The line alone, in the place of the time, on amber.
  await box.fill(`leke${run}`);
  await expect.poll(async () => plain(await home.locator("#hfind-n").textContent())).toBe(`${plain(WORDS["fam.find.with"].replace("{mot}", `leek${run}`))} · ${WORDS["fam.find.many"].replace("{n}", "20")}`);
  await expect(found.first().locator(".hfind-line")).toHaveText(`made-up leek${run} 19`); // the home's own order: the newest first
  await expect(found.first().locator(".rsub:visible")).toHaveCount(0);
  await expect(found.first().locator("mark").first()).toHaveCSS("background-color", "rgb(249, 215, 159)");
  // One letter to the next: the rows that leave fade first (85 ms), those that stay then slide (180 ms), those that arrive come last (100 ms from 130 ms after the slide began).
  await home.waitForTimeout(500);
  const timings = (word: string) => home.evaluate((typed) => {
    const field = document.getElementById("hfind-word") as HTMLInputElement;
    field.value = typed;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const all = document.getElementById("hfind-out")!.getAnimations({ subtree: true }).map((a) => {
      const t = (a.effect as KeyframeEffect).getTiming(), on = (a.effect as KeyframeEffect).target as Element;
      return `${on.classList.contains("hfind-gone") ? "leaves" : (a.effect as KeyframeEffect).getKeyframes()[0]!.transform ? "slides" : "arrives"} ${t.delay} ${t.duration}`;
    });
    return [...new Set(all)].sort();
  }, word);
  const narrowed = await timings(`leek${run} 5`); // 15 and 5 stay; those above them, in sight, leave
  expect(narrowed).toContain("leaves 0 85");
  for (const slid of narrowed.filter((t) => t.startsWith("slides"))) expect(slid).toBe("slides 85 180");
  await home.waitForTimeout(500);
  expect(await timings(`leek${run}`)).toEqual(expect.arrayContaining(["arrives 130 100"]));
  await home.waitForTimeout(500);
  // Typed fast: no row left behind. The box stays at the top of the screen over the results; the cross leaves the keyboard as it was.
  await box.fill("");
  await box.pressSequentially(`shelf ${run} 7`);
  await expect(home.locator(".hfind-gone")).toHaveCount(0);
  const typed = await found.allInnerTexts();
  await box.fill("");
  await box.fill(`shelf ${run} 7`);
  await expect.poll(() => found.allInnerTexts()).toEqual(typed);
  await box.fill(`leek${run}`);
  await expect(found).toHaveCount(20);
  await home.locator("#hfind-out").evaluate((n) => n.scrollIntoView(false));
  await expect(box).toBeInViewport();
  await home.locator("#hfind-clear").click();
  await expect(box).toBeFocused();
  await box.fill("m");
  await box.blur();
  await home.locator("#hfind-clear").click();
  await expect(box).not.toBeFocused();
  await expect(home.locator(".page > .cat").first()).toBeVisible();
  await home.waitForTimeout(500);
  expect(sent).toEqual([]);
  expect(new URL(home.url()).pathname + new URL(home.url()).search).toBe("/");
  expect(await home.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  // Back from a recipe: the same word, the same results; emptied, it stays empty and everything is shown.
  await box.pressSequentially(`leek${run} 1`);
  await expect(found.first()).toBeVisible();
  const results = await found.allInnerTexts();
  await found.first().getByRole("link").click();
  await expect(home).toHaveURL(/\/recette\//);
  await expect(home).toHaveURL(/#trouve$/);
  await home.goBack();
  await expect(box).toHaveValue(`leek${run} 1`);
  await expect.poll(() => found.allInnerTexts()).toEqual(results);
  // The same way back by « Résultats », at the top; the foot of the page does not change.
  await found.first().getByRole("link").click();
  const again = home.url();
  await expect(home.locator("header .back")).toHaveText(WORDS["find.back"]);
  await expect(home.locator(".backrow")).toHaveText(WORDS["fam.back"]);
  await home.locator("header .back").click();
  await expect(box).toHaveValue(`leek${run} 1`);
  await expect.poll(() => found.allInnerTexts()).toEqual(results);
  // The same address opened alone, a link passed on: « Toutes les recettes », to the home.
  const alone = await context.newPage();
  await alone.goto(again);
  await expect(alone.locator("header .back")).toHaveText(WORDS["fam.back"]);
  await alone.close();
  await box.fill("");
  await home.locator(".page > .cat a").first().click();
  await expect(home).toHaveURL(/\/recette\//);
  await home.goBack();
  await home.waitForTimeout(200); // past the second look, 60 ms after the page comes back
  await expect(box).toHaveValue("");
  await expect(home.locator(".page > .cat").first()).toBeVisible();
  await expect(home.locator("#hfind-out")).toBeHidden();
  expect(new URL(home.url()).pathname + new URL(home.url()).search).toBe("/");
  // The phone keeps nothing; the tab, the place of the recipe she opened alone, and no word typed.
  expect(await home.evaluate(() => [localStorage.length, ...Object.keys(sessionStorage).filter((k) => k !== "passage")])).toEqual([0]);
  expect(await home.evaluate(() => Object.keys(JSON.parse(sessionStorage.getItem("passage") ?? "{}")).filter((k) => !["to", "n", "photo", "y", "r", "from"].includes(k)))).toEqual([]);
  await context.close();
  // The small site of a look's card shows what a look changes, the title and the first categories: no search there.
  expect(await (await page.request.get("/")).text()).toContain(`id="hfind"`);
  expect(await (await page.request.get(`/?apercu=${"a".repeat(32)}`)).text()).not.toMatch(/hfind"|data-ing/);
  // Her own home, past twenty recipes of hers: no example is left, in the page or in a search (fewer than twenty: examples.spec.ts).
  await page.goto("/");
  await page.getByRole("searchbox", { name: WORDS["fam.find.name"] }).fill("Quiche aux lardons");
  await expect(page.locator("#hfind-out")).toBeVisible();
  await expect(page.locator("#hfind-list li")).toHaveCount(0);
  for (const word of ["citron", "kiwi", "m"]) {
    await page.getByRole("searchbox", { name: WORDS["fam.find.name"] }).fill(word);
    await page.waitForTimeout(500);
    await expect(page.locator("#hfind-list a[href*='exemple']"), word).toHaveCount(0);
  }
  expect(await page.content()).not.toContain('href="/exemple/');

  // Nothing typed, down the list, into a recipe and back: the reader is where she was, not at the top.
  const reader = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const low = await reader.newPage();
  await low.goto("/", { waitUntil: "networkidle" });
  const row = low.locator(".page > .cat a.rrow").last();
  await row.evaluate((n) => n.scrollIntoView({ block: "center" }));
  const was = await low.evaluate(() => scrollY);
  expect(was).toBeGreaterThan(200);
  await row.click();
  await expect(low).toHaveURL(/\/recette\//);
  await low.goBack();
  await low.waitForTimeout(300); // past « pageshow » and the second look, 60 ms after it
  expect(Math.abs((await low.evaluate(() => scrollY)) - was)).toBeLessThanOrEqual(4);
  await reader.close();
  // Signed in, a word typed and the results slid: the box stays under her bar, never behind it.
  await page.goto("/");
  await page.getByRole("searchbox", { name: WORDS["fam.find.name"] }).fill(`leek${run}`);
  await expect(page.locator("#hfind-list li")).toHaveCount(20);
  await page.evaluate(() => scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => Math.round(document.querySelector(".hfind-box")!.getBoundingClientRect().top - document.querySelector("body > .bar")!.getBoundingClientRect().bottom))).toBeGreaterThanOrEqual(0);
});
