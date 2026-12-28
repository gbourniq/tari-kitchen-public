// The door in this computer WebKit (design/decisions.md): the engine an iPhone has, and the one that
// decides what `Origin` a try carries. Run from app/, by hand, before a release that touches the door; never by the
// gate, since Playwright ships no WebKit for this macOS:
//
//   node e2e/door-webkit.mjs
//
// A fresh local database and the Worker on this machine, with the browser tests' made-up code and key. Two ways in, each
// in a browser with nothing kept: the code screen as it is; then, on a day whose tries are spent, by a link of his — the
// plain screen says the day is over, the link's opens. A try refused for its origin would never reach her section: that
// is what this looks for. Prints `ok …` a case, and ends non-zero at the first that is not. It needs Xcode's swiftc. It is NOT
// an iPhone, and nothing of Cloudflare's account is reached.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { CODE, WORKER_PORT } from "./fixtures.mjs";

const here = path.resolve(".wrangler/door-webkit"), state = path.join(here, "state"), runner = path.join(here, "tari-door-webkit"), site = `http://127.0.0.1:${WORKER_PORT}`;
const link = "d7".repeat(32), hash = createHash("sha256").update(link).digest("hex");
rmSync(here, { recursive: true, force: true });
// No sign-in of this computer is in reach: a home of its own, as the gate's (scripts/gate.sh, « sealed »).
const env = { PATH: process.env.PATH, HOME: path.join(here, "home"), TMPDIR: here, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_CF_FETCH_ENABLED: "false" };
mkdirSync(env.HOME, { recursive: true });
const wrangler = path.resolve("node_modules/.bin/wrangler");
const local = (...a) => { const r = spawnSync(wrangler, [...a, "--local", "--persist-to", state], { env, encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stdout + r.stderr); };
const sql = (command) => local("d1", "execute", "DB", "--command", command);

execFileSync("swiftc", ["-O", "-o", runner, path.resolve("e2e/door-webkit.swift")], { stdio: "inherit" });
local("d1", "migrations", "apply", "DB");
const dev = spawn(wrangler, ["dev", "--local", "--ip", "127.0.0.1", "--port", String(WORKER_PORT), "--persist-to", state, "--show-interactive-dev-session=false",
  "--var", "ANTHROPIC_API_KEY:made-up-key-not-real", "--var", `HER_CODE:${CODE}`, "--var", "TELL_HIM:non", "--var", "LOCAL_PLAIN_HTTP:1"], { env, stdio: ["ignore", "ignore", "pipe"] });
let complaints = "", red = 0;
dev.stderr.on("data", (d) => { complaints += d; });
/** One browser, one address, and what is expected there: `open`, the code typed and her section reached; `day`, the door closed for the day. */
const drive = (what, address, expected) => {
  const done = spawnSync(runner, [`${site}${address}`, CODE, expected], { encoding: "utf8", timeout: 90_000 });
  red ||= done.status === 0 ? 0 : 1;
  console.log(`${done.status === 0 ? "ok" : "RED"} ${what}${done.status === 0 ? "" : `: ${(done.stdout + done.stderr).trim() || "no answer"}`}`);
};
try {
  const up = Date.now() + 90_000;
  while (!(await fetch(`${site}/health`).then((r) => r.ok, () => false))) { if (Date.now() > up || dev.exitCode !== null) throw new Error(`the Worker did not start\n${complaints}`); await new Promise((r) => setTimeout(r, 500)); }
  drive("the code screen as it is: the code opens her section", "/porte", "open");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()), at = new Date().toISOString();
  sql(`INSERT INTO passe (sha256, until, at) VALUES ('${hash}', '${new Date(Date.now() + 3_600_000).toISOString()}', '${at}')`);
  for (const kind of ["porte", "maison"]) sql(`INSERT INTO comptage (id, kind, who, day, at) VALUES ${Array.from({ length: 30 }, (_, i) => `('made-up-${kind}-${i}', '${kind}', 'made-up-${i}', '${day}', '${at}')`).join(", ")}`);
  drive("the day's tries spent: the screen says so, its keys pale", "/porte", "day");
  drive("his link, that same day: the code opens her section", `/porte?passe=${link}`, "open");
} finally {
  const gone = new Promise((r) => dev.on("exit", r));
  dev.kill("SIGTERM");
  await gone;
}
process.exit(red);
