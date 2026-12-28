// Her cards in Chromium at a phone's size (design/conversation.md §3.3, §3.9, §10; design/architecture.md §6, « Each
// tap »; design/look.md, v2.16 and v2.42): her message, the waiting and the reply read together; the card under the
// reply that made it; « Publier », then the site; « Corriger »; a folded card; « À compléter ». Desktop Chromium only.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB, plain, openTodo, whole as wholeThread } from "./fixtures.mjs";
import { typed } from "../src/dress.ts";

/** A size of type as drawn at the normal text size: its written figure × the base, as a browser reports it. */
const px = (written: number, scale = typed(1)) => `${Math.round(written * scale * 100) / 100}px`;
/** The floor at the normal text size: no text under 16 px (17 written × the base). */
const FLOOR = 16;
import { spawnSync } from "node:child_process";

/** A statement on the browser tests' own local database, beside the running server — for rows no route of this server can write. */
function sql(command: string): unknown[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}

const ME = "/cuisine/";
const usage = { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop = "end_turn", delayMs = 0) => ({
  body: { id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason: stop, stop_sequence: null, usage }, delayMs,
});
const say = (text: string, delayMs = 0) => step([{ type: "text", text }], "end_turn", delayMs);
const NOT_GIVEN = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
const save = (input: object) => step([{ type: "tool_use", id: "toolu_e2e", name: "save_draft", input: { ...NOT_GIVEN, ...input } }], "tool_use");
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const left = async () => ((await (await fetch(`${STUB}/__stub/sent`)).json()) as { left: number }).left;
const accessible = async (page: Page) => {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};
/** The gap in pixels between the bottom of one row of the thread and the top of the next. */
const gapAfter = (page: Page, selector: string) => page.evaluate((sel) => {
  const row = [...document.querySelectorAll(sel)].at(-1)!;
  return Math.round(row.nextElementSibling!.getBoundingClientRect().top - row.getBoundingClientRect().bottom);
}, selector);

