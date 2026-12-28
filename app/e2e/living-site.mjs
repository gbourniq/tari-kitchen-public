// The living home drawn for a browser with no server and no database (design/decisions.md): the site's own
// drawing functions, bundled by the esbuild Wrangler brings, over recipes, windows and photos made up here.
// e2e/living.spec.ts and e2e/examples.spec.ts answer their pages' requests with it: nothing is written in the browser
// tests' shared database. For the second, `site.of(n, hers)`: the site's own routes with n recipes of hers, the examples
// and their switch included, live's settings, no look kept.

import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP = fileURLToPath(new URL("..", import.meta.url));
const HEADINGS = ["Plats", "Desserts", "Entrées", "Soupes", "Accompagnements", "Boissons"];
/** @type {[number, number, number, number, number][]} a round plate, an oval, a tin */
const WINDOWS = [[.2, .1, .55, .733, .5], [.1, .25, .8, .55, .5], [.12, .15, .75, .7, .2]];
const id = (/** @type {number} */ n) => String(n).padStart(32, "0");

export async function livingSite() {
  const { build } = createRequire(join(APP, "package.json"))("esbuild");
  const out = join(tmpdir(), `tari-living-${process.pid}-${Date.now()}.mjs`);
  await build({
    stdin: { contents: `export * from "./src/readers"; export * from "./src/living"; export * from "./src/touch"; export { COOKED_PATH, cookedScript } from "./src/cooked"; export { drawingFile } from "./src/drawing"; export { readBody } from "./src/recipes"; export { mascotFile } from "./src/install"; export { exampleSite } from "./src/examples/site"; export { EXAMPLES_CSS, examplesSheet, offered, phoneSays, switched } from "./src/examples/draw"; export { EXAMPLES } from "./src/examples/index";`, resolveDir: APP, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "error", external: ["cloudflare:workers"], loader: { ".css": "text", ".mjs": "text", ".jpg": "binary" },
  });
  const m = await import(pathToFileURL(out).href);
  rmSync(out);
  // Every third photo is « not sure ».
  const DB = { prepare: () => ({ bind: (/** @type {string} */ ids) => ({ run: async () => {}, all: async () => ({ results: JSON.parse(ids).flatMap((/** @type {string} */ i) => {
    const w = Number(i) % 3 === 2 ? null : WINDOWS[Number(i) % WINDOWS.length];
    return w ? [{ id: i, sure: 1, x: w[0], y: w[1], w: w[2], h: w[3], r: w[4] }] : [];
  }) }) }) }) };
  const env = { TARI_ENV: "live", DB }, ctx = { waitUntil() {} };
  // The 199th has no ingredients, the 200th no steps. The 42nd has a dish, then two pages of paper, standing.
  const book = (/** @type {number} */ n, /** @type {number} */ heads) => Array.from({ length: n }, (_, i) => ({
    id: `r-${i}`, slug: `made-up-${i}`,
    body: { ...m.readBody({}), title: i % 4 === 1 ? `Made-up dish ${i} with a much longer name to hold` : `Made-up dish ${i}`, category: HEADINGS[i % heads], time: "45 min", serves: "4", ingredients: i === 198 ? [] : [{ text: `1 made-up root ${i === 40 ? "of zanzibar" : ""}`, unsure: false }], steps: i === 199 ? [] : ["A made-up step."] },
    photos: i % 9 === 7 ? [] : [{ id: id(i), kind: i % 9 === 8 ? "recette papier" : "plat", width: 1200, height: 900 }, ...(i === 41 ? [541, 941].map((n) => ({ id: id(n), kind: "recette papier", width: 900, height: 1200 })) : i % 2 ? [{ id: id(i + 500), kind: "plat", width: 900, height: 1200 }] : [])],
  }));
  const drawn = async (/** @type {string} */ address) => {
    const { pathname, searchParams: q } = new URL(address);
    const photo = /^\/photo\/(\d+)/.exec(pathname);
    if (photo) return { contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#8a6a4a"/><circle cx="600" cy="450" r="330" fill="hsl(${(Number(photo[1]) * 47) % 360} 55% 45%)"/></svg>` };
    const file = m.livingFile(pathname) ?? (pathname === m.LOOK_PATH ? m.look() : pathname === m.TOUCH_PATH ? m.touchScript() : pathname === m.SHARE_PATH ? m.shareScript() : pathname === m.COOKED_PATH ? m.cookedScript() : pathname.startsWith("/mascot/") ? m.mascotFile(pathname.slice(8)) : m.drawingFile(pathname));
    if (file) return { contentType: file.headers.get("content-type"), body: Buffer.from(await file.arrayBuffer()) };
    // « Je l'ai faite »: the answer of a day that is not full; nothing is kept (test/cooked.test.ts has the rest).
    if (/^\/recette\/made-up-\d+\/faite$/.test(pathname)) return { contentType: "application/json", body: JSON.stringify({ promised: true }) };
    const slug = /^\/recette\/made-up-(\d+)$/.exec(pathname);
    if (pathname !== "/" && !slug) return { status: 404, contentType: "text/html", body: "" };
    const all = book(Number(q.get("n") ?? (slug ? 200 : 46)), Number(q.get("heads") ?? 6)), reader = { signedIn: q.has("hers"), waiting: 3 };
    const look = m.lookAs(env, { theme: q.get("theme"), title: q.get("title"), cover_recipe_id: q.get("cover"), text_size: q.get("size"), card_style: q.get("cards"), variant: null, home: "vivante" });
    const page = slug ? await m.otherRecipe(env, ctx, all[Number(slug[1])], look, m.recipePage(all[Number(slug[1])], reader, look, true))
      : await m.homeOf(env, ctx, { all, firsts: all.map((r) => r.id), reader, look, now: new Date("2026-12-25T12:00:00Z") }, () => "today's home");
    return { contentType: "text/html; charset=utf-8", body: page };
  };
  const shelf = { shown: m.EXAMPLES, removed: [], copied: new Map(), allRemoved: false };
  /** With n recipes of hers: of the first four, two have a photo of their dish, one a page's alone, one none. */
  const few = (/** @type {number} */ n) => book(n, 6).map((r, i) => ({ ...r, photos: i === 2 ? [{ id: id(i), kind: "recette papier", width: 900, height: 1200 }] : i === 3 ? [] : r.photos }));
  const of = (/** @type {number} */ n, hers = false) => async (/** @type {string} */ address, /** @type {{ method?: string, cookie?: string, body?: string | null }} */ asked = {}) => {
    const { pathname } = new URL(address), headers = asked.cookie ? { cookie: asked.cookie } : undefined, reader = { signedIn: hers, waiting: 0 };
    const request = new Request(address, { method: asked.method ?? "GET", headers, body: asked.method === "POST" ? asked.body : undefined });
    const sent = async (/** @type {Response} */ r) => ({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
    if (asked.method === "POST") return pathname === "/" ? sent(await m.switched(request)) : { status: 404, body: "" };
    if (pathname === m.EXAMPLES_CSS) return sent(m.examplesSheet());
    // The database of the site's own route for them: nothing removed, no look kept, n recipes published.
    const own = { prepare: (/** @type {string} */ sql) => { const q = { bind: () => q, run: async () => {}, all: async () => ({ results: [] }), first: async () => (/count\(\*\)/.test(sql) ? { n } : null) }; return q; } };
    if (pathname.startsWith("/exemple/")) return sent(await m.exampleSite(request, { TARI_ENV: "live", DB: own }, pathname.slice(9), Promise.resolve(reader), ctx));
    if (pathname.startsWith("/cuisine/page/")) return { status: 200, contentType: "text/javascript", body: "" }; // her menu's script: e2e/menu.spec.ts's
    if (pathname !== "/") return drawn(address);
    const all = few(n), look = m.lookAs(env, null);
    const page = await m.homeOf(env, ctx, { all, firsts: all.map((r) => r.id), reader, look, examples: m.offered(env, shelf, n, m.phoneSays(request)), now: new Date("2026-12-25T12:00:00Z") }, () => "today's home");
    return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: page };
  };
  return Object.assign(drawn, { of, EXAMPLES: m.EXAMPLES });
}
