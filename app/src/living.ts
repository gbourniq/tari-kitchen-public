// The living home, `vivante` (design/decisions.md): the plates a finger turns, the headings as tiles,
// the headings as blocks of colour. It is the site's home (`SITE_HOME`) unless a look names another (`look.home`), and the
// examples fill it until her own recipes do (examples/draw.ts). readers.ts asks here first and draws the home of
// before, `classique`, when a look names it, and whenever this one fails: a name this copy does not know, a photo's window that
// cannot be read, a drawing that throws. Those leave one event an hour, `accueil`, and never an error.
//
// It stands on the site's own page and sheets: the band, the title with its three taps, the cook, the search and its
// results are today's, and so is the page once printed. Its own sheet (living.css) and its one script
// (page/living.mjs) are two files that no other page asks for. It imports the readers' drawing functions and
// readers.ts imports it: only functions, each used once a page is asked for. Every word is words.ts's.

import { CHEF_WEBP } from "./chef";
import { THEME_COLOURS, scaled } from "./dress";
import { letterThumb } from "./drawing";
import { AWAKE_TAG } from "./awake";
import { EXAMPLES_CSS, NONE, label as word, pill, say, windowOfExample, type Frame, type Offer } from "./examples/draw";
import { FIRST, type Example } from "./examples/index";
import { BACK_ARROW, BAR_PARTS, CLOCK, FITS_SCRIPT, FOUND_SCRIPT, LOOK_PATH, STOVE_SCRIPT, byHeading, dishOf, ingredientsPart, serves, stepsPart, tint, draw, newestDish, pictureOf, sitePage, typo, type Dressed, type Newest, type Reader } from "./readers";
import { HOME_FIND_FROM, homeFind } from "./home-find";
import { ofTheDay, parisDay } from "./home-row";
import { GROUND, cookPath } from "./install";
import SHEET from "./living.css";
import { menuLink } from "./menu";
import SCRIPT from "./page/living.mjs";
import { esc } from "./pages";
import { withPaper } from "./paper";
import type { Published } from "./recipes";
import { rowTime } from "./row-time";
import { SMALL } from "./small";
import { windowsOf, type WindowRow } from "./window-kept";
import { WORDS } from "./words";

/** The homes this copy can draw, by the name a look holds. */
export const HOMES: readonly string[] = ["vivante"];
/** THE HOME A SITE HAS when no look names one: the one line that says it, for live as for the demo. */
export const SITE_HOME = "vivante";
/** The home of before, which a look may name: the way back. */
export const CLASSIC = "classique";
export const isLiving = (look: Dressed): boolean => !!look.home && HOMES.includes(look.home);

/** As served: without the comments, so that the 32 KB are what a phone receives. */
const LOOK = scaled(SHEET.replace(/\/\*[\s\S]*?\*\/\s*/g, "")), RUN = SCRIPT.replace(/\/\*\*[\s\S]*?\*\/ ?|^\s*\/\/.*\n/gm, "");
const named = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16);
export const LIVING_CSS = `/vivante-${named(LOOK)}.css`, LIVING_JS = `/vivante-${named(RUN)}.js`;
/** The cat that ends the home: a picture of its own, asked for by this home alone. */
export const CHEF_PATH = `/vivante-chef-${named(CHEF_WEBP)}.webp`;
/** Its files, or null for any other address. */
export function livingFile(path: string): Response | null {
  const [body, type] = path === LIVING_CSS ? [LOOK, "text/css; charset=utf-8"] : path === LIVING_JS ? [RUN, "text/javascript; charset=utf-8"]
    : path === CHEF_PATH ? [Uint8Array.from(atob(CHEF_WEBP), (c) => c.charCodeAt(0)), "image/webp"] : [];
  return body === undefined ? null : new Response(body, { headers: { "content-type": type!, "cache-control": "public, max-age=31536000, immutable" } });
}

