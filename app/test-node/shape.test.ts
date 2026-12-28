// The shape test (design/architecture.md §14, « A shape test »): app/wrangler.jsonc and the scripts name only tari-
// resources and the bindings DB, FILES, TURNS, IMAGES (Cloudflare's resizer, no store: v2.130); live answers at its two Custom Domains alone, and both copies require
// the key (§14, « The key and the first deploys » 3); env.test differs from the top block only where the design allows;
// env.restore holds one binding and no script deploys it; no variable shadows the key; no script calls rollback,
// secret, versions upload, versions deploy or versions secret. And the readers' pages never import the model's module
// (§17).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { blockOf, readConfig, stripComments } from "../scripts/lib.mjs";

type Binding = { binding?: string; name?: string; database_name?: string; database_id?: string; bucket_name?: string; jurisdiction?: string };
type Block = Record<string, any>;

const app = (path: string) => new URL(`../${path}`, import.meta.url);
const config: Block = readConfig(fileURLToPath(app("wrangler.jsonc")));
const live: Block = Object.fromEntries(Object.entries(config).filter(([k]) => k !== "env"));
const testBlock: Block = blockOf(config, "test");
const scripts = readdirSync(app("scripts")).filter((f) => /\.(sh|mjs)$/.test(f));
// A script's code without its comment lines: those starting with #, //, /* or *.
const code = (file: string) =>
  readFileSync(app(`scripts/${file}`), "utf8").split("\n").filter((l) => !/^\s*(#|\/\/|\/\*|\*)/.test(l)).join("\n");
const CUSTOM_DOMAINS = [
  { pattern: "your-domain.example", custom_domain: true },
  { pattern: "www.your-domain.example", custom_domain: true },
];

test("the top block is live: tari-kitchen on his account, off workers.dev, the live stores, the turn object", () => {
  assert.equal(config.name, "tari-kitchen");
  assert.match(config.account_id, /^([0-9a-f]{32}|<YOUR_CLOUDFLARE_ACCOUNT_ID>)$/);
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.d1_databases.map((d: Binding) => [d.binding, d.database_name]), [["DB", "tari-db"]]);
  assert.deepEqual(config.r2_buckets, [{ binding: "FILES", bucket_name: "tari-files", jurisdiction: "eu" }]);
  assert.deepEqual(config.images, { binding: "IMAGES" });
  assert.deepEqual(config.durable_objects, { bindings: [{ name: "TURNS", class_name: "TurnObject" }] });
  assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["TurnObject"] }]);
});

test("no version of either copy has an address of its own: preview_urls is false, written in both blocks (design/decisions.md, v2.204)", () => {
  assert.equal(config.preview_urls, false);
  assert.equal(testBlock.preview_urls, false);
});

test("the nightly export's cron is 02:00 UTC in the top block, and env.test inherits it by not naming one (§13)", () => {
  assert.deepEqual(config.triggers, { crons: ["0 2 * * *"] });
  assert.equal(testBlock.triggers, undefined);
});

test("live's routes are exactly your-domain.example and www.your-domain.example as Custom Domains, and no single route", () => {
  assert.deepEqual(config.routes, CUSTOM_DOMAINS);
  assert.equal(config.route, undefined);
});

test("secrets.required lists the key alone, in the top block and again in env.test, which does not inherit it", () => {
  assert.deepEqual(live.secrets, { required: ["ANTHROPIC_API_KEY"] });
  assert.deepEqual(testBlock.secrets, live.secrets);
});

/** The demo's two settings: env.test's alone, and there only once it is switched on. */
const DEMO_ALONE = ["BOT_CALLS", "DEMO"];

