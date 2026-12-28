// Her demo kitchen's marks (design/decisions.md): what tells the demo — the test copy, once
// its one setting is on — from her real kitchen, so that a real recipe is never told to the demo. ONE setting drives
// every one of them, `DEMO`, exactly "oui"; where it is absent, as on live, nothing of this file runs and the router
// hands back every page exactly as it was built (test/demo.test.ts holds the pages byte for byte;
// test-node/shape.test.ts holds live's configuration without the setting).
//
// The marks are ADDED to a finished page, by the router, each inside one marked block — `<!--demo-->` to
// `<!--/demo-->` — in a style and a script that are the demo's alone. No stylesheet, no script and no page builder of
// the site changes for them: take the blocks out and the page is the one live would serve. And they hold whatever
// look she keeps there: they are drawn after the look, from the setting.
//   · its name « Démo » and its icons — live's cat on the site's light grey (scripts/kit-icons.mjs, ./icons.ts);
//   · a band at the top of every page, a row of its own above the top bar — words only, no link: each copy has its own
//     icon on a Home Screen;
//   · « Crédits photos », a page at /credits from ./credits.json, linked from the foot of the readers' pages;
//   · a second fixed line under a reply whose turn noted a wish or a message for him — the server says which replies;
//   · her empty box's hint: the one mark still in view once the phone's keyboard has pushed the band away.
// Everything else looks as live does: every page wears the kept
// look's own ground, the manifest live's colours, and no line stands above her box.
// NOT dressed: the small picture of her site in a look's card, and the pages under his key that a
// release's pictures are taken of — they show the site a look would draw, with no band (src/index.ts decides which).
// No word here is this file's own: the phrases are words.ts's `demo.*` rows, the credits' lines the keeper's.

import { scaled } from "../dress";
import { type Dressed, BACK_ARROW, sitePage } from "../readers";
import DEMO_JS from "../page/demo.mjs";
import { esc } from "../pages";
import { WORDS } from "../words";
import CREDITS from "./credits.json";
import { DEMO_ICONS } from "./icons";
import { isDemo } from "./setting";

export { isDemo };

/** The name under the icon and in the manifest: « Démo » on the demo — and on any other copy nothing, so that the
 * copy's own name is drawn exactly as it was. */
export const nameOf = (env: object): string | undefined => (isDemo(env) ? WORDS["demo.name"] : undefined);

/** The demo's yellow: the band, and nothing else. */
export const STRONG = "#f5c518";
/** The look's ink and its muted ink, on the band and under a reply. */
const INK = "#17181a", MUTED = "#45484e";

export const CREDITS_PATH = "/credits";

// --- the style, after the look's own

/**
 * The demo's rules, in a page's head AFTER the look's stylesheet and its variant: the band, and the room it takes —
 * what sticks to the top of a page sticks under it, and her section's frame is the screen less the band — then the
 * quiet line and the credits. No rule here sets a page's ground: it is the kept look's, as on live.
 */