test("her message, the waiting and the reply read together: 24 px apart, no screen of space between, the waiting right under her message", async ({ page }) => {
  await script([say("A made-up reply, a little late.", 2500)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up short words");
  await page.click("#send");
  // The waiting: the thread's next row, in the reply's own bubble — three dots, and nothing that slides.
  const wait = page.locator("#wait");
  await expect(wait).toBeVisible();
  await expect(wait.locator(".wait-words")).toBeVisible(); // it has arrived: the row is not drawn again under the measures
  await expect(wait.locator(".pill i")).toHaveCount(3);
  expect(await wait.locator(".pill i").first().evaluate((d) => [getComputedStyle(d).width, getComputedStyle(d).animationName])).toEqual(["9px", "wait-dot"]);
  // The waiting is a small white pill, 72 × 48, with the three dots; its words would stand to its right, on the ground.
  expect(await wait.locator(".pill").evaluate((d) => { const r = d.getBoundingClientRect(), cs = getComputedStyle(d); return [r.width, r.height, cs.backgroundColor, cs.borderRadius]; }))
    .toEqual([64, 44, CHAT ? "rgb(255, 250, 240)" : "rgb(255, 255, 255)", "22px"]);
  expect(await wait.locator(".waiting").evaluate((w) => getComputedStyle(w).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  // WHERE it is, not only what it is: directly under her message, at the thread's left edge, whole inside the view above the box,
  // its three dots inside it, and nothing of the page drawn over it.
  const where = await page.evaluate(() => {
    const pill = document.querySelector("#wait .pill")!, r = pill.getBoundingClientRect(), hers = document.getElementById("wait")!.previousElementSibling!.getBoundingClientRect();
    const box = document.getElementById("box")!.getBoundingClientRect(), bar = document.querySelector(".ebar")!.getBoundingClientRect();
    const dots = [...pill.querySelectorAll("i")].map((d) => d.getBoundingClientRect());
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { position: getComputedStyle(pill).position, under: Math.round(r.top - hers.bottom), left: Math.round(r.left), inView: r.top >= bar.bottom && r.bottom <= box.top,
      dotsInside: dots.length === 3 && dots.every((d) => d.width === 9 && d.left >= r.left && d.right <= r.right && d.top >= r.top && d.bottom <= r.bottom), onTop: !!top && pill.contains(top) };
  });
  expect(where).toEqual({ position: "static", under: 24, left: 20, inView: true, dotsInside: true, onTop: true });
  const mine = page.locator("#thread li.elle").last();
  await expect(mine).toContainText("made-up short words");
  expect(await mine.evaluate((li) => li.getBoundingClientRect().height)).toBeLessThan(120); // her message is its own height, never a screen's
  expect(await gapAfter(page, "#thread li.elle")).toBe(24);
  expect(await page.evaluate(() => document.getElementById("wait")!.previousElementSibling!.classList.contains("elle"))).toBe(true);
  // The reply takes the waiting's place; her message is still in view above it; nothing was pushed a screen away.
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply, a little late.");
  await expect(wait).toHaveCount(0);
  await expect(mine).toBeInViewport();
  // Her chat's look: a reply is plain ink on the ground — no box; her words alone are in a bubble, a soft one,
  // its words at 7 to 1 or better; nothing is near-black but what a touch does next; the box is a card clear of the sides.
  const look = await page.evaluate(() => {
    const lum = (rgb: string) => { const [r, g, b] = rgb.match(/\d+/g)!.slice(0, 3).map((v) => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const reply = getComputedStyle([...document.querySelectorAll("#thread li.chat > .them")].at(-1)!), hers = getComputedStyle([...document.querySelectorAll("#thread .me.said")].at(-1)!);
    const [hi, lo] = [lum(hers.backgroundColor), lum(hers.color)].sort((a, b) => b - a);
    const dark = [...document.querySelectorAll("body *")].filter((n) => getComputedStyle(n).backgroundColor === "rgb(27, 28, 31)" && !n.closest("button, a.btn, label"));
    const card = document.querySelector(".band > .boxcard")!.getBoundingClientRect();
    return { reply: [reply.backgroundColor, reply.borderTopWidth, reply.boxShadow, reply.fontSize, reply.lineHeight],
      hers: hers.backgroundColor, contrast: (hi! + 0.05) / (lo! + 0.05) >= 7, dark: dark.map((n) => n.className), sides: [Math.round(card.left), Math.round(window.innerWidth - card.right)],
      band: [getComputedStyle(document.querySelector(".band")!).backgroundColor, getComputedStyle(document.querySelector(".band")!).borderTopWidth] };
  });
  expect(look).toEqual({ reply: ["rgba(0, 0, 0, 0)", "0px", "none", px(19), px(29)], hers: CHAT ? "rgb(255, 220, 156)" : "rgb(233, 225, 208)", contrast: true, dark: [], sides: [12, 12], band: [CHAT ? "rgb(249, 174, 61)" : "rgb(245, 239, 226)", "0px"] });
  expect(await gapAfter(page, "#thread li.elle")).toBe(24);
  expect(await page.evaluate(() => [...document.querySelectorAll("#thread li")].every((li) => (li as HTMLElement).offsetHeight < window.innerHeight))).toBe(true);
});

test("a message of hers taller than the screen is whole: nothing of it is cut, its last line can be reached, and the reply follows it", async ({ page }) => {
  await script([say("A made-up reply to the long one.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const long = Array.from({ length: 120 }, (_, i) => `made-up line ${i} of a long dictation`).join(" ") + " THE-LAST-WORDS";
  await page.fill("#text", long);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to the long one.");
  const mine = page.locator("#thread li.elle").last();
  const box = await mine.evaluate((row) => {
    const li = row as HTMLElement;
    const s = getComputedStyle(li), said = li.querySelector(".said") as HTMLElement;
    return { overflow: s.overflowY, clipped: li.scrollHeight > li.clientHeight + 1, tall: li.offsetHeight > window.innerHeight, whole: said.offsetHeight <= li.offsetHeight };
  });
  expect(box).toEqual({ overflow: "visible", clipped: false, tall: true, whole: true });
  // Its end, and the reply's start right under it, within one screen.
  expect(await gapAfter(page, "#thread li.elle")).toBe(24);
  await mine.evaluate((li) => li.scrollIntoView({ block: "end" }));
  expect(await mine.evaluate((li) => { const r = li.getBoundingClientRect(), t = document.getElementById("scroller")!.getBoundingClientRect(); return r.bottom <= t.bottom + 1 && r.bottom > t.top; })).toBe(true);
  await expect(mine).toContainText("THE-LAST-WORDS");
});

test("words alone: « Je lis ton message… » beside the dots at once, « Encore un instant… » after ten seconds; the dots still when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await script([say("A made-up reply.", 11500)]);
  await page.goto(ME);
  await page.fill("#text", "made-up words, motion reduced");
  await page.click("#send");
  await expect(page.locator("#wait .wait-words")).toHaveText(WORDS["wait.words"]);
  expect(await page.locator("#wait .pill i").first().evaluate((d) => getComputedStyle(d).animationName)).toBe("none");
  await expect(page.locator("#wait .wait-words")).toHaveText(WORDS["wait.long"], { timeout: 12000 });
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply.");
});

test("the reference's measures: her bubble, the box as the field, 40 px above it, five lines, nothing blue while she writes; a reply's paragraphs", async ({ page }) => {
  await script([say("A made-up first paragraph, dis-moi.\n\nA made-up second paragraph.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up words for the measures");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toContainText("A made-up second paragraph.");
  const seen = await page.evaluate(() => {
    const hers = [...document.querySelectorAll("#thread .me.said")].at(-1)!, h = getComputedStyle(hers), column = document.getElementById("thread")!.clientWidth;
    const paras = [...[...document.querySelectorAll("#thread li.chat > .them")].at(-1)!.querySelectorAll(".para")].map((p) => p.getBoundingClientRect());
    const card = document.querySelector(".boxcard")!, c = getComputedStyle(card), field = getComputedStyle(document.querySelector(".band .composer")!);
    const last = [...document.querySelectorAll("#thread > li")].at(-1)!.getBoundingClientRect(), scroller = document.getElementById("scroller")!;
    const left = (n: Element) => { const r = document.createRange(); r.selectNodeContents(n); return Math.round(r.getBoundingClientRect().left); };
    return { bubble: [h.borderTopLeftRadius, h.paddingTop, h.paddingLeft, hers.getBoundingClientRect().width <= column * 0.88 + 1], paragraphs: [paras.length, Math.round(paras[1]!.top - paras[0]!.bottom)],
      card: [c.borderTopLeftRadius, c.borderTopColor, c.boxShadow !== "none"], field: [field.borderTopWidth, field.backgroundColor],
      above: Math.round(card.getBoundingClientRect().top - last.bottom) >= 40 && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 2,
      edge: [left([...document.querySelectorAll("#thread li.chat > .them .para")].at(-1)!), Math.round(document.getElementById("text")!.getBoundingClientRect().left + parseFloat(getComputedStyle(document.getElementById("text")!).paddingLeft))] };
  });
  // A compound word stays on one line, its text untouched (the run note's m4).
  await expect(page.locator("#thread li.chat").last().locator(".para").first()).toHaveText("A made-up first paragraph, dis-moi.");
  expect(await page.locator("#thread li.chat").last().locator(".para").first().locator(".nb").evaluateAll((all) => all.map((n) => [n.textContent, getComputedStyle(n).whiteSpace]))).toEqual([["made-up", "nowrap"], ["dis-moi", "nowrap"]]);
  // (In the living dress the card's line is 2 px of ink: v2.178.)
  const ink = CHAT ? "rgb(43, 24, 16)" : "rgb(138, 138, 134)";
  expect(seen).toEqual({ bubble: ["22px", "8px", "14px", true], paragraphs: [2, 14], card: ["28px", ink, true], field: ["0px", "rgba(0, 0, 0, 0)"], above: true, edge: [20, CHAT ? 34 : 33] }); // a reply 20 px from the screen's side; her words 20 px inside the card
  // While she writes: no ring, nothing blue — and the card keeps its grey edge, no key Tab having said there is a keyboard (design/product.md, v2.152); her words grow to five lines, then scroll inside.
  await page.locator("#text").fill(Array.from({ length: 9 }, (_, i) => `made-up line ${i}`).join("\n"));
  const writing = await page.evaluate(() => {
    const t = document.getElementById("text") as HTMLTextAreaElement, c = getComputedStyle(document.querySelector(".boxcard")!);
    const blue = [...document.querySelectorAll(".band, .band *")].filter((n) => { const cs = getComputedStyle(n); return cs.outlineStyle !== "none" && cs.outlineColor === "rgb(138, 75, 8)"; }).length;
    const pad = [c.paddingTop, c.paddingLeft, c.paddingBottom];
    return { focused: document.activeElement === t, edge: c.borderTopColor, ring: getComputedStyle(t).outlineStyle, blue, lines: Math.round((t.clientHeight - 20) / parseFloat(getComputedStyle(t).lineHeight)), scrolls: t.scrollHeight > t.clientHeight, pad };
  });
  expect(writing).toEqual({ focused: true, edge: ink, ring: "none", blue: 0, lines: 5, scrolls: true, pad: ["12px", "20px", CHAT ? "8px" : "12px"] }); // (…its foot 4 px less: the lit button's edge has them)
  await page.locator("#text").fill("made-up short words");
  expect(await page.locator("#text").evaluate((t) => getComputedStyle(t).maskImage)).toBe("none");
});

// From the sixth line on, the line she was writing was hidden by the box's
// own mask. What is held is what she sees — the line with her caret whole inside the box — not a mask's value.
for (const width of [390, 500]) {
  test(`the line with her caret is whole in the box at ${width} px, at the largest text size: writing at the end from the sixth line on, dictated words, and her caret in the middle`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-tres-grand"; });
    /** Where the caret's line is, in the box's own view: a copy of the field's words up to the caret, laid out as the field lays them. */
    const caretLine = () => page.evaluate(() => {
      const t = document.getElementById("text") as HTMLTextAreaElement, cs = getComputedStyle(t);
      const copy = document.createElement("div");
      for (const p of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingLeft", "paddingRight", "boxSizing", "whiteSpace", "wordBreak", "overflowWrap", "textIndent"] as const) copy.style[p] = cs[p];
      copy.style.cssText += ";position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;top:0;left:0;";
      copy.style.width = `${t.clientWidth}px`;
      const mark = document.createElement("span");
      mark.textContent = "\u200b";
      copy.append(t.value.slice(0, t.selectionEnd), mark);
      document.body.append(copy);
      // With her caret at the very end the field itself is the measure — its last line, from its own heights: the copy
      // can break one line more than the field when a line ends on a space (seen at 500 px with type at 23.56 px, v2.102).
      const line = parseFloat(cs.lineHeight), atEnd = t.selectionEnd === t.value.length;
      const top = (atEnd ? t.scrollHeight - parseFloat(cs.paddingBottom) - line : mark.offsetTop) - t.scrollTop, bottom = top + line;
      copy.remove();
      const mask = cs.maskImage === "none" ? cs.webkitMaskImage : cs.maskImage;
      // What the mask hides: the top 14 px while the top melts; nothing at the foot, ever.
      const hiddenTop = mask && mask !== "none" ? 14 : 0;
      return { whole: top >= hiddenTop - 0.5 && bottom <= t.clientHeight + 0.5, top: Math.round(top), bottom: Math.round(bottom), box: t.clientHeight, footMasked: /calc\(100%/.test(mask || ""), lines: Math.round(t.scrollHeight / line) };
    });
    // Typed at the end, a line at a time: whole at every line from the first to the twelfth.
    const words = "made-up words that run on to the end of the line and past it ";
    await page.locator("#text").click();
    for (let n = 1; n <= 12; n++) {
      await page.keyboard.type(words);
      const seen = await caretLine();
      expect([seen.whole, seen.footMasked], `after ${n} sentence(s): ${JSON.stringify(seen)}`).toEqual([true, false]);
    }
    expect((await caretLine()).lines).toBeGreaterThan(6);
    // Her caret in the middle of the long message — by a key, then by a touch on a line higher up: its line is whole, and nothing melts over it.
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    let seen = await caretLine();
    expect(seen.whole, JSON.stringify(seen)).toBe(true);
    await page.locator("#text").evaluate((t: HTMLTextAreaElement) => { t.setSelectionRange(40, 40); t.scrollTop = 0; t.dispatchEvent(new Event("select", { bubbles: true })); });
    seen = await caretLine();
    expect(seen.whole, JSON.stringify(seen)).toBe(true);
    // Dictated words, set by the page's script as the dictation sets them: the caret at the end, its line whole.
    await page.locator("#text").evaluate((t: HTMLTextAreaElement, said) => { t.value = said; t.setSelectionRange(said.length, said.length); t.dispatchEvent(new Event("input", { bubbles: true })); }, words.repeat(14).trim());
    seen = await caretLine();
    expect([seen.whole, seen.footMasked], JSON.stringify(seen)).toEqual([true, false]);
    await page.locator("#text").fill("");
  });
}

/** Her thread made three screens long at least, whatever the tests before have left, and read from its end. */
async function tall(page: Page) {
  await script([say(Array.from({ length: 40 }, (_, i) => `A made-up line ${i + 1}.`).join("\n\n"))]);
  await page.fill("#text", "made-up words for a long reply");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toContainText("A made-up line 40.");
  await expect(page.locator("#wait")).toHaveCount(0);
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight; });
  await expect(page.locator("#to-end")).toBeHidden();
}

test("« Aller en bas »: shown only more than a screen up from the end, one touch goes there; a reply arriving while she reads above moves nothing", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const end = page.locator("#to-end");
  await expect(end).toBeHidden();
  await expect(end).toHaveAttribute("aria-label", WORDS["thread.end"]);
  await tall(page);
  // She sends, then scrolls far up to read while the reply is on its way.
  const reply = `A made-up reply that comes while she reads above, ${Date.now()}.`;
  await script([say(reply, 2500)]);
  await page.fill("#text", "made-up words before reading above");
  await page.click("#send");
  await expect(page.locator("#wait")).toBeVisible();
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = Math.max(0, t.scrollHeight - t.clientHeight * 3); });
  await expect(end).toBeVisible();
  // A worded pill, 48 px to touch, in a strip of its own between the thread and the box: it covers nothing.
  expect(await end.evaluate((b) => { const r = b.getBoundingClientRect(), box = document.getElementById("box")!.getBoundingClientRect(), t = document.getElementById("scroller")!.getBoundingClientRect(); return [r.height, r.bottom <= box.top, r.top >= t.bottom - 1, (b.textContent ?? "").trim() || b.getAttribute("aria-label")]; })).toEqual([48, true, true, WORDS["thread.end"]]);
  const before = await page.evaluate(() => document.getElementById("scroller")!.scrollTop);
  await expect.poll(async () => (await (await page.request.get(`${ME}api/thread`)).json()).turn).toBeNull();
  await expect(page.locator("#thread li.chat").filter({ hasText: reply })).toHaveCount(1);
  expect(await page.evaluate(() => document.getElementById("scroller")!.scrollTop)).toBe(before); // the line she reads stays where it is
  await end.click();
  expect(await page.evaluate(() => { const t = document.getElementById("scroller")!; return Math.round(t.scrollHeight - t.scrollTop - t.clientHeight); })).toBeLessThan(2);
  await expect(end).toBeHidden();
  // A send while reading above shows her message and the waiting at once.
  await script([say("A made-up reply.")]);
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = Math.max(0, t.scrollHeight - t.clientHeight * 3); });
  await page.fill("#text", "made-up words sent from above");
  await page.click("#send");
  await expect(page.locator("#thread li.elle").last()).toBeInViewport();
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply.");
});

for (const [pace, ms] of [["at once", 0], ["slowly", 2500]] as const) {
  test(`she scrolls up in the very instant her thread is read again, the reply coming ${pace}: the page has not been told of her scroll yet, and leaves her where she is`, async ({ page }) => {
    // The instant itself, and not a chance of it: the read's answer is given to the page with her thread moved just before, in one breath — no scroll event between.
    await page.addInitScript(() => {
      const json = Response.prototype.json, w = window as unknown as { up: boolean; put: number };
      Response.prototype.json = async function () {
        const j = await json.call(this), t = document.getElementById("scroller");
        if (w.up && t && this.url.includes("/api/thread")) { w.up = false; t.scrollTop = Math.max(0, t.scrollHeight - t.clientHeight * 3); w.put = t.scrollTop; }
        return j;
      };
    });
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await tall(page);
    const reply = `A made-up reply, ${pace}, ${Date.now()}.`;
    await script([say(reply, ms)]);
    await page.fill("#text", `made-up words, answered ${pace}`);
    await page.evaluate(() => { (window as unknown as { up: boolean }).up = true; });
    await page.click("#send");
    const at = () => page.evaluate(() => { const w = window as unknown as { up: boolean; put: number }; return [w.up, Math.round(document.getElementById("scroller")!.scrollTop - w.put)]; });
    await expect.poll(async () => (await at())[0]).toBe(false);
    await expect(page.locator("#to-end")).toBeVisible();
    expect(await at()).toEqual([false, 0]);
    await expect(page.locator("#thread li.chat").filter({ hasText: reply })).toHaveCount(1);
    await expect(page.locator("#wait")).toHaveCount(0);
    expect(await at()).toEqual([false, 0]);
    await expect(page.locator("#to-end")).toBeVisible();
  });
}

test("a recipe: its card under the reply, « Publier », the site shows it with « Ma cuisine »; « Corriger »; the older card folded; « À compléter »", async ({ page }) => {
  await script([
    save({ title: "Made-up clafoutis", category: "Desserts", serves: "6", time: "45 min", ingredients: [{ text: "500 g de made-up cherries", unsure: false }, { text: "made-up sugar", unsure: true }] }),
    say("A made-up reply about the clafoutis."),
  ]);
  await page.goto(ME);
  const taps: Record<string, unknown>[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/event")) { const e = JSON.parse(r.postData() ?? "{}"); if (e.kind === "tap") taps.push(e.data); } });
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: my clafoutis");
  await page.click("#send");
  const reply = page.locator("#thread li.chat").filter({ hasText: "A made-up reply about the clafoutis." });
  await expect(reply).toBeVisible();
  // The card sits under the reply that made it, 12 px below, and shows what the recipe holds — nothing it lacks.
  const card = page.locator("#thread li.card").last();
  await expect(card.locator(".rc-kicker")).toHaveText(WORDS["card.recipe"]);
  await expect(card.locator(".rc-title")).toHaveText("Made-up clafoutis");
  await expect(card.locator(".rc-cat")).toHaveText("Rangée dans : Desserts");
  await expect(card.locator(".rc-facts")).toHaveText("Pour 6 personnes · 45 min");
  await expect(card.locator(".rc-list li")).toHaveText(["500 g de made-up cherries", new RegExp(`^made-up sugar ${WORDS["card.unsure"].replace(/[()]/g, "\\$&")}`)]); // (its button under it: zz-hers.spec)
  await expect(card.locator("mark.doubt")).toHaveText(WORDS["card.unsure"]);
  await expect(card).not.toContainText(WORDS["card.steps"]);
  await expect(card.locator(".rc-state .rest")).toHaveText(WORDS["state.draft.foot"].replace("{titre}", "Made-up clafoutis")); // drawn, its title first; `state.draft` is in the page for a screen reader
  expect(await page.evaluate(() => {
    const c = [...document.querySelectorAll("#thread li.card")].at(-1)!;
    return [c.previousElementSibling!.classList.contains("chat"), Math.round(c.getBoundingClientRect().top - c.previousElementSibling!.getBoundingClientRect().bottom)];
  })).toEqual([true, 12]);
  for (const b of await card.locator(".rc-acts .btn").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // The card's inner hairlines stop at the text on both sides; a button's words are centred (the run note's m7, n2).
  expect(await card.evaluate((li) => { const line = getComputedStyle(li.querySelector(".rc + .rc")!, "::before"); return [line.left, line.right, getComputedStyle(li.querySelector(".rc-acts .btn")!).textAlign]; })).toEqual(["18px", "18px", "center"]);
  await accessible(page);

  // « À compléter » shows in the bar with its line; closed, it takes one row.
  const todo = page.locator("#todo");
  await openTodo(page);
  // What is missing, the first that applies: the doubtful figure comes before the steps.
  await expect(todo.locator(".todo-item").filter({ hasText: "Made-up clafoutis" }).first()).toHaveText("Made-up clafoutis — Un chiffre à vérifier : made-up sugar");
  await page.locator("#todo-close").click();
  await expect(todo.locator(".todo-open")).toBeHidden();

  // « Corriger »: the chat's own line, no call.
  await card.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect(page.locator(".asking .asking-words")).toHaveText(WORDS["correct.ask"]);
  expect(await left()).toBe(0);

  // She adds the steps: a new card, the older one folded to its name and its line, with no button.
  const recipe = await page.evaluate(async () => (await (await fetch("api/thread")).json()).cards.at(-1).recipe);
  await script([save({ recipe_id: recipe, steps: ["Made-up step one.", "Made-up step two."] }), say("A made-up reply about the steps.")]);
  await page.fill("#text", "made-up: its steps");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply about the steps." })).toBeVisible();
  const folded = page.locator("#thread li.card .rcard.folded").last();
  await expect(folded.locator(".rc-state")).toHaveText(WORDS["state.replaced"]);
  await expect(folded.locator(".rc-tag")).toHaveText(WORDS["card.old"]); // never « Brouillon » nor « Sur ton site »
  expect(await folded.locator(".rc-tag").evaluate((t) => { const s = getComputedStyle(t); return [s.backgroundColor, s.boxShadow !== "none"]; })).toEqual(["rgba(0, 0, 0, 0)", true]); // …and not drawn like one
  await expect(folded.locator("button")).toHaveCount(0);
  const latest = page.locator("#thread li.card").last();
  await expect(latest.locator(".steps li")).toHaveText(["Made-up step one.", "Made-up step two."]);

  // « Publier »: the card says it is on her site, with its day; its button leads to the recipe's page, where her
  // phone is shown « Ma cuisine » in the bar, still in view on a long page — and back.
  await latest.getByRole("button", { name: WORDS["btn.publish"] }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  await expect(page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] })).toHaveCount(0);
  await page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] }).click();
  // Her taps the page itself reports (§12): the list opened and closed, « Voir sur le site » with its recipe and version.
  expect(taps.map((t) => t.tap)).toEqual(["todo.open", "todo.close", "see"]);
  expect(taps[0]).toMatchObject({ lines: expect.any(Number) });
  expect(taps[2]).toMatchObject({ recipe, version: 2 });
  await expect(page).toHaveURL(/\/recette\/made-up-clafoutis(-\d+)?$/);
  await expect(page.locator("h1")).toHaveText("Made-up clafoutis");
  await expect(page.locator("ol.steps li")).toHaveCount(2);
  const menu = page.locator("header.bar #menu"), herChat = page.locator(`.rows-menu a[href="${ME}"]`);
  await expect(menu).toHaveText(new RegExp(`^${WORDS["head.menu"]}( · .+ · [0-9]+)?$`));
  await page.mouse.wheel(0, 3000);
  await expect(menu).toBeInViewport({ ratio: 1 });
  await accessible(page);
  await page.goto("/");
  await expect(page.locator("a.rrow").filter({ hasText: "Made-up clafoutis" })).toBeVisible();
  await menu.click();
  await herChat.click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  // Published, it stays on « À compléter » for its doubtful figure — the list is her quiet reminder, not the chat's.
  await expect(page.locator("#todo-list li")).not.toHaveCount(0);
});

test("one site, three widths: the home in one, two and three columns, a recipe in two on a wide window, her kitchen one column of 720 px — and the phone as it was", async ({ page }) => {
  // (The recipe published by the test above is on the site.)
  const columns = () => page.evaluate(() => {
    const rows = document.querySelector(".home .cat .rows")!, cs = getComputedStyle(rows);
    return cs.display === "grid" ? cs.gridTemplateColumns.split(" ").length : 1;
  });
  // (« Carnet », v2.122) At every width a recipe is a row on the page's own ground: no white group, no white tile, the rows of a line level.
  // The search's box, which is white and wide, is no tile: it is left out of that count.
  const tiles = () => page.evaluate(() => {
    const white = "rgb(255, 255, 255)", rows = [...document.querySelectorAll(".home .cat .rows")];
    const column = Math.max(...rows.map((r) => r.querySelector("li")!.getBoundingClientRect().width));
    return { group: rows.filter((r) => getComputedStyle(r).backgroundColor === white).length, tiles: rows.every((r) => [...r.children].every((li) => getComputedStyle(li).backgroundColor === "rgba(0, 0, 0, 0)" && getComputedStyle(li).borderTopLeftRadius === "0px")),
      widest: [...document.querySelectorAll("main *")].filter((n) => !n.closest(".hfind") && getComputedStyle(n).backgroundColor === white && n.getBoundingClientRect().width > column + 1).length,
      level: rows.every((r) => { const tops = new Map<number, number[]>(); for (const li of r.children) { const b = li.getBoundingClientRect(); tops.set(Math.round(b.top), [...(tops.get(Math.round(b.top)) ?? []), Math.round(b.height)]); } return [...tops.values()].every((h) => new Set(h).size === 1); }) };
  });
  const sane = () => page.evaluate((floor) => ({
    sideways: document.documentElement.scrollWidth > window.innerWidth, // nothing wider than the window
    small: [...document.querySelectorAll("main *")].filter((n) => n.children.length === 0 && (n.textContent ?? "").trim() && parseFloat(getComputedStyle(n).fontSize) < floor).length,
    edge: [...document.querySelectorAll(".group")].filter((g) => g.getBoundingClientRect().width >= window.innerWidth).length, // nothing stretched edge to edge
  }), FLOOR);
  const clean = { sideways: false, small: 0, edge: 0 };
  for (const [width, height, wanted] of [[393, 852, 1], [834, 1194, 2], [1024, 1366, 2], [1194, 834, 2], [1280, 800, 2], [1440, 900, 2]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    expect(await columns(), `home at ${width}`).toBe(wanted);
    expect(await sane(), `home at ${width}`).toEqual(clean);
    expect(await page.locator(".home .page").evaluate((p) => p.getBoundingClientRect().width)).toBeLessThanOrEqual(1200);
    if (wanted > 1) await expect.poll(tiles, `tiles at ${width}`).toEqual({ group: 0, tiles: true, widest: 0, level: true });
    // A category's heading starts on its tiles' own left edge (the run note's m6).
    // (from 1,100 px the category stands in the margin, beside its tiles — this holds for the middle widths.)
    if (wanted > 1 && width < 1100) expect(await page.evaluate(() => { const h = document.querySelector(".home .ghead"); return h ? Math.round(h.getBoundingClientRect().left - h.parentElement!.querySelector(".rows li")!.getBoundingClientRect().left) : 0; })).toBe(0);
    // An iPhone: one column of rows, with no ground of their own (« Carnet », v2.122).
    // (Colours fade over 0.15 s in the panel's version: a colour is read once it has settled.)
    if (wanted === 1) await expect.poll(() => page.evaluate(() => { const cs = getComputedStyle(document.querySelector(".home .cat .rows")!); return [cs.backgroundColor, cs.display]; })).toEqual(["rgba(0, 0, 0, 0)", "grid"]);
  }
  // A recipe's page: one column on an iPhone and a tablet upright, two on a wide window, the steps beside the ingredients.
  const halves = () => page.evaluate(() => {
    const a = document.querySelector(".col-a")!, b = document.querySelector(".col-b")!;
    const first = (n: Element) => n.firstElementChild!.getBoundingClientRect(), list = document.querySelector(".lines")!.getBoundingClientRect(), steps = document.querySelector("ol.steps")!.getBoundingClientRect();
    return { display: [getComputedStyle(a).display, getComputedStyle(b).display], beside: steps.left >= list.right, under: steps.top >= list.bottom, top: [first(a).top, first(b).top].map(Math.round),
      line: Math.round(steps.width / (parseFloat(getComputedStyle(document.querySelector("ol.steps li")!).fontSize) * 0.5)) };
  });
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/");
  await page.locator("a.rrow").filter({ hasText: "Made-up clafoutis" }).first().click();
  await page.waitForURL(/\/recette\//); // the page whole, not only begun: a tap comes back while its parts are still arriving
  const address = page.url();
  expect(await halves()).toMatchObject({ display: ["contents", "contents"], beside: false, under: true });
  await page.setViewportSize({ width: 834, height: 1194 });
  await page.goto(address);
  expect(await halves()).toMatchObject({ display: ["contents", "contents"], beside: false, under: true });
  // The page 744 px with margins of 32, so its words keep the 680 they had at 720 with margins of 20.
  expect(await page.locator(".recipe .page").evaluate((p) => { const cs = getComputedStyle(p), wide = p.getBoundingClientRect().width; return [wide, wide - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)]; })).toEqual([744, 680]);
  for (const [width, height] of [[1194, 834], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(address);
    const seen = await halves();
    expect(seen, `recipe at ${width}`).toMatchObject({ beside: true }); // the title runs across both halves: the halves are laid out by their block, not as two boxes
    expect(seen.line).toBeLessThanOrEqual(110); // a line of the steps: about 80 characters at most at 21 px
    expect(await sane()).toEqual(clean);
    await accessible(page);
  }
  // Her kitchen on a wide window: the bar's words, the thread and the box in one column of 720 px, centred; Tab reaches the box with a ring.
  // (This run's browser says its pointer is a finger; a Mac's says a pointer of its own — the page asks exactly that.)
  await page.addInitScript(() => {
    const ask = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q === "(pointer: coarse)" ? { ...ask(q), matches: false, media: q } as MediaQueryList : ask(q));
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const column = await page.evaluate(() => ["#menu", "#scroller", "#box"].map((sel) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
  for (const [left, right] of column) { expect(left).toBeGreaterThanOrEqual(360); expect(right).toBeLessThanOrEqual(1080); }
  await page.locator("#text").focus();
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return [document.activeElement!.tagName !== "BODY", cs.outlineStyle, cs.outlineWidth, cs.outlineOffset]; });
  expect(ring).toEqual([true, "solid", "2px", "2px"]);
  // Return sends on a device with a keyboard and a pointer of its own; Shift with Return makes a new line.
  await script([say("A made-up reply to the Return key.")]);
  await page.locator("#text").fill("made-up words by keyboard");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("and a second line");
  expect(await page.locator("#text").inputValue()).toBe("made-up words by keyboard\nand a second line");
  await page.keyboard.press("Enter");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to the Return key.");
});

test("a wide recipe holds its list of ingredients beside the steps: twelve stay in view at the last step, twenty go up with the page; one scroll, the page's; the back row never covered (v2.56)", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const made: string[] = [];
  for (const [title, count] of [["Made-up twelve things", 12], ["Made-up twenty things", 20]] as const) {
    await script([
      save({ title, category: "Plats", ingredients: Array.from({ length: count }, (_, i) => ({ text: `${i + 1} made-up thing`, unsure: false })), steps: Array.from({ length: 24 }, (_, i) => `Made-up step ${i + 1}, long enough to take two lines of the column on a wide window.`) }),
      say(`A made-up reply about ${title}.`),
    ]);
    await page.fill("#text", `made-up: ${title}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply about ${title}.` })).toBeVisible();
    await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
    const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
    await expect(see).toBeVisible();
    made.push((await see.getAttribute("href"))!);
  }
  await page.setViewportSize({ width: 1180, height: 820 });
  const scrollers = () => page.evaluate(() => [...document.querySelectorAll("main, main *")].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1).map((n) => n.className));
  /** The page scrolled until the last step's foot is at the window's foot; then where the list of ingredients stands. */
  const atLastStep = async () => {
    await page.evaluate(() => { const last = [...document.querySelectorAll("ol.steps li")].at(-1)!.getBoundingClientRect(); window.scrollBy(0, last.bottom - window.innerHeight); });
    return page.evaluate(() => {
      const rows = [...document.querySelectorAll(".col-a > .lines > li")].map((li) => li.getBoundingClientRect()), bar = document.querySelector("header.bar")!.getBoundingClientRect().bottom;
      return { held: document.querySelector(".col-a > .lines")!.classList.contains("fits"), first: rows[0]!.top >= bar && rows[0]!.bottom <= window.innerHeight, last: rows.at(-1)!.top >= bar && rows.at(-1)!.bottom <= window.innerHeight,
        halfMoves: document.querySelector(".col-a .large")!.getBoundingClientRect().bottom < bar };
    });
  };
  await page.goto(made[0]!);
  expect(await scrollers()).toEqual([]);
  // The left half reads title, facts, photos, ingredients, and goes up with the page; the list is what is held.
  expect(await page.evaluate(() => { const top = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().top; return top(".col-a .large") < top(".col-a .facts") && top(".col-a .facts") < top(".col-a .lines"); })).toBe(true);
  expect(await atLastStep()).toEqual({ held: true, first: true, last: true, halfMoves: true });
  await page.goto(made[1]!);
  expect(await scrollers()).toEqual([]); // no scroll of its own anywhere
  expect(await atLastStep()).toMatchObject({ held: false, first: false });
  expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true); // the page's own scroll bar, the only one
  // (the picture pass, M2) At 1,470 × 956, scrolled to the page's end: the back row is whole in view and nothing held lies over it; the title is not left half under the bar.
  await page.setViewportSize({ width: 1470, height: 956 });
  await page.goto(made[0]!);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => {
    const back = document.querySelector("a.backrow")!.getBoundingClientRect(), list = document.querySelector(".col-a > .lines")!.getBoundingClientRect(), bar = document.querySelector("header.bar")!.getBoundingClientRect().bottom;
    const title = document.querySelector(".col-a .large")!.getBoundingClientRect(), top = document.elementFromPoint(back.left + back.width / 2, back.top + back.height / 2);
    return { backInView: back.top >= bar && back.bottom <= window.innerHeight, backOnTop: !!top && !!top.closest("a.backrow"), listClear: list.bottom <= back.top, title: title.bottom <= bar || title.top >= bar };
  })).toEqual({ backInView: true, backOnTop: true, listClear: true, title: true });
});

