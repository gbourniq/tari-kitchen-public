// A recipe on paper (src/site-print.css): the rules are there, every one of them inside `@media print`, so nothing on a
// screen changed by them. What a browser hides under print is e2e/print.spec.ts's.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const CSS = read("site-print.css").replace(/\/\*[\s\S]*?\*\//g, "").trim();

test("the print stylesheet is one `@media print` block and nothing outside it", () => {
  assert.ok(CSS.startsWith("@media print {"), "it opens the print block");
  let depth = 0, closedAt = -1;
  for (let i = 0; i < CSS.length; i++) {
    if (CSS[i] === "{") depth++;
    else if (CSS[i] === "}" && --depth === 0 && closedAt < 0) closedAt = i;
  }
  assert.equal(depth, 0);
  assert.equal(closedAt, CSS.length - 1, "a rule stands after the print block");
});

test("it is served last in the readers' stylesheet", () => {
  assert.ok(read("readers.ts").includes("\\n${PRINT}`)"));
});

test("on A4: the bar, the band, the buttons, the links away and the dots are not printed; one photo; no step cut", () => {
  assert.match(CSS, /@page \{ size: A4;/);
  const hidden = /([^{}]+)\{ display: none !important; \}/g;
  const gone = [...CSS.matchAll(hidden)].map((m) => m[1]!).join(",");
  for (const part of ["> .bar", "> .demo-band", "> .demo-foot", ".acts", ".backrow", ".dots", ".how", ".lines input", ".steps input", ".strip > img:not(:first-child)"]) assert.ok(gone.includes(part), part);
  for (const kept of [".lines", ".steps", ".say", ".large", ".ghead"]) assert.ok(!gone.split(",").some((part) => part.trim().endsWith(kept)), kept);
  assert.match(CSS, /max-height: 90mm !important/);
  assert.match(CSS, /\.recipe \.steps > li,[^{]*\{ break-inside: avoid;/);
});
