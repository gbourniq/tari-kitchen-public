// lib.mjs — the scripts' helper (design/architecture.md §14): reads app/wrangler.jsonc, reads an address with the
// scripts' User-Agent, parses Wrangler's JSON, and runs the HTTP part of the one-turn test — through the door. Called by deploy.sh,
// probe.sh and turn-test.sh from the repository's top, never by a person. It writes nothing but her test message.

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

/** workers.dev answers a default library User-Agent with error 1010 before the Worker runs (§14, « Reading an address »). */
export const USER_AGENT = "tari-kitchen-scripts/1";
const CONFIG = "app/wrangler.jsonc";
/** The file of the test copy's door code (design/architecture.md §3, §4, « The test copy has its own door »), named by the
 * caller: turn-test.sh passes common.sh's, the scripts' own test a made-up one. No path of its own. */
const TEST_CODE = process.env.TARI_TEST_CODE_FILE;

/** JSONC to JSON: comments dropped, strings kept whole. */
export function stripComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
      if (i === 0) throw new Error("an unclosed comment");
    } else out += c;
  }
  return out;
}

export function readConfig(path = CONFIG) {
  return JSON.parse(stripComments(readFileSync(path, "utf8")));
}

/** A block of the configuration: `live` is the top block, any other name an `env` block. */
export function blockOf(config, name) {
  const block = name === "live" ? config : config.env?.[name];
  if (!block) throw new Error(`no block ${name}`);
  return block;
}