const CSS = `
.demo-band {
  position: sticky; top: 0; z-index: 6; box-sizing: border-box;
  display: flex; align-items: center; justify-content: center; min-height: calc(44px + env(safe-area-inset-top));
  padding: calc(env(safe-area-inset-top) + 8px) max(16px, env(safe-area-inset-right)) 8px max(16px, env(safe-area-inset-left));
  background: ${STRONG}; color: ${INK}; border-bottom: 1px solid rgb(0 0 0 / .2);
  font: 600 calc(17px * var(--type, 1))/1.3 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  text-align: center; text-wrap: balance;
}
/* the band carries the top of the screen: what stands under it does not count the safe area a second time */
html:root { --safe-top: 0px; }
.bar { top: var(--demo-band, 0px); padding-top: 0; }
.home .page { margin-top: calc(0px - env(safe-area-inset-top)); }
.home .page:has(> .cat) { margin-top: 0; } /* the home's band has no padding to give the strip back */
.page.nothing { padding-top: 0; }
@media (min-width: 1100px) {
  .home .cat > .ghead { top: calc(20px + var(--demo-band, 0px)); }
  .recipe .col-a > .lines.fits { top: calc(67px + var(--demo-band, 0px)); }
}
/* her section: the band, then her frame in what is left of the screen — the box stays where it was, at the bottom */
body.elle:not(.souhaits) { display: flex; flex-direction: column; }
body.elle:not(.souhaits) > .demo-band { position: static; flex: none; }
body.elle:not(.souhaits) > .shell { flex: 1 1 auto; min-height: 0; height: auto; width: 100%; }
.hbar .todo-open > .group { max-height: max(122px, calc(100dvh - var(--kb, 0px) - 300px - var(--demo-band, 0px))); }
.kb .hbar .todo-open > .group { max-height: max(122px, calc(100dvh - var(--kb, 0px) - 300px - var(--demo-band, 0px))) !important; }
/* the line under a reply whose turn noted a wish or a message for him: quiet, the look's smallest size */
.flow > li:is(.chat, .w-ask) > .demo-stays { margin: 0; color: ${MUTED}; font-size: calc(17px * var(--type, 1)); line-height: 1.4; }
/* the credits: a line a photo, read as one sentence — its two links in the line, each 48 px of touch by its own
   padding; the way to them at the foot of the readers' pages */
.demo-credits { margin-top: 24px; }
.demo-credits a { padding: 14px 0; }
.demo-credits a + a { white-space: nowrap; }   /* a licence's name is never cut in two */
.demo-foot { max-width: 720px; margin: 0 auto; padding: 0 var(--right) calc(32px + env(safe-area-inset-bottom)) var(--left); text-align: center; }
.legal ~ .demo-foot { max-width: none; background: var(--foot); color: var(--foot-ink); }   /* one strip with the legal line over it (v2.184) */
.legal:has(~ .demo-foot) { padding-bottom: 0; }
.demo-foot > a { display: inline-flex; align-items: center; min-height: 48px; font-size: calc(18px * var(--type, 1)); }
.page:has(+ .demo-foot), .page:has(+ script + .demo-foot) { padding-bottom: 16px; }
`;
/** Dressed by the site's own `scaled`: the demo's words follow the one number under every size of type. */
export const STYLE = `<style id="demo">${scaled(CSS)}</style>`;

// --- what is added, each in a marked block

/** A mark's block: what a reader — or a test — takes out to find the page as live would serve it. */
export const block = (inner: string): string => `<!--demo-->${inner}<!--/demo-->`;
/** Every marked block of a page. */
export const BLOCKS = /<!--demo-->[\s\S]*?<!--\/demo-->/g;

/** The band: its one phrase — words only, nothing to touch. */
export const BAND = `<div class="demo-band" id="demo-band" role="note">${esc(WORDS["demo.band"])}</div>`;

/** At the foot of the home, a recipe and the page for an address that leads nowhere: the way to the photos' authors. */
export const FOOT = `<footer class="demo-foot"><a href="${CREDITS_PATH}">${esc(WORDS["demo.credits"])}</a></footer>`;

/** The second fixed line, held in her page for the demo's script to draw under the replies the server names. */
export const STAYS = `<template id="demo-stays"><p class="demo-stays">${esc(WORDS["demo.stays"])}</p></template>`;

/**
 * Her empty box's hint on the demo: with a real keyboard open the band has left the screen, so the
 * box itself says where she is about to speak. It changes the one word her page's script draws, before that script
 * runs (a module waits for the page's end); the correction's hint, the listening and all the rest keep their own.
 */
export const HINT = `<script id="demo-hint">W.hint=${JSON.stringify(WORDS["demo.hint"]).replace(/</g, "\\u003c")};`
  + `(function(t){t.placeholder=W.hint;t.setAttribute("aria-label",W.hint);})(document.getElementById("text"));</script>`;

/** The demo's own script (src/page/demo.mjs), inlined as it is. */
export const SCRIPT = `<script id="demo-js">${DEMO_JS}</script>`;

/**
 * A finished page of the site, with the demo's marks added, each in its block. `path` says which page it is: her
 * section's own page takes the second fixed line; the home, a recipe and the page for an address that leads nowhere
 * take the way to the credits; the code's screen, her wishes and the credits' own page take the band alone.
 */