test("env.test differs from the top block only in the stores, workers_dev true, routes [], the values of TARI_ENV, of the limit's settings and of what he is told, and the demo's two settings, its alone", () => {
  const allowed = new Set(["workers_dev", "preview_urls", "routes", "vars", "d1_databases", "r2_buckets", "images", "durable_objects", "migrations", "secrets"]);
  for (const key of Object.keys(testBlock)) assert.ok(allowed.has(key), `env.test sets ${key}`);
  assert.equal(testBlock.workers_dev, true);
  assert.deepEqual(testBlock.routes, []);
  // Bindings are not inherited: every one is repeated, with the test stores in place of live's.
  const asLive = (b: Binding) => ({ ...b, database_id: undefined, database_name: b.database_name?.replace(/-test$/, ""), bucket_name: b.bucket_name?.replace(/-test$/, "") });
  assert.deepEqual(testBlock.d1_databases.map(asLive), config.d1_databases.map(asLive));
  assert.deepEqual(testBlock.d1_databases.map((d: Binding) => d.database_name), ["tari-db-test"]);
  assert.notEqual(testBlock.d1_databases[0].database_id, config.d1_databases[0].database_id);
  assert.deepEqual(testBlock.r2_buckets.map(asLive), config.r2_buckets.map(asLive));
  assert.deepEqual(testBlock.r2_buckets.map((b: Binding) => b.bucket_name), ["tari-files-test"]);
  assert.deepEqual(testBlock.images, config.images); // no store and no name of its own: the same line in both
  assert.deepEqual(testBlock.durable_objects, config.durable_objects);
  assert.deepEqual(testBlock.migrations, config.migrations);
  // What he is told by a message: everything from live, and from the test copy one kind
  // alone. Every variable of live's is the test copy's too, and the test copy holds none of its own but the demo's two.
  assert.deepEqual([config.vars.TELL_HIM, testBlock.vars.TELL_HIM], ["oui", "problème"]);
  assert.deepEqual(Object.keys(config.vars).filter((k) => !(k in testBlock.vars)), []);
  assert.deepEqual(Object.keys(testBlock.vars).filter((k) => !(k in config.vars) && !DEMO_ALONE.includes(k)), []);
  assert.deepEqual([config.vars.TARI_ENV, testBlock.vars.TARI_ENV], ["live", "test"]);
  // The limit, each copy's own, by the same dated settings (cap.ts). Set your own figures here and in wrangler.jsonc.
  const limit = (vars: Block) => [vars.DAILY_CAP_MICRO, vars.DAILY_CAP_RAISED_MICRO, vars.DAILY_CAP_RAISED_FROM, vars.DAILY_CAP_RAISED_TO];
  assert.deepEqual(limit(config.vars), [4_000_000, 8_000_000, "2026-01-01", "2026-01-02"]);
  assert.deepEqual(limit(testBlock.vars), [1_000_000, 2_000_000, "2026-01-03", "2026-01-03"]);
});

test("live's configuration lacks DEMO — the one setting behind the demo's marks — and so does every block but env.test; no script sets it (design/decisions.md, v2.91 (1))", () => {
  // Her real kitchen can never be drawn as the demo: the top block holds neither of the demo's settings, and
  // env.restore holds no variable at all. In env.test it is switched on, exactly « oui », and the bot
  // there calls the test copy; the code asks for the test copy's name too (test/demo.test.ts).
  for (const name of DEMO_ALONE) assert.ok(!(name in config.vars), `the top block sets ${name}`);
  assert.equal(blockOf(config, "restore").vars, undefined);
  const text = stripComments(readFileSync(app("wrangler.jsonc"), "utf8"));
  const top = text.slice(0, text.indexOf('"env": {'));
  for (const name of DEMO_ALONE) assert.doesNotMatch(top, new RegExp(`"${name}"`));
  for (const name of DEMO_ALONE) assert.equal((text.match(new RegExp(`"${name}"`, "g")) ?? []).length, 1, `${name} is named once`);
  // Whose address the bot calls — read on the demo alone, to know whether a tap can come back: a copy's name.
  assert.deepEqual([testBlock.vars.DEMO, testBlock.vars.BOT_CALLS], ["oui", "test"]);
  for (const file of scripts) assert.doesNotMatch(code(file), /\b(DEMO|BOT_CALLS):/, file);
});

test("env.restore holds the one binding DB to tari-db-restore and nothing else", () => {
  const restore = blockOf(config, "restore");
  assert.deepEqual(Object.keys(restore), ["d1_databases"]);
  assert.deepEqual(restore.d1_databases.map((d: Binding) => [d.binding, d.database_name]), [["DB", "tari-db-restore"]]);
  for (const id of [config, testBlock].map((b) => b.d1_databases[0].database_id)) assert.notEqual(restore.d1_databases[0].database_id, id);
});

