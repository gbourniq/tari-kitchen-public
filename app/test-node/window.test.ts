// The window of a dish, the calculation alone (design/decisions.md and G): drawn pictures whose
// answer is known, what is « not sure », never an error; the small reader of PNG against what `sharp` reads; the
// examples' windows as kept beside their pictures; the script for the owner's eye. Every picture is made up here or is
// an example's.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { windowOfPicture } from "../scripts/example-pictures.mjs";
import { readPng } from "../src/png.ts";
import { findWindow, type Found } from "../src/window.ts";

type Colour = [number, number, number];
const CLOTH: Colour = [205, 196, 180], WOOD: Colour = [120, 84, 52], PLATE: Colour = [250, 250, 248], FOOD: Colour = [170, 70, 30];
/** A picture of W × H: at each point, the colour its drawing gives. */
function drawn(W: number, H: number, at: (x: number, y: number) => Colour): [Uint8Array, number, number] {
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgb.set(at(x + 0.5, y + 0.5), (y * W + x) * 3);
  return [rgb, W, H];
}
const sure = (found: Found) => { assert.ok(found.sure, found.sure ? "" : found.why); return found; };
/** The window holds the rectangle x0…x1, y0…y1 (fractions), and is not much larger. */
function around(found: Found, [x0, y0, x1, y1]: [number, number, number, number], loose = 0.2) {
  const { x, y, w, h } = sure(found).window;
  assert.ok(x <= x0 + 0.01 && y <= y0 + 0.01 && x + w >= x1 - 0.01 && y + h >= y1 - 0.01, `cuts into the dish: ${JSON.stringify({ x, y, w, h })}`);
  assert.ok(w <= x1 - x0 + loose && h <= y1 - y0 + loose, `far too large: ${JSON.stringify({ x, y, w, h })}`);
}
const plate = (cx: number, cy: number, r: number, table = WOOD) => (x: number, y: number): Colour => { const d = Math.hypot(x - cx, y - cy); return d < r * 0.7 ? FOOD : d < r ? PLATE : table; };
const roundPlate = drawn(160, 120, plate(90, 58, 42));

test("the same points give the same numbers, and the points are left as they were", () => {
  const before = Uint8Array.from(roundPlate[0]);
  assert.deepEqual(findWindow(...roundPlate), findWindow(...roundPlate));
  assert.deepEqual(roundPlate[0], before);
});

test("a round plate: an oval that holds it, its food's colour, and a crop around it", () => {
  const found = sure(findWindow(...roundPlate));
  assert.equal(found.window.r, 0.5);
  around(found, [48 / 160, 16 / 120, 132 / 160, 100 / 120]);
});

// (A limit of the method, held here so that it is known: of a white plate on a pale cloth, off the middle, the rim may
// be cut. Never its food.)
test("a white plate on a pale cloth: its food at least is held", () => {
  around(findWindow(...drawn(160, 120, plate(90, 58, 42, CLOTH))), [61 / 160, 29 / 120, 119 / 160, 87 / 120], 0.35);
});

test("the colour is the middle value of the dish's points, not their mean: two colours never make a third", () => {
  const { tone } = sure(findWindow(...drawn(160, 120, (x, y) => { const d = Math.hypot(x - 80, y - 60); return d < 45 ? (y < 70 ? [200, 30, 30] : [30, 160, 40]) : CLOTH; })));
  assert.equal(tone, "#c81e1e");
});

test("a tray: a rectangle with round corners, never an oval", () => {
  const found = findWindow(...drawn(160, 120, (x, y) => (x > 30 && x < 130 && y > 35 && y < 90 ? (x > 35 && x < 125 && y > 40 && y < 85 ? FOOD : PLATE) : CLOTH)));
  around(found, [30 / 160, 35 / 120, 130 / 160, 90 / 120]);
  assert.ok(sure(found).window.r < 0.5);
});

test("a glass, tall and narrow; and two bowls side by side, both held", () => {
  around(findWindow(...drawn(120, 160, (x, y) => (x > 42 && x < 80 && y > 30 && y < 130 ? FOOD : CLOTH))), [42 / 120, 30 / 160, 80 / 120, 130 / 160], 0.35);
  const two = drawn(160, 120, (x, y) => (Math.hypot(x - 48, y - 60) < 26 || Math.hypot(x - 112, y - 60) < 26 ? FOOD : CLOTH));
  around(findWindow(...two), [22 / 160, 34 / 120, 138 / 160, 86 / 120], 0.3);
});

