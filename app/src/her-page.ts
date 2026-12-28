// Her section's page (design/architecture.md §3, §4, §6; design/look.md, « Grand, as chosen »): the frame — the bar, the
// thread's place, the box — is in the HTML, never blank; everything that moves is the page's own script, a file of
// its own (page/cuisine.mjs, with page/voice.mjs), imported here as text by one rule of app/wrangler.jsonc and served
// as it is: no bundler, no build step. Its stylesheet is hers alone (page/cuisine.css). Every word she reads is
// design/conversation.md §7's; the welcome's line for a phone with a microphone is its second wording (words.ts).

import { INVISIBLE } from "./invisible";
import { AS_BUILT, SETTINGS_CSS, dressed, groundOf, scaled, variantStyle } from "./dress";
import { BACK_ARROW, typo } from "./readers";
import type { Drawn } from "./look/settings";
import { HEAD_MARK, mascotPath } from "./install";
import { MENU_CSS, MENU_NAME, MENU_SCRIPT, MIC_GLYPH, menuLink, menuPanel, menuRows } from "./menu";
import CUISINE from "./page/cuisine.css";
import SCRIPT from "./page/cuisine.mjs";
import FIND_CSS from "./page/find.css";
import FIND from "./page/find.mjs";
import STUDIO from "./page/photo.mjs";
import VIDEOS from "./page/videos.mjs";
import VOICE from "./page/voice.mjs";
import { esc } from "./pages";
import { firstDay, tie } from "./tie";
import { TOUCH_CSS, TOUCH_TAG } from "./touch";
import { BELLE_THREE_BEFORE, TODO_LEFT_MANY, TODO_MISSING, WELCOME_WITH_MIC, WORDS } from "./words";
import type { HerWish, WishTag } from "./wishes";

/**
 * A message's text, at most: the thread sends the last 30 messages and the
 * reservation counts a token a byte, so one unbounded message could exhaust the day's cap. The server refuses more;
 * she is never refused for length, since her page sends a longer text as several messages in a row.
 */
export const MAX_MESSAGE_CHARS = 20_000;

/** A name that changes with the text, so a browser may keep the file for good. */
export const named = (name: string, text: string, ext: string) =>
  `${name}-${[...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.${ext}`;
/** Her stylesheet, « Menu »'s, the search's, the settings' few rules, then the touch (touch.css, last), every size of type following the look's text size (dress.ts). */
const STYLE = scaled(`${CUISINE}\n${MENU_CSS}\n${FIND_CSS}\n${SETTINGS_CSS}\n${TOUCH_CSS}`);
export const STYLE_NAME = named("cuisine", STYLE, "css");
// The script's three files share one name's stamp: cuisine.mjs imports « ./voice.mjs » and « ./find.mjs », rewritten here to their stamped names.
const VOICE_NAME = named("voice", VOICE, "mjs");
const FIND_NAME = named("find", FIND, "mjs");
const stamped = (script: string) => script.replace(`from "./voice.mjs"`, `from "./${VOICE_NAME}"`).replace(`from "./find.mjs"`, `from "./${FIND_NAME}"`);
/** The lines only the living dress needs begin with their mark, and are taken out of the file every other copy serves: it is the one of before, to the byte. */
export const before = (script: string) => script.replace(/^[ \t]*\/\*comptoir\*\/.*\n/gm, "");
const PAGE_SCRIPT = stamped(before(SCRIPT)), PHOTO = before(STUDIO);
/** The same script with those lines, for comptoir.ts alone. */
export const WHOLE_SCRIPT = stamped(SCRIPT);
export const SCRIPT_NAME = named("cuisine", PAGE_SCRIPT, "mjs");
const PHOTO_NAME = named("photo", PHOTO, "mjs");
export const VIDEOS_NAME = named("videos", VIDEOS, "mjs");

