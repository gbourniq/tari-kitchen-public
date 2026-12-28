// The type one step down and the spacing step (design/decisions.md): the proof, at 375 and
// 393 px, at each of the three text sizes — on her kitchen with a draft's card and a published one, and on a recipe's
// public page. Chromium at a phone's size: not a phone.

import { devices, expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { TYPE_BASE, TYPE_SCALE, scaled, typed } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB, openTodo } from "./fixtures.mjs";

const ME = "/cuisine/";
test.use({ userAgent: devices["iPhone 15"].userAgent });
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
function sql(command: string): any[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}
const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** The page at one text size, as the look's setting dresses it. */
const sized = async (page: Page, size: string) => { await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size); await settle(page); };
/** Every element that holds words of its own and is drawn: its size of type, its lines, whether it is cut. */
const texts = (page: Page) => page.evaluate(() => [...document.querySelectorAll("body *")]
  .filter((n) => !["SCRIPT", "STYLE", "TEXTAREA", "INPUT"].includes(n.tagName) && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) && (n as HTMLElement).getClientRects().length > 0 && !n.closest(".unseen") && getComputedStyle(n).clipPath !== "inset(50%)")   // (words kept for a screen reader are clipped on purpose: by `.unseen`, or by a dress's own rule)
  .map((n, i) => { const cs = getComputedStyle(n), r = document.createRange(); r.selectNodeContents(n); const line = parseFloat(cs.lineHeight);
    return { i, what: `${n.tagName.toLowerCase()}.${(n as HTMLElement).className} « ${(n.textContent ?? "").trim().slice(0, 24)} »`, size: parseFloat(cs.fontSize),
      lines: line ? Math.max(1, Math.round(r.getBoundingClientRect().height / line)) : 1, cut: n.scrollWidth > n.clientWidth + 1 && cs.overflowX !== "visible", dots: cs.textOverflow === "ellipsis" && n.scrollWidth > n.clientWidth + 1 }; }));
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

/** One made-up recipe with a photo, published, then a second left as a draft: both cards in her thread; the first's public path. */
async function kitchen(page: Page) {
  const run = Date.now();
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.setInputFiles("#photo", new URL("./showcase-photos/clafoutis-1.jpg", import.meta.url).pathname);
  await expect(page.locator("#tray .ring")).toHaveCount(0, { timeout: 30_000 });
  const before = sql("SELECT count(*) AS n FROM photo WHERE original = 0")[0].n as number;
  expect(before).toBeGreaterThan(0);
  const photo = sql("SELECT id FROM photo WHERE original = 0 ORDER BY rowid DESC LIMIT 1")[0].id as string;
  const recipe = (title: string, photos: object[] | null) => ({ recipe_id: null, title, category: "Desserts", serves: "6", time: "45 min",
    ingredients: ["500 g made-up one", "3 made-up two", "100 g made-up three"].map((text) => ({ text, unsure: false })),
    steps: ["A made-up first step, long enough to take two lines on a phone's screen.", "A made-up second step."], tip: "A made-up tip of hers.", story: null, photos, later: null, remove: [] });
  const send = async (title: string, photos: object[] | null, words: string) => {
    await script([body([{ type: "tool_use", id: "toolu_size", name: "save_draft", input: recipe(title, photos) }], "tool_use"), body([{ type: "text", text: `A made-up reply about ${title}.\n\nA made-up second paragraph.` }], "end_turn")]);
    await page.fill("#text", words);
    await page.click("#send");
    await expect(page.locator("#thread li.chat").last()).toContainText(`A made-up reply about ${title}.`, { timeout: 30_000 });
  };
  await send(`Made-up clafoutis ${run}`, [{ id: photo, kind: "plat" }], `made-up words ${run}, enough of them to take two lines in her bubble on a phone`);
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  const path = new URL((await see.getAttribute("href"))!, page.url()).pathname;
  await send(`Made-up tarte ${run}`, null, `made-up words again ${run}`);
  await expect(page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] })).toBeVisible();
  return path;
}

/** What the living dress sets otherwise on a card, as comptoir.css writes it; the three parts its head takes the place of are not drawn. */
const DRESSED = { part: "8px 20px 18px 20px", heading: "6px", ingredient: "9px 9px", step: "9px 9px",
  first: "no [data-own] .rcard > .rc:first-child", under: "no [data-own] .rcard > .rc:first-child + .rc-under", strip: "no .rcard .strip" };

