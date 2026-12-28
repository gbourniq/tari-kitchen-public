// The living home in a browser (design/decisions.md and its gate): how it holds from 320 px to
// 1,440 with 4 recipes and with 200, the plates under a finger, a mouse and a keyboard, the search over what is folded,
// motion reduced, paper, and the dish at the top of a recipe. Its pages come from e2e/living-site.mjs: this release
// offers it to nobody, so no route of the site can show it here. Everything is made up. Chromium at a phone's size: not
// a phone. How long a frame takes is measured by hand, never here: it is the machine's, not the page's.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { livingSite } from "./living-site.mjs";

const ORIGIN = "http://127.0.0.1:1"; // nothing answers there: every request is answered below
let site: Awaited<ReturnType<typeof livingSite>>;
test.beforeAll(async () => { site = await livingSite(); });

async function visitor(browser: Browser, width = 390, height = 844, more: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width, height }, hasTouch: true, isMobile: false, ...more });
  const page = await context.newPage(), asked: string[] = [];
  await context.route("**/*", async (route) => { asked.push(new URL(route.request().url()).pathname); await route.fulfill((await site(route.request().url())) as Parameters<typeof route.fulfill>[0]); });
  return { context, page, asked, open: (path = "/") => page.goto(ORIGIN + path) };
}
const front = (page: Page) => page.locator(".tour > li").evaluateAll((all) => all.findIndex((li) => { const r = li.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 4; }));
const slide = (page: Page, i: number) => page.locator(".tour").evaluate((t, k) => { t.scrollLeft = k * (t.firstElementChild as HTMLElement).offsetWidth; }, i);

test("from 320 px in the largest letters to 1,440, with 4, 7, 46 and 200 recipes, one heading and a long title: nothing goes sideways, no word leaves its place, the cook is not on the title", async ({ browser }) => {
  test.setTimeout(180_000);
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [820, 1180], [1440, 900]] as const) {
    const { context, page, open } = await visitor(browser, width, height);
    for (const query of ["n=4", "n=7&heads=1", "n=46", "n=200", "n=46&title=Le+carnet+made-up+de+tous+les+curieux+l%C3%A0", "n=46&theme=sauge&cards=ligne&hers", "n=46&cover="]) {
      for (const size of width === 320 ? ["normal", "tres-grand"] : ["normal", "grand"]) {
        const says = `${width} ${query} ${size}`;
        await open(`/?${query}&size=${size}`);
        const seen = await page.evaluate(() => {
          const box = (e: Element) => e.getBoundingClientRect(), range = document.createRange(), title = document.querySelector("#titre h1")!;
          range.selectNodeContents(title);
          const t = range.getBoundingClientRect(), { left, right } = box(document.querySelector(".titleline > .chat")!);
          const out = [...document.querySelectorAll(".tuile b, .tuile > span:not(.thumb), .page .ghead, .cat .rtitle, .nom, .voir, .suite summary")].filter((e) => e.checkVisibility()).filter((e) => {
            range.selectNodeContents(e);
            const words = range.getBoundingClientRect(), holds = box(e.closest(".tuile, .tour > li, .rrow, .cat, .tuiles")!);
            return words.width > 0 && (words.left < holds.left - 1 || words.right > holds.right + 1 || words.bottom > holds.bottom + 1);
          }).map((e) => e.textContent);
          return { sideways: document.documentElement.scrollWidth > innerWidth, out, under: t.right > left + 1 && t.left < right, box: box(document.getElementById("hfind")!).top >= t.bottom - 1 };
        });
        expect(seen, says).toEqual({ sideways: false, out: [], under: false, box: true });
      }
    }
    await context.close();
  }
});

test("the plates: six links in a list; a photo is asked for when it is about to show; the words are those of the dish in front, and its ground is its own", async ({ browser }) => {
  const { context, page, asked, open } = await visitor(browser);
  await open();
  const links = page.locator(".tour").getByRole("link");
  await expect(page.locator(".scene-v").getByRole("list")).toHaveCount(1);
  await expect(links).toHaveCount(6);
  await expect(links.first()).toHaveAccessibleName(new RegExp(`^${WORDS["fam.latest"]}\\s*Made-up dish 0\\s*${WORDS["fam.see"]}$`));
  await expect.poll(() => asked.filter((p) => p.startsWith("/photo/")).length).toBeGreaterThan(1);
  const dishes = await page.locator(".tour .vue > img").evaluateAll((all) => all.map((i) => (i as HTMLImageElement).dataset.p ?? null));
  expect(dishes.map((d) => d === null)).toEqual([true, true, false, false, false, false]);
  const shown = () => page.evaluate(() => ({ words: [...document.querySelectorAll(".mots")].map((m) => Number(getComputedStyle(m).opacity)), grounds: [...document.querySelectorAll(".fonds > i")].map((i) => Number(getComputedStyle(i).opacity)) }));
  expect(await shown()).toEqual({ words: [1, 0, 0, 0, 0, 0], grounds: [1, 0, 0, 0, 0, 0] });
  await slide(page, 3);
  await expect.poll(shown).toEqual({ words: [0, 0, 0, 1, 0, 0], grounds: [1, 1, 1, 1, 0, 0] });
  // A dish that is not sure stands upright, always; the next one shows its edge, and never lies on the one in front.
  const upright = await page.locator('.plat[data-t="0"] .vue').evaluateAll((all) => all.map((v) => (v as HTMLElement).style.transform));
  expect(upright.length).toBeGreaterThan(0);
  expect(upright.every((t) => t === "")).toBe(true);
  // Her place is kept for the way back.
  await expect.poll(() => page.evaluate(() => history.state?.rang)).toBe(3);
  await page.reload();
  await expect.poll(() => front(page)).toBe(3);
  await context.close();
});

