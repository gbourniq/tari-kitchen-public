// The readers' pages (design/architecture.md §3, §4; design/look.md, « Grand »): the home and a recipe's page, rendered on
// the server from published versions only, and never importing the model's module, so they stay up when her chat or
// the key is down — test-node/shape.test.ts walks this file's imports (hence recipes.ts for its data, never data.ts). Their markup is that of app/looks/grand/'s pages. Every word is design/conversation.md §7's.

import { AWAKE_TAG } from "./awake";
import { cookedOn, cookedTag } from "./cooked";
import { AS_BUILT, SETTINGS_CSS, dressed, readersGround, groundOf, scaled, variantStyle } from "./dress";
import { variantCss } from "./look/index";
import { currentLook, lookById, proposedCover } from "./look/kept";
import { ROW_BACK, drawn, type Drawn, type LookRow } from "./look/settings";
import { HEAD_MARK, cookPath, mascot } from "./install";
import { withLegal } from "./legal";
import { dishPicture, withPreview } from "./link-preview";
import { lostPage } from "./lost";
import { MENU_STYLE, menuLink, menuPanel } from "./menu";
import { panelDress } from "./menu-clothes";
import { wearable } from "./wearable";
import { letterThumb } from "./drawing";
import GRAND from "../looks/grand/grand.css";
import CARNET from "./site-carnet.css";
import PASSAGE_CSS from "./site-passage.css";
import PRINT from "./site-print.css";
import ROW from "./site-row.css";
import STOVE_CSS from "./site-stove.css";
import TOP from "./site-top.css";
import WIDE from "./site-wide.css";
import { offered, phoneSays } from "./examples/draw";
import type { Shelf } from "./examples/kept";
import { SITE_HOME, isLiving, livingPage, otherHome, otherRecipe, type Drawing } from "./living";
import { HOME_FIND_FROM, homeFind } from "./home-find";
import { homeRow, ofTheDay, parisDay, pill } from "./home-row";
import FOUND_BACK from "./page/found-back.mjs";
import PASSAGE from "./page/passage.mjs";
import STOVE from "./page/stove.mjs";
import FIND_CSS from "./site-find.css";
import { esc, html } from "./pages";
import { QUANTITY } from "./quantity";
import * as recipes from "./recipes";
import { rowTime } from "./row-time";
import type { Published } from "./recipes";
import { MIDDLE, SMALL, smallPhoto } from "./small";
import { tie } from "./tie";
import { TOUCH_CSS, TOUCH_TAG } from "./touch";
import { oneWindow } from "./window-kept";
import { WORDS } from "./words";

const LOOK = scaled(`${GRAND}\n${WIDE}\n${SETTINGS_CSS}\n${TOUCH_CSS}\n${TOP.replace("url(COOK)", () => `url(${cookPath()})`)}\n${ROW}\n${CARNET}\n${STOVE_CSS}\n${FIND_CSS}\n${PASSAGE_CSS}\n${PRINT}`);

/** The look's stylesheet under an address that changes when it does, so a browser may keep it for good. */
const LOOK_NAME = `grand-${[...LOOK].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.css`;
export const LOOK_PATH = `/${LOOK_NAME}`;

export function look(): Response {
  return new Response(LOOK, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });
}

/**
 * Every crawler is refused (§3, §4), but the two that draw a sent link's picture and words, by the names Meta's pages give
 * them (link-preview.ts): the public pages alone. The pages stay `noindex` for them too.
 */
export const ROBOTS_TXT = ["facebookexternalhit", "WhatsApp"].map((name) => `User-agent: ${name}\nDisallow: /cuisine\nDisallow: /porte\n\n`).join("") + "User-agent: *\nDisallow: /\n";

/**
 * Whether a page is asked by a phone signed in with her code: it then holds « Menu », and is never cached (§3, §4).
 * `waiting`: how many recipes are on « À compléter », the number on « Menu » (design/product.md); hers alone.
 * `small`: the home as a look's card or his key draws it: what a look changes, the title and the first categories, and no search.
 */
export type Reader = { signedIn: boolean; waiting?: number; small?: true };
const VISITOR: Reader = { signedIn: false };

/** The photo that travels to its recipe: in the head, for it must listen before the first drawing (page/passage.mjs). */
export const PASSAGE_SCRIPT = `<script>(function(){${PASSAGE.replace(/ ?\/\*\*[\s\S]*?\*\/ ?|^\s*\/\/.*\n/gm, "").replace(/^export /gm, "").replace(/\n\s*/g, "\n").trim()}\npassage();}());</script>`;

/**
 * A page of the site in « Grand »: its body class is the look's (`home` · `recipe`). On her signed-in phone it holds
 * « Menu » (design/product.md): its styles and its panel come with the page. For anyone else nothing is added, not a
 * letter (test/menu-visitor.test.ts).
 */
