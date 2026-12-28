// The scripts' logic, tested with local fakes only — never against a real address or the account: probe.sh reads a
// server on 127.0.0.1; deploy.sh runs in a made-up repository whose Wrangler is a fake recording what it was asked and
// whose test copy is that local server; turn-test.sh's refusal. Nothing here reaches Cloudflare or Anthropic.

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { readConfig, stripComments } from "../scripts/lib.mjs";

const APP = fileURLToPath(new URL("..", import.meta.url));
const COMMON = readFileSync(join(APP, "scripts/common.sh"), "utf8");
const TURN_CHECK = /^TURN_CHECK="(.*)"$/m.exec(COMMON)![1]!;
const CONFIG = ["--config", "app/wrangler.jsonc"];

/** A Wrangler that records its arguments and answers as the real one's JSON would; it reaches nothing. */
const FAKE_WRANGLER = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_CALLS, JSON.stringify(args) + "\\n");
if (process.env.FAKE_RUNNING === "unreadable" && args[1] === "execute") process.exit(1);
if (args[0] === "d1" && args[1] === "execute") console.log(JSON.stringify([{ results: [{ n: Number(process.env.FAKE_RUNNING || 0) }], success: true }]));
else if (args[0] === "deploy") fs.writeFileSync(process.env.FAKE_STATE, args[args.indexOf("--var") + 1].split(":")[1]);
else if (args[0] === "versions") console.log(JSON.stringify([
  { id: "made-up-new", annotations: { "workers/message": "live-" + fs.readFileSync(process.env.FAKE_STATE, "utf8") }, metadata: { created_on: "2026-12-21T10:00:00.000Z" } },
  { id: "made-up-old", annotations: { "workers/message": "live-old" }, metadata: { created_on: "2026-12-20T10:00:00.000Z" } },
]));
else console.log("made-up wrangler output");
`;

/** The local stand-in for both addresses — the test copy's at /, live's under /live — whose /health shows the commit
 * the fake Wrangler last deployed. */
let deployed = "";
/** What live shows when it is not that: an older commit, or « down » for a site that does not answer. Put back to null by the test that sets it. */
let liveShows: string | null = null;
/** A version whose /health has an unknown field: every script reads `commit` alone. Put back to false by the test that sets it. */
let longer = false;
const seen: { url: string; ua: string }[] = [];
const server = createServer((req, res) => {
  seen.push({ url: req.url!, ua: String(req.headers["user-agent"]) });
  const json = (status: number, body: object) => {
    res.writeHead(status, { "content-type": "application/json", "x-robots-tag": "noindex, nofollow" });
    res.end(JSON.stringify(body));
  };
  if (req.url === "/moved") return res.writeHead(301, { location: "https://your-domain.example/recette/x" }).end();
  if (req.url === "/down") return json(503, { db: "erreur" });
  if (req.url === "/health" || req.url === "/live/health") {
    const commit = deployed && existsSync(deployed) ? readFileSync(deployed, "utf8") : "";
    const copy = req.url === "/health" ? "test" : "live";
    if (copy === "live" && liveShows === "down") return res.writeHead(503).end("made up: no answer");
    if (copy === "live" && liveShows) return json(200, { env: copy, commit: liveShows });
    return json(200, longer ? { env: copy, commit, schema: 1, last_export: null, turns_running: 0, db: "ok" } : { env: copy, commit, schema: 1, db: "ok" });
  }
  // The door and her section, for the one-turn test: the turn's first read is answered as an edge still on the
  // version before would — an HTML page, 404 — and the next ones as the copy does.
  if (req.url === "/porte" && req.method === "POST") {
    res.writeHead(200, { "content-type": "application/json", "set-cookie": `cuisine=${"ab".repeat(32)}; Path=/; HttpOnly` });
    return res.end(JSON.stringify({ state: "open", to: "/cuisine/" }));
  }
  if (req.url?.startsWith("/cuisine/api/")) {
    if (req.headers.cookie !== `cuisine=${"ab".repeat(32)}`) return json(401, { error: "signin" });
    if (req.url.endsWith("/message")) return json(200, { stored: true, turn: "c".repeat(32) });
    if (req.url.includes("/turn/")) {
      if (turnReads++ === 0) return res.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end("<!doctype html><html></html>");
      return json(200, { status: turnReads > 2 ? "fait" : "en cours" });
    }
    if (req.url.endsWith("/thread")) return json(200, { messages: [{ who: "elle", text: "bonjour" }, { who: "chat", text: "A made-up reply." }] });
  }
  res.writeHead(404).end();
});
let turnReads = 0;
let origin = "";
const madeUp: string[] = [];
before(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => {
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  resolve();
})));
after(() => {
  server.close();
  for (const top of madeUp) rmSync(top, { recursive: true, force: true });
});

type Run = { status: number | null; stdout: string; stderr: string };
/** A script run without blocking this process, whose server answers it. */
const sh = (script: string, args: string[], env: Record<string, string> = {}): Promise<Run> =>
  new Promise((resolve) => {
    const child = spawn("sh", [script, ...args], { env: { ...process.env, ...env }, timeout: 60_000 });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

type Repo = { top: string; sha: string; tree: string; calls: string; state: string };

/** A made-up repository: this deploy.sh, its helpers and wrangler.jsonc (or the configuration given), the fake
 * Wrangler, one commit. */
function madeUpRepo(config = readFileSync(join(APP, "wrangler.jsonc"), "utf8")): Repo {
  mkdirSync(tmpdir(), { recursive: true });
  const top = mkdtempSync(join(tmpdir(), "tari-deploy-"));
  madeUp.push(top);
  mkdirSync(join(top, "app/scripts"), { recursive: true });
  mkdirSync(join(top, "app/node_modules/.bin"), { recursive: true });
  copyFileSync(join(APP, "scripts/deploy.sh"), join(top, "app/scripts/deploy.sh"));
  copyFileSync(join(APP, "scripts/lib.mjs"), join(top, "app/scripts/lib.mjs"));
  writeFileSync(join(top, "app/scripts/common.sh"),
    COMMON.replace(/^TEST_ADDRESS=.*$/m, `TEST_ADDRESS="${origin}"`).replace(/^LIVE_ADDRESS=.*$/m, `LIVE_ADDRESS="${origin}/live"`));
  writeFileSync(join(top, "app/wrangler.jsonc"), config);
  copyFileSync(join(APP, ".gitignore"), join(top, "app/.gitignore"));
  writeFileSync(join(top, "app/node_modules/.bin/wrangler"), FAKE_WRANGLER);
  chmodSync(join(top, "app/node_modules/.bin/wrangler"), 0o755);
  git(top, "init", "-q");
  git(top, "add", "--all");
  git(top, "-c", "user.name=made-up", "-c", "user.email=made-up@example.invalid", "-c", "core.hooksPath=/dev/null",
    "commit", "-qm", "chore: a made-up commit for the deploy script's test");
  const repo = { top, sha: git(top, "rev-parse", "HEAD"), tree: git(top, "rev-parse", "HEAD:app"), calls: join(top, "calls"), state: join(top, "deployed") };
  deployed = repo.state;
  return repo;
}
const record = (r: Repo) => appendFileSync(join(r.top, ".git/tari-gate.log"), `${r.tree} 2026-12-21T00:00:00Z\n`);
/** The WebKit check's green record for the commit, as webkit-check.sh writes it (§17, layer B). */
const webkitRecord = (r: Repo) => appendFileSync(join(r.top, ".git/tari-webkit.log"), `${r.sha} 2026-12-22T00:00:00Z\n`);
const deploy = (r: Repo, args: string[], running = "0") =>
  sh(join(r.top, "app/scripts/deploy.sh"), args, { FAKE_CALLS: r.calls, FAKE_STATE: r.state, FAKE_RUNNING: running });
const calls = (r: Repo): string[][] => (existsSync(r.calls) ? readFileSync(r.calls, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);

test("probe.sh reads a URL once, never following a redirect, as tari-kitchen-scripts/1", async () => {
  seen.length = 0;
  const out = await sh(join(APP, "scripts/probe.sh"), [`${origin}/moved`]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.stdout.split("\n").slice(0, 3), ["HTTP 301 Moved Permanently", "Location: https://your-domain.example/recette/x", "X-Robots-Tag: none"]);
  assert.deepEqual(seen, [{ url: "/moved", ua: "tari-kitchen-scripts/1" }]);
});

test("probe.sh prints a 503 alike: its status line, its headers, then its body", async () => {
  const out = await sh(join(APP, "scripts/probe.sh"), [`${origin}/down`]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.stdout.trim().split("\n"), ["HTTP 503 Service Unavailable", "Location: none", "X-Robots-Tag: noindex, nofollow", "", '{"db":"erreur"}']);
});

test("probe.sh takes test, live or a URL, and nothing else", async () => {
  const out = await sh(join(APP, "scripts/probe.sh"), ["your-domain.example"]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /usage: sh app\/scripts\/probe\.sh test \| live \| <URL>/);
});

test("turn-test.sh takes no argument: it runs on the test copy only", async () => {
  const out = await sh(join(APP, "scripts/turn-test.sh"), ["live"]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /takes no argument/);
});

test("the one-turn test comes in through the door, and an answer that is not JSON is said and read again, never taken for the end", async () => {
  const top = mkdtempSync(join(tmpdir(), "tari-turn-"));
  madeUp.push(top);
  const codeFile = join(top, "made-up-code.env");
  writeFileSync(codeFile, `HER_CODE=${String(3 * 111_111)}\n`);
  const out = await new Promise<string>((resolve) => {
    const child = spawn("node", [join(APP, "scripts/lib.mjs"), "turn-test", origin], { env: { ...process.env, TARI_TEST_CODE_FILE: codeFile } });
    let stdout = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.on("close", () => resolve(stdout));
  });
  assert.deepEqual(out.trim().split("\n"), [
    `turn: ${"c".repeat(32)}`, "the turn: HTTP 404, text/html; charset=utf-8, not JSON", "status: fait", "reply: A made-up reply.",
  ]);
  assert.doesNotMatch(out, /333333/);
});

test("deploy.sh refuses a tree the gate has not passed, before any Wrangler call", async () => {
  const r = madeUpRepo();
  const out = await deploy(r, ["test"]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, new RegExp(`no green gate recorded for app/ at ${r.tree}`));
  assert.deepEqual(calls(r), []);
});

test("deploy.sh refuses uncommitted changes in app/", async () => {
  const r = madeUpRepo();
  record(r);
  writeFileSync(join(r.top, "app/scripts/new.sh"), "\n");
  const out = await deploy(r, ["test"]);
  assert.match(out.stderr, /app\/ has uncommitted changes/);
  assert.deepEqual(calls(r), []);
});

test("deploy.sh test: names the database, migrates through DB, checks for a running turn, deploys the commit, reads /health", async () => {
  const r = madeUpRepo();
  record(r);
  const out = await deploy(r, ["test"]);
  assert.equal(out.status, 0, out.stderr);
  const lines = out.stdout.trim().split("\n");
  assert.equal(lines[0], "database: tari-db-test");
  for (const line of [`address: ${origin}`, `version: test-${r.sha}`, "env: test", `commit: ${r.sha}`, "db: ok"]) assert.ok(lines.includes(line), line);
  assert.equal(lines.at(-1), `deploy: green test ${r.sha}`);
  assert.deepEqual(calls(r), [
    ["d1", "migrations", "apply", "DB", "--env", "test", "--remote", ...CONFIG],
    ["d1", "execute", "DB", "--env", "test", "--remote", "--json", "--command", TURN_CHECK, ...CONFIG],
    ["deploy", "--env", "test", "--var", `DEPLOY_COMMIT:${r.sha}`, "--message", `test-${r.sha}`, ...CONFIG],
  ]);
});

test("deploy.sh refuses while a turn runs, and deploys nothing", async () => {
  const r = madeUpRepo();
  record(r);
  const out = await deploy(r, ["test"], "1");
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /1 turn\(s\) running on tari-db-test/);
  assert.ok(!calls(r).some((c) => c[0] === "deploy"));
});

test("deploy.sh refuses a database it cannot read, and deploys nothing; whatever /health says, the turn is asked of the database", async () => {
  for (const [running, said] of [["unreadable", /the turn check could not read tari-db-test/], ["1", /1 turn\(s\) running on tari-db-test/]] as const) {
    for (longer of [false, true]) {
      const r = madeUpRepo();
      record(r);
      const out = await deploy(r, ["test"], running);
      assert.notEqual(out.status, 0);
      assert.match(out.stderr, said);
      assert.ok(!calls(r).some((c) => c[0] === "deploy"));
    }
  }
  longer = false;
});

test("deploy.sh test reads the commit of a /health with an unknown field", async () => {
  const r = madeUpRepo();
  record(r);
  longer = true;
  const out = await deploy(r, ["test"]);
  longer = false;
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.trim().split("\n").at(-1), `deploy: green test ${r.sha}`);
});

test("probe.sh prints /health's four fields as they are", async () => {
  deployed = "";
  const out = await sh(join(APP, "scripts/probe.sh"), [`${origin}/health`]);
  assert.equal(out.stdout.trim().split("\n").at(-1), JSON.stringify({ env: "test", commit: "", schema: 1, db: "ok" }));
});

test("turn-test.sh: the copy's /health is shown, and its result is the turn's alone", () => {
  const lines = readFileSync(join(APP, "scripts/turn-test.sh"), "utf8").trim().split("\n");
  assert.deepEqual(lines.slice(-3), [
    "sh app/scripts/probe.sh test",
    '[ "$status" = fait ] || { echo "turn-test: ${status:-no answer}"; exit 1; }',
    'echo "turn-test: ok"',
  ]);
});

test("deploy.sh live refuses a commit the test copy does not show, or one that is not HEAD, before any Wrangler call", async () => {
  const r = madeUpRepo();
  record(r);
  writeFileSync(r.state, "another-commit");
  assert.match((await deploy(r, ["live", r.sha])).stderr, /the test copy shows 'another-commit'/);
  assert.match((await deploy(r, ["live", "0".repeat(40)])).stderr, /is not a commit/);
  assert.match((await deploy(r, ["live"])).stderr, /usage/);
  assert.deepEqual(calls(r), []);
});

test("deploy.sh live refuses a commit the WebKit check has not passed on the test copy, before any Wrangler call", async () => {
  const r = madeUpRepo();
  record(r);
  writeFileSync(r.state, r.sha);
  const out = await deploy(r, ["live", r.sha]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, new RegExp(`no green WebKit check recorded for ${r.sha}`));
  assert.deepEqual(calls(r), []);
});

test("deploy.sh live refuses a release that says nothing of what is new for her, before any Wrangler call; no other third word is taken", async () => {
  const r = madeUpRepo(); // its one commit holds no « Quoi de neuf », and live's stand-in shows that same commit
  record(r);
  webkitRecord(r);
  writeFileSync(r.state, r.sha);
  const out = await deploy(r, ["live", r.sha]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /nothing new for her since [0-9a-f]{12}[\s\S]*this release does not say what is new for her/);
  assert.match((await deploy(r, ["live", r.sha, "rien"])).stderr, /usage/);
  assert.deepEqual(calls(r), []);
});

test("deploy.sh live, asked with no last word: a line live does not show yet lets the release through, and is shown; live down refuses it, and « rien pour elle » then passes", async () => {
  const r = madeUpRepo(withoutLiveRoutes());
  const older = r.sha;
  mkdirSync(join(r.top, "app/src"), { recursive: true });
  writeFileSync(join(r.top, "app/src/agent-words.ts"), 'export const NEWS: { day: string; words: string }[] = [{ day: "2026-12-28", words: "Une nouveauté inventée." }];\n');
  git(r.top, "add", "app/src/agent-words.ts");
  git(r.top, "-c", "user.name=made-up", "-c", "user.email=made-up@example.invalid", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "chore: made up");
  r.sha = git(r.top, "rev-parse", "HEAD");
  r.tree = git(r.top, "rev-parse", "HEAD:app");
  record(r);
  webkitRecord(r);
  writeFileSync(r.state, r.sha);
  try {
    liveShows = "down";
    const refused = await deploy(r, ["live", r.sha]);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /live shows no commit/);
    assert.deepEqual(calls(r), []);
    const repair = await deploy(r, ["live", r.sha, "rien pour elle"]);
    assert.equal(repair.status, 0, repair.stderr);
    assert.deepEqual(calls(r), liveCalls(r.sha));
    liveShows = older;
    const out = await deploy(r, ["live", r.sha]);
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout.split("\n")[0], "new for her, nouveau: Une nouveauté inventée.");
    assert.equal(calls(r).length, 2 * liveCalls(r.sha).length);
  } finally { liveShows = null; }
});

test("webkit-check.sh takes no argument: it runs on the test copy only", async () => {
  const out = await sh(join(APP, "scripts/webkit-check.sh"), ["live"]);
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /takes no argument/);
});

/** What deploy.sh live asks of Wrangler, in this order, with or without an address (§14, the `deploy.sh live` row). */
const liveCalls = (sha: string) => [
  ["d1", "migrations", "apply", "DB", "--remote", ...CONFIG],
  ["d1", "execute", "DB", "--remote", "--json", "--command", TURN_CHECK, ...CONFIG],
  ["deploy", "--var", `DEPLOY_COMMIT:${sha}`, "--message", `live-${sha}`, ...CONFIG],
  ["versions", "list", "--name", "tari-kitchen", "--json", ...CONFIG],
];

/** Live without its routes. */
function withoutLiveRoutes(): string {
  const config = readConfig(join(APP, "wrangler.jsonc"));
  delete config.routes;
  return JSON.stringify(config, null, 2);
}

test("deploy.sh live, before the address: the top block's DB, the deploy, versions list showing live-<sha>, no health read", async () => {
  const r = madeUpRepo(withoutLiveRoutes());
  record(r);
  webkitRecord(r);
  writeFileSync(r.state, r.sha);
  seen.length = 0;
  const out = await deploy(r, ["live", r.sha, "rien pour elle"]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.stdout.trim().split("\n"), [
    "new for her: rien pour elle", "database: tari-db", "made-up wrangler output", "address: none yet", `version: live-${r.sha} made-up-new`,
    "health: not read — live has no address yet", `deploy: green live ${r.sha}`,
  ]);
  assert.deepEqual(calls(r), liveCalls(r.sha));
  assert.deepEqual(seen.map((s) => s.url), ["/health"], "only the test copy's health, read before the deploy");
});

test("deploy.sh live, with its two Custom Domains: the same calls, then the address and live's /health shown", async () => {
  const r = madeUpRepo();
  record(r);
  webkitRecord(r);
  writeFileSync(r.state, r.sha);
  seen.length = 0;
  const out = await deploy(r, ["live", r.sha, "rien pour elle"]);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.stdout.trim().split("\n"), [
    "new for her: rien pour elle", "database: tari-db", "made-up wrangler output", `address: ${origin}/live`, `version: live-${r.sha} made-up-new`,
    "env: live", `commit: ${r.sha}`, "schema: 1",
    "db: ok", `deploy: green live ${r.sha}`,
  ]);
  assert.deepEqual(calls(r), liveCalls(r.sha));
  assert.deepEqual(seen.map((s) => s.url), ["/health", "/live/health"], "the test copy's health before the deploy, live's after it");
});

test("the scripts' JSONC reader keeps a string's slashes and drops the comments", () => {
  assert.deepEqual(JSON.parse(stripComments('{ "a": "https://x//y", // a comment\n "b": 1 /* another */ }')), { a: "https://x//y", b: 1 });
});
