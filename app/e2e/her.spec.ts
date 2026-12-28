// Her page in Chromium at a phone's size (design/architecture.md §17 and design/decisions.md): the nokey page; a photo
// redrawn on the page, stored, and the turn's two calls answered by the stub, the reply drawn; a photo the page cannot
// redraw sent as an original; her return a read, never a resend. Each page checked for accessibility (WCAG A and AA).
// Desktop Chromium only: what an iPhone does is design/decisions.md's, on the real phone.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, whole } from "./fixtures.mjs";

const ME = "/cuisine/";

const reply = (content: object[], stopReason = "end_turn") => ({
  body: {
    id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason: stopReason, stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  },
});

/** A save_draft input as the strict schema makes it: every field present, null when not given. */
const NOT_GIVEN = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };

/** What her page reports of each photo it sends (the `photo` event, design/architecture.md §12). */
function photoReports(page: Page): Record<string, any>[] {
  const seen: Record<string, any>[] = [];
  page.on("request", (r) => {
    if (!r.url().endsWith("/api/event")) return;
    const event = JSON.parse(r.postData() ?? "{}");
    if (event.kind === "photo") seen.push(event.data);
  });
  return seen;
}

async function script(steps: object[]) {
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
}

async function stub(): Promise<{ sent: { messages: { content: { type: string; text?: string }[] }[] }[]; left: number; unscripted: number }> {
  return (await fetch(`${STUB}/__stub/sent`)).json();
}

/** The photos a request carries as her new ones — not those of the test before, shown once more since no recipe holds them (§8, v2.21). */
const newPhotos = (request: { messages: { content: { type: string; text?: string }[] }[] }) =>
  request.messages[0]!.content.filter((b) => b.type === "text" && /^Photo \w+, sent with her new messages:$/.test(b.text ?? ""));

async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

/** A made-up JPEG drawn by the browser itself: a plain red rectangle. */
async function madeUpJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(async ([w, h]) => {
    const canvas = document.createElement("canvas");
    canvas.width = w!;
    canvas.height = h!;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#c33";
    g.fillRect(0, 0, w!, h!);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9));
    let text = "";
    for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
    return btoa(text);
  }, [width, height]);
  return Buffer.from(base64, "base64");
}

function setVisibility(page: Page, state: "hidden" | "visible") {
  return page.evaluate((s) => {
    Object.defineProperty(document, "visibilityState", { value: s, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}


test("the readers' home shows its title, and its page passes the accessibility check", async ({ page }) => {
  // (Its empty-book line is held by the unit tests: the browser tests before this one publish a recipe.)
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText(WORDS["fam.title"]);
  await accessible(page);
});

test("a photo and words: redrawn to 2,048 px, stored, two calls with the tool, the reply drawn", async ({ page }) => {
  await script([
    reply([{ type: "tool_use", id: "toolu_e2e", name: "save_draft", input: { ...NOT_GIVEN, title: "Made-up recipe" } }], "tool_use"),
    reply([{ type: "text", text: "A made-up reply." }]),
  ]);
  await page.goto(ME);
  await expect(page.locator("h1")).toHaveText(WORDS["head.title"]);
  await accessible(page);
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 3000, 2000) });
  await page.fill("#text", "made-up words");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply.");
  // Her thread is redrawn when the reply comes: the photo is read once it has loaded in the thread as it then stands.
  const photo = page.locator("#thread li.elle img").last();
  // In her thread, its small copy; at the address the viewer opens, the photo as it was stored.
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => (img.complete ? [img.naturalWidth, img.naturalHeight] : null))).toEqual([720, 480]);
  expect(await photo.evaluate(async (img: HTMLImageElement) => {
    const large = new Image();
    large.src = img.src.replace(/\/720$/, "");
    await large.decode();
    return [large.naturalWidth, large.naturalHeight];
  })).toEqual([2048, 1365]);
  const { sent, left, unscripted } = await stub();
  expect([sent.length, left, unscripted]).toEqual([2, 0, 0]);
  expect(newPhotos(sent[0]!)).toHaveLength(1);
  await expect(page.locator("#wait")).toBeHidden();
});

