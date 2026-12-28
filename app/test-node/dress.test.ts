// The five settings' colours and sizes (design/look.md, « The five settings, drawn », v2.47): each accent at 4.5 to 1
// or better on white and on its own ground; ink and the muted ink at 7 to 1 or better on each ground and on each of
// her bubble's tints; the names are the settings' own; a stylesheet's sizes of type follow the look's text size.

import assert from "node:assert/strict";
import { test } from "node:test";
import { SETTINGS_CSS, THEME_COLOURS, TYPE_BASE, TYPE_SCALE, scaled, typed } from "../src/dress.ts";
import { TEXT_SIZES, THEMES } from "../src/look/settings.ts";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
const INK = "#17181a", MUTED = "#45484e";

test("the themes and the text sizes are the settings' own, the first of each the look as built", () => {
  assert.deepEqual(Object.keys(THEME_COLOURS), [...THEMES]);
  assert.deepEqual(Object.keys(TYPE_SCALE), [...TEXT_SIZES]);
  assert.deepEqual([TYPE_SCALE.normal, TYPE_SCALE.grand, TYPE_SCALE["tres-grand"]], [1, 1.15, 1.3]);
  assert.deepEqual(THEME_COLOURS.gris, { ground: "#f0f0ee", accent: "#1d4ed8", hers: "#e4e4e0" });
});

test("each accent reads at 4.5 to 1 or better on white and on its own ground; ink and the muted ink at 7 to 1 on each ground and on her bubble's tint", () => {
  for (const [name, c] of Object.entries(THEME_COLOURS)) {
    assert.ok(contrast(c.accent, "#ffffff") >= 4.5, `${name}: accent on white ${contrast(c.accent, "#ffffff").toFixed(2)}`);
    assert.ok(contrast(c.accent, c.ground) >= 4.5, `${name}: accent on its ground ${contrast(c.accent, c.ground).toFixed(2)}`);
    for (const ground of [c.ground, c.hers]) for (const ink of [INK, MUTED]) assert.ok(contrast(ink, ground) >= 7, `${name}: ${ink} on ${ground} ${contrast(ink, ground).toFixed(2)}`);
    assert.ok(luminance(c.hers) < luminance(c.ground), `${name}: her bubble is a step darker than the ground`);
  }
});

test("a stylesheet's sizes of type follow the text size, and nothing else of it changes", () => {
  assert.equal(scaled("p { font-size: 21px; line-height: 32px; width: 240px; }"), `p { font-size: calc(21px * var(--type, ${TYPE_BASE})); line-height: calc(32px * var(--type, ${TYPE_BASE})); width: 240px; }`);
  assert.equal(scaled("body { font: 21px/1.5 system-ui; }"), `body { font: calc(21px * var(--type, ${TYPE_BASE}))/1.5 system-ui; }`);
  assert.equal(scaled("a { min-height: 48px; padding: 12px; line-height: 1.4; }"), "a { min-height: 48px; padding: 12px; line-height: 1.4; }");
  for (const name of THEMES.filter((n) => n !== "gris")) assert.ok(SETTINGS_CSS.includes(`.theme-${name}`), name); // (gris is the stylesheets' own base: it needs no rule, though it is no longer the look as built)
  // One number under the three sizes: 0.95 — each size is its figure × the base; a hand-set size too.
  assert.equal(TYPE_BASE, 0.95);
  assert.deepEqual([typed(1), typed(1.15), typed(1.3), typed(1.25)], [0.95, 1.09, 1.24, 1.19]);
  for (const name of TEXT_SIZES) assert.ok(SETTINGS_CSS.includes(`.size-${name} { --type: ${typed(TYPE_SCALE[name]!)}; }`), name);
  assert.ok(SETTINGS_CSS.includes(`.size-grand.home .titleline .large { --type: ${typed(1.15)}; }`) && SETTINGS_CSS.includes(`.size-tres-grand.home .titleline .large { --type: ${typed(1.25)}; }`));
  assert.equal(scaled("a { height: calc(27px * var(--type, 1) + 21px); }"), `a { height: calc(27px * var(--type, ${TYPE_BASE}) + 21px); }`); // the stylesheets' own uses follow too
  assert.ok(!/--type:\s*1(\.15|\.3|\.25)?;/.test(SETTINGS_CSS), "no size escapes the base");
});