test("every store is a tari- one, every binding is DB, FILES, TURNS or IMAGES, and no variable is named ANTHROPIC_API_KEY", () => {
  const blocks: Block[] = [live, ...Object.values(config.env as Record<string, Block>)];
  for (const block of blocks) {
    for (const b of [...(block.d1_databases ?? []), ...(block.r2_buckets ?? [])] as Binding[]) {
      assert.match(b.database_name ?? b.bucket_name ?? "", /^tari-/);
      assert.ok(["DB", "FILES"].includes(b.binding!), b.binding);
    }
    for (const b of (block.durable_objects?.bindings ?? []) as Binding[]) assert.equal(b.name, "TURNS");
    if (block.images) assert.deepEqual(block.images, { binding: "IMAGES" });
    assert.ok(!Object.keys(block.vars ?? {}).includes("ANTHROPIC_API_KEY"));
    // What only the browser tests' local server sets: the model's loopback address, a cookie without `Secure`, a code.
    for (const local of ["MODEL_BASE_URL", "LOCAL_PLAIN_HTTP", "LOCAL_CHAT_LIVING", "HER_CODE"]) assert.ok(!Object.keys(block.vars ?? {}).includes(local), local);
  }
  assert.doesNotMatch(stripComments(readFileSync(app("wrangler.jsonc"), "utf8")), /another-project/i);
});

