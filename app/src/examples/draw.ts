// The examples on the readers' site (design/decisions.md): whether a page has them, the switch, the word on
// their pictures, their windows, and their own sheet (examples.css, 2 KB at most, asked for by a page that shows one or the
// switch). The living home alone draws them (living.ts); their own page is ./site.ts's. An example is never a recipe of
// hers: nothing here counts, lists or stores one. Imported by the readers' pages: it reaches neither her thread nor the model.

import { isDemo } from "../demo/setting";
import SHEET from "./examples.css";
import { scaled } from "../dress";
import { typo } from "../readers";
import { esc } from "../pages";
import { tie } from "../tie";
import { WORDS } from "../words";
import type { Example } from "./index";
import type { Shelf } from "./kept";
import PICTURES from "./pictures.json";

/** The demo's address for this home with no recipe of hers (index.ts): what a site is on its first day. */
export const EMPTY_HOME = "/accueil-vide";

const LOOK = scaled(SHEET.replace(/\/\*[\s\S]*?\*\/\s*/g, ""));
export const EXAMPLES_CSS = `/vivante-exemples-${[...LOOK].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.css`;
export const examplesSheet = (): Response => new Response(LOOK, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });

/** (F) How many recipes of hers put the examples away unless a phone asks for them, and how many put them away for good. */
const QUIET_FROM = 12, GONE_FROM = 20;
/** What a page has: the switch or not, the examples or not, and which. */
export type Offer = { pill: boolean; on: boolean; shown: readonly Example[] };
export const NONE: Offer = { pill: false, on: false, shown: [] };
/** Whether the examples are on the site at all, for `hers` recipes of hers on it: their pages and pictures too. */
export const stillHere = (env: object, hers: number): boolean => ruled(env, hers) < GONE_FROM;
/** The count the rule asks: on the demo, whose notebook is full of made-up recipes, none, or nobody would ever see the examples there. */
const ruled = (env: object, hers: number): number => (isDemo(env) ? 0 : hers);
/** `phone`: what that phone chose for itself (`phoneSays`). */
export function offered(env: object, shelf: Shelf | null, hers: number, phone: Choice | null): Offer {
  if (!shelf?.shown.length || !stillHere(env, hers)) return NONE;
  return { pill: true, on: phone ? phone === "oui" : ruled(env, hers) < QUIET_FROM, shown: shelf.shown };
}

/** That phone's choice (B): a cookie of its own, for a year, and nothing in the database. Any other value is no choice. */
export type Choice = "oui" | "non";
const chosen = (value: unknown): Choice | null => (value === "oui" || value === "non" ? value : null);
export const phoneSays = (request: Request): Choice | null => chosen(/(?:^|;\s*)exemples=([^;]*)/.exec(request.headers.get("cookie") ?? "")?.[1]);
/** Her touch, or anyone's, on the switch: the page it stands on asked again, from its top. Heard from the site's own pages alone. */
export async function switched(request: Request): Promise<Response> {
  const url = new URL(request.url), from = request.headers.get("origin");
  if (from !== null && from !== url.origin) return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
  const to = chosen(new URLSearchParams((await request.text()).slice(0, 100)).get("exemples"));
  return new Response(null, { status: 303, headers: { location: url.pathname, "cache-control": "no-store",
    ...(to ? { "set-cookie": `exemples=${to}; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax` } : {}) } });
}

export const say = (words: string) => esc(typo(tie(words)));
/** The switch: a form with one button, which works without any script. It asks for a state, never for « the other one ». */
export const pill = (on: boolean): string => `<form class="x-on" method="post"><button role="switch" aria-checked="${on}" name="exemples" value="${on ? "non" : "oui"}" aria-labelledby="x-b" aria-describedby="x-p">`
  + `<span><b id="x-b">${say(WORDS["ex.switch"])}</b><small id="x-p">${say(WORDS["ex.why"])}</small></span><i></i></button></form>`;
/** The word on its picture: one element, on the plate or before the time as the sheet puts it. */
export const label = (): string => `<b class="ex">${say(WORDS["ex.mark"])}</b>`;

/** The windows of their dishes, worked out on this computer (scripts/example-pictures.mjs), as window-kept.ts gives those of her photos. */
export type Frame = { sure: number; x: number | null; y: number | null; w: number | null; h: number | null; r: number | null };
const WINDOWS = new Map<string, Frame>(PICTURES.flatMap(({ id, window: { sure, window: w } }) => (sure && w ? [[id, { sure: 1, ...w }]] : [])));
export const windowOfExample = (id: string): Frame | undefined => WINDOWS.get(id);
