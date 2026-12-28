// How fast the readers' pages answer a finger, measured. Run from app/, by hand, never by the gate:
//
//   node e2e/swift-measure.mjs <name>=<an app folder> [<name>=<another>] [--runs 5] [--no-browser]
//
// Each folder is a copy of app/ at one commit with its node_modules (a git worktree does). For each: a fresh local
// database and bucket with twelve made-up recipes, a photo of some 400 KB each — what a photo of the demo weighs — its
// Worker on this machine with EVERY round trip to the database held 80 ms (four of them made 0.23 to 0.42 s before a
// page's first byte on the demo; here there is no distance, so it is put back), and between it and the browser a slow
// 4G line: 150 ms a request, 1.6 Mbit/s shared by all that comes down (the figures Lighthouse calls « slow 4G »).
// The browser is this computer WebKit in a window of 393 × 852 (swift-measure.swift). It is NOT an iPhone: a Mac has no finger, so the touch is its mouse, 90 ms down, then let go; when a real iPhone draws
// `:active` is not seen here. Nothing of Cloudflare's account is reached, no real recipe is read.
// Each run leaves a picture, .wrangler/swift-measure/<name>-<run>.png: the home a quarter of a second after a touch, its
// photos still on their way — a photo not there must be its quiet ground, never a blue « ? ». It is looked at.
// Prints a table in Markdown: the median of the runs, their least and greatest between brackets.
// --no-browser starts each Worker and the line, reads each page once through them, and stops: the check of the tool.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const args = process.argv.slice(2), browser = !args.includes("--no-browser");
const runs = args.includes("--runs") ? Number(args[args.indexOf("--runs") + 1]) : 5;
const copies = args.filter((a) => /^[\w.-]+=/.test(a)).map((a) => ({ name: a.slice(0, a.indexOf("=")), dir: path.resolve(a.slice(a.indexOf("=") + 1)) }));
if (!copies.length || !(runs > 0)) { console.error("usage: node e2e/swift-measure.mjs <name>=<app folder> … [--runs 5] [--no-browser]"); process.exit(2); }

const DB_MS = 80, LATENCY_MS = 150, BYTES_A_MS = 1.6e6 / 8 / 1000, RECIPES = 12, WORKER_PORT = 8911, LINE_PORT = 8912;
const here = path.resolve(".wrangler/swift-measure"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(here, { recursive: true, force: true });
mkdirSync(here, { recursive: true });

/** A made-up photo, 1,200 × 1,600: soft patches of colour with a grain, so it weighs what a real one does. */
function photo(n) {
  const [w, h] = [1200, 1600], bmp = Buffer.alloc(54 + w * h * 3), out = path.join(here, `${n}.jpg`);
  bmp.write("BM"); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(w, 18); bmp.writeInt32LE(h, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
  let seed = 977 * (n + 1);
  for (let y = 0, at = 54; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const grain = ((seed >>> 16) % 23) - 11, soft = 60 * Math.sin((x + n * 90) / 170) + 50 * Math.cos((y - n * 60) / 210);
    for (const base of [70, 110, 160]) bmp[at++] = Math.max(0, Math.min(255, base + soft + grain));
  }
  writeFileSync(`${out}.bmp`, bmp);
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "60", `${out}.bmp`, "--out", out], { stdio: "ignore" });
  rmSync(`${out}.bmp`);
  return out;
}

/** The Worker of one copy, its database made slow: the entry is written in that copy's own ignored folder. */
const ENTRY = `// written by e2e/swift-measure.mjs: src/index.ts with every round trip to the database held ${DB_MS} ms
import worker from "../src/index";
export * from "../src/index";
const held = (go) => new Promise((r) => setTimeout(r, ${DB_MS})).then(go);
const real = new WeakMap();
const slow = (s) => { const w = { bind: (...v) => slow(s.bind(...v)), first: (...a) => held(() => s.first(...a)), all: () => held(() => s.all()), run: () => held(() => s.run()) }; real.set(w, s); return w; };
export default { fetch: (request, env, ctx) => worker.fetch(request, { ...env, DB: { prepare: (q) => slow(env.DB.prepare(q)), batch: (l) => held(() => env.DB.batch(l.map((s) => real.get(s)))) } }, ctx) };
`;

