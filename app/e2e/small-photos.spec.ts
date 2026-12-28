// The small copies of the photos in a browser (design/decisions.md): her thread and a draft put back
// draw the small one; a touch on it opens the large one, never a broken picture; the home of more than three recipes
// asks for small ones alone, a photo tile for the large one only where it is wide; what the home weighs with them
// and without, printed; and a recipe's page: the 1,200 px copy on a phone, the large one in a wide window,
// the small one under the first photo until it is there. The copies are made by Wrangler's local Images binding. Everything is made up.
// Chromium at a phone's size: not a phone.

import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
function sql(command: string): any[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}
const newId = () => crypto.randomUUID().replace(/-/g, "");

/** A made-up JPEG drawn by the browser: two colours, `n` making each its own file. */
async function madeUpJpeg(page: Page, width: number, height: number, n: number): Promise<Buffer> {
  const base64 = await page.evaluate(async ([w, h, k]) => {
    const canvas = document.createElement("canvas");
    canvas.width = w!;
    canvas.height = h!;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#3c3";
    g.fillRect(0, 0, w!, h!);
    g.fillStyle = "#c33";
    g.fillRect(0, 0, 40 + k! * 40, h! / 2);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9));
    let text = "";
    for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
    return btoa(text);
  }, [width, height, n]);
  return Buffer.from(base64, "base64");
}

let sent = 0;
/**
 * A message of hers with one photo of 1,600 × 1,200, answered; her page opened again: the photo as drawn in her thread.
 * Answered, never left waiting: a turn takes the four oldest messages that wait, so with these left behind the last
 * test's first turn would take them, and not the message its scripted save is for.
 */
async function inHerThread(page: Page) {
  await page.goto(ME);
  const headers = { origin: new URL(page.url()).origin, "content-type": "application/json" };
  const [messageId, photoId] = [newId(), newId()];
  const put = await page.request.put(`${ME}api/photo/${photoId}`, { headers: { ...headers, "content-type": "image/jpeg", "x-message-id": messageId }, data: await madeUpJpeg(page, 1600, 1200, ++sent) });
  expect(put.status()).toBe(200);
  await script([body([{ type: "text", text: `A made-up reply ${messageId}.` }], "end_turn")]);
  await page.request.post(`${ME}api/message`, { headers, data: { id: messageId, text: `made-up words with photo ${sent}`, photo_ids: [photoId] } });
  await page.reload();
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${messageId}.` })).toHaveCount(1, { timeout: 25_000 });
  const img = page.locator(`#thread img[src*="${photoId}"]`);
  await expect.poll(() => size(img)).toEqual([720, 540]);
  return { photoId, img };
}
const size = (img: ReturnType<Page["locator"]>) => img.evaluate((i) => ((i as HTMLImageElement).complete ? [(i as HTMLImageElement).naturalWidth, (i as HTMLImageElement).naturalHeight] : null));

test("her thread draws the small copy; a touch opens the large one at its own size, and « Fermer » gives her thread back", async ({ page }) => {
  const { photoId, img } = await inHerThread(page);
  expect(new URL((await img.getAttribute("src"))!, page.url()).pathname).toBe(`${ME}photo/${photoId}/720`);
  await img.click();
  const big = page.locator("#viewer img");
  await expect(big).toBeVisible();
  await expect.poll(() => size(big)).toEqual([1600, 1200]);
  await page.locator("#viewer").getByRole("button", { name: WORDS["todo.close"] }).click();
  await expect(page.locator("#viewer")).toHaveCount(0);
  await expect.poll(() => size(img)).toEqual([720, 540]);
});

test("the large one slow to come: on a phone the small one stands in its place, at the same size on the screen, until it is there", async ({ page }) => {
  const { photoId, img } = await inHerThread(page);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`**/cuisine/photo/${photoId}`, async (route) => { await held; await route.continue(); });
  await img.click();
  const big = page.locator("#viewer img");
  await expect.poll(() => size(big)).toEqual([720, 540]);
  const box = () => big.evaluate((i) => { const r = i.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
  const before = await box();
  release();
  await expect.poll(() => size(big)).toEqual([1600, 1200]);
  expect(await box()).toEqual(before);
});

for (const [where, viewport] of [["a phone", { width: 393, height: 852 }], ["an iPad", { width: 834, height: 1112 }]] as const) {
  test(`the large one never comes, on ${where}'s screen: the viewer shows the small one, never a broken picture`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { photoId, img } = await inHerThread(page);
    let asked = 0;
    await page.route(`**/cuisine/photo/${photoId}`, async (route) => { asked += 1; await route.fulfill({ status: 500, contentType: "text/plain", body: "made up" }); });
    await img.click();
    const big = page.locator("#viewer img");
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect.poll(() => size(big)).toEqual([720, 540]);
    await expect(big).toBeVisible();
    // What every page does to a photo that did not come (page/touch.mjs) is undone once the small one is there.
    await expect.poll(() => big.evaluate((i) => getComputedStyle(i).paddingTop)).toBe("0px");
    await page.locator("#viewer").getByRole("button", { name: WORDS["todo.close"] }).click();
  });
}