// Safari gave the page a JPEG and the redraw gave nothing. Chromium cannot show why, so
// each way of reading and of writing a photo is taken away in turn here, and the photo must still reach the model.
for (const [name, broken, how] of [
  ["createImageBitmap refuses the file", () => { window.createImageBitmap = () => Promise.reject(new Error("made-up refusal")); }, "img"],
  ["createImageBitmap is not there", () => { Object.defineProperty(window, "createImageBitmap", { value: undefined }); }, "img"],
  ["the upright option is refused", () => {
    const real = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((file: Blob, options?: object) => (options ? Promise.reject(new Error("made-up refusal")) : real(file))) as typeof createImageBitmap;
  }, "bitmap"],
  ["toBlob gives nothing", () => { HTMLCanvasElement.prototype.toBlob = function (done: BlobCallback) { done(null); }; }, "bitmap-upright"],
  // A failure after the decode — at the draw — is no dead end: the next way is tried (the review, finding 2).
  ["a bitmap cannot be drawn", () => {
    const real = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, source: CanvasImageSource, ...rest: number[]) {
      if (source instanceof ImageBitmap) throw new Error("made-up refusal");
      return (real as (...all: unknown[]) => void).call(this, source, ...rest);
    } as typeof real;
  }, "img"],
] as const) {
  test(`a photo is still redrawn and reaches the model when ${name}`, async ({ page }) => {
    await script([reply([{ type: "text", text: "A made-up reply." }])]);
    const reports = photoReports(page);
    await page.goto(ME);
    const buffer = await madeUpJpeg(page, 1200, 900);
    await page.evaluate(broken); // her page reads each of these when it redraws, not before
    await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer });
    await page.click("#send"); // a photo with no words goes too
    await expect.poll(() => reports.length).toBe(1);
    await expect.poll(async () => (await stub()).sent.length).toBe(1);
    const { sent } = await stub();
    expect(newPhotos(sent[0]!)).toHaveLength(1);
    expect(reports[0]).toMatchObject({ redrawn: true, stored: "photo", how, width: 1200, height: 900 });
    expect(reports[0]!.redrawn_head).toMatch(/^ffd8ff/);
    expect(reports[0]!.why.length).toBeGreaterThan(0); // what failed on the way is said, for the next run on a real iPhone
  });
}

/** A JPEG with an Exif block saying « turned a quarter » (orientation 6), as a phone held upright writes it. */
function withOrientation6(jpeg: Buffer): Buffer {
  const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif]), jpeg.subarray(2)]);
}

test("a photo with an Exif block and a quarter turn is redrawn upright, stored as a photo, and reaches the model", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  const reports = photoReports(page);
  await page.goto(ME);
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: withOrientation6(await madeUpJpeg(page, 1200, 900)) });
  await page.click("#send");
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toMatchObject({ redrawn: true, stored: "photo", width: 900, height: 1200 });
  expect(reports[0]!.head).toMatch(/^ffd8ffe1....457869660000/); // what the phone gave did carry the block
  await expect.poll(async () => (await stub()).sent.length).toBe(1);
  // Her thread is redrawn once the message is stored: wait for this photo, not the one of the message before it.
  const shown = page.locator("#thread li.elle").last().locator("img");
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => (img.complete ? [img.naturalWidth, img.naturalHeight] : null))).toEqual([540, 720]); // its small copy, upright too
});

for (const outage of [500, 503, 429]) {
test(`a photo's put answered ${outage} is an outage: said above the box, nothing filed as unreadable, tried again under the same id, one message`, async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const puts: string[] = [];
  const posts: string[] = [];
  let failures = 1;
  await page.route("**/api/photo/*", async (route) => {
    puts.push(route.request().url());
    if (failures-- > 0) return route.fulfill({ status: outage, contentType: "application/json", body: "{}" });
    return route.continue();
  });
  page.on("request", (r) => {
    if (r.url().includes("/api/original/")) puts.push(r.url());
    if (r.url().endsWith("/api/message")) posts.push(r.postData() ?? "");
  });
  const mine = page.locator("#thread li.elle");
  await expect(page.locator("#thread li").first()).toBeVisible(); // the thread is read before her messages are counted
  const before = await mine.count();
  // The photo starts its way the moment it is chosen: its put fails, the ring keeps turning and the arrow waits.
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 800, 600) });
  await page.fill("#text", "made-up words on a weak connection");
  await expect(page.locator("#box #note")).toHaveText(WORDS["err.offline.photo"]);
  await expect(page.locator("#box #note")).toBeInViewport(); // inside the box, so the box never hides it
  await expect(page.locator("#tray .tile.going .ring")).toHaveCount(1);
  await expect(page.locator("#send")).toBeDisabled(); // a message never leaves before its photo has arrived
  await expect(page.locator("#text")).toHaveValue("made-up words on a weak connection"); // her words are still in the box
  expect(posts).toHaveLength(0);
  // The connection returns: the same photo goes again by itself, under the same id; then she sends.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("#tray .tile .ring")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveText(WORDS["box.ready"]);
  await page.click("#send");
  await expect.poll(async () => (await stub()).sent.length).toBe(1);
  await expect(page.locator("#note")).toBeHidden();
  await expect(mine).toHaveCount(before + 1);
  expect(puts).toHaveLength(2);
  expect(puts[0]).toBe(puts[1]); // the same photo id both times, and never the original's route
  expect(puts[0]).toContain("/api/photo/");
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0]!).photo_ids).toEqual([puts[0]!.split("/").pop()]);
});
}