const files = Array.from({ length: RECIPES }, (_, n) => ({ n, file: photo(n) })).map((p) => {
  const bytes = execFileSync("shasum", ["-a", "256", p.file], { encoding: "utf8" });
  return { ...p, sha: bytes.slice(0, 64), size: statSync(p.file).size, id: createHash("md5").update(`photo ${p.n}`).digest("hex") };
});
const quote = (s) => `'${s.replaceAll("'", "''")}'`;
writeFileSync(path.join(here, "book.sql"), files.map((p) => {
  const id = createHash("md5").update(`recipe ${p.n}`).digest("hex");
  const body = { title: `Made-up dish number ${p.n + 1}`, category: ["Entrées", "Plats", "Desserts"][p.n % 3], serves: "4", time: "1 h", photos: [{ id: p.id, kind: "plat" }],
    ingredients: Array.from({ length: 9 }, (_, i) => ({ text: `${i + 1} made-up things`, unsure: false })), steps: Array.from({ length: 6 }, (_, i) => `Made-up step ${i + 1}, long enough to take a second line on a phone.`), tip: "A made-up tip.", story: "A made-up story." };
  return `INSERT INTO photo (id, sha256, bytes, width, height, type) VALUES ('${p.id}', '${p.sha}', ${p.size}, 1200, 1600, 'image/jpeg');\n`
    + `INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES ('${id}', 'made-up-dish-${p.n + 1}', 'publiée', 1, 1, 1);\n`
    + `INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES ('${id}', 1, ${quote(JSON.stringify(body))}, 'chat');`;
}).join("\n"));

/** The slow line, and what went down it: photos alone are counted, their answers' heads included (some 300 bytes each). */
function line() {
  let free = 0, seen = { asked: 0, bytes: 0 };
  const server = http.createServer((q, s) => {
    const isPhoto = q.url.startsWith("/photo/");
    setTimeout(() => {
      const up = http.request({ host: "127.0.0.1", port: WORKER_PORT, path: q.url, method: q.method, headers: q.headers }, (r) => {
        const head = r.rawHeaders.join(" ").length + 20;
        s.writeHead(r.statusCode, r.headers);
        if (isPhoto) { seen.asked++; seen.bytes += head; }
        (async () => { for await (const all of r) {
          for (let i = 0; i < all.length; i += 4096) { // small pieces, so that several answers share the line as they would
            const piece = all.subarray(i, i + 4096), now = Date.now();
            free = Math.max(free, now) + piece.length / BYTES_A_MS;
            if (free - now > 1) await sleep(free - now);
            if (s.destroyed) return up.destroy(); // the browser gave it up: the line is free again
            if (isPhoto) seen.bytes += piece.length;
            s.write(piece);
          }
        } s.end(); })().catch(() => s.destroy());
      });
      up.on("error", () => s.destroy());
      q.pipe(up);
    }, LATENCY_MS);
  });
  return new Promise((r) => server.listen(LINE_PORT, "127.0.0.1", () => r({ close: () => new Promise((d) => { server.closeAllConnections(); server.close(d); }), count: () => { const was = seen; seen = { asked: 0, bytes: 0 }; return was; } })));
}

const runner = path.join(here, "tari-swift-measure");
if (browser) execFileSync("swiftc", ["-O", "-o", runner, path.resolve("e2e/swift-measure.swift")], { stdio: "inherit" });