/** For each plate, its name's contrast on the ground really behind it: the plate's own, or the last of the row's that is seen. */
const contrasts = (page: Page) => page.evaluate(() => {
  const light = (rgb: string) => { const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => { const c = Number(v) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * r! + .7152 * g! + .0722 * b!; };
  const under = getComputedStyle([...document.querySelectorAll(".fonds > i")].filter((i) => getComputedStyle(i).opacity === "1").at(-1)!).backgroundColor;
  return [...document.querySelectorAll(".tour > li")].map((li) => {
    const own = getComputedStyle(li).backgroundColor, [x, y] = [light(getComputedStyle(li.querySelector(".nom")!).color), light(own === "rgba(0, 0, 0, 0)" ? under : own)].sort((a, b) => b - a);
    return (x! + .05) / (y! + .05);
  });
});

test("its script never comes: the six photos are asked for all the same, each name reads on its ground, and a recipe's photo still opens whole", async ({ browser }) => {
  const { context, page, asked, open } = await visitor(browser);
  await context.route(/\/vivante-[^/]*\.js$/, (route) => route.abort());
  await open();
  const photos = page.locator(".tour .vue > img");
  await expect(photos).toHaveCount(6);
  for (let i = 0; i < 6; i++) {
    await slide(page, i);
    await expect(photos.nth(i)).toHaveAttribute("src", /^\/photo\/\d+-720\.jpg$/);
  }
  const addresses = await photos.evaluateAll((all) => all.map((im) => im.getAttribute("src")!));
  expect(new Set(addresses).size).toBe(6);
  await expect.poll(() => addresses.filter((a) => !asked.includes(a))).toEqual([]);
  await expect(page.locator(".scene-v.vit")).toHaveCount(0);
  expect(Math.min(...(await contrasts(page)))).toBeGreaterThanOrEqual(4.5);
  await open("/recette/made-up-0");
  const dish = page.locator(".haut .plat");
  await expect(page.locator(".hero.entiere")).toHaveCount(0);
  await dish.click();
  await expect(page.locator(".hero.entiere")).toHaveCount(1);
  await context.close();
});

test("scripts turned off: six photos, names that read, and a recipe's photo whole", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 390, 844, { javaScriptEnabled: false });
  await open();
  expect(await page.locator(".tour .vue > img").evaluateAll((all) => all.filter((i) => /^\/photo\/\d+-720\.jpg$/.test(i.getAttribute("src")!)).length)).toBe(6);
  expect(Math.min(...(await contrasts(page)))).toBeGreaterThanOrEqual(4.5);
  await open("/recette/made-up-0");
  expect(await cropped(page)).toBe(0); // never cropped with no way to see it whole
  await context.close();
});

test("its script comes late: the plate she has slid to meanwhile stays in front", async ({ browser }) => {
  const { context, page } = await visitor(browser);
  let come = () => {};
  const late = new Promise<void>((resolve) => { come = resolve; });
  await context.route(/\/vivante-[^/]*\.js$/, async (route) => { await late; await route.fallback(); });
  await page.goto(ORIGIN + "/", { waitUntil: "commit" });
  await expect(page.locator(".cat").last()).toBeAttached();
  await slide(page, 3);
  await expect.poll(() => front(page)).toBe(3);
  await expect(page.locator(".scene-v.vit")).toHaveCount(0);
  come();
  await expect(page.locator(".scene-v.vit")).toHaveCount(1);
  expect(await front(page)).toBe(3);
  await expect.poll(() => page.evaluate(() => history.state?.rang)).toBe(3);
  expect(Math.min(...(await contrasts(page)).slice(3, 4))).toBeGreaterThanOrEqual(4.5);
  await context.close();
});

test("a mouse and a keyboard: the two arrows say their name, turn the plates, stop at both ends and hand the focus over; from 700 px the newest stands in the middle", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 1440, 900, { hasTouch: false });
  await open();
  const back = page.getByRole("button", { name: WORDS["fam.plate.back"] }), next = page.getByRole("button", { name: WORDS["fam.plate.next"] });
  await expect(back).toBeVisible();
  expect(await front(page)).toBe(2);
  await expect(page.locator(".tour > li").nth(2)).toContainText(WORDS["fam.latest"]);
  await next.click();
  await expect.poll(() => front(page)).toBe(3);
  await next.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => front(page)).toBe(4);
  await page.keyboard.press("Enter");
  await expect.poll(() => front(page)).toBe(5);
  await expect(next).toBeDisabled();
  await expect(back).toBeFocused();
  // Tab goes through the six, each brought in front.
  await page.locator(".tour a").first().focus();
  await expect.poll(() => front(page)).toBe(0);
  await page.keyboard.press("Tab");
  await expect.poll(() => front(page)).toBe(1);
  await context.close();
});

