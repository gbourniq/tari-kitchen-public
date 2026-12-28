// Her box in Chromium at a phone's size (design/architecture.md §6, « Her photos, from choosing to stored »,
// « Until "stored", her page keeps it »; design/look.md, « The box — choosing and sending photos », « The box with its
// own microphone »). Desktop Chromium only: an iPhone's menu, keyboard and service are T6, T7, T11.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WELCOME_BEFORE, WELCOME_WITH_MIC, WORDS } from "../src/words.ts";
import { CHAT, STUB, plain, whole } from "./fixtures.mjs";

const ME = "/cuisine/";

const reply = (text: string) => ({
  body: {
    id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  },
});
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const stub = async (): Promise<{ sent: unknown[]; left: number }> => (await fetch(`${STUB}/__stub/sent`)).json();

/** A made-up JPEG drawn by the browser itself: a plain rectangle. */
async function madeUpJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(async ([w, h]) => {
    const canvas = document.createElement("canvas");
    canvas.width = w!;
    canvas.height = h!;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#3c3";
    g.fillRect(0, 0, w!, h!);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9));
    let text = "";
    for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
    return btoa(text);
  }, [width, height]);
  return Buffer.from(base64, "base64");
}
const photo = async (page: Page, n: number) => ({ name: `made-up-${n}.jpg`, mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 300 + n, 200) });
const events = (page: Page) => {
  const seen: { kind: string; data: Record<string, unknown> }[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/event")) seen.push(JSON.parse(r.postData() ?? "{}")); });
  return seen;
};
/** The phone locked, or opened again. */
const shown = (page: Page, state: "hidden" | "visible") => page.evaluate((s) => { Object.defineProperty(document, "visibilityState", { value: s, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, state);

test("a photo starts its way when chosen: a tile at once with its ring, the arrow waiting; then the tile is the photo sent, and « × » takes it away", async ({ page }) => {
  await script([reply("A made-up reply to the photo.")]);
  await page.goto(ME);
  const seen = events(page);
  await expect(page.locator("#send")).toBeDisabled(); // nothing to send: the arrow is quiet
  await expect(page.locator("#tray")).toBeHidden();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/photo/*", async (route) => { await held; await route.continue(); });
  await page.setInputFiles("#photo", [await photo(page, 1), await photo(page, 2)]);
  await expect(page.locator("#tray .tile")).toHaveCount(2);
  await expect(page.locator("#tray .tile.going .ring")).toHaveCount(2);
  await expect(page.locator("#tray .ring").first()).toHaveAttribute("aria-label", WORDS["photo.sending"]);
  await expect(page.locator("#send")).toBeDisabled(); // while a ring turns, the arrow waits
  await page.fill("#text", "made-up words");
  await expect(page.locator("#send")).toBeDisabled();
  release();
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#send")).toBeEnabled();
  await expect(page.locator("#send")).toHaveClass(/ready/);
  // The tile shows the redrawn photo, the one that was sent.
  await expect.poll(() => seen.filter((e) => e.kind === "photo").map((e) => e.data.stored)).toEqual(["photo", "photo"]);
  await expect(page.locator("#tray .unpick").first()).toHaveAttribute("aria-label", WORDS["photo.remove"]);
  // (the look's expert) The cross that takes a chosen photo away is 48 px to touch, both ways, on each tile.
  expect(await page.locator("#tray .unpick").evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.width) >= 48 && Math.round(r.height) >= 48; }))).toEqual([true, true]);
  const gone = seen.find((e) => e.kind === "photo")!.data.photo;
  await page.locator("#tray .unpick").first().click();
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect.poll(() => seen.filter((e) => e.kind === "photo retirée").map((e) => e.data)).toEqual([{ photo: gone, state: "stored" }]);
  // Taken away, it is not in her message; the other one is.
  const posted = page.waitForRequest((r) => r.url().endsWith("/api/message"));
  await page.fill("#text", "");
  await page.click("#send");
  const ids = JSON.parse((await posted).postData()!).photo_ids as string[];
  expect(ids).toHaveLength(1);
  expect(ids).not.toContain(gone);
  await expect(page.locator("#tray")).toBeHidden();
  // A photo alone is a message: her photo in the thread with no bubble around it, the waiting line for a photo, a reply.
  await expect(page.locator("#thread li.elle").last().locator(".me.shot1 img")).toHaveCount(1);
  await expect(page.locator("#thread li.elle").last().locator(".said")).toHaveCount(0);
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to the photo.");
  await expect(page.locator("#wait")).toBeHidden();
});

test("above her box: a photo on its way says so after a second, and « C'est prêt… » the moment it has arrived; words get it six seconds after the last letter, from twenty words with « Les fautes, je m'en occupe… »; it goes at a letter, and with her message (v2.168 A)", async ({ page }) => {
  test.setTimeout(90_000);
  await script([reply("A made-up reply to what was ready.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const note = page.locator("#note");
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/photo/*", async (route) => { await held; await route.continue(); });
  await page.setInputFiles("#photo", await photo(page, 3));
  await expect(note).toHaveText(WORDS["photo.coming"]);
  await expect(page.locator("#send")).toBeDisabled();
  release();
  await expect(page.locator("#send")).toBeEnabled();
  await expect(note).toHaveText(WORDS["box.ready"], { timeout: 1000 });
  await page.locator("#tray .unpick").click(); // nothing is ready any more
  await expect(note).toBeHidden();

  const nineteen = Array.from({ length: 19 }, (_, i) => `mot${i}`).join(" ");
  await page.fill("#text", nineteen);
  await page.waitForTimeout(4500);
  await expect(note).toBeHidden(); // not at once: she may be speaking still
  await expect(note).toHaveText(WORDS["box.ready"], { timeout: 3000 });
  await page.locator("#text").press("End");
  await page.locator("#text").pressSequentially("s");
  await expect(note).toBeHidden({ timeout: 1000 });
  await expect(note).toHaveText(WORDS["box.ready"], { timeout: 8000 });
  await page.fill("#text", `${nineteen} encore`);
  await expect(note).toHaveText(WORDS["box.ready.long"], { timeout: 8000 });
  await page.click("#send");
  await expect(note).toBeHidden();
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to what was ready.");
});

test("« Je lis ton message… » only once her message has arrived: on its way it is « pas encore envoyé » alone, and the two never stand together (v2.168)", async ({ page }) => {
  await script([{ ...reply("A made-up reply after a slow road."), delayMs: 4000 }]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  let arrives = () => {}, read = () => {};
  const onItsWay = new Promise<void>((done) => { arrives = done; }), readHeld = new Promise<void>((done) => { read = done; });
  await page.route("**/api/message", async (route) => { await onItsWay; await route.continue(); });
  await page.route("**/api/thread*", async (route) => { await readHeld; await route.continue(); });
  await page.fill("#text", "made-up words on a slow road");
  await page.click("#send");
  // On its way: the dots alone, and after a second « pas encore envoyé » — never a flash of it.
  await expect(page.locator("#wait")).toHaveCount(1);
  await expect(page.locator("#wait .wait-words")).toHaveCount(0);
  expect(await page.locator("#thread li.elle .unsent").isVisible()).toBe(false);
  await expect(page.locator("#thread li.elle .unsent")).toBeVisible();
  await expect(page.locator("#thread li.elle .unsent")).toHaveText(WORDS["msg.unsent"]);
  arrives();
  // Stored, though no read of her thread shows it yet: her bubble says it no more, and the waiting comes.
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  await expect(page.locator("#thread li.elle").last()).toContainText("made-up words on a slow road");
  await expect(page.locator("#wait .wait-words")).toHaveText(WORDS["wait.words"]);
  read();
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply after a slow road.", { timeout: 20_000 });
});

test("five photos at once and no more: the sixth is not taken, one line says so, and « Photo » goes pale", async ({ page }) => {
  await script([]);
  await page.goto(ME);
  const files = [];
  for (let i = 0; i < 7; i++) files.push(await photo(page, 10 + i));
  await page.setInputFiles("#photo", files);
  await expect(page.locator("#tray .tile")).toHaveCount(5);
  await expect(page.locator("#note")).toHaveText(WORDS["photo.max"]);
  await expect(page.locator("#photo-btn")).toHaveClass(/full/);
  await expect(page.locator("#photo")).toBeDisabled();
  await page.locator("#tray .unpick").last().click();
  await expect(page.locator("#photo-btn")).not.toHaveClass(/full/);
  await expect(page.locator("#note")).toBeHidden();
  for (let i = 0; i < 4; i++) await page.locator("#tray .unpick").first().click(); // leave nothing waiting for the next test
});

test("a photo the site cannot take now keeps its ring and says so, and the outage is told: one `erreur` row with its reason; when it passes, it is stored", async ({ page }) => {
  await page.goto(ME);
  const seen = events(page);
  let down = true;
  await page.route("**/api/photo/*", (route) => (down ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"made up"}' }) : route.continue()));
  await page.setInputFiles("#photo", await photo(page, 31));
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline.photo"]);
  await expect(page.locator("#tray .tile.going .ring")).toHaveCount(1);
  await expect(page.locator("#tray .tile.dead")).toHaveCount(0);
  const told = () => seen.filter((e) => e.kind === "erreur");
  await expect.poll(() => told().length).toBe(1);
  expect(told()[0]!.data).toMatchObject({ message: "photo: photo 503", photo: expect.stringMatching(/^[0-9a-f]{32}$/), tries: 1, redrawn: true, why: ["way 0"] });
  // It goes again on its own: the second failure is told, the third is not (the 1st, 2nd, 4th, 8th…).
  const again = () => page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await again();
  await expect.poll(() => told().map((e) => e.data.tries)).toEqual([1, 2]);
  const third = page.waitForResponse((r) => r.url().includes("/api/photo/") && r.status() === 503);
  await again();
  await third;
  await page.waitForTimeout(300);
  expect(told().map((e) => e.data.tries)).toEqual([1, 2]);
  down = false;
  await again();
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveText(WORDS["box.ready"]);
  await expect.poll(() => seen.filter((e) => e.kind === "photo").map((e) => e.data.stored)).toEqual(["photo"]);
  await page.locator("#tray .unpick").first().click();
});

test("a photo that failed once keeps « reste sur cette page » through a read that works; it goes when the photo arrives, is refused, or is taken away", async ({ page }) => {
  let status = 503;
  await page.route("**/api/photo/*", (route) => (status === 200 ? route.continue() : route.fulfill({ status, contentType: "application/json", body: '{"error":"made up"}' })));
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const note = page.locator("#note");
  const failsThenReads = async (n: number) => {
    status = 503;
    await page.setInputFiles("#photo", await photo(page, n));
    await expect(note).toHaveText(WORDS["err.offline.photo"]);
    // Her return reads her thread, which works, and tries the photo again, which is held: only the read can touch the line.
    const thread = page.waitForResponse((res) => res.url().includes("/api/thread") && res.ok());
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/photo/*", async (route) => { await held; await route.fallback(); }, { times: 1 });
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
    await (await thread).finished();
    await page.waitForTimeout(300); // the page has read the answer
    await expect(note).toHaveText(WORDS["err.offline.photo"]);
    return release;
  };
  const arrives = await failsThenReads(51);
  status = 200;
  arrives();
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(note).toHaveText(WORDS["box.ready"]);
  await page.locator("#tray .unpick").click();
  await expect(note).toBeHidden();
  const refused = await failsThenReads(52);
  status = 413;
  refused();
  await expect(note).toHaveText(WORDS["err.photo.kind"]);
  await page.locator("#tray .unpick").click();
  await expect(note).toBeHidden();
  const away = await failsThenReads(53);
  await page.locator("#tray .unpick").click();
  await expect(note).toBeHidden();
  away();
});

test("a photo that does not arrive holds her words back: after a minute, and only with words in the box, she is told the way out; its « × », and they go; one that arrives gives the next its own minute (v2.172 A)", async ({ page }) => {
  await script([reply("A made-up reply to the words alone.")]);
  await page.clock.install();
  let down = true;
  await page.route("**/api/photo/*", (route) => (down ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"made up"}' }) : route.continue()));
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const note = page.locator("#note"), usual = WORDS["err.offline.photo"], out = WORDS["photo.stuck"];
  await page.setInputFiles("#photo", await photo(page, 71));
  await expect(note).toHaveText(usual);
  await page.clock.runFor(70_000);
  await expect(note).toHaveText(usual); // no words wait: nothing to let go for
  await page.fill("#text", "made-up words that wait");
  await expect(note).toHaveText(out);
  await page.fill("#text", "");
  await expect(note).toHaveText(usual);
  // It arrives after all: the line goes, nothing is lost; the next that fails starts a minute of its own.
  await page.fill("#text", "made-up words that wait");
  await expect(note).toHaveText(out);
  down = false;
  await page.clock.runFor(21_000);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(note).not.toHaveText(out);
  await expect(page.locator("#send")).toBeEnabled();
  down = true;
  await page.setInputFiles("#photo", await photo(page, 72));
  await expect(note).toHaveText(usual);
  await page.clock.runFor(40_000);
  await expect(note).toHaveText(usual);
  await page.clock.runFor(25_000);
  await expect(note).toHaveText(out);
  await expect(page.locator("#send")).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Both taken away by their crosses: her words leave alone.
  await page.locator("#tray .unpick").last().click();
  await expect(note).not.toHaveText(out);
  await page.locator("#tray .unpick").first().click();
  await expect(page.locator("#send")).toBeEnabled();
  await page.click("#send");
  await expect(page.locator("#thread li.elle").last()).toContainText("made-up words that wait");
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("two photos and the first does not get through: the second arrives all the same, so the one ring left says which to take away; its « × », and her words leave with the other", async ({ page }) => {
  await script([reply("A made-up reply to the photo that arrived.")]);
  await page.clock.install();
  let stuck = "";
  await page.route("**/api/photo/*", (route) => {
    stuck ||= route.request().url();
    return route.request().url() === stuck ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"made up"}' }) : route.continue();
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const note = page.locator("#note"), tiles = page.locator("#tray .tile");
  await page.fill("#text", "made-up words beside two photos");
  await page.setInputFiles("#photo", [await photo(page, 81), await photo(page, 82)]);
  await expect(tiles).toHaveCount(2);
  await expect(tiles.last()).not.toHaveClass(/going/);
  await expect(tiles.first()).toHaveClass(/going/);
  await expect(note).toHaveText(WORDS["err.offline.photo"]); // the one that arrived does not take the other's line away
  await expect(page.locator("#send")).toBeDisabled();
  await expect.poll(async () => { await page.clock.runFor(21_000); return note.textContent(); }).toBe(WORDS["photo.stuck"]);
  await expect(page.locator("#tray .ring")).toHaveCount(1);
  await page.locator("#tray .tile.going .unpick").click();
  await expect(note).not.toHaveText(WORDS["photo.stuck"]);
  const posted = page.waitForRequest((r) => r.url().endsWith("/api/message"));
  await page.click("#send");
  const ids = JSON.parse((await posted).postData()!).photo_ids as string[];
  expect(ids).toHaveLength(1);
  expect(stuck).not.toContain(ids[0]!);
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("two minutes with the phone locked are no minute of failures: at her return the photo has its usual line while it is tried again; a minute before her eyes, and she is told the way out", async ({ page }) => {
  await page.clock.install();
  let tries = 0, release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/photo/*", async (route) => {
    if (++tries === 1) return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"made up"}' });
    await held;
    return route.continue();
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const note = page.locator("#note");
  await page.fill("#text", "made-up words beside a photo");
  await page.setInputFiles("#photo", await photo(page, 83));
  await expect(note).toHaveText(WORDS["err.offline.photo"]);
  await shown(page, "hidden");
  await page.clock.fastForward(120_000);
  await shown(page, "visible");
  await expect.poll(() => tries).toBe(2);
  await expect(note).toHaveText(WORDS["err.offline.photo"]);
  await page.clock.runFor(35_000);
  await expect(note).toHaveText(WORDS["err.offline.photo"]);
  await page.clock.runFor(30_000);
  await expect(note).toHaveText(WORDS["photo.stuck"]);
  release();
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#send")).toBeEnabled();
});

test("a photo taken away while its upload hangs: the next one does not wait for it; the first still arrives, and is in no message", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  let hung = "", release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/photo/*", async (route) => {
    hung ||= route.request().url();
    if (route.request().url() === hung) await held;
    await route.continue();
  });
  await page.setInputFiles("#photo", await photo(page, 84));
  await expect.poll(() => hung).not.toBe("");
  await page.locator("#tray .unpick").click();
  await page.setInputFiles("#photo", await photo(page, 85));
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#send")).toBeEnabled();
  const late = page.waitForResponse((r) => r.url() === hung);
  release();
  expect((await late).ok()).toBe(true);
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#send")).toBeEnabled();
});

test("her page does not open: the line promises to send nothing while nothing of hers waits; a message, or a photo on its way, has its own line, and « × » gives back the right one", async ({ page }) => {
  const run = Math.random().toString(36).slice(2, 8), words = `made-up words on a page not open ${run}`, note = page.locator("#note");
  await script([reply(`A made-up reply ${run}.`)]);
  let down = true;
  for (const path of ["**/api/thread*", "**/api/message", "**/api/photo/*"]) await page.route(path, (route) => (down ? route.abort("connectionfailed") : route.continue()));
  const photoAndAway = async (n: number, then: string) => {
    await page.setInputFiles("#photo", await photo(page, n));
    await expect(note).toHaveText(WORDS["err.offline.photo"]);
    await page.locator("#tray .unpick").click();
    await expect(note).toHaveText(then);
  };
  await page.goto(ME);
  await expect(note).toHaveText(WORDS["err.offline.open"]);
  await photoAndAway(61, WORDS["err.offline.open"]);
  await page.fill("#text", words);
  await expect(note).toHaveText(WORDS["err.offline.open"]); // not sent yet: nothing waits
  await page.click("#send");
  await expect(note).toHaveText(WORDS["err.offline"]);
  await photoAndAway(62, WORDS["err.offline"]);
  // Opened again, still with no connection: her message waits from the last time, and the line is about it.
  const failed = page.waitForEvent("requestfailed", (req) => req.url().includes("/api/thread"));
  await page.reload();
  await failed;
  await expect(note).toHaveText(WORDS["err.offline"]);
  down = false;
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await expect(note).toBeHidden();
});

test("a photo that has not arrived when the page is closed: the line keeps her on the page; at the return her words are there and one line says to put it back, at that opening alone, until she adds a photo or sends", async ({ page }) => {
  test.setTimeout(60_000);
  const run = Math.random().toString(36).slice(2, 8), words = `made-up words beside a photo ${run}`, note = page.locator("#note");
  await script([reply(`A made-up reply ${run}.`)]);
  let down = true;
  await page.route("**/api/photo/*", (route) => (down ? route.abort("connectionfailed") : route.continue()));
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const closedTooSoon = async (n: number) => {
    await page.setInputFiles("#photo", await photo(page, n));
    await expect(note).toHaveText(WORDS["err.offline.photo"]);
    await page.reload();
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(note).toHaveText(WORDS["photo.lost"]);
    await expect(page.locator("#tray li")).toHaveCount(0);
  };
  // Taken away with « × »: nothing is said any more, now or at the next opening.
  await page.setInputFiles("#photo", await photo(page, 41));
  await expect(note).toHaveText(WORDS["err.offline.photo"]);
  await page.locator("#tray .unpick").click();
  await expect(note).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("cuisine.draft"))).toBeNull();
  // A photo alone, then a photo beside her words: they come back as she left them, and it is said at one opening.
  await closedTooSoon(42);
  await page.fill("#text", words);
  await expect(note).toHaveText(WORDS["photo.lost"]); // what she types changes nothing to it
  // She puts it back and it arrives: the line is gone for good, also once nothing else stands above the box.
  down = false;
  await page.setInputFiles("#photo", await photo(page, 45));
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(note).toHaveText(WORDS["box.ready"]);
  await page.locator("#tray .unpick").click();
  await expect(note).toHaveText(WORDS["box.ready"]); // her words are there, ready too
  down = true;
  // Closed too soon again: said at that opening; at the next one her words alone are there, and nothing is said.
  await closedTooSoon(46);
  const owed = () => page.evaluate(() => JSON.parse(localStorage.getItem("cuisine.draft") || "{}").owed);
  await expect.poll(owed).toBeUndefined();
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  await expect(page.locator("#text")).toHaveValue(words);
  await expect(note).toBeHidden();
  // An opening that fails has not said it: it is kept for the next.
  await page.setInputFiles("#photo", await photo(page, 47));
  await expect(note).toHaveText(WORDS["err.offline.photo"]);
  await page.route("**/api/thread*", (route) => route.abort("connectionfailed"));
  await page.reload();
  await expect(note).toHaveText(WORDS["err.offline.open"]);
  expect(await owed()).toBe(true);
  await page.unroute("**/api/thread*");
  await page.reload();
  await expect(note).toHaveText(WORDS["photo.lost"]);
  // The phone locked as the line has just come: she has not read it, and it is there at her return, and at the next opening too.
  await closedTooSoon(48);
  await shown(page, "hidden");
  await shown(page, "visible");
  await expect(note).toHaveText(WORDS["photo.lost"]);
  expect(await owed()).toBe(true);
  await page.reload();
  await expect(note).toHaveText(WORDS["photo.lost"]);
  // She leaves the page once it has stood before her: at her return it is gone, and her words are still there.
  await expect.poll(owed).toBeUndefined();
  await shown(page, "hidden");
  await shown(page, "visible");
  await expect(note).not.toHaveText(WORDS["photo.lost"]);
  await expect(page.locator("#text")).toHaveValue(words);
  // Once more, and she sends her words alone, and it goes for good.
  await closedTooSoon(43);
  await expect(page.locator("#text")).toHaveValue(words);
  await expect(page.locator("#send")).toBeEnabled(); // it blocks nothing
  await page.click("#send");
  await expect(note).toBeHidden();
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  await expect(note).toBeHidden();
  // With the network back, a photo put again arrives, and is ready.
  down = false;
  await page.setInputFiles("#photo", await photo(page, 44));
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(note).toHaveText(WORDS["box.ready"]);
  await page.locator("#tray .unpick").click();
});

test("a way of redrawing that never answers gives up after its 20 s: the next is tried, then the tile is dead and says why, and the photo after it has its turn; what a way says too late is written nowhere", async ({ page }) => {
  // The 20 s of a way pass in 0.4 here; nothing else is hurried.
  await page.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    (window as any).setTimeout = (f: () => void, ms?: number, ...rest: unknown[]) => real(f, ms === 20000 ? 400 : ms, ...rest);
    const drawn = window.createImageBitmap.bind(window);
    let asked = 0;
    // The first photo's first way answers, but late; every other way never does.
    (window as any).createImageBitmap = (file: Blob) => (asked++ === 0 ? drawn(file).then((b) => new Promise((done) => real(() => done(b), 600))) : new Promise(() => {}));
    (window as any).Image = function () { return { naturalWidth: 0, naturalHeight: 0 }; };
  });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const seen = events(page);
  await page.setInputFiles("#photo", [await photo(page, 32), await photo(page, 33)]);
  await expect(page.locator("#tray .tile.dead")).toHaveCount(2, { timeout: 20_000 });
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kinds"]);
  const said = () => seen.filter((e) => e.kind === "photo").map((e) => e.data);
  await expect.poll(() => said().length).toBe(2);
  const late = "no answer in 20 s";
  for (const d of said()) {
    expect(d).toMatchObject({ redrawn: false, stored: "original", why: ["way 0", late, "way 1", late, "way 2", late] });
    for (const never of ["how", "width", "height"]) expect(d).not.toHaveProperty(never);
  }
  for (let i = 0; i < 2; i++) await page.locator("#tray .unpick").first().click();
});

test("what she sent with no connection waits as her message, « pas encore envoyé », across a reload, and leaves once — under the same id", async ({ page }) => {
  // Words of this try alone: a second try begins clean, whatever the first left in her thread.
  const run = Math.random().toString(36).slice(2, 8);
  const [words, answer] = [`made-up words sent in a tunnel ${run}`, `A made-up reply to the tunnel ${run}.`];
  await script([reply(answer)]);
  await page.goto(ME);
  const ids: string[] = [];
  let down = true;
  await page.route("**/api/message", (route) => {
    ids.push(JSON.parse(route.request().postData() ?? "{}").id);
    return down ? route.abort("connectionfailed") : route.continue();
  });
  await page.fill("#text", words);
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await expect(page.locator("#thread li.elle .unsent")).toHaveText(WORDS["msg.unsent"]);
  await expect(page.locator("#text")).toHaveValue("");
  // An iPhone reloads the page: the message is still hers to send, shown the same way.
  await page.reload();
  const seen = events(page);
  await expect(page.locator("#thread li.elle").last()).toContainText(words);
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(1);
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  // The reply itself is what is waited for: on a loaded machine a turn takes longer than ten seconds.
  await expect(page.locator("#thread li.chat").filter({ hasText: answer })).toHaveCount(1, { timeout: 25_000 });
  await expect(page.locator("#note")).toBeHidden();
  expect(new Set(ids).size).toBe(1); // every try under the id made at her tap
  expect(ids.length).toBeGreaterThan(1);
  expect(await page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
  const thread = await (await page.request.get(`${ME}api/thread`)).json();
  expect(thread.messages.filter((m: { text: string }) => m.text === words)).toHaveLength(1);
  await expect.poll(async () => (await stub()).left).toBe(0);
  // What waited says so once, with how long (§12).
  const waited = seen.filter((e) => e.kind === "hors ligne");
  expect(waited).toHaveLength(1);
  expect(waited[0]!.data).toMatchObject({ message: ids[0], parts: 1, photos: 0 });
  expect(waited[0]!.data.waited_ms).toBeGreaterThan(0);
});

test("a sign-in this phone no longer has: any call answered 401 leads to the code screen", async ({ page }) => {
  await page.route("**/api/thread*", (route) => route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"signin"}' }));
  // (This browser is signed in, so the real /porte would send it straight back: the request for it is what is held.)
  await page.route("**/porte", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>made-up code screen</title>" }));
  await page.goto(ME);
  await expect(page).toHaveURL(/\/porte$/);
});

test("her bar stays in view however long the thread is: « Voir mon site », the box and the microphone always there, small photos, and the page itself never scrolls", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(STAND_IN);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ME);
  // Fifty messages of hers, some with a photo, stored as parts that open no turn.
  const headers = { origin: new URL(page.url()).origin, "content-type": "application/json" };
  const id = () => page.evaluate(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const jpeg = await madeUpJpeg(page, 900, 1200);
  for (let i = 0; i < 50; i++) {
    const [messageId, photoId] = [await id(), await id()];
    const withPhoto = i % 10 === 0;
    if (withPhoto) await page.request.put(`${ME}api/photo/${photoId}`, { headers: { ...headers, "content-type": "image/jpeg", "x-message-id": messageId }, data: jpeg });
    await page.request.post(`${ME}api/message`, { headers, data: { id: messageId, text: `made-up long message ${i} `.repeat(6), photo_ids: withPhoto ? [photoId] : [], more: true } });
  }
  await page.reload();
  await expect(page.locator("#thread li.elle")).not.toHaveCount(0);
  const inView = async () => {
    for (const part of ["#menu", "#text", "#send", "#mic", "#photo-btn"]) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  };
  // Opened at its end; then scrolled to its top: the bar and the box have not moved.
  await inView();
  expect(await page.evaluate(() => { const t = document.getElementById("scroller")!; return t.scrollHeight - t.scrollTop - t.clientHeight; })).toBeLessThan(4);
  await page.evaluate(() => { document.getElementById("scroller")!.scrollTop = 0; });
  await inView();
  await page.mouse.wheel(0, 4000);
  await inView();
  expect(await page.evaluate(() => [document.documentElement.scrollHeight <= window.innerHeight, window.scrollY])).toEqual([true, 0]); // the page itself never scrolls
  // A photo in her thread keeps to « Grand »'s tile: 224 px wide at most, 280 tall, never a screen's height.
  const sizes = await page.locator("#thread .me.shot1 img").evaluateAll((imgs) => imgs.map((i) => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  expect(sizes.length).toBeGreaterThan(0);
  for (const [w, h] of sizes) { expect(w).toBeLessThanOrEqual(224); expect(h).toBeLessThanOrEqual(280); }
  // Under an iPhone's insets (emulated: 47 px at the top, 34 at the bottom): the bar's words begin at least 10 px
  // under the safe-area line, on an opaque ground; nothing fades the thread; the band keeps the home bar's strip.
  await page.evaluate(() => { const r = document.documentElement.style; r.setProperty("--safe-top", "47px"); r.setProperty("--safe-bottom", "34px"); });
  const bar = await page.evaluate(() => {
    const top = (sel: string) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(sel)!); return range.getBoundingClientRect().top; };
    const b = getComputedStyle(document.querySelector(".ebar")!), t = getComputedStyle(document.getElementById("scroller")!);
    return { words: Math.min(top(".ebar h1"), top("#menu")), ground: b.backgroundColor, barTop: document.querySelector(".ebar")!.getBoundingClientRect().top,
      mask: [t.maskImage, t.webkitMaskImage], band: getComputedStyle(document.querySelector(".band")!).paddingBottom, bandGround: getComputedStyle(document.querySelector(".band")!).backgroundColor };
  });
  expect(bar.words).toBeGreaterThanOrEqual(57);
  expect(bar.barTop).toBe(0);
  expect(bar.ground).toMatch(/^rgb\(\d+, \d+, \d+\)$/); // opaque: no alpha
  expect(bar.bandGround).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  // Nothing fades the thread under the bar; its last 32 px melt into the ground above the box.
  // In the living dress, only while « Aller en bas » is shown, and it is here: the last 28 px.
  for (const mask of bar.mask) expect(mask).toBe(CHAT ? "linear-gradient(rgb(0, 0, 0) calc(100% - 28px), rgba(0, 0, 0, 0))" : "linear-gradient(to top, rgba(0, 0, 0, 0), rgb(0, 0, 0) 32px)");
  expect(bar.band).toBe("44px");
  await inView();
  // The keyboard open (the visible area 300 px shorter): the box sits above it, the bar still in view.
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, "height", { value: window.innerHeight - 300, configurable: true });
    vv.dispatchEvent(new Event("resize"));
  });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--kb"))).toBe("300px");
  // The keyboard covers the home bar: its strip is dropped, 10 px left under the controls.
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".band")!).paddingBottom)).toBe("10px");
  expect(await page.locator("#box").evaluate((b) => Math.round(window.innerHeight - b.getBoundingClientRect().bottom))).toBe(300);
  await expect(page.locator("#menu")).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, "height", { value: window.innerHeight, configurable: true });
    vv.dispatchEvent(new Event("resize"));
  });
  expect(await page.locator("#box").evaluate((b) => Math.round(window.innerHeight - b.getBoundingClientRect().bottom))).toBe(0);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".band")!).paddingBottom)).toBe("44px");
  // The strip can read zero with the keyboard up — the phone slides the whole page up, or
  // makes the window shorter: with her cursor in the box and less of the page seen, the home bar's room goes all the same.
  const slid = (by: number) => page.evaluate((px) => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, "height", { value: window.innerHeight - px, configurable: true });
    Object.defineProperty(vv, "offsetTop", { value: px, configurable: true });
    vv.dispatchEvent(new Event("resize"));
    return [getComputedStyle(document.documentElement).getPropertyValue("--kb"), getComputedStyle(document.querySelector(".band")!).paddingBottom];
  }, by);
  expect(await slid(300)).toEqual(["0px", "44px"]); // her cursor is not in the box: no keyboard of hers
  await page.locator("#text").focus();
  expect(await slid(300)).toEqual(["0px", "10px"]);
  expect(await slid(60)).toEqual(["0px", "44px"]); // a keyboard that is not on the glass: only its bar of shortcuts
  expect(await slid(0)).toEqual(["0px", "44px"]); // closed: as it was
  await page.evaluate(() => { const vv = window.visualViewport as unknown as Record<string, unknown>; delete vv.height; delete vv.offsetTop; });
  const whole = page.viewportSize()!, room = () => page.evaluate(() => getComputedStyle(document.querySelector(".band")!).paddingBottom);
  await page.setViewportSize({ width: whole.width, height: whole.height - 300 }); // the window itself shorter
  await expect.poll(room).toBe("10px");
  await page.setViewportSize(whole);
  await expect.poll(room).toBe("44px");
  await expect(page.locator("#menu")).toBeInViewport({ ratio: 1 }); // closed again, the bar is there with nothing done
  await page.locator("#text").blur();
  // The box grows with a chosen photo: at the thread's end she stays at its end; scrolled up to read, she is not moved.
  const fromEnd = () => page.evaluate(() => { const t = document.getElementById("scroller")!; return Math.round(t.scrollHeight - t.scrollTop - t.clientHeight); });
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight; });
  await page.setInputFiles("#photo", await photo(page, 7));
  await expect(page.locator("#tray li")).toHaveCount(1);
  await expect.poll(fromEnd).toBeLessThan(4);
  await page.locator("#tray .x, #tray button").first().click();
  await expect(page.locator("#tray li")).toHaveCount(0);
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight - t.clientHeight - 300; });
  const before = await page.evaluate(() => document.getElementById("scroller")!.scrollTop);
  await page.setInputFiles("#photo", await photo(page, 8));
  await expect(page.locator("#tray li")).toHaveCount(1);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.getElementById("scroller")!.scrollTop)).toBe(before);
  await page.locator("#tray .x, #tray button").first().click();
  await expect(page.locator("#tray li")).toHaveCount(0);
  // « Menu », then « Voir mon site », leads to the home, where « Menu » stands at the same place — and « Tari Agent » in it leads back.
  await page.locator("#menu").click();
  await page.locator("#site").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("#menu")).toBeInViewport({ ratio: 1 });
  await page.locator("#menu").click();
  await page.locator(".rows-menu").getByRole("link", { name: WORDS["fam.mine"], exact: true }).click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  // The fifty parts are a pile of hers like any other: left unanswered, every later test's message would wait
  // behind it, four messages a turn. They are answered here — a last part, and one made-up reply a turn — so that the
  // tests after this one begin with nothing waiting.
  const turnsOwed = Math.ceil(51 / 4);
  await script(Array.from({ length: turnsOwed }, (_, i) => reply(`A made-up reply to the long text, ${i}.`)));
  await page.request.post(`${ME}api/message`, { headers, data: { id: await id(), text: "made-up last part of the long text", photo_ids: [] } });
  await expect.poll(async () => { const t = await (await page.request.get(`${ME}api/thread`)).json(); return t.turn === null ? (await stub()).left : -1; }, { timeout: 60_000 }).toBe(0);
  expect((await (await page.request.get(`${ME}api/thread`)).json()).messages.at(-1)).toMatchObject({ who: "chat", text: `A made-up reply to the long text, ${turnsOwed - 1}.` });
});