for (const width of [375, 393]) {
  test(`at ${width} px, at each text size: every size of type is its written size × the base × the setting, nothing under 16 px at normal, nothing cut or sideways, no block on more lines than before the step, the cards' buttons on one row, touch sizes as they were`, async ({ page, browser }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 812 });
    const path = await kitchen(page);
    const other = await browser.newContext({ storageState: { cookies: [], origins: [] }, userAgent: devices["iPhone 15"].userAgent, viewport: { width, height: 812 } });
    const site = await other.newPage();
    await site.goto(path);
    await expect(site.locator("#partager")).toBeVisible();
    // « À compléter » is read open, as she reads it: closed, its rows are not drawn, and are laid out far narrower than her screen.
    await openTodo(page);
    await expect(page.locator("#todo .todo-lack").first()).toBeVisible();
    // And from well above the thread's end, so that « Aller en bas » is drawn at every size: read near the end, a larger type alone brings it in.
    await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight - 2.5 * t.clientHeight; });
    await expect(page.locator("#to-end")).toBeVisible();
    for (const [where, p] of [["her kitchen", page], ["the recipe's page", site]] as const) {
      await sized(p, "normal");
      const normal = await texts(p);
      expect(normal.length, where).toBeGreaterThan(8);
      for (const [size, figure] of Object.entries(TYPE_SCALE)) {
        await sized(p, size);
        const now = await texts(p);
        expect(now.length, `${where} ${size}`).toBe(normal.length);
        // One test over all text: written × base × setting. The written size is a whole number of pixels (or a half);
        // what is drawn is that × `typed(figure)` — an element that escaped the multiplier would keep its size.
        const off = now.filter((t) => { const written = t.size / typed(figure); return Math.abs(written - Math.round(written * 2) / 2) > 0.02 || Math.abs(t.size - normal[t.i]!.size / typed(1) * typed(figure)) > 0.02; });
        expect(off.map((t) => `${t.what}: ${t.size}`), `${where} ${size}: sizes that are not written × ${typed(figure)}`).toEqual([]);
        if (size === "normal") expect(now.filter((t) => t.size < 16).map((t) => `${t.what}: ${t.size}`), `${where}: under 16 px`).toEqual([]);
        expect([await sideways(p), now.filter((t) => t.cut || t.dots).map((t) => t.what)], `${where} ${size}`).toEqual([false, []]);
        // No block of text on more lines than before the step: the same page with the type as it was (the setting's own figure, no base).
        await p.evaluate((f) => { document.body.style.setProperty("--type", String(f)); }, figure);
        await settle(p);
        const was = await texts(p);
        await p.evaluate(() => { document.body.style.removeProperty("--type"); });
        await settle(p);
        // « Garder l'écran allumé » takes two lines beside « Étapes » rather than a row of its own: it may, where the larger type before the step had it alone on one.
        expect(now.filter((t) => t.lines > was[t.i]!.lines && !t.what.startsWith("span.awake-word")).map((t) => `${t.what}: ${was[t.i]!.lines} → ${t.lines}`), `${where} ${size}: more lines than before`).toEqual([]);
        if (where === "her kitchen") {
          // A draft's two buttons on one row, a published card's one under the other; what she touches is as tall as it was.
          const rows = await p.evaluate(() => [...document.querySelectorAll("#thread li.card .rc-acts")].filter((a) => a.querySelectorAll(":scope > .btn").length === 2).map((a) => { const [x, y] = [...a.querySelectorAll(":scope > .btn")].map((b) => b.getBoundingClientRect()); return (a.querySelector(":scope > a.btn") ? Math.abs(x!.left - y!.left) < 1 && y!.top >= x!.bottom : Math.abs(x!.top - y!.top) < 1 && y!.left >= x!.right) && y!.right <= innerWidth; }));
          expect([rows.length >= 2, rows.every(Boolean)], `${where} ${size}: the cards' rows`).toEqual([true, true]);
        }
      }
      await sized(p, "normal");
    }
    // The one small line no browser test read: a card's quiet question, drawn at her next opening on a
    // draft that lacks something — 17 px written, so 17 × the base at the normal size, and never under 16.
    await page.reload();
    await expect(page.locator("#thread li").first()).toBeVisible();
    const quiet = page.locator("#thread button.rc-gap").first();
    await expect(quiet).toBeVisible();
    const drawn = await quiet.evaluate((b) => parseFloat(getComputedStyle(b.querySelector("span") ?? b).fontSize));
    expect([Math.round(drawn * 100) / 100, drawn >= 16]).toEqual([Math.round(17 * typed(1) * 100) / 100, true]);
    // Touch sizes at the normal size, to the pixel — the figures candidate 2 had.
    expect(await page.evaluate(() => {
      const h = (sel: string) => [...document.querySelectorAll(sel)].filter((n) => (n as HTMLElement).getClientRects().length > 0).map((n) => Math.round(n.getBoundingClientRect().height));
      const cross = document.querySelector("#thread .thumb") as HTMLElement | null;
      return { card: [...new Set(h("#thread li.card .rc-acts > .btn"))], box: [...new Set(h("#photo-btn, #send"))], thumbs: cross ? [...new Set([...document.querySelectorAll("#thread .thumb")].map((b) => { const r = b.getBoundingClientRect(), a = getComputedStyle(b, "::after"); return Math.max(Math.round(r.height), Math.round(parseFloat(a.height) || 0)); }))] : [] };
    })).toEqual({ card: [CHAT ? 54 : 50], box: [50], thumbs: [48] }); // (the living dress: 54, comptoir.css)
    expect(await site.evaluate(() => [...document.querySelectorAll(".acts .act, a.backrow")].map((n) => Math.round(n.getBoundingClientRect().height) >= 48))).toEqual([true, true, true]); // « Partager », « Je l'ai faite », the way back

    // Each value of the spacing step, read back as written.
    const read = (p: Page, sel: string, props: string[]) => p.evaluate(([s, ps]) => { const n = document.querySelector(s as string); if (!n) return `no ${s}`; const cs = getComputedStyle(n); return (ps as string[]).map((q) => cs.getPropertyValue(q)).join(" "); }, [sel, props] as const);
    const PAD = ["padding-top", "padding-right", "padding-bottom", "padding-left"];
    // The card this test made, the last one — never the first of the thread: that one is as the tests before left it (folded, a look's, or a name and its buttons).
    const own = await page.evaluate(() => { const c = [...document.querySelectorAll("#thread li.card")].at(-1)!; c.setAttribute("data-own", ""); return c.querySelector(".rc-title")!.textContent; });
    expect(own).toMatch(/^Made-up tarte \d+$/);
    expect({
      part: await read(page, "[data-own] .rcard > .rc:nth-child(n+2):not(.rc-under, :last-child)", PAD), first: await read(page, "[data-own] .rcard > .rc:first-child", PAD), under: await read(page, "[data-own] .rcard > .rc:first-child + .rc-under", ["margin-top"]),
      acts: await read(page, "[data-own] .rc-acts", ["margin-top"]), heading: await read(page, "[data-own] .rc h3", ["margin-bottom"]), ingredient: await read(page, "[data-own] .rc-list > li", ["padding-top", "padding-bottom"]),
      step: await read(page, "[data-own] .rc .steps > li", ["padding-top", "padding-bottom"]), hers: await read(page, ".me.said", PAD), paragraph: await read(page, ".them > .para + .para", ["margin-top"]),
      button: await read(page, "[data-own] .rc-acts:has(> .main) > .btn", ["padding-left", "padding-right"]), photo: await read(page, ".me.shot1 > img", ["width", "max-height"]), strip: await read(page, ".rcard .strip", ["max-height"]),
    }).toEqual({ part: "13px 18px 13px 18px", first: "12px 18px 12px 18px", under: "-12px", acts: "12px", heading: "4px", ingredient: "2px 2px", step: "5px 5px", hers: "8px 14px 8px 14px", paragraph: "14px",
      button: "16px 16px", photo: "224px 280px", strip: "240px", ...(CHAT ? DRESSED : {}) });
    if (CHAT) expect(await read(page, "[data-own] .rcard > .rc-haut", PAD)).toBe("18px 18px 40px 18px"); // the card's head, in place of its first part, the one under it and its strip
    if (CHAT) expect(await read(page, "[data-own] .rcard > .rc:last-child", PAD)).toBe("8px 20px 22px 20px"); // its last part, the buttons': 4 px more under it (v2.181 C2 gives no figure there)
    expect({ heading: await read(site, ".ghead", ["margin-top", "margin-bottom"]), title: await read(site, ".recipe .large", ["margin-top"]), step: await read(site, ".recipe .steps > li", PAD),
      ingredient: await read(site, ".recipe .lines label", PAD), tip: await read(site, ".recipe .say", PAD), share: await read(site, ".act", ["padding-left", "padding-right"]) })
      .toEqual({ heading: "30px 4px", title: "20px", step: "0px 0px 0px 0px", ingredient: "10px 0px 10px 0px", tip: "0px 0px 0px 16px", share: "16px 16px" }); // « carnet »: no box round a list or a tip, so no padding inside one — but the 10 px over and under an ingredient, all of it to touch (site-stove.css)
    expect(TYPE_BASE).toBe(0.95);
    await other.close();
  });
}