/** Colours thrown at random, always the same ones. */
function dice(seed: number) { let s = seed; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }

test("« not sure » is said, with its why: three sides touched, a photo filled, a plain colour, a photo one point wide, no picture", () => {
  // The dish runs to three sides of the photo, but for the last points, where the cloth shows.
  const three = findWindow(...drawn(160, 120, (x, y) => (x > 3 && x < 157 && y > 35 && y < 117 ? FOOD : CLOTH)));
  assert.deepEqual([three.sure, !three.sure && three.why], [false, "touche 3 côtés"]);
  // One is enough: the photo cuts the plate (the last points, the cloth, as above).
  const one = findWindow(...drawn(160, 120, (x, y) => (x > 3 && x < 90 && y > 25 && y < 95 ? FOOD : CLOTH)));
  assert.deepEqual([one.sure, !one.sure && one.why], [false, "touche 1 côté"]);
  const full = findWindow(...drawn(160, 120, (x, y) => (x > 3 && x < 157 && y > 3 && y < 117 ? FOOD : CLOTH)));
  assert.equal(full.sure, false);
  assert.deepEqual(findWindow(...drawn(160, 120, () => CLOTH)), { sure: false, why: "rien trouvé", tone: null });
  for (const [W, H] of [[1, 160], [160, 1], [1, 400], [1, 1], [2, 2], [3, 160]] as const) assert.equal(findWindow(...drawn(W, H, (x, y) => (y > H / 3 ? FOOD : CLOTH))).sure, false, `${W} × ${H}`);
  for (const [rgb, W, H] of [[new Uint8Array(), 0, 0], [new Uint8Array(10), 160, 120], [new Uint8Array(3), NaN, 1], [new Uint8Array(3), -1, -1]] as const) assert.equal(findWindow(rgb, W, H).sure, false);
});

