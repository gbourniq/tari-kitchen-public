// The five settings, drawn (design/look.md, « The five settings, drawn », v2.47): a setting changes tokens, never a
// page's structure — so every combination is the same tested pages in other clothes, and « Grand » stays « Grand ».
// This file turns a look as a page draws it (look/settings.ts, `Drawn`) into the classes on a page's body and holds
// the few rules those classes need; the look's own stylesheets are served as they are, with one mechanical change:
// every size of type written in pixels is multiplied by the look's text size (`--type`).
//
// Colours: the page's ground and the one accent — the colour of the words that can be touched. In her kitchen, white
// groups, ink, near-black and the category tags stay as they are; the readers' home and a recipe's page are drawn by
// « carnet » on top of all this (site-carnet.css, v2.122): grounds of their own, no white group, a category in plain words. Text size: every size of type × 1, 1.15 or 1.3; touch sizes
// never shrink; lines wrap. The home's recipes: a row (as built) or a tile with its photo on top.

/** A look as a page draws it — the shape of look/settings.ts's `Drawn`, written here so this file imports nothing. */
type Drawn = { theme: string; title: string | null; coverRecipeId: string | null; textSize: string; cardStyle: string; variant: string | null; css?: string | null };

/**
 * The styles of the look's variant, in a page's head after its stylesheet — nothing when the look names none, or one
 * this copy does not hold (look/index.ts). A variant's text is styles only: the registry's check refuses anything
 * that could leave a style element.
 */
export const variantStyle = (look: Drawn): string => (look.css ? `<style id="variante">${look.css}</style>` : "");

/** The look as built: what a page with no kept look draws. */
export const AS_BUILT: Drawn = { theme: "creme", title: null, coverRecipeId: null, textSize: "normal", cardStyle: "ligne", variant: null };

/**
 * Each theme's ground and accent, as the look rules them — and her bubble's tint, one step darker than the ground. test-node holds every
 * accent at 4.5 to 1 or better on white and on its own ground.
 */
export const THEME_COLOURS: Record<string, { ground: string; accent: string; hers: string }> = {
  creme: { ground: "#f5efe2", accent: "#8a4b08", hers: "#e9e1d0" },
  gris: { ground: "#f0f0ee", accent: "#1d4ed8", hers: "#e4e4e0" },
  sauge: { ground: "#e9efe6", accent: "#1f6b3d", hers: "#dbe4d6" },
  brique: { ground: "#f3e9e4", accent: "#9b2c1f", hers: "#ebdfd9" },
};
export const TYPE_SCALE: Record<string, number> = { normal: 1, grand: 1.15, "tres-grand": 1.3 };
/** The one number under every size of type, everywhere — her kitchen, the readers' pages, all five looks,
 * the look card's preview: each text size is its own figure × this. Spacing, buttons, pills, pictures and what she
 * touches are written in pixels apart from the type and do not follow. « A bit more » is 0.97, « a bit less » 0.93 —
 * and under 0.95 the quiet lines (17 px written) pass under 16 px.
 */
export const TYPE_BASE = 0.95;
/** What `--type` is for a figure of the scale: figure × base, to two decimals (1 → 0.95 · 1.15 → 1.09 · 1.3 → 1.24). */
export const typed = (figure: number): number => Math.round(Math.round(figure * 100) * Math.round(TYPE_BASE * 100) / 100) / 100;

/** The classes a look puts on a page's body, after the page's own. */
export function dressed(bodyClass: string, look: Drawn): string {
  return `${bodyClass} theme-${look.theme} size-${look.textSize} cards-${look.cardStyle}`;
}

/** The colour a phone's own frame takes round the page: the theme's ground. */
export const groundOf = (look: Drawn): string => (THEME_COLOURS[look.theme] ?? THEME_COLOURS.gris!).ground;
/**
 * The readers' pages have grounds of their own, one a theme: site-carnet.css's four `--bg`, held to what a
 * browser draws by e2e/carnet.spec.ts. Her kitchen and the code screen keep `groundOf`: that sheet does not dress them.
 */
const READERS_GROUNDS: Record<string, string> = { gris: "#f5f4f1", creme: "#f8f3e7", sauge: "#eef3eb", brique: "#f7eeea" };
/**
 * The frame round a reader's page: a variant's ground when a rule of it sets one — for this theme, else for every theme —
 * with the mark a variant needs to win over the base (`#v`, v2.122 (3)); without the mark the page does not take it, so
 * neither does the frame. Else the page's own.
 */