test("a tile goes down to its heading; « Voir les … recettes » opens the others in place; the search finds what is folded, and the home comes back as it was", async ({ browser }) => {
  const { context, page, open } = await visitor(browser);
  await open();
  const steps = await page.evaluate(() => history.length);
  for (const heading of ["Entrées", "Plats", "Desserts"]) {
    await page.locator(".tuile", { hasText: heading }).click();
    await expect(page.locator(".cat .ghead", { hasText: heading })).toBeFocused();
  }
  expect(await page.evaluate(() => [history.length, location.hash])).toEqual([steps, ""]);
  await expect.poll(() => page.locator(".cat .ghead", { hasText: "Desserts" }).evaluate((h) => Math.round(h.getBoundingClientRect().top))).toBeLessThan(120);
  const plats = page.locator(".cat").filter({ has: page.locator(".ghead", { hasText: "Plats" }) }), rows = plats.locator(".rows > li");
  await expect(rows.nth(5)).toBeVisible();
  await expect(rows.nth(6)).toBeHidden();
  await plats.locator("summary").click();
  await expect(rows.nth(6)).toBeVisible();
  await expect(plats.locator("summary")).toBeHidden();
  await expect(rows.nth(6).locator("a")).toBeFocused();
  // The seventh recipe of a heading still folded is found by its ingredient.
  expect(await page.locator(".suite:not([open]) .rrow[data-ing*=zanzibar]").count()).toBe(1);
  await page.locator("#hfind-word").fill("zanzibar");
  await expect(page.locator("#hfind-list > li")).toHaveCount(1);
  for (const gone of [".scene-v", ".tuiles", ".cat >> nth=0"]) await expect(page.locator(gone)).toBeHidden();
  await page.locator("#hfind-clear").click();
  await expect(page.locator(".tuiles")).toBeVisible();
  await expect(page.locator(".scene-v")).toBeVisible();
  expect(await front(page)).toBe(0);
  // A word typed while the row is on its way: the cook does not stay leaning over the results.
  const lean = () => page.locator(".titleline").evaluate((t) => (t as HTMLElement).style.getPropertyValue("--lean"));
  await page.locator(".tour").evaluate((t) => { t.style.scrollSnapType = "none"; t.scrollLeft = .4 * (t.firstElementChild as HTMLElement).offsetWidth; });
  await expect.poll(lean).toBe("6deg");
  await page.locator("#hfind-word").fill("zanzibar");
  await expect(page.locator(".scene-v")).toBeHidden();
  await expect.poll(lean).toBe("0deg");
  await context.close();
});

const boxTop = (page: Page) => page.locator("#hfind").evaluate((b) => Math.round(b.getBoundingClientRect().top));
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));

test("typing never moves the box, and emptied, the home is where it was read; the box goes up with the page (e2e/same-home.spec.ts)", async ({ browser }) => {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    const { context, page, open } = await visitor(browser, width, height);
    await open();
    const field = page.locator("#hfind-word");
    for (const from of [0, 60, 110]) {
      await page.evaluate((y) => scrollTo(0, y), from);
      const was = await boxTop(page);
      await field.fill("zanzibar");
      await expect(page.locator("#hfind-list > li")).toBeVisible();
      await expect.poll(() => boxTop(page), `${width}, typed at ${from}`).toBe(was);
      await page.locator("#hfind-clear").click();
      await expect(page.locator(".tuiles")).toBeVisible();
      await expect.poll(() => scrolled(page), `${width}, emptied at ${from}`).toBe(from);
    }
    // Nothing found, then « Toutes les recettes »: the home from its beginning.
    const last = await boxTop(page);
    await field.fill("qqqqqqq");
    await expect(page.locator("#hfind-none")).toBeVisible();
    await expect.poll(() => boxTop(page)).toBe(last);
    await page.locator("#hfind-all").click();
    await expect.poll(() => scrolled(page)).toBe(0);
    // A tile's heading stops clear of the top of the window.
    await page.locator(".tuile", { hasText: "Desserts" }).click();
    await expect.poll(() => page.locator(".cat .ghead", { hasText: "Desserts" }).evaluate((h) => Math.round(h.getBoundingClientRect().top))).toBe(24);
    await context.close();
  }
});

test("hers on a phone: the box goes up with the page, as today", async ({ browser }) => {
  const { context, page, open } = await visitor(browser);
  await open("/?hers");
  await page.evaluate(() => scrollTo(0, 1500));
  expect(await boxTop(page)).toBeLessThan(0);
  await context.close();
});

test("the cook: paws on the box; down to his eyes as it is touched; his hat over the results; gone when nothing is found, and drawn beside the sentence", async ({ browser }) => {
  const { context, page, asked, open } = await visitor(browser);
  await open();
  const down = () => page.locator(".chat img").evaluate((i) => Math.round(100 * new DOMMatrix(getComputedStyle(i).transform).m42 / (i as HTMLElement).offsetHeight));
  const beside = () => page.locator("#hfind-none").evaluate((n) => getComputedStyle(n, "::after").content !== "none");
  expect(await down()).toBe(0);
  expect(await page.locator(".chat").evaluate((c) => getComputedStyle(c).pointerEvents)).toBe("none");
  await page.locator("#hfind-word").focus();
  await expect.poll(down).toBe(43);
  await page.locator("#hfind-word").fill("zanzibar");
  await expect.poll(down).toBe(74);
  await page.locator("#hfind-word").fill("qqqqqqq");
  await expect.poll(down).toBe(103);
  expect(await beside()).toBe(true);
  // The suggestions stand above a keyboard of 336 px.
  expect(await page.locator("#hfind-words").evaluate((w) => w.getBoundingClientRect().bottom)).toBeLessThan(844 - 336);
  await page.setViewportSize({ width: 375, height: 667 });
  expect(await beside()).toBe(false);
  // The title's three touches are what they were.
  await page.locator("#hfind-clear").click();
  await expect(page.locator(".scene-v")).toBeVisible();
  await page.evaluate(() => scrollTo(0, 0));
  for (let i = 0; i < 3; i++) await page.locator("#titre h1").click();
  await expect.poll(() => asked).toContain("/porte"); // this site of made-up pages serves no door: asking for it is enough
  await context.close();
});