// --- the microphone: a stand-in for the phone's speech service, driven from the test

const STAND_IN = () => {
  const made: any[] = [];
  (window as any).__recognisers = made;
  (window as any).webkitSpeechRecognition = class {
    lang = ""; interimResults = false; continuous = false; started = false; aborted = false; stopped = false;
    onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e?: unknown) => void) | null = null;
    constructor() { made.push(this); }
    start() { if ((window as any).__startRefuses) throw new Error("made-up refusal to start"); this.started = true; }
    stop() { this.stopped = true; this.onend?.(); }
    abort() { this.aborted = true; }
  };
};
/** The service delivers everything heard since it started, as the phone does. */
const hear = (page: Page, heard: string, which = -1) => page.evaluate(([h, n]) => {
  const all = (window as any).__recognisers;
  all.at(n as number).onresult?.({ results: [[{ transcript: h }]] });
}, [heard, which]);

test("a single photo's place is held before it loads, and the thread opens at its end even when the picture comes late (the test run, M1)", async ({ page }) => {
  await page.goto(ME);
  const headers = { origin: new URL(page.url()).origin, "content-type": "application/json" };
  const id = () => page.evaluate(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const [messageId, photoId] = [await id(), await id()];
  await page.request.put(`${ME}api/photo/${photoId}`, { headers: { ...headers, "content-type": "image/jpeg", "x-message-id": messageId }, data: await madeUpJpeg(page, 1200, 900) });
  await page.request.post(`${ME}api/message`, { headers, data: { id: messageId, text: "made-up words under a late photo", photo_ids: [photoId], more: true } });
  // The picture's bytes are held back: the page is read while its place is still empty.
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`**/photo/${photoId}/720`, async (route) => { await held; await route.continue(); }); // the small copy, what her thread draws
  await page.reload();
  const img = page.locator(`#thread img[src*="${photoId}"]`);
  await expect(img).toHaveCount(1);
  const box = () => img.evaluate((i) => { const r = i.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0]; });
  const fromEnd = () => page.evaluate(() => { const t = document.getElementById("scroller")!; return Math.round(t.scrollHeight - t.scrollTop - t.clientHeight); });
  expect(await box()).toEqual([224, 168, false]); // 4:3, before a byte of it has come
  expect(await fromEnd()).toBeLessThan(4);
  release();
  await expect.poll(async () => (await box())[2]).toBe(true);
  expect(await box()).toEqual([224, 168, true]);
  expect(await fromEnd()).toBeLessThan(4);
  await expect(page.locator("#thread li.elle").last()).toBeInViewport({ ratio: 1 });
});

