// The living home, `vivante` (app/src/living.ts; design/decisions.md and D): who sees it, when
// today's home stands in its place, what it draws from 4 recipes to 200, her five settings, and the contrast of its
// grounds read from its sheet. How it looks and moves is a browser's to say. Every recipe, photo and window is made up.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { THEME_COLOURS } from "../src/dress";
import { DRAWING_FILES } from "../src/drawing-files";
import { homeOf, homePage, lookAs, recipePage, type Dressed, type Reader } from "../src/readers";
import { newId } from "../src/ids";
import { cookPath } from "../src/install";
import worker from "../src/index";
import SHEET from "../src/living.css";
import { CHEF_PATH, CLASSIC, HOMES, LIVING_CSS, LIVING_JS, SITE_HOME, otherRecipe } from "../src/living";
import { HOME_OFFER } from "../src/look/home-offer";
import type { LookRow } from "../src/look/settings";
import SCRIPT from "../src/page/living.mjs";
import { readBody, type Published } from "../src/recipes";
import { METHOD } from "../src/window";
import { windowOf, windowsOf } from "../src/window-kept";
import { tie } from "../src/tie";
import { WORDS } from "../src/words";
import { COOKIE, addHerKey, anon, rows } from "./helpers";

beforeAll(addHerKey);
// The letter's tests, whatever drawings ship: the drawings in its place are test/drawing.test.ts's.
for (const name of Object.keys(DRAWING_FILES)) delete DRAWING_FILES[name];

const VISITOR: Reader = { signedIn: false }, NOW = new Date("2026-12-25T12:00:00Z");
const HEADINGS = ["Plats", "Desserts", "Entrées", "Soupes", "Boissons"];
const made = (n: number, category = HEADINGS[n % 5]!, kind: string | null = "plat", more: object = {}): Published => ({
  id: `made-up-${n}`, slug: `made-up-${n}`, body: { ...readBody({}), title: `Made-up dish ${n}`, category, ...more },
  photos: kind ? [{ id: `p-${n}`, kind, width: 1200, height: 900 }] : [],
}) as unknown as Published;
const book = (n: number) => Array.from({ length: n }, (_, i) => made(n - i));
const row = (over: Partial<LookRow> = {}): LookRow => ({ id: newId(), theme: null, title: null, cover_recipe_id: null, text_size: null, card_style: null, variant: null, home: "vivante", proposed_by: "elle", wish_id: null, at: "2026-12-25T00:00:00.000Z", ...over });
const look = (over: Partial<LookRow> = {}): Dressed => lookAs(env, row(over));

/** What the site answers for these recipes, what it wrote, and today's home beside it. */
async function drawn(all: Published[], over: Partial<LookRow> = {}, reader = VISITOR, e: Env = env) {
  const ctx = createExecutionContext(), l = look(over), today = "TODAY";
  const page = await homeOf(e, ctx, { all, firsts: all.map((r) => r.id), reader, look: l, now: NOW }, () => today);
  await waitOnExecutionContext(ctx);
  return page;
}
const signed = (path: string) => anon(path, { headers: { cookie: COOKIE } });
const events = () => rows<{ data: string }>("SELECT data FROM event WHERE kind = 'accueil' ORDER BY id");
const plates = (page: string) => [...page.matchAll(/<span class="plat" [\s\S]*?<\/a>/g)].map((m) => m[0]);
const headings = (page: string) => page.split(`<section class="cat`).slice(1);
const linked = (part: string) => [...part.matchAll(/href="\/recette\/([^"]+)"/g)].map((m) => m[1]);

