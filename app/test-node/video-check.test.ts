// scripts/video-check.mjs (design/product.md): each rule of the ruling's table held by a tiny MP4 built here, box
// by box — made up, with no picture in it — first one that passes, then the same with one thing wrong at a time.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkList, checkVideo } from "../scripts/video-check.mjs";

const u8 = (...n: number[]) => Buffer.from(n);
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const box = (type: string, ...parts: Buffer[]) => { const inside = Buffer.concat(parts); return Buffer.concat([u32(inside.length + 8), Buffer.from(type, "latin1"), inside]); };
const full = (type: string, ...parts: Buffer[]) => box(type, u32(0), ...parts);

/** Bits written one after another, as a parameter set is. */
const bits = (...fields: [value: number, width: number][]) => {
  const all = fields.map(([v, w]) => v.toString(2).padStart(w, "0")).join("");
  return Buffer.from((all.padEnd(Math.ceil(all.length / 8) * 8, "0")).match(/.{8}/g)!.map((b) => parseInt(b, 2)));
};
const ue = (n: number): [number, number] => [n + 1, Math.floor(Math.log2(n + 1)) * 2 + 1];

type Made = { profile?: number; level?: number; chroma?: number; depth?: number; width?: number; height?: number; turned?: boolean; codec?: string; seconds?: number; fps?: number; stts?: [number, number][];
  audio?: "aac" | "he" | "he-hidden" | "mono" | "mp3" | "none"; order?: "head" | "tail"; brand?: string; udta?: Buffer; extra?: Buffer; tracks?: Buffer[]; pixel?: [number, number]; mvex?: boolean };
const SCALE = 600;
function made(m: Made = {}): Buffer {
  const { profile = 100, level = 41, chroma = 1, depth = 8, width = 720, height = 1280, seconds = 90, fps = 30 } = m;
  const sps = Buffer.concat([u8(0x67, profile, 0, level), profile >= 100 ? bits(ue(0), ue(chroma), ue(depth - 8), ue(depth - 8), [0, 1], [0, 1]) : bits(ue(0))]);
  const avcC = box("avcC", u8(1, profile, 0, level, 0xff, 0xe1), u16(sps.length), sps, u8(1), u16(2), u8(0x68, 0));
  const visual = box(m.codec ?? "avc1", Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff), avcC,
    ...(m.pixel ? [box("pasp", u32(m.pixel[0]), u32(m.pixel[1]))] : []));
  const matrix = m.turned ? [0, 0x10000, 0, 0xffff0000, 0, 0, 0, 0, 0x40000000] : [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  const trak = (type: string, entry: Buffer, times: [number, number][], ...more: Buffer[]) => box("trak",
    full("tkhd", u32(0), u32(0), u32(1), u32(0), u32(seconds * SCALE), Buffer.alloc(16), ...matrix.map(u32), u32(width << 16), u32(height << 16)),
    box("mdia", full("mdhd", u32(0), u32(0), u32(SCALE), u32(seconds * SCALE), u32(0)), full("hdlr", u32(0), Buffer.from(type), Buffer.alloc(13)),
      box("minf", box("stbl", full("stsd", u32(1), entry), full("stts", u32(times.length), ...times.flat().map(u32))))), ...more);
  const film = trak("vide", visual, m.stts ?? [[seconds * fps, SCALE / fps]]);
  const asc = { aac: bits([2, 5], [3, 4], [2, 4], [0, 3]), he: bits([5, 5], [6, 4], [2, 4], [3, 4], [2, 5], [0, 3]), "he-hidden": bits([2, 5], [6, 4], [2, 4], [0, 3], [0x2b7, 11], [5, 5], [1, 1]), mono: bits([2, 5], [3, 4], [1, 4], [0, 3]), mp3: Buffer.alloc(0), none: Buffer.alloc(0) }[m.audio ?? "aac"];
  const tag = (n: number, ...parts: Buffer[]) => { const b = Buffer.concat(parts); return Buffer.concat([u8(n, 0x80, 0x80, 0x80, b.length), b]); };
  const esds = full("esds", tag(3, u16(1), u8(0), tag(4, u8(m.audio === "mp3" ? 0x6b : 0x40, 0x15), Buffer.alloc(11), ...(asc.length ? [tag(5, asc)] : [])), tag(6, u8(2))));
  const sound = trak("soun", box("mp4a", Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(2), u16(16), u32(0), u32(48000 * 65536 % 2 ** 32), esds), [[10, 1024]]);
  const moov = box("moov", full("mvhd", u32(0), u32(0), u32(SCALE), u32(seconds * SCALE), Buffer.alloc(80)), film, ...(m.audio === "none" ? [] : [sound]), ...(m.tracks ?? []), ...(m.mvex ? [box("mvex")] : []), ...(m.udta ? [m.udta] : []));
  const mdat = box("mdat", Buffer.alloc(64, 7)), ftyp = box("ftyp", Buffer.from(m.brand ?? "isom"), u32(512), Buffer.from("isommp42"));
  return Buffer.concat([ftyp, ...(m.order === "tail" ? [mdat, moov] : [moov, mdat]), ...(m.extra ? [m.extra] : [])]);
}
const problems = (m: Made) => checkVideo(made(m)).problems;
const only = (m: Made, why: RegExp) => { const p = problems(m); assert.equal(p.length, 1, JSON.stringify(p)); assert.match(p[0]!, why); };