type Windows = Map<string, WindowRow>;
/** A picture as this home draws it: at its small address, through its window. */
type Pic = { src: string; width: number; height: number; paper: boolean; window: Frame | undefined };
/** One dish on the home, hers or an example: where it leads, its picture, and the word on it (« Exemple », drawn already; nothing for hers). */
type Dish = { id: string; at: string; body: { title: string; category: string; time: string; ingredients: readonly { text: string }[] }; pic: Pic | null; label: string };
const EXAMPLE_AT = "/exemple/";
function ofHers(r: Published, windows: Windows): Dish {
  const p = pictureOf(r);
  return { id: r.id, at: at(r), body: r.body, label: "", pic: p ? { src: small(p.id), width: p.width, height: p.height, paper: p.kind === "recette papier", window: windows.get(p.id) } : null };
}
const ofExample = (e: Example): Dish => ({ id: e.id, at: EXAMPLE_AT + e.id, body: { ...e, ingredients: e.ingredients.map((text) => ({ text })) }, label: word(),
  pic: { src: `${EXAMPLE_AT}${e.id}-${SMALL}.jpg`, width: e.picture.width, height: e.picture.height, paper: false, window: windowOfExample(e.id) } });
/** Whether it may stand on a plate. */
const onPlate = (d: Dish | undefined): d is Dish & { pic: Pic } => !!d?.pic && !d.pic.paper;

/** The five grounds (living.css), and the headings each is for; a heading of hers that is not here takes one by its letters. */
const GROUNDS = ["jaune", "orange", "rouge", "rose", "prune"];
const GROUND_OF: Record<string, string> = {
  "entrées": "jaune", soupes: "orange", confitures: "orange", plats: "rouge", sauces: "rouge",
  "apéritifs": "rose", desserts: "rose", boissons: "prune", accompagnements: "prune",
};
export const groundOf = (heading: string): string => GROUND_OF[heading.toLowerCase()] ?? GROUNDS[[...heading].reduce((n, c) => n + c.charCodeAt(0), 0) % GROUNDS.length]!;

/** A number as the styles take it: four decimals at most. */
const n4 = (v: number) => String(Math.round(v * 1e4) / 1e4);
const sure = (w: Frame | undefined): w is Frame & { x: number; y: number; w: number; h: number; r: number } => w !== undefined && w.sure === 1 && !!w.w && !!w.h && w.x !== null && w.y !== null && w.r !== null;
/** What the sheet needs to show a dish through its window; « not sure »: the whole photo, its corners round. */
export function framed(p: { width: number; height: number }, w: Frame | undefined): { style: string; turns: number } {
  if (!sure(w)) return { style: `--x:0;--y:0;--w:1;--h:1;--a:${n4(p.width / p.height)};--r:min(22px,12%)`, turns: 0 };
  const a = (w.w * p.width) / (w.h * p.height);
  // A round plate rolls; an oval, a tin or a glass only tips.
  return { style: `--x:${n4(w.x)};--y:${n4(w.y)};--w:${n4(w.w)};--h:${n4(w.h)};--a:${n4(a)};--r:${n4(w.r * 100)}%`, turns: w.r >= .5 && a > .87 && a < 1.15 ? 75 : 22 };
}

/** A dish on its shade, through its window: the one element of the plates of the home and of the top of a recipe, which travels between them. `label`: beside the window and not in it, so it travels and never turns. */
const plate = ({ style, turns }: { style: string; turns: number }, img: string, label = "") => `<span class="plat" style="${style}" data-t="${turns}"><i></i><span class="vue">${img}</span>${label}</span>`;

const at = (r: Published) => `/recette/${encodeURIComponent(r.slug)}`;
const small = (id: string) => `/photo/${id}-${SMALL}.jpg`;
/**
 * Written into the page, inside the row: every photo but the first is held back until it is about to show. In its place,
 * one clear dot (as page/home-row.mjs, and for its reason). It needs nothing of page/living.mjs, which may never come.
 */
