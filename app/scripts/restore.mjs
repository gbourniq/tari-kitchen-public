// restore.mjs — the helper of restore.sh and since.sh (design/architecture.md §13): it finds the backup's folder, reads
// a night of it, checks it against its manifest, writes the replay's SQL and compares what the target holds; it never
// calls Wrangler and reaches nothing — the two scripts do, through `wr`. Called from the repository's top, never by a
// person. A night is what tari-pull writes: manifest.json and tables/<table>.<part>.jsonl; the photos stay in the
// backup's folder, photos/<sha256>.jpg and photos/originals/<id>. Her backup is never inside this repository.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";

/** The one line that says where her backup lives, read by the pull too. */
const BACKUP_PATH = "tools/backup.path";
/** One statement of `d1 execute` stops at 100,000 bytes (§13, step 4). */
const STATEMENT_LIMIT = 100_000;
/** « A few hundred statements » a file (§13, step 4); rows read back a page. */
const STATEMENTS_A_FILE = 200;
const PAGE = 200;
/** The replay's order: what other rows name comes first; a table not named here follows, by name. No table declares
 * a foreign key, so this order is for a reader of a half-run target, not for the database. */
const ORDER = ["access_key", "session", "system_prompt", "call_settings", "turn_context", "message", "photo", "turn", "turn_input",
  "recipe", "recipe_version", "model_call", "card", "wish", "turn_recipe", "event"];
const NAME = /^[a-z][a-z0-9_]*$/;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (why) => {
  console.error(`restore: ${why}`);
  process.exit(1);
};
const stdin = () => readFileSync(0, "utf8");
const inside = (path, folder) => path === folder || path.startsWith(folder + sep);

