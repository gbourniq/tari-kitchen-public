// video-check.mjs — a film of « Mes vidéos » held to the ruling (design/product.md, step 2) before it goes
// anywhere: `node app/scripts/video-check.mjs <film.mp4>`. It reads the file's own boxes, in plain Node: nothing is
// installed, nothing written, nothing sent. Right: « ok » and the film's row, for the bucket's list or for src/videos.ts,
// its title and its words left to write. Wrong: a line a reason, and 1. And `… <liste.json>` holds that list whole, by the
// very rule the site reads it with (src/videos-list.ts), before a hand puts it in the bucket, and prints the hand's steps:
// here one wrong row is a no. What it cannot see — the words in the picture, what is filmed — a person looks at.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LIST_MAX, rowsOf } from "../src/videos-list.ts";

const MAX_BYTES = 25_000_000, MAX_SECONDS = 120, WIDTH = 720, MAX_FPS = 30, MAX_LEVEL = 41;
/** Metadata that may stay: the name of the encoder. Everything else is refused by its name — what it says is never printed. */
const MAY_STAY = new Set(["©too"]);

/** The boxes that stand one after another in `b`; a box that says it is longer than what is there is marked cut. */
function boxes(b) {
  const all = [];
  for (let at = 0; at + 8 <= b.length;) {
    let size = b.readUInt32BE(at), head = 8;
    const type = b.toString("latin1", at + 4, at + 8);
    if (size === 1 && at + 16 <= b.length) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = b.length - at;
    if (size < head) throw new Error("its boxes cannot be read");
    all.push({ type, at, cut: at + size > b.length, in: b.subarray(at + head, Math.min(at + size, b.length)) });
    at += size;
  }
  return all;
}
const find = (b, ...path) => path.reduce((inside, type) => inside && boxes(inside).find((x) => x.type === type)?.in, b);

/** Bits, one after another, as the H.264 and AAC settings are written. */
function reader(b) {
  let at = 0;
  const bits = (n) => { let v = 0; for (; n > 0; n--, at++) v = v * 2 + (((b[at >> 3] ?? 0) >> (7 - (at & 7))) & 1); return v; };
  const ue = () => { let zeros = 0; while (zeros < 32 && bits(1) === 0) zeros++; return 2 ** zeros - 1 + bits(zeros); };
  return { bits, ue, left: () => b.length * 8 - at };
}

function picture(trak, stbl, no) {
  const entry = boxes(find(stbl, "stsd").subarray(8))[0], tkhd = find(trak, "tkhd"), v = tkhd[0] === 1 ? 12 : 0;
  const width = entry.in.readUInt16BE(24), height = entry.in.readUInt16BE(26);
  if (width !== WIDTH) no(`the picture is ${WIDTH} wide, this one ${width}`);
  if (height <= width) no(`the picture is upright, this one is ${width} × ${height}`);
  // The matrix that would turn or stretch it: a phone turns by it, a page's `width` and `height` do not know of it.
  const [a, b, , c, d] = [0, 4, 8, 12, 16].map((i) => tkhd.readInt32BE(40 + v + i));
  if (a !== 0x10000 || b !== 0 || c !== 0 || d !== 0x10000) no("the picture is turned or stretched by a mark: encode it upright");
  if (entry.type !== "avc1") return no(`the picture is H.264 (avc1), this one ${entry.type}`), { width, height };
  const inner = entry.in.subarray(78), pasp = find(inner, "pasp"), avcC = find(inner, "avcC");
  if (pasp && pasp.readUInt32BE(0) !== pasp.readUInt32BE(4)) no("its points are square, not here");
  const sps = avcC.subarray(8, 8 + avcC.readUInt16BE(6)), profile = sps[1], level = sps[3];
  const r = reader(Buffer.from(sps.subarray(4).toString("latin1").replace(/\0\0\x03/g, "\0\0"), "latin1"));
  r.ue(); // the set's own number
  const chroma = profile >= 100 ? r.ue() : 1, separate = chroma === 3 ? r.bits(1) : 0, luma = profile >= 100 ? r.ue() : 0, colour = profile >= 100 ? r.ue() : 0;
  const wrong = [profile !== 100 && `H.264 High (100), this one ${profile}`, (chroma !== 1 || separate) && "4:2:0", (luma || colour) && `8 bits, this one ${8 + Math.max(luma, colour)}`].filter(Boolean);
  if (wrong.length) no(`the picture is ${wrong.join(", and ")}`);
  if (level > MAX_LEVEL) no(`H.264 level ${MAX_LEVEL / 10} at most, this one ${level / 10}`);
  return { width, height };
}