const HOLD_SCRIPT = `<script>(function(){var t=document.querySelector('.tour'),eye=new IntersectionObserver(function(seen){seen.forEach(function(e){if(!e.isIntersecting)return;`
  + `var im=e.target.querySelector('img');eye.unobserve(e.target);im.loading='eager';im.src=im.getAttribute('data-p');im.removeAttribute('data-p');});},{root:t,rootMargin:'0px 60px'});`
  + `t.querySelectorAll('li+li .plat').forEach(function(p){var im=p.querySelector('img');im.setAttribute('data-p',im.getAttribute('src'));`
  + `im.src='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';eye.observe(p);});})();</script>`;

/**
 * After it: the row in the order of its width and at the plate she left in front (`rang`, page/living.mjs), on its
 * ground, before the first drawing — the dish that comes back from its recipe lands on it. `data-k`: how many
 * plates now stand before the newest. page/living.mjs finds all this done.
 */
const PLACE_SCRIPT = `<script>(function(){var t=document.querySelector('.tour'),g=document.querySelector('.fonds'),n=t.children.length,k=n>3&&innerWidth>699?2:0,i,at;`
  + `for(i=0;i<k;i++)[t,g].forEach(function(r){if(r.lastElementChild)r.prepend(r.lastElementChild);});t.dataset.k=k;`
  + `at=((history.state&&history.state.rang||0)+k)%n;t.scrollLeft=at*t.firstElementChild.offsetWidth;for(i=1;i<=at&&g.children[i];i++)g.children[i].style.opacity=1;})();</script>`;

/** The plates: the first alone is asked for with the page. Without any script the row still slides, each photo asked for by the browser as it comes near. `first`: the switch, before them. */
function stage(plates: { dish: Dish & { pic: Pic }; latest: boolean }[], hers: boolean, first: string, alone: boolean): string {
  const slides = plates.map(({ dish: d, latest }, i) => {
    const { title, category } = d.body, size = ` alt="" width="${d.pic.width}" height="${d.pic.height}" draggable="false"`;
    const img = `<img src="${d.pic.src}"${size}${i === 0 ? ` fetchpriority="high"` : ` loading="lazy" decoding="async"`}>`;
    const line = latest ? esc(WORDS["fam.latest"]) : draw(category);
    return `<li class="${i ? "" : "une"}${hers ? "" : ` ${groundOf(category)}`}"><a href="${d.at}"><span class="place">${plate(framed(d.pic, d.pic.window), img, d.label)}</span>`
      + `<span class="mots">${line ? `<span class="quoi">${line}</span>` : ""}<span class="nom${title.length > 20 ? " lg" : ""}">${draw(title)}</span><span class="voir">${esc(WORDS["fam.see"])}</span></span></a></li>`;
  }).join("");
  const grounds = hers ? "" : plates.map((p) => `<i class="${groundOf(p.dish.body.category)}"></i>`).join("");
  const arrow = (way: "back" | "next") => `<button type="button" class="go ${way}" aria-label="${esc(WORDS[`fam.plate.${way}`])}" hidden><span>${esc(WORDS[`fam.plate.${way}`])}</span></button>`;
  return `<div class="scene-v${alone ? " toutes" : ""}"><div class="fonds" aria-hidden="true">${grounds}</div>${first}<ul class="tour" role="list">${slides}</ul>${plates.length > 1 ? arrow("back") + arrow("next") + HOLD_SCRIPT + PLACE_SCRIPT : ""}</div>`;
}

/** A recipe under its heading: the row of today's home, its dish in its window. The search copies it as it is. */
function item(d: Dish, findable: boolean): string {
  const { title, ingredients } = d.body, p = d.pic, later = ` loading="lazy" decoding="async"`, time = rowTime(d.body.time), frame = p && framed(p, p.window).style;
  const thumb = !p ? letterThumb(title, d.body.category, "", later)
    : p.paper ? `<span class="thumb paper pz"><img src="${p.src}" alt="" width="54" height="72"${later}></span>`
      : `<span class="thumb dish pz vu" style="${frame}"><img src="${p.src}" alt="" width="${p.width}" height="${p.height}"${later}></span>`;
  const carried = findable ? ` data-ing="${esc(ingredients.map((i) => typo(i.text)).join("\n"))}"` : "";
  // « Exemple · 1 h 30 »: under a plate the sheet puts the word on it, at its lower edge, which its shape says.
  const said = d.label ? `${d.label.replace(">", ` style="${frame}">`)}${time ? `<i> · </i>${esc(time)}` : ""}` : esc(time ?? "");
  return `<li><a class="rrow" href="${d.at}"${carried}>${thumb}<span class="rtext"><span class="rtitle">${draw(title)}</span>${said ? `<span class="rsub">${said}</span>` : ""}</span></a></li>`;
}