describe("who is given today's home", () => {
  it("a look that names it, `classique`; with no name, this home, however few its recipes and its photos: nothing written", async () => {
    expect(await drawn(book(20), { home: CLASSIC })).toBe("TODAY");
    for (const all of [[], book(1), [made(10, "Plats", null), made(11, "Plats", "recette papier")], book(20)]) expect(await drawn(all, { home: null })).toContain(`<body class="home vivante `);
    expect(await events()).toEqual([]);
  });

  it("an unknown name, windows that cannot be read, a drawing that throws: today's, and one event an hour among them all; nothing at all under his key", async () => {
    const broken = { ...env, DB: new Proxy(env.DB, { get(t, p) {
      if (p === "prepare") return (sql: string) => t.prepare(sql.includes("photo_window") ? "SELECT made_up FROM nowhere" : sql);
      const v = Reflect.get(t, p) as unknown;
      return typeof v === "function" ? v.bind(t) : v;
    } }) } as Env;
    expect(await homeOf(env, null, { all: book(9), firsts: [], reader: VISITOR, look: look({ home: "inconnue" }) }, () => "TODAY")).toBe("TODAY");
    expect(await events()).toEqual([]);
    expect(await drawn(book(9), { home: "inconnue" })).toBe("TODAY");
    expect(await drawn(book(9), {}, VISITOR, broken)).toBe("TODAY");
    expect(await drawn([...book(9), { ...made(99), slug: "\ud800" }])).toBe("TODAY"); // an address that cannot be written
    expect((await events()).map((e) => JSON.parse(e.data))).toEqual([{ home: "inconnue", cause: "a home this copy does not know" }]);
  });
});