test("a tap the site could not carry out: the button back, « Ça n'a pas marché… » above the box, he is told once; a working tap takes the line away; no connection is the offline line (v2.52)", async ({ page }) => {
  await script([save({ title: "Made-up tap that fails", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."] }), say("A made-up reply before the failing tap.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a recipe to publish");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply before the failing tap.");
  const card = page.locator("#thread li.card").last(), publish = card.getByRole("button", { name: WORDS["btn.publish"] });
  const cardId = (await card.getAttribute("data-card"))!;
  const events: { kind: string; data: Record<string, unknown> }[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/event")) events.push(JSON.parse(r.postData() ?? "{}")); });
  let answer: "500" | "none" | "pass" = "500";
  await page.route("**/api/card/*/publish", (route) => (answer === "500" ? route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"server"}' }) : answer === "none" ? route.abort("connectionfailed") : route.continue()));
  for (let i = 0; i < 2; i++) {
    await publish.click();
    await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
    await expect(publish).toBeEnabled();
    await expect(card.locator(".rc-state .rest")).toHaveText(WORDS["state.draft.foot"].replace("{titre}", "Made-up tap that fails")); // the card exactly as it was
  }
  await expect.poll(() => events.filter((e) => e.kind === "erreur").length).toBe(2);
  // Inside the box the box's edge wins: the line's words start where her words start in the card, and its wash is as wide as the card.
  expect(await page.evaluate(() => {
    const note = document.getElementById("note")!, r = document.createRange(); r.selectNodeContents(note);
    const text = document.getElementById("text")!, box = document.querySelector(".boxcard")!, card = box.getBoundingClientRect(), wash = note.getBoundingClientRect();
    const line = Math.round(parseFloat(getComputedStyle(box).borderLeftWidth)); // up to the card's own line, whatever its width
    return [Math.round(r.getBoundingClientRect().left - (text.getBoundingClientRect().left + parseFloat(getComputedStyle(text).paddingLeft))), Math.round(wash.left - card.left) <= line, Math.round(card.right - wash.right) <= line];
  })).toEqual([0, true, true]);
  // She had scrolled up so that « Publier » stands just above the box: a box growing from her own words moves
  // nothing; the failed tap's line moves the thread just enough for the button to stand whole 40 px above the box. Long enough that the button, once landed, is still more than 80 px from the thread's end at any size of
  // type: nearer than that the page keeps her AT the end, which is another rule — with one line of hers it was 54 px. And far enough for « Aller en bas » to be there before the landing and after it: its strip takes 54 px of
  // the thread's foot, and with three lines, under the shorter head, it left in between.
  // The landing during which « Aller en bas » leaves is the next test's.
  await page.fill("#text", `made-up message so that the card is not the thread's end, ${"with made-up words enough to fill many lines of her bubble at any size of type, ".repeat(5)}and no more`);
  await script([say("A made-up reply under the card.")]);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply under the card.");
  const place = () => page.evaluate(() => document.getElementById("scroller")!.scrollTop);
  // Measured to the thread's own foot: « Aller en bas » has a strip of its own between the thread and the box.
  const clearance = () => publish.evaluate((b) => Math.round(document.getElementById("scroller")!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom));
  await publish.evaluate((b) => { const t = document.getElementById("scroller")!; t.scrollTop += b.getBoundingClientRect().bottom - (t.getBoundingClientRect().bottom - 8); });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // the scroll is heard, as after a finger's
  await expect(page.locator("#note")).toBeHidden(); // her send took the line away
  await expect(page.locator("#to-end")).toBeVisible();
  const held = await place();
  await page.locator("#text").fill("made-up line one\nmade-up line two\nmade-up line three");
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // two frames: every observer has run
  expect(await place()).toBe(held); // her own words growing the box: nothing moves
  await page.locator("#text").fill("");
  // (The touch is made where the button stands: the test's own click would first bring it into view, now that the
  // thread keeps an inset at its foot, and nothing would be left for the page to do.)
  await publish.evaluate((b: HTMLButtonElement) => b.click());
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  await expect.poll(clearance).toBe(44); // just enough, and no further: the one inset of every landing
  await expect(page.locator("#to-end")).toBeVisible();
  await expect.poll(() => events.filter((e) => e.kind === "erreur").length).toBe(3);
  expect(events.filter((e) => e.kind === "erreur")[0]!.data).toMatchObject({ tap: "publish", card: cardId, status: 500 });
  // (m7; v2.168, cure 14) No connection at all: nothing is kept to send later, so nothing is promised — the
  // connection is said, never « il partira tout seul »; and nothing told to him.
  answer = "none";
  await publish.click();
  await expect(page.locator("#note")).toHaveText(WORDS["door.offline"]);
  await expect(page.locator("#note")).not.toHaveText(WORDS["err.offline"]);
  await expect(publish).toBeEnabled();
  expect(events.filter((e) => e.kind === "erreur")).toHaveLength(3);
  // A tap that works: the card's state line, the line above the box gone.
  answer = "500";
  await publish.click();
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  answer = "pass";
  await publish.click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  await expect(page.locator("#note")).toBeHidden();
});

test("a tap that fails while « Aller en bas » leaves: « Publier » stands 44 px above the thread's foot all the same, and stays there", async ({ page }) => {
  await script([save({ title: "Made-up tap at the edge", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."] }), say("A made-up reply before the tap at the edge.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a recipe near the edge");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply before the tap at the edge.");
  await page.route("**/api/card/*/publish", (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"server"}' }));
  const publish = page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }), toEnd = page.locator("#to-end");
  const settled = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // « Aller en bas » is there while the end is more than half a view away. The thread is given the length — a blank at
  // its foot, by a rule of the page, so that no redraw takes it away — that puts the end just past that half before the
  // tap, and just within it once the button has landed: the button 20 px under the foot, the end half a view below it.
  await page.evaluate(() => { const s = document.createElement("style"); s.id = "made-up-blank"; s.textContent = "#thread { padding-bottom: 1500px !important; }"; document.head.append(s); });
  const place = () => publish.evaluate((b) => { const t = document.getElementById("scroller")!; t.scrollTop += b.getBoundingClientRect().bottom - (t.getBoundingClientRect().bottom + 20); });
  await place();
  await settled();
  await expect(toEnd).toBeVisible();
  const half = await publish.evaluate((b) => {
    const t = document.getElementById("scroller")!, after = t.scrollHeight - t.scrollTop - (b.getBoundingClientRect().bottom - t.getBoundingClientRect().top), half = t.clientHeight / 2;
    document.getElementById("made-up-blank")!.textContent = `#thread { padding-bottom: ${1500 - after + half}px !important; }`;
    return half;
  });
  expect(half - 44, "past the 80 px within which the page keeps her at the end").toBeGreaterThan(80);
  await place();
  await settled();
  await expect(toEnd).toBeVisible(); // there before the tap…
  await publish.evaluate((b: HTMLButtonElement) => b.click());
  await expect(page.locator("#note")).toHaveText(WORDS["err.tap"]);
  await expect(toEnd).toBeHidden(); // …and gone after it
  const clearance = () => publish.evaluate((b) => Math.round(document.getElementById("scroller")!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom));
  await expect.poll(clearance).toBe(44);
  await settled();
  expect(await clearance()).toBe(44);
  await expect(toEnd).toBeHidden(); // the second move has not brought it back
});

test("the five settings: a look's card under the reply, her home drawn small and inert; each value of each setting read on her home — no text under 18 px, nothing cut, the contrast; « Je garde » dresses her site (v2.47)", async ({ page }) => {
  const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" }; // each « as it is »
  const look = (input: object) => step([{ type: "tool_use", id: "toolu_look", name: "propose_look", input: { ...NOTHING, ...input } }], "tool_use");
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  /** She asks, the chat proposes: returns the preview's address of the newest look card. */
  const propose = async (input: object, words: string) => {
    await script([look(input), say(`A made-up reply: ${words}.`)]);
    await page.fill("#text", `made-up: ${words}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${words}.` })).toBeVisible();
    return (await page.locator("#thread li[data-look]").last().locator("iframe").getAttribute("src"))!;
  };
  const wanted: [object, string][] = [
    [{ theme: "creme" }, "cream colours"], [{ theme: "sauge" }, "sage colours"], [{ theme: "brique" }, "brick colours"],
    [{ size: "grand" }, "larger text"], [{ size: "tres-grand" }, "largest text"], [{ cards: "photo" }, "tiles"],
    [{ title: "Made-up kitchen of forty characters long" }, "a long title"],
    [{ size: "tres-grand", cards: "photo", title: "Made-up kitchen of forty characters long" }, "largest text with tiles and a long title"],
  ];
  const previews: string[] = [];
  for (const [input, words] of wanted) previews.push(await propose(input, words));
  // The newest card: the heading where « Voici la recette » stands, her home in a frame 220 px tall on a phone, its
  // inner page at her own screen's width and scaled to the card —
  // inert, hidden from a screen reader — and the two buttons, 56 px, « Je garde » the dark one. Older ones are folded.
  const card = page.locator("#thread li[data-look]").last();
  await expect(card.locator(".rc-kicker")).toHaveText(WORDS["card.wish"]);
  expect(await card.evaluate((li) => {
    const frame = li.querySelector(".lframe") as HTMLElement, site = frame.querySelector("iframe")!, r = frame.getBoundingClientRect(), s = site.getBoundingClientRect();
    const [keep, no] = [...li.querySelectorAll(".rc-acts button")].map((b) => [b.textContent, Math.round(b.getBoundingClientRect().height), getComputedStyle(b).backgroundColor]);
    return { frame: [Math.round(r.height), frame.hasAttribute("inert"), frame.getAttribute("aria-hidden"), site.tabIndex, getComputedStyle(frame).pointerEvents], inner: site.offsetWidth === Math.min(Math.max(innerWidth, 320), 1280),
      fills: Math.abs(s.width - r.width) <= 2, under: li.previousElementSibling!.classList.contains("chat"), keep, no };
  })).toEqual({ frame: [220, true, "true", -1, "none"], inner: true, fills: true, under: true, keep: [WORDS["btn.keep"], CHAT ? 54 : 50, CHAT ? "rgb(255, 250, 240)" : "rgb(27, 28, 31)"], no: [WORDS["btn.nothanks"], CHAT ? 54 : 50, CHAT ? "rgb(255, 250, 240)" : "rgb(255, 255, 255)"] }); // in the living dress a look's are outlined, never lit
  const folded = page.locator("#thread li[data-look]").nth(-2);
  await expect(folded.locator("button")).toHaveCount(0);
  await expect(folded.locator(".rc-state")).toHaveText(WORDS["state.replaced"]);
  await accessible(page);
  // Each value, on her home as her phone previews it.
  const read = () => page.evaluate((floor) => {
    const texts = [...document.querySelectorAll("body *")].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) && (n as HTMLElement).offsetParent !== null);
    const b = getComputedStyle(document.body);
    return { body: document.body.className, ground: b.backgroundColor, type: Math.round(parseFloat(b.fontSize) * 100) / 100, small: texts.filter((n) => parseFloat(getComputedStyle(n).fontSize) < floor).length,
      sideways: document.documentElement.scrollWidth > window.innerWidth, cut: texts.filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== "visible").length,
      link: (() => { const a = document.body.appendChild(document.createElement("i")); a.style.color = "var(--link)"; const c = getComputedStyle(a).color; a.remove(); return c; })(), menu: document.querySelectorAll("#menu, dialog, .hbar").length, rows: getComputedStyle(document.querySelector(".rows")!).gridTemplateColumns.split(" ").length,
      short: [...document.querySelectorAll("a.rrow")].filter((a) => a.getBoundingClientRect().height < 48).length };
  }, FLOOR);
  const clean = { small: 0, sideways: false, cut: 0, short: 0, menu: 0 }; // her site in a card is her site as a visitor has it (design/product.md)
  /** A size of type as drawn: its written figure × the text size's own figure × the base. */
  const at = (written: number, figure = 1) => Math.round(written * typed(figure) * 100) / 100;
  const expected = [
    { body: "home theme-creme size-normal cards-ligne", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19) },
    { body: "home theme-sauge size-normal cards-ligne", ground: "rgb(238, 243, 235)", link: "rgb(31, 107, 61)", type: at(19) },
    { body: "home theme-brique size-normal cards-ligne", ground: "rgb(247, 238, 234)", link: "rgb(155, 44, 31)", type: at(19) },
    { body: "home theme-creme size-grand cards-ligne", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19, 1.15) },
    { body: "home theme-creme size-tres-grand cards-ligne", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19, 1.3) },
    { body: "home theme-creme size-normal cards-photo", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19), rows: 2 },
    { body: "home theme-creme size-normal cards-ligne", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19) },
    { body: "home theme-creme size-tres-grand cards-photo", ground: "rgb(248, 243, 231)", link: "rgb(138, 75, 8)", type: at(19, 1.3), rows: 2 },
  ];
  /** Her title as drawn: its size, its lines, alone on them, and that nothing of it is cut. */
  const title = () => page.evaluate(() => {
    const h = document.querySelector("#titre .large") as HTMLElement, r = h.getBoundingClientRect(), cs = getComputedStyle(h);
    const words = document.createRange(); words.selectNodeContents(h);
    return { size: Math.round(parseFloat(cs.fontSize) * 10) / 10, lines: Math.round(words.getBoundingClientRect().height / parseFloat(cs.lineHeight)), alone: document.getElementById("titre")!.children.length === 1,
      whole: h.scrollWidth <= h.clientWidth + 1 && r.right <= window.innerWidth, wide: Math.round(r.width) >= window.innerWidth - 48 };
  });
  for (const [i, preview] of previews.entries()) {
    await page.goto(preview);
    expect(await read(), preview).toMatchObject({ ...clean, ...expected[i] });
    await accessible(page);
    // A short title is on one line, times the title's own scale; forty characters are set at 28 px, two lines on an
    // iPhone and three at most at the largest text. Nothing shares its line (design/product.md, v2.145: « Tari Agent » is in « Menu »).
    if (i < 6) expect(await title(), preview).toMatchObject({ lines: 1, alone: true, whole: true,size: Math.round(at(32, i === 3 ? 1.15 : i === 4 ? 1.25 : 1) * 10) / 10 }); // titles at 32 px, the title's own scale 1.15 and 1.25
    // It stops before the cook, never under him: forty characters stand on three lines at most on an iPhone.
    if (i === 6) { const t = await title(); expect(t).toEqual({ size: Math.round(at(28) * 10) / 10, lines: t.lines, alone: true, whole: true, wide: false }); expect(t.lines).toBeLessThanOrEqual(3); }
    if (i === 7) { const t = await title(); expect(t).toMatchObject({ size: 26.6, /* beside the cook a long title does not grow with the text (site-top.css) */ alone: true, whole: true }); expect(t.lines).toBeLessThanOrEqual(3); }
    // The three taps of the door work on the whole title, its second line included (her signed-in phone is sent on to her section).
    if (i === 6) {
      const box = (await page.locator("#titre .large").boundingBox())!;
      for (let n = 0; n < 3; n++) await page.mouse.click(box.x + 30, box.y + box.height - 8);
      await expect(page).toHaveURL(/\/cuisine\/$/);
    }
  }
  await page.goto(previews.at(-1)!);
  // The tightest pair: her long title whole (held above); a tile's photo at 4 to 3 with its title under it.
  expect(await page.evaluate(() => {
    const h = document.querySelector("#titre .large")!, lines = Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight));
    const tile = document.querySelector(".rows li")!, pic = tile.querySelector(".thumb")!.getBoundingClientRect(), words = tile.querySelector(".rtext")!.getBoundingClientRect();
    void lines; // how many lines it takes is for the design to rule (the staged gap): here, only that it is whole
    return { title: h.textContent, whole: h.scrollWidth <= h.clientWidth + 1 && h.getBoundingClientRect().right <= window.innerWidth, shape: Math.round((pic.width / pic.height) * 100) / 100, under: words.top >= pic.bottom - 1 };
  })).toEqual({ title: "Made-up kitchen of forty characters long", whole: true, shape: 1.33, under: true });
  // « Je garde »: the card says so, and her site is dressed — for the readers too.
  await page.goto(ME);
  const last = page.locator("#thread li[data-look]").last();
  await last.getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(page.locator("#thread li[data-look]").last().locator(".rc-state")).toHaveText(WORDS["look.kept"]);
  await expect(page.locator("#thread li[data-look]").last().locator("button")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator("body")).toHaveClass("home theme-creme size-tres-grand cards-photo");
  await expect(page.locator("#titre .large")).toHaveText("Made-up kitchen of forty characters long");
  // Her section in it too: her words at the larger size, the box's buttons no smaller.
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  expect(await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector("#thread .them")!).fontSize), (document.getElementById("mic")!.getBoundingClientRect().height || 50) >= 50, document.getElementById("send")!.getBoundingClientRect().height >= 50,
    document.documentElement.scrollWidth > window.innerWidth])).toEqual([at(19, 1.3), true, true, false]); // touch sizes never shrink; they may grow with her words
  await accessible(page);
  // Put back as built for the tests that follow: she asks for the look as built and keeps it.
  await script([look({ theme: "creme", size: "normal", cards: "ligne", title: "Tari Kitchen" }), say("A made-up reply: as it was.")]);
  await page.fill("#text", "made-up: as it was");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply: as it was." })).toBeVisible();
  await page.locator("#thread li[data-look]").last().getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(page.locator("#thread li[data-look]").last().locator(".rc-state")).toHaveText(WORDS["look.kept"]);
});