/**
 * Written into the page after the headings: those she had opened (page/living.mjs keeps them in the tab's own history
 * entry, `plis`) are open again before the browser puts her back where she was reading.
 */
const OPEN_SCRIPT = `<script>(function(){var plis=history.state&&history.state.plis||[];document.querySelectorAll('.suite').forEach(function(f,i){if(plis.indexOf(i)>=0)f.open=true;});})();</script>`;

/** Under a heading, six are shown; the others behind one touch, in their place (a `details`: it opens without the script). */
const SHOWN = 6;
const TILES_FROM = 3;

/** What ends the home: the orange again, the word, the way back up (a link: it holds without any script), and he. */
const END = () => `<div class="bout" id="bout"><p>${say(WORDS["fam.end"])}</p><a href="#titre">${esc(WORDS["fam.top"])}</a>`
  + `<span aria-hidden="true"><img src="${CHEF_PATH}" alt="" width="180" height="180" loading="lazy" decoding="async"></span></div>`;

/** The orange of this home's top (living.css, `--band`), in the four looks: the phone's frame takes it. */
const TOP = GROUND;

export type Drawing = { all: Published[]; firsts: string[]; reader: Reader; look: Dressed; examples?: Offer; now?: Date };

/** How many plates at most, and how many of them may be examples. Two of the first twelve never are: a quiche its photo cuts, a tall glass. */
const PLATES = 6, EXAMPLES_ON = 5, NOT_ON_PLATES = ["quiche-aux-lardons", "cassis"];
/** Under this many recipes on the page, a dish that stands on a plate is not drawn again under its heading (G). */
const TWICE_FROM = 4;

/** Those on the plates: hers as they always were, then, in the places she has not filled, the day's among ten examples. The one she chose stands alone; she may have asked for none. */
function plated({ all, firsts, look, now = new Date() }: Drawing, dishes: Map<string, Dish>, examples: Offer): { dish: Dish & { pic: Pic }; latest: boolean }[] {
  const chosen = look.coverRecipeId ? all.find((r) => r.id === look.coverRecipeId && dishOf(r)) : undefined;
  if (!chosen && look.noCover) return [];
  const newest: Newest | undefined = chosen ? undefined : newestDish(all, firsts, 1), day = parisDay(now);
  const hers = chosen ? [chosen] : newest ? [newest.recipe, ...ofTheDay(newest.older, day)] : [];
  const others = chosen || !examples.on ? [] : ofTheDay(examples.shown.filter((e) => FIRST.includes(e.id) && !NOT_ON_PLATES.includes(e.id)), day).slice(0, Math.min(EXAMPLES_ON, PLATES - hers.length));
  return [...hers.map((r) => dishes.get(r.id)), ...others.map(ofExample)].flatMap((dish, i) => (onPlate(dish) ? [{ dish, latest: i === 0 && newest?.newest === true }] : []));
}

/** What a home with nothing on it says: to a visitor one line; on a phone two, and the button they name. */
const emptyBook = (signedIn: boolean) => (signedIn
  ? `<p>${say(WORDS["fam.empty.hers"])}</p><p>${say(WORDS["fam.empty.how"].replace("{fam.mine}", WORDS["fam.mine"])).replace(/\p{L}+(?:-\p{L}+)+/gu, `<span style="white-space:nowrap">$&</span>`)}</p><a class="voir" href="/cuisine/">${esc(WORDS["fam.mine"])}</a>`
  : `<p>${say(WORDS["fam.empty"])}</p>`);