test("the end of the home: he comes up as he is brought into view; « Revenir en haut » writes nothing in the address", async ({ browser }) => {
  const { context, page, asked, open } = await visitor(browser);
  await open();
  await expect(page.locator(".bout > span")).toHaveClass("bas");
  const steps = await page.evaluate(() => history.length);
  await page.locator(".bout").scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, 1e6));
  await expect(page.locator(".bout > span")).not.toHaveClass("bas");
  await expect.poll(() => page.locator(".bout img").evaluate((i) => [(i as HTMLImageElement).naturalWidth, Math.round(i.getBoundingClientRect().width)])).toEqual([540, 180]);
  expect(asked.filter((p) => /^\/vivante-chef-/.test(p))).toHaveLength(1);
  await page.getByRole("link", { name: WORDS["fam.top"] }).click();
  await expect.poll(() => scrolled(page)).toBe(0);
  expect(await page.evaluate(() => [history.length, location.hash])).toEqual([steps, ""]);
  await context.close();
});

test("back from a recipe opened in an unfolded list, the page loaded again: the list is open, and the row at the same height", async ({ browser }) => {
  const { context, page, open } = await visitor(browser);
  await open("/?n=200");
  const plats = page.locator(".cat").filter({ has: page.locator(".ghead", { hasText: "Plats" }) }), row = plats.locator(".rows > li").nth(19);
  await plats.locator("summary").click();
  await expect.poll(() => page.evaluate(() => history.state?.plis?.length)).toBe(1);
  await row.scrollIntoViewIfNeeded();
  const height = () => row.evaluate((li) => Math.round(li.getBoundingClientRect().top)), was = await height();
  await page.evaluate(() => { (window as unknown as { left: boolean }).left = true; });
  await row.locator("a").click();
  await page.waitForURL(/\/recette\//);
  await page.goBack();
  // Playwright's Chromium keeps no page aside for the way back: were this the page as it was left, nothing would be tested.
  expect(await page.evaluate(() => "left" in window)).toBe(false);
  await expect(page.locator(".suite[open]")).toHaveCount(1);
  await expect.poll(height).toBe(was);
  // Opened by the page and not by her: the focus is left alone.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await context.close();
});

test("motion reduced: the row slides, nothing rolls, tips or leans; the next plate still shows its edge", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 390, 844, { reducedMotion: "reduce" });
  await open();
  await expect.poll(() => page.locator(".plat").nth(1).evaluate((p) => innerWidth - p.getBoundingClientRect().left)).toBeGreaterThanOrEqual(30);
  await slide(page, .4);
  await page.waitForTimeout(100);
  // A plate has its place from side to side, and nothing else.
  expect(await page.locator(".plat").evaluateAll((all) => all.filter((p) => !/^translate\(-?[\d.]+px\)$/.test((p as HTMLElement).style.transform)).length)).toBe(0);
  expect(await page.evaluate(() => ({ moved: [...document.querySelectorAll<HTMLElement>(".plat > i, .vue")].filter((e) => e.style.transform).length, lean: getComputedStyle(document.querySelector(".chat img")!).transform }))).toEqual({ moved: 0, lean: "matrix(1, 0, 0, 1, 0, 0)" });
  await context.close();
});

test("on paper: the title, the newest dish and every recipe, none folded; no tile, no arrow, no colour behind the words", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 820, 1180);
  await open();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  const paper = await page.evaluate(() => {
    const seen = (s: string) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).length;
    return { dishes: seen(".tour > li"), newest: document.querySelector(".tour > .une")!.checkVisibility(), tiles: seen(".tuile"), arrows: seen(".go"), buttons: seen(".voir, .suite > summary"), recipes: seen(".cat .rows > li"), ground: getComputedStyle(document.querySelector(".cat")!, "::before").content };
  });
  expect(paper).toEqual({ dishes: 1, newest: true, tiles: 0, arrows: 0, buttons: 0, recipes: 46, ground: "none" });
  await page.evaluate(() => dispatchEvent(new Event("afterprint")));
  await page.emulateMedia({ media: "screen" });
  await expect(page.locator(".suite[open]")).toHaveCount(0);
  await context.close();
});

/** How much of the first photo its window hides, at the top of a recipe: 0, all of it is seen. */
const cropped = (page: Page) => page.locator(".haut .vue").evaluate((v) => {
  const w = v.getBoundingClientRect(), i = v.querySelector("img")!.getBoundingClientRect();
  return Math.round(100 * (1 - (w.width * w.height) / (i.width * i.height)));
});
/** What the page looks like at a place: the ground of its bar, whether its coloured part is held, anything sideways. */
const state = (page: Page) => page.evaluate(() => {
  const b = getComputedStyle(document.querySelector("header.bar")!), root = document.documentElement;
  return { bar: b.backgroundColor, held: getComputedStyle(document.querySelector(".haut")!).position === "fixed", sideways: root.scrollWidth - root.clientWidth };
});