test("the thumbs: under the latest reply only, 48 px of touch; a thumb up thanks her and stays said; a thumb down opens five rows in the page — a row becomes her message, « Autre chose… » has the chat ask (v2.48, v2.50)", async ({ page }) => {
  // Each try's replies are its own: a second try finds the first's still in the thread.
  const run = Math.random().toString(36).slice(2, 8), judged = `A made-up reply to judge ${run}.`, repaired = `A made-up repair of the quantity ${run}.`;
  await script([say(judged)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up words before the thumbs");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(judged);
  // One row of thumbs in the whole thread: right under the latest reply, two quiet outlines at the left.
  const row = page.locator("#thread li.avis");
  await expect(row).toHaveCount(1);
  const up = row.getByRole("button", { name: WORDS["avis.up"] }), down = row.getByRole("button", { name: WORDS["avis.down"] });
  expect(await row.evaluate((li, judged) => {
    const [a, b] = [...li.querySelectorAll(".thumb")].map((t) => t.getBoundingClientRect()), glyph = li.querySelector(".thumb svg")!.getBoundingClientRect();
    const reply = li.previousElementSibling!, box = document.getElementById("box")!.getBoundingClientRect();
    return { under: reply.classList.contains("chat") && reply.textContent === judged, last: li === li.parentElement!.lastElementChild, touch: [a!.width, a!.height, b!.width, b!.height], apart: Math.round(b!.left - a!.right),
      glyph: [glyph.width, glyph.height, Math.round(glyph.left)], inView: a!.top > 0 && a!.bottom <= box.top, ground: getComputedStyle(li.querySelector(".thumb")!).backgroundColor };
  }, judged)).toEqual({ under: true, last: true, touch: [48, 48, 48, 48], apart: 8, glyph: [28, 28, 20] /* 28 px drawn in the same 48 px of touch, moved 2 px inside it: level with the text's left edge */, inView: true, ground: "rgba(0, 0, 0, 0)" });
  await accessible(page);
  // Thumb up: filled on its pale disc, and its words stay — a line that leaves in two seconds is a line she never read.
  await up.click();
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.thanks"]);
  await expect(up).toHaveAttribute("aria-pressed", "true");
  // (polled: the reads that follow a turn draw the row again, and a row just replaced has no style)
  await expect.poll(() => up.evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b.querySelector("svg")!).fill !== "none"])).toEqual([CHAT && !(await page.locator("body.a-elle").count()) ? "rgb(255, 233, 194)" : "rgb(233, 225, 208)", true]); // (a look kept by an earlier test wears its own colours)
  await page.waitForTimeout(2500);
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.thanks"]);
  // A touch on the given thumb takes it back.
  await up.click();
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.removed"]);
  await expect(up).toHaveAttribute("aria-pressed", "false");
  // Thumb down: five rows open in the page itself, under the thumbs; the reply above has not moved by a pixel.
  const replyTop = () => page.evaluate(() => Math.round(document.querySelector("#thread li.avis")!.previousElementSibling!.getBoundingClientRect().top));
  const before = await replyTop();
  await down.click();
  const why = row.locator(".avis-why");
  await expect(why.locator(".avis-ask")).toHaveText(WORDS["avis.ask"]);
  await expect(why.locator(".avis-choice")).toHaveText([WORDS["avis.said"], WORDS["avis.quantity"], WORDS["avis.missing"], WORDS["avis.unclear"], WORDS["avis.other"]]);
  expect(await why.evaluate((w) => {
    const rows = [...w.querySelectorAll(".avis-choice")].map((r) => r.getBoundingClientRect()), box = document.getElementById("box")!.getBoundingClientRect();
    return { heights: rows.every((r) => r.height >= 54), type: getComputedStyle(w.querySelector(".avis-choice")!).fontSize, shown: rows.at(-1)!.bottom <= box.top, inPage: getComputedStyle(w).position, focus: document.activeElement === w.querySelector(".avis-choice") };
  })).toEqual({ heights: true, type: px(19), shown: true, inPage: "static", focus: true });
  expect(await replyTop()).toBeLessThanOrEqual(before); // scrolled only as far as needed, never pushed down
  await accessible(page);
  // Escape closes them, the thumb stays given, the focus is back on it; « Fermer » does the same.
  await page.keyboard.press("Escape");
  await expect(why).toHaveCount(0);
  await expect(down).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.activeElement?.classList.contains("down"))).toBe(true);
  // Touched again it is taken back; touched once more the rows open again — and a row becomes her message.
  await down.click();
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.removed"]);
  await down.click();
  await script([say(repaired)]);
  await row.locator(".avis-choice").filter({ hasText: WORDS["avis.quantity"] }).click();
  await expect(page.locator("#thread li.elle").last()).toContainText(WORDS["avis.quantity"]);
  await expect(page.locator("#thread li.chat").last()).toHaveText(repaired);
  // The row has moved to the newer reply; nothing is shown under the older one.
  await expect(page.locator("#thread li.avis")).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelector("#thread li.avis")!.previousElementSibling!.textContent)).toBe(repaired);
  await expect(page.locator("#thread li.avis .thumb.given")).toHaveCount(0);
  // « Autre chose… » sends nothing of hers: the chat's own line asks, with no call.
  await page.locator("#thread li.avis").getByRole("button", { name: WORDS["avis.down"] }).click();
  const hers = await page.locator("#thread li.elle").count();
  await page.locator("#thread li.avis .avis-choice").filter({ hasText: WORDS["avis.other"] }).click();
  await expect(page.locator("#thread li.chat").last().locator(".para")).toHaveText(WORDS["correct.ask"]);
  expect(await page.locator("#thread li.elle").count()).toBe(hers);
  expect(await left()).toBe(0);
  // A write that fails puts the glyph back as it was and says so.
  await page.route("**/api/avis", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  const upNow = page.locator("#thread li.avis").getByRole("button", { name: WORDS["avis.up"] });
  await upNow.click();
  await expect(page.locator("#thread li.avis .avis-line")).toHaveText(WORDS["avis.failed"]);
  await expect(page.locator("#thread li.avis").getByRole("button", { name: WORDS["avis.down"] })).toHaveAttribute("aria-pressed", "true");
  await expect(upNow).toHaveAttribute("aria-pressed", "false");
});