test("her photo opens large on a touch and closes — by « Fermer », a touch around it, Escape — with her thread not moved by a pixel; a grey frame opens nothing (v2.53)", async ({ page }) => {
  await page.goto(ME);
  const headers = { origin: new URL(page.url()).origin, "content-type": "application/json" };
  const id = () => page.evaluate(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const [messageId, photoId, lostId] = [await id(), await id(), await id()];
  await page.request.put(`${ME}api/photo/${photoId}`, { headers: { ...headers, "content-type": "image/jpeg", "x-message-id": messageId }, data: await madeUpJpeg(page, 1200, 900) });
  await page.request.put(`${ME}api/original/${lostId}`, { headers: { ...headers, "content-type": "image/heic", "x-message-id": messageId }, data: Buffer.from("made-up bytes, no image") });
  await page.request.post(`${ME}api/message`, { headers, data: { id: messageId, text: "made-up words with a photo to open", photo_ids: [photoId, lostId], more: true } });
  await page.reload();
  const img = page.locator(`#thread img[src*="${photoId}"]`);
  await expect(img).toBeVisible();
  // (Her place is set once the photo has loaded — a late photo rightly puts a place this near the end back at the
  // end — and where the photo is whole in view, so that the test's own touch has nothing to scroll.)
  await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight - t.clientHeight - 37; });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const place = () => page.evaluate(() => document.getElementById("scroller")!.scrollTop);
  const before = await place();
  const viewer = page.locator("#viewer");
  for (const close of ["word", "around", "escape"] as const) {
    await img.click();
    await expect(viewer).toBeVisible();
    const seen = await viewer.evaluate((v) => {
      const big = v.querySelector("img")!.getBoundingClientRect(), word = v.querySelector("button")!, w = word.getBoundingClientRect();
      return { ground: getComputedStyle(v).backgroundColor, whole: big.left >= 0 && big.top >= 0 && big.right <= window.innerWidth && big.bottom <= window.innerHeight, large: big.width > 300,
        word: [word.textContent, w.height, w.right > window.innerWidth - 60 && w.top < 80], focus: document.activeElement === word,
        // « Fermer » is a white button with its word in ink: readable whatever picture passes under it.
        button: [getComputedStyle(word).backgroundColor, getComputedStyle(word).color] };
    });
    expect(seen).toEqual({ ground: "rgb(27, 28, 31)", whole: true, large: true, word: [WORDS["todo.close"], 50, true], focus: true, button: CHAT ? ["rgb(255, 250, 240)", "rgb(43, 24, 16)"] : ["rgb(255, 255, 255)", "rgb(23, 24, 26)"] });
    if (close === "word") await viewer.getByRole("button", { name: WORDS["todo.close"] }).click();
    else if (close === "around") await viewer.click({ position: { x: 6, y: 300 } });
    else await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    expect(await place()).toBe(before); // exactly where she left it
    expect(await img.evaluate((i) => document.activeElement === i)).toBe(true); // the focus back on the photo
  }
  // With a keyboard: Return on the photo opens it.
  await img.press("Enter");
  await expect(viewer).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.keyboard.press("Escape");
  // Two things in her message: laid from the right, the first stands at her right edge (the run note's m3).
  expect(await page.evaluate(() => { const box = [...document.querySelectorAll("#thread .me.shots")].at(-1)!, first = box.firstElementChild!.getBoundingClientRect(), r = box.getBoundingClientRect(); return Math.round(r.right - first.right); })).toBe(0);
  // A grey frame for a photo that did not pass opens nothing.
  await page.locator("#thread .frame").last().click();
  await expect(viewer).toHaveCount(0);
});

