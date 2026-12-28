// The Home Screen icon's plumbing (design/look.md, « The one look pass an opaque
// square icon at 180 px for the iPhone — a transparent one shows on black — the name under it set by the page; a small
// manifest with that name, the 192 and 512 px icons and the home's orange, opening as an app of its own at the site's
// home; the browser tab's small icons. No service worker.
//
// The art is the owner's, and none is drawn here: his brand kit's (« His brand kit », v2.110), cut to these sizes by
// scripts/kit-icons.mjs into ./icons.ts, its origin written at that file's head. The test copy is named « Tari Test »,
// so the two never sit unnamed side by side on one phone.
//
// A mascot is a guest: every screen is laid out without it, and where a place's picture is missing nothing is drawn
// and no space is kept. His kit's three poses are in ./poses.ts, cut by the same script, and MASCOTS says which stands
// where. It is never read aloud, never moves, never carries a word.

import { COOK_WEBP } from "./cook";
import { KIT_ICONS } from "./icons";
import { KIT_POSES } from "./poses";

/** The icons the site serves, by path, with their size in pixels (the .ico holds that size among its own). */
export const ICONS = {
  "/favicon.ico": 32,
  "/favicon-16x16.png": 16,
  "/favicon-32x32.png": 32,
  "/apple-touch-icon.png": 180,
  "/icon-192.png": 192,
  "/icon-512.png": 512,
  "/icon-maskable-512.png": 512,
} as const;
export type IconPath = keyof typeof ICONS;
export const MANIFEST_PATH = "/manifest.webmanifest";

/** The orange the site opens with: the living home's top, the pages that lead nowhere, and the installed app's two colours (design/decisions.md). */
export const GROUND = "#f9ae3d";

/** The name under the icon and in the manifest: the site's, or the test copy's own. (The demo's own name is given by
 * the router to the two functions below — design/decisions.md.) */
export const siteName = (env: Env): string => (env.TARI_ENV === "test" ? "Tari Test" : "Tari Kitchen");

/** Where a page's head takes its icon lines: each page's shell holds this mark, and the router fills it (the name depends on the copy). */
export const HEAD_MARK = "<!--icons-->";

/** A page's head lines: the tab's icons, the Home Screen icon and its name, the manifest. */
export function headLinks(env: Env, name: string = siteName(env)): string {
  return `<link rel="icon" href="/favicon.ico" sizes="any">`
    + `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">`
    + `<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">`
    + `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`
    + `<meta name="apple-mobile-web-app-title" content="${name}">`
    + `<link rel="manifest" href="${MANIFEST_PATH}">`;
}

export function manifest(env: Env, name: string = siteName(env)): Record<string, unknown> {
  return {
    name, short_name: name, lang: "fr", start_url: "/", scope: "/", display: "standalone",
    background_color: GROUND, theme_color: GROUND,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** A picture kept as base64, served. */
function picture(b64: string, type: string, kept = "public, max-age=3600"): Response {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { "content-type": type, "cache-control": kept } });
}

/** An icon's address, answered. */
export const icon = (path: IconPath): Response => picture(KIT_ICONS[path]!, path.endsWith(".ico") ? "image/x-icon" : "image/png");

// --- the mascot's places

/** The places a mascot may stand, with the size it is drawn at there (design/look.md, the table). */
export const MASCOT_PLACES = { welcome: 64, "home-empty": 120, gone: 120, published: 40 } as const;
export type MascotPlace = keyof typeof MASCOT_PLACES;

/** His pictures, by place, as base64 PNG at three times their drawn size: the empty plate serves two places. A
 * place with no picture draws nothing and keeps no space. */
export const MASCOTS: Partial<Record<MascotPlace, string>> = { welcome: KIT_POSES.welcome, "home-empty": KIT_POSES.empty, gone: KIT_POSES.empty, published: KIT_POSES.published };

/** A picture's own short name, as the stylesheet's (readers.ts): read once a picture. */
const marks = new Map<string, string>();
const markOf = (b64: string): string => {
  let mark = marks.get(b64);
  if (!mark) {
    let h = 7;
    for (let i = 0; i < b64.length; i++) h = (Math.imul(h, 31) + b64.charCodeAt(i)) >>> 0;
    marks.set(b64, mark = h.toString(16));
  }
  return mark;
};

/** The place's picture under an address that changes when it does, so a phone may keep it for good — or nothing where there is none. */
export const mascotPath = (place: MascotPlace): string => (MASCOTS[place] ? `/mascot/${place}-${markOf(MASCOTS[place])}.png` : "");

/** The picture's markup for a place, or nothing: never read aloud, never a link. */
export function mascot(place: MascotPlace): string {
  if (!MASCOTS[place]) return "";
  const size = MASCOT_PLACES[place];
  return `<img class="mascot mascot-${place}" src="${mascotPath(place)}" alt="" aria-hidden="true" width="${size}" height="${size}">`;
}

/** The cook of the home's band: drawn by the stylesheet alone, so the page holds no picture of him. */
export const cookPath = (): string => `/mascot/cook-${markOf(COOK_WEBP)}.webp`;

/** `GET /mascot/<place>-<its picture's name>.png`, or the cook's own address: that picture, or nothing there. */
export function mascotFile(name: string): Response | null {
  if (cookPath() === `/mascot/${name}`) return picture(COOK_WEBP, "image/webp", "public, max-age=31536000, immutable");
  const place = (Object.keys(MASCOT_PLACES) as MascotPlace[]).find((p) => mascotPath(p) === `/mascot/${name}`);
  return place ? picture(MASCOTS[place]!, "image/png", "public, max-age=31536000, immutable") : null;
}