/** Her messages as the server holds them, newest last. */
async function herTexts(page: Page): Promise<string[]> {
  const thread = await (await page.request.get(whole(`${ME}api/thread`))).json();
  return thread.messages.filter((m: { who: string }) => m.who === "elle").map((m: { text: string }) => m.text);
}

test("words she adds after a failed sending are not lost: both texts are stored, each a message of its own", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }]), reply([{ type: "text", text: "A second made-up reply." }])]);
  await page.goto(ME);
  const ids: string[] = [];
  let cut = 1;
  await page.route("**/api/message", (route) => {
    ids.push(JSON.parse(route.request().postData() ?? "{}").id);
    return cut-- > 0 ? route.abort("connectionfailed") : route.continue();
  });
  await page.fill("#text", "made-up first words");
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline"]);
  // What she sent waits in her thread as her own message, « pas encore envoyé » under it, and the box is hers again.
  await expect(page.locator("#thread li.elle").last()).toContainText("made-up first words");
  await expect(page.locator("#thread li.elle .unsent")).toHaveText(WORDS["msg.unsent"]);
  await expect(page.locator("#text")).toHaveValue("");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cuisine.unsent")!)[0].parts[0].text)).toBe("made-up first words");
  await page.fill("#text", "and made-up words added after");
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).slice(-2)).toEqual(["made-up first words", "and made-up words added after"]);
  await expect(page.locator("#thread li.elle .unsent")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cuisine.unsent"))).toBeNull();
  await expect(page.locator("#text")).toHaveValue("");
  await expect(page.locator("#note")).toBeHidden();
  expect(ids).toHaveLength(3);
  expect(ids[0]).toBe(ids[1]); // the same message, tried again under its id
  expect(ids[2]).not.toBe(ids[0]); // what she added: a new id, never the old one
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("a message the server refuses is no outage: it is let go, her words stay in the box, and her next message goes", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const before = await herTexts(page);
  const posts: string[] = [];
  let refusals = 1;
  await page.route("**/api/message", (route) => {
    posts.push(route.request().postData() ?? "");
    return refusals-- > 0 ? route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"bad_message"}' }) : route.continue();
  });
  await page.fill("#text", "made-up refused words");
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.refused"]);
  await expect(page.locator("#text")).toHaveValue("made-up refused words");
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("focus")); });
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(1); // never tried again by itself
  expect(await herTexts(page)).toEqual(before);
  await page.fill("#text", "made-up words after the refusal");
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).at(-1)).toBe("made-up words after the refusal");
  expect(JSON.parse(posts[1]!).id).not.toBe(JSON.parse(posts[0]!).id);
  await expect(page.locator("#note")).toBeHidden();
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("two pages on one draft: the second one's words, their photo with them, leave by themselves under an id of their own, each message stored once and nothing said; a page closed in between too; refused twice, they are back in her box (v2.172 C)", async ({ page }) => {
  const answers = (n: number) => script(Array.from({ length: n }, (_, i) => reply([{ type: "text", text: `A made-up reply ${i}.` }])));
  await answers(2);
  await page.goto(ME);
  const posts: { id: string; text: string; photo_ids: string[] }[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/message")) posts.push(JSON.parse(r.postData() ?? "{}")); });
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 600, 400) });
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await page.fill("#text", "made-up words of the first page");
  const draft = await page.evaluate(() => localStorage.getItem("cuisine.draft"));
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).at(-1)).toBe("made-up words of the first page");
  await expect.poll(async () => (await stub()).left).toBe(1);
  /** The other page, opened on the draft as it was: the same photo, the same id, other words. */
  const other = async (words: string) => {
    await page.evaluate((d) => localStorage.setItem("cuisine.draft", d!), draft);
    await page.reload();
    await expect(page.locator("#tray .tile")).toHaveCount(1);
    await page.fill("#text", words);
    posts.length = 0;
    await page.click("#send");
  };
  const unsent = () => page.evaluate(() => localStorage.getItem("cuisine.unsent"));
  const first = JSON.parse(draft!).message as string;

  await other("made-up words of the second page");
  await expect.poll(async () => (await herTexts(page)).slice(-2)).toEqual(["made-up words of the first page", "made-up words of the second page"]);
  expect(posts.map((p) => [p.id === first, p.text, p.photo_ids.length])).toEqual([[true, "made-up words of the second page", 1], [false, "made-up words of the second page", 1]]);
  await expect(page.locator("#note")).not.toHaveText(WORDS["err.refused"]);
  await expect(page.locator("#text")).toHaveValue("");
  await expect.poll(async () => (await stub()).left).toBe(0);
  expect(await unsent()).toBeNull();

  // Closed after the refusal, before the second sending is answered: opened again, it goes once.
  await answers(1);
  let sent = 0;
  await page.route("**/api/message", (route) => (++sent === 2 ? route.abort("connectionfailed") : route.continue()));
  await other("made-up words of a page closed too soon");
  await expect.poll(() => sent).toBe(2);
  await expect.poll(async () => JSON.parse((await unsent()) ?? "[]").map((u: { parts: { id: string }[] }) => u.parts[0]!.id === first)).toEqual([false]);
  await page.unroute("**/api/message");
  await page.reload();
  await expect.poll(async () => (await stub()).left).toBe(0);
  await expect.poll(async () => (await herTexts(page)).filter((words) => words === "made-up words of a page closed too soon").length).toBe(1);
  await expect.poll(unsent).toBeNull();

  // Refused under the new id as well: the road of any refusal.
  await page.route("**/api/message", (route) => route.fulfill({ status: 409, contentType: "application/json", body: '{"error":"other_words"}' }));
  await other("made-up words refused twice");
  await expect(page.locator("#note")).toHaveText(WORDS["err.refused"]);
  await expect(page.locator("#text")).toHaveValue("made-up words refused twice");
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  expect(posts).toHaveLength(2);
  expect(await unsent()).toBeNull();
  await page.unroute("**/api/message");
  await page.locator("#tray .unpick").click();
  await page.fill("#text", "");
});