test("a recipe's page: its dish through its window; touched, or by a key, the whole photo as wide as the text, then the dish again; not sure, a paper page: whole, and no button; no photo: its name alone", async ({ browser }) => {
  const { context, page, open } = await visitor(browser);
  for (const slug of [0, 1]) {
    await open(`/recette/made-up-${slug}`);
    const dish = page.locator(".haut .plat"), text = await page.locator(".haut h1").evaluate((h) => h.getBoundingClientRect().width);
    const small = (await dish.boundingBox())!;
    expect(small.width).toBeLessThanOrEqual(356.5);
    expect(small.height).toBeLessThanOrEqual(312.5);
    expect(Math.abs(small.x + small.width / 2 - 195), "in the middle").toBeLessThan(1);
    expect(await cropped(page)).toBeGreaterThan(30);
    await expect(dish).toHaveAccessibleName(WORDS["card.photo.dish"]);
    await expect(dish).toHaveAttribute("aria-expanded", "false");
    await dish.click();
    await expect(dish).toHaveAttribute("aria-expanded", "true");
    expect(await cropped(page)).toBe(0);
    expect((await dish.boundingBox())!.width).toBeCloseTo(text, 0);
    await dish.press("Enter");
    await expect(dish).toHaveAttribute("aria-expanded", "false");
    expect(await dish.boundingBox()).toEqual(small);
  }
  for (const [slug, photos] of [[2, 1], [8, 1], [7, 0]] as const) {
    await open(`/recette/made-up-${slug}`);
    await expect(page.locator(".haut img")).toHaveCount(photos);
    await expect(page.locator(".haut [role=button]")).toHaveCount(slug === 8 ? 1 : 0); // a page of paper opens over the screen: the next test
    if (photos) expect(await cropped(page)).toBe(0);
    await expect(page.locator(".haut h1")).toBeVisible();
  }
  await context.close();
});

test("a page of paper: touched, over the whole screen, whole; touched again, nearer, the word under the finger still there; « Fermer », the ground or Escape, and the recipe where it was", async ({ browser }) => {
  for (const [width, height, size] of [[320, 568, "tres-grand"], [390, 844, ""], [820, 1180, ""], [1280, 800, ""]] as const) {
    const { context, page, asked, open } = await visitor(browser, width, height), says = `${width}`;
    const over = page.locator("dialog.feuilles"), large = over.locator("img");
    const inside = (i: number) => large.nth(i).evaluate((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });

    // Alone and first, in the heading.
    await open(`/recette/made-up-8?size=${size}`);
    const first = page.getByRole("button", { name: WORDS["card.photo.paper"] });
    await first.click();
    await expect(over, says).toBeVisible();
    await expect(large).toHaveCount(1);
    expect(await inside(0), says).toBe(true);
    expect(await over.evaluate((d) => { const r = d.getBoundingClientRect(); return [r.left, r.top, r.right - innerWidth, r.bottom - innerHeight].every((v) => Math.abs(v) < 1); }), says).toBe(true);
    await page.keyboard.press("Escape");
    await expect(over).toHaveCount(0);
    await first.press("Enter");
    await expect(over).toBeVisible();
    await over.getByRole("button", { name: WORDS["todo.close"] }).click();
    await expect(over).toHaveCount(0);
    await expect(first).toBeFocused();

    // After a dish: in its place, after her story.
    await open(`/recette/made-up-41?size=${size}`);
    const mine = page.locator(".autres > img.paper");
    await mine.nth(0).scrollIntoViewIfNeeded();
    const address = page.url(), at = await page.evaluate(() => scrollY);
    await mine.nth(0).click();
    await expect(large).toHaveCount(2); // both pages, one under another
    expect(await inside(0), says).toBe(true);
    expect(await large.nth(0).evaluate((n) => n.getBoundingClientRect().bottom) <= await large.nth(1).evaluate((n) => n.getBoundingClientRect().top)).toBe(true);
    expect(asked.some((p) => p === `/photo/${String(541).padStart(32, "0")}.jpg`), "the large photo").toBe(true);

    // Nearer, and the touched point stays under the finger; then back.
    const box = (await large.nth(0).boundingBox())!, x = box.x + box.width * .5, y = box.y + box.height * .5;
    const point = () => large.nth(0).evaluate((n, [px, py]) => { const r = n.getBoundingClientRect(); return [(px! - r.left) / r.width, (py! - r.top) / r.height]; }, [x, y]);
    const was = await point();
    await page.mouse.click(x, y);
    const near = (await large.nth(0).boundingBox())!, now = await point();
    expect(near.width / box.width, says).toBeCloseTo(2.2, 1);
    expect(Math.abs(now[0]! - was[0]!) < .02 && Math.abs(now[1]! - was[1]!) < .02, `${says}: ${now} for ${was}`).toBe(true);
    await expect(over.getByRole("button", { name: WORDS["todo.close"] })).toBeInViewport({ ratio: 1 });
    await page.mouse.click(x, y);
    expect((await large.nth(0).boundingBox())!.width).toBeCloseTo(box.width, 0);

    // The dark ground closes; the recipe has not moved, and its address is the same.
    await page.mouse.click(4, 4);
    await expect(over).toHaveCount(0);
    expect([page.url(), await page.evaluate(() => scrollY)], says).toEqual([address, at]);

    // The second page, touched in its place after her story, is the one in view.
    await mine.nth(1).click();
    await expect(large).toHaveCount(2);
    expect(await inside(1), says).toBe(true);
    await context.close();
  }
});