export function readersGround(look: Drawn): string {
  let all: string | undefined, own: string | undefined;
  for (const [, selector, rules] of (look.css ?? "").matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const ground = /--bg:\s*(#[0-9a-f]{3,6})\b/i.exec(rules!)?.[1];
    if (!ground || !selector!.includes("#v")) continue;
    if (!selector!.includes(".theme-")) all = ground;
    else if (new RegExp(`\\.theme-${look.theme}(?![\\w-])`).test(selector!)) own = ground;
  }
  return own ?? all ?? READERS_GROUNDS[look.theme] ?? READERS_GROUNDS.gris!;
}

/**
 * A stylesheet with every size of type made to follow the look's text size: `font-size: 21px` becomes
 * `font-size: calc(21px * var(--type, 1))`, and so does a line's height written in pixels and the size inside a `font`
 * shorthand. Nothing else is touched: a width, a height, a margin or a touch size stays what it was.
 */
export function scaled(css: string): string {
  return css
    .replace(/(font-size|line-height):\s*([0-9.]+)px/g, (_, property: string, n: string) => `${property}: calc(${n}px * var(--type, 1))`)
    .replace(/font:\s*([0-9.]+)px\//g, (_, n: string) => `font: calc(${n}px * var(--type, 1))/`)
    // Where no text size is set, the type is the base's: every `var(--type, 1)`, the stylesheets' own included.
    .replace(/var\(--type, 1\)/g, `var(--type, ${typed(1)})`);
}

const themes = Object.entries(THEME_COLOURS).filter(([name]) => name !== "gris")
  .map(([name, c]) => `.theme-${name}, html:has(> .theme-${name}) { --bg: ${c.ground}; --link: ${c.accent}; --hers: ${c.hers}; }`).join("\n");
const sizes = Object.entries(TYPE_SCALE).map(([name, n]) => `.size-${name} { --type: ${typed(n)}; }`).join("\n");

/** The rules the settings' classes need, for the readers' pages and her section alike. */
export const SETTINGS_CSS = `
/* ---------- the five settings (design/look.md, v2.47): tokens only ---------- */
${themes}
${sizes}
/* Her title, whole and never cut (v2.58): over twenty characters it is set at 25 px, not 30; when it needs more than
   one line « Ma cuisine » leaves its line and stands on a line of its own above it, at the right — the title then has
   the page's full width; a short title keeps « Ma cuisine » beside it. The text size enlarges the title by 1, 1.15,
   1.25 — less than the rest at the largest: it is already the largest thing on the page. */
.home .titleline:has(> .large.long) { flex-wrap: wrap-reverse; }
.home .titleline > .large.long { flex-basis: 100%; }
/* (v2.59) at the two larger text sizes on a narrow window « Ma cuisine » stands above whatever the title's length:
   a title is never broken to keep a link on its line */
@media (max-width: 699px) {
  .size-grand.home .titleline, .size-tres-grand.home .titleline { flex-wrap: wrap-reverse; }
  .size-grand.home .titleline > .large, .size-tres-grand.home .titleline > .large { flex-basis: 100%; }
}
.home .titleline .large { flex: 1 1 auto; min-width: 0; text-wrap: balance; overflow-wrap: anywhere; }
.home .titleline .large.long { font-size: 25px; }
@media (min-width: 1100px) { .home .titleline .large.long { font-size: 32px; } }
.size-grand.home .titleline .large { --type: ${typed(1.15)}; }
.size-tres-grand.home .titleline .large { --type: ${typed(1.25)}; }
/* the recipes as tiles: each its photo on top at 4 to 3, its title and servings under — two to a line on a phone,
   three on a tablet upright, four wide; a recipe with no photo keeps its category's soft colour in the photo's place */
.cards-photo.home .rows {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;
  background: none; border: 0; border-radius: 0; box-shadow: none; overflow: visible;
}
.cards-photo.home .rows > li { background: var(--paper); border: 1px solid var(--rule); border-radius: var(--r); box-shadow: var(--shadow); overflow: hidden; }
.cards-photo.home .rows > li + li::before { display: none; }
.cards-photo.home .rows .rrow { flex-direction: column; align-items: stretch; gap: 0; height: 100%; min-height: 0; padding: 0; }
.cards-photo.home .rows .rrow::after { content: none; }
.cards-photo.home .rows .thumb { position: static; width: 100%; height: auto; aspect-ratio: 4 / 3; border-radius: 0; }
/* a paper page whole on her tint, inside the same 4 to 3 as a dish: a tall page never makes its tile taller than its neighbours */
.cards-photo.home .rows .thumb.paper { position: relative; display: block; min-height: 0; overflow: hidden; }
.cards-photo.home .rows .thumb.paper img { position: absolute; inset: 12px 0; width: auto; height: calc(100% - 24px); margin: 0 auto; }
.cards-photo.home .rows .thumb.letter { display: grid; place-items: center; font-size: 40px; }
.cards-photo.home .rows .rtext { padding: 12px 10px 14px 12px; min-width: 0; }
/* only a word too long for its tile is cut, with a hyphen, and never near its ends */
.cards-photo.home .rows .rtitle {
  overflow-wrap: anywhere; -webkit-hyphens: auto; hyphens: auto;
  hyphenate-limit-chars: 12 6 5; -webkit-hyphenate-limit-before: 6; -webkit-hyphenate-limit-after: 5;
}
@media (min-width: 700px) { .cards-photo.home .rows { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1100px) { .cards-photo.home .rows { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
`;