test("two pages open at once on one draft: a message both of them hold is stored once under its new id, and answered once; the same words with one photo more are a message of their own, both photos in it", async ({ page }) => {
  const answer = (n: number) => reply([{ type: "text", text: `A made-up reply to two pages, ${n}.` }]);
  const online = (p: Page) => p.evaluate(() => window.dispatchEvent(new Event("online")));
  const posted = (p: Page) => { const seen: { id: string; photo_ids: string[] }[] = []; p.on("request", (r) => { if (r.url().endsWith("/api/message")) seen.push(JSON.parse(r.postData() ?? "{}")); }); return seen; };
  const unsent = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem("cuisine.unsent") ?? "[]").length);
  const run = Date.now();
  await page.goto(ME);
  const made = await madeUpJpeg(page, 600, 400), choose = (p: Page) => p.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: made });
  /** The first page's draft with a photo, and a second page opened on it. */
  const both = async (words: string) => {
    await choose(page);
    await expect(page.locator("#tray .ring")).toHaveCount(0);
    await page.fill("#text", words);
    const second = await page.context().newPage();
    await second.goto(ME);
    await expect(second.locator("#tray .tile")).toHaveCount(1);
    await expect(second.locator("#thread li").first()).toBeVisible();
    return second;
  };

  // The second page's words wait for the connection, in the list the two share: the first page finds them, and each sends them.
  let second = await both(`made-up words of the first page ${run}`);
  await script([answer(1), answer(2), answer(3)]);
  await page.click("#send");
  await expect.poll(async () => (await stub()).left).toBe(2);
  await second.route("**/api/message", (route) => route.abort("connectionfailed"));
  const words = `made-up words both pages hold ${run}`;
  await second.fill("#text", words);
  await second.click("#send");
  await expect(second.locator("#note")).toHaveText(WORDS["err.offline"]);
  const one = posted(page), two = posted(second);
  await online(page);
  await expect.poll(async () => (await stub()).left).toBe(1);
  expect(one).toHaveLength(2); // refused under the old id, stored under the new
  await second.unroute("**/api/message");
  await online(second);
  await expect.poll(() => two.at(-1)?.id).toBe(one.at(-1)!.id);
  await expect(second.locator("#thread .unsent")).toHaveCount(0);
  await expect.poll(() => unsent(second)).toBe(0);
  expect((await herTexts(second)).filter((w) => w === words)).toHaveLength(1);
  expect((await stub()).left).toBe(1); // one answer, not two
  await second.close();
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();

  // The same words, one photo more: her thread, read before the message is tried again, holds the first page's, not this one.
  const same = `made-up words with a photo more ${run}`;
  second = await both(same);
  await script([answer(4), answer(5)]);
  await page.click("#send");
  await expect.poll(async () => (await stub()).left).toBe(1);
  await choose(second);
  await expect(second.locator("#tray .tile")).toHaveCount(2);
  await expect(second.locator("#tray .ring")).toHaveCount(0);
  const sent = posted(second);
  await second.route("**/api/message", (route) => route.abort("connectionfailed"));
  await second.click("#send");
  await expect(second.locator("#note")).toHaveText(WORDS["err.offline"]);
  await online(second); // read again: the first page's message is in her thread
  await expect.poll(() => second.locator("#thread li.elle", { hasText: same }).count()).toBe(2);
  await second.unroute("**/api/message");
  await online(second);
  await expect.poll(async () => (await stub()).left).toBe(0);
  expect(sent.at(-1)!.photo_ids).toHaveLength(2);
  await expect.poll(async () => (await herTexts(second)).filter((w) => w === same).length).toBe(2);
  await expect.poll(() => unsent(second)).toBe(0);
  await second.close();
});