/** Her pages' own files, under /cuisine/page/<name>: the stylesheet, the script's three modules, the photo page's script, the films', « Menu »'s. */
export function pageFile(name: string): Response | null {
  const kept = { "cache-control": "private, max-age=31536000, immutable" };
  if (name === STYLE_NAME) return new Response(STYLE, { headers: { "content-type": "text/css; charset=utf-8", ...kept } });
  if (name === SCRIPT_NAME) return new Response(PAGE_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  if (name === VOICE_NAME) return new Response(VOICE, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  if (name === FIND_NAME) return new Response(FIND, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  if (name === PHOTO_NAME) return new Response(PHOTO, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  if (name === VIDEOS_NAME) return new Response(VIDEOS, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  if (name === MENU_NAME) return new Response(MENU_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", ...kept } });
  return null;
}

const PHOTO_GLYPH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2l1.6-2.2h5.8L16.5 6h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="12.8" r="3.8"/></svg>`;
const ARROW_GLYPH = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>`;
/** Search's two drawings, the outside expert's own: no agent draws them again. */
const FIND_GLYPH = `<svg class="find-glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>`;
const CROSS_GLYPH = `<svg class="find-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>`;
/** The search's screen, empty: a cover over the thread and the box, its rows drawn by page/find.mjs, its look in page/find.css. */
const findScreen = () => `<section class="find" id="find" aria-label="${esc(WORDS["find.name"])}" hidden><div class="find-top"><form class="find-box" role="search">${FIND_GLYPH}`
  + `<input class="find-field" id="find-word" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="200" aria-label="${esc(WORDS["find.hint"])}" placeholder="${esc(WORDS["find.hint"])}">`
  + `<button type="button" id="find-clear" aria-label="${esc(WORDS["find.clear"])}" hidden>${CROSS_GLYPH}</button></form><p class="find-wait" id="find-wait"></p></div>`
  + `<div class="find-out" id="find-out"></div><p class="unseen" id="find-said" role="status"></p></section>`;
/** Her site's title as « Menu » writes it, under « Voir mon site ». */
export const siteName = (look: Drawn) => typo(look.title ?? WORDS["fam.title"]);
/** The bar of her pages that are read, not talked to: « Menu », and the page's title where it is short enough to stand there. */
export const herBar = (title: string, waiting: number) => `<header class="ehead"><div class="ebar hbar">${menuLink(waiting)}${title ? `<h1>${title}</h1>` : ""}</div></header>`;

/** « Menu » as a page of its own: where the link leads when the panel does not open. It is the menu: no link to it, no script; her wishes counted by the server. */
export function menuPage(wishes: number, look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${esc(WORDS["head.menu"])}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits"><div class="shell">`
    + `<header class="ehead"><div class="ebar hbar"><h1>${esc(WORDS["head.menu"])}</h1></div></header>`
    + `<main class="wishes">${menuRows(siteName(look), wishes, null, waiting)}</main></div></body></html>`;
}

/** The three dots she knows, in her chat's place from the page's first drawing until her thread is
 * in it: the styles alone take them away (page/cuisine.css, `.opening`). Outside the thread, which stays empty until its first read.
 */
const OPENING = `<p class="them waiting opening" aria-hidden="true"><span class="pill"><i></i><i></i><i></i></span></p>`;

/** The words her page's script shows: copied here by id, never written in the script. */
const PAGE_WORDS = {
  // The welcome's third line has two wordings; the page draws the one its own microphone test gives.
  welcomeMic: WELCOME_WITH_MIC, welcomeKeys: WORDS["welcome.3"],
  photo: WORDS["box.photo"], hint: WORDS["box.hint"], hintOne: WORDS["box.hint"], hintFix: WORDS["box.hint.fix"], retry: WORDS["btn.retry"], unsent: WORDS["msg.unsent"],
  offline: WORDS["err.offline"], offlineOpen: WORDS["err.offline.open"], offlinePhoto: WORDS["err.offline.photo"], photoStuck: WORDS["photo.stuck"], photoLost: WORDS["photo.lost"], refused: WORDS["err.refused"], photoKind: WORDS["err.photo.kind"], photoKinds: WORDS["err.photo.kinds"],
  photoMax: WORDS["photo.max"], photoRemove: WORDS["photo.remove"], photoSending: WORDS["photo.sending"],
  photoOut: WORDS["photo.out"], photoGone: WORDS["photo.gone"], photoBack: WORDS["photo.back"], photoAgain: WORDS["photo.again"],
  wait: WORDS.wait, waitPhoto: WORDS["wait.photo"], waitPhotos: WORDS["wait.photos"], waitLong: WORDS["wait.long"],
  mic: WORDS["box.mic"], stop: WORDS["box.stop"], listening: WORDS["box.listening"], micError: WORDS["err.mic"],
  gaps: Object.fromEntries(Object.entries(WORDS).filter(([id]) => id.startsWith("gap."))),
  wishAsk: WORDS["wish.ask"], wishYes: WORDS["btn.wish"], wishNoted: WORDS["wish.noted"], wishNo: WORDS["wish.no"], wishReplaced: WORDS["wish.replaced"], wishFix: WORDS["wish.fix"],
  lookCard: WORDS["card.wish"], offerCard: WORDS["card.offer"], keep: WORDS["btn.keep"], noThanks: WORDS["btn.nothanks"], lookKept: WORDS["look.kept"], lookPutBack: WORDS["wishes.undone"], lookDeclined: WORDS["look.declined"],
  avisUp: WORDS["avis.up"], avisDown: WORDS["avis.down"], avisThanks: WORDS["avis.thanks"], avisRemoved: WORDS["avis.removed"], avisFailed: WORDS["avis.failed"], avisAsk: WORDS["avis.ask"],
  avisRows: { said: WORDS["avis.said"], quantity: WORDS["avis.quantity"], missing: WORDS["avis.missing"], unclear: WORDS["avis.unclear"], other: WORDS["avis.other"] },
  cardDraft: WORDS["card.draft"], cardLive: WORDS["card.live"], cardChanged: WORDS["card.changed"], cardOld: WORDS["card.old"], cardAside: WORDS["card.aside"], draftFoot: WORDS["state.draft.foot"], todoChanged: WORDS["todo.changed"], photoFull: WORDS["photo.full"],
  invisible: INVISIBLE, waitWords: WORDS["wait.words"], tapFailed: WORDS["err.tap"], recipeSee: WORDS["recipe.see"],
  // The lines of her side's small gains.
  ready: WORDS["box.ready"], readyLong: WORDS["box.ready.long"], waitKept: WORDS["wait.kept"], waitKepts: WORDS["wait.kepts"], doubtSay: WORDS["doubt.say"], doubtAny: WORDS["doubt.say.any"], doubtStep: WORDS["doubt.say.step"], noNetwork: WORDS["door.offline"], photoComing: WORDS["photo.coming"], photosComing: WORDS["photos.coming"], siteFault: WORDS["readers.fault"],
  takeoff: WORDS["btn.takeoff"], lookUndo: WORDS["look.undo"], photoPublic: WORDS["card.photo.public"],
  memory: WORDS["card.memories.one"], memories: WORDS["card.memories"], memoryPublic: WORDS["card.memory.public"],
  // The card (A.1), by its parts.
  cardRecipe: WORDS["card.recipe"], photoDish: WORDS["card.photo.dish"], photoPaper: WORDS["card.photo.paper"], category: WORDS["card.category"],
  serves: WORDS["card.serves"], servesOne: WORDS["card.serves.one"], ingredients: WORDS["card.ingredients"], steps: WORDS["card.steps"], tip: WORDS["card.tip"], story: WORDS["card.story"],
  unsure: WORDS["card.unsure"], draft: WORDS["state.draft"], pending: WORDS["state.pending"], published: WORDS["state.published"],
  replaced: WORDS["state.replaced"], done: WORDS["state.done"], publish: WORDS["btn.publish"], correct: WORDS["btn.correct"], correctAsk: WORDS["correct.ask"],
  see: WORDS["btn.see"], cardWithdraw: WORDS["card.withdraw"], withdrawLine: WORDS["withdraw.line"],
  withdraw: WORDS["btn.withdraw"], cardElse: WORDS["card.else"], withdrawn: WORDS["withdraw.done"], cardRestore: WORDS["card.restore"],
  restoreLine: WORDS["restore.line"], restoreToday: WORDS["restore.today"], restore: WORDS["btn.restore"], restored: WORDS["restore.done"],
  // « À compléter ».
  wishes: WORDS["wishes.title"],
  todo: WORDS["head.todo"], todoItem: WORDS["todo.item"], todoUnpublished: WORDS["todo.unpublished"], todoClose: WORDS["todo.close"],
  todoLeft: WORDS["todo.left"], todoLeftMany: TODO_LEFT_MANY, missFigure: TODO_MISSING.figure, missUnsure: TODO_MISSING.unsure, missIngredients: TODO_MISSING.ingredients, missSteps: TODO_MISSING.steps, missBoth: TODO_MISSING.both,
  older: WORDS["thread.older"],
  end: WORDS["thread.end"], find: Object.fromEntries(Object.entries(WORDS).filter(([id]) => id.startsWith("find."))),
  limit: MAX_MESSAGE_CHARS,
};

/** The state written beside the day, in « Anciens souhaits » alone: elsewhere the group's heading says it. */
const WISH_OVER: Partial<Record<WishTag, string>> = {
  declined: WORDS["wishes.declined"], told: WORDS["wishes.told"], undone: WORDS["wishes.undone"], dropped: WORDS["wishes.dropped"],
};
const wishDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });

/**
 * « Mes souhaits »: her wishes in four groups, an empty one not drawn, the newest first in
 * each. A wish is a native `details`: closed, its short line (the agent's `summary`, or her own words where none is
 * stored; two lines at most) and the day. « Voir l'essai » stands under the row, seen without opening it. `open`: the wish she has just
 * touched, drawn open (« Anciens souhaits » too, if it is there); an id that is none of hers does nothing. No script
 * but « Menu »'s and the touches' on this page. Every word of hers, and every short line, is escaped.
 */
export function wishesPage(wishes: HerWish[], look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0, open: string | null = null): string {
  const item = (w: HerWish) => {
    const short = w.summary.trim() || w.text, state = WISH_OVER[w.tag];
    // A wish nobody has taken up, and one she took back: one touch, no question — a form and its button.
    const act = w.tag === "dropped" ? (["reprendre", "wishes.back"] as const) : w.canDrop ? (["retirer", "wishes.drop"] as const) : null;
    const touch = act ? `<form class="w-form" method="post" action="souhaits/${w.id}/${act[0]}"><button type="submit" class="w-act">${esc(tie(WORDS[act[1]]))}</button></form>` : "";
    return `<li><details id="w-${esc(w.id)}"${w.id === open ? " open" : ""}><summary>`
      + `<span class="w-line">${esc(short.charAt(0).toLocaleUpperCase("fr-FR") + short.slice(1))}</span>`
      + `<span class="w-day">${esc(firstDay(wishDay.format(new Date(w.at))))}${state ? ` · <span class="w-state">${esc(tie(state))}</span>` : ""}</span>`
      + `</summary>${w.summary.trim() ? `<p class="w-said">${esc(w.text)}</p>` : ""}${touch}</details>`
      + (w.tag === "look" && w.look ? `<a class="btn main w-see" href="./#regarder-${w.look}">${esc(tie(WORDS["wishes.see"]))}</a>` : "") + `</li>`;
  };
  const list = (some: HerWish[]) => `<ul class="w-list">${some.map(item).join("")}</ul>`;
  const group = (tag: "look" | "noted" | "kept") => {
    const some = wishes.filter((w) => w.tag === tag);
    return some.length ? `<section class="w-group w-${tag}"><h2>${esc(tie(WORDS[`wishes.${tag}`]))}</h2>${list(some)}</section>` : "";
  };
  const over = wishes.filter((w) => w.tag in WISH_OVER);
  const old = over.length ? `<details class="w-group w-old"${over.some((w) => w.id === open) ? " open" : ""}><summary><h2>`
    + `${esc(tie(WORDS["wishes.old"].replace(" ({n})", `\u00a0(${over.length})`)))}</h2></summary>${list(over)}</details>` : "";
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${esc(WORDS["wishes.title"])}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits"><div class="shell">`
    + herBar(esc(WORDS["wishes.title"]), waiting)
    + `<main class="wishes">${wishes.length ? group("look") + group("noted") + group("kept") + old : `<p class="w-empty">${esc(tie(WORDS["wishes.empty"]))}</p>`}</main>`
    + `</div>${menuPanel(siteName(look), wishes.length, "wishes", waiting)}</body></html>`; // the panel's script and no other: the page is whole without it
}

/** The text she copies: « ¶ » in A.2's one-line row is a line break, on the page and in the copy — never copied itself. */
export const photoText = () => WORDS["belle.ask"].split("¶").join("\n");

/**
 * « Tari Studio » (« Belle photo » until v2.136, its address and its ids still): a fixed text for her to copy into her own ChatGPT beside her photo, the way there,
 * and how to take the photo well. A page of its own, like « Mes souhaits »: nothing is read, nothing written, no photo
 * of hers is on it and none leaves the site by it. The text is drawn as it is copied — no space tied — so what she
 * copies by hand and what the button copies are the same letters. It is served in view, the button hidden: the page's
 * own script (page/photo.mjs) swaps the two, so a page whose script did not run has no dead button.
 */
export function photoPage(look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  const own = (id: keyof typeof WORDS) => esc(tie(WORDS[id])), lines = (id: keyof typeof WORDS) => WORDS[id].split("¶").map((line) => esc(tie(line)));
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${own("belle.title")}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    // « souhaits » too: her two pages that are read, not talked to, share one frame.
    + `<body class="${dressed("elle", look)} souhaits belle"><div class="shell">`
    + herBar(own("belle.title"), waiting)
    + `<main class="wishes"><p>${own("belle.lead")}</p><ol class="b-steps">`
    + `<li><p>${own("belle.one")}</p><p class="b-ask" id="demande">${esc(photoText())}</p><p id="a-la-main" hidden>${own("belle.hand")}</p>`
    + `<button type="button" class="btn main" id="copier" data-copied="${own("belle.copied")}" hidden>${own("belle.copy")}</button><p class="unseen" id="copie-dit" role="status"></p></li>`
    + `<li><p>${own("belle.two")}</p>`
    + `<a class="btn" id="chatgpt" href="https://chatgpt.com/#native" target="_blank" rel="noopener noreferrer">${own("belle.open")}</a>` // this line alone is the way out: without it the step stands
    + `</li><li><p>${esc(tie(BELLE_THREE_BEFORE))}</p><a class="btn" href="./">${own("fam.mine")}</a></li></ol>`
    + lines("belle.notes").map((line) => `<p class="b-note">${line}</p>`).join("")
    + `<details class="b-tips"><summary><span class="b-i" aria-hidden="true">i</span>${own("belle.tips.title")}</summary><ul>${lines("belle.tips").map((line) => `<li>${line}</li>`).join("")}</ul></details>`
    + `</main></div>${menuPanel(siteName(look), null, "studio", waiting)}<script src="page/${PHOTO_NAME}"></script></body></html>`;
}

export function herPage(look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0): string {
  // The mascot's places on her page that have a picture (install.ts).
  const mascots = { welcome: mascotPath("welcome"), published: mascotPath("published") };
  const words = JSON.stringify({ ...PAGE_WORDS, mascots }).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    // No zoom is forbidden (design/look.md §13, « Pinch to zoom stays on »); the page fills the screen's safe areas.
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${esc(WORDS["head.title"])}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)}"><div class="shell">`
    + `<header class="ehead"><div class="ebar hbar">${menuLink(waiting)}<h1>${esc(WORDS["head.title"])}</h1>`
    // « À compléter »: hidden while nothing is on it; the menu's first row opens it (#a-completer), its list over the thread.
    + `<details class="todo" id="todo" hidden><summary hidden></summary><div class="todo-open"><h2 id="todo-title" tabindex="-1">${esc(WORDS["head.todo"].split(" · ")[0]!)}</h2><ul class="group" id="todo-list"></ul>`
    + `<button type="button" class="btn wide" id="todo-close">${esc(WORDS["todo.close"])}</button></div></details>`
    // Search: one touch at the right end of the bar — the magnifier, then « Fermer », then the way back to the results.
    + `<div class="find-acts"><button type="button" id="find-open" aria-label="${esc(WORDS["find.name"])}">${FIND_GLYPH}</button><button type="button" id="find-close" hidden>${esc(WORDS["todo.close"])}</button>`
    + `<button type="button" id="find-back" hidden>${BACK_ARROW}${esc(WORDS["find.back"])}</button></div></div></header>`
    + `<main class="thread" id="scroller" tabindex="0">${OPENING}<ol class="flow" id="thread"></ol></main>`
    + `<button type="button" class="to-end" id="to-end" aria-label="${esc(WORDS["thread.end"])}" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg><span>${esc(WORDS["thread.end"])}</span></button>`
    // How to speak, above her box where « Parler » is not drawn: shown by the page's script, which alone knows.
    + `<form class="band" id="box"><p class="speak" id="speak" hidden>${esc(WORDS["box.speak"])}</p><div class="boxcard">`
    + `<p class="notice" id="note" role="status" hidden></p>`
    + `<ul class="tray" id="tray" hidden></ul>`
    + `<div class="composer"><textarea id="text" rows="1" aria-label="${esc(WORDS["box.hint"])}" placeholder="${esc(WORDS["box.hint"])}"></textarea></div>`
    + `<div class="band-row"><label class="photo-btn" id="photo-btn">${PHOTO_GLYPH}${esc(WORDS["box.photo"])}<input id="photo" type="file" accept="image/*" multiple></label>`
    + `<div class="acts"><button type="button" class="mic" id="mic" aria-label="${esc(WORDS["box.mic"])}" hidden>${MIC_GLYPH}<span class="stop"></span><span class="say-mic">${esc(WORDS["box.mic"])}</span><span class="say-stop">${esc(WORDS["box.stop"])}</span></button>`
    + `<button type="submit" class="send" id="send" aria-label="${esc(WORDS["box.send"])}" disabled>${ARROW_GLYPH}<span>${esc(WORDS["box.send"])}</span></button></div></div>`
    + `</div></form>${findScreen()}</div>`
    + menuPanel(siteName(look), null, "chat", waiting)
    + `<script>window.W=${words};</script><script type="module" src="page/${SCRIPT_NAME}"></script></body></html>`;
}