test("the last line never hides behind the box: whole and 40 px above it when the field grows, the tray opens, a line shows above the box, and « Aller en bas » is drawn (v2.53)", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const clear = () => page.evaluate(() => {
    const last = [...document.querySelectorAll("#thread > li")].at(-1)!.getBoundingClientRect(), card = document.querySelector(".boxcard")!.getBoundingClientRect(), t = document.getElementById("scroller")!;
    return { above: Math.round(card.top - last.bottom) >= 40, atEnd: t.scrollHeight - t.scrollTop - t.clientHeight < 2 };
  });
  const ok = { above: true, atEnd: true };
  expect(await clear()).toEqual(ok);
  await page.locator("#text").fill(Array.from({ length: 5 }, (_, i) => `made-up line ${i}`).join("\n")); // the field at its fifth line
  await expect.poll(clear).toEqual(ok);
  // Typed key by key, as she types (the re-test's M4: in WebKit each key's measure of the field moved the thread):
  // at the end she stays at the end; scrolled up a little, her place is unchanged.
  await page.locator("#text").fill("");
  await page.locator("#text").focus();
  for (let i = 0; i < 5; i++) { await page.keyboard.type(`made-up typed line ${i}`); if (i < 4) await page.keyboard.press("Enter"); }
  expect(await page.locator("#text").inputValue()).toContain("made-up typed line 4");
  await expect.poll(clear).toEqual(ok);
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight - t.clientHeight - 200; });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); // the scroll is heard, as after a finger's
  const kept = await page.evaluate(() => document.getElementById("scroller")!.scrollTop);
  await page.keyboard.type(" and more made-up words typed while she reads a little higher");
  expect(await page.evaluate(() => document.getElementById("scroller")!.scrollTop)).toBe(kept);
  // The jump seen once on main's gate (273 px), made certain: her place changes and the box is typed into before the
  // browser has told the page of the scroll — within one frame. The box must read her place itself, not remember it.
  await page.locator("#text").fill("");
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight; });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const moved = await page.evaluate(() => {
    const t = document.getElementById("scroller")!, box = document.getElementById("text") as HTMLTextAreaElement;
    t.scrollTop = t.scrollHeight - t.clientHeight - 300; // she is 300 px above the end…
    const before = t.scrollTop;
    box.value = "made-up line one\nmade-up line two\nmade-up line three"; // …and the box grows in the same instant
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(t.scrollTop - before))));
  });
  expect(moved).toBe(0);
  await page.locator("#text").fill("");
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight; });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.setInputFiles("#photo", await photo(page, 11)); // the tray opening
  await expect(page.locator("#tray li")).toHaveCount(1);
  await expect.poll(clear).toEqual(ok);
  await page.setInputFiles("#photo", { name: "made-up.heic", mimeType: "image/heic", buffer: Buffer.from("made-up bytes, no image") }); // the line above the box
  await expect(page.locator("#note")).toBeVisible();
  await expect.poll(clear).toEqual(ok);
  // « Aller en bas » is drawn over the page and takes no room: back at the end after it showed, the same 40 px.
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = 0; });
  if (await page.evaluate(() => { const t = document.getElementById("scroller")!; return t.scrollHeight > t.clientHeight * 2; })) await expect(page.locator("#to-end")).toBeVisible();
  await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = t.scrollHeight; });
  await expect.poll(clear).toEqual(ok);
});