/** The home itself. Its headings are readers.ts's (`byHeading`), so that the two homes cannot differ on their order. */
export function livingPage(drawing: Drawing, windows: Windows, door: string): string {
  const { all, reader, look } = drawing, examples = drawing.examples ?? NONE, name = look.title ?? WORDS["fam.title"], hers = look.themeKept === true;
  const mine = all.map((r) => ofHers(r, windows)), headings = new Map(mine.map((d) => [d.body.category.toLowerCase(), d.body.category]));
  // An example goes under the heading as she writes it.
  const lent = examples.on ? examples.shown.map(ofExample).map((d) => ({ ...d, body: { ...d.body, category: headings.get(d.body.category.toLowerCase()) ?? d.body.category } })) : [];
  const page = [...mine, ...lent], findable = page.length >= HOME_FIND_FROM && !reader.small, plates = plated(drawing, new Map(mine.map((d) => [d.id, d])), examples);
  const once = page.length < TWICE_FROM && plates.length > 0, groups = byHeading(once ? page.filter((d) => !plates.some((p) => p.dish.id === d.id)) : page);
  const colour = (heading: string) => (hers ? "" : ` ${groundOf(heading)}`), isLent = (d: Dish) => d.label !== "";
  const counted = (n: number, one: string, many: string) => (n ? `<span>${esc(n === 1 ? one : many.replace("{n}", String(n)))}</span>` : "");
  // An odd number of tiles: the full line goes to the heading with the most recipes (the first of equals).
  const titled = groups.filter(([heading]) => heading), most = titled.length % 2 ? titled.reduce((a, b) => (b[1].length > a[1].length ? b : a)) : null;
  const tiles = titled.length < TILES_FROM ? "" : `<nav class="tuiles${lent.length ? " deux" : ""}" aria-labelledby="t-v"><h2 class="ghead" id="t-v">${esc(WORDS["fam.back"])}</h2><ul role="list">`
    + groups.map(([heading, some], i) => {
      // The newest dish of the heading whose window is known, else its newest photo of a dish, else none; hers before an example's.
      const own = some.filter((d) => !isLent(d)), of = (list: Dish[]) => { const dishes = list.filter(onPlate); return (dishes.find((d) => sure(d.pic.window)) ?? dishes[0])?.pic; }, shown = of(own) ?? of(some);
      return !heading ? "" : `<li${most?.[0] === heading ? ` class="plein"` : ""}><a class="tuile${colour(heading)}" href="#g-${i}"><b${[...heading].length > 11 ? ` class="lg"` : ""}>${esc(heading)}</b>${counted(own.length, WORDS["fam.count.one"], WORDS["fam.count"])}${counted(some.length - own.length, WORDS["ex.count.one"], WORDS["ex.count"])}`
        + `${shown ? `<span class="thumb vu" style="${framed(shown, shown.window).style}"><img src="${shown.src}" alt="" width="${shown.width}" height="${shown.height}" loading="lazy" decoding="async"></span>` : ""}</a></li>`;
    }).join("") + `</ul></nav>`;
  const list = (some: Dish[], plain: boolean) => `<ul class="group rows${plain ? "" : " plats"}">${some.map((d) => item(d, findable)).join("")}</ul>`;
  const sections = groups.map(([heading, some], i) => {
    const long = some.length > SHOWN, rest = some.slice(SHOWN);
    const more = !some.some(isLent) ? esc(WORDS["fam.all"].replace("{n}", String(some.length))) : say(rest.length === 1 ? WORDS["ex.more.one"] : WORDS["ex.more"].replace("{n}", String(rest.length)));
    return `<section class="cat${colour(heading)}"${heading ? ` aria-labelledby="g-${i}"` : ""}>${heading ? `<h2 class="ghead" id="g-${i}">${esc(heading)}</h2>` : ""}${list(some.slice(0, SHOWN), long || look.lines === true)}`
      + (long ? `<details class="suite"><summary>${more}</summary>${list(rest, true)}</details>` : "") + `</section>`;
  }).join("");
  const first = examples.pill && !reader.small ? pill(examples.on) : "", bare = page.length === 0;
  const top = plates.length ? stage(plates, hers, first, once) : first ? `<div class="scene-v nue"><div class="fonds" aria-hidden="true"></div>${first}</div>` : "";
  const drawn = sitePage(name, "home", `${reader.signedIn ? `<header class="bar"><div class="bar-in hbar">${menuLink(reader.waiting)}</div></header>` : ""}<main class="page" style="--cook:url(${cookPath()})">`
    // The cook as a true element, in the place of the drawn one: the title's markup, the door, is as it was.
    + `<div class="titleline" id="titre"><h1 class="large${[...name].length > 20 ? " long" : ""}">${esc(name)}</h1><span class="chat" aria-hidden="true"><img src="${cookPath()}" alt="" width="250" height="336"></span></div>${findable ? homeFind(examples.on) : ""}`
    + `${top}${tiles}${sections}${bare ? `<section class="cat vide">${emptyBook(reader.signedIn)}</section>` : reader.small ? "" : END()}`
    // The band at the top hangs on a heading (site-top.css): where every dish is on a plate, there is none to draw.
    + `${bare || sections ? "" : `<i class="cat" style="display:none"></i>`}</main>${sections.includes("<details") ? OPEN_SCRIPT : ""}${door}`, { ...look, cardStyle: "ligne" }, reader, TOP);
  return worn(drawn, TOP).replace(`<body class="home `, `<body class="home vivante `);
}