describe("the home, from 4 recipes to 200", () => {
  it.each([4, 7, 46, 200])("%i recipes: every one is there once under its heading, six plates at most, the first alone asked for with the page", async (n) => {
    const all = book(n), page = await drawn(all);
    expect(headings(page).flatMap(linked).sort()).toEqual(all.map((r) => r.slug).sort());
    expect(plates(page)).toHaveLength(Math.min(6, n));
    expect(page.match(/<h1/g)).toHaveLength(1);
    expect(page).toContain(`<div class="titleline" id="titre"><h1 class="large">${WORDS["fam.title"]}</h1><span class="chat" aria-hidden="true"><img src="${cookPath()}" alt="" width="250" height="336"></span></div>`);
    const now = page.match(/<img [^>]*>/g)!.filter((i) => !i.includes(`loading="lazy"`) && !i.includes(cookPath())); // the cook: the top is drawn with him
    expect(now).toEqual([expect.stringContaining(`src="/photo/p-${n}-720.jpg"`)]);
    // Each plate has its photo's true address in the page: nothing waits for the script's file to know it.
    for (const p of plates(page)) expect(p).toMatch(/<img src="\/photo\/p-\d+-720\.jpg"/);
    for (const part of headings(page)) {
      const total = linked(part).length;
      expect(part.includes("<details"), `${total}`).toBe(total > 6);
      expect(part.includes(`rows plats`)).toBe(total <= 6);
      if (total > 6) {
        expect(linked(part.split("<details")[0]!)).toHaveLength(6);
        expect(part).toContain(`<summary>${WORDS["fam.all"].replace("{n}", String(total))}</summary>`);
      }
    }
    expect(page.includes("history.state.plis"), "what opens again the headings she had opened").toBe(page.includes("<details"));
    expect(page.match(/id="hfind"/g)).toHaveLength(1); // the site's own search, whole
  });

  it("the headings: in the meal's order, on tiles too, with how many; a tile leads to its heading on the same page; none under three headings", async () => {
    const page = await drawn(book(11)), tiles = [...page.matchAll(/<a class="tuile[^"]*" href="#(g-\d+)"><b[^>]*>([^<]*)<\/b><span>([^<]*)</g)].map((m) => [m[2], m[3], m[1]]);
    expect(tiles.map(([name]) => name)).toEqual(["Entrées", "Soupes", "Plats", "Desserts", "Boissons"]);
    expect(tiles.map(([, many]) => many)).toEqual(["2 recettes", "2 recettes", "2 recettes", "3 recettes", "2 recettes"]);
    for (const [name, , id] of tiles) expect(page).toContain(`<h2 class="ghead" id="${id}">${name}</h2>`);
    expect(await drawn([made(9, "Entrées"), ...[1, 2, 3, 4].map((n) => made(n, "Plats")), made(5, "Desserts")])).toContain(`<span>${WORDS["fam.count.one"]}</span>`);
    const two = await drawn(book(8).map((r, i) => made(i, i % 2 ? "Plats" : "Desserts"))), one = await drawn(book(8).map((_, i) => made(i, "Plats")));
    for (const few of [two, one]) { expect(few).not.toContain("tuile"); expect(plates(few)).toHaveLength(6); }
  });

  it("« Dernière recette » is said of the first plate, and only when it is true; her sentence is nowhere", async () => {
    const story = { story: "A made-up story, whole." }, all = [made(9, "Plats", "plat", story), ...book(6)];
    const page = await drawn(all);
    expect(plates(page).map((p) => p.includes(WORDS["fam.latest"]))).toEqual([true, false, false, false, false, false]);
    expect(page).not.toContain("A made-up story");
    expect(await drawn([made(9, "Plats", null), ...book(6)])).not.toContain(WORDS["fam.latest"]);
    expect(plates(page).every((p) => p.includes(`<span class="voir">${WORDS["fam.see"]}</span>`))).toBe(true);
  });

  it("a recipe with no photo, one with a paper page alone, no heading, a title of forty letters, words with signs in them", async () => {
    const title = "Le carnet made-up de tous les curieux la";
    expect([...title]).toHaveLength(40);
    const page = await drawn([...book(6), made(20, "Plats", null), made(21, "Plats", "recette papier"), made(22, "", "plat", { title: "Made-up <b> dish" })], { title });
    expect(page).toContain(`<h1 class="large long">${title}</h1>`);
    expect(page).toContain("Made-up &lt;b&gt; dish");
    expect(page).toContain(`<span class="thumb letter" aria-hidden="true">M</span>`);
    expect(page).toContain(`<span class="thumb paper pz"><img src="/photo/p-21-720.jpg"`);
    expect(page).toContain(`<section class="cat jaune"><ul`); // no empty heading, no tile for it
    expect(page.match(/class="tuile /g)).toHaveLength(5);
    expect(plates(page).join("")).not.toContain("p-21");
  });
});

describe("a dish through its window", () => {
  it("many photos in one question say what windowOf says of each: his before the method's, an older method's not at all", async () => {
    const [id, sha] = [newId(), newId() + newId()], put = (method: number | null, sureOf: number, by: string, x = .1) =>
      env.DB.prepare("INSERT INTO photo_window (sha256, method, sure, x, y, w, h, r, crop_x, crop_y, crop_w, crop_h, tone, made_by) VALUES (?1, ?2, ?3, ?4, ?4, .5, .6, .5, 0, 0, 1, 1, '#aa5500', ?5)").bind(sha, method, sureOf, sureOf ? x : null, by).run();
    await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height) VALUES (?, ?, 10, 'image/jpeg', 1200, 900)").bind(id, sha).run();
    expect(await windowsOf(env, [id, "nobody"])).toEqual(new Map());
    await put(METHOD, 1, "méthode", .1);
    expect((await windowsOf(env, [id])).get(id)).toEqual(await windowOf(env, sha));
    await put(null, 1, "lui", .2);
    const said = (await windowsOf(env, [id])).get(id);
    expect(said).toEqual(await windowOf(env, sha));
    expect(said!.x).toBe(.2);

    // …and the plate: the window's own shape, and it rolls when it is round; one that is not known stands upright, whole.
    const all = [{ ...made(9), photos: [{ id, kind: "plat", width: 1200, height: 900 }] } as Published, ...book(5)], [known, unknown] = plates(await drawn(all));
    expect(known).toContain(`style="--x:0.2;--y:0.2;--w:0.5;--h:0.6;--a:1.1111;--r:50%" data-t="75"`);
    expect(unknown).toContain(`style="--x:0;--y:0;--w:1;--h:1;--a:1.3333;--r:min(22px,12%)" data-t="0"`);

    // …and the top of its recipe's page: the very same element as on the home, so that the one becomes the other.
    const ctx = createExecutionContext(), recipe = all[0]!, open = await otherRecipe(env, ctx, recipe, look(), recipePage(recipe, VISITOR, look()));
    const element = (page: string) => /<span class="plat" style="[^"]*" data-t="\d+"><i><\/i><span class="vue">/.exec(page)![0];
    expect(element(open)).toBe(element(known!));
    expect(open).toContain(`<figure class="hero entiere" style="--p:1.3333">`); // whole until the page's own script crops it
    expect(await otherRecipe(env, ctx, recipe, look({ home: CLASSIC }), "TODAY")).toBe("TODAY");
    await waitOnExecutionContext(ctx);
  });
});

describe("a recipe's page", () => {
  const photo = (n: number, kind: string) => ({ id: `q-${n}`, kind, width: 900, height: 1200 });
  const dressedPage = async (r: Published, over: Partial<LookRow> = {}, reader = VISITOR) => {
    const ctx = createExecutionContext(), l = look(over), was = recipePage(r, reader, l), page = await otherRecipe(env, ctx, r, l, was);
    await waitOnExecutionContext(ctx);
    return { page, was };
  };
  /** What she cooks by and what follows: from the ingredients to the page's end, less the photos put after her story. */
  const below = (page: string) => page.slice(page.indexOf(`<div class="head-in">`)).replace(/<div class="autres">.*?<\/div>/, "")
    .replace(`<div class="bout" id="bout"><p>${tie(WORDS["fam.end"])}</p>`, "").replace("</a></div></main>", "</a></main>");
  const top = (page: string) => /<div class="haut">([\s\S]*?)<script>/.exec(page)![1]!;
  const FULL = { ingredients: [{ text: "3 made-up things", unsure: false }], steps: ["A made-up step."], tip: "A made-up tip.", story: "A made-up story.", serves: "8", time: "1 h 15" };

  it("every recipe has its coloured top: not sure, a paper page, no photo; and all below it is today's to the letter", async () => {
    for (const [kind, category, ground, frame] of [["plat", "Plats", "rouge", "#b5331f"], ["recette papier", "Desserts", "rose", "#f0aaa0"], [null, "Boissons", "prune", "#74203f"], ["plat", "", "jaune", "#f5c653"]] as const) {
      const { page, was } = await dressedPage(made(30, category, kind, FULL));
      expect(page).toContain(`<body class="recipe pleine ${ground} theme-creme`);
      expect(page).toContain(`<meta name="theme-color" content="${frame}">`);
      expect(top(page).includes("<figure"), String(kind)).toBe(kind !== null);
      if (kind) expect(top(page)).toMatch(/^<figure class="hero seule" style="--p:1\.3333"><span class="plat" style="--x:0;--y:0;--w:1;--h:1;/); // whole, and no button: nothing is hidden
      expect(top(page)).toContain(`<h1 class="large">Made-up dish 30</h1><p class="facts">`);
      expect(below(page)).toBe(below(was));
      expect(page).not.toContain(LIVING_JS);
    }
  });

  it("the other photos after her story, whole, in her order, none asked for before it is near; nothing to swipe", async () => {
    const several = { ...made(31, "Plats", null, FULL), photos: [photo(1, "plat"), photo(2, "recette papier"), photo(3, "plat"), photo(4, "plat"), photo(5, "plat")] } as unknown as Published;
    const { page } = await dressedPage(several), after = /<div class="autres">(.*?)<\/div>/.exec(page)![1]!;
    expect([...after.matchAll(/src="\/photo\/(q-\d)\.jpg"/g)].map((m) => m[1])).toEqual(["q-2", "q-3", "q-4", "q-5"]);
    expect(after.match(/loading="lazy"/g)).toHaveLength(4);
    expect(page.indexOf(`<div class="autres">`)).toBeGreaterThan(page.indexOf("A made-up story."));
    expect(page).not.toMatch(/class="(strip|dots)"/);
    expect(top(page)).toContain("/photo/q-1.jpg");
    const alone = await dressedPage(made(32));
    expect(alone.page).not.toContain("autres");
  });

  it("its end: « Bon appétit ! », « Partager » hidden until its script shows it, hers alone « Poser une question » and « Corriger cette recette », then the way back; no cook", async () => {
    for (const reader of [VISITOR, { signedIn: true, waiting: 3 }]) {
      const { page } = await dressedPage(made(35, "Plats", "plat", FULL), {}, reader), end = /<div class="bout" id="bout">([\s\S]*?)<\/div><\/main>/.exec(page)![1]!;
      expect(end).toMatch(new RegExp(`^<p>${tie(WORDS["fam.end"])}</p><p class="acts"><button type="button" class="act" id="partager" hidden `));
      expect([...end.matchAll(/class="act-word">([^<]*)|<a [^>]*>(?:<svg.*?<\/svg>)?([^<]*)<\/a>/g)].map((m) => m[1] ?? m[2]))
        .toEqual([WORDS["fam.share"], ...(reader.signedIn ? [WORDS["fam.edit"], WORDS["fam.ask"]] : []), WORDS["fam.back"]]);
      expect(end).not.toContain("<img");
      expect(page.match(/class="bout"/g)).toHaveLength(1);
      expect(page.indexOf("A made-up story.")).toBeLessThan(page.indexOf(`class="bout"`));
    }
  });

  it("nothing is drawn before the page is read to its end, home and recipe: what travels finds its place; today's pages say nothing of it", async () => {
    const { page, was } = await dressedPage(made(36)), wait = `<link rel="expect" href="#bout" blocking="render">`;
    for (const living of [page, await drawn(book(9))]) { expect(living.split(wait)).toHaveLength(2); expect(living.match(/id="bout"/g)).toHaveLength(1); expect(living.indexOf(wait)).toBeLessThan(living.indexOf("</head>")); }
    for (const today of [was, homePage(book(9), VISITOR)]) expect(today).not.toContain("expect");
  });

  it("no ingredients, no steps, neither; a long title; signs in it; hers signed in", async () => {
    for (const more of [{ ingredients: [], steps: ["A made-up step."] }, { ingredients: [{ text: "Made-up salt", unsure: false }] }, {}, { title: "Made-up <b> dish & its $1 sauce" }]) {
      const { page, was } = await dressedPage(made(33, "Plats", "plat", more), {}, { signedIn: true, waiting: 3 });
      expect(page).toContain(`<div class="haut">`);
      expect(page.match(/<h1/g)).toHaveLength(1);
      expect(page).toContain(/<h1 class="large">([\s\S]*?)<\/h1>/.exec(was)![1]!);
      expect(page.includes(`class="large long"`)).toBe("title" in more);
      expect(page.match(/<\/?div/g)!.filter((d) => d === "<div").length).toBe(page.match(/<\/div/g)!.length);
    }
  });

  it("a colour she chose: her ground, her ink and her link, no heading's; a home not known, windows that cannot be read: today's page", async () => {
    const { page } = await dressedPage(made(34), { theme: "sauge" });
    expect(page).toContain(`<body class="recipe pleine theme-sauge`);
    expect(page).toContain(`<meta name="theme-color" content="${THEME_COLOURS.sauge!.hers}">`);
    const { page: unknown, was } = await dressedPage(made(34), { home: "inconnue" });
    expect(unknown).toBe(was);
    const broken = { ...env, DB: { prepare: (sql: string) => env.DB.prepare(sql.includes("photo_window") ? "SELECT made_up FROM nowhere" : sql) } } as unknown as Env, ctx = createExecutionContext();
    expect(await otherRecipe(broken, ctx, made(34), look(), was)).toBe(was);
    await waitOnExecutionContext(ctx);
  });
});

describe("its own top (v2.177, E)", () => {
  it("a stronger orange, up to the phone's frame; the ink on it 9 to 1; today's home keeps its own", async () => {
    const page = await drawn(book(9));
    expect(page).toContain(`<meta name="theme-color" content="#f9ae3d">`);
    expect(SHEET).toContain("--band: #f9ae3d");
    expect(homePage(book(9), VISITOR)).toContain(`<meta name="theme-color" content="#f7cb85">`);
  });
});

describe("its end, and row 8 (v2.177, F)", () => {
  it("after the headings: the word, the way back up, and the cat, asked for late", async () => {
    const page = await drawn(book(9), {}, { signedIn: true });
    expect(page).toMatch(new RegExp(`</section><div class="bout" id="bout"><p>${tie(WORDS["fam.end"])}</p><a href="#titre">${WORDS["fam.top"]}</a><span aria-hidden="true"><img src="${CHEF_PATH}" alt="" width="180" height="180" loading="lazy" decoding="async"></span></div></main>`));
    expect(await drawn(book(9), {}, { ...VISITOR, small: true })).not.toContain(`class="bout"`);
    expect(homePage(book(9), VISITOR)).not.toContain(tie(WORDS["fam.end"]));
  });
  it.skip("his picture: cut from the kit at three times the 180 px he is drawn at, at its own address, kept for good", async () => {
    expect(CHEF_PATH).toMatch(/^\/vivante-chef-[0-9a-f]+\.webp$/);
    const res = await anon(CHEF_PATH), bytes = new Uint8Array(await res.arrayBuffer());
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control")]).toEqual([200, "image/webp", "public, max-age=31536000, immutable"]);
    expect(String.fromCharCode(...bytes.slice(8, 16))).toBe("WEBPVP8X");
    const side = (at: number) => 1 + bytes[at]! + (bytes[at + 1]! << 8) + (bytes[at + 2]! << 16);
    expect([side(24), side(27)]).toEqual([540, 540]);
    expect(bytes.length).toBeLessThan(60 * 1024);
  });
  it("the arrows hold their words; an odd number of tiles gives the full line to the heading with the most", async () => {
    const page = await drawn(book(11));
    expect(page).toContain(`aria-label="${WORDS["fam.plate.next"]}" hidden><span>${WORDS["fam.plate.next"]}</span></button>`);
    expect([...page.matchAll(/<li class="plein"><a class="tuile[^>]*><b[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["Desserts"]);
    expect(await drawn(book(12).map((r, i) => made(i, HEADINGS[i % 4])))).not.toContain(`class="plein"`);
  });
});

describe("her five settings each still change something", () => {
  const all = book(12);
  it("a colour: the grounds are hers, and one under all the plates", async () => {
    const free = await drawn(all), hers = await drawn(all, { theme: "creme" });
    expect(free).toMatch(/<div class="fonds" aria-hidden="true">(<i class="(jaune|orange|rouge|rose|prune)"><\/i>){6}<\/div>/);
    expect(hers).toContain(`<div class="fonds" aria-hidden="true"></div>`);
    expect(hers).not.toMatch(/class="[^"]*\b(jaune|orange|rouge|rose|prune)\b/);
  });
  it("a title and a size of the letters, on the page as today", async () => {
    const page = await drawn(all, { title: "Made-up title", text_size: "tres-grand" });
    expect(page).toContain(`<body class="home vivante theme-creme size-tres-grand cards-ligne">`);
    expect(page).toContain(`>Made-up title</h1>`);
  });
  it("lines, when she chose them; plates when she never chose, or chose photos", async () => {
    expect(await drawn(all, { card_style: "ligne" })).not.toContain("rows plats");
    for (const card_style of [null, "photo"]) expect(await drawn(all, { card_style })).toContain("rows plats");
  });
  it("the top: a recipe's photo alone, none, or the row", async () => {
    const chosen = { ...made(4), id: newId() }, one = await drawn([...all.filter((r) => r.slug !== "made-up-4"), chosen], { cover_recipe_id: chosen.id });
    expect(plates(one)).toHaveLength(1);
    expect(one).toContain(`<ul class="tour" role="list"><li class="une prune"><a href="/recette/made-up-4">`);
    expect(one).not.toMatch(/<button[^>]*class="go /);
    expect(one).not.toContain(WORDS["fam.latest"]);
    const none = await drawn(all, { cover_recipe_id: "" });
    expect(none).not.toContain("scene-v");
    expect(none).toContain("tuile");
    expect(plates(await drawn(all, { cover_recipe_id: "rangee" }))).toHaveLength(6);
  });
});

describe("reached from her site", () => {
  it("with live's settings and no look kept: the home and a recipe's page are the living ones, for a visitor and for her, with no setting to switch on", async () => {
    const id = newId(), live = { ...env, TARI_ENV: "live" } as unknown as Env;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "Made-up only dish", category: "Plats", steps: ["A made-up step."] })),
      env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, 'publiée', 1, 1, 1)").bind(id),
    ]);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM event WHERE kind = 'look gardé'").first<{ n: number }>())!.n).toBe(0);
    await addHerKey();
    for (const headers of [{}, { cookie: COOKIE }] as Record<string, string>[]) {
      expect(await (await anon("/", { headers }, live)).text()).toContain(`<body class="home vivante `);
      const page = await (await anon(`/recette/${id}`, { headers }, live)).text();
      expect(page).toContain(`<body class="recipe pleine `);
      expect(page).toContain(`<link rel="stylesheet" href="${LIVING_CSS}">`);
    }
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(id).run();
  });

  it("not kept: she alone sees another home, in the card's small picture; a visitor who types its address, the site's. Kept: everyone", async () => {
    for (let n = 0; n < 5; n++) {
      const [id, photo] = [newId(), newId()];
      await env.DB.batch([
        env.DB.prepare("INSERT INTO photo (id, sha256, bytes, width, height, type) VALUES (?, ?, 10, 1200, 900, 'image/jpeg')").bind(photo, photo + photo),
        env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "Made-up dish", category: "Plats", photos: [{ id: photo, kind: "plat" }] })),
        env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, 'publiée', 1, 1, 1)").bind(id),
      ]);
    }
    const id = newId(), keep = (look: string) => env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'elle', json_object('look', ?))").bind(look).run();
    await env.DB.prepare("INSERT INTO look (id, home, proposed_by) VALUES (?, 'classique', 'lui')").bind(id).run();
    const hers = await (await signed(`/?apercu=${id}`)).text();
    expect(hers).not.toContain("vivante");
    expect(hers).not.toContain(`id="hfind"`); // the small picture has no search
    const page = await (await anon("/")).text();
    for (const same of [await anon(`/?apercu=${id}`), await signed("/")]) expect(await same.text()).toContain(`<body class="home vivante `);
    for (const own of [`<link rel="stylesheet" href="${LIVING_CSS}">`, `<script src="${LIVING_JS}" defer></script>`]) expect(page).toContain(own);
    for (const [path, type] of [[LIVING_CSS, "text/css"], [LIVING_JS, "text/javascript"]] as const) {
      const file = await anon(path);
      expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")]).toEqual([200, `${type}; charset=utf-8`, "public, max-age=31536000, immutable"]);
    }
    expect((await anon("/vivante-0.css")).status).toBe(404);
    await keep(id);
    for (const today of [await anon("/"), await signed("/")]) expect(await today.text()).not.toContain("vivante");
    // A name of a later release, read by this one: 200, and today's.
    const later = newId();
    await env.DB.prepare("INSERT INTO look (id, home, proposed_by) VALUES (?, 'inconnue', 'lui')").bind(later).run();
    await keep(later);
    const back = await anon("/");
    expect([back.status, (await back.text()).includes("vivante")]).toEqual([200, false]);
  });
});

