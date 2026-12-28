// What her thread costs her page, measured. Run from app/, by hand, never by the gate:
//
//   node e2e/thread-measure.mjs <a save of the test database, .sql> <name>=<an app folder> [<name>=<another>]
//     [--times 1,4] [--touches 5] [--last 30] [--slow] [--no-browser]
//
// The save is loaded into a LOCAL database alone. Nothing of it is printed, only counts,
// weights and times. `--times 4` repeats the record three times more, earlier, under other ids, for a thread as long as
// hers may grow. `--last 30` is a what-if of the page alone: the line drops all but the last messages of the answer, and
// the cards older than them. `up`: a copy whose page opens on the last messages is also read forty by forty to
// the very first, and each read's weight, trips and rows are said. Every round trip to the database is held 80 ms (swift-measure.mjs);
// the line is an ordinary 4G: 60 ms a request, 10 Mbit/s (`--slow`: swift-measure.mjs's, 150 ms and 1.6 Mbit/s), the
// JSON compressed as Cloudflare does. Photos are one made-up JPEG of 1,200 × 1,600 from the line itself: the save holds none. The browser is this computer's WebKit at 393 × 852
// (thread-measure.swift): NOT an iPhone, and a faster machine than hers.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { TOKEN } from "./fixtures.mjs";

const args = process.argv.slice(2), after = (flag, or) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : or);
const save = args.find((a) => a.endsWith(".sql")), copies = args.filter((a) => /^[\w.-]+=/.test(a)).map((a) => ({ name: a.slice(0, a.indexOf("=")), dir: path.resolve(a.slice(a.indexOf("=") + 1)) }));
const times = after("--times", "1").split(",").map(Number), touches = Number(after("--touches", "5")), last = Number(after("--last", "0")), browser = !args.includes("--no-browser");
if (!save || !copies.length) { console.error("usage: node e2e/thread-measure.mjs <save.sql> <name>=<app folder> … [--times 1,4] [--touches 5] [--last 30] [--slow] [--no-browser]"); process.exit(2); }

const slowLine = args.includes("--slow"), DB_MS = 80, LATENCY_MS = slowLine ? 150 : 60, BYTES_A_MS = (slowLine ? 1.6e6 : 10e6) / 8 / 1000, WORKER_PORT = 8921, LINE_PORT = 8922;
const here = path.resolve(".wrangler/thread-measure"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(here, { recursive: true, force: true });
mkdirSync(path.join(here, "home"), { recursive: true });

/** One made-up photo with a grain, so it weighs what a real one does. */
const PHOTO = (() => {
  const [w, h] = [1200, 1600], bmp = Buffer.alloc(54 + w * h * 3), out = path.join(here, "photo.jpg");
  bmp.write("BM"); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(w, 18); bmp.writeInt32LE(h, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
  for (let y = 0, at = 54, seed = 977; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    for (const base of [70, 110, 160]) bmp[at++] = Math.max(0, Math.min(255, base + 60 * Math.sin(x / 170) + 50 * Math.cos(y / 210) + ((seed >>> 16) % 23) - 11));
  }
  writeFileSync(`${out}.bmp`, bmp);
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "60", `${out}.bmp`, "--out", out], { stdio: "ignore" });
  return readFileSync(out);
})();

/** The Worker of one copy: every round trip held, counted by request, with the rows it read. Read at /__trips, then forgotten. */
const ENTRY = `// written by e2e/thread-measure.mjs: src/index.ts with every round trip to the database held ${DB_MS} ms, and counted
import worker from "../src/index";
export * from "../src/index";
let log = [];
export default { fetch: async (request, env, ctx) => {
  const url = new URL(request.url);
  if (url.pathname === "/__trips") { const was = log; log = []; return Response.json(was); }
  const mine = { path: request.method + " " + url.pathname, trips: 0, rows: 0, ms: 0 }, real = new WeakMap(), from = Date.now();
  const held = async (go) => { mine.trips++; await new Promise((r) => setTimeout(r, ${DB_MS})); return go(); };
  const read = (r) => { for (const x of [r].flat()) mine.rows += x?.meta?.rows_read ?? 0; return r; };
  const slow = (s) => { const w = { bind: (...v) => slow(s.bind(...v)), first: (...a) => held(async () => { const r = read(await s.all()).results[0] ?? null; return a.length && r ? r[a[0]] : r; }), all: () => held(async () => read(await s.all())), run: () => held(async () => read(await s.run())) }; real.set(w, s); return w; };
  const DB = { prepare: (q) => slow(env.DB.prepare(q)), batch: (l) => held(async () => read(await env.DB.batch(l.map((s) => real.get(s))))) };
  const answer = await worker.fetch(request, { ...env, DB }, ctx);
  mine.ms = Date.now() - from;
  log.push(mine);
  return answer;
} };
`;