function rhythm(trak, stbl, no) {
  const mdhd = find(trak, "mdia", "mdhd"), scale = mdhd.readUInt32BE(mdhd[0] === 1 ? 20 : 12), stts = find(stbl, "stts");
  let images = 0, time = 0, fast = 0;
  for (let i = 0; i < stts.readUInt32BE(4); i++) {
    const n = stts.readUInt32BE(8 + i * 8), each = stts.readUInt32BE(12 + i * 8);
    images += n; time += n * each;
    if (each * (MAX_FPS + 0.5) < scale) fast += n;
  }
  // Over the whole, and in any stretch: a screen filmed at 60 with long still moments is few images on the whole.
  const mean = (images * scale) / (time || 1);
  if (mean > MAX_FPS + 0.5) no(`${MAX_FPS} images a second at most, this one ${Math.round(mean)}`);
  else if (fast > images / 100) no(`${MAX_FPS} images a second at most: ${fast} of its ${images} come faster`);
}

function sound(stbl, no) {
  const entry = boxes(find(stbl, "stsd").subarray(8))[0], esds = entry.type === "mp4a" && entry.in.readUInt16BE(8) === 0 ? find(entry.in.subarray(28), "esds") : null;
  let kind = 0, asc = null;
  // Its descriptors, one in another: 3 the stream (2 bytes of number, 1 of flags), 4 the kind, 5 the settings.
  for (let b = esds?.subarray(4); b && b.length > 2;) {
    let at = 1, size = 0, more = true;
    while (more && at < b.length) { size = size * 128 + (b[at] & 127); more = b[at++] > 127; }
    if (b[0] === 3) { const f = b[at + 2]; b = b.subarray(at + 3 + (f & 0x80 ? 2 : 0) + (f & 0x40 ? 1 + b[at + 3] : 0) + (f & 0x20 ? 2 : 0)); }
    else if (b[0] === 4) { kind = b[at]; b = b.subarray(at + 13); } else { if (b[0] === 5) asc = b.subarray(at, at + size); break; }
  }
  if (kind !== 0x40 || !asc) return no("the sound is AAC-LC, or there is none");
  const r = reader(asc), object = r.bits(5);
  if (r.bits(4) === 15) r.bits(24);
  const channels = r.bits(4);
  r.bits(3);
  // HE-AAC says so in its first five bits, or after the settings, where an older player does not look.
  if (object !== 2 || (r.left() >= 17 && r.bits(11) === 0x2b7 && r.bits(5) === 5 && r.bits(1) === 1)) return no("the sound is AAC-LC, this one another AAC");
  if (channels !== 2) no(`the sound is stereo, this one has ${channels || "an unknown number of"} channel${channels === 1 ? "" : "s"}`);
}

/** The names of what is written beside the film: « ©xyz », « com.apple.quicktime.make », « loci »… never what they say. */
function notes(b, type) {
  if (type === "meta") {
    const inside = b.length >= 8 && b.toString("latin1", 4, 8) === "hdlr" ? b : b.subarray(4); // with or without its version
    return boxes(inside).flatMap((x) => (x.type === "hdlr" || x.type === "free" ? [] : x.type === "keys" ? boxes(x.in.subarray(8)).map((k) => k.in.toString("latin1")) : x.type === "ilst" ? boxes(x.in).map((k) => k.type).filter((t) => t.charCodeAt(0) !== 0) : [x.type]));
  }
  return boxes(b).flatMap((x) => (x.type === "meta" ? notes(x.in, "meta") : [x.type]));
}
const notesIn = (b) => boxes(b).filter((x) => x.type === "udta" || x.type === "meta").flatMap((x) => notes(x.in, x.type));