test("a page of paper with scripts turned off: the photos whole, and nothing that looks like a button", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 390, 844, { javaScriptEnabled: false });
  await open("/recette/made-up-41");
  await expect(page.locator("img.paper")).toHaveCount(2);
  await expect(page.locator("img.paper[role]")).toHaveCount(0);
  await context.close();
});

test("a recipe's bar has the ground's colour, then is the cream bar of today once the dish has gone up, with its two parts or without; the four looks", async ({ browser }) => {
  const { context, page, open } = await visitor(browser);
  for (const [address, ground] of [["0", "rgb(181, 51, 31)"], ["7", "rgb(240, 170, 160)"], ["0?theme=sauge", "rgb(219, 228, 214)"], ["0?theme=gris&hers=1", "rgb(228, 228, 224)"]] as const) {
    await open(`/recette/made-up-${address}`);
    const cream = await page.evaluate(() => getComputedStyle(document.querySelector(".page")!).backgroundColor);
    expect((await state(page)).bar, address).toBe(ground);
    await page.evaluate(() => { document.querySelector<HTMLElement>(".page")!.style.paddingBottom = "900px"; scrollTo(0, 420); });
    await expect.poll(async () => (await state(page)).bar, address).toBe(cream);
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(async () => (await state(page)).bar, address).toBe(ground);
  }
  await context.close();
});

test("a recipe from 320 px in the largest letters to 1,440: nothing sideways, no word cut; from 1,100 px the coloured part is held at the left, and goes up with the page in a window too low for it", async ({ browser }) => {
  for (const [w, h, size, held] of [[320, 568, "tres-grand", false], [375, 667, "grand", false], [820, 1180, "", false], [1100, 800, "", true], [1194, 834, "", true], [1280, 800, "", true], [1440, 900, "tres-grand", true], [1440, 380, "", false]] as const) {
    const { context, page, open } = await visitor(browser, w, h);
    for (const slug of [0, 1, 7, 8]) for (const hers of ["", "&hers=1"]) {
      await open(`/recette/made-up-${slug}?size=${size}${hers}`);
      const name = `${w} × ${h}, ${slug}${hers}`, now = await state(page);
      expect(now.sideways, name).toBe(0);
      if (w < 1100 || slug < 7) expect(now.held, name).toBe(held);
      const parts = await page.evaluate(() => ["h1", ".haut .facts", ".head-in", ".lines", ".steps"].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.right, r.width, r.top]; }));
      for (const [left, right] of parts) { expect(left, name).toBeGreaterThanOrEqual(-.5); expect(right, name).toBeLessThanOrEqual(w + .5); }
      if (w >= 1100) {
        const [, , , lines, steps] = parts;
        if (size) expect(steps![3], name).toBeGreaterThan(lines![3]!);
        else for (const part of [lines, steps]) expect(part![2], name).toBeGreaterThanOrEqual(320);
        const bar = (await page.locator("header.bar").boundingBox())!;
        expect(bar.width < w / 2, name).toBe(now.held);
      }
    }
    await context.close();
  }
});

/** « Bon appétit ! » on one line, its « ! » never alone under it, at 320 px too. */
const oneLine = (page: Page) => page.locator(".bout > p").first().evaluate((n) => { const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size === 1 && r.getBoundingClientRect().height < 1.8 * parseFloat(getComputedStyle(n).fontSize); });

test("« Bon appétit ! » at the foot of the home and of a recipe is on one line, from 320 px (v2.190)", async ({ browser }) => {
  for (const w of [320, 360, 390]) {
    const { context, page, open } = await visitor(browser, w, 700);
    for (const path of ["/", "/recette/made-up-0"]) { await open(path); expect(await oneLine(page), `${w}, ${path}`).toBe(true); }
    await context.close();
  }
});

