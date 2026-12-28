// Cuts the fourteen drawings into src/drawing-files.ts (design/decisions.md, 8): each PNG to a WebP of
// 208 px, 12 KB at most, holding nothing of what the PNG says of its making. Run from the repository's top, with the
// folder of the PNGs, which stay out of the repository:
//   node app/scripts/drawings.mjs <folder> [<drawing>=<file.png> ...]
// A drawing's file is `<folder>/<drawing>.png` unless a pair names another. Which file shows which dish is for whoever
// runs it to see: OPEN EACH PICTURE, never trust its name. All fourteen or nothing is written. Needs `cwebp`.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const NAMES = ["tarte", "tarte-salee", "gateau", "crepes", "clafoutis", "creme", "biscuits", "confiture", "gratin", "salade", "pates", "soupes", "boissons", "cocotte"];
const SIDE = 208, MOST = 12 * 1024;

const [folder, ...pairs] = process.argv.slice(2);
const stop = (why) => { console.error(why); process.exit(1); };
if (!folder) stop("usage: node app/scripts/drawings.mjs <folder> [<drawing>=<file.png> ...]");
const files = Object.fromEntries(NAMES.map((n) => [n, `${n}.png`]));
for (const pair of pairs) {
  const [name, file] = pair.split("=");
  if (!NAMES.includes(name) || !file) stop(`not a drawing and its file: ${pair}`);
  files[name] = file;
}

const work = mkdtempSync(join(tmpdir(), "tari-drawings-"));
const cut = [];
try {
  for (const name of NAMES) {
    const png = resolve(folder, files[name]);
    let head;
    try { head = readFileSync(png).subarray(0, 24); } catch { stop(`missing: ${png}`); }
    if (head.toString("latin1", 12, 16) !== "IHDR" || head.readUInt32BE(16) !== head.readUInt32BE(20)) stop(`not a square PNG: ${png}`);
    const out = join(work, `${name}.webp`);
    let bytes;
    for (let quality = 85; quality >= 25; quality -= 5) {
      // cwebp keeps no metadata of the source unless asked to; `none` says so.
      execFileSync("cwebp", ["-quiet", "-metadata", "none", "-resize", String(SIDE), String(SIDE), "-q", String(quality), png, "-o", out]);
      bytes = readFileSync(out);
      if (bytes.length <= MOST) break;
    }
    if (bytes.length > MOST) stop(`${name}: ${bytes.length} bytes at the lowest quality, over ${MOST}`);
    console.log(`${name}: ${bytes.length} bytes, from ${files[name]}`);
    cut.push(`  ${JSON.stringify(name)}: "${bytes.toString("base64")}",`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

writeFileSync(new URL("../src/drawing-files.ts", import.meta.url), `// Written by scripts/drawings.mjs from his drawings' PNG files, which stay out of the repository: each a WebP of
// 208 px, 12 KB at most, in base64. A drawing missing here keeps the recipe's letter.

export const DRAWING_FILES: Partial<Record<string, string>> = {
${cut.join("\n")}
};
`);