test("the living dress's two sheets as served: a browser reads the same rules in them as in their files, in number and in text", async ({ page, browser }) => {
  test.skip(!CHAT, "her pages are the ones of before: no such sheet");
  const file = (name: string) => scaled(readFileSync(new URL(`../src/${name}.css`, import.meta.url), "utf8"));
  await page.goto(ME);
  const hers = await (await page.request.get(new URL((await page.locator('link[href*="page/comptoir-"]').getAttribute("href"))!, page.url()).href)).text();
  const other = await browser.newContext({ storageState: { cookies: [], origins: [] } }), door = await other.newPage();
  await door.goto("/porte");
  const doors = (await door.locator("style#comptoir-porte").textContent())!;
  await other.close();
  const rules = (css: string) => page.evaluate((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    const all = (list: CSSRuleList): string[] => [...list].flatMap((r) => [r.cssText, ...all((r as CSSGroupingRule).cssRules ?? ([] as unknown as CSSRuleList))]);
    return all(sheet.cssRules);
  }, css);
  for (const [served, written, least] of [[hers, ["comptoir", "comptoir-studio", "comptoir-pages"].map(file).join("\n"), 150], [doors, file("comptoir-door"), 5]] as const) {
    const read = await rules(served);
    expect(read.length).toBeGreaterThan(least);
    expect(read).toEqual(await rules(written));
  }
});