test("« Je l'ai faite » at 320, 375, 390 and 1,100 px in the three text sizes: the button, the question, a touch that failed and the thanks are whole, nothing sideways; « Partager » and « Bon appétit ! » as they are without it", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [w, h] of [[320, 568], [375, 667], [390, 844], [1100, 800]] as const) for (const size of ["normal", "grand", "tres-grand"]) {
    const says = `${w} ${size}`, { context, page, open } = await visitor(browser, w, h);
    const foot = () => page.evaluate(() => {
      const end = document.querySelector(".bout")!, box = (e: Element) => e.getBoundingClientRect(), hold = box(end), range = document.createRange();
      const all = [...end.querySelectorAll<HTMLElement>(".act, .backrow, p:not(.acts)")].filter((e) => e.checkVisibility() && e.textContent), rects = all.map(box);
      const cut = all.filter((e, i) => { range.selectNodeContents(e); const t = range.getBoundingClientRect(), b = rects[i]!; return b.left < hold.left - .5 || b.right > Math.min(hold.right, innerWidth) + .5 || t.left < b.left - .5 || t.right > b.right + .5 || (e.matches("button, a") && (t.top < b.top || t.bottom > b.bottom || b.height < 48)); });
      const over = rects.flatMap((a, i) => rects.slice(i + 1).filter((b) => a.right > b.left + .5 && b.right > a.left + .5 && a.bottom > b.top + .5 && b.bottom > a.top + .5));
      const place = (s: string) => { const b = box(end.querySelector(s)!); return [b.width, b.height, b.top - hold.top, b.left + b.width / 2].map(Math.round); };
      return { bad: { cut: cut.map((e) => e.textContent), over: over.length, sideways: document.documentElement.scrollWidth > innerWidth }, word: place("p"), share: place("#partager"), words: all.map((e) => e.textContent) };
    });
    const whole = { cut: [], over: 0, sideways: false }, press = (id: "fam.cooked" | "cooked.yes" | "cooked.no") => page.getByRole("button", { name: WORDS[id], exact: true }).click();
    await context.route("**/faite-*.js", (r) => r.abort());
    await open(`/recette/made-up-0?size=${size}`);
    await expect(page.locator("#partager")).toBeVisible();
    const before = await foot();
    expect([before.bad, before.words.includes(WORDS["fam.cooked"])], says).toEqual([whole, false]);
    await context.unroute("**/faite-*.js");
    await open(`/recette/made-up-0?size=${size}`);
    await expect(page.getByRole("button", { name: WORDS["fam.cooked"], exact: true })).toBeVisible();
    const same = async (what: string) => {
      const now = await foot();
      expect(now.bad, `${says}, ${what}`).toEqual(whole);
      expect(now.word, `${says}, ${what}`).toEqual(before.word);
      // On a wide window the two buttons share a line: « Partager » keeps its size and its line, not its middle.
      expect(now.share.slice(0, w < 1100 ? 4 : 3), `${says}, ${what}`).toEqual(before.share.slice(0, w < 1100 ? 4 : 3));
    };
    await same("the button");
    await press("fam.cooked");
    await same("the question");
    await context.route("**/faite", (r) => r.abort());
    await press("cooked.yes");
    await expect(page.getByText(WORDS["avis.failed"])).toBeVisible();
    await same("a failure");
    await context.unroute("**/faite");
    await press("cooked.yes");
    await expect(page.locator(".bout .acts")).toContainText(WORDS["cooked.thanks"]);
    await same("the thanks");
    await context.close();
  }
});