test("the scripts call the pinned Wrangler with app/wrangler.jsonc, name only tari- Workers and the binding DB", () => {
  // The test copy's address carries the account's workers.dev subdomain — the account's name, not a resource.
  assert.match(code("common.sh"), /^TEST_ADDRESS="https:\/\/tari-kitchen-test\.([a-z0-9-]+|<YOUR_SUBDOMAIN>)\.workers\.dev"$/m);
  for (const file of scripts) {
    const text = code(file).replace(/^TEST_ADDRESS=.*$/m, "");
    assert.doesNotMatch(text, /npx|wrangler@/, file);
    assert.doesNotMatch(text, /\b(rollback|secret|versions\s+(upload|deploy|secret))\b/, file);
    for (const name of text.matchAll(/--name\s+(\S+)/g)) assert.match(name[1]!, /^tari-kitchen(-test)?$/, file);
    for (const d1 of text.matchAll(/\bd1\s+(migrations\s+apply|execute)\s+(\S+)/g)) assert.equal(d1[2], "DB", `${file}: ${d1[0]}`);
    // env.restore is reached by restore.sh alone, for its database, and no script deploys it (§13, §14).
    if (file !== "restore.sh") assert.doesNotMatch(text, /--env\s+(restore|"?\$)/, `${file}: no script reaches env.restore`);
  }
  const restore = code("restore.sh");
  assert.doesNotMatch(restore, /\bdeploy\b|--env\s+(test|"?\$)|--name/, "restore.sh deploys nothing and never reaches the test copy");
  for (const wrangler of restore.matchAll(/\bwr\s+(\S+)/g)) assert.equal(wrangler[1], "d1", `restore.sh: wr ${wrangler[1]}`);
  // Its two targets and no other: the restore block's database, or a local one made in the temporary folder it removes.
  assert.deepEqual([...restore.matchAll(/target="([^"]*)"/g)].map((m) => m[1]), ["--env restore --remote", "--local --persist-to $tmp/state"]);
  assert.match(code("common.sh"), /^unset CLOUDFLARE_ENV$/m);
  assert.match(code("since.sh"), /^wr d1 execute DB --remote --json --command "\$sql" \|/m);
  const common = code("common.sh");
  assert.match(common, /^WRANGLER="app\/node_modules\/\.bin\/wrangler"$/m);
  assert.match(common, /^CONFIG="app\/wrangler\.jsonc"$/m);
  assert.match(common, /^wr\(\) \{ "\$WRANGLER" "\$@" --config "\$CONFIG"; \}$/m);
  for (const file of ["deploy.sh", "probe.sh", "turn-test.sh"]) {
    assert.doesNotMatch(code(file), /node_modules\/\.bin\/wrangler/, `${file} reaches Wrangler through wr only`);
  }
});

test("the gate reaches Wrangler sealed, for local work only: the types and the dry-run builds", () => {
  const calls = [...code("gate.sh").matchAll(/^step \S+ (.*node_modules\/\.bin\/wrangler.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(calls.map((c) => c!.replace(/^sealed node_modules\/\.bin\/wrangler /, "").split(" ").slice(0, 2).join(" ")),
    ["types --env", "deploy --dry-run", "deploy --dry-run"]);
  assert.match(code("gate.sh"), /env -i PATH="\$PATH" HOME="\$APP\/\.wrangler\/sealed-home"/);
});

test("no file of app/ holds six digits beside the door's code's name; secrets.required names it in both blocks or in neither", () => {
  // Her code lives in a secrets file and on the Worker, nowhere else (design/architecture.md §3, §4, « The code »):
  // the tests build their own made-up one where they need it.
  const skipped = new Set(["node_modules", ".wrangler", "e2e-results", "looks"]);
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    (skipped.has(e.name) ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of walk(fileURLToPath(app(".")).replace(/\/$/, ""))) {
    if (!/\.(ts|mjs|js|json|jsonc|sql|sh|swift|md|env|toml)$/.test(file)) continue;
    assert.doesNotMatch(readFileSync(file, "utf8"), /HER_CODE["'`]?\s*[:=]\s*["'`]?[0-9]{6}/, file);
  }
  const named = [live, testBlock].map((block) => (block.secrets?.required ?? []).includes("HER_CODE"));
  assert.equal(named[0], named[1]);
});

test("the browser tests take two free ports a run, and no file of app/ names a fixed one", () => {
  // Gates of several worktrees run at once on this computer: a fixed pair of ports made them collide.
  const ports = () => JSON.parse(execFileSync(process.execPath, ["-e",
    "import('./e2e/fixtures.mjs').then((f) => console.log(JSON.stringify([f.WORKER_PORT, f.STUB_PORT, process.env.TARI_E2E_WORKER_PORT, process.env.TARI_E2E_STUB_PORT])))"],
    { cwd: fileURLToPath(app(".")), encoding: "utf8", env: { PATH: process.env.PATH } })) as (number | string)[];
  const [one, two] = [ports(), ports()];
  for (const [worker, stub, w, s] of [one, two]) {
    assert.ok(Number(worker) > 1023 && Number(stub) > 1023 && worker !== stub);
    assert.deepEqual([String(worker), String(stub)], [w, s], "the ports are handed on through the environment");
  }
  // A run given its ports keeps them: the server it starts and its test workers read the same two.
  const given = JSON.parse(execFileSync(process.execPath, ["-e", "import('./e2e/fixtures.mjs').then((f) => console.log(JSON.stringify([f.WORKER_PORT, f.STUB_PORT])))"],
    { cwd: fileURLToPath(app(".")), encoding: "utf8", env: { PATH: process.env.PATH, TARI_E2E_WORKER_PORT: "41001", TARI_E2E_STUB_PORT: "41002" } }));
  assert.deepEqual(given, [41001, 41002]);
  const skipped = new Set(["node_modules", ".wrangler", "e2e-results", "looks"]);
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    (skipped.has(e.name) ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of walk(fileURLToPath(app(".")).replace(/\/$/, ""))) {
    if (!/\.(ts|mjs|js|json|jsonc|sh|swift)$/.test(file) || file.endsWith("worker-configuration.d.ts") || file.endsWith("package-lock.json")) continue;
    assert.doesNotMatch(readFileSync(file, "utf8"), /\b879[0-9]\b/, `${file} names a fixed port`);
  }
});

test("the readers' pages never import the model's module", () => {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(app(`src/${file}`), "utf8");
    // (A type-only import is erased before the Worker is built: it brings no code — look/settings.ts names the SDK's type.)
    for (const m of text.matchAll(/^import\s(?!type\s).*?from\s+"([^"]+)"/gm)) {
      assert.ok(!m[1]!.startsWith("@anthropic-ai/"), `${file} imports ${m[1]}`);
      // A stylesheet and a page's script (page/touch.mjs) are imported as text (wrangler.jsonc's rule): the Worker runs
      // no code of theirs and reads no import in them.
      // A path is read from the folder of the file that names it (src/look/index.ts names "./registry").
      if (m[1]!.startsWith(".") && !/\.(?:css|json|jpg)$|\/page\/[^/]+\.mjs$/.test(m[1]!)) walk(`${new URL(m[1]!, `file:///${file}`).pathname.slice(1)}.ts`);
    }
  };
  walk("readers.ts");
  for (const forbidden of ["model.ts", "turn.ts", "prompt.ts"]) assert.ok(!seen.has(forbidden), `readers.ts reaches ${forbidden}`);
  assert.ok(seen.has("words.ts"));
});