/** Which ground is behind the page (living.css, `--haut`): the first screen's, or the foot's; on a page shorter than two screens, at half of its way. */
const TOP_GROUND = `<script>(function(){var d=document.documentElement;addEventListener('scroll',function(){d.classList.toggle('bas',scrollY>Math.max(0,Math.min(innerHeight,(d.scrollHeight-innerHeight)/2)));},{passive:true});})();</script>`;

/** Its sheet just after the site's, so that a wish's variant, written after both, still wins; on the home, its script beside it.
 * Before them, for a browser that knows it: nothing is drawn until the page's end (`#bout`) is read. Without it Chrome
 * drew a home whose row had not come yet, and the dish that came back found no place to land on. */
const worn = (page: string, haut: string, script = `<script src="${LIVING_JS}" defer></script>`): string => page.replace(`<link rel="stylesheet" href="${LOOK_PATH}">`, (site) =>
  `${site}${page.includes(` id="bout"`) ? `<link rel="expect" href="#bout" blocking="render">` : ""}<link rel="stylesheet" href="${LIVING_CSS}">${/class="(?:x-on|ex)"/.test(page) ? `<link rel="stylesheet" href="${EXAMPLES_CSS}">` : ""}${TOP_GROUND}${script}`).replace("<html ", `<html style="--haut: ${haut}" `);

/** This home, or null: readers.ts then draws today's. `ctx` null: nothing may be written (apercu.ts). */
export async function otherHome(env: Env, ctx: ExecutionContext | null, drawing: Drawing, draws: (windows: Windows) => string): Promise<string | null> {
  const { all, look } = drawing;
  if (!look.home || look.home === CLASSIC) return null;
  try {
    if (!HOMES.includes(look.home)) throw new Error("a home this copy does not know");
    return draws(await windowsOf(env, all.flatMap((r) => pictureOf(r)?.id ?? [])));
  } catch (e) { return failed(env, ctx, look.home, e); }
}

/** One event an hour for the whole site, behind the answer; a write that fails says so in the log. */
function failed(env: Env, ctx: ExecutionContext | null, home: string, e: unknown): null {
  const cause = (e instanceof Error ? e.message : String(e)).slice(0, 200);
  ctx?.waitUntil(env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'accueil', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'accueil' AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour'))`).bind(JSON.stringify({ home: home.slice(0, 40), cause })).run()
    .catch((lost) => console.error("accueil", lost instanceof Error ? lost.message : String(lost))));
  return null;
}

