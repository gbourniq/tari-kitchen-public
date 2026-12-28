// The stylesheet variants' registry (design/decisions.md): a look is data, and code that draws a
// look ships switched off — a variant here draws nothing until a `look` row names it and she keeps that look.
// registry.ts names each variant in one line; this file reads them, keeps the test variant out of production, and
// says what a variant's text may not hold. Pure: no database, no network. Where a page reads the look is the spine's.

import * as registered from "./registry";

/** A variant's whole file, comments included, is 150 lines at most (v2.29 (c)2). */
export const MAX_VARIANT_LINES = 150;
/** A variant's name: what registry.ts exports it as, and what `look.variant` holds. */
export const VARIANT_NAME = /^[a-z][a-z0-9]{1,30}$/;
/** Never drawn on the live site, whatever a row says. */
const TEST_ONLY: ReadonlySet<string> = new Set(["essai", "trait"]);

const VARIANTS = new Map<string, string>();
for (const [name, css] of Object.entries(registered) as [string, unknown][]) {
  if (typeof css === "string" && VARIANT_NAME.test(name)) VARIANTS.set(name, css);
}

/** The variants this copy may draw: on `test` all of them, anywhere else all but the test-only ones. */
export function variantNames(tariEnv: string): string[] {
  return [...VARIANTS.keys()].filter((name) => tariEnv === "test" || !TEST_ONLY.has(name)).sort();
}

/** A variant's stylesheet text, or null: no name, an unknown name, a test-only one off the test copy. */
export function variantCss(name: string | null, tariEnv: string): string | null {
  if (name === null || !variantNames(tariEnv).includes(name)) return null;
  return VARIANTS.get(name) ?? null;
}

/**
 * Why a variant's text is refused, or null: it is styles only. No address and nothing fetched (`url(`, `@import`,
 * `@font-face`, `//`, a scheme), no markup or way out of a style element (`<`), no escape (`\`), no script-bearing
 * value of old browsers. The gate holds it for every registered variant; the sizes, the contrast and the buttons are
 * the browser test's, once a look names the variant.
 */
export function variantRefusal(css: string): string | null {
  if (css.split("\n").length > MAX_VARIANT_LINES) return "over 150 lines";
  const found = /url\s*\(|@import|@font-face|@namespace|\/\/|[a-z]+:\/|<|\\|expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.exec(css);
  return found ? `not styles only: ${found[0]}` : null;
}