export function sitePage(title: string, bodyClass: string, body: string, look: Drawn = AS_BUILT, { signedIn: hers, waiting }: Reader = VISITOR, frame?: string): string {
  const panel = hers ? menuPanel(typo(look.title ?? WORDS["fam.title"]), null, bodyClass === "home" ? "site" : null, waiting, "/cuisine/page/") : "";
  // « Carnet » dresses the home and a recipe's page alone: the code screen (`porte`) keeps the look's own ground, page and frame.
  const ground = bodyClass === "home" || bodyClass === "recipe" ? readersGround(look) : groundOf(look);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${frame ?? ground}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${esc(title)}</title>${HEAD_MARK}${bodyClass === "home" || bodyClass === "recipe" ? PASSAGE_SCRIPT : ""}${TOUCH_TAG}<link rel="stylesheet" href="${LOOK_PATH}">${hers ? MENU_STYLE : ""}${hers && (look as Dressed).clothes ? panelDress((look as Dressed).themeKept === true) : ""}${variantStyle(look)}</head>`
    + `<body class="${dressed(bodyClass, look)}">${body}${panel}</body></html>`;
}

export const BACK_ARROW = `<svg viewBox="0 0 12 21" aria-hidden="true"><path d="M10 2 2 10.5 10 19"/></svg>`;
export const CLOCK = `<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="9"/><path d="M11 6v5l3.5 2"/></svg>`;

/** The order of the categories on the home, as a meal runs; any other name after them, by alphabet (design/look.md). */
const MEAL = ["apéritifs", "entrées", "soupes", "plats", "accompagnements", "desserts"];
/** The categories the look gives a colour of their own. */
const TINTED: Record<string, string> = { plats: "plats", desserts: "desserts", soupes: "soupes", "entrées": "entrees" };
export const tint = (category: string) => { const name = TINTED[category.toLowerCase()]; return name ? ` ${name}` : ""; };

/** « Pour {n} personnes » wraps a figure or a range (« 6 », « 6 à 8 »); « 1 » alone has its own line. */
export const serves = (text: string) => (text.trim() === "1" ? WORDS["card.serves.one"] : /^[0-9]+(?:\s*(?:à|-|–)\s*[0-9]+)?$/.test(text.trim()) ? WORDS["card.serves"].replace("{n}", text.trim()) : text);
/** What stands under a dish's title, in one line: « Desserts · Pour 6 personnes · 1 h 10 », what is missing left out. */
export const factsLine = (b: { category: string; serves: string; time: string }) => [b.category, b.serves && serves(b.serves), b.time].filter(Boolean).join(" · ");
const altOf = (kind: string | null) => WORDS[kind === "recette papier" ? "card.photo.paper" : "card.photo.dish"];
const photoPath = (id: string) => `/photo/${id}.jpg`;
/** Its small copy, wherever a photo is drawn under 240 px wide; the large one everywhere else. */
const smallPath = (id: string) => `/photo/${id}-${SMALL}.jpg`;
/**
 * A dish's address in a photo tile (dress.ts: two to a line, three from 700 px, four from 1,100): only the window says
 * how wide a tile is. `sizes` therefore says which of the two to take, not the tile's width: 180 px is the small one up
 * to four dots for one, 2,048 px the large one on every screen. Past 240 px, from 532 to 699 px and from 808 to 1,099 px
 * of window: the large one. A paper page, whole inside its tile, stays under 240 px. (Never a figure of a few pixels:
 * the picture's natural width would round to 0, which touch.mjs reads as a photo that did not come.)
 */
const tileSrc = (id: string) => `src="${smallPath(id)}" srcset="${smallPath(id)} ${SMALL}w, ${photoPath(id)} 2048w"`
  + ` sizes="(min-width: 532px) and (max-width: 699px) 2048px, (min-width: 808px) and (max-width: 1099px) 2048px, 180px"`;
/** Up to this many recipes, in lines and with no picture above, site-carnet.css draws a dish at its column's width. */
const LARGE_UP_TO = 3;

/** A list's picture is asked for only when the reader comes near it, and decoded off the page's thread:
 * the home asked for every recipe's photo at once (46 of them, 20 MB, on the demo). Its width and height are written,
 * so nothing moves when it arrives. Never on the cover at the top of the home, which is the first thing seen.
 */
const LATER_ATTRS = ` loading="lazy" decoding="async"`;
/** …nor on the first screen of the home's list: what she sees on opening must not arrive late. Eight rows: a phone's first screen holds six. */
const FIRST_SCREEN = 8;

/**
 * (v2.109 (c)) The ONE picture a recipe is shown by — the home's row or tile, any picture the site gives for a
 * link to it: its first photo of the dish; a paper page only when it has no other. The order of its photos is not
 * touched: her card and the recipe's own page keep the stored order.
 */
export const pictureOf = <P extends { kind: string | null }>(r: { photos: P[] }): P | undefined => r.photos.find((p) => p.kind === "plat") ?? r.photos[0];

/** The photo the big picture of the home may draw: a recipe's first photo of its dish, never a paper page. */
export const dishOf = (r: Published | undefined) => r?.photos.find((p) => p.kind === "plat");
/** The big picture's recipe when she chose none, whether it is truly the newest of all (only then is it « Dernière
 * recette »), and the other recipes that have a photo of their dish, from the oldest: the row's. */
export type Newest = { recipe: Published; newest: boolean; older: Published[] };
/** Up to three, the home already shows each recipe large, with its name (site-carnet.css): a picture above would be the same dish twice. */
const BIG_FROM = 4;

/** The newest recipe that has a photo of its dish, `firsts` being the recipes in the order of her first
 * « Publier » on them; one with no such tap comes after, in the list's order.
 */
export function newestDish(all: Published[], firsts: string[], from = BIG_FROM): Newest | undefined {
  if (all.length < from) return undefined;
  const rank = new Map(firsts.map((id, i) => [id, i])), at = (r: Published) => rank.get(r.id) ?? firsts.length;
  const ordered = [...all].sort((a, b) => at(a) - at(b)), [recipe, ...older] = ordered.filter(dishOf);
  return recipe && { recipe, newest: recipe === ordered[0], older: older.reverse() };
}

/** The big picture of the home says what it is: the photo, the recipe's title and a chevron, one link to
 * that recipe, said once by its own words. The cover she chose; or, while she has none to show, `newest` — which the
 * true home alone gives, never the small site of a look's card. With no choice of hers and two such photos or more, the row of recipes stands there instead.
 */
function bigPicture(all: Published[], look: Drawn, now: Date, newest?: Newest): string {
  const chosen = look.coverRecipeId ? all.find((r) => r.id === look.coverRecipeId) : undefined;
  if (!dishOf(chosen) && newest?.older.length) return row(newest, now);
  const shown = dishOf(chosen) ? { recipe: chosen!, newest: false } : newest, dish = dishOf(shown?.recipe);
  if (!shown || !dish) return "";
  return `<figure class="cover"><a href="/recette/${encodeURIComponent(shown.recipe.slug)}"><span class="pz"><img src="${photoPath(dish.id)}" alt="" width="${dish.width}" height="${dish.height}"></span>`
    + (shown.newest ? `<span class="cvlatest">${esc(WORDS["fam.latest"])}</span>` : "")
    + `<span class="cvline"><span class="cvtitle">${draw(shown.recipe.body.title)}</span></span></a></figure>`;
}

/** The row: the newest first, then the day's five (home-row.ts). Under each photo, « Dernière recette » or the dish's heading. */
function row({ recipe, newest, older }: Newest, now: Date): string {
  return homeRow([recipe, ...ofTheDay(older, parisDay(now))].map((r, i) => ({
    slug: r.slug, photo: dishOf(r)!, latest: i === 0 && newest, head: i === 0 && newest ? esc(WORDS["fam.latest"]) : draw(r.body.category),
    title: draw(r.body.title), long: r.body.title.length > 30, time: rowTime(r.body.time),
  })));
}

/** The recipes under their headings, in the meal's order; in each, the list's own. */
export function byHeading<R extends { body: { category: string } }>(all: R[]): [string, R[]][] {
  const groups = new Map<string, R[]>();
  for (const r of all) groups.set(r.body.category, [...(groups.get(r.body.category) ?? []), r]);
  const rank = (name: string) => (MEAL.indexOf(name.toLowerCase()) + 1 || MEAL.length + 1);
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "fr"));
}

/** The home the look names, when it names one and it can be drawn; else today's, `today`. */
export const homeOf = async (env: Env, ctx: ExecutionContext | null, drawing: Drawing, today: () => string): Promise<string> => {
  const living = await otherHome(env, ctx, drawing, (windows) => livingPage(drawing, windows, DOOR_SCRIPT)), page = living ?? today();
  // The legal line at its foot, but in a look's card, which draws the top of the home alone.
  return drawing.reader.small ? page : withLegal(page, living === null || drawing.look.themeKept === true);
};

/** The home: the title, then the published recipes by category — newest first in each — or the empty-book line. */
export function homePage(all: Published[], reader: Reader, look: Drawn = AS_BUILT, newest?: Newest, now = new Date()): string {
  // Her title where « Tari Kitchen » stands: her words, forty characters, the same size.
  const name = look.title ?? WORDS["fam.title"];
  const cover = bigPicture(all, look, now, newest);
  // From four published recipes the home holds a search; each row then carries its own published
  // ingredients for it, and under that the page is the same to the byte.
  const findable = all.length >= HOME_FIND_FROM && !reader.small;
  // The title is the door (§3, §4; design/conversation.md): three taps, each within 1.5 s of the one before, open the code
  // screen. Nothing marks it, no link is in the markup, and the look's stylesheet tells the page neither to zoom on a
  // double tap there nor to select the word (not established on an iPhone: test T13). A signed-in phone lands in her
  // section: /porte sends it on.
  const title = `<div class="titleline" id="titre"><h1 class="large${[...name].length > 20 ? " long" : ""}">${esc(name)}</h1></div>`
    + `${findable ? homeFind() : ""}${cover}`;
  // « Menu », hers alone, in a bar of its own above the title.
  const bar = reader.signedIn ? `<header class="bar"><div class="bar-in hbar">${menuLink(reader.waiting)}</div></header>` : "";
  if (all.length === 0) {
    // On a phone the empty book speaks to her: it may be the first page of her site she sees. Two
    // lines in the place of the visitor's one, and under them the button they name, to her chat (design/product.md), hung on
    // the same test as « Menu ». A visitor's page is the same to the byte, its stylesheet's address included: so the
    // second line's few styles are written on it, and not there.
    // A word with a hyphen is never broken there (« raconte- / lui »), as in her chat (`.nb`, page/cuisine.mjs).
    const whole = (words: string) => words.replace(/\p{L}+(?:-\p{L}+)+/gu, `<span class="nb" style="white-space:nowrap">$&</span>`);
    const line = reader.signedIn ? `<p class="group emptyline">${esc(tie(WORDS["fam.empty.hers"]))}</p>`
      + `<p class="group emptyline" style="margin-top:12px;max-width:19em;font-weight:400">${whole(esc(tie(WORDS["fam.empty.how"].replace("{fam.mine}", WORDS["fam.mine"]))))}</p>`
      + `<a class="btn main" href="/cuisine/">${esc(WORDS["fam.mine"])}</a>`
      : `<p class="group emptyline">${esc(WORDS["fam.empty"])}</p>`;
    return sitePage(name, "home", `${bar}<main class="page">${title}${mascot("home-empty")}${line}</main>${DOOR_SCRIPT}`, look, reader);
  }
  const carried = (r: Published) => (findable ? ` data-ing="${esc(r.body.ingredients.map((i) => typo(i.text)).join("\n"))}"` : "");
  let listed = 0; // rows drawn so far, in the order she reads them
  const large = look.cardStyle === "ligne" && all.length <= LARGE_UP_TO && !cover;
  const dishSrc = (id: string) => (look.cardStyle === "photo" ? tileSrc(id) : `src="${large ? photoPath(id) : smallPath(id)}"`);
  const sections = byHeading(all).map(([name, some], i) => {
    const rows = some.map((r) => {
      const first = pictureOf(r);
      const LATER = listed++ < FIRST_SCREEN ? "" : LATER_ATTRS;
      const thumb = !first ? letterThumb(r.body.title, r.body.category, tint(name), LATER)
        : first.kind === "recette papier" ? `<span class="thumb paper pz"><img src="${smallPath(first.id)}" alt="" width="54" height="72"${LATER}></span>`
          : `<span class="thumb dish pz"><img ${dishSrc(first.id)} alt="" width="72" height="72"${LATER}></span>`;
      // (design/look.md, v2.126) One plain time in one form, read from her own words, or nothing (row-time.ts); the
      // recipe's own page keeps them whole. How many it serves is there too, and on her card. On a large photo the time stands on the photo, in the place of the line under the name.
      const time = rowTime(r.body.time), onPhoto = large && first !== undefined && first.kind !== "recette papier";
      const sub = time && !onPhoto ? `<span class="rsub">${esc(time)}</span>` : "";
      return `<li><a class="rrow" href="/recette/${encodeURIComponent(r.slug)}"${carried(r)}>${thumb}<span class="rtext"><span class="rtitle">${draw(r.body.title)}</span>${sub}</span>${onPhoto ? pill(time) : ""}</a></li>`;
    }).join("");
    const head = name ? `<h2 class="ghead" id="g-${i}">${esc(name)}</h2>` : "";
    return `<section class="cat"${name ? ` aria-labelledby="g-${i}"` : ""}>${head}<ul class="group rows">${rows}</ul></section>`;
  }).join("");
  // From the first recipe the home has its band at the top (site-top.css), and the phone's frame its colour.
  return sitePage(name, "home", `${bar}<main class="page">${title}${sections}</main>${DOOR_SCRIPT}`, look, reader, BAND);
}

/** The band's colour (site-top.css), the same in the four looks. */
const BAND = "#f7cb85";

const DOOR_SCRIPT = `<script>(function(){var n=0,last=0,t=document.querySelector('#titre .large');if(!t)return;`
  + `t.addEventListener('click',function(){var now=Date.now();n=now-last<=1500?n+1:1;last=now;if(n>=3){n=0;location.href='/porte';}});})();</script>`;

/**
 * A recipe's words as they are DRAWN: the apostrophe between two letters is the typographic one
 * (« l’ail »). Only where a recipe is drawn; what is stored is untouched.
 */
export const typo = (text: string): string => text.replace(/(\p{L})'(?=\p{L})/gu, "$1’");
export const draw = (text: string): string => esc(typo(text));

/**
 * The quantity an ingredient's line begins with, in bold: the figure — a fraction or a range counts
 * (« 1/2 », « ¾ », « 2 à 3 »), and « un » to « douze » — with its measure when it is one of a closed list, whole words;
 * « un peu » and « quelques » count too. A figure further on, or none: the line as she gave it.
 */
export function ingredientLine(text: string): string {
  const m = QUANTITY.exec(text);
  if (!m) return draw(text);
  // The figure never parts from the first word of its measure: a no-break space, drawn only.
  const bold = m[1] ?? `${m[2]}${m[4] ? `${m[3] ? " " : ""}${m[4]}` : ""}`;
  return `<b>${esc(bold)}</b>${draw(text.slice(m[0].length))}`;
}

/** The two short lines that say what a touch does. */
const how = (words: string) => `<p class="how">${esc(words)}</p>`;
/** The ingredients: each line one real box, ticked without any script. The doubt her card shows beside a figure follows it to her site, once. */
export function ingredientsPart(list: { text: string; unsure?: boolean }[]): string {
  const doubt = (i: { text: string; unsure?: boolean }) => (i.unsure && !i.text.includes(WORDS["card.unsure"]) ? ` <mark class="doubt">${esc(WORDS["card.unsure"])}</mark>` : "");
  return `<div class="head-in"><h2 class="ghead">${esc(WORDS["card.ingredients"])}</h2>${how(WORDS["fam.tick"])}</div><ul class="group lines">`
    + `${list.map((i) => `<li><label><input type="checkbox" autocomplete="off"><span>${ingredientLine(i.text)}${doubt(i)}</span></label></li>`).join("")}</ul>`;
}
/** The steps: one of them is in hand at most. */
export function stepsPart(list: readonly string[]): string {
  return `<h2 class="ghead">${esc(WORDS["card.steps"])}</h2>${how(WORDS["fam.step"])}<ol class="group steps">`
    + `${list.map((s) => `<li><label><input type="radio" name="etape" autocomplete="off"><span>${draw(s)}</span></label></li>`).join("")}</ol>`;
}
/** « Ingrédients · Étapes », in the bar once the photo has gone up: shown by page/stove.mjs alone. */
export const BAR_PARTS = `<span class="parts">${[WORDS["card.ingredients"], WORDS["card.steps"]].map((w) => `<button type="button">${esc(w)}</button>`).join("")}</span>`;

/** A recipe's photos: one alone, or up to five swiped with their dots; the frame's shape is the first photo's (design/look.md). */
function photosOf(r: Published): string {
  const [first] = r.photos;
  if (!first) return "";
  // On a phone the 1,200 px copy, `sizes` saying which to take as in `tileSrc`; past 480 px, by the
  // window's width: the large one at two dots for one. Under the first photo, until it is there, its small copy, which
  // the phone holds from the home, in the same fit: a dish fills the frame, a paper page stands whole inside its margin.
  const src = (id: string) => `src="${photoPath(id)}" srcset="/photo/${id}-${MIDDLE}.jpg ${MIDDLE}w, ${photoPath(id)} 2048w" sizes="(max-width: 480px) 400px, 100vw"`;
  const ground = (p: Published["photos"][number]) => ` style="background-image: url(${smallPath(p.id)}); background-position: center; background-repeat: no-repeat; `
    + `${p.kind === "recette papier" ? "background-size: contain; background-origin: content-box" : "background-size: cover"}"`;
  const img = (p: Published["photos"][number], i: number) =>
    `<img id="photo-${i + 1}"${p.kind === "recette papier" ? ` class="paper"` : ""} ${src(p.id)} alt="${esc(altOf(p.kind))}" width="${p.width}" height="${p.height}"${i === 0 ? ground(p) : ""}>`;
  if (r.photos.length === 1) return `<figure class="hero group">${img(first, 0).replace(' id="photo-1"', "")}</figure>`;
  // Held between 4:3 lying and 4:5 standing, so the page does not jump from one photo to the next.
  const shape = Math.min(4 / 3, Math.max(4 / 5, first.width / first.height));
  const dots = r.photos.map((_, i) => `<i${i === 0 ? ` class="on"` : ""}></i>`).join("");
  return `<figure class="hero group photos" style="--shape: ${shape.toFixed(4)}"><div class="strip">${r.photos.map(img).join("")}</div>`
    + `<div class="dots" aria-hidden="true">${dots}</div></figure>${DOTS_SCRIPT}`;
}