/**
 * Written at the end of the coloured part of a recipe. From 1,100 px that part is held at the left (`tenu`) while the
 * recipe goes by, only if the window holds it whole. The bar has its ground until the dish has gone up (`passe`), or
 * when the part is not held. And the dish, written whole (`entiere`), is seen through its window from here on: what
 * crops it is what opens it, so it is never cropped with no way to see it whole.
 */
const TOP_SCRIPT = `<script>(function(){var b=document.body.classList,h=document.querySelector('.haut'),bar=document.querySelector('header.bar'),f=h.querySelector('.hero'),d=h.querySelector('.entiere .plat'),m=f||h.querySelector('h1');`
  + `function look(){bar.classList.toggle('passe',innerWidth>1099?!b.contains('tenu'):m.getBoundingClientRect().bottom<=bar.getBoundingClientRect().bottom);}`
  + `function fit(){var wide=innerWidth>1099,page=h.closest('.page').style;b.toggle('tenu',wide);if(wide&&h.scrollHeight>h.clientHeight+1)b.remove('tenu');`
  + `page.minHeight=wide&&!b.contains('tenu')?h.offsetHeight+'px':'';look();}`
  + `function turn(){d.setAttribute('aria-expanded',String(f.classList.toggle('entiere')));fit();}`
  + `if(d){d.tabIndex=0;d.setAttribute('role','button');turn();d.addEventListener('click',turn);`
  + `d.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();turn();}});}`
  + `fit();addEventListener('resize',fit);addEventListener('scroll',look,{passive:true});})();</script>`;
/** The dish at the top of a recipe, whole until TOP_SCRIPT crops it by its window. */
const hero = (p: { width: number; height: number }, w: Frame | undefined, img: string, label = "") =>
  `<figure class="hero ${sure(w) ? "entiere" : "seule"}" style="--p:${n4(p.width / p.height)}">${plate(framed(p, w), img, label)}</figure>`;
/** The page of a recipe or of an example on its heading's ground, hers once she has chosen a colour: its sheets, its class, the phone's frame. */
function onGround(page: string, heading: string, look: Dressed): string {
  const ground = look.themeKept ? "" : groundOf(heading);
  const frame = ground ? new RegExp(`\\.${ground} \\{ --c: (#\\w+)`).exec(SHEET)![1]! : (THEME_COLOURS[look.theme] ?? THEME_COLOURS.gris!).hers;
  return worn(page, frame, "").replace(`<body class="recipe `, `<body class="recipe pleine ${ground ? `${ground} ` : ""}`)
    .replace(/(<meta name="theme-color" content=")[^"]*/, `$1${frame}`);
}
/** The page readers.ts drew, in three: up to its first photo, the photos, its title and its line of facts. */
const RECIPE = /(<main class="page">(?:<div class="cols"><div class="col-a">)?)([\s\S]*?)<h1 class="large">([\s\S]*?<\/h1>(?:<p class="facts">[\s\S]*?<\/p>)?)/;
/**
 * A recipe's page under this home: the page readers.ts drew, its first photo, its title and its facts on its
 * heading's ground — hers once she has chosen a colour —, the dish through its window; the other photos after her
 * story; at its end « Bon appétit ! » over what can be done with it. Every recipe has it, a photo or none.
 */
