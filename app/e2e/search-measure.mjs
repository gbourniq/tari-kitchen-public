// What one search costs the site, measured (design/decisions.md, part D: « to be measured, not
// assumed »). Run from app/, by hand, never by the gate, with nothing of this computer's sign-in in reach:
//
//   node e2e/search-measure.mjs [--messages 1000,10000] [--recipes 100]
//
// For each number of messages: a fresh LOCAL database with the migrations, filled with made-up text — hers and the
// chat's by turns, one message in a hundred of some 3,000 characters — and that many recipes; the Worker of this folder
// over it; then twenty searches, one after another, each timed from the request to the end of the answer. Printed: the
// first search of all (the Worker is cold), the middle and the worst of the twenty, the bytes the database hands over
// for one search, and the weight of the answers.
//
// THE RULE: over half a second at 10,000 messages, stop. THE LIMITS: « Maximum query
// result size: 50 MB » and « Maximum string, BLOB or table row size: 2,000,000 bytes ». What this does NOT say: how far
// the database is from the Worker, and how fast Cloudflare's machine is. A search makes two round trips — the
// sign-in's, then one batch — which e2e/swift-measure.mjs counts at 80 ms each.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TOKEN, WORKER_PORT } from "./fixtures.mjs";

const args = process.argv.slice(2), after = (flag, or) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : or);
const sizes = after("--messages", "1000,10000").split(",").map(Number), recipes = Number(after("--recipes", "100"));
if (!sizes.every((n) => n > 0) || !(recipes >= 0)) { console.error("usage: node e2e/search-measure.mjs [--messages 1000,10000] [--recipes 100]"); process.exit(2); }