test("a file of the ruling passes, with sound and silent, and what goes in the list is read from it", () => {
  const file = made();
  assert.deepEqual(checkVideo(file), { problems: [], sha256: createHash("sha256").update(file).digest("hex"), bytes: file.length, seconds: 90, width: 720, height: 1280 });
  assert.deepEqual(problems({ audio: "none" }), []);
  assert.deepEqual(problems({ level: 31, fps: 25, seconds: 120 }), []);
});

test("the picture: H.264 High, level 4.1 at most, 8 bits, 4:2:0, 720 wide and upright, square points, never turned by a mark", () => {
  only({ codec: "hvc1" }, /H\.264/);
  only({ profile: 77 }, /High/);
  only({ profile: 110, depth: 10 }, /High.*8 bits|8 bits/s);
  only({ level: 42 }, /4\.1.*4\.2/);
  only({ profile: 100, chroma: 2 }, /4:2:0/);
  only({ profile: 100, depth: 10 }, /8 bits/);
  only({ width: 1080, height: 1920 }, /720.*1080/);
  only({ height: 720 }, /upright/);
  only({ turned: true }, /turned/);
  only({ pixel: [4, 3] }, /square/);
  assert.deepEqual(problems({ pixel: [1, 1] }), []);
});

test("30 images a second at most, over the film and in any stretch of it; an odd last image is no stretch", () => {
  only({ fps: 60 }, /30 images.*60/);
  only({ stts: [[1200, 10], [600, 70]] }, /30 images/); // twenty seconds at 60, then slow: 20 a second on the whole
  assert.deepEqual(problems({ stts: [[2699, 20], [1, 3]] }), []);
});

test("the sound: AAC-LC in two channels, or none", () => {
  only({ audio: "he" }, /AAC-LC/);
  only({ audio: "he-hidden" }, /AAC-LC/);
  only({ audio: "mp3" }, /AAC-LC/);
  only({ audio: "mono" }, /stereo/);
});

test("the index at the head, in one piece; two minutes and 25 MB at most; a whole file", () => {
  only({ order: "tail" }, /index/);
  only({ mvex: true }, /pieces/);
  only({ seconds: 121 }, /2 min/);
  only({ extra: box("free", Buffer.alloc(25_000_000)) }, /25 MB/);
  assert.match(checkVideo(made().subarray(0, -20)).problems.join(), /cut/);
  only({ brand: "qt  " }, /MP4/);
});