export function dressed(html: string, path: string): string {
  const hers = path.startsWith("/cuisine"), kitchen = path === "/cuisine/";
  const foot = owesCredits() && !hers && path !== "/porte" && path !== CREDITS_PATH ? FOOT : "";
  const end = html.lastIndexOf("</body>");
  if (end < 0) return html;
  return (html.slice(0, end) + block(foot + (kitchen ? HINT + STAYS : "") + SCRIPT) + html.slice(end))
    .replace("</head>", () => `${block(STYLE)}</head>`)
    .replace(/<body[^>]*>/, (open) => `${open}${block(BAND)}`);
}

/**
 * The replies under which the second line is drawn: for each turn that noted a wish or a message for him, its last
 * line from the chat. A wish noted by a touch on its card has the line under that card, where the demo's script
 * puts it; noted by a yes she said, under the reply that answers her. Not a turn that noted a `problème`, whatever else it noted: that one is told to him from the
 * demo too (him.ts), so « ta demande reste ici » would be false under it. A read, asked by the demo's script alone
 * (`GET /cuisine/api/demo`).
 */
export async function staysUnder(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare(`SELECT m.id FROM message m WHERE m.who = 'chat'
    AND m.turn_id IN (SELECT w.turn_id FROM wish w WHERE w.turn_id IS NOT NULL AND w.id NOT IN (SELECT p.card_id FROM event p WHERE p.kind = 'souhait proposé')
      UNION SELECT a.turn_id FROM event a WHERE a.kind = 'souhait répondu' AND json_extract(a.data, '$.answer') = 'oui' AND json_extract(a.data, '$.said'))
    AND m.turn_id NOT IN (SELECT p.turn_id FROM wish p WHERE p.turn_id IS NOT NULL AND p.kind = 'problème')
    AND m.rowid = (SELECT max(x.rowid) FROM message x WHERE x.turn_id = m.turn_id AND x.who = 'chat')
    ORDER BY m.rowid`).all<{ id: string }>();
  return results.map((r) => r.id);
}

// --- the icon's plumbing

/** An icon of the demo (./icons.ts), or nothing there. */
export function icon(path: string): Response | null {
  const b64 = Object.hasOwn(DEMO_ICONS, path) ? DEMO_ICONS[path] : undefined;
  if (!b64) return null;
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { "content-type": path.endsWith(".ico") ? "image/x-icon" : "image/png", "cache-control": "public, max-age=3600" } });
}

// --- « Crédits photos »

type Credit = { file: string; line: string; page: string; licence: string; licence_url: string };
/** The file lists ONLY the photos whose licence requires a name, while they are still
 * shown; it shrinks to none as they are replaced by generated ones. With no line there is no page and no link.
 */
export const CREDIT_LINES: readonly Credit[] = CREDITS;
/** Whether the demo owes anyone a credit: the link at the foot and the page exist only then. */
export const owesCredits = (): boolean => CREDIT_LINES.length > 0;

/**
 * One photo's credit: the keeper's own line, letter for letter, with its two links — the words up to the licence's
 * name lead to the photo's own page, the licence's name to the licence's address. No word is added.
 */
function creditLine(c: Credit): string {
  const at = c.line.lastIndexOf(c.licence);
  if (at < 0) return `<li><a href="${esc(c.page)}">${esc(c.line)}</a></li>`;
  const [before, after] = [c.line.slice(0, at), c.line.slice(at + c.licence.length)];
  // The comma and the space before the licence's name stay outside the first link.
  const words = before.replace(/[\s,]+$/, ""), between = before.slice(words.length);
  return `<li><a href="${esc(c.page)}">${esc(words)}</a>${esc(between)}<a href="${esc(c.licence_url)}">${esc(c.licence)}</a>${esc(after)}</li>`;
}

/** « Crédits photos »: the page's title, a line a real photo, the way back — in the site's look, as any page of it. */
export function creditsPage(look: Dressed): string {
  const back = `<a class="back" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a>`;
  return sitePage(WORDS["demo.credits"], "recipe",
    `<header class="bar"><div class="bar-in">${back}</div></header><main class="page"><h1 class="large">${esc(WORDS["demo.credits"])}</h1>`
    + `<ul class="group lines demo-credits">${CREDIT_LINES.map(creditLine).join("")}</ul>`
    + `<a class="group backrow" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a></main>`, look);
}