/** The save, whole, and `n` - 1 more of its record before it, under other ids. Straight into the local database's own file. */
function fill(file, n) {
  const db = new DatabaseSync(file);
  for (const { name, type } of db.prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'trigger', 'index') AND sql IS NOT NULL AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'").all()) db.exec(`DROP ${type} IF EXISTS "${name}"`);
  db.exec(readFileSync(save, "utf8"));
  db.function("other", { deterministic: true }, (k, id) => createHash("md5").update(`${k} ${id}`).digest("hex"));
  for (let k = 1; k < n; k++) {
    const id = (c) => `CASE WHEN ${c} IS NULL THEN NULL ELSE other(${k}, ${c}) END`, at = `strftime('%Y-%m-%dT%H:%M:%fZ', x.at, '-${k * 30} days')`, own = `x.at >= (SELECT v FROM base)`;
    db.exec("CREATE TEMP TABLE IF NOT EXISTS base AS SELECT min((SELECT min(at) FROM recipe), (SELECT min(at) FROM message)) AS v"); // once: only the save's own rows are copied
    db.exec(`INSERT INTO turn SELECT ${id("x.id")}, x.status, x.started_at, x.ms, x.error_kind, ${id("x.retry_of")}, ${at} FROM turn x WHERE ${own} AND x.status <> 'en cours';
      INSERT INTO message SELECT ${id("x.id")}, x.who, x.text, x.fixed_id, x.photo_ids, ${id("x.turn_id")}, ${at}, x.session_id FROM message x WHERE ${own} AND (x.fixed_id IS NULL OR x.fixed_id NOT LIKE 'welcome.%');
      INSERT INTO recipe SELECT ${id("x.id")}, CASE WHEN x.slug IS NULL THEN NULL ELSE x.slug || '-made-${k}' END, x.state, x.ever_published, x.latest_version, x.published_version, ${at} FROM recipe x WHERE ${own};
      INSERT INTO recipe_version SELECT ${id("x.recipe_id")}, x.n, x.body, x.made_by, ${id("x.turn_id")}, ${at} FROM recipe_version x WHERE ${own};
      INSERT INTO card SELECT ${id("x.id")}, x.kind, ${id("x.recipe_id")}, x.version, x.state, ${id("x.turn_id")}, ${at} FROM card x WHERE ${own};
      INSERT INTO event (kind, who, turn_id, recipe_id, card_id, data, device, at, session_id) SELECT x.kind, x.who, ${id("x.turn_id")}, ${id("x.recipe_id")}, ${id("x.card_id")},
        CASE WHEN json_extract(x.data, '$.line') IS NULL THEN x.data ELSE json_set(x.data, '$.line', ${id("json_extract(x.data, '$.line')")}) END, x.device, ${at}, x.session_id
        FROM event x WHERE ${own} AND x.kind NOT IN ('prévenu', 'look proposé', 'look gardé')`);
  }
  db.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, 'made-up browser')").run("e2".repeat(16), createHash("sha256").update(TOKEN).digest("hex"));
  const one = (q) => Object.values(db.prepare(q).get())[0];
  const what = { messages: one("SELECT count(*) FROM message"), hers: one("SELECT count(*) FROM message WHERE who = 'elle'"), cards: one("SELECT count(*) FROM card"), recipes: one("SELECT count(*) FROM recipe"), events: one("SELECT count(*) FROM event") };
  db.close();
  return what;
}