const LIMIT_MS = 500, RESULT_LIMIT = 50_000_000, WRANGLER = path.resolve("node_modules/.bin/wrangler");
const here = path.resolve(".wrangler/search-measure"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(here, { recursive: true, force: true });
mkdirSync(path.join(here, "home"), { recursive: true });
// No sign-in of this computer is in reach: a home of its own, as the gate's (scripts/gate.sh, « sealed »).
const env = { PATH: process.env.PATH, HOME: path.join(here, "home"), TMPDIR: here, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false" };

/** The same made-up words at every run. */
let seed = 977;
const next = (below) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % below; };
const WORDS = `la le les un une des du de et avec dans pour puis au aux j'ai l'ail d'été œufs bœuf crème brûlée pâte sucrée tarte pommes poires citron beurre farine
  sucre vanille cannelle oignons échalotes thym laurier poivre sel cocotte four doucement longtemps minutes degrés mélange ajoute coupe laisse reposer dorer goûte lecteurs dimanche recette photo merci bonjour`.split(/\s+/);
const text = (words) => Array.from({ length: words }, () => WORDS[next(WORDS.length)]).join(" ");
const id = (what) => createHash("md5").update(what).digest("hex");

/** Twenty searches: words found everywhere, some found seldom, several at once, a beginning, none at all. */
const ASKED = ["tarte", "œuf", "bœuf", "ete", "l'ail", "crème brûlée", "tarte aux pommes", "po", "la", "dimanche lecteurs", "topinambour", "introuvable", "rarissime", "citron beurre sucre farine", "180", "GOÛTE",
  "un deux trois quatre cinq six sept huit", "vanille cannelle", "de la pâte", "merci"];

/** Straight into the local database's own file; returns the bytes of the rows one search is handed, by query. */
function fill(file, messages) {
  const db = new DatabaseSync(file);
  db.exec("BEGIN");
  db.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, 'made-up browser')").run("e2".repeat(16), createHash("sha256").update(TOKEN).digest("hex"));
  const message = db.prepare("INSERT INTO message (id, who, text, at) VALUES (?, ?, ?, ?)");
  for (let i = 0; i < messages; i++) {
    const hers = i % 2 === 0, words = i % 100 === 0 ? 550 : hers ? 8 + next(20) : 20 + next(40);
    message.run(id(`message ${i}`), hers ? "elle" : "chat", text(words) + (i % 997 === 5 ? " rarissime" : ""), new Date(Date.UTC(2026, 0, 1) + i * 600_000).toISOString());
  }
  const recipe = db.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)"), version = db.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')");
  const card = db.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')");
  for (let i = 0; i < recipes; i++) {
    const body = { title: text(4), ingredients: Array.from({ length: 10 }, () => ({ text: text(5), unsure: false })), steps: Array.from({ length: 7 }, () => text(22)), tip: text(18), story: text(45) };
    recipe.run(id(`recipe ${i}`));
    version.run(id(`recipe ${i}`), JSON.stringify(body));
    card.run(id(`card ${i}`), id(`recipe ${i}`));
  }
  db.exec("COMMIT");
  const bytes = (query) => Buffer.byteLength(JSON.stringify(db.prepare(query).all()));
  // The columns src/search.ts asks for.
  const read = { messages: bytes("SELECT id, who, at, text FROM message WHERE fixed_id IS NULL"), recipes: bytes("SELECT r.id, r.state, r.slug, v.body, (SELECT id FROM card WHERE recipe_id = r.id) AS card FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version") };
  db.close();
  return read;
}

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)], ms = (n) => `${Math.round(n)} ms`, mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
const table = [];
let slow = false;
for (const messages of sizes) {
  const state = path.join(here, `state-${messages}`), folder = path.join(state, "v3/d1/miniflare-D1DatabaseObject");
  const made = spawnSync(WRANGLER, ["d1", "migrations", "apply", "DB", "--local", "--persist-to", state], { env, encoding: "utf8" });
  if (made.status !== 0) throw new Error(made.stdout + made.stderr);
  const read = fill(path.join(folder, readdirSync(folder).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")), messages);
  const dev = spawn(WRANGLER, ["dev", "--local", "--ip", "127.0.0.1", "--port", String(WORKER_PORT), "--persist-to", state, "--show-interactive-dev-session=false",
    "--var", "ANTHROPIC_API_KEY:made-up-key-not-real", "--var", "TELL_HIM:non", "--var", "LOCAL_PLAIN_HTTP:1"], { env, stdio: ["ignore", "ignore", "pipe"] });
  let complaints = "";
  dev.stderr.on("data", (d) => { complaints += d; });
  try {
    const site = `http://127.0.0.1:${WORKER_PORT}`, up = Date.now() + 90_000;
    while (!(await fetch(`${site}/manifest.webmanifest`).then((r) => r.ok, () => false))) { if (Date.now() > up || dev.exitCode !== null) throw new Error(`the Worker did not start\n${complaints}`); await sleep(500); }
    const search = async (q) => {
      const from = performance.now(), res = await fetch(`${site}/cuisine/api/search`, { method: "POST", headers: { cookie: `cuisine=${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ q }) });
      const answer = await res.text(), took = performance.now() - from;
      if (!res.ok) throw new Error(`« ${q} »: ${res.status} ${answer.slice(0, 200)}`);
      return { q, took, bytes: Buffer.byteLength(answer), found: JSON.parse(answer).found };
    };
    const cold = await search("tarte"), all = [];
    for (const q of ASKED) all.push(await search(q));
    for (const s of all) console.log(`${messages} · « ${s.q} » · ${ms(s.took)} · ${s.found.recipes} recipes, ${s.found.messages} messages · ${s.bytes} bytes`);
    const worst = Math.max(...all.map((s) => s.took));
    if (messages >= 10_000 && worst > LIMIT_MS) slow = true;
    table.push(`| ${messages} | ${recipes} | ${ms(cold.took)} | ${ms(middle(all.map((s) => s.took)))} | ${ms(worst)} | ${mb(read.messages)} (${(100 * read.messages / RESULT_LIMIT).toFixed(1)} % of 50 MB) | ${mb(read.recipes)} | ${Math.round(Math.max(...all.map((s) => s.bytes)) / 1024)} KB |`);
  } finally {
    const gone = new Promise((r) => (dev.exitCode === null ? dev.on("exit", r) : r()));
    dev.kill("SIGTERM");
    await gone;
  }
}
rmSync(here, { recursive: true, force: true });
console.log(`\n| Messages | Recipes | The first of all | Middle of 20 | Worst of 20 | Messages read | Recipes read | Heaviest answer |\n|---|---|---|---|---|---|---|---|\n${table.join("\n")}`);
console.log(`\nOn this Mac, with no distance to the database: add its two round trips. ${slow ? "OVER half a second at 10,000 messages: stop, the copy is ruled now." : "No search over half a second at 10,000 messages or more, or none that long was asked for."}`);
process.exit(slow ? 1 : 0);
