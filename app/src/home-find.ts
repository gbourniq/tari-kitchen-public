// The search on the readers' home (design/decisions.md, which amends v2.158 A and v2.160 B), the server's part: the box and the
// place of its results, drawn from `HOME_FIND_FROM` published recipes, and the script written into the page
// (page/home-find.mjs). No address of its own, no read of the database: each row carries its ingredients as they are
// published, and readers.ts alone gives them. A home with fewer recipes holds not one letter of this.

import SCRIPT from "./page/home-find.mjs";
import { esc } from "./pages";
import { tie } from "./tie";
import { WORDS } from "./words";

/** From how many published recipes the box is drawn. */
export const HOME_FIND_FROM = 4;

const RUN = `<script>(function(){${SCRIPT.replace(/^export /gm, "")}\nstart();}());</script>`;
const GLASS = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>`;
const CROSS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

/** A sentence as it is drawn: the spaces inside « » never part. */
const said = (id: "fam.find.none" | "fam.find.near" | "fam.find.with" | "fam.find.ideas") => esc(tie(WORDS[id]));

/** The box, under the title, then where the results stand; hidden until the script has run. `lent`: the page holds examples, which the results count apart. */
export function homeFind(lent = false): string {
  return `<div class="hfind" id="hfind" role="search" hidden data-one="${esc(WORDS["fam.find.one"])}" data-many="${esc(WORDS["fam.find.many"])}" data-none="${said("fam.find.none")}" data-near="${said("fam.find.near")}" data-with="${said("fam.find.with")}"${lent ? ` data-ex="${esc(WORDS["ex.count.one"])}" data-exs="${esc(WORDS["ex.count"])}"` : ""}>`
    + `<div class="hfind-box"><label class="hfind-touch">${GLASS}<input id="hfind-word" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="200" aria-label="${esc(WORDS["fam.find.name"])}" placeholder="${esc(WORDS["fam.find.hint"])}"></label>`
    + `<button type="button" id="hfind-clear" aria-label="${esc(WORDS["find.clear"])}" hidden>${CROSS}</button></div>`
    // For a screen reader: one line, always in the page, told a second after the last letter.
    + `<p class="unseen" id="hfind-aloud" role="status"></p></div>`
    + `<div class="hfind-out" id="hfind-out" hidden><p class="hfind-n" id="hfind-n"></p><ul class="group rows" id="hfind-list"></ul>`
    + `<div id="hfind-none" hidden><p class="hfind-said" id="hfind-said"></p><p class="hfind-how" id="hfind-how">${said("fam.find.ideas")}</p><div class="hfind-words" id="hfind-words"></div>`
    + `<button type="button" class="hfind-all" id="hfind-all">${esc(WORDS["fam.back"])}</button></div></div>`
    + RUN;
}