test("a photo the server refuses (413) is never tried again: the photo's own line, nothing to originals/, and the rest of her message goes", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const puts: string[] = [];
  const posts: { photo_ids: string[] }[] = [];
  await page.route("**/api/photo/*", (route) => {
    puts.push(route.request().url());
    return route.fulfill({ status: 413, contentType: "application/json", body: '{"error":"size"}' });
  });
  page.on("request", (r) => {
    if (r.url().includes("/api/original/")) puts.push(r.url());
    if (r.url().endsWith("/api/message")) posts.push(JSON.parse(r.postData() ?? "{}"));
  });
  const reports = photoReports(page);
  // Refused at the pick: its tile drained of colour, no ring, its own line above the box — before she sends anything.
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 600, 400) });
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kind"]);
  await expect(page.locator("#tray .tile.dead")).toHaveCount(1);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await page.fill("#text", "made-up words with a refused photo");
  await page.click("#send");
  await expect(page.locator("#note")).toBeHidden(); // the pick's line goes when her message leaves
  await expect.poll(async () => (await herTexts(page)).at(-1)).toBe("made-up words with a refused photo");
  await expect(page.locator("#text")).toHaveValue("");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForTimeout(500);
  expect(puts).toHaveLength(1); // one put, never the original's route, no second try
  expect(posts.map((p) => p.photo_ids)).toEqual([[]]); // her words went, without the refused photo
  expect(reports[0]).toMatchObject({ refused: 413, stored: "refused" });
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("a message refused with its photo gives back both: the photo is in the tray again, and goes with her words at her next touch", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const posts: { id: string; photo_ids: string[] }[] = [];
  let refusals = 1;
  await page.route("**/api/message", (route) => {
    posts.push(JSON.parse(route.request().postData() ?? "{}"));
    return refusals-- > 0 ? route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"bad_message"}' }) : route.continue();
  });
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 600, 400) });
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await page.fill("#text", "made-up refused words beside a photo");
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.refused"]);
  await expect(page.locator("#text")).toHaveValue("made-up refused words beside a photo");
  await expect(page.locator("#tray .tile")).toHaveCount(1);
  await expect(page.locator("#tray .ring")).toHaveCount(0);
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).at(-1)).toBe("made-up refused words beside a photo");
  expect(posts[1]!.photo_ids).toEqual(posts[0]!.photo_ids);
  expect(posts[1]!.photo_ids).toHaveLength(1);
  expect(posts[1]!.id).not.toBe(posts[0]!.id);
  await expect(page.locator("#tray")).toBeHidden();
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("a photo whose file the phone cannot read is let go at the third try, tries close together counting as one: its own line, and her words can leave", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.clock.install();
  let tries = 0;
  // A file whose bytes are gone: reading it fails, it is no image, and its upload never leaves.
  await page.addInitScript(() => { Blob.prototype.arrayBuffer = () => Promise.reject(new Error("a made-up unreadable file")); });
  await page.route("**/api/original/*", (route) => { tries += 1; return route.abort("failed"); });
  await page.goto(ME);
  await page.setInputFiles("#photo", { name: "made-up.heic", mimeType: "image/heic", buffer: Buffer.from("made-up bytes, no image") });
  await page.fill("#text", "made-up words beside an unreadable photo");
  await expect(page.locator("#note")).toHaveText(WORDS["err.offline.photo"]);
  await expect(page.locator("#send")).toBeDisabled();
  // Several signals of one return, a few moments apart: tried each time, and still hers.
  await expect.poll(async () => { await page.evaluate(() => window.dispatchEvent(new Event("online"))); return tries; }).toBeGreaterThanOrEqual(4);
  await page.waitForTimeout(300);
  await expect(page.locator("#tray .tile.dead")).toHaveCount(0);
  await expect(page.locator("#tray .ring")).toHaveCount(1);
  // By itself, every 20 seconds: the third that counts lets it go.
  await expect.poll(async () => { await page.clock.runFor(21_000); return page.locator("#tray .tile.dead").count(); }).toBe(1);
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kind"]);
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).at(-1)).toBe("made-up words beside an unreadable photo");
  await expect.poll(async () => (await stub()).left).toBe(0);
});

