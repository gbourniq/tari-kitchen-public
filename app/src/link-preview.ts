// What a link to a public page shows in a message (design/decisions.md): the tags WhatsApp and iMessage
// take from the page's head. They run no script, so all of it is in the page as sent. https://developers.facebook.com/docs/whatsapp/link-previews (whole addresses, a picture under 600 KB, 300 px wide
// or more, no wider than 4:1) and Apple's TN3156 (900 px wide or more, no words in it). Nothing here reads the database:
// a page gives what it already holds, its PUBLISHED version. A page nobody is to share — not found, taken back, a fault,
// the code screen, all of her section — has the site's name and nothing more.

import { typo } from "./readers";
import { HEAD_MARK } from "./install";
import { esc } from "./pages";
import { SITE_PICTURE } from "./site-picture";
import { MIDDLE } from "./small";
import { WORDS } from "./words";

type Picture = { path: string; width: number; height: number; alt: string };
/** `path`: the page's own clean address, with no query. */
export type Link = { origin: string; path: string; title: string; says: string; picture?: Picture | null };

/** The address of the site's own picture, stamped with what it holds, read once a picture; empty while there is none (site-picture.ts). */
let stamped = { jpeg: "", path: "" };
export function sitePicturePath(): string {
  const { jpeg } = SITE_PICTURE;
  if (stamped.jpeg !== jpeg) stamped = { jpeg, path: `/partage-${[...jpeg].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.jpg` };
  return stamped.path;
}
/** For the home, and for a recipe with no photo of its dish. While there is none, those links go without. */
const sitePicture = (site: string): Picture | null => (SITE_PICTURE.jpeg ? { path: sitePicturePath(), width: 1200, height: 630, alt: site } : null);
/** `GET` that address: open to everyone, kept for good. */
export const sitePictureFile = (): Response =>
  new Response(Uint8Array.from(atob(SITE_PICTURE.jpeg), (c) => c.charCodeAt(0)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });

/** One line, 200 letters at most. */
const line = (text: string) => [...typo(text).replace(/\s+/g, " ").trim()].slice(0, 200).join("");
const SITE = "og:site_name";

/** The page with its tags, near the top of its head. One that has them keeps them: the router gives the plain ones to every page that has none. */
export function withPreview(page: string, site: string = WORDS["fam.title"], link?: Link): string {
  if (page.split(HEAD_MARK, 1)[0]!.includes(`<meta property="${SITE}"`)) return page;
  const tag = (name: string, content: string | number) => `<meta ${name.startsWith("og:") ? "property" : "name"}="${name}" content="${esc(line(String(content)))}">`;
  const picture = link && (link.picture ?? sitePicture(site));
  const tags = [tag(SITE, site), tag("og:type", "website"), tag("og:locale", "fr_FR"), tag("og:title", link?.title ?? site)];
  if (link) tags.push(tag("og:url", link.origin + link.path));
  if (link?.says) tags.push(tag("og:description", link.says), tag("description", link.says));
  if (link && picture) tags.push(tag("og:image", link.origin + picture.path), tag("og:image:width", picture.width), tag("og:image:height", picture.height), tag("og:image:alt", picture.alt));
  return page.replace(HEAD_MARK, () => tags.join("") + tag("twitter:card", picture ? "summary_large_image" : "summary") + HEAD_MARK);
}

/**
 * The picture of a dish, by the public address that checks it again at each read: its 1,200 px copy, never enlarged, so
 * its size follows from the photo's own (small.ts). When that copy cannot be made, the same address serves the large one.
 */
export function dishPicture(dish: { id: string; width: number; height: number } | undefined, alt: string): Picture | null {
  if (!dish) return null;
  const less = Math.min(1, MIDDLE / Math.max(dish.width, dish.height));
  return { path: `/photo/${dish.id}-${MIDDLE}.jpg`, width: Math.round(dish.width * less), height: Math.round(dish.height * less), alt };
}