/** The welcome a new thread is given: three lines where her side wears the living dress, the four of before elsewhere. */
const LINES: string[] = CHAT ? [WORDS["welcome.1"], WORDS["welcome.4"], WORDS["welcome.2"]] : [WELCOME_BEFORE["welcome.1"], WORDS["welcome.2"], WELCOME_BEFORE["welcome.4"], WELCOME_WITH_MIC];

test("the welcome: its lines in their order and no picture of the box; « Photo » in view at 320 × 568 (v2.69, v2.168 B, v2.185 A)", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.route("**/cuisine/api/thread*", (route) => route.continue({ url: whole(route.request().url()) })); // her thread from its first line
  await page.goto(ME);
  await expect(page.locator("#thread li.chat").nth(LINES.length - 1)).toBeAttached();
  // The first lines of her thread, in the order she reads them. Three in the living dress; without it four, the last
  // about speaking, which names the button by the word written on it (this run's first page drew a microphone).
  expect((await page.locator("#thread li.chat").evaluateAll((all, n) => all.slice(0, n).map((li) => li.querySelector(".them")!.textContent), LINES.length)).map(plain)).toEqual(LINES);
  await expect(page.locator("#thread button.send, #thread .photo-btn, #thread .composer")).toHaveCount(0);
  await expect(page.locator("#box .photo-btn")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => (window as any).__recognisers.length)).toBe(0);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

/** What the page draws, line by line of text: every row's box. `sideways` false leaves out where a line starts across the page. */
const lines = (page: Page, of: string, sideways = true) => page.evaluate(([css, x]) => [...document.querySelectorAll(css as string)].filter((e) => (e as HTMLElement).getClientRects().length > 0).map((e) => {
  const b = e.getBoundingClientRect();
  return (x ? [b.left, b.top, b.width, b.height] : [b.top, b.height]).map((n) => Math.round(n * 10) / 10);
}), [of, sideways] as const);

for (const size of ["normal", "grand", "tres-grand"]) for (const [width, height] of [[320, 568], [375, 667], [393, 852]] as const) {
  test(`${width} × ${height}, text ${size}: a mascot is drawn only where it moves no line and hides none — the welcome's and the readers' two (v2.110)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const at = "2026-01-01T00:00:00.000Z", dressed = (html: string) => html.replace(/\bsize-(normal|grand|tres-grand)\b(?=[^<>]*">)/, `size-${size}`);
    // Her welcome alone, with the pictures and with none.
    let pictures = true;
    await page.route("**/cuisine/api/thread*", async (route) => {
      const answer = await route.fetch({ url: whole(route.request().url()) }), j = (await answer.json()) as { messages: { fixed_id: string | null; at: string }[] };
      return route.fulfill({ response: answer, json: { ...j, messages: j.messages.filter((m) => m.fixed_id?.startsWith("welcome.")).map((m) => ({ ...m, at })), cards: [], looks: [], todo: [], corrects: {}, recalls: {}, avis: null, turn: null } });
    });
    await page.route("**/cuisine/", async (route) => {
      const answer = await route.fetch(), html = dressed(await answer.text());
      return route.fulfill({ response: answer, body: pictures ? html : html.replace(/"mascots":\{[^}]*\}/, '"mascots":{"welcome":"","published":""}') });
    });
    const room = async () => {
      await page.goto(ME);
      await expect(page.locator("#thread li.chat")).toHaveCount(LINES.length);
      return page.evaluate(() => { const t = document.getElementById("scroller")!; return { cat: document.querySelectorAll(".mascot-welcome").length, view: t.clientHeight, whole: t.scrollHeight }; });
    };
    const withIt = await room();
    expect(await page.evaluate(() => document.body.className)).toContain(`size-${size}`);
    pictures = false;
    const without = await room();
    expect(without.cat).toBe(0);
    if (withIt.cat) expect(withIt.whole).toBeLessThanOrEqual(withIt.view); // the whole welcome in view, the picture with it
    else expect(withIt).toEqual(without);
    // In the living dress no cat stands in the welcome: the cook stands on her box, out of the lines (comptoir.spec.ts).
    if (size === "normal") expect(withIt.cat).toBe(!CHAT && height >= 667 ? 1 : 0); // (the welcome lost its picture, and the cat has room at 375 × 667)
    // A phone opened from its icon keeps 59 px for its clock and 34 for its home bar: the cat still has its room (64 px).
    if (size === "normal" && height === 852) {
      pictures = true;
      await page.addInitScript(() => {
        const set = () => { const r = document.documentElement?.style; if (r) { r.setProperty("--safe-top", "59px"); r.setProperty("--safe-bottom", "34px"); } };
        set(); document.addEventListener("readystatechange", set);
      });
      const edged = await room();
      expect(edged.view).toBeLessThan(withIt.view - 80);
      expect(edged.cat).toBe(CHAT ? 0 : 1);
      expect(edged.whole).toBeLessThanOrEqual(edged.view);
    }
    // It is one answer an opening: the view made short, as a keyboard makes it, and the thread read again change nothing.
    pictures = true;
    const cat = (await room()).cat;
    await page.setViewportSize({ width, height: height - 200 });
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))]);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await page.locator(".mascot-welcome").count()).toBe(cat);
    await page.setViewportSize({ width, height });

    // The readers' two pages, their own stylesheet around the markup readers.ts draws: the picture is there or not, no line moves.
    const picture = (place: string) => `<img class="mascot mascot-${place}" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="" aria-hidden="true" width="120" height="120">`;
    const title = `<div class="titleline" id="titre"><h1 class="large">Tari Kitchen</h1></div>`, back = `<a class="group backrow" href="/">${WORDS["fam.back"]}</a>`;
    for (const [address, place, main, line, from] of [["/", "home-empty", "page", WORDS["fam.empty"], 778], ["/recette/made-up-nowhere", "gone", "page nothing", WORDS["readers.gone"], 539]] as const) {
      const drawn = async (guest: string) => {
        await page.route((url) => url.pathname === address, async (route) => {
          const answer = await route.fetch(), html = dressed(await answer.text());
          return route.fulfill({ response: answer, body: html.replace(/<main[\s\S]*<\/main>/, `<main class="${main}">${place === "gone" ? "" : title}${guest}<p class="group emptyline">${line}</p>${place === "gone" ? back : ""}</main>`) });
        }, { times: 1 });
        await page.goto(address);
        expect(await page.evaluate(() => document.body.className)).toContain(`size-${size}`);
        return { lines: await lines(page, "h1, .emptyline, .backrow"), cats: await lines(page, ".mascot") };
      };
      const one = await drawn(picture(place)), none = await drawn("");
      expect(one.lines, place).toEqual(none.lines);
      expect(one.cats.length, place).toBe(height >= from ? 1 : 0);
      if (one.cats[0]) expect(one.cats[0][1], place).toBeGreaterThanOrEqual(8);
    }
  });
}

for (const size of ["normal", "grand", "tres-grand"]) {
  test(`text ${size}: beside the line of the card she has just published, the mascot stands only where that line keeps its height; at the next opening it is gone and nothing has moved (v2.110)`, async ({ page }) => {
    test.skip(CHAT, "in the living dress a block of its own stands there, with no mascot (v2.185 B): comptoir.spec.ts");
    await page.route("**/cuisine/", async (route) => {
      const answer = await route.fetch();
      return route.fulfill({ response: answer, body: (await answer.text()).replace(/\bsize-(normal|grand|tres-grand)\b(?=[^<>]*">)/, `size-${size}`) });
    });
    for (const [width, height] of [[320, 568], [375, 667], [393, 852]] as const) {
      const title = `Made-up tarte ${size} ${width} ${Date.now()}`, usage = reply("").body.usage;
      await page.setViewportSize({ width, height });
      await page.goto(ME);
      await expect(page.locator("#thread li").first()).toBeVisible();
      await script([
        { body: { ...reply("").body, usage, stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_guest", name: "save_draft", input: { recipe_id: null, title, category: "Desserts", serves: "6", time: null,
          ingredients: [{ text: "500 g made-up one", unsure: false }], steps: ["A made-up step."], tip: null, story: null, photos: null, later: null, remove: [] } }] } },
        reply(`A made-up reply about ${title}.`),
      ]);
      await page.fill("#text", `made-up words for ${title}`);
      await page.click("#send");
      const card = page.locator("#thread li.card").last();
      await expect(card).toContainText(title, { timeout: 30_000 });
      await card.getByRole("button", { name: WORDS["btn.publish"] }).click();
      await expect(card.getByRole("link", { name: WORDS["btn.see"] })).toBeVisible();
      const foot = () => card.evaluate((li) => { const line = li.querySelector(".rc-state")!.getBoundingClientRect(), acts = li.querySelector(".rc-acts")!.getBoundingClientRect(); return [line.height, acts.top - line.top].map((n) => Math.round(n * 10) / 10); });
      const now = await foot(), cats = await page.locator(".mascot-published").count();
      if (size === "normal" && width >= 375) expect(cats).toBe(width === 393 ? 1 : 0);
      await page.reload();
      await expect(card.getByRole("link", { name: WORDS["btn.see"] })).toBeVisible();
      expect(await page.locator(".mascot-published").count()).toBe(0);
      expect(now, `${width}`).toEqual(await foot());
    }
  });
}

for (const [width, height] of [[375, 667], [393, 852]] as const) {
  test(`${width} × ${height}: a thread that holds only the welcome is shown from its top, « Bonjour » in view, and stays there while she writes; with one message of hers after it, from its end (v2.110)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let hers = false;
    await page.route("**/cuisine/api/thread*", async (route) => {
      const answer = await route.fetch({ url: whole(route.request().url()) }), j = (await answer.json()) as { messages: { id: string; who: string; text: string; fixed_id: string | null; at: string }[] };
      const welcome = j.messages.filter((m) => m.fixed_id?.startsWith("welcome.")), at = "2026-01-01T00:00:00.000Z"; // long ago: nothing is waited for
      const messages = hers ? [...welcome, { ...welcome[0]!, id: "e".repeat(32), who: "elle", text: "made-up words", fixed_id: null, at }] : welcome;
      return route.fulfill({ response: answer, json: { ...j, messages, cards: [], looks: [], todo: [], corrects: {}, recalls: {}, avis: null, turn: null } });
    });
    const seen = () => page.evaluate(() => {
      const t = document.getElementById("scroller")!, view = t.getBoundingClientRect(), li = document.querySelector("#thread li.chat")!;
      const inside = (e: Element | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return b.top >= view.top && b.bottom <= view.bottom; };
      return { cat: inside(li.querySelector(".mascot-welcome")), line: inside(li.querySelector(".them")), atTop: t.scrollTop === 0, atEnd: t.scrollHeight - t.scrollTop - t.clientHeight < 2 };
    });
    await page.goto(ME);
    await expect(page.locator("#thread li.chat .them").first()).toBeVisible();
    await expect.poll(seen).toMatchObject({ cat: CHAT ? null : true, line: true, atTop: true });
    await page.fill("#text", "made-up words\non two lines\nthen three");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await seen()).toMatchObject({ atTop: true });
    // A later read of the same thread moves nothing, wherever she has scrolled to.
    await page.fill("#text", "");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => { const t = document.getElementById("scroller")!; t.scrollTop = 40; });
    const was = await page.evaluate(() => document.getElementById("scroller")!.scrollTop);
    await Promise.all([page.waitForResponse(/api\/thread/), page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))]);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(Math.abs((await page.evaluate(() => document.getElementById("scroller")!.scrollTop)) - was)).toBeLessThan(2);
    hers = true;
    await page.reload();
    await expect(page.locator("#thread li.elle")).toHaveCount(1);
    await expect.poll(seen).toMatchObject({ atEnd: true });
  });
}