describe("the measure", () => {
  it("styles and script: 32 KB at most together, as served (30 until v2.177: the last raise); nothing fetched by them, and no library", async () => {
    const served = await Promise.all([LIVING_CSS, LIVING_JS].map(async (path) => (await anon(path)).text()));
    const bytes = new TextEncoder().encode(served.join("")).byteLength;
    expect(served[0]).not.toContain("/*");
    expect(served[1]).not.toMatch(/^\s*\/\//m);
    expect(bytes).toBeLessThanOrEqual(32 * 1024);
    expect(SHEET).not.toMatch(/url\(|@import|@font-face/);
    expect(SCRIPT).not.toMatch(/fetch\(|import |https?:/);
    expect(HOME_OFFER === "" || HOMES.includes(HOME_OFFER)).toBe(true);
    expect(HOMES).toContain(SITE_HOME);
  });

  it("one constant names it when no look does, on live as on the demo; a look that names `classique` has today's", () => {
    for (const more of [{}, { TARI_ENV: "live" }, { TARI_ENV: "test", DEMO: "oui" }]) {
      const e = { ...env, ...more } as unknown as Env;
      expect([lookAs(e, null).home, lookAs(e, row({ home: null, cover_recipe_id: "rangee" })).home, lookAs(e, row({ home: CLASSIC })).home]).toEqual([SITE_HOME, SITE_HOME, CLASSIC]);
    }
  });

  it("a size read from its container, which Safari knows from 16.0 alone, stands inside an @supports, with another before it", () => {
    expect(SHEET.match(/cqw/g)!.length).toBeGreaterThan(0);
    expect(SHEET.replace(/@supports \(width: 1cqw\) \{[^{}]*\{[^{}]*\} \}/g, "")).not.toMatch(/\dcq(w|h|i|b|min|max)\b/);
    expect(SHEET.indexOf("--wide: min(50vw")).toBeGreaterThan(0);
    expect(SHEET.indexOf("--wide: min(50vw")).toBeLessThan(SHEET.indexOf("--wide: 100cqw"));
  });

  it("the words on each of the five grounds and on their buttons: 4.5 to 1 or better; so on the four looks' grounds", () => {
    const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r! + .7152 * g! + .0722 * b!; };
    const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x! + .05) / (y! + .05); };
    const grounds = [...SHEET.matchAll(/^\.(\w+) \{ --c: (#\w{6}); --fg: (#\w{6}); --on: (#\w{6}); \}$/gm)];
    expect(grounds.map((g) => g[1])).toEqual(["jaune", "orange", "rouge", "rose", "prune"]);
    for (const [, name, c, fg, on] of grounds) { expect(contrast(c!, fg!), name).toBeGreaterThanOrEqual(4.5); expect(contrast(fg!, on!), `${name}, its button`).toBeGreaterThanOrEqual(4.5); }
    // The dark tone of each on a recipe (quantities, circles, rings, the part of the bar), on the cream and under white; her four looks' own link too.
    const tones = [...SHEET.matchAll(/^body:is\(#v, \.pleine\)\.(\w+) \{ --link: (#\w{6}); \}$/gm)];
    expect(tones.map((t) => t[1])).toEqual(grounds.map((g) => g[1]));
    for (const [, name, t] of tones) for (const under of ["#f8f3e7", "#ffffff"]) expect(contrast(t!, under), `${name} on ${under}`).toBeGreaterThanOrEqual(4.5);
    for (const [name, t] of Object.entries(THEME_COLOURS)) { expect(contrast("#17181a", t.hers), name).toBeGreaterThanOrEqual(4.5); expect(contrast("#ffffff", t.accent), name).toBeGreaterThanOrEqual(4.5); }
  });
});
