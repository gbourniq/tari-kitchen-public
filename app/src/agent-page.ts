// Her page about her agent (design/product.md, v2.137): what an agent is, one made-up example, its tools, what she
// decides, who can see what. Her session only, never cached; nothing of hers is on it, nothing is read but the look she
// keeps, nothing written, no model call, no request but its stylesheet and what every page of hers has — « Menu »'s
// script (menu.ts) and the touch's (touch.ts) — without which it is whole; nothing that moves. The order, the example
// and the drawing are the owner's UI/UX expert's. This file is the markup alone: every word is agent-words.ts's.

import { AGENT_TEXT as T, AGENT_TITLE, AGENT_TOOLS } from "./agent-words";
import { AS_BUILT, dressed, groundOf, variantStyle } from "./dress";
import { STYLE_NAME, herBar, siteName } from "./her-page";
import { HEAD_MARK } from "./install";
import type { Drawn } from "./look/settings";
import { menuPanel } from "./menu";
import { esc } from "./pages";
import { tie } from "./tie";
import { TOUCH_TAG } from "./touch";
import { WORDS } from "./words";

const COUNT = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
/** Her words as the page draws them: French spaces tied, a figure never parted from its unit, « ** » the words that stand out. */
const say = (words: string, out = "strong") => esc(tie(words).replace(/(\d) g\b/g, "$1 g")).replace(/\*\*(.+?)\*\*/g, `<${out}>$1</${out}>`);
const p = (...lines: string[]) => lines.map((words) => `<p>${say(words)}</p>`).join("");
const part = (title: string, inside: string, look = "") => `<section${look ? ` class="${look}"` : ""}><h2>${say(title)}</h2>${inside}</section>`;
const says = (words: string) => `<blockquote class="a-says">${p(words)}</blockquote>`;
const side = (s: { title: string; line: string }) => `<div><h3>${say(s.title)}</h3>${p(s.line)}</div>`;
const step = (s: (typeof T.example.steps)[number], i: number) => `<li><span class="a-n" aria-hidden="true">${i + 1}</span><div><h3>${say(s.title)}</h3>${p(s.line)}`
  + (s.answer ? says(s.answer) : "") + (s.after ? p(s.after) : "")
  + (s.recipe ? `<figure><figcaption>${say(s.recipe.title)}</figcaption><p>${say(s.recipe.line, "mark")}</p></figure>` : "") + `</div></li>`;

/** How her site is built, told to whoever wants it (§5, v2.203): the one address outside that her page can hold. */
const SOURCE = "https://github.com/gbourniq/tari-kitchen-public";
const curious = () => part(T.curious.title, p(...T.curious.lines) + `<a class="a-out" target="_blank" rel="noopener noreferrer" href="${SOURCE}">${say(T.curious.link)}</a>`);

/** `source`: whether « Pour les curieux » is drawn, first — the setting `PUBLIC_SOURCE`, read by the router (her.ts). */
export function agentPage(look: Drawn & { css?: string | null } = AS_BUILT, tools = Object.values(AGENT_TOOLS), waiting = 0, source = false): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${say(AGENT_TITLE)}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    // « souhaits » too: her pages that are read, not talked to, share one frame (her-page.ts, `photoPage`).
    + `<body class="${dressed("elle", look)} souhaits agent"><div class="shell">`
    + herBar("", waiting) // « Menu » alone: the page's title is in the page, too long for a bar
    + `<main class="wishes"><h1>${say(AGENT_TITLE)}</h1>${p(T.lead.replace("{head.title}", WORDS["head.title"]))}`
    + (source ? curious() : "")
    + part(T.chatgpt.title, says(T.chatgpt.ask) + `<div class="a-pair">${side(T.chatgpt.there)}${side(T.chatgpt.here)}</div>`)
    + part(T.example.title, `<ol role="list">${T.example.steps.map(step).join("")}</ol>`, "a-box")
    + part(T.tools.replace("{n}", COUNT[tools.length] ?? String(tools.length)), `<dl class="a-lines">${tools.map((t) => `<div><dt>${say(t.title)}</dt><dd>${say(t.line)}</dd></div>`).join("")}</dl>`)
    + part(T.decides.title, p(...T.decides.lines), "a-hers")
    + part(T.sees.title, p(...T.sees.lines))
    + part(T.try.title, `<ul class="a-lines" role="list">${T.try.lines.map((words) => `<li>${say(words)}</li>`).join("")}</ul><a class="btn" href="./">${esc(WORDS["head.title"])}</a>`)
    + `</main></div>${menuPanel(siteName(look), null, "agent", waiting)}</body></html>`;
}