export async function read(url, timeoutMs = 20_000) {
  const res = await fetch(url, { redirect: "manual", headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
  return { status: res.status, statusText: res.statusText, location: res.headers.get("location"), robots: res.headers.get("x-robots-tag"), body: await res.text() };
}

async function health(url) {
  try {
    const r = await read(url, 10_000);
    return JSON.parse(r.body);
  } catch {
    return null;
  }
}

/** Where « Quoi de neuf » is written, newest first: `NEWS`, in a file that imports nothing (design/product.md). */
const NEWS_FILE = "app/src/agent-words.ts";

/** The lines of « Quoi de neuf » at a commit, by git alone: none where the file is not there, null for a commit this repository does not hold. */
export async function newsAt(commit, cwd = ".") {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (!/^[0-9a-f]{40}$/.test(commit)) return null;
  try { git("cat-file", "-e", `${commit}^{commit}`); } catch { return null; }
  if (git("ls-tree", "--name-only", commit, "--", NEWS_FILE).trim() === "") return [];
  const { NEWS } = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(git("show", `${commit}:${NEWS_FILE}`)))}`);
  if (!Array.isArray(NEWS)) throw new Error(`${NEWS_FILE} at ${commit} holds no NEWS list`);
  return NEWS.map((line) => ({ words: String(line.words), kind: line.kind === undefined ? null : String(line.kind) }));
}

/** The three kinds of a line (design/decisions.md), in the order they are printed. */
const KINDS = ["nouveau", "mieux", "réparé"];

/**
 * What a release says of what is new for her, against what live shows, by the words alone — so that live's older shape,
 * with no kind, is read too. `said`: a line for each new one by its kind, « rien » where a kind has none; `gone`: a line
 * live shows and the release no longer has, so that a rewriting is seen; `any`: whether there is anything new.
 */
export function newsSaid(now, before) {
  const words = (lines) => new Set(lines.map((l) => l.words.trim()));
  const old = words(before), kept = words(now);
  const fresh = now.filter((l) => l.words.trim() && !old.has(l.words.trim()));
  const unknown = fresh.find((l) => l.kind !== null && !KINDS.includes(l.kind));
  if (unknown) throw new Error(`a line of NEWS has the kind « ${unknown.kind} »: it is one of ${KINDS.join(", ")}`);
  return {
    any: fresh.length > 0,
    said: KINDS.flatMap((kind) => {
      const of = fresh.filter((l) => (l.kind ?? "nouveau") === kind);
      return (of.length ? of.map((l) => l.words.trim()) : ["rien"]).map((line) => `new for her, ${kind}: ${line}`);
    }),
    gone: before.filter((l) => l.words.trim() && !kept.has(l.words.trim())).map((l) => `gone: ${l.words.trim()}`),
  };
}

const printFields = (fields) => Object.entries(fields).forEach(([k, v]) => console.log(`${k}: ${v}`));
const stdin = () => readFileSync(0, "utf8");
const results = (text) => JSON.parse(text).flatMap((r) => r.results ?? []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const commands = {
  /** The database_name a block's binding DB names. */
  db: ([name]) => console.log(blockOf(readConfig(), name).d1_databases.find((d) => d.binding === "DB").database_name),
  /** The database_id a block's binding DB names — what Wrangler reaches, whatever the name beside it says. */
  dbid: ([name]) => console.log(blockOf(readConfig(), name).d1_databases.find((d) => d.binding === "DB").database_id),
  /** How many routes a block has (0 when it has none yet). */
  routes: ([name]) => console.log((blockOf(readConfig(), name).routes ?? []).length),
  /** The Worker a block deploys as: <name> for live, <name>-<env> for an env block. */
  worker: ([name]) => console.log(name === "live" ? readConfig().name : `${readConfig().name}-${name}`),
  /** probe.sh: the status line, Location and X-Robots-Tag (or none), then the body. */
  probe: async ([url]) => {
    const r = await read(url);
    console.log(`HTTP ${r.status} ${r.statusText}`.trim());
    console.log(`Location: ${r.location ?? "none"}`);
    console.log(`X-Robots-Tag: ${r.robots ?? "none"}`);
    console.log("");
    console.log(r.body);
  },
  /** The commit an address's /health shows, or nothing. */
  "health-commit": async ([url]) => console.log((await health(url))?.commit ?? ""),
  /** Reads /health until it shows the commit, for so many seconds at most; then prints its fields. */
  "wait-health": async ([url, commit, seconds]) => {
    const until = Date.now() + Number(seconds) * 1000;
    for (;;) {
      const h = await health(url);
      if (h?.commit === commit) return printFields(h);
      if (Date.now() > until) {
        console.log("health: no answer yet");
        process.exit(1);
      }
      await sleep(3000);
    }
  },
  /** deploy.sh live: the release's new lines of « Quoi de neuf ? », by kind, against the commit live shows; refused when there is none. */
  news: async ([release, live = ""]) => {
    const refuse = (why) => { console.error(why); process.exit(1); };
    const now = await newsAt(release), before = await newsAt(live);
    if (!now) return refuse(`${release} is not a commit of this repository`);
    if (!before) return refuse(`live shows ${live ? `${live.slice(0, 12)}, unknown here` : "no commit"}: a new line cannot be told from an old one`);
    const { any, said, gone } = newsSaid(now, before);
    if (!any) return refuse([...gone, `nothing new for her since ${live.slice(0, 12)}, what live shows: add a line to NEWS (${NEWS_FILE}), or end the command with "rien pour elle"`].join("\n"));
    console.log([...said, ...gone].join("\n"));
  },
  /** `d1 execute --json` on stdin: the first row's `n`. */
  count: () => console.log(results(stdin())[0].n),
  /** `d1 execute --json` on stdin: a turn's calls as dollars — what was paid, and what is only reserved by a call still open. */
  dollars: () => {
    const row = results(stdin())[0];
    console.log(`cost: $${(Number(row.n) / 1e6).toFixed(4)}`);
    if (Number(row.open) > 0) console.log(`reserved, not yet charged: $${(Number(row.open) / 1e6).toFixed(4)}`);
  },
  /** `versions list --json` on stdin: the newest version's message and id. */
  "newest-version": () => {
    const versions = JSON.parse(stdin());
    const newest = [...versions].sort((a, b) => String(b.metadata?.created_on).localeCompare(String(a.metadata?.created_on)))[0];
    console.log(`${newest.annotations?.["workers/message"] ?? ""} ${newest.id}`);
  },
  /** The HTTP part of turn-test.sh: the door first, as she does — one try of the test code, its cookie kept for the
   * run — then one fixed message, the turn read every 2 s for 3 min at most. The code is never printed. An answer
   * that is not the JSON expected — just after a deploy, an edge may still serve the version before, whose pages
   * know no /cuisine/ — is said with its status and read again, never taken for the run's end (the run of an earlier commit). */
  "turn-test": async ([address]) => {
    const code = testCode();
    const scrub = (s) => String(s).split(code).join("<code>");
    const headers = { "user-agent": USER_AGENT, "content-type": "application/json", origin: address };
    /** A response's JSON, or null with a line that says what came instead. */
    const jsonOf = async (what, res) => {
      const body = await res.text();
      try {
        return JSON.parse(body);
      } catch {
        console.log(`${what}: HTTP ${res.status}, ${res.headers.get("content-type") ?? "no type"}, not JSON`);
        return null;
      }
    };
    try {
      const door = await fetch(`${address}/porte`, { method: "POST", headers, body: JSON.stringify({ code }) });
      const state = (await jsonOf("the door", door))?.state;
      const cookie = /^(cuisine=[0-9a-f]{64});/.exec(door.headers.get("set-cookie") ?? "")?.[1];
      if (state !== "open" || !cookie) return console.log(`status: the door did not open (${state ?? `HTTP ${door.status}`})`);
      headers.cookie = cookie;
      const base = `${address}/cuisine/api/`;
      // « bonjour », a first message: a text turn, about $0.037 (§8, estimate).
      const sent = await fetch(`${base}message`, { method: "POST", headers, body: JSON.stringify({ id: randomBytes(16).toString("hex"), text: "bonjour", photo_ids: [] }) });
      const turn = (await jsonOf("the message", sent))?.turn;
      if (!turn) return console.log(`status: no turn (HTTP ${sent.status})`);
      console.log(`turn: ${turn}`);
      for (const until = Date.now() + 180_000; Date.now() < until; await sleep(2000)) {
        const read = await jsonOf("the turn", await fetch(`${base}turn/${turn}`, { headers }));
        if (!read || read.status === "en cours") continue;
        console.log(`status: ${read.status}`);
        const thread = await jsonOf("the thread", await fetch(`${base}thread`, { headers }));
        return console.log(`reply: ${thread?.messages?.at(-1)?.text ?? "not read"}`);
      }
      console.log("status: en cours after 3 minutes");
    } catch (e) {
      console.log(`status: no answer (${scrub(e instanceof Error ? e.message : e)})`);
    }
  },
};

function testCode() {
  if (!TEST_CODE) throw new Error("the file of the test copy's code is not named: TARI_TEST_CODE_FILE (turn-test.sh passes it)");
  const line = readFileSync(TEST_CODE, "utf8").split("\n").find((l) => l.startsWith("HER_CODE="));
  const code = line?.slice("HER_CODE=".length).trim() ?? "";
  if (!/^[0-9]{6}$/.test(code)) throw new Error("HER_CODE is missing or not six digits");
  return code;
}

const [command, ...args] = process.argv.slice(2);
if (command) {
  if (!commands[command]) {
    console.error(`lib.mjs: no command ${command}`);
    process.exit(2);
  }
  await commands[command](args);
}