test("a refused photo sent alone leaves no message to send: the photo's line, and nothing posted", async ({ page }) => {
  await script([]);
  await page.goto(ME);
  const posts: string[] = [];
  await page.route("**/api/photo/*", (route) => route.fulfill({ status: 413, contentType: "application/json", body: '{"error":"size"}' }));
  page.on("request", (r) => { if (r.url().endsWith("/api/message")) posts.push(r.url()); });
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 600, 400) });
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kind"]);
  await expect(page.locator("#send")).toBeDisabled(); // nothing of hers can be sent: the arrow stays quiet
  // « × » takes the tile away, and the line with it; she takes another.
  await page.locator("#tray .unpick").click();
  await expect(page.locator("#tray")).toBeHidden();
  await expect(page.locator("#note")).toBeHidden();
  expect(posts).toHaveLength(0);
});

test("she is never refused for length: 45,000 characters go as three messages, in order, cut at a space, and get one reply", async ({ page }) => {
  // Every part but the last is posted with « more » and opens no turn; the last part's turn takes all three, in one run.
  await script([reply([{ type: "text", text: "A made-up reply to the whole text." }])]);
  await page.goto(ME);
  const more: unknown[] = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/message")) more.push(JSON.parse(r.postData() ?? "{}").more); });
  const before = (await herTexts(page)).length;
  const long = Array.from({ length: 5000 }, (_, i) => `mot${String(i).padStart(5, "0")}`).join(" ");
  expect(long.length).toBe(44_999);
  await page.fill("#text", long);
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).length).toBe(before + 3);
  const sent = (await herTexts(page)).slice(-3);
  expect(sent.join(" ")).toBe(long);
  for (const part of sent) expect(part.length).toBeLessThanOrEqual(20_000);
  await expect(page.locator("#text")).toHaveValue("");
  await expect.poll(async () => (await stub()).left, { timeout: 15_000 }).toBe(0);
  const calls = (await stub()).sent as unknown as { messages: { content: { text?: string }[] }[] }[];
  expect(more).toEqual([true, true, undefined]);
  expect(calls).toHaveLength(1); // one turn, one run, one reply — never a reply to a fragment
  const asked = calls[0]!.messages[0]!.content.map((b) => b.text ?? "").join("\n").split("Her new messages, to answer now:")[1]!;
  expect(asked).toContain("mot00000");
  expect(asked).toContain("mot04999");
});