export async function otherRecipe(env: Env, ctx: ExecutionContext, r: Published, look: Dressed, page: string): Promise<string> {
  return withPaper(await ofThisHome(env, ctx, r, look, page), r.photos); // in either home, a page of paper opens (paper.ts)
}
async function ofThisHome(env: Env, ctx: ExecutionContext, r: Published, look: Dressed, page: string): Promise<string> {
  if (!look.home || look.home === CLASSIC) return page;
  try {
    if (!HOMES.includes(look.home)) throw new Error("a home this copy does not know");
    const [first] = r.photos, windows = await windowsOf(env, first?.kind === "plat" ? [first.id] : []);
    const window = first && windows.get(first.id);
    let others = "";
    const drawn = page.replace(RECIPE, (_, start: string, photos: string, name: string) => {
      const [dish, ...more] = photos.match(/<img [^>]*>/g) ?? [];
      others = more.map((img) => img.replace("<img ", `<img loading="lazy" decoding="async" `)).join("");
      const top = first && dish ? hero(first, window, dish) : "";
      return `${start}<div class="haut">${top}<h1 class="large${r.body.title.length > 20 ? " long" : ""}">${name}${TOP_SCRIPT}</div>`;
    });
    const ended = drawn.replace(/(<p class="acts">[\s\S]*<\/a>)<\/main>/, (_, acts: string) =>
      `${others && `<div class="autres">${others}</div>`}<div class="bout" id="bout"><p>${say(WORDS["fam.end"])}</p>${acts}</div></main>`);
    if (drawn === page || ended === drawn) throw new Error("a recipe's page that is not the one known here");
    return onGround(ended, r.body.category, look);
  } catch (e) { failed(env, ctx, look.home, e); return page; }
}

/**
 * An example's page: a recipe's page of this home with what it is said on its picture, under it and in a box;
 * nothing to share, nothing to correct. On her signed-in phone the box holds her two buttons, plain forms (the calls:
 * examples/kept.ts); on one she has `removed`, the way to put it back.
 */
export function examplePage(e: Example, look: Dressed, reader: Reader, removed = false): string {
  const src = EXAMPLE_AT + e.id, said = say(WORDS[e.picture.made_by === "IA" ? "ex.photo.ai" : "ex.photo"]), { width, height } = e.picture;
  const back = (more: string) => `<a class="${more}" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a>`;
  const facts = [e.category && `<span class="tag${tint(e.category)}">${esc(e.category)}</span>`, e.serves && `<span>${esc(serves(e.serves))}</span>`, e.time && `<span>${CLOCK}${esc(e.time)}</span>`].join("");
  const button = (to: string, words: "ex.make" | "ex.remove" | "ex.back", kind = "") => `<form method="post" action="/cuisine/api/exemples/${e.id}/${to}"><button class="btn${kind}">${say(WORDS[words])}</button></form>`;
  const img = `<img src="${src}.jpg" alt="${said}" width="${width}" height="${height}" style="background: url(${src}-${SMALL}.jpg) center / cover no-repeat">`;
  const body = `<header class="bar"><div class="bar-in${reader.signedIn ? " hbar on-recipe" : ""}">${reader.signedIn ? menuLink(reader.waiting) : ""}${back(`back"${reader.signedIn ? ` data-find="${esc(WORDS["find.back"])}` : ""}`)}${BAR_PARTS}</div></header><main class="page">`
    + `<div class="haut">${hero(e.picture, windowOfExample(e.id), img, word())}<p class="x-photo" aria-hidden="true">${said}</p><h1 class="large${e.title.length > 20 ? " long" : ""}">${draw(e.title)}</h1><p class="facts">${facts}</p>${TOP_SCRIPT}</div>`
    + `<div class="x-box"><p${removed ? ` role="status"` : ""}>${say(WORDS[removed ? "ex.removed" : "ex.page"])}</p>`
    + `${!reader.signedIn ? "" : removed ? button("remettre", "ex.back", " main") : button("copie", "ex.make", " main") + button("enlever", "ex.remove")}</div>`
    + `<div class="cols"><div class="col-a">${ingredientsPart(e.ingredients.map((text) => ({ text })))}</div><div class="col-b">${stepsPart(e.steps)}</div></div>${FITS_SCRIPT}`
    + `<div class="bout" id="bout"><p>${say(WORDS["fam.end"])}</p>${AWAKE_TAG}${back("group backrow")}</div></main>${FOUND_SCRIPT}${STOVE_SCRIPT}`;
  return onGround(sitePage(`${WORDS["ex.mark"]} : ${e.title} – ${look.title ?? WORDS["fam.title"]}`, "recipe", body, look, reader), e.category, look);
}
