// A photographed page of paper on a recipe (design/decisions.md): touched, it opens over the whole screen, as a
// photo of hers does in her chat. Its rules and its script come with it, on the page of a recipe that has such a
// photo and on no other: every other page, the site's sheets and its scripts are the same to the byte.

import SHEETS from "./page/sheets.mjs";
import type { Published } from "./recipes";
import { WORDS } from "./words";

/** A page's edge, seen beside the photo in view, has the heading's own colour (`--c`: living.css), or in the home before the tint of its tag (`--tint`: site-wide.css), no longer the grey. */
const RULES = `<style id="papier">
.recipe .page .hero:is(.photos, :has(> img.paper)) { background: var(--tint, var(--hers)); }
.recipe .page .autres > img.paper { background: var(--c, var(--hers)); }
.recipe .page img.paper[role] { cursor: zoom-in; }
.recipe .page img.paper:focus-visible { outline: 3px solid var(--ink); outline-offset: -5px; }
.feuilles { --high: 100vh; --above: calc(72px + env(safe-area-inset-top)); --under: calc(16px + env(safe-area-inset-bottom)); }
@supports (height: 100dvh) { .feuilles { --high: 100dvh; } }
.feuilles[open] {
  position: fixed; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; width: 100%; height: 100%; max-width: none; max-height: none;
  margin: 0; padding: var(--above) 12px var(--under); border: 0; overflow: auto; overscroll-behavior: contain; background: var(--main, #1b1c1f);
}
.feuilles > img {
  flex: none; width: calc(var(--near, 1) * min(100%, (var(--high) - var(--above) - var(--under)) * var(--p))); max-width: none; height: auto; aspect-ratio: var(--p);
  margin: auto; border-radius: 6px; background-position: center; background-size: cover; cursor: zoom-in;
}
.feuilles.pres { --near: 2.2; }
.feuilles.pres > img { cursor: zoom-out; }
.feuilles > button {
  position: fixed; z-index: 1; top: calc(8px + env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right)); min-height: 50px; padding: 0 18px;
  border: 1.5px solid var(--edge); border-radius: 28px; background: var(--paper); color: var(--ink); font: inherit; font-size: 18px; font-weight: 600; cursor: pointer;
}
.feuilles > button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
html:has(> body > .feuilles[open]) { overflow: hidden; }
</style>`;

/** In the head: the recipe's own part of the page stays, to the letter, what readers.ts and living.ts draw. */
const RUN = `<script>addEventListener('DOMContentLoaded',function(){${SHEETS.replace(/\/\*\*[\s\S]*?\*\/ ?|^\s*\/\/.*\n/gm, "").replace(/^export /gm, "").trim()}\nsheets(${JSON.stringify(WORDS["todo.close"])});});</script>`;

/** A recipe's page with what its pages of paper need, or the very same page when it has none. */
export function withPaper(page: string, photos: Published["photos"]): string {
  return photos.some((p) => p.kind === "recette papier") ? page.replace("</head>", () => `${RULES}${RUN}</head>`) : page;
}