/** The dots follow the swipe: the one of the photo in view is full. Without it the photos still swipe (test T15). */
const DOTS_SCRIPT = `<script>(function(){var s=document.querySelector('.strip'),d=document.querySelectorAll('.dots>i');if(!s)return;`
  + `s.addEventListener('scroll',function(){var n=Math.round(s.scrollLeft/s.clientWidth);for(var i=0;i<d.length;i++)d[i].className=i===n?'on':'';},{passive:true});})();</script>`;

/**
 * The readers' pages' one script file — their first: « Partager » at a recipe's foot. Served by the site
 * under an address that changes when it does; no inline script. The button is drawn hidden and shown by this script,
 * so a page whose script did not run shows no dead button. Where the phone has its own share sheet it opens it, with
 * the recipe's title and its bare public address — the path, nothing after it; everywhere else, and whenever the
 * sheet refuses, the address is copied and the button's word becomes the copied word for two seconds, said to a
 * screen reader too. A visitor closing the sheet is not a refusal: nothing is said.
 */
const SHARE_SCRIPT = `(function(){var b=document.getElementById('partager');if(!b)return;`
  + `var word=b.querySelector('.act-word'),said=document.getElementById('partage-dit'),was=word.textContent,timer=0;`
  + `function address(){return location.origin+location.pathname;}`
  + `function copied(){word.textContent=b.getAttribute('data-copied');if(said)said.textContent=b.getAttribute('data-copied');`
  + `clearTimeout(timer);timer=setTimeout(function(){word.textContent=was;if(said)said.textContent='';},2000);}`
  + `function byHand(a){try{var t=document.createElement('textarea');t.value=a;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';`
  + `document.body.appendChild(t);t.select();var ok=document.execCommand('copy');document.body.removeChild(t);if(ok)copied();}catch(e){}}`
  + `function copy(){var a=address();if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(a).then(copied,function(){byHand(a);});else byHand(a);}`
  + `b.addEventListener('click',function(){if(navigator.share){try{navigator.share({title:b.getAttribute('data-title'),url:address()})`
  + `.catch(function(e){if(!e||e.name!=='AbortError')copy();});}catch(e){copy();}}else copy();});`
  + `b.hidden=false;})();`;
