// The legal line (design/decisions.md): the last thing on the home, whoever reads it and whatever is on
// it, a strip from side to side under the orange end — the cat, cut at the orange's foot, stands behind its edge. A
// paragraph with nothing to touch. Its few rules come with it, on the home alone, so no sheet of the site changes. It
// is outside `<main>`: the search's results, which hide what the home holds, leave it at the foot.

import { esc } from "./pages";
import { WORDS } from "./words";

/** 16 px at least: under it no text of the site goes. The demo's « Crédits photos » takes its two colours to stand in the same strip (demo/index.ts). An empty home is one screen tall at least, the strip at its foot. */
const rules = (ground: string, ink: string) => `<style id="legal">.home { --foot: ${ground}; --foot-ink: ${ink}; }
.legal { position: relative; background: var(--foot); color: var(--foot-ink); padding: 18px 20px calc(18px + env(safe-area-inset-bottom)); }
.legal p { max-width: 560px; margin: 0 auto; font-size: max(16px, calc(16px * var(--type, .95))); line-height: 1.45; font-weight: 400; text-align: center; overflow-wrap: anywhere; }
.home:has(> .page > :is(.vide, .emptyline)) { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; }
.home:has(> .page > :is(.vide, .emptyline)) > .page { flex: 1 0 auto; width: 100%; }
@media print { .legal { display: none; } }</style>`;

/** A finished home with its line. `own`: on the site's own ground and second ink, in a colour she kept and on the home before this one. On an iPhone the address must not become a link. */
export const withLegal = (home: string, own: boolean): string => home
  .replace("</head>", () => `<meta name="format-detection" content="address=no">${own ? rules("var(--bg)", "var(--muted)") : rules("#fff5e3", "#5a463b")}</head>`)
  .replace("</main>", () => `</main><footer class="legal"><p>${esc(WORDS["fam.legal"])}</p></footer>`);