test("a thumb she gave stays given whatever read of her thread lands after her touch: closed by Escape or by a touch outside, it is drawn as it is stored", async ({ page }) => {
  const run = Math.random().toString(36).slice(2, 8), judged = `A made-up reply read late ${run}.`;
  // Told when the page has taken a read of her thread in: the order of the reads is this test's, never the machine's.
  await page.addInitScript(() => {
    const json = Response.prototype.json;
    (window as any).__reads = 0;
    Response.prototype.json = function () { const thread = /\/api\/thread/.test(this.url); return json.call(this).then((v: unknown) => { if (thread) setTimeout(() => { (window as any).__reads += 1; }, 0); return v; }); };
  });
  const reads = () => page.evaluate(() => (window as any).__reads as number);
  // A read answered by the site BEFORE her touch, and given to the page after it. `which`: the read this one holds, from now.
  let which = 0, asked = () => {}, release = () => {};
  const hold = (n: number) => { which = n; const held = new Promise<void>((done) => (asked = done)); return held; };
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.route("**/api/thread*", async (route) => {
    const answer = await route.fetch(), body = await answer.text();
    if (which && body.includes(judged) && JSON.parse(body).turn === null && --which === 0) { const go = new Promise<void>((done) => (release = done)); asked(); await go; }
    await route.fulfill({ response: answer, body });
  });
  const row = page.locator("#thread li.avis"), down = row.getByRole("button", { name: WORDS["avis.down"] }), why = row.locator(".avis-why");
  const given = async (close: () => Promise<void>, held: Promise<void>) => {
    await held;
    const before = await reads(), stored = page.waitForResponse((r) => r.url().endsWith("/api/avis"));
    await down.click();
    expect((await stored).ok()).toBe(true);
    release();
    await expect.poll(reads).toBeGreaterThan(before);
    await expect(down).toHaveAttribute("aria-pressed", "true");
    await expect(why).toHaveCount(1); // the read took nothing from under her finger
    await close();
    await expect(why).toHaveCount(0);
    await expect(down).toHaveAttribute("aria-pressed", "true");
  };
  // The read made a moment after a turn's end, the second to hold the reply: it changes nothing drawn, so the row is not drawn again.
  const late = hold(2);
  await script([say(judged, 1500)]); // long enough for her page to have seen the turn running: that read is made only then
  await page.fill("#text", `made-up words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(judged, { timeout: 25_000 });
  await given(() => page.keyboard.press("Escape"), late);
  // Taken back; then any other read — she comes back to her page — which draws her thread again.
  await down.click();
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.removed"]);
  await expect.poll(async () => (await (await page.request.get(`${ME}api/thread`)).json()).avis.value).toBeNull();
  const back = hold(1);
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await given(() => page.locator(".ebar h1").click(), back);
  // And it is what the site holds: read again from nothing, it is still given.
  await page.unroute("**/api/thread*");
  await page.reload();
  await expect(down).toHaveAttribute("aria-pressed", "true");
  await down.click();
  await expect(row.locator(".avis-line")).toHaveText(WORDS["avis.removed"]);
});

test("« Retirer » and « Remettre » as she meets them: the card, its one button, « Sinon, laisse comme ça », the line after her tap — and the used button's own line on a second tap (the review's m15)", async ({ page }) => {
  const tool = (name: string, input: object) => step([{ type: "tool_use", id: "toolu_e2e", name, input }], "tool_use");
  await script([save({ title: "Made-up to withdraw and bring back", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."] }), say("A made-up reply before the withdrawal.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a recipe to withdraw");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply before the withdrawal.");
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  const address = (await see.getAttribute("href"))!;
  const recipe = await page.evaluate(async () => (await (await fetch("api/thread")).json()).cards.at(-1).recipe);
  // « Retirer »: its question, the recipe's name, one line, one button — and the way to leave it.
  await script([tool("prepare_withdrawal", { recipe_id: recipe }), say("A made-up reply with the withdrawal's card.")]);
  await page.fill("#text", "made-up: take it off my site");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply with the withdrawal's card.");
  const off = page.locator("#thread li.card").last();
  await expect(off.locator(".rc-kicker")).toHaveText(WORDS["card.withdraw"]);
  await expect(off.locator(".rc-title")).toHaveText("Made-up to withdraw and bring back");
  await expect(off.locator(".rc-else")).toHaveText(WORDS["card.else"]);
  await expect(off.locator("button")).toHaveText([WORDS["btn.withdraw"]]);
  await accessible(page);
  await off.getByRole("button", { name: WORDS["btn.withdraw"] }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state")).toHaveText(WORDS["withdraw.done"]);
  await expect(page.locator("#thread li.card").last().locator(".rc-else")).toHaveText(WORDS["withdraw.line"]); // where it is and how to have it back, still said
  await expect(page.locator("#thread li.card").last().locator("button")).toHaveCount(0);
  expect((await page.request.get(address)).status()).toBe(404);
  // The recipe's own published card now says it is withdrawn, folded, with no button (m4).
  const old = page.locator(`#thread li.card`).filter({ hasText: "Made-up to withdraw and bring back" }).first();
  await expect(old.locator(".rc-state")).toHaveText(WORDS["withdraw.done"]);
  await expect(old.locator(".rc-tag")).toHaveText(WORDS["withdraw.done"].replace(/\.$/, "")); // not « Brouillon »
  // « Remettre »: the same shape; after her tap the site shows the recipe again.
  await script([tool("prepare_restore", { recipe_id: recipe, version: null }), say("A made-up reply with the restore's card.")]);
  await page.fill("#text", "made-up: put it back");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply with the restore's card.");
  const back = page.locator("#thread li.card").last();
  await expect(back.locator(".rc-kicker")).toHaveText(WORDS["card.restore"]);
  await expect(back.locator("button")).toHaveText([WORDS["btn.restore"]]);
  await expect(back.locator(".rc-state")).toHaveText(WORDS["restore.today"]); // its version is of this very day: never today's date
  // A second tap from a page that has not heard of the first: the used button's own line (`state.done`), nothing done twice.
  // Its reading again after a reply is held until the tap, or it would have heard, and drawn the card anew under the finger.
  const cardId = (await back.getAttribute("data-card"))!;
  let hear = () => {};
  const deaf = new Promise<void>((done) => { hear = done; });
  await page.route("**/api/thread*", async (route) => { await deaf; await route.continue(); });
  expect((await (await page.request.post(`${ME}api/card/${cardId}/restore`, { headers: { origin: new URL(page.url()).origin } })).json()).tapped).toBe("done");
  await back.getByRole("button", { name: WORDS["btn.restore"] }).click();
  hear();
  await expect(page.locator(`#thread li[data-card="${cardId}"] .rc-done`)).toHaveText(WORDS["state.done"]);
  await expect(page.locator(`#thread li[data-card="${cardId}"] .rc-state`)).toHaveText(WORDS["restore.done"]);
  await expect(page.locator("#thread li.card .rc-else").filter({ hasText: WORDS["withdraw.line"] })).toHaveCount(0); // on her site again: nothing is kept aside
  expect((await page.request.get(address)).status()).toBe(200);
  // « Voir sur ton site » under « C'est remis. », and no « Corriger »: outlined, since that touch was another page's.
  const row = (id: string) => page.locator(`#thread li[data-card="${id}"]`), link = (id: string) => row(id).getByRole("link", { name: WORDS["btn.see"] });
  await expect(link(cardId)).toHaveAttribute("href", address);
  await expect(link(cardId)).not.toHaveClass(/\bmain\b/);
  await expect(row(cardId).locator("button")).toHaveCount(0);
  /** One more turn that brings a card, and her touch on its one button. */
  const once = async (name: string, input: object, button: string, reply: string) => {
    await script([tool(name, input), say(reply)]);
    await page.fill("#text", `made-up: ${reply}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").last()).toHaveText(reply);
    const last = page.locator("#thread li.card").last(), id = (await last.getAttribute("data-card"))!;
    await last.getByRole("button", { name: button }).click();
    await expect(row(id).locator("button")).toHaveCount(0);
    return id;
  };
  // Withdrawn again: there is nothing on her site to see from that card.
  await once("prepare_withdrawal", { recipe_id: recipe }, WORDS["btn.withdraw"], "A made-up reply to take it off again.");
  await expect(link(cardId)).toHaveCount(0);
  await expect(row(cardId).locator(".rc-state")).toHaveText(WORDS["restore.done"]);
  // Put back by her touch here: the main button in this opening, outlined at the next.
  const mine = await once("prepare_restore", { recipe_id: recipe, version: null }, WORDS["btn.restore"], "A made-up reply to put it back again.");
  await expect(row(mine).locator(".rc-state")).toHaveText(WORDS["restore.done"]);
  await expect(link(mine)).toHaveClass(/\bmain\b/);
  const was = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 700 });
  // Asked again: her thread is read after the tap, and a card let go in that instant measures nothing.
  await expect.poll(() => link(mine).evaluate((a) => ({ cut: a.scrollWidth > a.clientWidth + 1, tall: a.getBoundingClientRect().height >= 47.5 || a.getBoundingClientRect().height, wide: document.documentElement.scrollWidth > innerWidth }))).toEqual({ cut: false, tall: true, wide: false });
  if (process.env.SHOTS) { await link(mine).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/remis-320.png` }); }
  await page.setViewportSize(was);
  await page.reload();
  await expect(link(mine)).toBeVisible();
  await expect(link(mine)).not.toHaveClass(/\bmain\b/);
});

test("the card's own words: « Brouillon » then « Sur ton site » at its top, « Pas encore publiée. » at a draft's foot with the whole sentence for a screen reader; « Corriger » on the published card; her list's line for a change waiting (v2.68, v2.69)", async ({ page }) => {
  await script([save({ title: "Made-up gratin d'hier", ingredients: [{ text: "2 gousses d'ail", unsure: false }], steps: ["Faire revenir l'oignon."], serves: "4", time: "1 h", tip: "Made-up tip.", story: "Made-up story." }), say("A made-up reply with a whole draft.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a whole recipe");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply with a whole draft.");
  const card = page.locator("#thread li.card").last();
  await expect(card.locator(".rc-tag")).toHaveText(WORDS["card.draft"]);
  // Drawn: the short string; in the page for a screen reader: the whole sentence, once.
  expect((await card.locator(".rc-state.draft").evaluate((p) => [p.querySelector(".rest")!.textContent, p.querySelector(".rest")!.getAttribute("aria-hidden"), p.querySelector(".unseen")!.textContent])).map(plain))
    .toEqual([WORDS["state.draft.foot"].replace("{titre}", "Made-up gratin d’hier"), "true", WORDS["state.draft"]]);
  // A recipe is drawn with typographic apostrophes.
  await expect(card.locator(".rc-title")).toHaveText("Made-up gratin d’hier");
  await expect(card.locator(".rc-list li").first()).toHaveText("2 gousses d’ail");
  await expect(card.locator(".steps li").first()).toHaveText("Faire revenir l’oignon.");
  await card.getByRole("button", { name: WORDS["btn.publish"] }).click();
  const live = page.locator("#thread li.card").last();
  await expect(live.locator(".rc-tag")).toHaveText(WORDS["card.live"]);
  await expect(live.locator(".takeoff > button")).toHaveText(WORDS["btn.takeoff"]);
  // « Corriger » beside « Voir sur le site »: the chat's own line, no call.
  await script([]);
  await live.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect(page.locator(".asking .asking-words")).toHaveText(WORDS["correct.ask"]);
  expect(await left()).toBe(0);
  // A change to it waits: her list says so in its own words — never « pas encore publiée ».
  const recipe = await page.evaluate(async () => (await (await fetch("api/thread")).json()).cards.at(-1).recipe);
  await script([save({ recipe_id: recipe, time: "2 h" }), say("A made-up reply about the change.")]);
  await page.fill("#text", "made-up: two hours rather");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply about the change.");
  // Its card's tag: « Changement à publier » — never « Brouillon » for a recipe that is on her site — whole on one line, never cut.
  const waiting = page.locator("#thread li.card").last().locator(".rc-tag");
  await expect(waiting).toHaveText(WORDS["card.changed"]);
  // The line above its buttons begins with the title, in ink.
  const above = page.locator("#thread li.card").last().locator(".rc-state");
  expect(plain((await above.textContent())!)).toBe(WORDS["state.pending"].replace("{titre}", "Made-up gratin d’hier"));
  await expect(above.locator("b")).toHaveText("Made-up gratin d’hier");
  expect(await waiting.evaluate((t, floor) => [t.scrollWidth <= t.clientWidth + 1, t.getBoundingClientRect().height < 40, parseFloat(getComputedStyle(t).fontSize) >= floor], FLOOR)).toEqual([true, true, true]);
  await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-tres-grand"; });
  expect(await waiting.evaluate((t) => { const r = t.getBoundingClientRect(), card = t.closest(".rcard")!.getBoundingClientRect(); return [t.scrollWidth <= t.clientWidth + 1, r.left >= card.left && r.right <= card.right, r.height < 50]; })).toEqual([true, true, true]);
  await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-normal"; });
  await openTodo(page);
  const line = page.locator("#todo .todo-item").filter({ hasText: "Made-up gratin d'hier" });
  await expect(line).toContainText("Ton changement n'est pas encore sur ton site");
  await expect(line).not.toContainText("à la publier");
  // She publishes it: nothing of this test is left waiting (the recall would otherwise announce it in a later test).
  await page.locator("#todo-close").click();
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-tag")).toHaveText(WORDS["card.live"]);
});

test("a reply with numbered steps draws as a list in her thread, one step a line, escaped like any reply; a two-sentence reply is drawn as before (v2.78)", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const steps = ["1. Made-up <b>one</b>.", "2. Made-up two.", "3. Made-up three.", "4. Made-up four.", "5. Made-up five.", "6. Made-up six."];
  await script([say(steps.join("\n"))]);
  await page.fill("#text", "made-up: how do I do it?");
  await page.click("#send");
  const reply = page.locator("#thread li.chat").last();
  await expect(reply).toContainText("6. Made-up six.");
  // One paragraph, six lines: each step starts at the left edge, under the one before. Her tags are text, never markup.
  const drawn = await reply.locator(".para").evaluateAll((paras) => paras.map((p) => {
    const cs = getComputedStyle(p), box = p.getBoundingClientRect();
    return { lines: Math.round(box.height / parseFloat(cs.lineHeight)), fits: box.right <= innerWidth, bold: p.querySelector("b") !== null, text: p.textContent };
  }));
  expect(drawn).toEqual([{ lines: 6, fits: true, bold: false, text: steps.join("\n") }]);
  // Two short sentences, no break: one paragraph, as it was drawn before — on one line here.
  await script([say("Made-up one. Made-up two.")]);
  await page.fill("#text", "made-up: something short");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("Made-up one. Made-up two.");
  expect(await page.locator("#thread li.chat").last().locator(".para").evaluateAll((paras) => paras.map((p) => Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight))))).toEqual([1]);
});

// ---------- the Chrome pass's second batch ----------