function read(file, no) {
  const all = boxes(file), moov = all.find((x) => x.type === "moov"), mdat = all.find((x) => x.type === "mdat"), ftyp = all[0]?.type === "ftyp" ? all[0].in.toString("latin1", 0, 4) : "";
  if (!ftyp || ftyp === "qt  ") no("the file is an MP4, this one is not");
  if (all.some((x) => x.cut) || !moov || !mdat) no("the file is cut, or holds no film");
  if (!moov || moov.cut) return {};
  if (mdat && mdat.at < moov.at) no("its index stands at the head of the file (faststart), here it comes after the film");
  if (boxes(moov.in).some((x) => x.type === "mvex")) no("the film is written in one, this one in pieces (fragmented)");
  const mvhd = find(moov.in, "mvhd"), long = mvhd[0] === 1, seconds = (long ? Number(mvhd.readBigUInt64BE(24)) : mvhd.readUInt32BE(16)) / mvhd.readUInt32BE(long ? 20 : 12);
  if (!(seconds > 0 && seconds <= MAX_SECONDS + 0.05)) no(`2 min at most, this one ${Math.round(seconds)} s`);
  let size = {}, films = 0, sounds = 0;
  const left = [...notesIn(moov.in), ...all.filter((x) => x.type === "udta" || x.type === "meta").flatMap((x) => notes(x.in, x.type))];
  for (const { in: trak } of boxes(moov.in).filter((x) => x.type === "trak")) {
    const kind = find(trak, "mdia", "hdlr").toString("latin1", 8, 12), stbl = find(trak, "mdia", "minf", "stbl");
    left.push(...notesIn(trak));
    if (kind === "vide") { films++; size = picture(trak, stbl, no); rhythm(trak, stbl, no); } else if (kind === "soun") { sounds++; sound(stbl, no); } else no(`one picture and one sound, here a track « ${kind} » too`);
  }
  if (films !== 1 || sounds > 1) no(`one picture and at most one sound, here ${films} and ${sounds}`);
  for (const x of all) {
    if (["ftyp", "moov", "mdat"].includes(x.type)) continue;
    if (x.type === "udta" || x.type === "meta") continue; // read above
    if ((x.type === "free" || x.type === "skip") && x.in.every((v) => v === 0)) continue;
    no(`something else is kept in the file: ${x.type}`);
  }
  const named = [...new Set(left)].filter((name) => !MAY_STAY.has(name));
  if (named.length) no(`its own data still says something of where, when or on what it was made: ${named.join(", ")}`);
  // And whatever the name it is under: a phone's or a Mac's, or a place written as a phone writes one.
  const words = all.filter((x) => x.type !== "mdat").map((x) => x.in.toString("latin1")).join("\n");
  const device = /iPhone|iPad|MacBook|iMac|Mac mini|macOS/i.exec(words);
  if (device) no(`its own data names a device: ${device[0]}`);
  if (!named.length && /[+-]\d{2,3}\.\d{2,}[+-]\d{2,3}\.\d{2,}/.test(words)) no("its own data names a place");
  return { seconds: Math.max(1, Math.round(seconds)), ...size };
}

/** @param {Uint8Array} bytes the whole file */
export function checkVideo(bytes) {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), problems = [], no = (why) => { problems.push(why); };
  if (file.length > MAX_BYTES) no(`25 MB at most, this one ${(file.length / 1e6).toFixed(1)}`);
  let found = {};
  try { found = read(file, no); } catch (e) { no(`the file cannot be read as an MP4 (${e instanceof Error ? e.message : e})`); }
  return { problems, sha256: createHash("sha256").update(file).digest("hex"), bytes: file.length, ...found };
}

/** The bucket's list, whole: what the site would read of it, and everything that would be left out. @param {Uint8Array} bytes */
export const checkList = (bytes) => rowsOf(bytes.byteLength > LIST_MAX ? `${bytes.byteLength} bytes` : new TextDecoder().decode(bytes));

/** What a hand does with a right list, in order: the one it replaces is kept first, since this one file is written over. @param {string} file @param {string} stamp */
function steps(file, stamp) {
  const r2 = (verb, name, on, more = "") => `     app/node_modules/.bin/wrangler r2 object ${verb} <bucket>/videos/${name} --file ${on}${more} --jurisdiction eu --remote --config app/wrangler.jsonc`;
  const json = " --content-type application/json";
  return ["Then, by hand, the demo's bucket first, and live's on his yes for the film, once each film and its picture are there:",
    "  1. keep the list it replaces (the first time there is none: go to 3)", r2("get", "liste.json", "<old.json>"),
    "  2. put it back under its day and time", r2("put", `liste-${stamp}.json`, "<old.json>", json),
    "  3. put the new one", r2("put", "liste.json", file, json),
    "  4. read it back, the same bytes; her pages follow within five minutes", r2("get", "liste.json", "<back.json>"), `     cmp ${file} <back.json>`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) { console.error("usage: node app/scripts/video-check.mjs <film.mp4 | liste.json>"); process.exit(2); }
  const file = readFileSync(process.argv[2]), refuse = (all) => { for (const why of all) console.log(`no: ${why}`); process.exit(1); };
  if (process.argv[2].endsWith(".json")) {
    const { rows, off, wrong } = checkList(file);
    if (wrong.length) refuse(wrong);
    const stamp = new Date().toISOString().slice(0, 16).replace(":", "-");
    console.log(["ok", ...rows.map((r) => `  ${r.day} · ${r.title} · videos/${r.sha256}.mp4, ${r.bytes} bytes, and its picture, .jpg`),
      ...off.map((print) => `  taken off · ${print}`), ...steps(process.argv[2], stamp)].join("\n"));
  } else {
    const { problems, sha256, bytes, seconds, width, height } = checkVideo(file);
    if (problems.length) refuse(problems);
    console.log(`ok\n${JSON.stringify({ title: "…", sha256, bytes, seconds, width, height, day: new Date().toISOString().slice(0, 10), words: ["…"] })}`);
  }
}