test("with no microphone on the phone, the welcome's speaking line is in that phone's wording, and the stored line stays (v2.106)", async ({ page }) => {
  test.skip(CHAT, "in the living dress no new thread is given that line (v2.185 A); a thread that has it: iphone.spec.ts");
  await page.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; });
  await page.route("**/cuisine/api/thread*", (route) => route.continue({ url: whole(route.request().url()) })); // her thread from its first line
  await page.goto(ME);
  // The line stored at her first read names « Parler » — this run's first page drew a microphone.
  await expect.poll(async () => plain(await page.locator("#thread li.chat").nth(3).locator(".them").textContent())).toBe(WORDS["welcome.3"]);
  const kept = (await (await page.request.get(whole(`${ME}api/thread`))).json()) as { messages: { fixed_id: string | null; text: string }[] };
  expect(kept.messages.find((m) => m.fixed_id === "welcome.3")!.text).toBe(WELCOME_WITH_MIC);
});

test("with no speech service on the phone the microphone is not drawn, and the arrow sits alone", async ({ page }) => {
  await page.addInitScript(() => { delete (window as any).webkitSpeechRecognition; delete (window as any).SpeechRecognition; });
  await page.goto(ME);
  await expect(page.locator("#mic")).toBeHidden();
  await expect(page.locator("#send")).toBeVisible();
});

test("the microphone listens in French and writes her words in the box; a second touch stops it; nothing is sent by voice alone", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await script([]);
  await page.goto(ME);
  const posts: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/message")) posts.push(r.url()); });
  const seen = events(page);
  const mic = page.locator("#mic");
  await expect(mic).toBeVisible();
  await expect(mic).toHaveAttribute("aria-label", WORDS["box.mic"]);
  // A 50 px pill that carries its word — no longer a 64 px round with a glyph alone.
  expect(await mic.evaluate((b) => [b.getBoundingClientRect().height, (b.textContent ?? "").includes("Parler"), b.getBoundingClientRect().width > b.getBoundingClientRect().height])).toEqual([50, true, true]);
  await mic.click();
  await expect(mic).toHaveClass(/on/);
  await expect(mic).toHaveAttribute("aria-label", WORDS["box.stop"]);
  await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["box.listening"]);
  expect(await page.evaluate(() => { const r = (window as any).__recognisers[0]; return [r.lang, r.interimResults, r.continuous, r.started]; })).toEqual(["fr-FR", true, true, true]);
  await hear(page, "une recette");
  await hear(page, "une recette du dimanche");
  await expect(page.locator("#text")).toHaveValue("une recette du dimanche");
  await expect(page.locator("#send")).toBeEnabled();
  await mic.click(); // « Arrêter »
  await expect(mic).not.toHaveClass(/on/);
  await expect(page.locator("#text")).toHaveAttribute("placeholder", WORDS["box.hint"]);
  await expect(page.locator("#text")).toHaveValue("une recette du dimanche");
  expect(posts).toHaveLength(0);
  // Each touch of the microphone is a tap of hers (§12).
  expect(seen.filter((e) => e.kind === "tap").map((e) => e.data.tap)).toEqual(["mic.start", "mic.stop"]);
});

test("what she types while it listens is kept, and the words already heard are not written twice", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  await page.fill("#text", "made-up typed first");
  await page.locator("#mic").click();
  await hear(page, "puis dit");
  await expect(page.locator("#text")).toHaveValue("made-up typed first puis dit");
  await page.locator("#text").pressSequentially(", corrigé");
  await hear(page, "puis dit et encore");
  await expect(page.locator("#text")).toHaveValue("made-up typed first puis dit, corrigé et encore");
});

test("a message given back to her box while « Parler » listens: the next words heard come after it, and take nothing of it away", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  let refuse = () => {};
  const held = new Promise<void>((resolve) => { refuse = resolve; });
  await page.route("**/api/message", async (route) => { await held; await route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"bad_message"}' }); });
  const box = page.locator("#text");
  await box.fill("made-up words given back");
  await page.click("#send");
  await expect(box).toHaveValue("");
  await page.locator("#mic").click();
  await hear(page, "puis dit");
  await expect(box).toHaveValue("puis dit");
  refuse();
  await expect(box).toHaveValue("made-up words given back puis dit");
  await hear(page, "puis dit et encore");
  await expect(box).toHaveValue("made-up words given back puis dit et encore");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cuisine.draft")!).text)).toBe("made-up words given back puis dit et encore");
});

test("a send while it listens ends the listening: the recogniser let go is never heard again, and a late refill is taken off", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await script([reply("A made-up reply.")]);
  await page.goto(ME);
  await page.locator("#mic").click();
  await hear(page, "des mots dictés");
  await page.click("#send"); // the arrow sends what is written, and the listening ends
  await expect(page.locator("#mic")).not.toHaveClass(/on/);
  expect(await page.evaluate(() => (window as any).__recognisers[0].aborted)).toBe(true);
  await expect(page.locator("#text")).toHaveValue("");
  await hear(page, "des mots dictés et la suite", 0); // the recogniser let go still delivers: dropped
  await expect(page.locator("#text")).toHaveValue("");
  // The phone writes the sent words back into the emptied box, with what was said since: only the new words stay.
  await page.evaluate(() => {
    const box = document.getElementById("text") as HTMLTextAreaElement;
    box.value = "des mots dictés et autre chose";
    box.dispatchEvent(new InputEvent("input", { inputType: "insertReplacementText", data: "des mots dictés et autre chose" }));
  });
  await expect(page.locator("#text")).toHaveValue("et autre chose");
  // One typed character is never a refill.
  await page.fill("#text", "");
  await page.locator("#text").pressSequentially("d");
  await expect(page.locator("#text")).toHaveValue("d");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply.");
});

