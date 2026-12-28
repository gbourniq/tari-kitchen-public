// « Menu » (design/product.md, v2.145): the link at the top left of every page of hers, the panel it opens and the rows
// behind it, drawn once for all of them. A module of its own because the readers' pages show it too on her signed-in
// phone, and must never import her section's page (test-node/shape.test.ts walks their imports): it holds no data and
// reads nothing. Every link is absolute: the same row is right from any page.

import { AGENT_PATH, AGENT_TITLE } from "./agent-words";
import { scaled } from "./dress";
import MENU_CSS from "./page/menu.css";
import MENU from "./page/menu.mjs";
import { esc } from "./pages";
import { tie } from "./tie";
import { WORDS } from "./words";

/** The bar's, the panel's and the rows' styles: her stylesheet takes them in. */
export { MENU_CSS };
/** The script's name changes with its text, so a browser may keep the file for good; her-page.ts serves it (`pageFile`). */
export const MENU_NAME = `menu-${[...MENU].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.mjs`;
export const MENU_SCRIPT = MENU;

/** The page she is on, as the panel marks it; null where no row is that page (a recipe, the page of the rows itself). */
export type Here = "chat" | "site" | "studio" | "wishes" | "memories" | "news" | "videos" | "agent" | null;

const glyph = (inside: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`;
/** The microphone, in her box and beside the row of her chat. */
export const MIC_GLYPH = glyph(`<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>`);

/** « À compléter », without the number `head.todo` carries: that one is drawn in its disc. */
const TODO = esc(WORDS["head.todo"].split(" · ")[0]!);

/**
 * « Menu », the first thing of the bar: a real link to the page of the rows; page/menu.mjs opens the panel instead.
 * `waiting` (design/product.md): how many recipes are on « À compléter », in a disc after the word; at none, nothing.
 * Written by the server, so that what stands beside it never moves; page/menu.mjs writes the very same when it changes.
 * With nothing waiting, the place of the dot of « Quoi de neuf ? »: « Menu » never carries two marks.
 */
export const menuLink = (waiting = 0) => `<a class="menu" id="menu" href="/cuisine/menu" aria-haspopup="dialog">${glyph(`<path d="M3 6h18M3 12h13M3 18h18"/>`)}${esc(WORDS["head.menu"])}`
  + (waiting > 0 ? `<span class="waits"><span class="unseen"> · ${TODO} · </span><span class="wait-n">${waiting}</span></span>` : NEWS_MARK) + `</a>`;

/**
 * « Quoi de neuf ? » (design/decisions.md), and its dot while a line is unread on this phone. Whether it
 * is takes the sign-in and the films' list, which no page builder holds: the rows and « Menu » carry this mark, and the
 * router puts the dot in its place, or nothing (src/index.ts), as it does the row of « Mes vidéos ».
 */
export const NEWS_PATH = "nouveautes", NEWS_MARK = "<!--neuf-->";
const NEWS_DOT = `<span class="neuf"><span class="unseen"> · ${esc(WORDS["news.new"])}</span></span>`;
export const withNewsDot = (page: string, unread: boolean): string => page.replaceAll(NEWS_MARK, unread ? NEWS_DOT : "");

/**
 * « Mes vidéos » (design/product.md): its row is there only where there is a film, and which films a copy has is asked
 * of its settings, which no page builder holds. So the rows carry this mark, as a page's head carries install.ts's, and
 * the router puts the row in its place, or nothing (src/index.ts): with no film, a page is what it was, to the letter.
 * `dress`: what the demo puts round a row that is its own alone.
 */
export const VIDEOS_MARK = "<!--videos-->", VIDEOS_PATH = "/cuisine/videos";
export const withVideosRow = (page: string, films: boolean, path: string, dress = (row: string) => row): string => page.replace(VIDEOS_MARK, films
  ? dress(`<li>${glyph(`<circle cx="12" cy="12" r="9.5"/><path d="M10 8.5v7l6-3.5Z"/>`)}<a href="${VIDEOS_PATH}"${path === VIDEOS_PATH ? ` aria-current="page"` : ""}>${esc(WORDS["videos.title"])}</a></li>`) : "");

/**
 * The rows: one list, drawn by the panel over the page and by the page of the same rows, so that the one can take the
 * other's place. A row is its icon, then its link. `site` and `wishes` are the two links the chat's script asks for by
 * their id: they are here whatever shows them. The icon stands beside the link, never inside: the script rewrites
 * everything inside `wishes` at each read of her thread.
 * `site`: her site's title, as it is drawn. `wishes`: how many she has made, or null where a script writes the count.
 * `waiting`: how many recipes are on « À compléter ». Its row is the first, its disc in the place of an icon, and is
 * there hidden when nothing waits: the script needs it. It leads to her chat, whose script opens the list at that mark.
 * Her memories' row is on every page, with no number: bare, it is the same with no memory and with ten.
 */
export function menuRows(site: string, wishes: number | null, here: Here = null, waiting = 0): string {
  const at = (row: Here) => (row === here ? ` aria-current="page"` : "");
  const count = wishes ? `<span>${esc(WORDS["wishes.title"])}</span><span class="unseen"> · </span><span class="todo-n">${wishes}</span>` : "";
  const rows = [
    `${MIC_GLYPH}<a href="/cuisine/"${at("chat")}>${esc(WORDS["fam.mine"])}</a>`,
    `${glyph(`<path d="M3 10 12 3l9 7"/><path d="M5 9v12h5v-7h4v7h5V9"/>`)}<a id="site" href="/"${at("site")}>${esc(WORDS["head.site"])}<small>${esc(site)}</small></a>`,
    `${glyph(`<path d="M14 6H9L7 9H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-8"/><circle cx="12" cy="15" r="3.5"/><path d="M19 2v6M16 5h6"/>`)}`
      + `<a id="belle-photo" href="/cuisine/belle-photo"${at("studio")}>${esc(WORDS["belle.title"])}<small>${esc(WORDS["belle.what"])}</small></a>`,
    `${glyph(`<path d="M12 21 4 13C-2 7 6 0 12 6c6-6 14 1 8 7Z"/>`)}<a id="wishes" href="/cuisine/souhaits"${at("wishes")}${wishes ? "" : " hidden"}>${count}</a>`,
    `${glyph(`<path d="M7 3h10v18l-5-4-5 4Z"/>`)}<a href="/cuisine/souvenirs"${at("memories")}>${esc(WORDS["memories.title"])}</a>`,
    `${glyph(`<circle cx="12" cy="12" r="9.5"/><path d="M12 8v8M8 12h8"/>`)}<a href="/cuisine/${NEWS_PATH}"${at("news")}>${esc(tie(WORDS["news.title"]))}${NEWS_MARK}</a>`,
  ];
  // How her agent works (design/product.md): the last row, the page's own title and nothing under it.
  const agent = `${glyph(`<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 2.8Q12 12.3 12 14"/><path d="M12 17v.1"/>`)}<a href="/cuisine/${AGENT_PATH}"${at("agent")}>${esc(tie(AGENT_TITLE))}</a>`;
  const first = `<li class="row-waits"><a id="todo-row" href="/cuisine/#a-completer"${waiting > 0 ? "" : " hidden"}><span>${TODO}</span><span class="unseen"> · </span><span class="wait-n">${waiting > 0 ? waiting : ""}</span></a></li>`;
  return `<ul class="rows-menu">${first}${rows.map((row) => `<li>${row}</li>`).join("")}${VIDEOS_MARK}<li>${agent}</li></ul>`;
}

/**
 * The panel, closed, and its script: at the end of a page, after everything it shows. Without the script « Menu »
 * leads to the page of the rows. `files`: where the script is asked from — beside her own pages, whose preview under
 * his key stands at another address (apercu.ts), and by its full address from a page of the readers'.
 */
export function menuPanel(site: string, wishes: number | null, here: Here, waiting = 0, files = "page/"): string {
  return `<dialog class="panel" id="panel" aria-labelledby="panel-title"><div class="panel-in"><div class="panel-top"><h2 id="panel-title">${esc(WORDS["head.menu"])}</h2>`
    + `<button type="button" id="panel-close">${esc(WORDS["todo.close"])}</button></div>${menuRows(site, wishes, here, waiting)}</div></dialog>`
    + `<script src="${files}${MENU_NAME}"></script>`; // the panel, and in her chat the touch on her box that closes « À compléter »: to give up the panel, take out its part of menu.mjs, not this line
}

/**
 * The same styles for a page of the readers' on her signed-in phone, written in the page: the site's own stylesheet
 * keeps its words and its address, so a visitor's page does not change by a letter. Then what the bar asks of those two
 * pages: a full ground, no line under it on the home, the safe area counted once, and what a wide window holds in
 * place on the home goes lower by the bar's height. (A recipe's list, held 67 px from the top, clears the bar's 61.)
 */
const ON_HER_SITE = `
.bar > .hbar { --safe-top: 0px; }
.home > .bar { border-bottom: 0; background: var(--bg); -webkit-backdrop-filter: none; backdrop-filter: none; }
.home > .bar > .bar-in { max-width: 1160px; }
.home > .bar + .page.page.page { margin-top: 0; padding-top: 4px; }
.recipe > .bar > .on-recipe.on-recipe { flex-wrap: nowrap; }
.on-recipe > .menu { align-self: flex-start; } /* in its place even when the words beside it take two lines */
.on-recipe > .back { flex: 0 1 auto; min-width: 0; line-height: 1.2; }
:is(.rows-menu, .menu) .unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: pre; } /* as in her kitchen's sheet: the dot of « Mes souhaits · 3 » is for a screen reader */
.emptyline + .btn { display: flex; width: fit-content; margin: 22px auto 0; border-radius: 28px; } /* under the middle of the words that name it, round as what is touched is */
@media (min-width: 1100px) {
  .home > .bar + .page .cat > .ghead { top: calc(80px + env(safe-area-inset-top)); }
  .home:has(> .demo-band) > .bar + .page .cat > .ghead { top: calc(80px + var(--demo-band, 0px)); }
}
`;
export const MENU_STYLE = `<style id="menu-style">${scaled(`${MENU_CSS}\n${ON_HER_SITE}`)}</style>`;
