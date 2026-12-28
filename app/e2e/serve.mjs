// The browser tests' local server (design/architecture.md §17), started by Playwright from app/: a fresh local
// database with the migrations and one made-up sign-in, the strict model stub on 127.0.0.1, then `wrangler dev --local`,
// given the stub's address and a made-up key by --var alone — no Wrangler file names either. Run sealed by gate.sh.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { CHAT, CODE, STUB, PHONES, STUB_PORT, TOKEN, WORKER_PORT } from "./fixtures.mjs";
import { startModelStub } from "./model-stub.mjs";

const WRANGLER = "node_modules/.bin/wrangler";
// (The showcase keeps a database of its own, so a gate may run beside it: e2e/showcase.mjs.)
const STATE = process.env.TARI_E2E_STATE || ".wrangler/e2e-state";
const PERSIST = ["--persist-to", STATE];

function wrangler(...args) {
  const done = spawnSync(WRANGLER, [...args, ...PERSIST], { encoding: "utf8" });
  if (done.status !== 0) {
    console.error(done.stdout, done.stderr);
    process.exit(1);
  }
}

rmSync(STATE, { recursive: true, force: true });
wrangler("d1", "migrations", "apply", "DB", "--local");
// One phone already signed in, as a right code at the door leaves it: the tests' browser holds its token as a cookie.
wrangler("d1", "execute", "DB", "--local", "--command", `INSERT INTO session (id, sha256, device) VALUES ${[TOKEN, ...PHONES].map((t) => `('${t.slice(0, 32)}', '${createHash("sha256").update(t).digest("hex")}', 'made-up browser')`).join(", ")}`);
// The site has the home it ships with, the living one, unless told « classique » (a look then names it). Playwright
// tells its first server so (playwright.config.ts), for most of these tests measure that home; its demo's server is left as
// it ships. The living home: living, examples, legal and demo.spec.ts.
if (process.env.TARI_E2E_HOME === "classique")
  wrangler("d1", "execute", "DB", "--local", "--command", `INSERT INTO look (id, home, proposed_by) VALUES ('${"c1".repeat(16)}', 'classique', 'lui'); INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', json_object('look', '${"c1".repeat(16)}'))`);
await startModelStub(STUB_PORT);

const dev = spawn(WRANGLER, [
  "dev", "--local", "--ip", "127.0.0.1", "--port", String(WORKER_PORT), ...PERSIST, "--show-interactive-dev-session=false",
  "--var", "ANTHROPIC_API_KEY:e2e-made-up-key-not-real", "--var", `MODEL_BASE_URL:${STUB}`, "--var", `HER_CODE:${CODE}`, "--var", "LOCAL_PLAIN_HTTP:1",
  // Live's own settings are not the browser tests': no message to him, and a day's limit no run reaches — one day holds
  // every test of the file set, and at the ordinary limit the two hundredth made-up call was refused. The
  // limit itself is held by the unit tests.
  "--var", "TELL_HIM:non", "--var", "DAILY_CAP_MICRO:1000000000", "--var", "DAILY_CAP_RAISED_FROM:none", "--var", "DAILY_CAP_RAISED_TO:none",
  // The second server of a run (playwright.config.ts) is the same Worker as the test copy, the demo's one setting on.
  ...(process.env.TARI_E2E_DEMO === "oui" ? ["--var", "TARI_ENV:test", "--var", "DEMO:oui"] : []),
  // Her pages wear the living dress, as they ship, whatever this server's home is;
  // TARI_E2E_CHAT=non: every test once more on the pages of before (src/comptoir.ts). The demo's server is left as it ships.
  ...(process.env.TARI_E2E_DEMO === "oui" ? [] : ["--var", `LOCAL_CHAT_LIVING:${CHAT ? "oui" : "non"}`]),
], { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    dev.kill(signal);
    process.exit(0);
  });
}
dev.on("exit", (code) => process.exit(code ?? 1));
