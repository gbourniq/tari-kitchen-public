// What a link shows when it is sent (design/decisions.md: src/link-preview.ts), read as WhatsApp and
// iMessage do: the tags of each page as the site serves it, no script run. Every recipe, word and photo here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { EXAMPLES } from "../src/examples/index";
import { newId } from "../src/ids";
import { SITE_PICTURE } from "../src/site-picture";
import { WORDS } from "../src/words";
import { COOKIE, JFIF, ME, ORIGIN, addHerKey, anon, fakeJpeg, rows } from "./helpers";

type Tags = Record<string, string>;
const plain = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const tagsOf = (page: string): Tags => {
  const all = [...page.split("</head>", 1)[0]!.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]+|description)" content="([^"]*)">/g)].map((m) => [m[1]!, plain(m[2]!)] as const);
  expect(new Set(all.map(([name]) => name)).size, "each tag once").toBe(all.length);
  return Object.fromEntries(all);
};
const tags = async (path: string, init?: RequestInit) => tagsOf(await (await anon(path, init)).text());
/** Not to be shared: the site's name, and nothing of what the page holds. */
const ALONE: Tags = { "og:site_name": "Tari Kitchen", "og:type": "website", "og:locale": "fr_FR", "og:title": "Tari Kitchen", "twitter:card": "summary" };
const SIGNED = { headers: { cookie: COOKIE } };

const photos: Record<string, string> = {};
async function photo(name: string, width: number, height: number) {
  const id = newId(), sha = (id + id).slice(0, 64);
  await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height, original) VALUES (?, ?, 1, 'image/jpeg', ?, ?, 0)").bind(id, sha, width, height).run();
  await env.FILES.put(`photos/${sha}.jpg`, fakeJpeg(width, height, [JFIF]));
  return (photos[name] = id);
}
/** A recipe with the bodies given, the first one online unless none is. */
async function recipe(slug: string, bodies: object[], state = "publiée") {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES (?, ?, 1, ?, 1, ?)").bind(id, state, bodies.length, slug),
    ...bodies.map((body, i) => env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, ?, ?, 'made up')").bind(id, i + 1, JSON.stringify({ category: "", serves: "", time: "", ingredients: [], steps: [], tip: "", story: "", photos: [], ...body }))),
  ]);
  return id;
}
const plat = (id: string) => ({ id, kind: "plat" }), paper = (id: string) => ({ id, kind: "recette papier" });

beforeAll(async () => {
  SITE_PICTURE.jpeg = ""; // as if the site had no picture of its own: with one, test/site-picture.test.ts
  await addHerKey();
  const [wide, tall, small, sheet] = [await photo("wide", 2048, 1365), await photo("tall", 1536, 2048), await photo("small", 640, 480), await photo("sheet", 1500, 2000)];
  const full = { category: "Desserts", serves: "6", time: "1 h 10", tip: "A made-up tip.", story: "A made-up story." };
  await recipe("made-up-tart", [{ ...full, title: "Made-up tart", photos: [paper(sheet), plat(wide), plat(tall)] }, { ...full, title: "Made-up DRAFT", photos: [plat(small)] }]);
  await recipe("made-up-tall", [{ title: `Made-up "one" & <b>two</b> d'été`, time: "1 h", photos: [plat(tall)] }]);
  await recipe("made-up-small", [{ title: "Made-up small", photos: [plat(small)] }]);
  await recipe("made-up-paper", [{ title: "Made-up paper", category: "Plats", photos: [paper(sheet)] }]);
  await recipe("made-up-bare", [{ title: "Made-up bare", serves: "a made-up\nlong table ".repeat(20) }]);
  await recipe("made-up-gone", [{ ...full, title: "Made-up GONE", photos: [plat(await photo("gone", 900, 600))] }], "retirée");
  await recipe("made-up-été", [{ title: "Made-up accent" }]);
});