/** One run of the browser: it asks for the count between the first visit and the second by a line on its output. */
function drive(count, picture) {
  return new Promise((resolve, reject) => {
    count(); // what the run before it asked for its picture is not this one's
    const child = spawn(runner, [`http://127.0.0.1:${LINE_PORT}`, "/recette/made-up-dish-2", picture], { stdio: ["pipe", "pipe", "inherit"] });
    let said = "", first = null, second = null;
    child.stdout.on("data", (d) => {
      said += d;
      if (first === null && said.includes("first visit over\n")) { first = count(); child.stdin.write("go\n"); }
      if (second === null && said.includes("second visit over\n")) { second = count(); child.stdin.write("go\n"); } // before the picture's own load
    });
    child.on("exit", (code) => {
      const last = said.trim().split("\n").at(-1);
      if (code !== 0) return reject(new Error(`the browser's run failed: ${last}`));
      resolve({ ...JSON.parse(last), first, second });
    });
  });
}

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const table = [];
for (const copy of copies) {
  const state = path.join(here, `state-${copy.name}`), wrangler = path.join(copy.dir, "node_modules/.bin/wrangler");
  // No sign-in of this computer is in reach: a home of its own, as the gate's (scripts/gate.sh, « sealed »).
  const env = { PATH: process.env.PATH, HOME: path.join(here, "home"), TMPDIR: here, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false" };
  mkdirSync(env.HOME, { recursive: true });
  const local = (...a) => { const r = spawnSync(wrangler, [...a, "--local", "--persist-to", state], { cwd: copy.dir, env, encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stdout + r.stderr); };
  local("d1", "migrations", "apply", "DB");
  local("d1", "execute", "DB", "--file", path.join(here, "book.sql"));
  for (const p of files) local("r2", "object", "put", `tari-files/photos/${p.sha}.jpg`, "--file", p.file, "--content-type", "image/jpeg", "--jurisdiction", "eu");
  mkdirSync(path.join(copy.dir, ".wrangler"), { recursive: true });
  writeFileSync(path.join(copy.dir, ".wrangler/swift-measure-entry.js"), ENTRY);
  const dev = spawn(wrangler, ["dev", ".wrangler/swift-measure-entry.js", "--local", "--ip", "127.0.0.1", "--port", String(WORKER_PORT), "--persist-to", state, "--show-interactive-dev-session=false",
    "--var", "ANTHROPIC_API_KEY:made-up-key-not-real", "--var", "TELL_HIM:non"], { cwd: copy.dir, env, stdio: ["ignore", "ignore", "pipe"] });
  let complaints = "";
  dev.stderr.on("data", (d) => { complaints += d; });
  const slow = await line();
  try {
    const up = Date.now() + 90_000;
    while (!(await fetch(`http://127.0.0.1:${WORKER_PORT}/health`).then((r) => r.ok, () => false))) { if (Date.now() > up || dev.exitCode !== null) throw new Error(`the Worker of ${copy.name} did not start\n${complaints}`); await sleep(500); }
    // The first byte of each page, the line's 150 ms taken off: what the site itself takes.
    const first = async (address) => { const list = []; for (let i = 0; i < 5; i++) { const from = performance.now(), r = await fetch(`http://127.0.0.1:${WORKER_PORT}${address}`); list.push(performance.now() - from); await r.arrayBuffer(); if (!r.ok) throw new Error(`${address}: ${r.status}`); } return Math.round(middle(list)); };
    const site = { home: await first("/"), recipe: await first("/recette/made-up-dish-2") };
    const one = await fetch(`http://127.0.0.1:${LINE_PORT}/photo/${files[0].id}.jpg`);
    if ((await one.arrayBuffer()).byteLength !== files[0].size) throw new Error("a photo did not come whole down the slow line");
    slow.count();
    const seen = [];
    for (let i = 0; browser && i < runs; i++) { seen.push(await drive(slow.count, path.join(here, `${copy.name}-${i + 1}.png`))); console.error(`${copy.name}, run ${i + 1}: ${JSON.stringify(seen.at(-1))}`); }
    table.push({ name: copy.name, site, kept: one.headers.get("cache-control"), seen });
  } finally {
    await slow.close();
    const gone = new Promise((r) => dev.on("exit", r));
    dev.kill("SIGTERM");
    await gone;
  }
}

const of = (rows, pick, unit = " ms") => (rows.length ? `${middle(rows.map(pick)).toLocaleString("en-GB")}${unit} (${Math.min(...rows.map(pick)).toLocaleString("en-GB")} to ${Math.max(...rows.map(pick)).toLocaleString("en-GB")})` : "not run");
const kb = (n) => Math.round(n / 1024);
console.log(`| ${["", ...table.map((t) => t.name)].join(" | ")} |\n|${"---|".repeat(table.length + 1)}`);
for (const [what, cell] of [
  ["The site's first byte, a recipe, with no line", (t) => `${t.site.recipe} ms`],
  ["The site's first byte, the home, with no line", (t) => `${t.site.home} ms`],
  ["Touch to the first visible change", (t) => of(t.seen, (s) => s.change)],
  ["… of which the touched row answered", (t) => (t.seen.length ? `${t.seen.filter((s) => s.lit).length} of ${t.seen.length}` : "not run")],
  ["Touch to the recipe readable", (t) => of(t.seen, (s) => s.readable)],
  ["Touch to its photo whole", (t) => of(t.seen, (s) => s.photo)],
  ["Photos on the second visit, KB", (t) => of(t.seen, (s) => kb(s.second.bytes), "")],
  ["Photos on the second visit, requests", (t) => of(t.seen, (s) => s.second.asked, "")],
  ["Photos on the first visit, KB", (t) => of(t.seen, (s) => kb(s.first.bytes), "")],
]) console.log(`| ${[what, ...table.map(cell)].join(" | ")} |`);