test("a draft put back: its photo in the tray is the small copy", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 1600, 1200, ++sent) });
  await expect(page.locator("#tray .ring")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("#send")).toBeEnabled();
  await page.reload();
  const tile = page.locator("#tray .tile img");
  await expect(tile).toHaveCount(1);
  await expect(tile).toHaveAttribute("src", /\/cuisine\/photo\/[0-9a-f]{32}\/720$/);
  await expect.poll(() => size(tile)).toEqual([720, 540]);
});

/** One made-up recipe with a photo, saved by the stand-in for the model and published by her tap. */
async function publish(page: Page, title: string, file: string) {
  await page.setInputFiles("#photo", new URL(`./showcase-photos/${file}`, import.meta.url).pathname);
  await expect(page.locator("#tray .ring")).toHaveCount(0, { timeout: 30_000 });
  const photo = sql("SELECT id FROM photo WHERE original = 0 ORDER BY rowid DESC LIMIT 1")[0].id as string;
  const input = { recipe_id: null, title, category: "Plats", serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: null, tip: null, story: null, photos: [{ id: photo, kind: "plat" }], later: null, remove: [] };
  await script([body([{ type: "tool_use", id: "toolu_photos", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]);
  await page.fill("#text", `made-up: ${title}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click({ timeout: 10_000 });
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  return photo;
}
/** The whole page seen, so that every lazy picture is asked for; then every picture has come, but those of the row not slid to yet (`data-p`, page/home-row.mjs). */
async function seenWhole(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y <= document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((done) => setTimeout(done, 60)); }
  });
  await expect.poll(() => page.evaluate(() => [...document.images].filter((i) => !i.dataset.p).every((i) => i.complete && i.naturalWidth > 0)), { timeout: 30_000 }).toBe(true);
}

test("the home: past three recipes every row asks for the small copy and none for the large one, sharp at three dots for one — its weight with them and without, printed; in photo tiles, the large one only where a tile is wide", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const run = Date.now();
  const FILES = readdirSync(new URL("./showcase-photos/", import.meta.url)).filter((f) => f.endsWith(".jpg")).sort().slice(-4);
  expect(FILES).toHaveLength(4);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const mine: string[] = [];
  for (const [i, file] of FILES.entries()) mine.push(await publish(page, `Made-up photo ${run} number ${i}`, file));
  const base = new URL("/", page.url()).href;

  /** The home on a new phone or tablet of that width, nothing kept from before: the photos asked for, and each drawn one's width and address. */
  const home = async (width: number, height: number, deviceScaleFactor: number) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor });
    const visitor = await context.newPage();
    const asked: string[] = [];
    visitor.on("request", (r) => { const path = new URL(r.url()).pathname; if (path.startsWith("/photo/")) asked.push(path); });
    await visitor.goto(base);
    await seenWhole(visitor);
    // A drawing is no photo: it has one file, and no small copy.
    const drawn = await visitor.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".rows img:not(.dessin)")].map((i) => ({ width: i.getBoundingClientRect().width, src: new URL(i.currentSrc).pathname, paper: !!i.closest(".paper") })));
    // The big picture of the home, her newest dish: always the large one, and the one photo here that is no row's. The row of recipes stands there when the site has two photos or more: large ones too, those not asked for yet held in data-p.
    const big = await visitor.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".cover img")].map((i) => new URL(i.dataset.p ?? i.currentSrc, location.href).pathname));
    await context.close();
    return { asked: [...new Set(asked)].filter((path) => !big.includes(path)), drawn, big };
  };

  // What the site draws before this test's look: put back at the end, for the tests after this one.
  const kept = (sql("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1")[0]?.look ?? null) as string | null;
  const looks: string[] = [];
  const keep = (cardStyle: string) => {
    const look = newId();
    sql(`INSERT INTO look (id, home, card_style, proposed_by) VALUES ('${look}', 'classique', '${cardStyle}', 'agent')`);
    sql(`INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '${JSON.stringify({ look })}')`);
    looks.push(look);
  };
  try {
    keep("ligne");
    const lines = await home(393, 852, 3);
    expect(lines.big.length).toBeGreaterThanOrEqual(1);
    for (const path of lines.big) expect(path).toMatch(/^\/photo\/[0-9a-f]{32}\.jpg$/);
    expect(lines.drawn.length).toBeGreaterThan(3);
    expect(lines.asked.filter((path) => !/^\/photo\/[0-9a-f]{32}-720\.jpg$/.test(path))).toEqual([]);
    for (const id of mine) expect(lines.asked).toContain(`/photo/${id}-720.jpg`);
    for (const d of lines.drawn) expect(d.width * 3).toBeLessThanOrEqual(720);
    let [small, large] = [0, 0];
    for (const path of lines.asked) {
      small += (await (await page.request.get(path)).body()).byteLength;
      large += (await (await page.request.get(path.replace("-720.jpg", ".jpg"))).body()).byteLength;
    }
    const said = `the photos of the home's list, its big picture apart, ${lines.asked.length} of them: ${Math.round(small / 1024)} KB, where they were ${Math.round(large / 1024)} KB`;
    console.log(said);
    test.info().annotations.push({ type: "weight", description: said });
    expect(small).toBeLessThan(large / 2);

    keep("photo");
    for (const [width, height, dots] of [[393, 852, 3], [600, 900, 2], [834, 1112, 2], [1280, 900, 2]] as const) {
      const { drawn, big } = await home(width, height, dots), tiles = drawn.filter((d) => !d.paper);
      // A photo the row at the top has already brought large: the browser may draw that one again, and asks for nothing.
      const small = (src: string) => src.endsWith("-720.jpg") || big.includes(src);
      expect(tiles.length).toBeGreaterThan(3);
      // Never an enlarged picture: a tile drawn from the small one is 240 px wide at most (three dots for one).
      for (const t of tiles) expect(`${width}: ${Math.round(t.width)} px, ${(t.width > 240 ? t.src.endsWith("-720.jpg") : small(t.src)) ? "small" : "large"}`).toBe(`${width}: ${Math.round(t.width)} px, ${t.width > 240 ? "large" : "small"}`);
    }
  } finally {
    if (looks.length) sql(`INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '${JSON.stringify({ look: kept, undoes: looks.at(-1) })}')`);
  }
});

test("a recipe's page: on a phone the 1,200 px copy and never the large one, the small copy in its place until it is there; in a wide window at two dots for one, the large one — its weight before and after, printed", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // The heaviest of the made-up ones: a true photo's detail, so that the weights mean something.
  const id = await publish(page, `Made-up middle ${Date.now()}`, "tarte-tatin-1.jpg");
  const slug = sql(`SELECT slug FROM recipe WHERE slug IS NOT NULL ORDER BY rowid DESC LIMIT 1`)[0].slug as string;
  const url = new URL(`/recette/${slug}`, page.url()).href;
  const open = async (width: number, height: number, deviceScaleFactor: number, held?: Promise<void>) => {
    // `screen` too: a wide window on the suite's small phone would be read first at the phone's width.
    const context = await browser.newContext({ viewport: { width, height }, screen: { width, height }, deviceScaleFactor }), visitor = await context.newPage(), asked: string[] = [];
    visitor.on("request", (r) => { const path = new URL(r.url()).pathname; if (path.startsWith("/photo/")) asked.push(path); });
    if (held) await visitor.route(/\/photo\/[0-9a-f]{32}-1200\.jpg$/, async (route) => { await held; await route.continue(); });
    await visitor.goto(url, { waitUntil: held ? "domcontentloaded" : "load" });
    return { asked, visitor, img: visitor.locator(".hero img"), done: () => context.close() };
  };

  for (const [width, height, dots] of [[320, 568, 2], [393, 852, 3], [430, 932, 3]] as const) {
    const phone = await open(width, height, dots);
    await expect.poll(() => phone.img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    expect([width, [...new Set(phone.asked)].sort()]).toEqual([width, [`/photo/${id}-1200.jpg`, `/photo/${id}-720.jpg`]]);
    await phone.done();
  }
  const wide = await open(1280, 900, 2);
  await expect.poll(() => wide.asked).toContain(`/photo/${id}.jpg`);
  expect(wide.asked).not.toContain(`/photo/${id}-1200.jpg`);
  await wide.done();

  // The 1,200 px copy held back: its place shows the small one, and nothing moves when it comes.
  let release = () => {};
  const slow = await open(393, 852, 3, new Promise<void>((done) => { release = done; }));
  const box = () => slow.img.evaluate((i) => { const r = i.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
  await expect.poll(() => slow.asked).toContain(`/photo/${id}-720.jpg`);
  const waiting = await box();
  expect(waiting[3]).toBeGreaterThan(200);
  expect(await slow.img.evaluate((i: HTMLImageElement) => [i.naturalWidth, getComputedStyle(i).backgroundSize])).toEqual([0, "cover"]);
  await slow.visitor.waitForTimeout(300);
  await test.info().attach("waiting", { body: await slow.visitor.screenshot({ path: process.env.TARI_E2E_WAITING }), contentType: "image/png" });
  release();
  await expect.poll(() => slow.img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  expect(await box()).toEqual(waiting);
  await slow.done();

  const weight = async (path: string) => (await (await page.request.get(path)).body()).byteLength;
  const [before, after, ground, text] = [await weight(`/photo/${id}.jpg`), await weight(`/photo/${id}-1200.jpg`), await weight(`/photo/${id}-720.jpg`), await weight(url)];
  const kb = (n: number) => Math.round(n / 1024);
  const said = `a recipe's page of one photo on a phone, its text ${kb(text)} KB: photo ${kb(before)} KB before, ${kb(after)} KB after, and ${kb(ground)} KB for its ground, held already by a phone that comes from the home`;
  console.log(said);
  test.info().annotations.push({ type: "weight", description: said });
  expect(after + ground).toBeLessThan(before);
});
