// Her demo kitchen, what Node can hold (design/decisions.md; its icons: kit-icons.test.ts): the credits'
// data holds what its page needs, a line a photo; the band's ink reads on its yellow; the demo's phrases are the
// ruling's, letter for letter; and the demo's stylesheet answers every place the look counts the top of the screen.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { THEME_COLOURS } from "../src/dress.ts";
import { WORDS } from "../src/words.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the credits' data: the photos whose licence requires a name and no other — NONE today, every one replaced by a generated photo — each with its file, the keeper's line, the photo's own page and the licence's name and address — and no other field", () => {
  // A list and nothing else: no switch, no sentence. It may shrink to none.
  const credits = JSON.parse(read("src/demo/credits.json")) as Record<string, unknown>[];
  assert.ok(Array.isArray(credits));
  assert.equal(credits.length, 0); // the eight that were owed are gone from the demo: no line, so no link and no page
  for (const c of credits) assert.match(c.licence as string, /^CC BY( |-)/, `${c.file}: a licence that requires a name`);
  for (const c of credits) {
    assert.deepEqual(Object.keys(c), ["file", "line", "page", "licence", "licence_url"]);
    for (const field of Object.values(c)) assert.ok(typeof field === "string" && field.trim() === field && field.length > 0);
    assert.match(c.file as string, /^K-[A-Z][0-9]{2}[a-z]?\.jpg$/);
    // The line names its licence, so its page can link it; the two addresses are the photo's page and the licence's own.
    assert.ok((c.line as string).includes(c.licence as string), `${c.file}: the line does not name ${c.licence}`);
    // Every real dish photo has its line now, whatever its licence asks: Commons, Pexels and Unsplash are where they come from.
    assert.match(c.page as string, /^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|www\.pexels\.com\/photo\/|unsplash\.com\/photos\/)[^\s"<>]+$/);
    assert.match(c.licence_url as string, /^https:\/\/(creativecommons\.org\/(licenses\/[a-z-]+\/[0-9.]+|publicdomain\/zero\/1\.0)\/|www\.pexels\.com\/license\/|unsplash\.com\/license|commons\.wikimedia\.org\/wiki\/File:[^\s"<>]+)$/);
    assert.match(c.line as string, /^[^<>\n]{3,120} : photo [^<>\n]+$/); // a credit and nothing else: the dish, « photo », who, the licence
  }
  assert.equal(new Set(credits.map((c) => c.file)).size, credits.length);
  // Only the kitchen's own entries came (each file is a « K- » one), with none of the keeper's other fields.
  assert.doesNotMatch(read("src/demo/credits.json"), /"app"|credit_required|"author"|"source"/i);
});

const luminance = (colour: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };

test("the band's ink reads at 7 to 1 or better on its yellow, and the quiet line under a wish's reply at 7 to 1 on each theme's own ground — the demo has none of its own (v2.108)", () => {
  const source = read("src/demo/index.ts");
  const strong = /^export const STRONG = "(#[0-9a-f]{6})";$/m.exec(source)![1]!;
  const [, INK, MUTED] = /^const INK = "(#[0-9a-f]{6})", MUTED = "(#[0-9a-f]{6})";$/m.exec(source)!;
  assert.ok(contrast(INK!, strong) >= 7, `the band's ink on its yellow ${contrast(INK!, strong).toFixed(2)}`);
  for (const [name, c] of Object.entries(THEME_COLOURS)) assert.ok(contrast(MUTED!, c.ground) >= 7, `${name}: the quiet line ${contrast(MUTED!, c.ground).toFixed(2)}`);
  // The yellow is written once, and no other colour but the two inks and the band's hairline.
  assert.deepEqual([...new Set(source.match(/#[0-9a-f]{6}\b/g))].sort(), [strong, INK!, MUTED!].sort());
});

/** The Worker's own source files — never the types generated from the configuration, which name the setting once it is on. */
const sources = (dir: string): string[] => readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? sources(`${dir}${e.name}/`) : /\.(ts|mjs)$/.test(e.name) && !e.name.endsWith(".d.ts") ? [`${dir}${e.name}`] : []));
const code = (file: string) => read(file).split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");

test("the demo's six phrases are A.2's rows (test-node/words.test.ts holds them, letter for letter) and one file alone draws them: no page builder, no script of the site, no model file names one", () => {
  assert.deepEqual(Object.keys(WORDS).filter((id) => id.startsWith("demo.")), ["demo.name", "demo.band", "demo.credits", "demo.here", "demo.stays", "demo.hint"]);
  for (const file of sources("src/")) {
    if (file === "src/words.ts" || file === "src/demo/index.ts") continue;
    assert.doesNotMatch(code(file), /["'`]demo\.(name|band|credits|here|stays|hint)["'`]|Démo/, file);
  }
  // Her page's own list of words takes none of them (her-page.ts copies its words by id).
  assert.doesNotMatch(read("src/her-page.ts"), /demo/i);
});

test("the setting is read in one place, by a file that imports nothing; six files ask it, the dress of her pages never (v2.182: it is live's too) — the router's marks, the examples it always shows, the film to try the player with, the bot's transport, the wish loop's claim", () => {
  const readers = sources("src/").filter((file) => /\bDEMO\b/.test(code(file))).sort();
  assert.deepEqual(readers, ["src/demo/setting.ts"]);
  assert.doesNotMatch(code("src/demo/setting.ts"), /^import\s/m);
  const askers = sources("src/").filter((file) => /from "\.{1,2}\/(demo\/)?setting"/.test(code(file))).sort();
  assert.deepEqual(askers, ["src/demo/index.ts", "src/demo/videos.ts", "src/examples/draw.ts", "src/examples/site.ts", "src/telegram.ts", "src/wishes.ts"]);
  // And the pages ask through the demo's module alone: the router and her section.
  assert.deepEqual(sources("src/").filter((file) => /from "\.\/demo\/index"/.test(code(file))).sort(), ["src/her.ts", "src/index.ts"]);
});

test("no model file reads the setting or the demo: what the model is sent cannot depend on it (design/decisions.md, v2.91 (7), (8))", () => {
  const MODEL_FILES = ["src/prompt.ts", "src/tools.ts", "src/model.ts", "src/request.ts", "src/data.ts", "src/turn.ts", "src/kinds.ts", ...sources("src/look/")];
  assert.ok(MODEL_FILES.length >= 12);
  for (const file of MODEL_FILES) assert.doesNotMatch(read(file), /\bDEMO\b|demo/i, file);
});

test("the demo's stylesheet answers every place the readers' look counts the top of the screen, so the band never counts it twice", () => {
  // The band carries the safe area at the top. Each rule of the look that adds it again is answered by one of the
  // demo's; a new one in the look turns this red until the demo's stylesheet answers it too.
  const uses = (path: string) => read(path).split("\n").filter((l) => l.includes("env(safe-area-inset-top)")).map((l) => l.trim().split("{")[0]!.trim());
  assert.deepEqual(uses("looks/grand/grand.css"), [".home .page", "padding-top: env(safe-area-inset-top);", "min-height: calc(60px + env(safe-area-inset-top));", "padding: env(safe-area-inset-top) max(10px, env(safe-area-inset-right)) 0 var(--left);"]);
  assert.deepEqual(uses("src/site-wide.css"), [".home .page", ".page.nothing", ".home .page"]);
  assert.deepEqual(uses("src/site-carnet.css"), [":has(> :is(.home,.recipe)) .home .page"]); // counted once, in the padding: answered by the home's margin below
  const demo = read("src/demo/index.ts");
  for (const answer of [".bar { top: var(--demo-band, 0px); padding-top: 0; }", ".home .page { margin-top: calc(0px - env(safe-area-inset-top)); }", ".page.nothing { padding-top: 0; }", "html:root { --safe-top: 0px; }"]) assert.ok(demo.includes(answer), answer);
});