for (const height of [660, 844]) {
  test(`a look's card on arrival at 390 x ${height}: both buttons whole above her box, the card 520 px at most, its inner page at her screen's width; « Je garde » dresses her kitchen at once — typed words, a chosen photo and her place untouched`, async ({ page }) => {
    test.setTimeout(120_000); // five exchanges and two looks kept: on a loaded machine the default half minute ran out
    await page.setViewportSize({ width: 390, height });
    const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    // A second try of this test begins clean: a look kept by a first try that did not finish is put back as built.
    if (!(await page.evaluate(() => document.body.classList.contains("theme-creme") && document.body.classList.contains("size-normal")))) {
      await script([step([{ type: "tool_use", id: "toolu_clean", name: "propose_look", input: { ...NOTHING, theme: "creme", size: "normal" } }], "tool_use"), say("A made-up reply: the look as built.")]);
      await page.fill("#text", "made-up: as built, before the test");
      await page.click("#send");
      await page.locator("#thread li[data-look]").last().getByRole("button", { name: WORDS["btn.keep"] }).click({ timeout: 25000 });
      await expect(page.locator("body")).toHaveClass(/theme-creme/);
      await expect(page.locator("body")).toHaveClass(/size-normal/);
    }
    await script([step([{ type: "tool_use", id: "toolu_look", name: "propose_look", input: { ...NOTHING, theme: "sauge", size: "grand" } }], "tool_use"), say("A made-up reply about a look.")]);
    await page.fill("#text", "made-up: another look");
    await page.click("#send");
    const card = page.locator("#thread li[data-look]").last();
    await expect(card.locator(".rc-acts button")).toHaveCount(2);
    await expect.poll(() => card.evaluate((li) => {
      const box = document.getElementById("box")!.getBoundingClientRect(), head = document.querySelector(".ehead")!.getBoundingClientRect();
      return [...li.querySelectorAll(".rc-acts button")].every((b) => {
        const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.top >= head.bottom && r.bottom <= box.top && (at === b || b.contains(at));
      });
    })).toBe(true);
    expect(await card.evaluate((li) => {
      const frame = li.querySelector(".lframe")!, site = frame.querySelector("iframe")!;
      return [Math.round(li.querySelector(".lcard")!.getBoundingClientRect().height) <= 520, Math.round(frame.getBoundingClientRect().height), site.offsetWidth, Math.abs(site.getBoundingClientRect().width - frame.getBoundingClientRect().width) <= 2];
    })).toEqual([true, 220, 390, true]);
    // She has words typed and a photo chosen, and reads a little higher up: « Je garde » changes none of it.
    await page.fill("#text", "made-up words she was typing");
    await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
    await expect(page.locator("#tray li")).toHaveCount(1);
    const before = await page.evaluate(() => ({ dress: document.body.className, loaded: performance.timeOrigin }));
    expect(before.dress).not.toContain("theme-sauge");
    await card.getByRole("button", { name: WORDS["btn.keep"] }).click();
    await expect(page.locator("body")).toHaveClass(/theme-sauge/);
    await expect(page.locator("body")).toHaveClass(/size-grand/);
    await expect(card.locator(".rc-state")).toHaveText(WORDS["look.kept"]);
    expect(await page.evaluate(() => ({ loaded: performance.timeOrigin, text: (document.getElementById("text") as HTMLTextAreaElement).value, tray: document.querySelectorAll("#tray li").length,
      ground: document.querySelector('meta[name="theme-color"]')!.getAttribute("content"), elle: document.body.classList.contains("elle") })))
      .toEqual({ loaded: before.loaded, text: "made-up words she was typing", tray: 1, ground: "#e9efe6", elle: true }); // no reload: the same page, her words and her photo where they were
    // Back to the look as built, for the tests after this one.
    await page.locator("#tray li").first().getByRole("button", { name: WORDS["photo.remove"] }).click();
    await page.fill("#text", "");
    await script([step([{ type: "tool_use", id: "toolu_back", name: "propose_look", input: { ...NOTHING, theme: "creme", size: "normal" } }], "tool_use"), say("A made-up reply about the look as it was.")]);
    await page.fill("#text", "made-up: as before");
    await page.click("#send");
    await page.locator("#thread li[data-look]").last().getByRole("button", { name: WORDS["btn.keep"] }).click();
    await expect(page.locator("body")).toHaveClass(/theme-creme/);
    await expect(page.locator("body")).toHaveClass(/size-normal/);
  });
}

test("« Corriger » on a card far up her thread: the box has the focus and the view is at the end in the touch itself; the line carries her recipe's title in a quiet tag, escaped; a second touch brings her back to it; three buttons in two rows on a published card (v2.84)", async ({ page }) => {
  await page.addInitScript(() => { (navigator as any).share = () => Promise.resolve(); }); // a device with its own share sheet: her card has no « Partager » all the same
  await script([save({ title: "Made-up <b>tarte</b> d'été", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h", tip: "Made-up.", story: "Made-up." }), say("A made-up reply with a draft far up.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a recipe that will be far up");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply with a draft far up.");
  const far = page.locator("#thread li.card").last();
  const cardId = await far.getAttribute("data-card");
  await far.getByRole("button", { name: WORDS["btn.publish"] }).click();
  const mine = page.locator(`#thread li[data-card="${cardId}"]`);
  /** Her card brought into view — looked up and scrolled inside the page, in one task: her thread is drawn again
   *  whenever it is read, and an element found a moment earlier may no longer be the one in the page. */
  const bring = () => page.evaluate((id) => document.querySelector(`#thread li[data-card="${id}"]`)!.scrollIntoView({ block: "center" }), cardId);
  await expect(mine.locator(".rc-tag")).toHaveText(WORDS["card.live"]);
  // One under the other: « Voir sur ton site », then « Corriger ». « Partager » has left her card for the recipe's page.
  expect(await mine.evaluate((li, word) => {
    const [see, correct] = [...li.querySelectorAll(".rc-acts > .btn")].map((b) => b.getBoundingClientRect());
    const acts = li.querySelector(".rc-acts")!.getBoundingClientRect();
    return { names: [...li.querySelectorAll(".rc-acts > .btn")].map((b) => b.textContent), row: Math.abs(see!.left - correct!.left) < 1, apart: correct!.top >= see!.bottom,
      inside: see!.left >= acts.left - 1 && correct!.right <= acts.right + 1, tall: Math.round(Math.min(see!.height, correct!.height)) >= 48, share: li.textContent!.includes(word) };
  }, WORDS["fam.share"])).toEqual({ names: [WORDS["btn.see"], WORDS["btn.correct"]], row: true, apart: true, inside: true, tall: true, share: false });
  // Many exchanges later the card is more than two screens up.
  for (let i = 0; i < 8; i++) {
    await script([say(`A made-up reply ${i}.\n\n${"A made-up line that fills the screen. ".repeat(12)}`)]);
    await page.fill("#text", `made-up words ${i}`);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").last()).toContainText(`A made-up reply ${i}.`, { timeout: 25000 }); // a loaded machine answers late; alone it never needs it
  }
  await bring();
  await script([]);
  const line = page.locator(".asking"), inThread = page.locator("#thread li.chat").filter({ hasText: WORDS["correct.ask"] });
  const stored = async () => (await (await page.request.get(wholeThread(`${ME}api/thread`))).json()).messages.filter((m: { text: string }) => m.text === WORDS["correct.ask"]).length;
  const had = await stored(), drawnBefore = await inThread.count();
  // In the touch itself: the focus, her recipe's name and the line above her box, the card where it was — read in the same task as the click, before any answer of the site.
  const atOnce = await mine.evaluate((li) => {
    const button = [...li.querySelectorAll("button")].find((b) => b.textContent === (window as any).W.correct)!, s = document.getElementById("scroller")!;
    const top = button.getBoundingClientRect().top, had = s.scrollTop;
    button.click();
    return { focus: document.activeElement === document.getElementById("text"), said: document.querySelector(".asking-words")!.textContent, still: Math.abs(button.getBoundingClientRect().top - top) < 2 && Math.abs(s.scrollTop - had) < 2 };
  });
  expect(atOnce).toEqual({ focus: true, said: WORDS["correct.ask"], still: true });
  await expect.poll(stored).toBe(had + 1);
  await expect(inThread).toHaveCount(drawnBefore); // held above her box, and nowhere else
  await expect(line.locator(".about span:not(.unseen)")).toHaveText("Made-up <b>tarte</b> d’été"); // her title, as text
  expect(await line.locator(".about b").count()).toBe(0);
  expect(await line.evaluate((box) => box.querySelector(".about")!.getBoundingClientRect().bottom <= box.querySelector(".asking-words")!.getBoundingClientRect().top)).toBe(true);
  expect(await left()).toBe(0); // no call: the chat's own line
  // The way out: a cross in the title's chip, spoken « Fermer », 27 px drawn and 50 px to touch; a touch takes the line away — her typed words and the box's focus stay.
  const cross = line.locator(".about-x");
  await expect(cross).toHaveAttribute("aria-label", WORDS["todo.close"]);
  expect(await cross.evaluate((b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, "::after"); return [Math.round(r.width), parseFloat(a.width) >= 48, parseFloat(a.height) >= 48]; })).toEqual([27, true, true]);
  await page.locator("#text").fill("made-up words she had typed");
  // Touched 18 px to the left of the drawn cross's edge — outside its 27 px, inside its 50: the touch is the cross's.
  const drawn = (await cross.boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest(".about-x") !== null, [drawn.x + drawn.width / 2 - 22, drawn.y + drawn.height / 2 + 20])).toBe(true);
  await page.mouse.click(drawn.x + drawn.width / 2 - 22, drawn.y + drawn.height / 2 + 20);
  await expect(line).toBeHidden();
  expect(await stored()).toBe(had);
  expect(await page.evaluate(() => [(document.getElementById("text") as HTMLTextAreaElement).value, document.activeElement === document.getElementById("text")])).toEqual(["made-up words she had typed", true]);
  await page.locator("#text").fill("");
  // Touched again afterwards: the line is written anew.
  await bring();
  await mine.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect.poll(stored).toBe(had + 1);
  await expect(line.locator(".about-x")).toHaveCount(1);
  // A second touch on the same card, the line still waiting: no second line — it is above her box, which has the focus again.
  await page.locator("#text").blur();
  await bring();
  await mine.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect(page.locator("#text")).toBeFocused();
  await page.waitForTimeout(500);
  expect(await stored()).toBe(had + 1);
  await expect(line).toBeVisible();
  await expect(mine.locator(".rc-done")).toHaveCount(0); // never « C'est déjà fait » for a touch that did something
  // Something said since: the line is written again at the end.
  await script([say("A made-up reply in between.")]);
  await page.fill("#text", "made-up words in between");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply in between.", { timeout: 25000 });
  await script([]);
  await bring();
  // She has answered since: the older line keeps its title's tag, and has no cross.
  await expect(line).toBeHidden();
  await expect(inThread).toHaveCount(drawnBefore + 1);
  await expect(inThread.last().locator(".about")).toHaveCount(1);
  await expect(inThread.last().locator(".about-x")).toHaveCount(0);
  await mine.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect.poll(stored).toBe(had + 2);
});

test("a look she declined is one quiet line where the card stood — no heading, no picture, no button, no frame; a kept one is unchanged (v2.80 (4))", async ({ page }) => {
  const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await script([step([{ type: "tool_use", id: "toolu_no", name: "propose_look", input: { ...NOTHING, theme: "brique" } }], "tool_use"), say("A made-up reply about a look she will decline.")]);
  await page.fill("#text", "made-up: a look to decline");
  await page.click("#send");
  const card = page.locator("#thread li[data-look]").last();
  await card.getByRole("button", { name: WORDS["btn.nothanks"] }).click();
  await expect(card).toHaveText(WORDS["look.declined"]);
  expect(await card.evaluate((li) => [li.querySelectorAll("h2, iframe, button, .lframe, .rcard").length, li.children.length, getComputedStyle(li.firstElementChild!).borderTopWidth, Math.round(li.getBoundingClientRect().height) < 60])).toEqual([0, 1, "0px", true]);
  await accessible(page);
});

test("the dots across the hand-over: a second message sent while the first is answered — the first reply appears, the dots stay under it with no gap, then the second reply (v2.86, M1: one run a turn)", async ({ page }) => {
  test.setTimeout(90_000);
  await script([say("A made-up first reply of the hand-over.", 2500), say("A made-up second reply of the hand-over.", 2500)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Every drawing of her thread from here on is noted: which of the two replies it holds, and whether the waiting is drawn.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as any).__seen = seen;
    const note = () => {
      const text = document.getElementById("thread")!.textContent ?? "";
      seen.push(`${text.includes("first reply of the hand-over") ? "1" : "-"}${text.includes("second reply of the hand-over") ? "2" : "-"}${document.getElementById("wait") ? "w" : "-"}`);
    };
    new MutationObserver(note).observe(document.getElementById("thread")!, { childList: true, subtree: true });
  });
  await page.fill("#text", "made-up first words of the hand-over");
  await page.click("#send");
  await expect(page.locator("#wait")).toBeVisible();
  await page.fill("#text", "made-up second words of the hand-over");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up second reply of the hand-over.", { timeout: 30_000 });
  const seen = await page.evaluate(() => (window as any).__seen as string[]);
  // In order: waiting with no reply; the first reply WITH the waiting still under it; then both replies and no waiting.
  expect(seen.filter((s) => s === "1-w").length, seen.join(" ")).toBeGreaterThan(0);
  expect(seen.filter((s) => s === "1--"), "never the first reply with no waiting under it").toEqual([]);
  expect(seen.at(-1)).toBe("12-");
  expect(await left()).toBe(0);
});

