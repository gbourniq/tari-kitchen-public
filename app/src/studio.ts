// « Tari Studio » (design/decisions.md, then v2.185 C): four short lines, then one card at a time. It
// is drawn where her pages wear the living dress (comptoir.ts); everywhere else the page of three steps stands as it is
// (her-page.ts, `photoPage`). The same text, script and way out; nothing of hers is on it, nothing is read or written.
// As served, which is what a page without its script shows: the four steps, then the two cards one under the other,
// nothing lit, « C'est copié. » and the buttons that need the script hidden. With it, page/photo.mjs puts the cards
// away until « Copier », then gives the steps' place to the first, and once she has touched « Ouvrir ChatGPT » to the
// second, which she finds on coming back. Nothing is stored: the page loaded again begins again.

import { AS_BUILT, dressed, groundOf, variantStyle } from "./dress";
import { STYLE_NAME, herBar, photoText, siteName } from "./her-page";
import { HEAD_MARK } from "./install";
import type { Drawn } from "./look/settings";
import { menuPanel } from "./menu";
import { esc } from "./pages";
import { tie } from "./tie";
import { TOUCH_TAG } from "./touch";
import { WORDS } from "./words";

/** `files`: the stamped names of the page's own three, which comptoir.ts serves. */
export function studioPage(files: { script: string; before: string; after: string }, look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  const own = (id: keyof typeof WORDS) => esc(tie(WORDS[id])), lines = (id: keyof typeof WORDS) => WORDS[id].split("¶").map((line) => esc(tie(line)));
  // Its word is under each picture and is its `alt`: a screen reader is given it once.
  const picture = (file: string, id: "belle.before" | "belle.after") => `<figure><img src="page/${file}" alt="${own(id)}" width="560" height="420"><figcaption aria-hidden="true">${own(id)}</figcaption></figure>`;
  // « C'est copié. » is said only once the phone has said yes: a sentence of its own, hidden until then.
  const now = WORDS["belle.now"], cut = now.indexOf(". ") + 2;
  const again = `<button type="button" class="b-again" hidden>${own("belle.again")}</button>`;
  const back = (more = "") => `<a class="btn" ${more}href="./">${esc(tie(WORDS["belle.back"].replace("{fam.mine}", WORDS["fam.mine"])))}</a>`;
  const out = (more = "") => `<a class="btn" ${more}href="https://chatgpt.com/#native" target="_blank" rel="noopener noreferrer">${own("belle.open")}</a>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${own("belle.title")}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits belle"><div class="shell">`
    + herBar(own("belle.title"), waiting)
    + `<main class="wishes"><div id="avant"><p class="b-lead">${own("belle.lead")}</p>`
    + `<div class="b-two">${picture(files.before, "belle.before")}${picture(files.after, "belle.after")}</div><ol class="b-steps">`
    + `<li><p>${own("belle.take")}</p>`
    + `<details class="b-tips"><summary><span class="b-i" aria-hidden="true">i</span><span>${own("belle.tips.title")}</span></summary><ul>${lines("belle.tips").map((line) => `<li>${line}</li>`).join("")}</ul></details></li>`
    + `<li><p>${own("belle.one")}</p><p id="a-la-main" hidden>${own("belle.hand")}</p><p class="b-ask" id="demande">${esc(photoText())}</p>`
    + `<button type="button" class="btn" id="copier" data-copied="${own("belle.copied")}" hidden>${own("belle.copy")}</button><p class="unseen" id="copie-dit" role="status"></p></li>`
    + `<li><p>${own("belle.there")}</p></li><li><p>${own("belle.bring")}</p></li></ol></div>`
    + `<section class="b-card" id="maintenant"><h2 id="dit" tabindex="-1"><span id="fait" hidden>${esc(tie(now.slice(0, cut)))}</span>${esc(tie(now.slice(cut)))}</h2>`
    + `<ol class="b-do">${lines("belle.do").map((line) => `<li>${line}</li>`).join("")}</ol>`
    + `<p class="b-return">${own("belle.return")}</p>${out('id="chatgpt" ')}${again}</section>` // the way back, read before she leaves: nothing of ours is in sight there
    + `<section class="b-card" id="apres"><h2 id="puis" tabindex="-1">${own("belle.three")}</h2>${back('id="retour" ')}${out()}${again}</section>`
    + lines("belle.notes").map((line) => `<p class="b-note">${line}</p>`).join("")
    + `</main></div>${menuPanel(siteName(look), null, "studio", waiting)}<script src="page/${files.script}"></script></body></html>`;
}