test("whatever the points, never an error: a window is inside the photo, its crop holds it and is between 4:5 and 7:5, or is the whole photo", () => {
  const next = dice(7);
  let some = 0;
  for (let n = 0; n < 240; n++) {
    const W = 20 + Math.floor(next() * 140), H = 20 + Math.floor(next() * 140), [cx, cy, a, b] = [next() * W, next() * H, 5 + next() * W * 0.5, 5 + next() * H * 0.5], noise = next() * 60;
    const found = findWindow(...drawn(W, H, (x, y) => (((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 < 1 ? FOOD : CLOTH).map((v) => Math.max(0, Math.min(255, v + (next() - 0.5) * noise))) as Colour));
    if (!found.sure) continue;
    some += 1;
    const { window: at, crop } = found, said = JSON.stringify([W, H, at, crop]), e = 2e-4;
    for (const r of [at, crop]) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 + 1e-9 && r.y + r.h <= 1 + 1e-9 && r.w > 0 && r.h > 0, said);
    assert.ok(at.w >= 0.18 - e && at.h >= 0.18 - e && at.r >= 0.18 && at.r <= 0.5, said);
    assert.ok(crop.x <= at.x + e && crop.y <= at.y + e && crop.x + crop.w >= at.x + at.w - e && crop.y + crop.h >= at.y + at.h - e, `the crop cuts the window: ${said}`);
    const ratio = (crop.w * W) / (crop.h * H);
    assert.ok((crop.w === 1 && crop.h === 1) || (ratio >= 0.8 - 0.01 && ratio <= 1.4 + 0.01), `${ratio} ${said}`);
  }
  assert.ok(some > 20, `${some} windows`);
});

// --- the small reader of PNG

test("a PNG is read to the byte, in each kind a resizer writes: colour, grey, see-through, a palette, each way of writing a line", async () => {
  const next = dice(3), [rgb, width, height] = drawn(61, 37, (x, y) => [x * 4, y * 6, next() * 255] as Colour);
  const raw = () => sharp(rgb, { raw: { width, height, channels: 3 } });
  for (const [what, png] of [["colour", raw().png({ adaptiveFiltering: true })], ["plain lines", raw().png({ adaptiveFiltering: false })], ["see-through", raw().ensureAlpha().png({ adaptiveFiltering: true })],
    ["grey", raw().greyscale().png()], ["a palette", raw().png({ palette: true, colours: 200 })]] as const) {
    const bytes = await png.toBuffer(), want = await sharp(bytes).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const got = await readPng(new Uint8Array(bytes), 160);
    assert.deepEqual([got.width, got.height], [width, height], what);
    const three = want.info.channels === 3 ? new Uint8Array(want.data) : Uint8Array.from({ length: width * height * 3 }, (_, i) => want.data[Math.floor(i / 3)]!);
    assert.deepEqual(got.rgb, three, what);
  }
});

test("a PNG that is not one, too large, of 16 bits, interlaced, cut anywhere, or damaged: an error, never a picture", async () => {
  const [rgb, width, height] = drawn(40, 30, plate(20, 15, 10)), raw = () => sharp(rgb, { raw: { width, height, channels: 3 } });
  const good = new Uint8Array(await raw().png().toBuffer());
  await assert.rejects(readPng(good, 39), /40 × 30/);
  await assert.rejects(readPng(new TextEncoder().encode("<html>made up, and long enough to be read as a picture</html>"), 160), /not a PNG/);
  await assert.rejects(readPng(new Uint8Array(await raw().toColourspace("rgb16").png().toBuffer()), 160), /not read here/);
  await assert.rejects(readPng(new Uint8Array(await raw().png({ progressive: true }).toBuffer()), 160), /not read here/);
  for (const at of [0, 8, 20, 33, 60, good.length - 20]) await assert.rejects(readPng(good.slice(0, at), 160), `cut at ${at}`);
});

// --- the examples (F)

test.skip("each example's window, as kept beside its picture, is what the calculation finds today; one set by eye is said to be, and is inside its picture", async () => {
  const folder = new URL("../src/examples/", import.meta.url), kept = JSON.parse(readFileSync(new URL("pictures.json", folder), "utf8")) as { id: string; window: { by_eye?: true; window: { x: number; y: number; w: number; h: number } } }[];
  assert.deepEqual(kept.filter((k) => k.window.by_eye).map((k) => k.id), ["tarte-aux-pommes"]); // the calculation takes the shadow on its cloth for the dish
  for (const { window: { window: w } } of kept.filter((k) => k.window.by_eye)) assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w <= 1 && w.y + w.h <= 1);
  for (const k of kept.filter((k) => !k.window.by_eye)) assert.deepEqual(k.window, await windowOfPicture(readFileSync(new URL(`pictures/${k.id}.jpg`, folder))), k.id);
});

// --- the script for the owner's eye (G)

test("windows.mjs: one page beside the folder, each photo with its answer; nothing written inside this repository; no address of the network in the page", async () => {
  const tmp = mkdtempSync("/tmp/windows-test-") /* never the gate's own folder, which is inside this repository */, folder = join(tmp, "photos"), script = fileURLToPath(new URL("../scripts/windows.mjs", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  try {
    mkdirSync(folder);
    const save = async ([rgb, width, height]: [Uint8Array, number, number], name: string) => writeFileSync(join(folder, name), await sharp(rgb, { raw: { width, height, channels: 3 } }).resize(width * 5).jpeg().toBuffer());
    await save(roundPlate, "plate <one>.jpg");
    await save(drawn(160, 120, () => CLOTH), "plain.jpg");
    writeFileSync(join(folder, "broken.jpg"), "made up, no picture");
    writeFileSync(join(folder, "notes.txt"), "made up");
    const done = run(folder), page = readFileSync(`${folder}-fenetres.html`, "utf8");
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /2 photos : 1 « sûr », 1 « pas sûr », 1 illisibles \(broken\.jpg\)/);
    assert.equal(page.match(/<figure /g)!.length, 2);
    assert.match(page, /<b>pas sûr<\/b> : rien trouvé/);
    assert.ok(page.includes("plate &#60;one&#62;.jpg") && !page.includes("<one>"));
    assert.doesNotMatch(page, /https?:|src="(?!data:)/);
    assert.deepEqual(readdirSync(folder).sort(), ["broken.jpg", "notes.txt", "plain.jpg", "plate <one>.jpg"]);
    const inside = fileURLToPath(new URL("../made-up-windows.html", import.meta.url)), refused = run(folder, inside);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /inside this repository/);
    assert.ok(!existsSync(inside));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