test("two replies in a row: the view goes to the top of the first she has not seen, 12 px clear of the bar, and stays — the second waits below, « Aller en bas » showing (v2.89, K7)", async ({ page }) => {
  test.setTimeout(90_000);
  const run = Math.random().toString(36).slice(2, 8); // a second try of this test reads its own replies, not the first try's
  const tall = (name: string) => `A made-up ${name} reply ${run} that asks something first?\n\n${"A made-up line that fills the screen. ".repeat(40)}`;
  await script([say(tall("first"), 2500), say(tall("second"), 2500)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up first words, two in a row");
  await page.click("#send");
  await expect(page.locator("#wait")).toBeVisible();
  await page.fill("#text", "made-up second words, two in a row");
  await page.click("#send");
  const first = page.locator("#thread li.chat").filter({ hasText: `A made-up first reply ${run} that asks something first?` });
  await expect(first).toBeVisible({ timeout: 30_000 });
  // The first reply from its first line, 12 px under the bar.
  const place = () => page.evaluate((words) => {
    const s = document.getElementById("scroller")!, li = [...document.querySelectorAll("#thread li.chat")].find((l) => l.textContent!.includes(words))!;
    return { top: Math.round(li.getBoundingClientRect().top - s.getBoundingClientRect().top), scroll: Math.round(s.scrollTop) };
  }, `A made-up first reply ${run} that asks`);
  await expect.poll(async () => (await place()).top).toBe(12);
  const before = await place();
  // The second reply lands: nothing moves; it waits below, and the way to the end shows.
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up second reply ${run} that asks something first?` })).toHaveCount(1, { timeout: 30_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await place()).toEqual(before);
  await expect(page.locator("#to-end")).toBeVisible();
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!.getBoundingClientRect(), second = [...document.querySelectorAll("#thread li.chat")].filter((l) => l.textContent!.includes("A made-up second reply")).at(-1)!.getBoundingClientRect(); return second.top >= s.bottom - 1; })).toBe(true);
  // Her own scroll frees the view: at the end, a later reply is followed as before.
  await page.locator("#to-end").click();
  await script([say("A made-up short third reply.")]);
  await page.fill("#text", "made-up third words");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up short third reply.", { timeout: 25_000 });
  await expect(page.locator("#thread li.chat").last()).toBeInViewport({ ratio: 1 });
});

test("the recall is one line, touchable: no card with it; her touch brings that recipe's card to the end, « Publier » live (v2.89, K6)", async ({ page }) => {
  test.setTimeout(90_000);
  await script([save({ title: "Made-up recalled in one line", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step, 10 min."], serves: "4" }), say("A made-up reply with a draft to recall.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", "made-up: a recipe she will not publish now");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply with a draft to recall.", { timeout: 25_000 });
  // A later opening, then a quiet exchange: the recall — of the oldest recipe still waiting, whichever it is — is the last line, alone.
  await page.waitForTimeout(1100);
  // The opening is known to the site before she writes: the recall is for the first quiet turn after it.
  const opened = page.waitForResponse((r) => r.url().endsWith("/api/event") && (r.request().postData() ?? "").includes('"appareil"'));
  await page.reload();
  await opened;
  await expect(page.locator("#thread li").first()).toBeVisible();
  await script([say("A made-up quiet reply.")]);
  await page.fill("#text", "made-up: nothing about a recipe");
  await page.click("#send");
  // The two come in one answer of the site: once the reply is drawn the recall is under it, and is not waited for.
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up quiet reply." })).toHaveCount(1, { timeout: 25_000 });
  const recall = page.locator("#thread > li").last();
  expect(plain(await page.evaluate(() => document.querySelector("#thread > li:last-child .them.recall")?.textContent ?? "no recall yet"))).toContain("attend encore ton « Publier ».");
  // The last two lines of the chat: her quiet reply, then the recall — a line, not a card (the thumbs' row may stand between).
  expect(await page.evaluate(() => [document.querySelector("#thread > li:last-child")!.classList.contains("card"), ...[...document.querySelectorAll("#thread > li.chat[data-id]")].slice(-2).map((li) => li.textContent!.includes("A made-up quiet reply.") || li.querySelector(".recall") !== null)])).toEqual([false, true, true]);
  // Her touch: that recipe's latest card — a new one, or the one still open, as for a line of « À compléter » — is
  // brought into view with « Publier » live.
  const title = (await recall.locator(".them.recall").textContent())!.split(" attend encore")[0]!;
  await script([]);
  expect(await recall.locator(".them.recall").evaluate((p) => Math.round(p.getBoundingClientRect().height))).toBeGreaterThanOrEqual(48); // a line to touch: 48 px, as elsewhere
  await recall.locator(".them.recall").click();
  const shown = page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title.replace(/'/g, "’") }) }).last();
  await expect(shown.getByRole("button", { name: WORDS["btn.publish"] })).toBeInViewport({ ratio: 1, timeout: 20_000 });
  // Its buttons stand clear of the fade: the one inset of every landing.
  await expect.poll(() => shown.evaluate((li) => { const s = document.getElementById("scroller")!.getBoundingClientRect(); return Math.round(s.bottom - li.querySelector(".rc-acts")!.getBoundingClientRect().bottom) >= 44; })).toBe(true);
  // …and with « Aller en bas » showing, whose strip takes its height from the view: the card brought far from the end.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await shown.evaluate((li) => { const s = document.getElementById("scroller")!.getBoundingClientRect(), pill = !(document.getElementById("to-end") as HTMLElement).hidden; return [pill, Math.round(s.bottom - li.querySelector(".rc-acts")!.getBoundingClientRect().bottom) >= 44]; }))
    .toEqual([expect.any(Boolean), true]);
  expect(await left()).toBe(0);
  await accessible(page);
  // She publishes it: the old line stays in her thread as plain words — no underline, no touch.
  const lineId = await recall.getAttribute("data-id");
  const old = page.locator(`#thread li[data-id="${lineId}"] .them`);
  await shown.getByRole("button", { name: WORDS["btn.publish"] }).click();
  await expect(old).not.toHaveClass(/recall/);
  expect(await old.evaluate((p) => [p.getAttribute("role"), p.getAttribute("tabindex"), getComputedStyle(p).textDecorationLine, p.textContent!.includes("attend encore")])).toEqual([null, null, "none", true]);
  const cards = await page.locator("#thread li.card").count();
  await old.click();
  await page.waitForTimeout(400);
  expect(await page.locator("#thread li.card").count()).toBe(cards);
  await expect(page.locator("#note")).toBeHidden(); // nothing failed, nothing is said
});

test("« Mes souhaits »: no row in « Menu » before her first wish; then the row with its count; its page — « En attente », a short line and the day, her words once opened — holds a very long wish and one with no space at a phone's width; « Tari Agent » brings her back (v2.76, v2.136)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // (A second try of this test meets the first try's wishes: what is checked of « none yet » is checked when there is none.)
  const had = await page.evaluate(async () => (await (await fetch("api/thread")).json()).wishes as number);
  if (had === 0) {
    await page.locator("#menu").click();
    await expect(page.locator("#belle-photo")).toBeVisible();
    await expect(page.locator("#wishes")).toBeHidden();
    // The address alone, with no wish: one sentence.
    await page.goto(`${ME}souhaits`);
    await expect(page.locator(".w-empty")).toHaveText(WORDS["wishes.empty"]);
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
  }
  const wish = (words: string, summary: string) => step([{ type: "tool_use", id: "toolu_wish", name: "note_wish", input: { words, summary, kind: "souhait", step: "offer", card: "" } }], "tool_use");
  const long = "Un souhait inventé très long, qui continue encore. ".repeat(12).trim();
  const unbroken = "souhaitinventésansaucunespace".repeat(12);
  const summaries = new Map([[long, "un résumé inventé qui est assez long pour passer les deux lignes d'un téléphone, et même davantage encore !"], [unbroken, "un résumé inventé, court"]]);
  // Each is offered on its card, and noted at her « Oui, note-le ».
  const noted = page.locator("#thread li.w-ask").filter({ hasText: WORDS["wish.noted"] });
  let notedBefore = await noted.count();
  for (const words of [long, unbroken]) {
    await script([wish(words, summaries.get(words)!), say("Made up, I cannot.")]);
    // (Different words each time: for 30 s after a send her page takes back off the box words identical to what was
    // just sent — the guard against the iPhone's dictation writing a sent message back.)
    await page.fill("#text", `made-up: a wish, ${words.length} characters long`);
    await expect(page.locator("#send")).toBeEnabled();
    await page.click("#send");
    await page.locator("#thread li.w-ask").getByRole("button", { name: WORDS["btn.wish"] }).click({ timeout: 25_000 });
    // (Counted, not « the last line »: after a quiet turn the app's own recall of a waiting recipe may follow the reply.)
    await expect(noted).toHaveCount(notedBefore + 1, { timeout: 25_000 });
    notedBefore += 1;
  }
  const card = page.locator("#wishes");
  await page.locator("#menu").click();
  await expect(card).toBeVisible();
  await expect(card).toHaveText(`${WORDS["wishes.title"]} · ${had + 2}`);
  expect(await card.evaluate((a) => a.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
  await card.click();
  await expect(page).toHaveURL(/\/cuisine\/souhaits$/);
  await expect(page.locator("h1")).toHaveText(WORDS["wishes.title"]);
  await expect(page.locator(".w-list > li")).toHaveCount(had + 2);
  const lines = page.locator(".w-noted .w-list > li");
  await expect(page.locator(".w-noted h2")).toHaveText(WORDS["wishes.noted"]);
  await expect(lines.first().locator(".w-line")).toHaveText("Un résumé inventé, court"); // newest first
  await expect(lines.first().locator(".w-day")).toHaveText(/^\d{1,2} \S+$/);
  await expect(lines.first().locator(".w-said")).toBeHidden(); // closed: her words are behind the line
  // Nothing wider than the screen; two lines of a long short line while closed, whole once open; her words at a touch.
  const fits = () => page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll(".w-line, .w-said")].map((t) => t.getBoundingClientRect().right <= innerWidth)]);
  expect((await fits()).every(Boolean)).toBe(true);
  const longLine = lines.nth(1); // the long one, noted just before the unbroken one
  const height = () => longLine.locator(".w-line").evaluate((t) => Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)));
  expect(await height()).toBe(2);
  expect(await longLine.locator("summary").evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
  await longLine.locator("summary").click();
  expect(await height()).toBeGreaterThan(2);
  await expect(longLine.locator(".w-said")).toHaveText(long); // her own words
  await lines.first().locator("summary").click();
  await expect(lines.first().locator(".w-said")).toHaveText(unbroken);
  expect((await fits()).every(Boolean)).toBe(true);
  expect(await page.evaluate((floor) => [...document.querySelectorAll(".w-group h2, .w-line, .w-day, .w-said, .w-act")].every((n) => parseFloat(getComputedStyle(n).fontSize) >= floor), FLOOR)).toBe(true);
  await accessible(page);
  await page.locator("#menu").click();
  await page.getByRole("link", { name: WORDS["head.title"] }).click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  await page.locator("#menu").click();
  await expect(page.locator("#wishes")).toBeVisible();
});

