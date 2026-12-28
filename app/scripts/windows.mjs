// windows.mjs — the window of each dish, for the owner's eye (design/decisions.md): it reads a folder of
// photos on this computer and writes ONE page beside it, each photo with its window drawn (the full line), the crop a
// recipe's page would take (the dashes), « sûr » or « pas sûr » and why. Nothing is sent anywhere, no photo is changed,
// and it refuses to write inside this repository: his photos do not belong there, not even on a page.
//
//   node app/scripts/windows.mjs <folder> [<page.html>]     the page: <folder>-fenetres.html when it is not said
//
// The pictures are read by `sharp`, which Wrangler's local Images binding already brings (package-lock.json); a HEIC, as
// an iPhone keeps them, is first made a JPEG by macOS's own `sips`, in a folder removed at the end.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { SIDE, findWindow } from "../src/window.ts";

/** What the site does to a photo before the calculation (window-kept.ts): its 720 px copy, then `SIDE` px, as RGB. */
export async function pixelsOf(photo) {
  const small = await sharp(photo, { autoOrient: true }).resize(720, 720, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 80 }).toBuffer();
  const { data, info } = await sharp(small).resize(SIDE, SIDE, { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const rgb = info.channels === 3 ? new Uint8Array(data) : Uint8Array.from({ length: info.width * info.height * 3 }, (_, i) => data[((i / 3) | 0) * info.channels]);
  return { rgb, width: info.width, height: info.height, small };
}

const esc = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const percent = (v) => `${(v * 100).toFixed(2)}%`;

/** One photo on the page. `found` is what the calculation answers. */
export function figure(name, { small, width, height }, found) {
  const box = ({ x, y, w, h }, more) => `<rect x="${percent(x)}" y="${percent(y)}" width="${percent(w)}" height="${percent(h)}" ${more}/>`;
  const { window: at, crop } = found.sure ? found : {};
  const drawn = found.sure ? box(crop, `class="crop"`) + box(at, `rx="${percent(at.r * at.w)}" ry="${percent(at.r * at.h)}" class="under"`) + box(at, `rx="${percent(at.r * at.w)}" ry="${percent(at.r * at.h)}"`) : "";
  return `<figure class="${found.sure ? "sure" : "unsure"}"><div style="aspect-ratio:${width}/${height}"><img src="data:image/jpeg;base64,${Buffer.from(small).toString("base64")}" alt=""><svg>${drawn}</svg></div>`
    + `<figcaption><b>${found.sure ? "sûr" : "pas sûr"}</b>${found.sure ? "" : ` : ${esc(found.why)}`}${found.tone ? ` <i style="background:${found.tone}"></i>` : ""}<br>${esc(name)}</figcaption></figure>`;
}

const STYLE = `body{margin:24px;font:16px/1.4 -apple-system,sans-serif;background:#f4f1ea;color:#222}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px;align-items:start}`
  + `figure{margin:0;background:#fff;padding:10px;border-radius:10px}figure div{position:relative}figure img,figure svg{position:absolute;inset:0;width:100%;height:100%}rect{fill:none;stroke:#fff;stroke-width:3}`
  + `rect.under{stroke:#000;stroke-width:6;opacity:.5}rect.crop{stroke:#fff;stroke-width:2;stroke-dasharray:7 6;opacity:.9}figcaption{margin-top:8px;overflow-wrap:anywhere}.unsure b{color:#b3261e}i{display:inline-block;width:1em;height:1em;border-radius:50%;vertical-align:-2px}`;

async function main([folder, page]) {
  if (!folder) throw new Error("windows: the folder of photos is needed");
  const from = realpathSync(folder), to = page ? resolve(page) : `${from}-fenetres.html`;
  const repository = realpathSync(fileURLToPath(new URL("../..", import.meta.url))), where = realpathSync(dirname(to));
  if (`${where}${sep}`.startsWith(`${repository}${sep}`)) throw new Error(`windows: ${to} is inside this repository; name a page elsewhere`);
  const tmp = mkdtempSync(join(tmpdir(), "windows-")), figures = [], times = [], unread = [];
  let sure = 0;
  try {
    for (const name of readdirSync(from).filter((f) => /\.(jpe?g|png|webp|hei[cf])$/i.test(f) && !f.startsWith(".")).sort()) {
      try {
        let file = join(from, name);
        if (/\.hei[cf]$/i.test(extname(name))) {
          execFileSync("sips", ["-s", "format", "jpeg", file, "--out", join(tmp, "photo.jpg")], { stdio: "ignore" });
          file = join(tmp, "photo.jpg");
        }
        const picture = await pixelsOf(readFileSync(file)), before = performance.now(), found = findWindow(picture.rgb, picture.width, picture.height);
        times.push(performance.now() - before);
        if (found.sure) sure += 1;
        figures.push(figure(name, picture, found));
      } catch (e) { unread.push(name); console.error(`windows: ${name} cannot be read: ${e instanceof Error ? e.message : String(e)}`); }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  if (!figures.length) throw new Error("windows: no photo there that can be read");
  const middle = times.sort((a, b) => a - b)[times.length >> 1], said = `${figures.length} photos : ${sure} « sûr », ${figures.length - sure} « pas sûr »${unread.length ? `, ${unread.length} illisibles (${unread.join(", ")})` : ""}`;
  writeFileSync(to, `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fenêtres : ${esc(basename(from))}</title><style>${STYLE}</style><h1>${esc(said)}</h1>`
    + `<p>Trait plein : la fenêtre du plat. Tirets : le cadrage pour la page d’une recette. « Pas sûr » : la photo entière.</p><main>${figures.join("")}</main></html>\n`);
  console.log(`windows: ${said}; ${Math.round(middle)} ms (median)\n${to}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  await main(process.argv.slice(2)).catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
}
