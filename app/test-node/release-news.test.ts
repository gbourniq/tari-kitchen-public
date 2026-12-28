// « What is new for her » before a live release: the check deploy.sh live asks,
// tested as a function on lists and on a made-up repository's commits. deploy.sh itself is not run here, nothing is
// read from an address, and every line of news is made up.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import * as lib from "../scripts/lib.mjs";

type At = { words: string; kind: string | null };
const { newsSaid, newsAt } = lib as unknown as {
  newsSaid: (now: At[], before: At[]) => { any: boolean; said: string[]; gone: string[] };
  newsAt: (commit: string, cwd?: string) => Promise<At[] | null>;
};
const wordsAt = async (commit: string, cwd: string) => (await newsAt(commit, cwd))?.map((l) => l.words) ?? null;
const LIB = fileURLToPath(new URL("../scripts/lib.mjs", import.meta.url));
const deploy = readFileSync(new URL("../scripts/deploy.sh", import.meta.url), "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

const at_ = (words: string, kind: string | null = "nouveau"): At => ({ words, kind });
const none = (kind: string) => `new for her, ${kind}: rien`;

test("what is new is every line live does not show, by its kind, « rien » where a kind has none; a line live shows and the release has not is « gone »", () => {
  assert.deepEqual(newsSaid([at_("Made-up new."), at_("Made-up mended.", "réparé"), at_("Made-up better.", "mieux"), at_("Made-up newer."), at_("Made-up old.")], [at_("Made-up old.", null)]), {
    any: true, gone: [],
    said: ["new for her, nouveau: Made-up new.", "new for her, nouveau: Made-up newer.", "new for her, mieux: Made-up better.", "new for her, réparé: Made-up mended."],
  });
  assert.deepEqual(newsSaid([at_("Made-up better.", "mieux")], []).said, [none("nouveau"), "new for her, mieux: Made-up better.", none("réparé")]);
  assert.deepEqual(newsSaid([at_("Made-up, said anew.")], [at_("Made-up as it was.", null)]),
    { any: true, said: ["new for her, nouveau: Made-up, said anew.", none("mieux"), none("réparé")], gone: ["gone: Made-up as it was."] });
  for (const [now, before] of [[[at_("Made-up old.")], [at_("Made-up old.", null)]], [[], [at_("Made-up old.")]], [[], []], [[at_("  "), at_("Made-up old.")], [at_("Made-up old.")]]] as const) {
    assert.equal(newsSaid([...now], [...before]).any, false, JSON.stringify(now));
  }
  assert.throws(() => newsSaid([at_("Made-up.", "neuf")], []), /kind « neuf »/);
});

test.skip("the commit live serves as this is written holds NEWS in its old shape, words and a day alone: it is read, and this release's lines are told from it", async () => {
  const before = (await newsAt("0000000000000000000000000000000000000000", fileURLToPath(new URL("../..", import.meta.url))))!;
  assert.deepEqual(before, [
    { words: "En bas de chaque recette de ton site, touche « Poser une question » : ton agent te répond sur cette recette.", kind: null },
    { words: "Ton site est ouvert, avec ton agent. Une petite vidéo te les montre : touche « Menu » en haut, puis « Mes vidéos ».", kind: null },
  ]);
  // Made up in this release's shape, but for the line both hold, letter for letter.
  const said = newsSaid([at_("Une nouveauté inventée."), at_(before[0]!.words), at_("Un mieux inventé.", "mieux")], before);
  assert.deepEqual(said, { any: true, said: ["new for her, nouveau: Une nouveauté inventée.", "new for her, mieux: Un mieux inventé.", none("réparé")], gone: [`gone: ${before[1]!.words}`] });
});

// --- a made-up repository: the page about her agent absent, then there, then a line more, then a release with none

const top = mkdtempSync(join(tmpdir(), "tari-news-"));
after(() => rmSync(top, { recursive: true, force: true }));
const git = (...args: string[]) => execFileSync("git", args, { cwd: top, encoding: "utf8" }).trim();
const words = (lines: string[], also = "") => `/** Made up, in the shape of the page's own file. */
export const AGENT_TOOLS: Record<string, string> = { made_up: "Une chose inventée." };
export const NEWS: { day: string; words: string }[] = [
${lines.map((l) => `  { day: "2026-12-28", words: ${JSON.stringify(l)} },`).join("\n")}
];
${also}`;
const commit = (file: string, text: string) => {
  mkdirSync(join(top, "app/src"), { recursive: true });
  writeFileSync(join(top, file), text);
  git("add", file);
  git("-c", "user.name=made-up", "-c", "user.email=made-up@example.invalid", "-c", "core.hooksPath=/dev/null", "commit", "-qm", "chore: made up");
  return git("rev-parse", "HEAD");
};
git("init", "-q");
const NEWS_FILE = "app/src/agent-words.ts";
const without = commit("app/src/other.ts", "export const other = 1;\n");
const opened = commit(NEWS_FILE, words(["Ton carnet inventé ouvre, avec « ton agent »."]));
const more = commit(NEWS_FILE, words(["Une nouveauté inventée.", "Ton carnet inventé ouvre, avec « ton agent »."]));
const repair = commit("app/src/other.ts", "export const other = 2;\n");
const broken = commit(NEWS_FILE, words([]).replace("NEWS", "NOUVELLES"));

test("the news of a commit are read from that commit; none where the file is not there; nothing for a commit unknown here", async () => {
  assert.deepEqual(await wordsAt(more, top), ["Une nouveauté inventée.", "Ton carnet inventé ouvre, avec « ton agent »."]);
  assert.deepEqual(await wordsAt(opened, top), ["Ton carnet inventé ouvre, avec « ton agent »."]);
  assert.deepEqual(await wordsAt(without, top), []);
  assert.equal(await newsAt("0".repeat(40), top), null);
  assert.equal(await newsAt("", top), null);
  await assert.rejects(newsAt(broken, top), /holds no NEWS list/);
});

/** The check as deploy.sh asks it: the release's commit, then the commit live shows. */
const ask = (release: string, live: string) => {
  const out = spawnSync(process.execPath, [LIB, "news", release, live], { cwd: top, encoding: "utf8" });
  return { ok: out.status === 0, said: (out.status === 0 ? out.stdout : out.stderr).trim() }; // (Node adds a warning of its own on stderr)
};

test("a release with a new line passes, and the line is shown — the file's first arrival too", () => {
  assert.deepEqual(ask(more, opened), { ok: true, said: "new for her, nouveau: Une nouveauté inventée.\nnew for her, mieux: rien\nnew for her, réparé: rien" });
  assert.deepEqual(ask(opened, without), { ok: true, said: "new for her, nouveau: Ton carnet inventé ouvre, avec « ton agent ».\nnew for her, mieux: rien\nnew for her, réparé: rien" });
});

test("a release with nothing new is refused, whether or not the file is on it, and the refusal says the two ways on", () => {
  for (const [release, live] of [[repair, more], [more, more], [without, without]] as const) {
    const { ok, said } = ask(release, live);
    assert.equal(ok, false);
    assert.match(said, /nothing new for her since [0-9a-f]{12}, what live shows: add a line to NEWS \(app\/src\/agent-words\.ts\), or end the command with "rien pour elle"/);
  }
});

test("when live's commit cannot be read, or is not in this repository, a new line cannot be told from an old one: refused, and said", () => {
  for (const live of ["", "0".repeat(40)]) {
    const { ok, said } = ask(more, live);
    assert.equal(ok, false);
    assert.match(said, /live shows (no commit|0{12}, unknown here)/);
  }
});

test("deploy.sh live asks it before anything is built or sent, unless its last word is exactly « rien pour elle »; test never asks", () => {
  const at = (what: string) => { const i = deploy.indexOf(what); assert.ok(i >= 0, what); return i; };
  const check = at('node "$LIB" news "$head" "$serving" || die');
  assert.ok(check < deploy.search(/\bwr [a-z]/), "before the first Wrangler call");
  assert.ok(check > at('if [ "$block" = live ]; then') && check < at('db=$(node "$LIB" db'), "inside the live part of step (1)");
  assert.match(deploy, /if \[ "\$\{3:-\}" = "rien pour elle" \]; then/);
  assert.match(deploy, /live\) \{ \[ \$# -eq 2 \] \|\| \{ \[ \$# -eq 3 \] && \[ "\$3" = "rien pour elle" \]; \}; \} \|\| die "\$usage"/);
  assert.match(deploy, /test\) \[ \$# -eq 1 \]/);
});