test("« Mes souhaits », the trap of two kept wishes: she keeps A's card, then B's — both read « Sur ton site »; he puts the look before B back — B alone reads « Remis comme avant : Guillaume t'en parlera », A stays (v2.77)", async ({ page }) => {
  test.setTimeout(120_000);
  // Two wishes of hers that went the whole way to her site, written as the loop's routes write them (the routes need
  // his Telegram bot, which this server does not have). Everything made up.
  const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const made = [["A", hex(), hex()], ["B", hex(), hex()]] as const;
  const commit = "c0ffee".padEnd(40, "0");
  for (const [name, wish, look] of made) {
    const event = (kind: string, data: object) => `INSERT INTO event (kind, who, data) VALUES ('${kind}', 'lui', '${JSON.stringify({ wish, ...data })}');`;
    sql([
      `INSERT INTO wish (id, kind, text, summary) VALUES ('${wish}', 'souhait', 'Un souhait inventé ${name} pour le piège', 'a made-up summary');`,
      `INSERT INTO look (id, variant, proposed_by, wish_id) VALUES ('${look}', 'essai', 'agent', '${wish}');`,
      event("souhait pris", {}), event("souhait montré", { commit, variant: "essai" }), event("souhait approuvé", { commit }), event("souhait en ligne", { commit, look }),
    ].join(" "));
  }
  const [a, b] = made;
  await page.goto(ME); // her read of her thread: each wish gets its line and its card
  await expect(page.locator(`#thread li[data-look="${a[2]}"]`)).toHaveCount(1, { timeout: 25_000 });
  // « À regarder »: under the wish's row, seen without opening it, « Voir l'essai » lands her on that card, both buttons in view.
  await page.goto(`${ME}souhaits`);
  const waiting = page.locator(".w-list > li").filter({ hasText: "Un souhait inventé A pour le piège" });
  await expect(page.locator(".w-look h2")).toHaveText(WORDS["wishes.look"]);
  await expect(waiting.locator(".w-said")).toBeHidden();
  await waiting.getByRole("link", { name: WORDS["wishes.see"] }).click();
  await expect(page).toHaveURL(new RegExp(`/cuisine/#regarder-${a[2]}$`));
  const opened = page.locator(`#thread li[data-look="${a[2]}"]`);
  await expect(opened.getByRole("button", { name: WORDS["btn.keep"] })).toBeInViewport({ ratio: 1, timeout: 25_000 });
  await expect(opened.getByRole("button", { name: WORDS["btn.nothanks"] })).toBeInViewport({ ratio: 1 });
  for (const [, , look] of [a, b]) {
    const card = page.locator(`#thread li[data-look="${look}"]`);
    await expect(card.getByRole("button", { name: WORDS["btn.keep"] })).toBeVisible({ timeout: 25_000 });
    await card.getByRole("button", { name: WORDS["btn.keep"] }).click();
    await expect(card.locator(".rc-state")).toHaveText(WORDS["look.kept"]);
  }
  const inGroup = (group: "kept" | "old", name: string) => page.locator(`.w-${group} li`).filter({ hasText: `Un souhait inventé ${name} pour le piège` });
  await page.goto(`${ME}souhaits`);
  await expect(inGroup("kept", "A")).toHaveCount(1);
  await expect(inGroup("kept", "B")).toHaveCount(1); // the look kept now names B's variant, and nobody put anything back
  // His button: the look before B's is put back — one event of his, as his tap writes it.
  const kept = sql("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 2") as { look: string }[];
  sql(`INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '${JSON.stringify({ look: kept[1]!.look, undoes: kept[0]!.look })}');`);
  await page.reload();
  await expect(inGroup("old", "B").locator(".w-state")).toHaveText(WORDS["wishes.undone"]);
  await expect(inGroup("kept", "A")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // The site as this server began (serve.mjs), for the tests after this one.
  sql(`INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '${JSON.stringify({ look: "c1".repeat(16), undoes: kept[1]!.look })}');`);
});

test("the line she reads stays where it is when a card ABOVE her view folds: held at the top of a reply, and after her own scroll up (K13 — v2.89's « the view stays »)", async ({ page }) => {
  test.setTimeout(120_000);
  const run = Math.random().toString(36).slice(2, 8);
  const whole = { ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step, 10 min."], serves: "4", tip: "Made-up.", story: "Made-up." };
  const tall = (name: string) => `A made-up ${name} answer ${run}.\n\n${"A made-up line that fills the screen. ".repeat(40)}`;
  const send = async (words: string) => { await page.fill("#text", words); await expect(page.locator("#send")).toBeEnabled(); await page.click("#send"); };
  const reply = (words: string) => page.locator("#thread li.chat").filter({ hasText: words });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Two recipes, each with its open card — they will stand above what she reads.
  for (const name of ["soup", "tart"]) {
    await script([save({ title: `Made-up ${name} ${run}`, ...whole }), say(`A made-up reply for the ${name} ${run}.`)]);
    await send(`made-up: the ${name} ${run}`);
    await expect(reply(`A made-up reply for the ${name} ${run}.`)).toHaveCount(1, { timeout: 25_000 });
  }
  const recipes = await page.evaluate(async (run) => {
    const cards = (await (await fetch("api/thread")).json()).cards as { recipe: string; title: string }[];
    return [cards.find((c) => c.title === `Made-up soup ${run}`)!.recipe, cards.find((c) => c.title === `Made-up tart ${run}`)!.recipe];
  }, run);
  const topOf = (words: string) => page.evaluate((words) => {
    const s = document.getElementById("scroller")!, li = [...document.querySelectorAll("#thread li.chat")].find((l) => l.textContent!.includes(words))!;
    return Math.round(li.getBoundingClientRect().top - s.getBoundingClientRect().top);
  }, words);
  const foldedAbove = (title: string) => page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title }) }).first().locator(".rcard.folded");
  // 1. Held at the top of a reply: a first answer, then — sent while it is written — one that changes the soup, whose
  //    older card, above, folds. The first answer does not move from its 12 px.
  await script([say(tall("first"), 2500), { ...save({ recipe_id: recipes[0], serves: "6" }), delayMs: 2500 }, say(`A made-up second answer ${run}.`)]);
  await send(`made-up first words ${run}`);
  await expect(page.locator("#wait")).toBeVisible();
  await send(`made-up second words ${run}`);
  await expect(reply(`A made-up first answer ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(() => topOf(`A made-up first answer ${run}.`)).toBe(12);
  const heldAt = await page.evaluate(() => Math.round(document.getElementById("scroller")!.scrollTop));
  await expect(reply(`A made-up second answer ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  await expect(foldedAbove(`Made-up soup ${run}`)).toHaveCount(1); // the older card, above, has folded
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // To the pixel the browser allows, as below: a folded card's height has a fraction, a scroll is set in whole pixels.
  expect(Math.abs((await topOf(`A made-up first answer ${run}.`)) - 12)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => Math.round(document.getElementById("scroller")!.scrollTop))).not.toBe(heldAt); // the figure moved; the line did not
  // 2. Her own scroll up: she sends, then goes back up to read the first answer a little lower in her view; the answer
  //    that comes changes the tart, whose card — above — folds. What she reads does not move.
  await script([{ ...save({ recipe_id: recipes[1], serves: "8" }), delayMs: 2500 }, say(`A made-up third answer ${run}.`)]);
  await send(`made-up third words ${run}`);
  // Her own scroll begins once the page has drawn the waiting for this send: on a slow machine or a slow line it adds
  // that row late, and goes to the end with it. Whatever comes after must move nothing.
  await expect(page.locator("#wait")).toBeVisible();
  await page.evaluate((words) => {
    const s = document.getElementById("scroller")!, li = [...document.querySelectorAll("#thread li.chat")].find((l) => l.textContent!.includes(words))!;
    s.scrollTop += li.getBoundingClientRect().top - s.getBoundingClientRect().top - 140;
  }, `A made-up first answer ${run}.`);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // the scroll is heard, as after a finger's
  const readAt = await topOf(`A made-up first answer ${run}.`); // where her scroll put it — measured, to the pixel the browser gave
  expect(Math.abs(readAt - 140)).toBeLessThanOrEqual(1);
  await expect(reply(`A made-up third answer ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  await expect(foldedAbove(`Made-up tart ${run}`)).toHaveCount(1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // To the pixel the browser allows: a scroll is set in whole pixels, and a line may stand at a fraction of one.
  expect(Math.abs((await topOf(`A made-up first answer ${run}.`)) - readAt)).toBeLessThanOrEqual(1);
  await expect(page.locator("#to-end")).toBeVisible();
  // 3. The edge: the card that folds has its LAST 18 px at the top of her view. The
  //    line she reads — the first thing under that card — does not move.
  await script([{ ...save({ recipe_id: recipes[0], serves: "10" }), delayMs: 2500 }, say(`A made-up fourth answer ${run}.`)]);
  await send(`made-up fourth words ${run}`);
  await expect(page.locator("#wait")).toBeVisible(); // (as above)
  const under = await page.evaluate((title) => {
    const s = document.getElementById("scroller")!, cards = [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === title && !li.querySelector(".rcard.folded"));
    const open = cards.at(-1)!, next = open.nextElementSibling as HTMLElement;
    s.scrollTop += open.getBoundingClientRect().bottom - s.getBoundingClientRect().top - 18;
    return { next: next.dataset.id ?? next.dataset.card ?? "", card: (open as HTMLElement).dataset.card! };
  }, `Made-up soup ${run}`);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const place = () => page.evaluate(([id, card]) => {
    const s = document.getElementById("scroller")!.getBoundingClientRect();
    const next = document.querySelector(`#thread li[data-id="${id}"], #thread li[data-card="${id}"]`)!.getBoundingClientRect(), old = document.querySelector(`#thread li[data-card="${card}"]`)!;
    return { next: Math.round(next.top - s.top), cardBottom: Math.round(old.getBoundingClientRect().bottom - s.top), folded: old.querySelector(".rcard.folded") !== null };
  }, [under.next, under.card] as const);
  const before = await place();
  expect([before.cardBottom, before.folded, before.next > 18]).toEqual([18, false, true]);
  await expect(reply(`A made-up fourth answer ${run}.`)).toHaveCount(1, { timeout: 30_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const after = await place();
  expect(after.folded).toBe(true); // the card whose foot she saw has folded
  expect(Math.abs(after.next - before.next)).toBeLessThanOrEqual(1); // what she read is where it was
});

test("« Corriger »'s chip while it waits is seen, and her box says what is awaited (v2.104): the outline in the look's accent in each theme, the hint and the spoken label the correction's; back by the cross and after her correction is sent; her typed words untouched; one line at 375 px and the largest text", async ({ page }) => {
  const run = Date.now();
  await script([save({ title: `Made-up chip ${run}`, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h" }), say(`A made-up reply ${run}.`)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply ${run}.`, { timeout: 25_000 });
  const box = () => page.locator("#text").evaluate((t: HTMLTextAreaElement) => [t.placeholder, t.getAttribute("aria-label"), t.value]);
  expect(await box()).toEqual([WORDS["box.hint"], WORDS["box.hint"], ""]);
  await script([]);
  const correct = () => page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.correct"] }).click();
  await correct();
  const chip = page.locator(".asking .about.open");
  await expect(chip).toBeVisible();
  expect(await box()).toEqual([WORDS["box.hint.fix"], WORDS["box.hint.fix"], ""]);
  // The chip: paper, an outline of 2 px in the look's accent, her title in ink at 17 px × the type, weight 600; its
  // padding gave up the outline's 2 px; the cross as it was.
  const look = () => chip.evaluate((c) => { const cs = getComputedStyle(c), root = getComputedStyle(document.body), probe = document.createElement("i");
    const as = (v: string) => { probe.style.color = v; document.body.append(probe); const out = getComputedStyle(probe).color; probe.remove(); return out; };
    return { edge: [cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor === as(root.getPropertyValue("--link"))], ground: cs.backgroundColor === as(root.getPropertyValue("--paper")), ink: cs.color === as(root.getPropertyValue("--ink")),
      pad: [cs.paddingTop, cs.paddingBottom, cs.paddingLeft], weight: cs.fontWeight, cross: Math.round(c.querySelector(".about-x")!.getBoundingClientRect().width), accent: as(root.getPropertyValue("--link")) }; });
  const built = await look();
  expect(built).toMatchObject({ edge: ["2px", "solid", true], ground: true, ink: true, pad: ["1px", "1px", "8px"], weight: "600", cross: 27 });
  expect(await chip.evaluate((c) => getComputedStyle(c).fontSize)).toBe(px(17));
  const accents = new Set([built.accent]);
  for (const theme of ["gris", "sauge", "brique"]) {
    await page.evaluate((t) => { document.body.className = document.body.className.replace(/\btheme-\S+/g, "").trim() + " theme-" + t; }, CHAT ? `${theme} a-elle` : theme); // (in the dress, a look she keeps says so: its colours are hers)
    const themed = await look();
    expect(themed.edge, theme).toEqual(["2px", "solid", true]);
    accents.add(themed.accent);
  }
  expect(accents.size).toBe(4); // four looks, four accents: the outline follows each
  // At 375 px and the largest text the hint is on one line, uncut.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").replace(/\btheme-\S+/g, "").trim() + " size-tres-grand theme-gris"; });
  expect(await page.locator("#text").evaluate((t: HTMLTextAreaElement) => { const cs = getComputedStyle(t), m = document.createElement("span"); m.textContent = t.placeholder; m.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font}`; document.body.append(m);
    const fits = m.getBoundingClientRect().width <= t.clientWidth; m.remove(); return fits; })).toBe(true);
  await page.reload(); // (the look as built again) — and after a reload the open chip is drawn, so the hint is the correction's
  await expect(chip).toBeVisible();
  expect(await box()).toEqual([WORDS["box.hint.fix"], WORDS["box.hint.fix"], ""]);
  // Closed by its cross: back.
  await chip.locator(".about-x").click();
  await expect(chip).toHaveCount(0);
  expect(await box()).toEqual([WORDS["box.hint"], WORDS["box.hint"], ""]);
  // Words of hers already in the box: untouched when the chip opens; and once her correction is sent, back.
  await page.fill("#text", `made-up correction ${run}`);
  await correct();
  await expect(chip).toBeVisible();
  expect(await box()).toEqual([WORDS["box.hint.fix"], WORDS["box.hint.fix"], `made-up correction ${run}`]);
  await script([say(`A made-up reply to the correction ${run}.`)]);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply to the correction ${run}.`, { timeout: 25_000 });
  expect(await box()).toEqual([WORDS["box.hint"], WORDS["box.hint"], ""]);
  await expect(page.locator("#thread .about.open")).toHaveCount(0);
  expect(await page.locator("#thread .about").last().evaluate((c) => getComputedStyle(c).borderTopWidth)).toBe("0px"); // the older label: the quiet grey, no outline
});

test("« Corriger » touched as an answer replaces that card (K24): her touch ends with the line and her recipe's chip on screen — never an answer with nothing shown", async ({ page }) => {
  const run = Date.now(), title = `Made-up raced ${run}`;
  await script([save({ title, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h" }), say(`A made-up reply ${run}.`)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  const card = page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title }) }).last();
  const touched = await card.getAttribute("data-card");
  // Her touch leaves her phone, and is held on its way until the answer that replaces this card has landed.
  let release = () => {};
  const landed = new Promise<void>((done) => (release = done));
  await page.route(`**/cuisine/api/card/${touched}/correct`, async (route) => { await landed; await route.continue(); });
  const recipe = (sql(`SELECT recipe_id FROM card WHERE id = '${touched}'`)[0] as { recipe_id: string }).recipe_id;
  // What she writes after a touch waits for it: the race is with the answer to words she had sent before.
  await script([{ ...save({ recipe_id: recipe, serves: "8" }), delayMs: 2500 }, say(`A made-up change ${run}.`)]);
  const stored = page.waitForResponse((r) => r.url().endsWith("/api/message"));
  await page.fill("#text", `made-up change ${run}`);
  await page.click("#send");
  await stored;
  await card.getByRole("button", { name: WORDS["btn.correct"] }).click();
  await expect.poll(() => (sql(`SELECT count(*) AS n FROM card WHERE recipe_id = '${recipe}'`)[0] as { n: number }).n, { timeout: 25_000 }).toBe(2);
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up change ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await script([]);
  release();
  // The line and the chip, above her box, with her recipe's title; nothing failed.
  const chip = page.locator(".asking .about.open");
  await expect(chip).toBeVisible({ timeout: 15_000 });
  await expect(chip).toContainText(title);
  await expect(page.locator(".asking-words")).toHaveText(WORDS["correct.ask"]);
  await expect(page.locator("#note")).toBeHidden();
  expect(await left()).toBe(0);
});

test("French spaces are tied when her kitchen draws the chat's lines and the site's own strings (K17): no line begins with » : ; ! ? nor ends with « — at 320 px too; her own words are drawn as she gave them; what is stored is untouched", async ({ page }) => {
  const run = Date.now(), NB = " ";
  const reply = `Elle est sur ton site : touche « Voir sur le site » sur sa carte, puis « Partager », en bas de la page. C'est bon ${run} ? Oui ; bravo !`;
  await script([say(reply)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const hers = `« Oui » ? made-up ${run} : voilà !`;
  await page.fill("#text", hers);
  await page.click("#send");
  const line = page.locator("#thread li.chat").filter({ hasText: `C'est bon ${run}` }).last().locator(".para");
  await expect(line).toHaveCount(1, { timeout: 25_000 });
  const drawn = (await line.evaluate((p) => p.textContent))!;
  expect(plain(drawn)).toBe(reply); // the same words…
  for (const tied of [`site${NB}:`, `«${NB}Voir`, `site${NB}»`, `«${NB}Partager${NB}»`, `${run}${NB}?`, `Oui${NB};`, `bravo${NB}!`]) expect(drawn, tied).toContain(tied); // …their French spaces tied
  // No line of it begins with a closing mark or ends with an opening one, at an iPhone's width and at the narrowest.
  const breaks = () => line.evaluate((p) => {
    const node = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent!.includes("«"))!, text = node.textContent!, bad: string[] = [];
    const top = (i: number) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return Math.round(r.getClientRects()[0]!.top); };
    for (let i = 1; i < text.length - 1; i++) {
      if ("»:;!?".includes(text[i]!) && top(i) !== top(i - 2)) bad.push(`begins a line: ${text.slice(i - 6, i + 1)}`);
      if (text[i] === "«" && top(i) !== top(i + 2)) bad.push(`ends a line: ${text.slice(i, i + 8)}`);
    }
    return bad;
  });
  for (const width of [393, 375, 320, 300, 280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await breaks(), `at ${width} px`).toEqual([]);
  }
  // Her own words: as she gave them, plain spaces and all.
  expect(await page.locator("#thread li.elle .me.said").filter({ hasText: `made-up ${run}` }).last().evaluate((p) => p.textContent)).toBe(hers);
  // The site's own strings in her page: tied too — and stored, her thread holds the reply as it was written.
  expect(await page.evaluate(() => Object.values((window as any).W as Record<string, unknown>).filter((v) => typeof v === "string" && /« | »| [:;!?]/.test(v as string)))).toEqual([]);
  const stored = (await (await page.request.get(`${ME}api/thread`)).json()) as { messages: { text: string }[] };
  expect(stored.messages.some((m) => m.text === reply)).toBe(true);
  expect(stored.messages.some((m) => m.text.includes(NB))).toBe(false);
});

test("one turn shows one card for a recipe (v2.109): two saves in one turn draw one card, the first not even folded; the same two saves in two turns draw one folded and one open; every row is kept", async ({ page }) => {
  const run = Date.now(), one = `Made-up twice in a turn ${run}`, two = `Made-up in two turns ${run}`;
  const base = { ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h" };
  const cardsOf = (title: string) => page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title }) });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // One turn, two saves of the same recipe: the second by the id the first one made — the stand-in learns it from the database.
  await script([{ ...save({ title: one, ...base }) }, { ...say(`A made-up reply ${run}, held.`), delayMs: 0 }]);
  await page.fill("#text", `made-up words ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}, held.` })).toHaveCount(1, { timeout: 25_000 });
  const recipe = (sql(`SELECT recipe_id FROM recipe_version WHERE json_extract(body, '$.title') = '${one}' LIMIT 1`)[0] as { recipe_id: string }).recipe_id;
  await script([save({ recipe_id: recipe, tip: "A made-up tip." }), save({ recipe_id: recipe, story: "A made-up story." }), say(`A made-up second reply ${run}.`)]);
  await page.fill("#text", `made-up words again ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up second reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  // Three cards in the database for that recipe — the first turn's, and two of the second turn — and two drawn:
  // the first turn's, folded (replaced by a LATER turn), and the second turn's last, open. The middle one is not drawn at all.
  expect((sql(`SELECT count(*) AS n FROM card WHERE recipe_id = '${recipe}'`)[0] as { n: number }).n).toBe(3);
  expect((sql(`SELECT count(*) AS n FROM recipe_version WHERE recipe_id = '${recipe}'`)[0] as { n: number }).n).toBe(3);
  await expect(cardsOf(one)).toHaveCount(2);
  expect(await cardsOf(one).evaluateAll((all) => all.map((li) => li.querySelector(".rcard.folded") !== null))).toEqual([true, false]);
  await expect(cardsOf(one).last().getByRole("button", { name: WORDS["btn.publish"] })).toBeVisible();
  await expect(cardsOf(one).last()).toContainText("A made-up story.");
  // The same two saves in two turns: one folded, one open — as before.
  await script([save({ title: two, ...base }), say(`A made-up third reply ${run}.`)]);
  await page.fill("#text", `made-up words, another recipe ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up third reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  const other = (sql(`SELECT recipe_id FROM recipe_version WHERE json_extract(body, '$.title') = '${two}' LIMIT 1`)[0] as { recipe_id: string }).recipe_id;
  await script([save({ recipe_id: other, tip: "A made-up tip." }), say(`A made-up fourth reply ${run}.`)]);
  await page.fill("#text", `made-up words, its tip ${run}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up fourth reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await expect(cardsOf(two)).toHaveCount(2);
  expect(await cardsOf(two).evaluateAll((all) => all.map((li) => li.querySelector(".rcard.folded") !== null))).toEqual([true, false]);
  // She publishes both: nothing of this test is left waiting for a later one.
  for (const title of [one, two]) await cardsOf(title).last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  await expect(cardsOf(two).last().getByRole("link", { name: WORDS["btn.see"] })).toBeVisible();
});

test("a recipe for one says « Pour 1 personne » on its card; a range keeps the plural", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const [serves, line] of [["1", "Pour 1 personne"], ["1 à 2", "Pour 1 à 2 personnes"]] as const) {
    const title = `Made-up for ${serves} ${Math.random().toString(36).slice(2, 8)}`;
    await script([save({ title, serves }), say(`A made-up reply about ${title}.`)]);
    await page.fill("#text", `made-up: ${title}`);
    await page.click("#send");
    await expect(page.locator("#thread li.card").filter({ hasText: title }).locator(".rc-facts")).toHaveText(line, { timeout: 25_000 });
    await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply about ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  }
});
