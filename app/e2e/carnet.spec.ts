// « Carnet » (design/look.md, v2.120): the UI/UX expert's stylesheet, the base of the readers' home and of a recipe's
// page, read on the pages AS SERVED — nothing is added to them but what a test names — and held to what protects her: in
// rows and in photo tiles, from 320 to 1,280 px, in the four looks and the three text sizes: nothing read under 16 px,
// every touch its size, every pair of colours its contrast, no word cut, no sideways scroll — and to its own figures.
// A wish's variant is still drawn over it. Her kitchen and the code screen take nothing of it.
// Everything is made up. Chromium at a phone's size: not a phone.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { AS_BUILT, readersGround, groundOf, scaled } from "../src/dress.ts";
import { css as trait } from "../src/look/variants/trait.ts";
import { CHAT, STUB, onePicture } from "./fixtures.mjs";

const CARNET = readFileSync(new URL("../src/site-carnet.css", import.meta.url), "utf8");
const STOVE = readFileSync(new URL("../src/site-stove.css", import.meta.url), "utf8");
const FIND = readFileSync(new URL("../src/site-find.css", import.meta.url), "utf8"); // the home's search, between the two
const PASSAGE = readFileSync(new URL("../src/site-passage.css", import.meta.url), "utf8"); // the photo that travels
const PRINT = readFileSync(new URL("../src/site-print.css", import.meta.url), "utf8"); // the rules for paper alone, after it

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });

/** One recipe of the made-up book, saved by the stand-in for the model and published by her tap. */
async function publish(page: Page, title: string, recipe: object) {
  const input = { recipe_id: null, title, category: null, serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }, { text: "200 g de made-up another", unsure: false }], steps: null, tip: null, story: null, photos: null, later: null, remove: [], ...recipe };
  await script([body([{ type: "tool_use", id: "toolu_carnet", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]);
  await page.fill("#text", `made-up: ${title}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click({ timeout: 10_000 });
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
}

/** What the page as drawn breaks, in words — an empty list when it holds. */
const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = [], canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgba = (colour: string) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]: number[]) => { const c = [r!, g!, b!].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
  const ratio = (a: number[], b: number[]) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
  const groundOf = (n: Element | null): number[] => { for (; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] === 255) return c; } return [255, 255, 255, 255]; };
  const say = (n: Element, what: string) => out.push(`${n.className || n.tagName} « ${(n.textContent ?? "").slice(0, 24)} »: ${what}`);
  const accent = rgba(getComputedStyle(document.body).getPropertyValue("--link").trim()).join();
  for (const n of document.querySelectorAll<HTMLElement>("body *")) {
    if (n.matches("script, style, .unseen, .unseen *, svg, svg *") || !n.getClientRects().length) continue;
    const s = getComputedStyle(n);
    if ([...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())) {
      if (parseFloat(s.fontSize) < (n.classList.contains("pill") ? 15 : 16)) say(n, `${s.fontSize} to read`); // the time on a photo: 15 px at least
      const ink = rgba(s.color), pair = ratio(ink, groundOf(n));
      if (pair < 4.5) say(n, `contrast ${pair.toFixed(2)}`);
      if (ink.join() === accent && !n.closest("a, button")) say(n, "the accent on words that are not touched");
      if (n.scrollWidth > n.clientWidth + 1 && s.display !== "inline") say(n, `cut: ${n.scrollWidth} in ${n.clientWidth}`);
    }
    if (n.matches("a, button")) { const r = n.getBoundingClientRect(); if (r.height < 47.5 || r.width < 44) say(n, `${Math.round(r.width)} × ${Math.round(r.height)} to touch`); }
  }
  // No word of a title, a heading or a line is broken across two lines — a wrapped word is cut, though it overflows nothing.
  for (const n of document.querySelectorAll<HTMLElement>(".large, .ghead, .rtitle, .rsub, .facts > span, .lines label > span, .steps label > span, .say, .act, .back, .backrow, .emptyline")) for (const c of n.childNodes) {
    if (c.nodeType !== 3) continue;
    for (const w of c.textContent!.matchAll(/[^\s-]+/g)) {
      // The sheet's own « overflow-wrap: anywhere »: on the narrowest phone a word of 13 letters or more in a title may
      // break rather than overflow (« not a fault ») — « Accompagnements » among them, at the largest text alone.
      if (w[0].length >= 13 && innerWidth <= 320 && n.matches(".large, .rtitle, .size-tres-grand .ghead")) continue;
      // A photo tile's own older rule, which this sheet leaves alone: a title's word too long for its tile is cut there (src/dress.ts).
      if (n.matches(".cards-photo .rtitle")) continue;      const r = document.createRange(); r.setStart(c, w.index); r.setEnd(c, w.index + w[0].length);
      if (new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1) say(n, `« ${w[0]} » broken in ${Math.round(n.clientWidth)}`);
    }
  }
  // The look's words on its own tint: a row under a finger.
  const tint = rgba(getComputedStyle(document.body).getPropertyValue("--hers").trim());
  for (const sel of [".rtitle", ".rsub"]) { const n = document.querySelector(sel); if (n && ratio(rgba(getComputedStyle(n).color), tint) < 4.5) say(n, "contrast on a pressed row"); }
  if (document.documentElement.scrollWidth > innerWidth) out.push(`sideways: ${document.documentElement.scrollWidth} in ${innerWidth}`);
  return out;
});
const rgb = (hex: string) => `rgb(${hex.slice(1).match(/../g)!.map((h) => parseInt(h, 16)).join(", ")})`;
/** The ground as drawn, on the page and behind it: what the phone's frame must equal (the frame's own colour is the served `theme-color`: test/settings.test.ts). */
const grounds = (page: Page) => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).backgroundColor]);
const wear = (page: Page, theme: string, size: string, cards: string) => page.evaluate(([t, s, c]) => {
  document.body.className = document.body.className.replace(/\b(theme|size|cards)-\S+/g, "").replace(/\s+/g, " ").trim() + ` theme-${t} size-${s} cards-${c}`;
}, [theme, size, cards]);

test("« carnet » on the readers' home: sizes, touches, contrasts, nothing cut and nothing sideways, at every width, in four looks and three text sizes; its own figures; a recipe's page and the home with no recipe the same; a wish's variant over it; her kitchen and the code screen untouched by it (v2.120)", async ({ page, browser, baseURL }) => {
  test.setTimeout(400_000);
  const run = String(Date.now()).slice(-6), whole = `Made-up gratin of the long Sunday ${run}`;
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // A small book: a dish with its photo and a long time, a photographed page, a recipe with no photo and no time.
  const pictures = await page.evaluate(() => ["#b5651d", "#f3ead2", "#7a8f3c", "#a33b2a", "#d9a441"].map((colour) => { const c = document.createElement("canvas"); c.width = 1200; c.height = 900; const g = c.getContext("2d")!; g.fillStyle = colour; g.fillRect(0, 0, 1200, 900); return c.toDataURL("image/png").split(",")[1]!; }));
  const uploaded: string[] = [];
  page.on("response", (r) => { const at = /\/api\/photo\/([^/]+)$/.exec(new URL(r.url()).pathname); if (at && r.request().method() === "PUT" && r.ok()) uploaded.push(at[1]!); });
  await page.setInputFiles("#photo", pictures.map((p, i) => ({ name: `made-up-${i}.png`, mimeType: "image/png", buffer: Buffer.from(p, "base64") })));
  await expect.poll(() => uploaded.length, { timeout: 25_000 }).toBe(5);
  const [dish, sheet] = uploaded as [string, string], full = `Croustillants of a made-up baker and her helpers ${run}`, long = "30 min de préparation, 1 h 15 de cuisson, une nuit de repos"; // 59 characters: a time holds 60
  await publish(page, whole, { category: "Plats", serves: "6 à 8", time: long, photos: [{ id: dish, kind: "plat" }], steps: ["A made-up first step.", "A made-up second step."], tip: "A made-up tip of hers.", story: "A made-up story of hers." });
  await publish(page, `Made-up tart on paper ${run}`, { category: "Desserts", time: "45 min", photos: [{ id: sheet, kind: "recette papier" }] });
  await publish(page, `Made-up soup with no photo ${run}`, { category: "Soupes" });
  await publish(page, `Made-up side ${run}`, { category: "Accompagnements", time: "20 min" }); // the longest name of a category
  // The fullest page: five photos, a long title with a word of thirteen letters, twelve steps, two ingredients too long for a phone's line.
  const wraps = ["1,5 kg de made-up pommes de terre, lavées, coupées en rondelles fines et bien séchées", "un made-up bouquet de persil plat, de thym et de laurier, cueilli le matin au jardin"];
  await publish(page, full, { category: "Plats", serves: "8", time: "1 h 15", ingredients: [wraps[0], "Sel", wraps[1], "200 g de riz"].map((text) => ({ text, unsure: false })), photos: uploaded.map((id) => ({ id, kind: "plat" })), steps: Array.from({ length: 12 }, (_, i) => `A made-up step, number ${i + 1}, long enough to take a second line on a phone held in one hand.`) });

  await page.goto("/");
  const [slug, paper, bare, fullest] = await Promise.all([whole, `Made-up tart on paper ${run}`, `Made-up soup with no photo ${run}`, full].map((title) => page.locator(".rrow").filter({ hasText: title }).getAttribute("href")));
  // The page as the site sends it: one stylesheet, holding it last but for a recipe's tool for the stove, the home's search and the rules for paper; no look names a variant, so no variant's element.
  expect([await page.locator("link[rel=stylesheet]").count(), await page.locator("style#variante").count()]).toEqual([1, 0]);
  const served = await (await page.request.get((await page.locator("link[rel=stylesheet]").getAttribute("href"))!)).text();
  expect(served.trimEnd().endsWith(`${CARNET}\n${scaled(STOVE)}\n${scaled(FIND)}\n${scaled(PASSAGE)}\n${PRINT}`.trimEnd())).toBe(true); // its sizes follow the text by themselves: not a letter of it is changed on the way
  // The photo at the top and the words under it, as readers.ts draws them (its own figures: cover.spec.ts), with the longest title of this book.
  await page.evaluate(([src, title]) => {
    document.querySelector(".cover")?.remove();
    document.getElementById("titre")!.insertAdjacentHTML("afterend", `<figure class="cover"><a href="/"><img src="${src}" alt="" width="1200" height="900"><span class="cvlatest">Dernière recette</span><span class="cvline"><span class="cvtitle">${title}</span></span></a></figure>`);
  }, [(await page.locator(".rrow").filter({ hasText: whole }).locator("img").getAttribute("src"))!, full] as const);
  for (const width of [320, 360, 375, 390, 393, 740, 834, 1100, 1280]) {
    await page.setViewportSize({ width, height: 852 });
    for (const theme of ["gris", "creme", "sauge", "brique"]) for (const size of ["normal", "grand", "tres-grand"]) for (const cards of ["ligne", "photo"]) {
      await wear(page, theme, size, cards);
      expect(await faults(page), `${width}, ${theme}, ${size}, ${cards}`).toEqual([]);
      expect(await grounds(page), theme).toEqual([rgb(readersGround({ ...AS_BUILT, theme })), rgb(readersGround({ ...AS_BUILT, theme }))]);
    }
  }

  await onePicture(page); // the figures of the big picture: the row of recipes is e2e/home-top.spec.ts's
  // Its own figures, read on the page. The sizes are multiplied once: 0.95, 1.09, 1.24 (the site's title 1.19 at the largest, by its own older rule).
  const measured = () => page.evaluate(() => {
    const box = (n: Element) => n.getBoundingClientRect(), one = (sel: string) => document.querySelector(sel)!, px = (sel: string) => Math.round(parseFloat(getComputedStyle(one(sel)).fontSize) * 100) / 100;
    const cats = [...document.querySelectorAll(".cat")], rows = cats[0]!.querySelector(".rows")!, row = rows.querySelector(".rrow")!, thumb = row.querySelector(".thumb")!, head = cats[0]!.querySelector(".ghead")!, cover = box(one(".cover img"));
    const plain = [...document.querySelectorAll(".rows, .rows > li, .cat")].every((n) => { const s = getComputedStyle(n); return s.borderTopWidth === "0px" && s.boxShadow === "none" && s.backgroundColor === "rgba(0, 0, 0, 0)"; });
    return { columns: getComputedStyle(rows).gridTemplateColumns.split(" ").map((c) => Math.round(parseFloat(c))), photo: [Math.round(box(thumb).width), Math.round(box(thumb).height)], words: Math.round(box(row.querySelector(".rtext")!).left - box(thumb).right), rowGap: getComputedStyle(rows).rowGap, margin: Math.round(box(cats[0]!).left),
      between: Math.round(box(cats[1]!).top - box(cats[0]!).bottom), under: innerWidth >= 1100 ? Math.round(box(rows).left - box(cats[0]!).left) : Math.round(box(rows).top - box(head).bottom), type: [px(".ghead"), px(".rtitle"), px(".rsub")], cover: Math.round(cover.width / cover.height * 100) / 100,
      plain, chevron: getComputedStyle(row, "::after").content, sticky: getComputedStyle(head).position, tall: [...document.querySelectorAll(".rrow")].every((r) => box(r).height >= box(r.querySelector(".thumb")!).height) };
  });
  const sizes = (section: number, by: number) => [section, 19, 17].map((n) => Math.round(n * by * 100) / 100);
  for (const [width, size, wanted] of [
    // « Bold »: 96 px photographs from 360 to 699 px of width, 44 and 52 px between two categories.
    [320, "normal", { columns: [280], photo: [88, 88], words: 14, rowGap: "14px", margin: 20, between: 44, under: 14, type: sizes(24, 0.95), cover: 1.67 }],
    [375, "normal", { columns: [335], photo: [96, 96], words: 14, rowGap: "14px", margin: 20, between: 44, under: 14, type: sizes(24, 0.95), cover: 1.67 }],
    [393, "grand", { columns: [353], photo: [96, 96], words: 14, rowGap: "14px", margin: 20, between: 44, under: 14, type: sizes(24, 1.09), cover: 1.67 }],
    [740, "grand", { columns: [338, 338], photo: [88, 88], words: 14, rowGap: "18px", margin: 20, between: 52, under: 18, type: sizes(26, 1.09), cover: 2 }],
    [740, "tres-grand", { columns: [700], photo: [88, 88], words: 14, rowGap: "18px", margin: 20, between: 52, under: 18, type: sizes(26, 1.24), cover: 2 }],
    [834, "tres-grand", { columns: [369, 369], photo: [104, 104], words: 16, rowGap: "18px", margin: 32, between: 52, under: 18, type: sizes(26, 1.24), cover: 2 }],
    [1280, "normal", { columns: [386, 386], photo: [112, 112], words: 16, rowGap: "20px", margin: 100, between: 52, under: 275, type: sizes(26, 0.95), cover: 2.33 }],
    // The category's column grows with the text: 243, 279, 317 px.
    [1280, "tres-grand", { columns: [349, 349], photo: [112, 112], words: 16, rowGap: "20px", margin: 100, between: 52, under: 349, type: sizes(26, 1.24), cover: 2.33 }],
  ] as const) {
    await page.setViewportSize({ width, height: 852 });
    await wear(page, "gris", size, "ligne");
    expect(await measured(), `${width}, ${size}`).toEqual({ ...wanted, plain: true, chevron: "none", sticky: "static", tall: true });
  }
  // One plain time under a name, or nothing: several times in one field are drawn on the recipe's own page alone.
  await expect(page.locator(".rrow").filter({ hasText: whole }).locator(".rsub")).toHaveCount(0);
  expect(await page.locator(".rrow").filter({ hasText: full }).locator(".rsub").textContent()).toBe("1 h 15");

  // In tiles the column is the same.
  await wear(page, "gris", "tres-grand", "photo");
  expect(await page.locator(".cat").first().evaluate((c) => Math.round(parseFloat(getComputedStyle(c).gridTemplateColumns)))).toBe(317);

  // A home that holds ONE recipe with a photo of its dish: the photo takes the page's width, its name
  // under it in the large serif, the whole one link. No photo of a dish, a chosen cover, the photo tiles: the rows as
  // they were. The book is cut down on the page itself: the layer is styles alone.
  const home = async (titles: string[], cover: boolean) => {
    await page.goto("/");
    await page.evaluate(([kept, c]) => {
      document.querySelector(".cover")?.remove();
      for (const li of document.querySelectorAll(".rows > li")) if (!kept.some((t) => li.querySelector(".rtitle")!.textContent === t)) li.remove();
      for (const cat of document.querySelectorAll(".cat")) if (!cat.querySelector("li")) cat.remove();
      if (c) document.querySelector(".cat")!.insertAdjacentHTML("beforebegin", `<figure class="cover"><a href="/"><img src="${document.querySelector<HTMLImageElement>(".thumb img")!.src}" alt="" width="1200" height="900"><span class="cvline"><span class="cvtitle">Made up</span></span></a></figure>`);
      for (const img of document.images) img.loading = "eager";
    }, [titles, cover] as const);
    await expect(page.locator(".rrow")).toHaveCount(titles.length);
  };
  const first = () => page.evaluate(() => {
    const row = document.querySelector(".rrow")!, thumb = row.querySelector(".thumb")!.getBoundingClientRect(), title = row.querySelector(".rtitle")!, name = title.getBoundingClientRect(), s = getComputedStyle(title), link = row.getBoundingClientRect();
    return { photo: [Math.round(thumb.width), Math.round(thumb.width / thumb.height * 100) / 100], column: Math.round(document.querySelector(".cat .rows")!.getBoundingClientRect().width), size: Math.round(parseFloat(s.fontSize) * 100) / 100, serif: s.fontFamily.startsWith("ui-serif"), under: name.top >= thumb.bottom,
      inOneLink: link.top <= thumb.top && link.bottom >= name.bottom - 1 && link.height >= 48, inView: name.bottom <= innerHeight };
  });
  for (const title of [whole, full]) {
    await home([title], false);
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [393, 852], [834, 1112], [1280, 852]] as const) {
      await page.setViewportSize({ width, height });
      for (const theme of ["gris", "creme", "sauge", "brique"]) for (const [size, by] of [["normal", 0.95], ["grand", 1.09], ["tres-grand", 1.24]] as const) {
        await wear(page, theme, size, "ligne");
        const at = `one recipe, « ${title} », ${width}, ${theme}, ${size}`, seen = await first();
        expect(await faults(page), at).toEqual([]);
        expect({ ...seen, inView: width === 390 && title === whole ? seen.inView : true }, at).toEqual({ photo: [Math.min(seen.column, 640), 1.33], column: seen.column, size: Math.round(28 * by * 100) / 100, serif: true, under: true, inOneLink: true, inView: true });
        if (width < 700) expect(seen.photo[0], at).toBe(width - 40);
      }
    }
  }
  await page.setViewportSize({ width: 393, height: 852 });
  // Large up to three recipes, the list from the fourth, counted across the categories: every shape a
  // home of one to four can take, made of the served rows themselves, on a phone and on a wide screen.
  const drawn = () => page.evaluate(() => [...document.querySelectorAll(".rrow")].map((row) => {
    const thumb = row.querySelector(".thumb")!.getBoundingClientRect(), title = row.querySelector(".rtitle")!, s = getComputedStyle(title), cell = row.closest("li")!.getBoundingClientRect(), link = row.getBoundingClientRect(), name = title.getBoundingClientRect();
    return { large: Math.abs(thumb.width - cell.width) <= 1 && Math.abs(thumb.width / thumb.height - 4 / 3) < 0.02 && name.top >= thumb.bottom, row: Math.abs(thumb.width - thumb.height) <= 1 && name.left > thumb.right, serif: s.fontFamily.startsWith("ui-serif"), size: Math.round(parseFloat(s.fontSize) / (document.body.matches(".size-tres-grand") ? 1.24 : 0.95)), inOneLink: link.top <= thumb.top && link.bottom >= name.bottom - 1 && link.height >= 48 };
  }));
  const LARGE = { large: true, row: false, serif: true, size: 28, inOneLink: true }, ROW = { large: false, row: true, serif: false, size: 19, inOneLink: true }, SMALL = { ...ROW, serif: true, size: 22 };
  for (const [counts, as] of [[[1], LARGE], [[2], LARGE], [[3], LARGE], [[1, 1], LARGE], [[2, 1], LARGE], [[1, 2], LARGE], [[1, 1, 1], LARGE], [[4], ROW], [[3, 1], ROW], [[1, 3], ROW], [[2, 2], ROW], [[2, 1, 1], ROW], [[1, 1, 2], ROW], [[1, 1, 1, 1], ROW], [[5], ROW]] as const) {
    await home([whole], false);
    await page.evaluate((shape) => {
      const cat = document.querySelector(".cat")!, li = cat.querySelector("li")!;
      cat.replaceWith(...shape.map((n) => { const c = cat.cloneNode(true) as HTMLElement; c.querySelector(".rows")!.replaceChildren(...Array.from({ length: n }, () => li.cloneNode(true))); return c; }));
    }, counts);
    for (const width of [390, 834]) for (const size of ["normal", "tres-grand"]) {
      await page.setViewportSize({ width, height: 852 });
      await wear(page, "creme", size, "ligne");
      const at = `${counts.join(" + ")}, ${width}, ${size}`;
      expect(await faults(page), at).toEqual([]);
      expect(await drawn(), at).toEqual(Array.from({ length: counts.reduce<number>((a, b) => a + b, 0) }, () => as));
      // Between two large recipes of one category, more air than between a photo and its own name; the list keeps its own.
      expect(await page.locator(".cat .rows").first().evaluate((n) => getComputedStyle(n).rowGap), at).toBe(as === LARGE ? "32px" : width === 390 ? "14px" : "18px");
    }
  }
  // Among large ones, a recipe with no photo of its dish — none, or a page of paper — stays a small row, its name in the
  // same serif; a long name there is cut nowhere, on the narrowest phone and at the largest text either.
  for (const [titles, wanted] of [[[whole, `Made-up soup with no photo ${run}`], [SMALL, LARGE]], [[whole, `Made-up tart on paper ${run}`], [LARGE, SMALL]], [[whole, full, `Made-up soup with no photo ${run}`], [SMALL, LARGE, LARGE]]] as const) {
    await home([...titles], false);
    for (const longer of [false, true]) {
      if (longer) await page.evaluate((words) => { for (const r of document.querySelectorAll(".rrow:not(:has(> .thumb.dish)) .rtitle")) r.textContent = words; }, full);
      for (const width of [320, 375, 390, 834]) for (const size of ["normal", "tres-grand"]) {
        await page.setViewportSize({ width, height: 852 });
        await wear(page, "creme", size, "ligne");
        const at = `${titles.join(", ")}, ${longer ? "a long name, " : ""}${width}, ${size}`;
        expect(await faults(page), at).toEqual([]);
        expect(await drawn(), at).toEqual(wanted.map((w) => (w === SMALL && width === 320 ? { ...SMALL, size: 19 } : w)));
      }
    }
  }
  await page.setViewportSize({ width: 393, height: 852 });
  for (const [why, titles, cover, cards] of [["two recipes and a chosen cover", [whole, full], true, "ligne"], ["a page of paper alone", [`Made-up tart on paper ${run}`], false, "ligne"], ["no photo", [`Made-up soup with no photo ${run}`], false, "ligne"], ["a chosen cover", [whole], true, "ligne"], ["photo tiles", [whole], false, "photo"]] as const) {
    await home([...titles], cover);
    await wear(page, "creme", "normal", cards);
    const seen = await first();
    expect(await faults(page), why).toEqual([]);
    // No cover and no tiles: the rule of the small row among large ones, though it stands alone.
    const alone = !cover && cards === "ligne";
    expect([seen.serif, seen.size], why).toEqual([alone, alone ? 20.9 : cards === "photo" ? seen.size : 18.05]);
    if (cards === "ligne") expect([seen.photo, seen.under], why).toEqual([[96, 1], false]);
  }

  // A recipe's page — with its photo, a page of paper, no photo, everything at once — and the page for an address that never was.
  for (const address of [slug!, paper!, bare!, fullest!, "/recette/made-up-nowhere"]) {
    await page.goto(address);
    for (const width of [320, 375, 393, 740, 834, 1100, 1280]) {
      await page.setViewportSize({ width, height: 852 });
      for (const theme of ["gris", "creme", "sauge", "brique"]) for (const size of ["normal", "grand", "tres-grand"]) {
        await wear(page, theme, size, "ligne");
        expect(await faults(page), `${address}, ${width}, ${theme}, ${size}`).toEqual([]);
        // The phone's frame is the page's own ground.
        expect(await grounds(page), `${address}, ${theme}`).toEqual([rgb(readersGround({ ...AS_BUILT, theme })), rgb(readersGround({ ...AS_BUILT, theme }))]);
      }
    }
  }
  // Its own figures there.
  await page.goto(slug!);
  for (const [width, size, by, title, section] of [[393, "normal", 0.95, 32, 24], [393, "tres-grand", 1.24, 32, 24], [834, "normal", 0.95, 36, 26], [1280, "grand", 1.09, 40, 26]] as const) {
    await page.setViewportSize({ width, height: 852 });
    await wear(page, "creme", size, "ligne");
    expect(await page.evaluate(() => {
      const px = (sel: string) => Math.round(parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize) * 100) / 100, pad = (sel: string) => [getComputedStyle(document.querySelector(sel)!).paddingTop, getComputedStyle(document.querySelector(sel)!).paddingBottom].join(" ");
      const step = getComputedStyle(document.querySelector(".steps label")!, "::before"), tint = document.createElement("i"); tint.style.color = "var(--hers)"; document.body.append(tint);
      const seen = { title: px(".page .large"), section: px(".page .ghead"), ingredients: pad(".lines label"), steps: pad(".steps label"), disc: [parseFloat(step.minWidth) >= 36, parseFloat(step.height) >= 36, step.backgroundColor === getComputedStyle(tint).color],
        boxes: [...document.querySelectorAll(".lines, .steps, .say:not(.story)")].filter((n) => getComputedStyle(n).backgroundColor !== "rgba(0, 0, 0, 0)" || getComputedStyle(n).boxShadow !== "none").length, moves: [...document.querySelectorAll("body *")].filter((n) => getComputedStyle(n).animationName !== "none").length };
      tint.remove(); return seen;
    }), `${width}, ${size}`).toEqual({ title: Math.round(title * by * 100) / 100, section: Math.round(section * by * 100) / 100, ingredients: "10px 10px", steps: "12px 12px", disc: [true, true, true], boxes: 0, moves: 0 });
  }

  // « Bold », the last layer: her story on the tint in the larger serif, its four corners the same, as every photograph's. Taken out of the sheet, « carnet » alone draws the page.
  await page.setViewportSize({ width: 393, height: 852 });
  const bold = () => page.evaluate(() => {
    const s = (sel: string) => { const n = document.querySelector(sel); return n && getComputedStyle(n); }, story = s(".say.story"), main = s(".cover") ?? s(".hero"), tint = document.createElement("i");
    tint.style.color = "var(--hers)"; document.body.append(tint);
    const seen = { heads: [...new Set([...document.querySelectorAll(".large, .ghead")].map((n) => getComputedStyle(n).color))], corner: main && [main.borderTopLeftRadius, main.borderBottomRightRadius].map(parseFloat)[1],
      story: story && { onTheTint: story.backgroundColor === getComputedStyle(tint).color, size: Math.round(parseFloat(story.fontSize) * 100) / 100, weight: story.fontWeight, serif: story.fontFamily === s(".ghead")!.fontFamily } };
    tint.remove(); return seen;
  });
  // The headings and the names of a home of one to three recipes are the page's own ink — in cream alone, a very dark brown.
  const BROWN = "rgb(56, 38, 29)", heads = async (theme: string) => (theme === "creme" ? BROWN : await ink());
  const ink = () => page.evaluate(() => { const n = document.createElement("i"); n.style.color = "var(--ink)"; document.body.append(n); const c = getComputedStyle(n).color; n.remove(); return c; });
  for (const theme of ["gris", "creme", "sauge", "brique"]) for (const [size, story] of [["normal", 20.9], ["grand", 23.98], ["tres-grand", 27.28]] as const) {
    await wear(page, theme, size, "ligne");
    expect(await bold(), `${theme}, ${size}`).toEqual({ heads: [await heads(theme)], corner: 0, story: { onTheTint: true, size: story, weight: "400", serif: true } });
    // Every step's disc is centred on its first line; the tip's line is the same brown at 40 % in cream alone.
    const finish = await page.evaluate(() => {
      const muted = document.createElement("i"); muted.style.color = "var(--muted)"; document.body.append(muted);
      const seen = { off: Math.max(...[...document.querySelectorAll(".steps label")].map((li) => {
        const disc = getComputedStyle(li, "::before"), words = document.createRange(); words.selectNodeContents(li.querySelector("span")!);
        const line = words.getClientRects()[0]!;
        return Math.abs(li.getBoundingClientRect().top + 12 + parseFloat(disc.marginTop) + parseFloat(disc.height) / 2 - (line.top + line.bottom) / 2);
      })), tip: getComputedStyle(document.querySelector(".say:not(.story)")!).borderLeftColor, muted: getComputedStyle(muted).color };
      muted.remove(); return seen;
    });
    expect(finish.off, `a disc and its line, ${theme}, ${size}`).toBeLessThanOrEqual(1);
    expect(finish.tip, `the tip's line, ${theme}`).toBe(theme === "creme" ? "rgba(56, 38, 29, 0.4)" : finish.muted);
  }
  // The way back at a recipe's foot: words and a chevron, nothing behind them until it is pressed, still 48 px to touch;
  // from 1,100 px its chevron stands on the column's left edge. Where nothing else can be done, it keeps its pill.
  const way = () => page.evaluate(() => {
    const n = document.querySelector("a.backrow")!, s = getComputedStyle(n), r = n.getBoundingClientRect(), press = document.createElement("i");
    press.style.color = "var(--touch)"; document.body.append(press);
    const seen = { ground: s.backgroundColor === "rgba(0, 0, 0, 0)" ? "none" : s.backgroundColor === getComputedStyle(press).color ? "pressed" : "a pill", edge: s.borderTopWidth, shadow: s.boxShadow !== "none", touch: r.height >= 48 && r.width >= 48,
      chevron: Math.round(n.querySelector("svg")!.getBoundingClientRect().left - document.querySelector(".page > .cols, .page > .large")!.getBoundingClientRect().left) };
    press.remove(); return seen;
  });
  for (const theme of ["gris", "creme", "sauge", "brique"]) for (const width of [393, 1280]) {
    await page.setViewportSize({ width, height: 852 });
    await wear(page, theme, "normal", "ligne");
    const seen = await way();
    expect({ ...seen, chevron: width === 1280 ? seen.chevron : 0 }, `the way back, ${theme}, ${width}`).toEqual({ ground: "none", edge: "0px", shadow: false, touch: true, chevron: 0 });
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page.locator("a.backrow").hover();
  await page.mouse.down();
  expect((await way()).ground).toBe("pressed");
  await page.mouse.move(5, 5); // let go elsewhere: the page is not left
  await page.mouse.up();
  await page.goto("/recette/made-up-nowhere");
  expect(await way()).toMatchObject({ ground: "a pill", edge: "1px", shadow: true, touch: true });
  await page.goto(slug!);
  // No corner larger than its neighbours: her story, the photo at the top of the home, a large photograph there.
  const corners = (sel: string) => page.locator(sel).first().evaluate((n) => { const s = getComputedStyle(n); return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(parseFloat); });
  expect(await corners(".say.story")).toEqual([14, 14, 14, 14]);
  await home([whole], true);
  expect(await corners(".cover img")).toEqual([18, 18, 18, 18]);
  await home([whole, full], false);
  expect(await corners(".rrow > .thumb.dish")).toEqual([18, 18, 18, 18]);
  expect(await corners(".rrow")).toEqual([18, 18, 18, 18]);
  for (const theme of ["gris", "creme", "sauge", "brique"]) {
    await wear(page, theme, "normal", "ligne");
    expect(await page.evaluate(() => [...new Set([...document.querySelectorAll(".large, .ghead, .rtitle")].map((n) => getComputedStyle(n).color))]), `the home, ${theme}`).toEqual([await heads(theme)]);
  }
  // The names of a list of four or more stay in the page's ink, in cream too; its headings do not.
  await page.goto("/");
  await wear(page, "creme", "normal", "ligne");
  expect(await page.locator(".rrow").count()).toBeGreaterThan(3);
  expect(await page.evaluate(() => [".rtitle", ".large, .ghead"].map((sel) => [...new Set([...document.querySelectorAll(sel)].map((n) => getComputedStyle(n).color))]))).toEqual([[await ink()], [BROWN]]);
  await page.goto(fullest!);
  expect(await page.locator(".recipe .hero.photos").count()).toBe(1);
  expect((await bold()).corner).toBe(0);
  await page.goto(slug!);
  const LAYER = CARNET.indexOf("/* ===== « Bold »");
  expect(LAYER).toBeGreaterThan(0);
  await page.route(/\/grand-[0-9a-f]+\.css$/, (route) => route.fulfill({ contentType: "text/css; charset=utf-8", body: served.replace(CARNET.trimEnd(), () => CARNET.slice(0, LAYER)) }));
  await page.reload();
  for (const theme of ["gris", "creme"]) {
    await wear(page, theme, "normal", "ligne");
    expect(await bold(), `without the layer, ${theme}`).toEqual({ heads: ["rgb(23, 24, 26)"], corner: 0, story: { onTheTint: false, size: 18.05, weight: "400", serif: false } });
    expect((await way()).ground, `without the layer, ${theme}`).toBe("a pill");
  }
  await page.unroute(/\/grand-[0-9a-f]+\.css$/);

  // An ingredient on two lines never reads as two: its second line starts under the
  // first, 42 px in, after the circle, which only a first line has; and nothing passes either side.
  await page.goto(fullest!);
  for (const width of [320, 393]) for (const size of ["normal", "grand", "tres-grand"]) {
    await page.setViewportSize({ width, height: 852 });
    await wear(page, "gris", size, "ligne");
    const seen = await page.evaluate(() => {
      const edge = document.querySelector(".recipe .lines")!.getBoundingClientRect();
      return [...document.querySelectorAll(".recipe .lines > li")].map((li) => {
        const words = document.createRange(), lines: { top: number; left: number; right: number }[] = [];
        words.selectNodeContents(li.querySelector("span")!);
        for (const b of words.getClientRects()) {
          const on = lines.find((l) => Math.abs(l.top - b.top) < 8);
          if (!b.width) continue;
          if (on) { on.left = Math.min(on.left, b.left); on.right = Math.max(on.right, b.right); } else lines.push({ top: b.top, left: b.left, right: b.right });
        }
        return { first: Math.round(lines[0]!.left - edge.left), others: [...new Set(lines.slice(1).map((l) => Math.round(l.left - edge.left)))], inside: lines.every((l) => l.left >= edge.left - 1 && l.right <= edge.right + 1) };
      });
    });
    const long = { first: 42, others: [42], inside: true }, short = { first: 42, others: [], inside: true };
    expect(seen, `${width}, ${size}`).toEqual([long, short, long, short]);
    expect(await faults(page), `${width}, ${size}`).toEqual([]);
  }

  // The first home, before any recipe, and the page of a recipe she took back: the markup readers.ts draws for them, in the page as served.
  const cat = (place: string) => `<img class="mascot mascot-${place}" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="" aria-hidden="true" width="120" height="120">`;
  const empty = `<main class="page"><div class="titleline" id="titre"><h1 class="large">Tari Kitchen</h1></div>${cat("home-empty")}<p class="group emptyline">${WORDS["fam.empty"]}</p></main>`;
  const gone = `<main class="page nothing">${cat("gone")}<p class="group emptyline">${WORDS["readers.gone"]}</p><a class="group backrow" href="/">${WORDS["fam.back"]}</a></main>`;
  for (const [address, main, line] of [["/", empty, WORDS["fam.empty"]], ["/recette/made-up-nowhere", gone, WORDS["readers.gone"]]] as const) {
    await page.route((url) => url.pathname === address, async (route) => { const answer = await route.fetch(); return route.fulfill({ response: answer, body: (await answer.text()).replace(/<main[\s\S]*<\/main>/, () => main) }); }, { times: 1 });
    await page.goto(address);
    await expect(page.locator(".emptyline")).toHaveText(line);
    for (const width of [320, 375, 393, 834, 1280]) for (const theme of ["gris", "creme", "sauge", "brique"]) for (const size of ["normal", "grand", "tres-grand"]) {
      const what = `« ${line} », ${width}, ${theme}, ${size}`;
      await page.setViewportSize({ width, height: 852 });
      await wear(page, theme, size, "ligne");
      expect(await faults(page), what).toEqual([]);
      expect(await grounds(page), what).toEqual([rgb(readersGround({ ...AS_BUILT, theme })), rgb(readersGround({ ...AS_BUILT, theme }))]);
      // The cat, 120 px, stands clear of the title above it and of the line under it.
      expect(await page.evaluate(() => { const c = document.querySelector(".mascot")!.getBoundingClientRect(), t = document.querySelector("#titre"), l = document.querySelector(".emptyline")!.getBoundingClientRect(); return [c.width, c.height, c.top >= (t ? t.getBoundingClientRect().bottom : 0), c.bottom <= l.top]; }), `the cat, ${what}`).toEqual([120, 120, true, true]);
    }
  }

  // A wish's variant is drawn over it, where the server puts it: in the head, right after the stylesheet. « trait » still
  // shows its line. A variant that would change what this sheet sets wins when its rules carry the mark —
  // the ground included, on the page and behind it; written plainly it changes nothing.
  const dressedIn = async (address: string, variant: string) => {
    await page.route((url) => url.pathname === address, async (route) => { const answer = await route.fetch(); return route.fulfill({ response: answer, body: (await answer.text()).replace("</head>", () => `<style id="variante">${variant}</style></head>`) }); }, { times: 1 });
    await page.goto(address);
  };
  const wearing = async (variant: string) => {
    await dressedIn("/", variant);
    return page.evaluate(() => { const head = getComputedStyle(document.querySelector(".ghead")!), a = document.createElement("i"); a.style.color = "var(--link)"; document.body.append(a); const accent = getComputedStyle(a).color; a.remove();
      return { line: `${head.borderBottomWidth} ${head.borderBottomStyle}`, accent: head.borderBottomColor === accent, underTheWord: document.querySelector(".ghead")!.getBoundingClientRect().width < innerWidth - 60, title: getComputedStyle(document.querySelector(".rtitle")!).fontSize }; });
  };
  await page.setViewportSize({ width: 393, height: 852 });
  expect(await wearing(trait)).toEqual({ line: "2px solid", accent: true, underTheWord: true, title: "18.05px" });
  const made = "rgb(171, 205, 239)", base = rgb(readersGround(AS_BUILT));
  for (const [address, on, title] of [["/", "home", ".rtitle"], [slug!, "recipe", ".page .large"]] as const) {
    const seen = async (variant: string) => { await dressedIn(address, variant); return [await page.locator(title).first().evaluate((n) => getComputedStyle(n).fontSize), ...(await grounds(page))]; };
    const asIs = await seen("");
    expect(asIs.slice(1), on).toEqual([base, base]);
    expect(await seen(`:root, .${on} { --bg: #abcdef } .${on} ${title} { font-size: 30px }`), `plain, ${on}`).toEqual(asIs);
    expect(await seen(`html:has(> body:is(#v, .${on})), body:is(#v, .${on}) { --bg: #abcdef } body:is(#v, .${on}) ${title} { font-size: 30px }`), `marked, ${on}`).toEqual(["30px", made, made]);
  }

  // Her kitchen and her wishes hold nothing of it. The code screen has the readers' stylesheet: without this sheet at its
  // end, it is drawn the same. In the four looks the three keep the look's own ground: what their frame takes.
  // (The code screen is a visitor's: a phone already signed in is sent on to her kitchen.)
  const stranger = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 393, height: 852 } }), theirs = await stranger.newPage();
  for (const [who, address, there] of [[page, ME, "#thread li"], [page, `${ME}souhaits`, "main"], [theirs, "/porte", ".key"]] as const) {
    await who.goto(address);
    await expect(who.locator(there).first()).toBeVisible();
    for (const theme of ["gris", "creme", "sauge", "brique"]) {
      await wear(who, theme, "normal", "ligne");
      // In the living dress, until she has kept a look: cream, the page to sign in all orange.
      const own = !CHAT ? groundOf({ ...AS_BUILT, theme }) : address === "/porte" ? "#f9ae3d" : "#fff5e3";
      expect(await grounds(who), `${address}, ${theme}`).toEqual([rgb(own), rgb(own)]);
    }
  }
  // The sheet is known by the pages it names, in its own words; not by its serif, which « Menu » gives her headings too.
  for (const [address, held] of [["/", true], [ME, false], [`${ME}souhaits`, false]] as const) {
    await page.goto(address);
    expect(await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules]).some((r) => r.cssText.includes(":is(.home, .recipe)"))), address).toBe(held);
  }
  const door = async () => {
    await theirs.goto("/porte");
    await expect(theirs.locator(".key").first()).toBeVisible();
    return theirs.evaluate(() => [...document.querySelectorAll("body, body *")].map((n) => { const s = getComputedStyle(n), r = n.getBoundingClientRect(); return [n.tagName, s.fontFamily, s.fontSize, s.color, s.backgroundColor, s.borderTopWidth, r.top, r.left, r.width, r.height].join(); }));
  };
  const asServed = await door();
  await theirs.route(/\/grand-[0-9a-f]+\.css$/, (route) => route.fulfill({ contentType: "text/css; charset=utf-8", body: served.replace(CARNET.trimEnd(), () => "") }));
  expect(await door()).toEqual(asServed);
  await theirs.unroute(/\/grand-[0-9a-f]+\.css$/);

  // A visitor, not signed in: no « Ma cuisine », and the same limits.
  for (const address of ["/", fullest!]) for (const width of [375, 1280]) {
    await theirs.setViewportSize({ width, height: 852 });
    await theirs.goto(address);
    await expect(theirs.locator(".mine")).toHaveCount(0);
    for (const size of ["normal", "tres-grand"]) {
      await wear(theirs, "creme", size, "ligne");
      expect(await faults(theirs), `a visitor, ${address}, ${width}, ${size}`).toEqual([]);
    }
  }
  await stranger.close();
});