test("a later part of a long text refused: the box gets that part and those after it, and her next tap stores nothing twice", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply to the whole text." }])]);
  await page.goto(ME);
  const before = (await herTexts(page)).length;
  const long = Array.from({ length: 5000 }, (_, i) => `mot${String(i).padStart(5, "0")}`).join(" ");
  let posts = 0;
  // The second part is refused, after she has added words while it was being sent.
  await page.route("**/api/message", async (route) => {
    if (++posts !== 2) return route.continue();
    await page.evaluate(() => { (document.getElementById("text") as HTMLTextAreaElement).value += " Et du sel."; });
    await route.fulfill({ status: 400, contentType: "application/json", body: '{"error":"bad_message"}' });
  });
  await page.fill("#text", long);
  await page.click("#send");
  await expect(page.locator("#note")).toHaveText(WORDS["err.refused"]);
  const [first] = (await herTexts(page)).slice(before);
  expect((await herTexts(page)).length).toBe(before + 1);
  // Parts two and three, never the first again, then what she added — after one space, not two.
  await expect(page.locator("#text")).toHaveValue(`${long.slice(first!.length + 1)} Et du sel.`);
  await page.click("#send");
  await expect.poll(async () => (await herTexts(page)).length).toBe(before + 3);
  expect((await herTexts(page)).slice(before).join(" ")).toBe(`${long} Et du sel.`);
  await expect(page.locator("#text")).toHaveValue("");
  await expect.poll(async () => (await stub()).left).toBe(0);
  expect((await stub()).sent).toHaveLength(1);
});

test("several photos in one message: each redrawn and stored, all of them sent to the model, five at most", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const files = [];
  for (let i = 0; i < 6; i++) files.push({ name: `made-up-${i}.jpg`, mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 400 + i, 300) });
  await page.setInputFiles("#photo", files);
  await page.click("#send");
  await expect.poll(async () => (await stub()).sent.length).toBe(1);
  await expect(page.locator("#thread li.elle").last().locator("img")).toHaveCount(5);
  expect(newPhotos((await stub()).sent[0]!)).toHaveLength(5);
  expect((await stub()).sent[0]!.messages[0]!.content.filter((b) => b.type === "image").length).toBeLessThanOrEqual(10); // ten images a request at most
});

test("a second pick before she sends adds to the first, never replaces it — five in all at most", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply." }])]);
  await page.goto(ME);
  const pick = async (from: number, count: number) => {
    const files = [];
    for (let i = from; i < from + count; i++) files.push({ name: `made-up-${i}.jpg`, mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 500 + i, 300) });
    await page.setInputFiles("#photo", files);
  };
  await pick(0, 2);
  await pick(2, 1);
  await pick(3, 4); // seven chosen in all: the sixth and the seventh are not taken
  await page.click("#send");
  await expect.poll(async () => (await stub()).sent.length).toBe(1);
  const shown = page.locator("#thread li.elle").last().locator("img");
  await expect(shown).toHaveCount(5);
  // In the order she picked them: the widths 500 to 504.
  await expect.poll(() => shown.evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([500, 501, 502, 503, 504]);
});

test("the first read of her thread fails (503): the line above the box, and it is read again on her return until it works", async ({ page }) => {
  await script([]);
  let down = true;
  await page.route("**/api/thread*", (route) => (down ? route.fulfill({ status: 503, contentType: "application/json", body: '{"db":"erreur"}' }) : route.continue()));
  await page.goto(ME);
  // The site answered, with a fault of its own: the connection is not blamed.
  await expect(page.locator("#note")).toHaveText(WORDS["readers.fault"]);
  await expect(page.locator("#thread li")).toHaveCount(0);
  await expect(page.locator(".opening")).toBeVisible(); // never an empty screen: the three dots, until her thread is there
  down = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator("#note")).toBeHidden();
  await expect.poll(() => page.locator("#thread li").count()).toBeGreaterThan(0);
  await expect(page.locator(".opening")).toBeHidden();
});

