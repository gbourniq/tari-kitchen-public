// « Mes vidéos » (design/product.md): her page of short films, in the frame of « Mes souhaits ». Her session only,
// never cached; nothing of hers is on it, nothing written, no model call. A film is one block — its title, the player
// that is the iPhone's own, its length, then all its words, folded. Nothing plays by itself and nothing of a film is
// asked for before her touch. Its script (page/videos.mjs) adds one line when a film does not start, and stops one
// film when another begins; without it the films still play.

import { AS_BUILT, dressed, groundOf, variantStyle } from "./dress";
import { STYLE_NAME, VIDEOS_NAME, herBar, siteName } from "./her-page";
import { HEAD_MARK } from "./install";
import type { Drawn } from "./look/settings";
import { menuPanel } from "./menu";
import { esc } from "./pages";
import { tie } from "./tie";
import { TOUCH_TAG } from "./touch";
import type { Film } from "./videos";
import { WORDS } from "./words";

/** « 45 s », « 1 min 30 », « 2 min ». */
export function lengthOf(seconds: number): string {
  const all = Math.round(seconds), min = Math.floor(all / 60), s = all % 60;
  return min === 0 ? `${s} s` : `${min} min${s ? ` ${String(s).padStart(2, "0")}` : ""}`;
}

/** A film's block, as « Quoi de neuf ? » leads to it (news.ts): by the film's own print, whatever stands above it. */
export const filmAnchor = (f: { sha256: string }): string => `f-${f.sha256.slice(0, 16)}`;

/** From the third block on, the script asks for the picture as the block comes near (`data-poster`). */
const block = (f: Film, i: number) => `<section class="v-film" style="--w: ${f.width}; --h: ${f.height}" id="${filmAnchor(f)}"><h2 id="v-${i + 1}">${esc(tie(f.title))}</h2>`
  + `<video controls playsinline preload="none" width="${f.width}" height="${f.height}" src="video/${f.sha256}.mp4" ${i < 2 ? "" : "data-"}poster="video/${f.sha256}.jpg" aria-labelledby="v-${i + 1}"></video>`
  + `<p class="v-fail" role="status" data-words="${esc(tie(WORDS["videos.fail"]))}"></p><p class="v-long">${lengthOf(f.seconds)}</p>`
  + `<details class="v-words"><summary>${esc(tie(WORDS["videos.words"]))}</summary>${f.words.map((words) => `<p>${esc(tie(words))}</p>`).join("")}</details></section>`;

/** `films`: the newest first (videos.ts, `filmsOf`), never none: with no film there is no page (her.ts). */
export function videosPage(films: readonly Film[], look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${esc(WORDS["videos.title"])}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits videos"><div class="shell">`
    + herBar(esc(WORDS["videos.title"]), waiting)
    + `<main class="wishes">${films.map(block).join("")}</main>`
    + `</div>${menuPanel(siteName(look), null, "videos", waiting)}<script src="page/${VIDEOS_NAME}"></script></body></html>`;
}