test("a thread read that fails right after a send never holds her next message back (the review of 5a–5c, M2)", async ({ page }) => {
  // Words of this try alone: a second try begins clean, whatever the first left in her thread.
  const run = Math.random().toString(36).slice(2, 8);
  await script([reply(`A made-up first reply ${run}.`), reply(`A made-up second reply ${run}.`)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // The one read of her thread that follows the send is cut; the next ones pass.
  let cut = 0;
  await page.route("**/api/thread*", (route) => (cut === 1 ? (cut = 2, route.abort("connectionfailed")) : route.continue()));
  page.on("response", (r) => { if (r.url().endsWith("/api/message") && r.request().method() === "POST" && cut === 0) cut = 1; });
  await page.fill("#text", `made-up first words ${run}`);
  await page.click("#send");
  await expect.poll(() => cut).toBe(2);
  await page.fill("#text", `made-up second words ${run}`);
  await expect(page.locator("#send")).toBeEnabled();
  await page.click("#send");
  // The reply itself is what is waited for: on a loaded machine two turns take longer than ten seconds.
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up second reply ${run}.` })).toHaveCount(1, { timeout: 25_000 });
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  const thread = await (await page.request.get(`${ME}api/thread`)).json();
  expect(thread.messages.filter((m: { text: string }) => m.text === `made-up first words ${run}` || m.text === `made-up second words ${run}`)).toHaveLength(2);
});

test("the phone says its speech service is not allowed here: the microphone goes, with its line, and is not offered again (M3)", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  await page.locator("#mic").click();
  await page.evaluate(() => (window as any).__recognisers[0].onerror({ error: "service-not-allowed" }));
  await expect(page.locator("#mic")).toBeHidden();
  await expect(page.locator("#note")).toHaveText(WORDS["err.mic"]);
  await expect(page.locator("#send")).toBeVisible();
});

test("a pause of hers or a stop is no failure of the microphone: the listening ends and nothing is said; a start that refuses at once does not leave « Arrêter » on (the review's m9)", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  const mic = page.locator("#mic");
  for (const quiet of ["no-speech", "aborted"]) {
    await mic.click();
    await expect(mic).toHaveClass(/on/);
    await page.evaluate((error) => (window as any).__recognisers.at(-1).onerror({ error }), quiet);
    await expect(mic).not.toHaveClass(/on/);
    await expect(page.locator("#note")).toBeHidden();
  }
  await page.evaluate(() => { (window as any).__startRefuses = true; });
  await mic.click();
  await expect(mic).not.toHaveClass(/on/);
  await expect(mic).toHaveAttribute("aria-label", WORDS["box.mic"]);
  await expect(page.locator("#note")).toHaveText(WORDS["err.mic"]);
});

test("a message stored whose answer was lost is shown once, never also as « pas encore envoyé », and is not written twice (the review's n8)", async ({ page }) => {
  // Words of this try alone: a second try begins clean, whatever the first left in her thread.
  const run = Math.random().toString(36).slice(2, 8);
  const [words, answer] = [`made-up words whose answer was lost ${run}`, `A made-up reply to the message whose answer was lost ${run}.`];
  await script([reply(answer)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // The first send reaches the site, and its answer is dropped on the way back.
  let lost = false;
  await page.route("**/api/message", async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort("connectionfailed");
  });
  await page.fill("#text", words);
  await page.click("#send");
  // Her page believes it did not leave: « pas encore envoyé ». Then the connection is back and her page reads her thread.
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  // The reply itself is what is waited for: on a loaded machine a turn takes longer than ten seconds.
  await expect(page.locator("#thread li.chat").filter({ hasText: answer })).toHaveCount(1, { timeout: 25_000 });
  await expect(page.locator("#thread li.elle").filter({ hasText: words })).toHaveCount(1);
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  const thread = await (await page.request.get(`${ME}api/thread`)).json();
  expect(thread.messages.filter((m: { text: string }) => m.text === words)).toHaveLength(1);
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("a message with a photo, sent with no connection, waits with its photo across a reload and leaves once — the photo still in it (the review's m15)", async ({ page }) => {
  // Words of this try alone: a second try begins clean, whatever the first left in her thread.
  const run = Math.random().toString(36).slice(2, 8);
  const [words, answer] = [`made-up words with a photo in a tunnel ${run}`, `A made-up reply to the photo that waited ${run}.`];
  await script([reply(answer)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  let down = true;
  await page.route("**/api/message", (route) => (down ? route.abort("connectionfailed") : route.continue()));
  await page.setInputFiles("#photo", await photo(page, 21));
  await expect(page.locator("#tray li")).toHaveCount(1);
  await page.fill("#text", words);
  await expect(page.locator("#send")).toBeEnabled();
  await page.click("#send");
  await expect(page.locator("#thread li.elle .unsent")).toHaveText(WORDS["msg.unsent"]);
  await page.reload();
  const waiting = page.locator("#thread li.elle").filter({ hasText: words });
  await expect(waiting.locator(".unsent")).toHaveCount(1);
  await expect(waiting.locator("img")).toHaveCount(1); // her photo is still with her words
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  // The reply itself is what is waited for — a photo's turn, which on a loaded machine takes longer than ten seconds.
  await expect(page.locator("#thread li.chat").filter({ hasText: answer })).toHaveCount(1, { timeout: 25_000 });
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  const thread = await (await page.request.get(`${ME}api/thread`)).json();
  const mine = thread.messages.filter((m: { text: string }) => m.text === words);
  expect(mine.map((m: { photos: string[] }) => m.photos.length)).toEqual([1]);
});

test("what she has said and chosen and not yet sent survives a reload: the same words in the box, three tiles with no ring, the arrow ready — and it is sent whole (v2.63)", async ({ page }) => {
  await script([reply("A made-up reply to what survived the reload.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.setInputFiles("#photo", [await photo(page, 31), await photo(page, 32), await photo(page, 33)]);
  await expect(page.locator("#tray li")).toHaveCount(3);
  await expect(page.locator("#tray .ring")).toHaveCount(0); // all three stored
  await page.locator("#text").pressSequentially("made-up words not yet sent");
  await page.reload();
  await expect(page.locator("#text")).toHaveValue("made-up words not yet sent");
  await expect(page.locator("#tray li")).toHaveCount(3);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  expect(await page.locator("#tray img").evaluateAll((all) => all.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true); // drawn from the server's own copies
  await expect(page.locator("#send")).toBeEnabled();
  await expect(page.locator("#send")).toHaveClass(/ready/);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to what survived the reload.");
  const mine = page.locator("#thread li.elle").last();
  await expect(mine).toContainText("made-up words not yet sent");
  await expect(mine.locator("img")).toHaveCount(3);
  // Sent: nothing of it is a draft any more — a reload brings back an empty box.
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  await expect(page.locator("#text")).toHaveValue("");
  await expect(page.locator("#tray li")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cuisine.draft"))).toBeNull();
});

test("two pages of hers open at once, each with a message that could not leave: both are stored, neither is lost (v2.63)", async ({ page, context }) => {
  await script([reply("A made-up reply to both."), reply("A made-up second reply to both.")]);
  const other = await context.newPage();
  let down = true;
  for (const p of [page, other]) {
    await p.route("**/api/message", (route) => (down ? route.abort("connectionfailed") : route.continue()));
    await p.goto(ME);
    await expect(p.locator("#thread li").first()).toBeVisible();
  }
  await page.fill("#text", "made-up words from the first page");
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await other.fill("#text", "made-up words from the second page");
  await other.click("#send");
  await expect(other.locator("#note")).toHaveText(WORDS["err.offline"]);
  // One list, by message id: the second page's message did not erase the first's.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cuisine.unsent") || "[]").map((u: { parts: { text: string }[] }) => u.parts[0]!.text))).toEqual(["made-up words from the first page", "made-up words from the second page"]);
  // The first page is closed before it could send; the second, back online, sends what it finds.
  await page.close();
  down = false;
  await other.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => {
    const thread = await (await other.request.get(`${ME}api/thread`)).json();
    return ["made-up words from the first page", "made-up words from the second page"].map((words) => thread.messages.filter((m: { text: string }) => m.text === words).length);
  }).toEqual([1, 1]);
  await expect.poll(() => other.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
  await other.close();
});

test("two pages opened on one draft of words alone, sent from both: one message, one answer; a box she emptied is another message, were it the same words", async ({ page, context }) => {
  const run = Math.random().toString(36).slice(2, 8), words = `made-up words on two pages ${run}`;
  await script([reply(`A made-up reply to one of them ${run}.`), reply(`A made-up reply too many ${run}.`)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const draftId = () => page.evaluate(() => JSON.parse(localStorage.getItem("cuisine.draft") ?? "{}").message);
  await page.fill("#text", words);
  const before = await draftId();
  await page.fill("#text", "");
  expect(await page.evaluate(() => localStorage.getItem("cuisine.draft"))).toBeNull();
  await page.fill("#text", words);
  expect(await draftId()).toMatch(/^[0-9a-f]{32}$/);
  expect(await draftId()).not.toBe(before);

  const other = await context.newPage();
  await other.goto(ME);
  await expect(other.locator("#thread li").first()).toBeVisible();
  await expect(other.locator("#text")).toHaveValue(words);
  const ids: string[] = [];
  for (const p of [page, other]) {
    p.on("request", (r) => { if (r.url().endsWith("/api/message")) ids.push(JSON.parse(r.postData() ?? "{}").id); });
    const stored = p.waitForResponse((r) => r.url().endsWith("/api/message"));
    await p.click("#send");
    expect((await stored).ok()).toBe(true);
    await expect.poll(async () => (await stub()).left).toBe(1);
    await expect(p.locator("#thread .unsent")).toHaveCount(0);
  }
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  const thread = await (await page.request.get(`${ME}api/thread`)).json();
  expect(thread.messages.filter((m: { text: string }) => m.text === words)).toHaveLength(1);
  expect((await stub()).left).toBe(1);
  await script([]);
  await other.close();
});

test("two pages opened on one draft, other words sent from each with no connection, the first page closed: both messages wait on the phone, and both are stored", async ({ page, context }) => {
  const run = Math.random().toString(36).slice(2, 8), one = `made-up words of one page ${run}`, two = `other made-up words of the next ${run}`;
  await script([reply(`A made-up reply ${run}.`), reply(`A made-up second reply ${run}.`)]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", one);
  const other = await context.newPage();
  await other.goto(ME);
  await expect(other.locator("#thread li").first()).toBeVisible();
  await expect(other.locator("#text")).toHaveValue(one);
  let down = true;
  for (const p of [page, other]) await p.route("**/api/message", (route) => (down ? route.abort("connectionfailed") : route.continue()));
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  await other.fill("#text", two);
  await other.click("#send");
  await expect(other.locator("#note")).toHaveText(WORDS["err.offline"]);
  expect(await other.evaluate(() => JSON.parse(localStorage.getItem("cuisine.unsent") || "[]").map((u: { parts: { text: string }[] }) => u.parts[0]!.text))).toEqual([one, two]);
  await page.close();
  down = false;
  await other.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => {
    const thread = await (await other.request.get(`${ME}api/thread`)).json();
    return [one, two].map((words) => thread.messages.filter((m: { text: string }) => m.text === words).length);
  }).toEqual([1, 1]);
  await expect.poll(() => other.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
  await other.close();
});

test("five photos in the tray: « Cinq photos, c'est le maximum. » above the box, gone at four; a card's quiet line touched starts the listening (v2.69)", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.setInputFiles("#photo", [await photo(page, 41), await photo(page, 42), await photo(page, 43), await photo(page, 44)]);
  await expect(page.locator("#tray li")).toHaveCount(4);
  // The line is read with the photos arrived, never while one is on its way: once they are, four are ready to send and
  // the box says so. « Cinq photos » is not said at four.
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveText(WORDS["box.ready"]);
  await page.setInputFiles("#photo", await photo(page, 45));
  await expect(page.locator("#tray li")).toHaveCount(5);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveText(WORDS["photo.full"]);
  await page.locator("#tray li").last().getByRole("button", { name: WORDS["photo.remove"] }).click();
  await expect(page.locator("#tray li")).toHaveCount(4);
  await expect(page.locator("#note")).toHaveText(WORDS["box.ready"]); // the full tray's line gone at four, the ready one back
  while (await page.locator("#tray li").count()) await page.locator("#tray li").first().getByRole("button", { name: WORDS["photo.remove"] }).click();
  // A draft with something missing: its quiet line is a button with the microphone's glyph; a touch does what « Parler » does.
  const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason, stop_sequence: null, usage } });
  await script([
    body([{ type: "tool_use", id: "toolu_gap", name: "save_draft", input: { recipe_id: null, title: "Made-up with a quiet line", category: null, serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: null, tip: null, story: null, photos: null, later: null, remove: [] } }], "tool_use"),
    body([{ type: "text", text: "A made-up reply that asks nothing." }], "end_turn"),
  ]);
  await page.fill("#text", "made-up: a recipe with gaps");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply that asks nothing.");
  // The reply asked nothing, but the line is quiet until she next opens her section: a reload is that opening.
  await page.reload();
  const quiet = page.locator("#thread li.card").last().locator("button.rc-gap");
  await expect(quiet.locator("svg.rc-gap-mic")).toHaveCount(1); // where « Parler » is drawn, the line carries its mark
  await expect(quiet).toHaveText(WORDS["gap.steps"]); // (its steps are missing: it is on her list, and is never recalled as « pas encore publiée »)
  expect(await quiet.evaluate((b) => [b.querySelector("svg") !== null, b.getBoundingClientRect().height >= 48])).toEqual([true, true]);
  const before = await page.evaluate(() => (window as any).__recognisers.length);
  await quiet.click();
  await expect(page.locator("#mic")).toHaveClass(/on/);
  expect(await page.evaluate(() => (window as any).__recognisers.length)).toBe(before + 1);
  await page.locator("#mic").click();
});

// The two signals are sent by the test: what a phone really sends when its sheet closes is a real iPhone's to show.
test("« Photo » touched and nothing chosen: the sheet closed and a choice with no file are each told to the site, apart; she sees nothing new, and a photo chosen next goes as ever (v2.189)", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const seen = events(page), none = () => seen.filter((e) => e.kind === "photo sans choix").map((e) => e.data);
  await page.fill("#text", "made-up words that stay");
  const looks = () => page.evaluate(() => [document.getElementById("note")!.hidden, document.getElementById("tray")!.hidden, (document.getElementById("text") as HTMLTextAreaElement).value, (document.getElementById("send") as HTMLButtonElement).disabled]);
  const before = await looks();
  await page.locator("#photo").evaluate((n) => { n.dispatchEvent(new Event("cancel", { bubbles: true })); });
  await expect.poll(none).toEqual([{ how: "cancel" }]);
  await page.locator("#photo").evaluate((n) => { n.dispatchEvent(new Event("change", { bubbles: true })); });
  await expect.poll(none).toEqual([{ how: "cancel" }, { how: "empty" }]);
  expect(await looks()).toEqual(before);
  await page.setInputFiles("#photo", await photo(page, 91));
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  expect(none()).toHaveLength(2);
});

test("a photo sent alone and stored, whose thread read then fails: it is read again, and « pas encore envoyé » goes without her doing anything", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // The send goes through; the two reads of her thread right after it fail; no turn runs, so nothing else would poll.
  let failing = 0;
  await page.route("**/api/thread*", (route) => (failing-- > 0 ? route.abort() : route.continue()));
  await page.route("**/api/message", async (route) => { failing = 2; await route.continue(); });
  await script([reply("A made-up reply to a photo sent alone.")]);
  await page.setInputFiles("#photo", await photo(page, 71));
  await expect(page.locator("#tray li")).toHaveCount(1);
  await page.click("#send");
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to a photo sent alone.", { timeout: 15000 });
  expect(failing).toBeLessThanOrEqual(0);
  await page.unroute("**/api/thread*");
  await page.unroute("**/api/message");
});

test("the turn has ended and the one read of her thread that follows fails: her page goes on asking — the reply shows, the dots go (the review of the hand-over, fix 4)", async ({ page }) => {
  await script([{ ...reply("A made-up reply read at the second try."), delayMs: 1200 }]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Once her page has been told the turn is over, the next read of her thread is cut; the ones after pass.
  let cut = 0;
  await page.route("**/api/turn/*", async (route) => {
    const response = await route.fetch();
    if (cut === 0 && (await response.json()).status !== "en cours") cut = 1;
    await route.fulfill({ response });
  });
  await page.route("**/api/thread*", (route) => (cut === 1 ? (cut = 2, route.abort("connectionfailed")) : route.continue()));
  await page.fill("#text", "made-up words whose answer is read late");
  await page.click("#send");
  await expect(page.locator("#wait")).toBeVisible();
  await expect.poll(() => cut, { timeout: 20_000 }).toBe(2);
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply read at the second try.", { timeout: 20_000 });
  await expect(page.locator("#wait")).toHaveCount(0);
  await page.unroute("**/api/turn/*");
  await page.unroute("**/api/thread*");
});

test("a sign-in this phone no longer has, met on a send: the code screen (the review's m15)", async ({ page }) => {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.route("**/api/message", (route) => route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"signin"}' }));
  await page.route("**/porte", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>made-up code screen</title>" }));
  await page.fill("#text", "made-up words sent with no sign-in left");
  await page.click("#send");
  await expect(page).toHaveURL(/\/porte$/);
});

test("the service gives nothing: the listening ends and its own line shows above the box", async ({ page }) => {
  await page.addInitScript(STAND_IN);
  await page.goto(ME);
  await page.locator("#mic").click();
  await page.evaluate(() => (window as any).__recognisers[0].onerror());
  await expect(page.locator("#mic")).not.toHaveClass(/on/);
  await expect(page.locator("#note")).toHaveText(WORDS["err.mic"]);
  await page.locator("#mic").click(); // touched again, the line goes
  await expect(page.locator("#note")).toBeHidden();
});

test("every listening leaves a record on the site: its number in the page's life, what ended the one before, each step the phone tells with its milliseconds — and never a word of hers", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(STAND_IN);
  await script([reply("A made-up reply to a dictation.")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const seen = events(page);
  const records = () => seen.filter((e) => e.kind === "micro").map((e) => e.data as Record<string, any>);
  const phone = (which: number, name: string, e?: object) => page.evaluate(([n, name, e]) => (window as any).__recognisers[n as number][name as string]?.(e), [which, name, e ?? null] as const);
  const mic = page.locator("#mic");
  const MARK = "zzmarqueurzz";
  // The first listening: the phone tells each step; she says something; « Envoyer » lets it go; the phone then says it has ended.
  await mic.click();
  for (const name of ["onstart", "onaudiostart", "onsoundstart", "onspeechstart"]) await phone(0, name);
  await page.evaluate((words) => (window as any).__recognisers[0].onresult({ results: [Object.assign([{ transcript: words }], { isFinal: false })] }), `${MARK} des mots inventés`);
  await page.evaluate((words) => (window as any).__recognisers[0].onresult({ results: [Object.assign([{ transcript: words }], { isFinal: true })] }), `${MARK} des mots inventés, dits`);
  await expect(page.locator("#text")).toHaveValue(`${MARK} des mots inventés, dits`);
  await page.click("#send");
  for (const name of ["onspeechend", "onsoundend", "onaudioend", "onend"]) await phone(0, name);
  await expect.poll(() => records().filter((r) => r.last).length).toBe(1);
  const first = records().find((r) => r.last)!; // (the tests' browser presents an Android phone, where « Parler » is drawn: « other »)
  expect(first).toMatchObject({ n: 1, standalone: false, device: "other", turn: false, results: 2, last: true, before: { how: "none", asked_ms_ago: null, ended_ms_ago: null } });
  expect(first.steps.map((s: { step: string }) => s.step)).toEqual(["created", "start called", "start", "audiostart", "soundstart", "speechstart", "result", "result", "abort (send)", "speechend", "soundend", "audioend", "end"]);
  expect(first.steps.filter((s: { step: string }) => s.step === "result")).toMatchObject([{ count: 1, final: false, chars: `${MARK} des mots inventés`.length, kept: true }, { count: 1, final: true, kept: true }]);
  expect(first.steps.every((s: { ms: number }) => Number.isInteger(s.ms) && s.ms >= 0)).toBe(true);
  expect(first.steps.at(-1)).toMatchObject({ step: "end", hers: false }); // let go by the send before its end came
  // The second: its record says what ended the first, how long ago it was asked and how long ago the phone said so; a turn runs.
  await mic.click();
  await phone(1, "onstart");
  await page.evaluate(() => (window as any).__recognisers[1].onerror({ error: "audio-capture", message: "a made-up message of the phone's" }));
  await expect.poll(() => records().some((r) => r.n === 2)).toBe(true);
  const second = records().filter((r) => r.n === 2).at(-1)!;
  expect(second.before.how).toBe("abort (send)");
  expect([second.before.asked_ms_ago >= second.before.ended_ms_ago, second.before.ended_ms_ago >= 0]).toEqual([true, true]);
  expect(second.steps.at(-1)).toMatchObject({ step: "error", error: "audio-capture", message: "a made-up message of the phone's", hers: true });
  expect(second.last).toBe(false); // an error is told at once: an `end` may never follow
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply to a dictation." })).toHaveCount(1, { timeout: 25_000 });
  // The third: stopped by her touch — the stand-in ends it at once — and a start the phone refuses.
  await mic.click();
  await mic.click();
  await expect.poll(() => records().some((r) => r.n === 3 && r.last)).toBe(true);
  expect(records().find((r) => r.n === 3 && r.last)!.steps.map((s: { step: string }) => s.step)).toEqual(["created", "start called", "stop (touch)", "end"]);
  await page.evaluate(() => { (window as any).__startRefuses = true; });
  await mic.click();
  await expect.poll(() => records().some((r) => r.n === 4)).toBe(true);
  expect(records().find((r) => r.n === 4)).toMatchObject({ last: true, before: { how: "stop (touch)" } });
  expect(records().find((r) => r.n === 4)!.steps.at(-1)).toMatchObject({ step: "start threw", name: "Error", message: "made-up refusal to start" });
  // The page closed while it listens: the record leaves with it.
  await page.evaluate(() => { (window as any).__startRefuses = false; });
  await mic.click();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => records().some((r) => r.n === 5 && r.last)).toBe(true);
  expect(records().find((r) => r.n === 5 && r.last)!.steps.at(-1)).toMatchObject({ step: "abort (pagehide)" });
  // Never a word of hers, in any record.
  expect(JSON.stringify(records())).not.toContain(MARK);
  expect(JSON.stringify(records())).not.toContain("inventés");
  await page.fill("#text", "");
});

test("a sent message written back into her box (v2.106, row 10): short ones are left; a long one is taken off once, and its second arrival stays; each removal is an event of lengths, no word", async ({ page }) => {
  const events: { kind: string; data: Record<string, unknown> }[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/event")) events.push(JSON.parse(r.postData() ?? "{}")); });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const box = page.locator("#text"), run = Math.random().toString(36).slice(2, 8);
  /** Words that arrive whole, as the phone's dictation or a refill writes them. */
  const arrive = (words: string) => page.evaluate((w) => { const t = document.getElementById("text") as HTMLTextAreaElement; t.value = w; t.dispatchEvent(new InputEvent("input", { inputType: "insertReplacementText", data: w, bubbles: true })); }, words);
  let sends = 0; // each reply its own words: « Oui » and « Non » are the same length
  const send = async (words: string) => {
    const answer = `A made-up reply ${run}, number ${++sends}.`;
    await script([reply(answer)]);
    await page.fill("#text", words);
    await page.click("#send");
    await expect(box).toHaveValue("");
    return answer;
  };
  for (const [sent, again] of [["Oui", "Oui"], ["Non", "Non"], ["Pour six", "Pour six"], ["Oui", "Oui, et ajoute du sel"]] as const) {
    const answer = await send(sent);
    await arrive(again);
    await expect(box, `${sent} → ${again}`).toHaveValue(again);
    await expect(page.locator("#thread li.chat").filter({ hasText: answer })).toHaveCount(1, { timeout: 25_000 });
    await page.fill("#text", "");
  }
  expect(events.filter((e) => e.kind === "reprise")).toEqual([]);
  const twelve = `un deux trois quatre cinq six sept huit neuf dix onze ${run}`;
  const last = await send(twelve);
  await arrive(twelve);
  await expect(box).toHaveValue(""); // taken off…
  await arrive(twelve);
  await expect(box).toHaveValue(twelve); // …once: the second is hers
  await expect.poll(() => events.filter((e) => e.kind === "reprise").length).toBe(1);
  const seen = events.find((e) => e.kind === "reprise")!.data;
  expect(seen).toMatchObject({ sent: twelve.length, words: 12, kept: 0, after_ms: expect.any(Number) });
  expect(JSON.stringify(seen)).not.toContain(run);
  await page.fill("#text", "");
  // Its last answer has landed: a turn left running would meet the next test's own script.
  await expect(page.locator("#thread li.chat").filter({ hasText: last })).toHaveCount(1, { timeout: 25_000 });
});
