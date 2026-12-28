// Her pages in the living home's clothes (design/decisions.md): the same pages, the same script and the
// same words, with one sheet more (comptoir.css) and one module more (page/comptoir.mjs). Everything of it is ADDED to a
// finished page here, and to the answer of her thread: where the dress is not worn, nothing of this file runs, and her
// pages, their sheet, their script and her thread are the ones of before, to the byte (test/comptoir.test.ts).
// Nothing here changes what the agent is sent, and no sentence is this file's.

import SHEET from "./comptoir.css";
import DOOR from "./comptoir-door.css";
import PAGES from "./comptoir-pages.css";
import STUDIO_SHEET from "./comptoir-studio.css";
import { THEME_COLOURS, groundOf as roundOf, scaled } from "./dress";
import type { Dressed } from "./readers";
import { SCRIPT_NAME, STYLE_NAME, WHOLE_SCRIPT, named, photoPage } from "./her-page";
import { cookPath } from "./install";
import { framed, groundOf, isLiving } from "./living";
import DRAWING from "./page/comptoir.mjs";
import STUDIO_RUN from "./page/photo.mjs";
import APRES from "./pictures/studio-apres.jpg";
import AVANT from "./pictures/studio-avant.jpg";
import type { Card } from "./recipes";
import { studioPage } from "./studio";
import { windowsReading, type WindowRow } from "./window-kept";
import { told, wearable } from "./wearable";
import { WORDS } from "./words";

export { CHAT_LIVING, wearable } from "./wearable";

/** …and whether a page drawn in this look wears it now: the look's home must be the living one. */
export const worn = (env: Env, look: Dressed): boolean => wearable(env) && (isLiving(look) || told(env) === "oui");