test("a photo the page cannot redraw goes as an original: err.photo.kind once, no call", async ({ page }) => {
  await script([]);
  await page.goto(ME);
  await page.setInputFiles("#photo", { name: "made-up.heic", mimeType: "image/heic", buffer: Buffer.from("made-up bytes, no image") });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(WORDS["err.photo.kind"]);
  expect((await stub()).sent).toHaveLength(0);
  // A line about a photo never stands in her thread without the photo it speaks of: its grey frame is right above it.
  const mine = page.locator("#thread li.elle").last();
  await expect(mine.locator(".frame")).toHaveText(WORDS["box.photo"]);
  const gap = await page.evaluate(() => {
    const line = [...document.querySelectorAll("#thread li.chat")].at(-1)!, frame = [...document.querySelectorAll("#thread li.elle .frame")].at(-1)!;
    return [line.previousElementSibling === frame.closest("li"), Math.round(line.getBoundingClientRect().top - frame.getBoundingClientRect().bottom)];
  });
  expect(gap[0]).toBe(true);
  expect(gap[1]).toBeLessThanOrEqual(24);
});

test("one photo refused and one she cannot send, alone: the thread's line for the one her message holds, and none above the box", async ({ page }) => {
  await script([]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible(); // the thread is read before its lines are counted
  const before = await page.locator("#thread li.chat").count();
  await page.route("**/api/photo/*", (route) => route.fulfill({ status: 413, contentType: "application/json", body: '{"error":"size"}' }));
  await page.setInputFiles("#photo", [
    { name: "made-up.jpg", mimeType: "image/jpeg", buffer: await madeUpJpeg(page, 600, 400) },
    { name: "made-up.heic", mimeType: "image/heic", buffer: Buffer.from("made-up bytes, no image") },
  ]);
  // At the pick: one line above the box for both. After the send: the thread's line for the one her message holds,
  // with its grey frame — each true of what it stands beside, never two at once.
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kinds"]);
  await expect(page.locator("#tray .tile.dead")).toHaveCount(2);
  await page.click("#send");
  await expect(page.locator("#thread li.chat")).toHaveCount(before + 1);
  await expect(page.locator("#thread li.chat").last()).toHaveText(WORDS["err.photo.kind"]);
  await expect(page.locator("#thread li.elle").last().locator(".frame")).toHaveText(WORDS["box.photo"]);
  await expect(page.locator("#note")).toBeHidden();
  expect((await stub()).sent).toHaveLength(0);
});

test("a photo she cannot send, with words: its line above the box at the pick, none in the thread, a grey frame in her message, and her words are answered", async ({ page }) => {
  await script([reply([{ type: "text", text: "A made-up reply to her words." }])]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const said = page.locator("#thread li.chat").filter({ hasText: WORDS["err.photo.kind"] });
  const before = await said.count();
  await page.setInputFiles("#photo", { name: "made-up.heic", mimeType: "image/heic", buffer: Buffer.from("made-up bytes, no image") });
  await expect(page.locator("#note")).toHaveText(WORDS["err.photo.kind"]); // at the pick, before she sends
  await page.fill("#text", "made-up words beside a photo that does not pass");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText("A made-up reply to her words.");
  await expect(page.locator("#note")).toBeHidden();
  await expect(page.locator("#thread li.elle").last().locator(".frame")).toHaveCount(1); // never a hole in her message
  await expect(said).toHaveCount(before); // the chat's own line is for a photo sent alone
});

test("her return is a read, never a resend: hidden, the page reads nothing; shown again, it reads the turn", async ({ page }) => {
  await script([{ ...reply([{ type: "text", text: "A made-up slow reply." }]), delayMs: 1500 }]);
  await page.goto(ME);
  const chat = page.locator("#thread li.chat");
  const posts: string[] = [];
  const reads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/message")) posts.push(r.url());
    if (r.url().includes("/api/turn/")) reads.push(r.url());
  });
  await expect(page.locator("#wait")).toBeHidden(); // no turn of an earlier test is still being read
  await page.fill("#text", "made-up words");
  await setVisibility(page, "hidden"); // her phone locks as she sends
  reads.length = 0;
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/message"));
  await page.click("#send");
  const { turn } = await (await answered).json();
  // The turn ends on the server while her page is hidden, read here by the test itself, not by her page.
  await expect.poll(async () => (await (await page.request.get(`${ME}api/turn/${turn}`)).json()).status, { timeout: 10_000 }).toBe("fait");
  expect(reads).toEqual([]); // hidden, her page asked nothing of the turn
  await setVisibility(page, "visible");
  await expect(chat.last()).toHaveText("A made-up slow reply.");
  expect(reads.length).toBeGreaterThan(0);
  expect(posts).toHaveLength(1);
  expect((await stub()).sent).toHaveLength(1);
});