/** The what-if of the last messages: what the page would be sent (design/decisions.md) — the cards and looks of that part alone. */
function trimmed(answer) {
  const messages = answer.messages.slice(-last), from = messages[0]?.at ?? "", turns = new Set(messages.filter((m) => m.who === "chat" && m.turn).map((m) => m.turn));
  return { ...answer, messages, cards: answer.cards.filter((c) => c.at >= from || turns.has(c.turn)) };
}

/** The line: it compresses the JSON, serves the photo, and says what went down it. */
function line() {
  let free = 0, seen = [];
  const server = http.createServer((q, s) => {
    const said = { path: `${q.method} ${q.url.split("?")[0]}`, plain: 0, sent: 0 };
    seen.push(said);
    const send = async (status, headers, body) => {
      said.sent = body.length;
      s.writeHead(status, { ...headers, "content-length": body.length });
      for (let i = 0; i < body.length; i += 4096) {
        const piece = body.subarray(i, i + 4096), now = Date.now();
        free = Math.max(free, now) + piece.length / BYTES_A_MS;
        if (free - now > 1) await sleep(free - now);
        if (s.destroyed) return;
        s.write(piece);
      }
      s.end();
    };
    setTimeout(() => {
      if (/^\/(cuisine\/)?photo\//.test(q.url)) return send(200, { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" }, PHOTO);
      const up = http.request({ host: "127.0.0.1", port: WORKER_PORT, path: q.url, method: q.method, headers: { ...q.headers, "accept-encoding": "identity" } }, async (r) => {
        const parts = [];
        for await (const p of r) parts.push(p);
        let body = Buffer.concat(parts);
        const headers = { ...r.headers };
        delete headers["transfer-encoding"]; delete headers["content-length"];
        if (last && q.url.startsWith("/cuisine/api/thread")) body = Buffer.from(JSON.stringify(trimmed(JSON.parse(body))));
        said.plain = body.length;
        if (/json|css|javascript|html/.test(headers["content-type"] ?? "") && body.length > 1000 && /\bgzip|\bbr/.test(q.headers["accept-encoding"] ?? "")) {
          if (/\bbr/.test(q.headers["accept-encoding"])) { body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }); headers["content-encoding"] = "br"; } else { body = gzipSync(body); headers["content-encoding"] = "gzip"; } // WebKit offers no brotli over http
        }
        send(r.statusCode, headers, body);
      });
      up.on("error", () => s.destroy());
      q.pipe(up);
    }, LATENCY_MS);
  });
  return new Promise((r) => server.listen(LINE_PORT, "127.0.0.1", () => r({ close: () => new Promise((d) => { server.closeAllConnections(); server.close(d); }), take: () => { const was = seen; seen = []; return was; } })));
}

const runner = path.join(here, "tari-thread-measure");
if (browser) execFileSync("swiftc", ["-O", "-o", runner, path.resolve("e2e/thread-measure.swift")], { stdio: "inherit" });
const drive = () => new Promise((resolve, reject) => {
  const child = spawn(runner, [`http://127.0.0.1:${LINE_PORT}`, TOKEN, String(touches), path.join(here, "last.png")], { stdio: ["ignore", "pipe", "inherit"] });
  let said = "";
  child.stdout.on("data", (d) => { said += d; });
  child.on("exit", (code) => { const end = said.trim().split("\n").at(-1); if (code !== 0) reject(new Error(`the browser's run failed: ${end}`)); else resolve(JSON.parse(end)); });
});