describe("what a sent link shows", () => {
  it("a recipe: its title, the line under it, its own address with no query, and its first photo of the dish — never the paper before it, never the draft over it", async () => {
    const shown = await tags("/recette/made-up-tart?from=made-up");
    const says = "Desserts · Pour 6 personnes · 1 h 10";
    expect(shown).toEqual({ "og:site_name": "Tari Kitchen", "og:type": "website", "og:locale": "fr_FR", "og:title": "Made-up tart", "og:url": `${ORIGIN}/recette/made-up-tart`, "og:description": says, description: says,
      "og:image": `${ORIGIN}/photo/${photos.wide}-1200.jpg`, "og:image:width": "1200", "og:image:height": "800", "og:image:alt": WORDS["card.photo.dish"], "twitter:card": "summary_large_image" });
    expect((await anon(new URL(shown["og:image"]!).pathname)).status).toBe(200); // reachable by anyone, by the photo's own route
  });

  it("the picture's size is the copy's: the long side at 1,200, and a smaller photo its own size", async () => {
    const size = async (slug: string) => { const t = await tags(`/recette/${slug}`); return [t["og:image:width"], t["og:image:height"]]; };
    expect(await size("made-up-tall")).toEqual(["900", "1200"]);
    expect(await size("made-up-small")).toEqual(["640", "480"]);
  });

  it("a title with quotes, an ampersand and tags is escaped; what is missing is left out of the line; the line is one line of 200 letters at most", async () => {
    const page = await (await anon("/recette/made-up-tall")).text();
    expect(page).toContain(`<meta property="og:title" content="Made-up &quot;one&quot; &amp; &lt;b&gt;two&lt;/b&gt; d’été">`);
    expect(tagsOf(page)["og:description"]).toBe("1 h");
    const long = (await tags("/recette/made-up-bare"))["og:description"]!;
    expect([[...long].length <= 200, /\n/.test(long), long.startsWith("a made-up long table a made-up")]).toEqual([true, false, true]);
    expect((await tags("/recette/made-up-small"))["og:description"]).toBeUndefined();
    expect((await tags(`/recette/${encodeURIComponent("made-up-été")}`))["og:url"]).toBe(`${ORIGIN}/recette/made-up-%C3%A9t%C3%A9`);
  });

  it("a recipe with no photo of the dish, a page of paper alone included: no picture while the site has none of its own", async () => {
    for (const slug of ["made-up-paper", "made-up-bare"]) {
      const shown = await tags(`/recette/${slug}`);
      expect(Object.keys(shown).filter((name) => name.startsWith("og:image")), slug).toEqual([]);
      expect(shown["twitter:card"], slug).toBe("summary");
    }
  });

  it("the home: the site's name and its one line; a visitor's words after the address change nothing", async () => {
    const shown = await tags("/");
    expect(shown).toEqual({ ...ALONE, "og:url": `${ORIGIN}/`, "og:description": WORDS["share.home"], description: WORDS["share.home"] });
    expect(await tags("/?apercu=" + "a".repeat(32))).toEqual(shown);
  });

  it("an example: « Exemple : » before its title, its own picture at its own size", async () => {
    const e = EXAMPLES[0]!, shown = await tags(`/exemple/${e.id}`);
    expect(shown["og:title"]).toBe(`Exemple : ${e.title}`.replace(/(\p{L})'(?=\p{L})/gu, "$1’"));
    expect(shown).toMatchObject({ "og:url": `${ORIGIN}/exemple/${e.id}`, "og:image": `${ORIGIN}/exemple/${e.id}.jpg`, "og:image:width": String(e.picture.width), "og:image:height": String(e.picture.height), "twitter:card": "summary_large_image" });
    expect(shown["og:description"]).toContain(e.category);
  });

  it("a recipe taken back and an address that never was: the same tags to the letter, the site's name alone — and its photo answers no more", async () => {
    for (const path of ["/recette/made-up-gone", "/recette/made-up-nowhere", "/made-up-nowhere", "/exemple/made-up"]) expect(await tags(path), path).toEqual(ALONE);
    expect((await anon(`/photo/${photos.gone}-1200.jpg`)).status).toBe(404);
  });

  it("a fault of the site: its name alone", async () => {
    const DB = { prepare: () => { throw new Error("made up"); }, batch: () => { throw new Error("made up"); } } as unknown as D1Database;
    const said = console.error;
    console.error = () => {};
    try { expect(tagsOf(await (await anon("/", {}, { ...env, DB } as Env)).text())).toEqual(ALONE); } finally { console.error = said; }
  });

  it("the code screen, all of her section, and a look's small site: nothing of theirs", async () => {
    const look = newId();
    await env.DB.prepare("INSERT INTO look (id, title, proposed_by) VALUES (?, 'Made-up proposed name', 'lui')").bind(look).run();
    expect(await rows("SELECT id FROM look WHERE id = ?", look)).toHaveLength(1);
    expect(await tags("/porte")).toEqual(ALONE);
    for (const path of [ME, `${ME}souhaits`, `${ME}belle-photo`, `${ME}mon-agent`, `/?apercu=${look}`]) expect(await tags(path, SIGNED), path).toEqual(ALONE);
  });
});
