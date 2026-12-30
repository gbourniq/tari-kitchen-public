// « Mes vidéos » in a real browser (design/product.md): the page as videos-page.ts draws it, over films made up here,
// since the list is empty in the code. The film is recorded by the test's own browser from a drawn square; what serves it
// answers in pieces, as her.ts does (test/videos.test.ts holds the real address). Chromium at a phone's size: that it
// plays on an iPhone, and that its player carries her sign-in, only an iPhone says.

import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT } from "./fixtures.mjs";

const APP = fileURLToPath(new URL("..", import.meta.url)), HERE = "/cuisine/videos";
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#8a6a4a"/></svg>`;
const print = (n: number) => String(n).repeat(64);
const TITLES = ["Découvrir ton site et ton agent", "Corriger une recette", "Un titre inventé, assez long pour prendre deux lignes", "Une autre"];
let draw: (count: number, size: string) => string, files: (path: string) => Promise<{ type: string; body: Buffer } | null>;

/** The page is drawn here, not by the server: in the living dress too, when the run's own pages wear it. */
const DRESSED = CHAT ? { LOCAL_PLAIN_HTTP: "1", LOCAL_CHAT_LIVING: "oui" } : {};

test.beforeAll(async () => {
  const { build } = createRequire(join(APP, "package.json"))("esbuild"), out = join(tmpdir(), `tari-videos-${process.pid}-${Date.now()}.mjs`);
  await build({ stdin: { contents: `export * from "./src/videos-page"; export { pageFile } from "./src/her-page"; export { withVideosRow } from "./src/menu"; export { AS_BUILT } from "./src/dress";${CHAT ? ` export { counterFile, inClothes } from "./src/comptoir";` : ""}`, resolveDir: APP, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "error", external: ["cloudflare:workers"], loader: { ".css": "text", ".mjs": "text", ".jpg": "binary" } });
  const m = await import(pathToFileURL(out).href);
  rmSync(out);
  const dress = (page: string): string => (CHAT ? m.inClothes(page, DRESSED, { ...m.AS_BUILT, home: "vivante" }) : page);
  draw = (count, size) => m.withVideosRow(dress(m.videosPage(TITLES.slice(0, count).map((title, i) => ({ title, sha256: print(i + 1), bytes: 1, seconds: i ? 45 : 90, width: 720, height: 1280, day: "2026-12-26", picture: new ArrayBuffer(0), words: ["Des mots inventés, dans l'ordre où ils viennent.", "Et d'autres."] })), { ...m.AS_BUILT, textSize: size })), true, HERE);
  files = async (path) => { const name = path.split("/").pop()!, file: Response | null = m.pageFile(name) ?? (CHAT ? m.counterFile(DRESSED, name) : null); return file && { type: file.headers.get("content-type")!, body: Buffer.from(await file.arrayBuffer()) }; };
});

/** Three seconds and a half of a moving square, recorded once by the browser itself. */
let recorded: Buffer | null = null;
async function film(page: Page): Promise<Buffer> {
  await page.goto("/robots.txt");
  recorded ??= Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement("canvas"), at = canvas.getContext("2d")!, parts: Blob[] = [];
    canvas.width = 180; canvas.height = 320;
    const every = setInterval(() => { at.fillStyle = `hsl(${(performance.now() / 10) % 360} 60% 50%)`; at.fillRect(0, 0, 180, 320); }, 33);
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" }), done = new Promise((end) => { recorder.onstop = end; });
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.start();
    await new Promise((end) => setTimeout(end, 3_500));
    recorder.stop(); await done; clearInterval(every);
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
  }));
  return recorded;
}