test("nothing of a place, a phone or a day's note in its own data: only the encoder's name may stay; the mark is named, never what it says", () => {
  const ilst = (name: string, words: string) => box("udta", full("meta", full("hdlr", u32(0), Buffer.from("mdir"), Buffer.alloc(13)), box("ilst", box(name, box("data", u32(1), u32(0), Buffer.from(words))))));
  assert.deepEqual(problems({ udta: ilst("©too", "Lavf made up") }), []);
  only({ udta: ilst("©cmt", "made-up note") }, /©cmt/);
  const place = problems({ udta: box("udta", box("©xyz", Buffer.from("+01.0000+002.0000/"))) }).join();
  assert.match(place, /©xyz/);
  assert.doesNotMatch(place, /01\.0000/);
  only({ udta: box("meta", full("hdlr", u32(0), Buffer.from("mdta"), Buffer.alloc(13)), full("keys", u32(1), box("mdta", Buffer.from("com.apple.quicktime.make"))), box("ilst")) }, /com\.apple\.quicktime\.make/);
  only({ extra: box("uuid", Buffer.alloc(24)) }, /uuid/);
  only({ extra: box("free", Buffer.from("left behind")) }, /free/);
  only({ udta: ilst("©too", "made on an iPhone") }, /iPhone/);
  assert.match(problems({ tracks: [box("trak", box("mdia", full("hdlr", u32(0), Buffer.from("meta"), Buffer.alloc(13))))] }).join(), /meta/);
});

test("what is no MP4 is refused and stops nothing", () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from("not a film"), Buffer.alloc(4000, 0xff)]) assert.ok(checkVideo(bytes).problems.length > 0);
});

test("the command: what to put in the list and 0 when the file is right; the reasons and 1 when it is not", () => {
  const dir = mkdtempSync(join(tmpdir(), "tari-video-")), script = fileURLToPath(new URL("../scripts/video-check.mjs", import.meta.url));
  try {
    const good = join(dir, "good.mp4"), bad = join(dir, "bad.mp4"), file = made();
    writeFileSync(good, file); writeFileSync(bad, made({ fps: 60 }));
    const run = (path: string) => spawnSync(process.execPath, [script, path], { encoding: "utf8" });
    const [ok, printed] = execFileSync(process.execPath, [script, good], { encoding: "utf8" }).split("\n"), row = JSON.parse(printed!);
    assert.equal(ok, "ok");
    assert.deepEqual({ ...row, day: "" }, { title: "…", sha256: createHash("sha256").update(file).digest("hex"), bytes: file.length, seconds: 90, width: 720, height: 1280, day: "", words: ["…"] });
    // Pasted as it is, the row is refused for the two things a hand must write; written, the list is right, and the steps
    // keep the list it replaces before the new one is put. (The rule itself, field by field: test/videos-list.test.ts.)
    const list = join(dir, "liste.json");
    writeFileSync(list, JSON.stringify([row]));
    assert.deepEqual([run(list).status, run(list).stdout], [1, "no: row 1: title, words\n"]);
    writeFileSync(list, JSON.stringify([{ ...row, title: "Un titre inventé", words: ["Des mots."] }, { sha256: "ab".repeat(32), hors: true }]));
    assert.equal(run(list).status, 0);
    assert.match(run(list).stdout, /^ok\n  20\d\d-\d\d-\d\d · Un titre inventé · videos\/[0-9a-f]{64}\.mp4, \d+ bytes, and its picture, \.jpg\n  taken off · (ab){32}\n/);
    assert.match(run(list).stdout, / get <bucket>\/videos\/liste\.json [^]* put <bucket>\/videos\/liste-20\d\d-\d\d-\d\dT\d\d-\d\d\.json [^]* put <bucket>\/videos\/liste\.json /);
    assert.match(checkList(Buffer.from(`${" ".repeat(64_000)}[]`)).wrong.join(), /weighs 64002 bytes/);
    const refused = spawnSync(process.execPath, [script, bad], { encoding: "utf8" });
    assert.equal(refused.status, 1);
    assert.match(refused.stdout, /^no: .*30 images/m);
    assert.equal(spawnSync(process.execPath, [script], { encoding: "utf8" }).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
