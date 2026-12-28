// « Quoi de neuf ? », her page (design/decisions.md), in the frame of « Mes souhaits »: one card a day,
// the newest first; in it « Nouveau », « Mieux », « Réparé », each only where it has a line; « Voir » only where there is
// a thing to open. Her session only, never cached; no script but « Menu »'s and the touch's. No word of its own.

import { AS_BUILT, dressed, groundOf, variantStyle } from "./dress";
import { STYLE_NAME, herBar, siteName } from "./her-page";
import { HEAD_MARK } from "./install";
import type { Drawn } from "./look/settings";
import { menuPanel } from "./menu";
import type { Line } from "./news";
import { esc } from "./pages";
import { firstDay, tie } from "./tie";
import { TOUCH_TAG } from "./touch";
import { WORDS } from "./words";

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const KINDS = [["nouveau", "news.new"], ["mieux", "news.better"], ["réparé", "news.mended"]] as const;
const say = (words: string) => esc(tie(words));
const line = (l: Line) => `<p>${say(l.words)}</p>`
  + (l.see ? `<p class="n-see"><a href="${esc(l.see.href)}">${esc(WORDS["news.see"])}<span class="unseen"> : ${say(l.see.heard)}</span></a></p>` : "");

function card(of: string, lines: readonly Line[]): string {
  const kinds = KINDS.map(([kind, id]) => {
    const some = lines.filter((l) => l.kind === kind);
    return some.length ? `<h3>${esc(WORDS[id])}</h3>${some.map(line).join("")}` : "";
  });
  return `<section class="n-day"><h2><time datetime="${esc(of)}">${esc(firstDay(day.format(new Date(`${of}T12:00:00Z`))))}</time></h2>${kinds.join("")}</section>`;
}

/** `lines`: newest day first (news.ts, `newsLines`). */
export function newsPage(lines: readonly Line[], look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  const days = [...new Set(lines.map((l) => l.day))];
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${say(WORDS["news.title"])}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits nouveautes"><div class="shell">`
    + herBar(say(WORDS["news.title"]), waiting)
    + `<main class="wishes">${days.map((d) => card(d, lines.filter((l) => l.day === d))).join("")}</main>`
    + `</div>${menuPanel(siteName(look), null, "news", waiting)}</body></html>`;
}