const out = [];
for (const copy of copies) for (const n of times) {
  const state = path.join(here, `state-${copy.name}-${n}`), wrangler = path.join(copy.dir, "node_modules/.bin/wrangler");
  const env = { PATH: process.env.PATH, HOME: path.join(here, "home"), TMPDIR: here, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false" };
  const made = spawnSync(wrangler, ["d1", "execute", "DB", "--command", "SELECT 1", "--local", "--persist-to", state], { cwd: copy.dir, env, encoding: "utf8" });
  if (made.status !== 0) throw new Error(made.stdout + made.stderr);
  const folder = path.join(state, "v3/d1/miniflare-D1DatabaseObject"), what = fill(path.join(folder, readdirSync(folder).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")), n);
  mkdirSync(path.join(copy.dir, ".wrangler"), { recursive: true });
  writeFileSync(path.join(copy.dir, ".wrangler/thread-measure-entry.js"), ENTRY);
  const dev = spawn(wrangler, ["dev", ".wrangler/thread-measure-entry.js", "--local", "--ip", "127.0.0.1", "--port", String(WORKER_PORT), "--persist-to", state, "--show-interactive-dev-session=false",
    "--var", "ANTHROPIC_API_KEY:made-up-key-not-real", "--var", "TELL_HIM:non", "--var", "LOCAL_PLAIN_HTTP:1"], { cwd: copy.dir, env, stdio: ["ignore", "ignore", "pipe"] });
  let complaints = "";
  dev.stderr.on("data", (d) => { complaints += d; });
  const slow = await line();
  try {
    const up = Date.now() + 90_000, direct = `http://127.0.0.1:${WORKER_PORT}`, headers = { cookie: `cuisine=${TOKEN}` };
    while (!(await fetch(`${direct}/manifest.webmanifest`).then((r) => r.ok, () => false))) { if (Date.now() > up || dev.exitCode !== null) throw new Error(`the Worker did not start\n${complaints}`); await sleep(500); }
    const trips = async () => (await fetch(`${direct}/__trips`)).json();
    await (await fetch(`${direct}/cuisine/api/thread`, { headers })).text(); // the first read may write a line of its own
    await trips();
    const read = await fetch(`${direct}/cuisine/api/thread?part=1`, { headers }), text = await read.text();
    if (!read.ok) throw new Error(`the thread: ${read.status} ${text}`);
    const answer = JSON.parse(text), kb = (x) => Math.round(Buffer.byteLength(typeof x === "string" ? x : JSON.stringify(x)) / 1024);
    const one = { copy: copy.name, times: n, last, ...what, thread: (await trips())[0], kb: kb(text), squeezedKb: Math.round(brotliCompressSync(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length / 1024),
      parts: Object.fromEntries(Object.entries(answer).map(([k, v]) => [k, kb(v ?? null)])), drawn: answer.messages.length, sha: createHash("sha256").update(JSON.stringify({ ...answer, now: null })).digest("hex").slice(0, 16) };
    // Then all the way up, as her page asks for it: how many reads, and what each weighed and waited for.
    // A copy older than that gives the whole thread at once, and nothing to go up to.
    one.up = [];
    for (let held = answer; held.older;) {
      const next = await (await fetch(`${direct}/cuisine/api/thread?part=1&from=${held.messages[0].id}&older=1`, { headers })).text(), more = JSON.parse(next), { trips: asked, rows, ms } = (await trips())[0];
      if (more.messages.length <= held.messages.length) throw new Error("nothing older came, and it is said there is more");
      one.up.push({ messages: more.messages.length, kb: kb(next), trips: asked, rows, ms });
      held = more;
    }
    if (browser) {
      slow.take(); await trips();
      const seen = await drive();
      const asked = slow.take(), counted = await trips();
      out.push({ ...one, page: seen, photosAtOpening: seen.opening.photos, lineThread: asked.filter((a) => a.path.endsWith("/api/thread")).map((a) => [Math.round(a.plain / 1024), Math.round(a.sent / 1024)])[0], todo: counted.filter((c) => c.path.includes("/api/todo/")) });
    } else out.push(one);
    console.log(JSON.stringify(out.at(-1), null, 1));
  } finally {
    await slow.close();
    const gone = new Promise((r) => dev.on("exit", r));
    dev.kill("SIGTERM");
    await gone;
  }
}
rmSync(path.join(here, "home"), { recursive: true, force: true });
for (const copy of copies) for (const n of times) rmSync(path.join(here, `state-${copy.name}-${n}`), { recursive: true, force: true }); // the save's words do not stay here