/** Without the spaces round « { », « } » and « ; », which no browser reads; what stands in quotes or in a url() is left as it is. */
export const tight = (css: string) => css.replace(/("[^"]*"|'[^']*'|url\([^)]*\))| *([{};]) */g, "$1$2");
/** As served: without the comments, the lines' indents and those spaces, so that its 20 KB are what her phone receives. The rules are the files', in number and text (e2e/size.spec.ts). */
const served = (css: string) => tight(scaled(css.replace(/\/\*[\s\S]*?\*\/\s*/g, "").replace(/\n\s+/g, "\n")));
export const COUNTER_CSS = served(`${SHEET}\n${STUDIO_SHEET}\n${PAGES}`), DOOR_CSS = served(DOOR);
const DRAWING_NAME = named("comptoir", DRAWING, "mjs"), SCRIPT = WHOLE_SCRIPT.replace(`from "./comptoir.mjs"`, `from "./${DRAWING_NAME}"`);
const CSS_NAME = named("comptoir", COUNTER_CSS, "css"), RUN_NAME = named("comptoir-cuisine", SCRIPT, "mjs");

/** « Tari Studio »'s own three (studio.ts): its script with the lines of this dress, and the two pictures of a test made on a photo that is not hers. */
const print = (bytes: ArrayBuffer) => new Uint8Array(bytes).reduce((h, b) => (Math.imul(h, 31) + b) >>> 0, 7).toString(16);
const STUDIO = { script: named("studio", STUDIO_RUN, "mjs"), before: `studio-avant-${print(AVANT)}.jpg`, after: `studio-apres-${print(APRES)}.jpg` };

const FILES: Record<string, [body: string | ArrayBuffer, type: string]> = {
  [CSS_NAME]: [COUNTER_CSS, "text/css; charset=utf-8"], [RUN_NAME]: [SCRIPT, "text/javascript; charset=utf-8"], [DRAWING_NAME]: [DRAWING, "text/javascript; charset=utf-8"],
  [STUDIO.script]: [STUDIO_RUN, "text/javascript; charset=utf-8"], [STUDIO.before]: [AVANT, "image/jpeg"], [STUDIO.after]: [APRES, "image/jpeg"],
};
/** Its files, under /cuisine/page/<name>; null for any other name, and on a copy that may not wear it. */
export function counterFile(env: Env, name: string): Response | null {
  const file = wearable(env) && Object.hasOwn(FILES, name) ? FILES[name]! : null;
  return file && new Response(file[0], { headers: { "content-type": file[1], "cache-control": "private, max-age=31536000, immutable" } });
}

/** « Tari Studio »: in four steps where the dress is worn, else the page of before (her-page.ts). */
export const studio = (env: Env, look: Dressed, waiting = 0): string => (worn(env, look) ? studioPage(STUDIO, look, waiting) : photoPage(look, waiting));

/** The ground of her pages under this dress until she keeps a colour, and her counter's: the phone's own frame takes them (comptoir.css, `--bg`, `--band`). */
const GROUND = "#fff5e3", BAND = "#f9ae3d";

/**
 * Whether her chat opens on the welcome and nothing else: no message of hers yet. Said on the body, so that the
 * page is orange from its first drawing. A card already in her thread (a copy of an example) says no: the page's own
 * script would take the orange away at once (cuisine.mjs, `onlyWelcome`).
 */
export const firstOpening = async (env: Env): Promise<boolean> => wearable(env)
  && (await env.DB.prepare("SELECT 1 FROM message WHERE who = 'elle' UNION ALL SELECT 1 FROM card LIMIT 1").first()) === null;

/** A finished page of hers, dressed — or the very page it was given. The sheet stands right after hers, so before a variant of the look's. `first`: her first opening. */
export function inClothes(page: string, env: Env, look: Dressed, first = false): string {
  if (!worn(env, look)) return page;
  const kept = look.themeKept === true, round = (colour: string) => `<meta name="theme-color" content="${colour}">`, own = roundOf(look);
  const band = kept ? (THEME_COLOURS[look.theme] ?? THEME_COLOURS.gris!).hers : BAND;
  return page
    .replace(`<link rel="stylesheet" href="page/${STYLE_NAME}">`, (link) => `${link}<link rel="stylesheet" href="page/${CSS_NAME}">`)
    .replace(/<body class="[^"]*/, (body) => `${body} comptoir${kept ? " a-elle" : ""}${first ? " premiere" : ""}`)
    .replace(round(own), round(first ? band : kept ? own : GROUND))
    // Her chat alone: how to speak becomes the top of her box, a label of it; its script with the lines of this dress; the cook in the place of the cat of the welcome.
    .replace(/<p class="speak" id="speak" hidden>(.*?)<\/p><div class="boxcard">/, (_, words: string) => `<div class="boxcard"><label class="speak" id="speak" for="text" hidden>${words}</label>`)
    .replace(`src="page/${SCRIPT_NAME}"`, () => `src="page/${RUN_NAME}"`)
    // …and the two sentences of a card just published, in no page without this dress.
    .replace(/"mascots":\{"welcome":"[^"]*"/, () => `"bravo":${JSON.stringify([WORDS["publish.bravo"], WORDS["publish.on"]])},"mascots":{"welcome":"","cook":"${cookPath()}"`);
}

/** The page to sign in, which is the site's and has the site's sheet: its few rules are written in it, last in its head. */
export function doorInClothes(page: string, env: Env, look: Dressed): string {
  return !worn(env, look) ? page : page.replace(/(<meta name="theme-color" content=")[^"]*/, "$1#f9ae3d").replace("</head>", () => `<style id="comptoir-porte">${DOOR_CSS}</style></head>`);
}

/**
 * Her thread's one batch with one question more, the windows of the dishes: no trip more.
 * HER THREAD OPENS WHATEVER HAPPENS TO IT: a batch is all or nothing, so one that is refused is asked again without it
 * (as mended.ts, `withEnds`), and the photos are whole, as when a window is not sure. No question where the dress is not worn.
 */
export async function withWindows<T>(env: Env, ask: (windows: ReturnType<typeof windowsReading>) => Promise<T>): Promise<T> {
  if (!wearable(env)) return ask(windowsReading(env, false));
  try {
    return await ask(windowsReading(env, true));
  } catch (e) {
    console.error("comptoir", e instanceof Error ? e.message : String(e));
    return ask(windowsReading(env, false));
  }
}

/** The cards of her thread with what the drawing needs: the ground of the heading, and each dish's window. */
export const onPlates = (cards: Card[], windows: Map<string, WindowRow>) => cards.map((c) => ({
  ...c, ground: groundOf(c.category),
  photos: c.photos.map((p) => (p.kind === "recette papier" ? p : { ...p, frame: framed(p, windows.get(p.id)).style.replace("min(22px,12%)", "18px") })), // whole, on a card: corners of 18 px
}));