const SHARE_NAME = `partager-${[...SHARE_SCRIPT].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.js`;
export const SHARE_PATH = `/${SHARE_NAME}`;
export function shareScript(): Response {
  return new Response(SHARE_SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });
}
const SHARE_MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>`;

/** Marks a recipe's list of ingredients while it fits the window under the bar, so a wide window may hold it there (site-wide.css; v2.56). */
export const FITS_SCRIPT = `<script>(function(){var a=document.querySelector('.col-a > .lines');if(!a)return;`
  + `function m(){a.classList.toggle('fits',a.offsetHeight+67<=window.innerHeight);}`
  + `m();window.addEventListener('resize',m);if(window.ResizeObserver)new ResizeObserver(m).observe(a);})();</script>`;

/** The ticks, the step in hand and the bar (page/stove.mjs). */
export const STOVE_SCRIPT = `<script>(function(){${STOVE.replace(/\/\*\*[\s\S]*?\*\/ ?|^\s*\/\/.*\n/gm, "").replace(/^export /gm, "")}\nstove(${JSON.stringify(WORDS["fam.back.short"])});}());</script>`;

/** Opened from the home's results, the first way back is « Résultats » (page/found-back.mjs). */
export const FOUND_SCRIPT = `<script>(function(){${FOUND_BACK.replace(/^\/\/.*\n/gm, "").replace(/^export /gm, "")}\nfoundBack(${JSON.stringify(WORDS["find.back"])});}());</script>`;

/** A recipe's page: a part with nothing in it is absent — never an empty heading (design/look.md §13). `cooked`: the site's own page, where a visitor may say « Je l'ai faite »; a preview has no such button. */
export function recipePage(r: Published, reader: Reader, look: Drawn = AS_BUILT, cooked = false): string {
  const b = r.body;
  // `data-find`, on her signed-in phone alone: what this way back reads when she comes from her search (page/menu.mjs; design/decisions.md, v2.155, D).
  const back = `<a class="back" href="/"${reader.signedIn ? ` data-find="${esc(WORDS["find.back"])}"` : ""}>${BACK_ARROW}${esc(WORDS["fam.back"])}</a>`;
  const facts = [
    ...(b.category ? [`<span class="tag${tint(b.category)}">${esc(b.category)}</span>`] : []),
    ...(b.serves ? [`<span>${esc(serves(b.serves))}</span>`] : []),
    ...(b.time ? [`<span>${CLOCK}${esc(b.time)}</span>`] : []),
  ];
  const part = (heading: string, body: string) => `<h2 class="ghead">${esc(heading)}</h2>${body}`;
  // Two halves, which a wide window sets side by side (design/look.md, « One site, three widths »): the photos, the
  // title and the ingredients; then the steps, her tip and its story. On an iPhone they are no boxes at all.
  const left = [
    photosOf(r),
    `<h1 class="large">${draw(b.title)}</h1>`,
    facts.length ? `<p class="facts">${facts.join("")}</p>` : "",
    b.ingredients.length ? ingredientsPart(b.ingredients) : "",
  ].join("");
  const right = [
    b.steps.length ? stepsPart(b.steps) : "",
    b.tip ? part(WORDS["fam.tip"], `<p class="group say">${draw(b.tip)}</p>`) : "",
    b.story ? part(WORDS["card.story"], `<p class="say story">${draw(b.story)}</p>`) : "",
  ].join("");
  // With nothing for the second half, the page stays one column at every width.
  // The back row stands outside the two halves' block: nothing held in place can slide over it. What can be done with this recipe, in one place at its foot: « Partager » for any visitor — drawn
  // hidden, shown by the page's script — and, FOR HER ALONE, the way to this recipe in her kitchen: a plain link
  // carrying the recipe's public address word, never an internal id, drawn only in the branch that draws « Menu ».
  const acts = `<p class="acts"><button type="button" class="act" id="partager" hidden data-title="${esc(typo(b.title))}" data-copied="${esc(WORDS["fam.copied"])}">`
    + `${SHARE_MARK}<span class="act-word">${esc(WORDS["fam.share"])}</span></button>`
    // Hers are two, one road, two lines above her box: to correct it (`?recette=`), then to ask about it (`?question=`).
    + (reader.signedIn ? ([["recette", "fam.edit"], ["question", "fam.ask"]] as const).map(([to, words]) => `<a class="act" href="/cuisine/?${to}=${encodeURIComponent(r.slug)}">${esc(WORDS[words])}</a>`).join("") : "")
    + `<span class="unseen" id="partage-dit" role="status" aria-live="polite"></span></p><script src="${SHARE_PATH}" defer></script>`;
  const body = (right ? `<div class="cols"><div class="col-a">${left}</div><div class="col-b">${right}</div></div>${FITS_SCRIPT}` : left)
    // The switch that keeps the screen on stands beside « Étapes », so its script goes only where there are steps.
    // « Je l'ai faite » (cooked.ts), for a visitor only: she must not be told of her own cooking.
    + acts + (cooked && !reader.signedIn ? cookedTag() : "") + (b.steps.length ? AWAKE_TAG : "") + `<a class="group backrow" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a>`;
  return sitePage(`${b.title} – ${look.title ?? WORDS["fam.title"]}`, "recipe",
    `<header class="bar"><div class="bar-in${reader.signedIn ? " hbar on-recipe" : ""}">${reader.signedIn ? menuLink(reader.waiting) : ""}${back}${b.ingredients.length && b.steps.length ? BAR_PARTS : ""}</div></header><main class="page">${body}</main>${FOUND_SCRIPT}${b.ingredients.length || b.steps.length ? STOVE_SCRIPT : ""}`, look, reader);
}

/**
 * An address the site does not serve: the way back, and — for a recipe that was once there — `readers.gone`. Status 404.
 * In the home's own dress; where no look was read, the home every site has.
 */
export function missingPage(gone: boolean, look: Dressed = { ...AS_BUILT, home: SITE_HOME }): string {
  const name = look.title ?? WORDS["fam.title"], title = WORDS["fam.missing.title"].replace("{fam.title}", () => name);
  if (isLiving(look)) return withPreview(lostPage(title, WORDS[gone ? "readers.gone" : "readers.missing"], gone ? { cat: mascot("gone"), look } : { name, look }), name);
  // An address that never was has its own sentence (A.2 `readers.missing`, v2.68), under the site's name.
  // The mascot stands above the line of the recipe that is gone, and there alone: here its title, its line and the way
  // back are enough (the panel's verdict).
  const line = gone ? `${mascot("gone")}<p class="group emptyline">${esc(WORDS["readers.gone"])}</p>`
    : `<h1 class="large">${esc(name)}</h1><p class="group emptyline">${esc(WORDS["readers.missing"])}</p>`;
  // The one thing to do here is one button, in the page itself, under the line: no bar above it says it a second time.
  return withPreview(sitePage(title, "recipe",
    `<main class="page nothing">${line}<a class="group backrow" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a></main>`, look), name);
}

/** The site failed at this address: it says so, not that the page does not exist. Status 500. Nothing is read to draw it, and it asks for no file it needs (lost.ts): whatever failed may be what they stand on. */
export const faultPage = (): string => lostPage(WORDS["fam.title"], WORDS["readers.fault"], { name: WORDS["fam.title"] });

/** The site's look as every page draws it: the one she kept last, or the look as built (look/kept.ts). */
export const siteLook = async (env: Env): Promise<Dressed> => lookAs(env, await currentLook(env));
/** A look as a page draws it, with its variant's styles when this copy holds the variant (look/index.ts). */
export type Dressed = Drawn & { css?: string | null; noCover?: boolean; rowBack?: boolean; home?: string | null; themeKept?: boolean; lines?: boolean; clothes?: boolean };
/** `rowBack`: she asked for the row again. `noCover`: she asked for no picture (« aucune », stored as the empty string), which is not « she never chose » (null) — `drawn` reads both as no cover. `home`, `themeKept`, `lines`: the home it names, and whether she chose a colour, or lines, herself: read by living.ts alone. */
export const lookAs = (env: Env, row: LookRow | null): Dressed => { const d = drawn(row); return { ...d, css: variantCss(d.variant, env.TARI_ENV), noCover: row?.cover_recipe_id === "", rowBack: row?.cover_recipe_id === ROW_BACK, home: row?.home ?? SITE_HOME, themeKept: !!row?.theme, lines: row?.card_style === "ligne", clothes: wearable(env) && isLiving({ ...d, home: row?.home ?? SITE_HOME }) }; };
/** The look a preview asks for by its id — or the site's own when that is no look. */
export const lookAsked = async (env: Env, id: string | null): Promise<Dressed> => { const row = id ? await lookById(env, id) : null; return row ? lookAs(env, row) : siteLook(env); };

/** A reader's page for a phone signed in with her code is hers alone, and is never kept by a cache (§3, §4). */
const headers = (reader: Reader): Record<string, string> => (reader.signedIn ? { "cache-control": "private, no-store" } : {});

/**
 * One `vue` a path a minute at most, and only for a page that exists (§12) — written BEHIND the answer: nobody waits for
 * the site to note that she was read. A write that fails is tried once more, which can never make two rows
 * (the insert is conditional), and one that fails twice says so in the log.
 */
export function seen(ctx: ExecutionContext, env: Env, request: Request, path: string): void {
  const write = () => recipes.addBounded(env, "vue", { ua: (request.headers.get("user-agent") ?? "").slice(0, 300) }, path);
  ctx.waitUntil(write().catch(write).catch((e) => console.error(`vue lost: ${path}`, e instanceof Error ? e.message : String(e))));
  ctx.waitUntil(oneWindow(env)); // one dish's window, if one is missing: nothing on the page depends on it
}

/** The home. Its reads leave together — who is reading, the recipes, the look — and its reader waits for the slowest, not for their sum. */
export async function home(request: Request, env: Env, signedIn: Promise<Reader>, ctx: ExecutionContext, shelf: Promise<Shelf | null> = Promise.resolve(null)): Promise<Response> {
  const [reader, all, kept, firsts, examples] = await Promise.all([signedIn, recipes.published(env), siteLook(env), recipes.publishedFirst(env), shelf]);
  // The preview of a look not yet kept: the home asked with `?apercu=<look>` — for her signed-in
  // phone alone, never kept by a cache, and never counted as a reading of the site. Anyone else gets the site's look.
  const asked = new URL(request.url).searchParams, apercu = reader.signedIn ? asked.get("apercu") : null;
  const preview = apercu ? await lookById(env, apercu) : null;
  // `site=1`: the card is answered, and its picture is her site as it is now.
  const look = preview && !asked.has("site") ? lookAs(env, preview) : kept;
  // The card shows the part that changed: her home without its cover, unless a cover is what was proposed.
  const bare = preview !== null && !(await proposedCover(env, preview.id));
  // Her site drawn small in a look's card is the visitor's: no « Menu » in it (design/product.md). Nor does a card draw the newest recipe's picture, unless the row is the very thing proposed; and she may have asked for none, ever. An answered card (`site=1`) whose change was the top draws the top of her true home, the row included when she has no choice.
  const newest = look.noCover || (preview && (bare || (!look.rowBack && !asked.has("site")))) ? undefined : newestDish(all, firsts);
  const seenBy: Reader = apercu ? { signedIn: false, small: true } : reader;
  // In the card, what a visitor meets who has chosen nothing.
  const page = await homeOf(env, ctx, { all, firsts, reader: seenBy, look, examples: offered(env, examples, all.length, apercu ? null : phoneSays(request)) }, () => homePage(all, seenBy, bare ? { ...look, coverRecipeId: null } : look, newest));
  if (!preview) seen(ctx, env, request, "/");
  // A look's small site is nobody's to send: the router gives it the site's name alone.
  return html(preview ? page : withPreview(page, look.title ?? undefined, { origin: new URL(request.url).origin, path: "/", title: look.title ?? WORDS["fam.title"], says: WORDS["share.home"] }), 200, homeHeaders(reader, look));
}
/** This home is not the same on two phones: a visitor's is asked again each time, and by no one else's leave kept. */
const homeHeaders = (reader: Reader, look: Dressed): Record<string, string> => (reader.signedIn || !isLiving(look) ? headers(reader) : { "cache-control": "private, no-cache" });
/** The same with no recipe of hers, whatever is in her book: the demo's look at a first day (index.ts). It writes nothing. */
export async function emptyHome(request: Request, env: Env, reader: Reader, shelf: Shelf): Promise<Response> {
  const look = await siteLook(env), page = await homeOf(env, null, { all: [], firsts: [], reader, look, examples: offered(env, shelf, 0, phoneSays(request)) }, () => homePage([], reader, look));
  return html(page, 200, homeHeaders(reader, look));
}

/** A recipe's page: one wait for the database, everything it needs asked at once. */
export async function recipe(request: Request, env: Env, slug: string, signedIn: Promise<Reader>, ctx: ExecutionContext): Promise<Response> {
  const [reader, found, look] = await Promise.all([signedIn, recipes.publishedBySlug(env, slug), siteLook(env)]);
  if (!found) return html(missingPage(await recipes.withdrawnSlug(env, slug), look), 404);
  seen(ctx, env, request, `/recette/${slug}`);
  const page = await otherRecipe(env, ctx, found, look, recipePage(found, reader, look, cookedOn(env)));
  // A visitor's page is not hers since « Je l'ai faite »: asked again each time, as the home is.
  // The link's picture is a photo of the dish or none of hers: a page of paper, which `pictureOf` may give, is not one.
  return html(withPreview(page, look.title ?? undefined, { origin: new URL(request.url).origin, path: `/recette/${encodeURIComponent(slug)}`, title: found.body.title, says: factsLine(found.body), picture: dishPicture(dishOf(found), altOf("plat")) }), 200, reader.signedIn || !cookedOn(env) ? headers(reader) : { "cache-control": "private, no-cache" });
}

/** `<id>.jpg`, or `<id>-720.jpg` and `<id>-1200.jpg` for its small copies. */
const PHOTO_NAME = new RegExp(`^([0-9a-f]{32})(?:-(${SMALL}|${MIDDLE}))?\\.jpg$`);

/**
 * A photo of a published recipe, and no other: the stored, cleaned file, checked again at each read (§3, §4) — or a small
 * copy of it, behind the very same check.
 */
export async function photo(request: Request, env: Env, name: string): Promise<Response> {
  const [, id, small] = PHOTO_NAME.exec(name) ?? [];
  const sha = id ? await recipes.publicPhotoSha(env, id) : null;
  // A refusal is never kept: the photo may be published a minute later.
  const refused = () => html(missingPage(false), 404, { "cache-control": "no-store" });
  if (!id || !sha) return refused();
  const copy = small ? await smallPhoto(env, id, sha, request, true, small === String(MIDDLE) ? MIDDLE : SMALL) : null;
  const object = small ? copy?.object : await env.FILES.get(`photos/${sha}.jpg`, { range: request.headers, onlyIf: request.headers });
  if (!object) return refused();
  // Kept a day by the browser that has seen it, and by nothing between (every photo was asked again at
  // every page). An id never changes its picture, so what is kept is never out of date. The price, accepted: a recipe
  // she withdraws is refused here at once, to everyone; a phone that saw its photo may still hold it for a day.
  // The large one standing in for a small copy that could not be made is asked again each time: the small one may be there.
  const out = new Headers({ "content-type": "image/jpeg", etag: object.httpEtag, "cache-control": copy?.standIn ? "private, no-cache" : "private, max-age=86400" });
  if (!("body" in object)) return new Response(null, { status: 304, headers: out });
  const { body } = object as R2ObjectBody;
  const range = object.range as { offset?: number; length?: number } | undefined;
  if (request.headers.has("range") && range && range.offset !== undefined) {
    const length = range.length ?? object.size - range.offset;
    out.set("content-range", `bytes ${range.offset}-${range.offset + length - 1}/${object.size}`);
    return new Response(body, { status: 206, headers: out });
  }
  return new Response(body, { headers: out });
}