type Serve = "whole" | "missing" | "cut" | "never";
/** The page and what it asks for; `asked` holds each film and picture asked for, in order. */
async function site(page: Page, count: number, size = "normal") {
  const bytes = await film(page), asked: string[] = [], now: { serve: Serve } = { serve: "whole" };
  await page.route((url) => url.pathname.startsWith("/cuisine/"), async (route) => {
    const path = new URL(route.request().url()).pathname, one = /^\/cuisine\/video\/(\d)\d+\.(mp4|jpg)$/.exec(path);
    if (path === HERE) return route.fulfill({ contentType: "text/html; charset=utf-8", body: draw(count, size) });
    if (!one) { const file = path.startsWith("/cuisine/page/") ? await files(path) : null; return file ? route.fulfill({ contentType: file.type, body: file.body }) : route.continue(); }
    asked.push(`${one[1]}.${one[2]}`);
    if (one[2] === "jpg") return route.fulfill({ contentType: "image/svg+xml", body: PICTURE });
    if (now.serve === "never") return; // held for good
    if (now.serve === "missing") return route.fulfill({ status: 404, body: "" });
    const [, from = "0", to = ""] = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "") ?? [], half = Math.floor(bytes.length / 2);
    if (now.serve === "cut" && Number(from) >= half) return route.abort("connectionreset");
    const end = Math.min(to ? Number(to) : Infinity, now.serve === "cut" ? half - 1 : bytes.length - 1);
    return route.fulfill({ status: 206, contentType: "video/webm", headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${end}/${bytes.length}` }, body: bytes.subarray(Number(from), end + 1) });
  });
  return { asked, now };
}
const play = (page: Page, n = 0) => page.locator("video").nth(n).evaluate((v: HTMLVideoElement) => { v.muted = true; v.play().catch(() => {}); });
const playing = (page: Page, n = 0) => page.locator("video").nth(n).evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);

test("opened, the page asks for no film, only for the pictures near; touched, the film plays where it is, once and to its end", async ({ page }) => {
  const { asked } = await site(page, 4);
  await page.goto(HERE, { waitUntil: "networkidle" });
  expect(asked.filter((a) => a.endsWith("mp4"))).toEqual([]);
  expect(asked).toEqual(expect.arrayContaining(["1.jpg", "2.jpg"]));
  expect(asked).not.toContain("4.jpg");
  await page.locator("video").nth(3).scrollIntoViewIfNeeded();
  await expect.poll(() => asked).toContain("4.jpg");
  await play(page);
  await expect.poll(() => playing(page)).toBe(true);
  expect(new Set(asked.filter((a) => a.endsWith("mp4")))).toEqual(new Set(["1.mp4"]));
  await expect.poll(() => page.locator("video").first().evaluate((v: HTMLVideoElement) => v.ended && v.paused)).toBe(true);
  await expect(page.locator(".v-fail").first()).toHaveText("");
});

test("one at a time: the second begun, the first stops", async ({ page }) => {
  await site(page, 2);
  await page.goto(HERE);
  await play(page);
  await expect.poll(() => playing(page)).toBe(true);
  await play(page, 1);
  await expect.poll(() => playing(page, 1)).toBe(true);
  expect(await playing(page)).toBe(false);
});

for (const serve of ["missing", "cut"] as const) test(`a film ${serve}: the one line under it, and gone once it plays, by the same touch`, async ({ page }) => {
  const { now } = await site(page, 2);
  now.serve = serve;
  await page.goto(HERE);
  await play(page);
  const lines = page.locator(".v-fail");
  await expect(lines.first()).toHaveText(WORDS["videos.fail"]);
  await expect(lines.nth(1)).toHaveText("");
  await expect.poll(() => page.locator("video").first().evaluate((v: HTMLVideoElement) => [v.paused, v.error, v.controls])).toEqual([true, null, true]);
  now.serve = "whole";
  await play(page);
  await expect.poll(() => playing(page)).toBe(true);
  await expect(lines.first()).toHaveText("");
});

test("a film that has not begun after 15 s: the line, not before; stopped by her, no line", async ({ page }) => {
  const { now } = await site(page, 2);
  now.serve = "never";
  await page.clock.install();
  await page.goto(HERE);
  await play(page);
  await page.clock.runFor(14_000);
  await expect(page.locator(".v-fail").first()).toHaveText("");
  await page.clock.runFor(1_500);
  await expect(page.locator(".v-fail").first()).toHaveText(WORDS["videos.fail"]);
  await play(page, 1);
  await page.locator("video").nth(1).evaluate((v: HTMLVideoElement) => v.pause());
  await page.clock.runFor(20_000);
  await expect(page.locator(".v-fail").nth(1)).toHaveText("");
});

test("without the script the films are there, their button with them", async ({ page, browser, baseURL }) => {
  const plain = await browser.newContext({ baseURL, javaScriptEnabled: false }), quiet = await plain.newPage();
  await quiet.route("**/cuisine/**", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: draw(2, "normal") }));
  await quiet.goto(HERE);
  await expect(quiet.locator("video[controls]")).toHaveCount(2);
  await plain.close();
  void page;
});

test("320 to 834 px, three sizes of text: nothing sideways, the player whole on the screen and never above 70 % of it, as wide as the words or centred, 48 px to touch, drawn at its place before its picture comes; contrast", async ({ page }) => {
  test.setTimeout(120_000);
  const wrong: string[] = [];
  for (const size of ["normal", "grand", "tres-grand"]) {
    await site(page, 2, size);
    for (const [width, height] of [[320, 568], [375, 667], [393, 852], [834, 1112]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(HERE, { waitUntil: "networkidle" });
      const seen = await page.evaluate(() => {
        // As wide as the words beside it: the page's column, or its film's own card where the living dress makes it one (16 px inside).
        const m = document.querySelector<HTMLElement>(".comptoir .v-film") ?? document.querySelector("main")!, c = getComputedStyle(m), left = m.getBoundingClientRect().left + parseFloat(c.paddingLeft), right = m.getBoundingClientRect().right - parseFloat(c.paddingRight);
        const v = document.querySelector("video")!.getBoundingClientRect(), s = document.querySelector(".v-words > summary")!.getBoundingClientRect(), h = document.querySelector(".v-film > h2")!.getBoundingClientRect(), bar = document.querySelector("header")!.getBoundingClientRect();
        return { sideways: document.documentElement.scrollWidth > innerWidth, tall: v.height / innerHeight, off: Math.abs((v.left + v.right) / 2 - (left + right) / 2), wide: v.width - (right - left), shape: v.width / v.height, summary: s.height, clear: h.top >= bar.bottom };
      });
      if (seen.sideways || seen.tall > 0.701 || seen.off > 1 || seen.wide > 0.5 || (seen.wide < -1 && seen.tall < 0.69) || Math.abs(seen.shape - 0.5625) > 0.01 || seen.summary < 48 || !seen.clear) wrong.push(`${width}, ${size}: ${JSON.stringify(seen)}`);
    }
    await page.locator(".v-words > summary").first().click();
    await expect(page.locator(".v-words > p").first()).toBeVisible();
    wrong.push(...(await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).disableRules(["video-caption"]).analyze()).violations.map((v) => `${size}: ${v.id}`));
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  expect(wrong).toEqual([]);
});