test("a recipe's end: the orange to the foot of the page, beside the coloured part from 1,100 px; its buttons 48 px at least, one over another nowhere; no script, no « Partager » and no « Je l'ai faite », which her phone never has; its question, its two answers and its thanks are whole there too; a recipe with no ingredients, with no steps", async ({ browser }) => {
  for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [1100, 800], [1280, 800], [1440, 900]] as const) for (const javaScriptEnabled of [true, false]) {
    const { context, page, open } = await visitor(browser, w, h, { javaScriptEnabled });
    for (const slug of [0, 7, 198, 199]) for (const hers of ["", "&hers=1"]) {
      await open(`/recette/made-up-${slug}?size=${w === 320 ? "tres-grand" : ""}${hers}`);
      const name = `${w}, ${slug}${hers}, ${javaScriptEnabled ? "" : "no "}script`, share = page.locator("#partager");
      if (javaScriptEnabled) await expect(share, name).toBeVisible(); else await expect(share, name).toBeHidden();
      await expect(page.locator(".bout > p").first()).toHaveText(WORDS["fam.end"]);
      const boxes = await Promise.all((await page.locator(".bout :is(.act, .backrow)").all()).map((b) => b.boundingBox())), seen = boxes.flatMap((b) => b ?? []);
      expect(seen, name).toHaveLength(1 + Number(javaScriptEnabled) * (hers ? 1 : 2) + 2 * Number(!!hers)); // hers: to ask, to correct; a visitor's: « Je l'ai faite »
      const end = (await page.locator(".bout").boundingBox())!, full = (await page.locator("html").boundingBox())!, part = (await page.locator(".haut").boundingBox())!;
      for (const [i, b] of seen.entries()) {
        expect(b.height, name).toBeGreaterThanOrEqual(48);
        expect(b.x, name).toBeGreaterThanOrEqual(end.x - .5);
        expect(b.x + b.width, name).toBeLessThanOrEqual(end.x + end.width + .5);
        for (const o of seen.slice(i + 1)) expect(b.x + b.width <= o.x || o.x + o.width <= b.x || b.y + b.height <= o.y || o.y + o.height <= b.y, name).toBe(true);
      }
      if (w < 1100) expect(Math.abs(end.y + end.height - full.y - full.height), name).toBeLessThan(1.5);
      else expect(end.x, name).toBeGreaterThanOrEqual(part.x + part.width);
      if (!javaScriptEnabled || hers || slug) continue;
      // « Je l'ai faite »: the question and its answers take the button's place, whole, one over another nowhere; then the thanks.
      await page.getByRole("button", { name: WORDS["fam.cooked"], exact: true }).click();
      await expect(page.locator(".cooked > p").first()).toHaveText(WORDS["cooked.ask"]);
      const [under, shown] = [(await page.locator(".bout").boundingBox())!, await Promise.all((await page.locator(".bout :is(.act, .backrow, .cooked > p:first-child)").all()).map(async (b) => (await b.boundingBox())!))];
      expect(shown, name).toHaveLength(5); // « Partager », the question, « Oui, lui dire », « Non », the way back
      for (const [i, b] of shown.entries()) {
        expect([b.x >= under.x - .5, b.x + b.width <= under.x + under.width + .5, i === 1 || b.height >= 48], `${name}, asked`).toEqual([true, true, true]);
        for (const o of shown.slice(i + 1)) expect(b.x + b.width <= o.x || o.x + o.width <= b.x || b.y + b.height <= o.y || o.y + o.height <= b.y, `${name}, asked`).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}, asked`).toBe(true);
      await page.getByRole("button", { name: WORDS["cooked.yes"], exact: true }).click();
      await expect(page.locator(".bout .acts"), name).toContainText(WORDS["cooked.thanks"]);
      await expect(page.locator(".cooked"), name).toHaveCount(0);
    }
    await context.close();
  }
});

test("a recipe on paper is today's: one photo whole, no colour, none of the others", async ({ browser }) => {
  const { context, page, open } = await visitor(browser, 820, 1180);
  await open("/recette/made-up-1");
  await page.emulateMedia({ media: "print" });
  const paper = await page.evaluate(() => {
    const i = document.querySelector<HTMLElement>(".haut img")!, r = i.getBoundingClientRect(), s = getComputedStyle(document.querySelector(".haut")!);
    return { shape: (r.width / r.height).toFixed(2), corners: getComputedStyle(i).borderRadius, others: document.querySelector(".autres")!.checkVisibility(), end: document.querySelector(".bout")!.checkVisibility(), ground: s.borderImageSource, held: s.position };
  });
  expect(paper).toEqual({ shape: "1.33", corners: "0px", others: false, end: false, ground: "none", held: "static" });
  await context.close();
});

test("a plate travels to its recipe and back: the plate in front, a dish of a list; not one at the edge, nor a photo opened whole; back, the third plate is in front before anything is drawn", async ({ browser }) => {
  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    const { context, page, open } = await visitor(browser, w, h);
    await page.addInitScript(() => {
      // The plate in front is read at the event itself, before anything is drawn; the names a task later, the page's own listener having run.
      const front = () => [...document.querySelectorAll(".tour > li")].find((l) => { const r = l.getBoundingClientRect(); return Math.abs(r.left + r.right - innerWidth) < 4; })?.querySelector("a")?.getAttribute("href") ?? "";
      const tell = (at: string, way: boolean, plate: string) => {
        const named = [...document.querySelectorAll<HTMLElement>("[style*=view-transition-name]")].map((n) => n.classList[0]);
        sessionStorage.setItem("seen", JSON.stringify([...JSON.parse(sessionStorage.getItem("seen") || "[]"), [at, way, named.join(), plate]]));
      };
      const way = (e: Event) => !!(e as Event & { viewTransition?: unknown }).viewTransition;
      addEventListener("DOMContentLoaded", () => addEventListener("pageswap", (e) => tell("leaves", way(e), front())));
      addEventListener("pagereveal", (e) => { const [is, plate] = [way(e), front()]; setTimeout(() => tell("arrives", is, plate)); });
    });
    const seen = () => page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem("seen") || "[]"); sessionStorage.removeItem("seen"); return s as [string, boolean, string, string][]; });
    const still = async () => { await page.waitForLoadState(); await expect(page.locator("[style*=view-transition-name]")).toHaveCount(0); await page.waitForTimeout(350); };
    await open();
    const third = page.locator(".tour > li a").nth(w > 699 ? 4 : 2), path = (await third.getAttribute("href"))!;
    await slide(page, w > 699 ? 4 : 2);
    await page.waitForTimeout(500);
    await expect.poll(() => third.locator("img").evaluate((i) => (i as HTMLImageElement).naturalWidth > 1)).toBe(true);
    await seen();
    await third.click();
    await page.waitForURL(/recette/);
    await still();
    expect((await seen()).map((s) => s.slice(0, 3)), `${w}, going`).toEqual([["leaves", true, "plat"], ["arrives", true, "plat"]]);
    await page.goBack();
    await still();
    expect((await seen()).map((s) => s.slice(0, 3)), `${w}, coming back`).toEqual([["leaves", true, "plat"], ["arrives", true, "plat"]]);
    await page.reload(); // the same entry of the tab, its page drawn anew: the row is in place before the first drawing
    await still();
    expect((await seen()).at(-1)![3]).toBe(path);
    await third.click();
    await page.waitForURL(/recette/);
    await still();
    await page.locator(".haut .plat").click();
    if (await page.locator(".hero.entiere").count()) { await seen(); await page.goBack(); await still(); expect((await seen()).map((s) => s[2]), `${w}, opened whole`).toEqual(["", ""]); }
    await open();
    const row = page.locator(".cat .rrow:has(.thumb.dish)").nth(3);
    await row.scrollIntoViewIfNeeded();
    await expect.poll(() => row.locator("img").evaluate((i) => (i as HTMLImageElement).naturalWidth > 1)).toBe(true);
    await page.waitForTimeout(500);
    await seen();
    await row.click();
    await page.waitForURL(/recette/);
    await still();
    expect((await seen()).map((s) => s[2]), `${w}, from a list`).toEqual(["thumb", "plat"]);
    await page.goBack();
    await still();
    expect((await seen()).map((s) => s[2]), `${w}, back to it`).toEqual(["plat", "thumb"]);
    if (w > 699) {
      await open();
      await page.waitForTimeout(500);
      await seen();
      await page.locator(".tour > li a").nth(3).click();
      await page.waitForURL(/recette/);
      await still();
      expect((await seen()).map((s) => s[2]), "one at the edge").toEqual(["", ""]);
    }
    await context.close();
  }
});