/** The backup's folder, from its one line of configuration; never this repository, a folder of it, or one around it. */
export function backupFolder(top = process.cwd()) {
  const line = readFileSync(join(top, BACKUP_PATH), "utf8").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#"));
  if (!line) fail(`${BACKUP_PATH} names no folder`);
  const folder = resolve(top, line.replace(/^~(?=\/)/, homedir()));
  const git = (...args) => {
    try {
      return execFileSync("git", args, { cwd: top, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  const common = git("rev-parse", "--path-format=absolute", "--git-common-dir");
  for (const repo of new Set([resolve(top), git("rev-parse", "--show-toplevel"), common && dirname(common)].filter(Boolean))) {
    if (inside(folder, repo) || inside(repo, folder)) fail(`${folder} is inside this repository, or around it: her backup never enters this tree (${BACKUP_PATH})`);
  }
  return folder;
}

function manifestOf(dir) {
  const path = join(dir, "manifest.json");
  if (!existsSync(path)) fail(`no ${path}: nothing pulled here`);
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  for (const table of Object.keys(manifest.tables)) if (!NAME.test(table)) fail(`a table named ${JSON.stringify(table)}`);
  return manifest;
}

/** Where the pull keeps a photo, under photos/: <sha256>.jpg, or originals/<id>. */
export function photoPath(key) {
  const m = /^photos\/([0-9a-f]{64}\.jpg)$/.exec(key) ?? /^(originals\/[0-9a-f]{32})$/.exec(key);
  if (!m) throw new Error(`a photo's key of another shape: ${key}`);
  return m[1];
}

/** A table's files, in order: tables/<table>.0001.jsonl, .0002.jsonl … as the manifest lists them. */
const partsOf = (manifest, table) => manifest.files.map((f) => f.path).filter((p) => new RegExp(`^tables/${table}\\.\\d{4}\\.jsonl$`).test(p)).sort();
const linesOf = (dir, table, manifest = manifestOf(dir)) =>
  partsOf(manifest, table).flatMap((p) => (existsSync(join(dir, p)) ? readFileSync(join(dir, p), "utf8").split("\n").filter(Boolean) : []));
/** The tables to replay and compare, in the replay's order; schema_version is compared, never replayed. */
function tablesOf(manifest) {
  const rank = (t) => (ORDER.indexOf(t) < 0 ? ORDER.length : ORDER.indexOf(t));
  return Object.keys(manifest.tables).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

function literal(value) {
  if (value === null) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  throw new Error(`a value that is not text, a number or null: ${JSON.stringify(value)}`);
}

const idOf = (row) => String(row.id ?? Object.values(row)[0]);

const commands = {
  "backup-path": () => console.log(backupFolder()),
  /** Step 1: the night, every file's byte count and SHA-256, every photo's SHA-256 in `photos` — before any write. */
  check: ([dir, night, photos]) => {
    const manifest = manifestOf(dir);
    if (manifest.night !== night) fail(`${dir}/ holds the night ${manifest.night}, not ${night}`);
    const wrong = [];
    const seen = (at, path, bytes, hash) => {
      if (!existsSync(at)) return wrong.push(`${path}: missing`);
      const data = readFileSync(at);
      if (bytes !== null && data.byteLength !== bytes) return wrong.push(`${path}: ${data.byteLength} bytes, not ${bytes}`);
      if (sha256(data) !== hash) wrong.push(`${path}: its SHA-256 differs`);
    };
    for (const f of manifest.files) seen(join(dir, f.path), f.path, f.bytes, f.sha256);
    for (const p of manifest.photos) seen(join(photos, photoPath(p.key)), `photos/${photoPath(p.key)}`, null, p.sha256);
    for (const table of Object.keys(manifest.tables)) {
      if (partsOf(manifest, table).length === 0) wrong.push(`tables/${table}: not in the manifest's files`);
      else if (linesOf(dir, table, manifest).length !== manifest.tables[table]) wrong.push(`tables/${table}: not ${manifest.tables[table]} rows`);
    }
    if (wrong.length) fail(`the backup does not match its manifest, nothing written:\n${wrong.join("\n")}`);
    console.log(`manifest: ok ${night} — ${manifest.files.length} files, ${manifest.photos.length} photos`);
  },
  /**
   * Steps 2 and 3's one read: the target's schema, then each table's row count — a statement each (one UNION of every
   * table was refused by the local database). `pre`: before the migrations, on the tables the target already has,
   * whose names come on stdin — so a target holding her rows is refused before anything is applied to it.
   */
  "counts-sql": ([dir, pre]) => {
    const has = pre ? new Set(JSON.parse(stdin()).flatMap((r) => r.results ?? []).map((r) => r.name)) : null;
    const tables = tablesOf(manifestOf(dir)).filter((t) => !has || has.has(t));
    console.log([...(pre ? [] : ["SELECT max(n) AS schema FROM schema_version;"]), ...tables.map((t) => `SELECT '${t}' AS t, count(*) AS n FROM "${t}";`)].join(" "));
  },
  /** Step 2: the target ends at the export's schema. Step 3: a target holding rows the night does not hold is never written to. */
  "counts-check": ([dir, db, pre]) => {
    const manifest = manifestOf(dir);
    const read = JSON.parse(stdin()).flatMap((r) => r.results ?? []);
    const want = Math.max(...linesOf(dir, "schema_version", manifest).map((l) => JSON.parse(l).n));
    const have = read.find((r) => "schema" in r)?.schema;
    if (!pre && have !== want) fail(`${db} is at schema ${have}, the export at ${want}: nothing written`);
    const over = read.filter((r) => "t" in r && r.n > manifest.tables[r.t]);
    if (over.length) fail(`the target holds rows this night does not, nothing written: ${over.map((r) => `${r.t} ${r.n} > ${manifest.tables[r.t]}`).join(", ")}`);
  },
  /** Step 4: each row as its own INSERT OR IGNORE, a few hundred a file, into `out`. */
  sql: ([dir, out]) => {
    const manifest = manifestOf(dir);
    let file = 0;
    let batch = [];
    const flush = () => {
      if (batch.length) writeFileSync(join(out, `${String(++file).padStart(5, "0")}.sql`), `${batch.join("\n")}\n`);
      batch = [];
    };
    for (const table of tablesOf(manifest).filter((t) => t !== "schema_version")) {
      for (const line of linesOf(dir, table, manifest)) {
        const row = JSON.parse(line);
        const columns = Object.keys(row);
        for (const c of columns) if (!NAME.test(c)) fail(`a column named ${JSON.stringify(c)} in ${table}`);
        const statement = `INSERT OR IGNORE INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${columns.map((c) => literal(row[c])).join(", ")});`;
        if (Buffer.byteLength(statement) > STATEMENT_LIMIT) fail(`a row whose statement passes ${STATEMENT_LIMIT} bytes — table ${table}, id ${idOf(row)}: nothing more is written (§13, step 4)`);
        batch.push(statement);
        if (batch.length === STATEMENTS_A_FILE) flush();
      }
    }
    flush();
  },
  /** Step 5, one round: the next page of every table not yet read to its end; nothing once all are. */
  "verify-sql": ([dir, stateFile]) => {
    const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8"))
      : { tables: Object.fromEntries(tablesOf(manifestOf(dir)).map((t) => [t, { after: 0, line: 0, done: false, bad: null }])) };
    state.pending = Object.keys(state.tables).filter((t) => !state.tables[t].done);
    writeFileSync(stateFile, JSON.stringify(state));
    console.log(state.pending.map((t) => `SELECT rowid AS _rowid, * FROM "${t}" WHERE rowid > ${state.tables[t].after} ORDER BY rowid LIMIT ${PAGE};`).join(" "));
  },
  /** Step 5: the page read back, row against line. The state holds counters and one id, never a row. */
  "verify-take": ([dir, stateFile]) => {
    const state = JSON.parse(readFileSync(stateFile, "utf8"));
    const manifest = manifestOf(dir);
    const pages = JSON.parse(stdin());
    if (pages.length !== state.pending.length) fail(`${pages.length} answers for ${state.pending.length} tables`);
    state.pending.forEach((table, i) => {
      const s = state.tables[table];
      const lines = linesOf(dir, table, manifest);
      const rows = pages[i].results ?? [];
      for (const { _rowid, ...row } of rows) {
        const want = lines[s.line];
        // schema_version is compared by its numbers alone: the target's migrations wrote it, at their own time.
        const same = want !== undefined && (table === "schema_version" ? JSON.parse(want).n === row.n : want === JSON.stringify(row));
        if (!same && s.bad === null) s.bad = idOf(row);
        s.after = _rowid;
        s.line += 1;
      }
      if (rows.length < PAGE) {
        s.done = true;
        if (s.line < lines.length && s.bad === null) s.bad = idOf(JSON.parse(lines[s.line]));
      }
    });
    writeFileSync(stateFile, JSON.stringify(state));
  },
  /** Step 5's lines: `<table> <count> ok`, then `restore: ok <night> <block>`; or the table and the first id, then `restore: mismatch`. */
  report: ([stateFile, night, block]) => {
    const { tables } = JSON.parse(readFileSync(stateFile, "utf8"));
    const bad = Object.entries(tables).filter(([, s]) => s.bad !== null);
    for (const [table, s] of Object.entries(tables)) console.log(s.bad === null ? `${table} ${s.line} ok` : `${table} ${s.bad}`);
    console.log(bad.length ? "restore: mismatch" : `restore: ok ${night} ${block}`);
    process.exit(bad.length ? 1 : 0);
  },
  /** since.sh: a UTC time as the database writes `at`, or a refusal. */
  "since-sql": ([time]) => {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.(\d{3}))?)?Z$/.exec(time ?? "");
    if (!m || Number.isNaN(Date.parse(time))) fail("a UTC time is written 2026-12-25T10:30Z");
    const at = `'${m[1]}T${m[2]}:${m[3] ?? "00"}.${m[4] ?? "000"}Z'`;
    const kinds = [["her messages", `message WHERE who = 'elle' AND`], ["her photos", "photo WHERE"], ["her taps", `event WHERE kind = 'tap' AND`],
      ["recipe versions", "recipe_version WHERE"], ["wishes", "wish WHERE"]];
    console.log(kinds.map(([kind, from]) => `SELECT '${kind}' AS kind, count(*) AS n, max(at) AS newest FROM ${from} at > ${at};`).join(" "));
  },
  /** since.sh: one line a kind, then the newest `at` among them. */
  "since-print": () => {
    const kinds = JSON.parse(stdin()).flatMap((r) => r.results ?? []);
    for (const k of kinds) console.log(`${k.kind}: ${k.n}`);
    console.log(`newest: ${kinds.map((k) => k.newest).filter(Boolean).sort().at(-1) ?? "none"}`);
  },
};

const [command, ...args] = process.argv.slice(2);
if (command) {
  if (!commands[command]) fail(`no command ${command}`);
  commands[command](args);
}
