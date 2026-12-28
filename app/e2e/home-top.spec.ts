// The top of the readers' home (design/decisions.md, its gate): the band and the cook, the row of
// recipes, the time on a large photo, the zoom under a mouse, read on the page as served. Which five a day shows, the
// next day's five, the chosen recipe, « aucune » and every example of the time are test/home-row.test.ts's: the
// browser cannot move the Worker's date. Everything is made up. Chromium at a phone's size: not a phone — env(safe-area-inset-top) is stood in for in the served stylesheet.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/", SHOTS = process.env.TARI_KEEP_SHOT;
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });

/** One recipe with a photo of its dish, saved by the stand-in for the model and published by her tap. */
async function publish(page: Page, title: string, colour: string) {
  const png = await page.evaluate((c) => { const k = document.createElement("canvas"); k.width = 1200; k.height = 900; const g = k.getContext("2d")!; g.fillStyle = c; g.fillRect(0, 0, 1200, 900); return k.toDataURL("image/png").split(",")[1]!; }, colour);
  const sent = page.waitForResponse((r) => /\/api\/photo\/[^/]+$/.test(new URL(r.url()).pathname) && r.request().method() === "PUT" && r.ok(), { timeout: 25_000 });
  await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const photo = new URL((await sent).url()).pathname.split("/").at(-1)!;
  const input = { recipe_id: null, title, category: "Plats", serves: null, time: "1 h 30", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: [{ id: photo, kind: "plat" }], later: null, remove: [] };
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_top", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]) });
  await page.fill("#text", `made-up: ${title}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click({ timeout: 10_000 });
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
}

/** Six recipes with photos, once for the file: the row then has its newest and five others. */
test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext(), page = await context.newPage();
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const run = String(Date.now()).slice(-6);
  for (const [i, colour] of ["#b5651d", "#2f6b3a", "#8a2b3d", "#c9a227", "#33567a", "#6b4a2f"].entries()) await publish(page, `Made-up top ${run} ${i}`, colour);
  await context.close();
});

/** Someone of the readers: no sign-in, a phone held. */
async function visitor(browser: Browser, more: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 393, height: 852 }, hasTouch: true, ...more });
  return { context, page: await context.newPage() };
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
const rowPhotos = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".rangee img")].map((i) => new URL(i.dataset.p ?? i.getAttribute("src")!, location.href).pathname));

test("one, three, four and 45 recipes at four widths and three text sizes: nothing sideways, the title touched and not the cook, the row's name in sight alone, the list at the same height under a name of one line or two", async ({ browser }) => {
  test.setTimeout(240_000);
  const { context, page } = await visitor(browser);
  for (const n of [1, 3, 4, 45]) {
    await page.goto("/");
    await page.evaluate((count) => {
      const cat = document.querySelector(".cat")!, li = cat.querySelector("li")!;
      for (const other of [...document.querySelectorAll(".cat")].slice(1)) other.remove();
      cat.querySelector(".rows")!.replaceChildren(...Array.from({ length: count }, () => li.cloneNode(true)));
      if (count < 4) document.querySelector(".hfind")?.remove();
    }, n);
    for (const [width, height] of [[320, 568], [390, 844], [820, 1180], [1440, 900]] as const) for (const size of ["normal", "grand", "tres-grand"]) {
      await page.setViewportSize({ width, height });
      await sized(page, size);
      const at = `${n} recipes, ${width}, ${size}`;
      expect(await sideways(page), at).toBe(false);
      expect(await page.evaluate(() => {
        const h1 = document.querySelector("#titre h1")!.getBoundingClientRect(), line = document.querySelector("#titre")!, c = getComputedStyle(line, "::after"), r = line.getBoundingClientRect();
        const cat = { left: c.left === "auto" ? r.right - parseFloat(c.right) - parseFloat(c.width) : r.left + parseFloat(c.left), top: r.bottom - parseFloat(c.bottom) - parseFloat(c.height) };
        const words = document.createRange(); words.selectNodeContents(document.querySelector("#titre h1")!);
        const clear = [...words.getClientRects()].every((w) => w.right <= cat.left + 1 || w.bottom <= cat.top);
        return [document.elementFromPoint(h1.left + 20, h1.top + h1.height / 2)?.closest("#titre h1") !== null, clear, c.pointerEvents];
      }), at).toEqual([true, true, "none"]);
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".rangee .cap")].filter((cap) => Number(getComputedStyle(cap).opacity) > 0).length), { message: at }).toBe(1);
      const heights = await page.evaluate(() => ["A", "A made-up name long enough to need two lines in its card"].map((name) => {
        for (const t of document.querySelectorAll(".rangee .cvtitle")) t.textContent = name;
        return Math.round(document.querySelector(".cat")!.getBoundingClientRect().top + scrollY);
      }));
      expect(heights[1], at).toBe(heights[0]);
      if (SHOTS && size === "normal" && n === 45) await page.screenshot({ path: `${SHOTS}/top-${width}.png` });
    }
  }
  await context.close();
});

test("opening asks the first photos of the row and no more; a finger slides to the end, which holds; a finger going down moves the page; a tap opens the recipe in sight; three taps on the title lead on", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await visitor(browser);
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/photo/")) asked.push(new URL(r.url()).pathname); });
  // The page given in one piece: cut in two by the network, a browser may ask for a photo before the row's script has run.
  await page.route((url) => url.pathname === "/", async (route) => { const response = await route.fetch(); await route.fulfill({ response, body: await response.text() }); });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const photos = await rowPhotos(page);
  expect(photos.length).toBe(6);
  expect(asked.filter((path) => photos.slice(2).includes(path))).toEqual([]);
  expect(asked).toContain(photos[0]);

  const cdp = await context.newCDPSession(page), track = page.locator(".rangee .piste");
  const swipe = async (xDistance: number, yDistance: number) => {
    const b = (await track.boundingBox())!;
    await cdp.send("Input.synthesizeScrollGesture", { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + 60), xDistance, yDistance, gestureSourceType: "touch" });
  };
  await swipe(0, -200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await page.evaluate(() => scrollTo(0, 0));
  const inSight = () => page.evaluate(() => [...document.querySelectorAll(".rangee .carte")].findIndex((c) => c.classList.contains("on")));
  for (let n = 1; n <= 5; n++) {
    await swipe(-200, 0);
    await expect.poll(inSight, { message: `slide ${n}` }).toBe(n);
  }
  await swipe(-200, 0);
  await page.waitForTimeout(600);
  expect(await inSight()).toBe(5);
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".rangee img")].at(-1)!.naturalWidth)).toBeGreaterThan(1);
  const last = page.locator(".rangee .carte.on"), href = (await last.getAttribute("href"))!;
  await last.tap();
  await expect(page).toHaveURL(new RegExp(`${href}(#.*)?$`));

  await page.goto("/");
  const title = (await page.locator("#titre h1").boundingBox())!;
  for (let n = 0; n < 3; n++) await page.touchscreen.tap(title.x + 30, title.y + title.height / 2);
  await expect(page).toHaveURL(/\/(porte|cuisine\/)/);
  await context.close();
});

test("a strip of 59 px at the top: the cook's hat whole under it; printed: the title and the lists, no band, cook, box or arrows; the search still finds with the band", async ({ browser }) => {
  const { context, page } = await visitor(browser, { viewport: { width: 390, height: 844 } });
  await page.route("**/*.css", async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replaceAll("env(safe-area-inset-top)", "59px") }); });
  await page.goto("/");
  expect(await page.evaluate(() => { const line = document.querySelector("#titre")!, c = getComputedStyle(line, "::after"), r = line.getBoundingClientRect(); return [Math.round(r.top) <= 0, r.bottom - parseFloat(c.bottom) - parseFloat(c.height) >= 59, c.backgroundImage.includes("/mascot/cook-")]; })).toEqual([true, true, true]);
  expect(await page.locator('meta[name="theme-color"]').getAttribute("content")).toBe("#f7cb85");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/top-strip.png` });

  await page.getByRole("searchbox", { name: WORDS["fam.find.name"] }).fill("made-up top");
  await expect(page.locator("#hfind-list li").first()).toBeVisible();
  await expect(page.locator(".rangee")).toBeHidden();
  // A word typed, the box not yet stuck: the title's words are drawn above the half band, and are the thing touched there.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => {
    const h1 = document.querySelector("#titre h1")!, t = h1.getBoundingClientRect();
    return [document.elementFromPoint(t.left + 20, t.top + t.height / 2)?.closest("#titre h1") !== null, getComputedStyle(h1).position, getComputedStyle(h1).zIndex];
  })).toEqual([true, "relative", "2"]);
  await page.locator("#hfind-clear").click();
  await expect(page.locator(".rangee")).toBeVisible();

  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => [getComputedStyle(document.querySelector("#titre")!, "::after").content, getComputedStyle(document.querySelector("#titre")!).borderImageSource, getComputedStyle(document.querySelector(".hfind")!).display])).toEqual(["none", "none", "none"]);
  for (const arrow of await page.locator(".rangee .go").all()) await expect(arrow).toBeHidden();
  await expect(page.locator("#titre h1")).toBeVisible();
  await expect(page.locator(".cat").first()).toBeVisible();
  await context.close();
});

test("without the script the row still slides and every card says its name", async ({ browser }) => {
  const { context, page } = await visitor(browser, { javaScriptEnabled: false });
  await page.goto("/");
  expect(await page.evaluate(() => { const t = document.querySelector(".rangee .piste")!; t.scrollLeft = t.scrollWidth; return [t.scrollLeft > 0, [...document.querySelectorAll(".rangee .cap")].every((c) => getComputedStyle(c).opacity === "1"), [...document.querySelectorAll<HTMLImageElement>(".rangee img")].every((i) => i.getAttribute("src")!.startsWith("/photo/"))]; })).toEqual([true, true, true]);
  await context.close();
});

test("under a mouse, on a signed-in phone too: the photo grows in its frame, the frame does not move by a pixel, the name takes the colour; the arrows move the row; motion reduced, the colour alone", async ({ browser }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    // No touch: a mouse (the signed-in state of the tests is kept — her own page).
    const context = await browser.newContext({ viewport: { width: 1280, height: 852 }, hasTouch: false, isMobile: false, deviceScaleFactor: 1, reducedMotion });
    const page = await context.newPage();
    await page.goto("/");
    const card = page.locator(".rangee .carte.on");
    const read = () => card.evaluate((c) => { const r = c.querySelector(".ph")!.getBoundingClientRect(), i = document.createElement("i"); i.style.color = "var(--link)"; document.body.append(i); const link = getComputedStyle(i).color; i.remove(); return { frame: [r.x, r.y, r.width, r.height], photo: getComputedStyle(c.querySelector("img")!).transform, coloured: getComputedStyle(c.querySelector(".cvtitle")!).color === link }; });
    const still = await read();
    await card.locator(".ph").hover();
    await expect.poll(async () => (await read()).photo, { message: reducedMotion }).toBe(reducedMotion === "reduce" ? "none" : "matrix(1.04, 0, 0, 1.04, 0, 0)");
    const over = await read();
    expect([over.frame, over.coloured, still.coloured], reducedMotion).toEqual([still.frame, true, false]);
    await expect(page.locator(".rangee .go.prev")).toBeHidden();
    await page.locator(".rangee .go.next").click();
    await expect(page.locator(".rangee .carte").nth(1)).toHaveClass(/\bon\b/);
    await expect(page.locator(".rangee .go.prev")).toBeVisible();
    await context.close();
  }
});

test("at 820 px the cook holds the box's edge: he does not stand past its end", async ({ browser }) => {
  const { context, page } = await visitor(browser, { viewport: { width: 820, height: 1180 } });
  await page.goto("/");
  await expect(page.locator("#hfind")).toBeVisible();
  expect(await page.evaluate(() => {
    const line = document.querySelector("#titre")!, c = getComputedStyle(line, "::after"), box = document.querySelector(".hfind-box")!.getBoundingClientRect();
    return line.getBoundingClientRect().right - parseFloat(c.right) - box.right;
  })).toBeLessThanOrEqual(1);
  await context.close();
});
