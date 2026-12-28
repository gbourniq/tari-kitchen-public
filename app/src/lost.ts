// The pages that lead nowhere (design/decisions.md), in the living home's dress: « Cette page n'existe
// pas. », « Cette recette n'est plus en ligne. », « Le site a un souci… ». A page of its own, a few rules written in it
// and no sheet asked for: the last of the three must stand when nothing else does, so nothing here is read, awaited or
// fetched — the words, the colours and the way back are in the code. Under the home of before, readers.ts draws its own.

import { AS_BUILT, THEME_COLOURS, TYPE_SCALE, scaled, typed, variantStyle } from "./dress";
import { typo, type Dressed } from "./readers";
import { GROUND, HEAD_MARK } from "./install";
import { esc } from "./pages";
import { WORDS } from "./words";

/** `scaled`, as every sheet of the site. The room over the block is half the room under it: it stands a third of the way down, and never leaves a short screen. */
const RULES = `
*, *::before, *::after { box-sizing: border-box; }
html { background: var(--ground); -webkit-text-size-adjust: 100%; }
body { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; margin: 0; background: var(--ground); color: #17181a; font: 18px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif; }
a { color: inherit; }
.nothing { flex: 1; display: flex; flex-direction: column; align-items: center; width: 100%; max-width: 400px; margin: 0 auto; padding: calc(20px + env(safe-area-inset-top)) 20px calc(20px + env(safe-area-inset-bottom)); text-align: center; overflow-wrap: anywhere; }
.nothing::before { content: ""; flex: 1; }
.nothing::after { content: ""; flex: 2; }
.mascot { display: block; margin-bottom: 12px; object-fit: contain; }
@media (max-height: 420px) { .mascot { display: none; } }
h1 { margin: 0 0 12px; font-size: 20px; line-height: 1.3; font-weight: 700; }
.emptyline { margin: 0; font-family: ui-serif, Georgia, "Times New Roman", serif; font-size: 30px; line-height: 1.15; font-weight: 900; letter-spacing: -.025em; text-wrap: balance; }
.backrow { display: grid; place-items: center; min-height: 56px; margin-top: 26px; padding: 4px 28px; border-radius: 99px; background: #2b1810; color: #fff5e3; font-size: 20px; line-height: 1.2; font-weight: 700; text-decoration: none; -webkit-tap-highlight-color: transparent; }
.backrow:active { background: #5a4238; }
.backrow:focus-visible { outline: 3px solid #2b1810; outline-offset: 4px; }
`;

/** `title`: the tab's. `name`: the site's, over the sentence, where the page has it. `cat`: his picture, on the recipe taken back alone. */
export function lostPage(title: string, sentence: string, { name = "", cat = "", look = AS_BUILT }: { name?: string; cat?: string; look?: Dressed } = {}): string {
  const ground = look.themeKept ? (THEME_COLOURS[look.theme] ?? THEME_COLOURS.gris!).hers : GROUND;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${ground}"><meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>${HEAD_MARK}`
    + `<style>:root { --ground: ${ground}; --type: ${typed(TYPE_SCALE[look.textSize] ?? 1)}; }${scaled(RULES)}</style>${variantStyle(look)}</head>`
    + `<body class="perdue"><main class="page nothing">${cat}${name && `<h1>${esc(name)}</h1>`}<p class="group emptyline">${esc(typo(sentence))}</p><a class="group backrow" href="/">${esc(WORDS["fam.back"])}</a></main></body></html>`;
}
