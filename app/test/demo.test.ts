// Her demo kitchen (design/decisions.md): the marks that tell it from her real kitchen, each
// behind the one setting `DEMO`; the proof that with the setting absent — as on live — every page is, byte for byte,
// what it was; that every mark sits in a marked block, and a page with its blocks taken out is the page live would
// serve; that the model is sent the same request with the setting on or off; and that a look is still judged true —
// her site drawn small in a look's card, and the pages under his key, carry no mark. The demo here is this run's own
// env with the test copy's name and `DEMO` set to « oui », and nothing else changed: the marks depend on no other
// setting, and on live's name they never show. Every recipe, word and photo here is made up.

import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { capMicro } from "../src/cap";
import { inClothes } from "../src/comptoir";
import * as data from "../src/data";
import * as demo from "../src/demo/index";
import { AS_BUILT, readersGround, groundOf, typed } from "../src/dress";
import * as readers from "../src/readers";
import { herPage, wishesPage } from "../src/her-page";
import { newId } from "../src/ids";
import * as install from "../src/install";
import { withNewsDot, withVideosRow } from "../src/menu";
import { offered } from "../src/examples/draw";
import { shelf } from "../src/examples/kept";
import { otherRecipe } from "../src/living";
import { esc } from "../src/pages";
import * as recipes from "../src/recipes";
import { buildRequest } from "../src/request";
import { herWishList } from "../src/wishes";
import { WORDS } from "../src/words";
import { COOKIE, JFIF, ME, addHerKey, anon, call, ended, fakeJpeg, post, publish, putPhoto, rows, send, toolResult, turns, unlinked, unmarkedNews } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";
import { HIS_KEY, addHisKey } from "./wish-helpers";

/** The demo: this run's env as the test copy's, with the one setting. */
const demoEnv = (more: Record<string, unknown> = {}): Env => ({ ...env, TARI_ENV: "test", DEMO: "oui", ...more }) as unknown as Env;
/** The test copy without the setting: what the demo is compared with. */
const testEnv = demoEnv({ DEMO: undefined });
const count = (page: string, part: string) => page.split(part).length - 1;
const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
const DEMO_IDS = ["demo.name", "demo.band", "demo.credits", "demo.here", "demo.stays", "demo.hint"] as const;

let recipeId = "";
/**
 * The demo's credits as this file's tests see them: two made-up lines, whatever the file holds — it may hold none
 * (the list shrinks as credited photos are replaced), and the page's code is tested all the same. The file's
 * own lines are put back at the end, and one test reads them as they are.
 */
const CREDITS_NOW = demo.CREDIT_LINES as unknown as { file: string; line: string; page: string; licence: string; licence_url: string }[];
const REAL_CREDITS = [...CREDITS_NOW];
const MADE_UP_CREDITS = [
  { file: "K-M01.jpg", line: "Made-up tart : photo A. Made-Up, CC BY 2.0", page: "https://commons.wikimedia.org/wiki/File:Made_up_tart.jpg", licence: "CC BY 2.0", licence_url: "https://creativecommons.org/licenses/by/2.0/" },
  { file: "K-M02.jpg", line: "Made-up soup : photo B. Made-Up, CC BY 4.0", page: "https://commons.wikimedia.org/wiki/File:Made_up_soup.jpg", licence: "CC BY 4.0", licence_url: "https://creativecommons.org/licenses/by/4.0/" },
];
afterAll(() => { CREDITS_NOW.splice(0, CREDITS_NOW.length, ...REAL_CREDITS); });
beforeAll(async () => {
  CREDITS_NOW.splice(0, CREDITS_NOW.length, ...MADE_UP_CREDITS);
  await addHerKey();
  // One made-up recipe, published, with a photo of the dish: what the home lists and a recipe's page shows.
  const messageId = newId(), photoId = newId();
  await putPhoto(photoId, messageId, fakeJpeg(1600, 1200, [JFIF]));
  const stub = stubModel([ask(saveDraft("toolu_d", {
    title: "Made-up blanquette", category: "Plats", serves: "6", time: "2 h", ingredients: [{ text: "1,2 kg de made-up veal", unsure: false }],
    steps: ["Made-up step one.", "Made-up step two."], tip: "A made-up tip.", story: "A made-up story.", photos: [{ id: photoId, kind: "plat" }],
  })), say("Made up.")]);
  await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [photoId] });
  await turns().idle();
  recipeId = toolResult(stub.sent[1]!).value.id as string;
  await publish(recipeId);
});

/** The pages she and the readers can open, and which of the marks each takes besides the band, the ground and the name. */
const pagesOf = () => [
  { path: "/", foot: 1, hers: 0 }, { path: `/recette/${recipeId}`, foot: 1, hers: 0 }, { path: "/recette/nothing-there", foot: 1, hers: 0 },
  { path: "/porte", foot: 0, hers: 0 }, { path: ME, foot: 0, hers: 1 }, { path: `${ME}souhaits`, foot: 0, hers: 0 }, { path: `${ME}belle-photo`, foot: 0, hers: 0 }, { path: `${ME}mon-agent`, foot: 0, hers: 0 }, { path: demo.CREDITS_PATH, foot: 0, hers: 0 },
];
/** What an address answers, as text — a picture as its bytes, written out. */
/** The thread's answer opens with the site's own clock, which two reads never share: read as one word. */
const SITE_CLOCK = /^\{"now":"\d{4}-\d\d-\d\dT[\d:.]+Z",/;
const get = async (path: string, e: Env) => {
  const res = await (path === "/porte" ? anon(path, {}, e) : call(path, {}, e));
  return (res.headers.get("content-type") ?? "").startsWith("image/") ? new Uint8Array(await res.arrayBuffer()).join(",") : (await res.text()).replace(SITE_CLOCK, '{"now":"the site\'s clock",');
};

describe("with DEMO absent — live — a page is what it was", () => {
  it("the home, a recipe's page, her section, her wishes and the manifest are byte for byte what their own builders make: the router adds nothing", async () => {
    const look = await readers.siteLook(env);
    const head = (page: string) => withNewsDot(withVideosRow(unlinked(page).replace(install.HEAD_MARK, install.headLinks(env)), false, ""), false);
    const reader = { signedIn: false };
    expect(unlinked(await (await anon("/")).text())).toBe(head(await readers.homeOf(env, null, { all: await recipes.published(env), firsts: await recipes.publishedFirst(env), reader, look, examples: offered(env, await shelf(env), 1, null) }, () => "")));
    expect(unlinked(await (await anon(`/recette/${recipeId}`)).text())).toBe(head(await otherRecipe(env, createExecutionContext(), (await recipes.publishedBySlug(env, recipeId))!, look, readers.recipePage((await recipes.publishedBySlug(env, recipeId))!, reader, look, true))));
    expect(unlinked(await (await anon("/recette/nothing-there")).text())).toBe(head(readers.missingPage(false, look)));
    expect(unmarkedNews(unlinked(await (await call(ME)).text()))).toBe(head(inClothes(herPage(look), env, look)));
    expect(unmarkedNews(unlinked(await (await call(`${ME}souhaits`)).text()))).toBe(head(inClothes(wishesPage(await herWishList(env), look), env, look)));
    expect(await (await anon("/manifest.webmanifest")).text()).toBe(JSON.stringify(install.manifest(env)));
    expect(install.manifest(env).name).toBe("Tari Kitchen");
    expect((env as unknown as Record<string, unknown>).DEMO).toBeUndefined(); // this run's own settings are the top block's — live's: the setting is not there
  });

  it("only exactly « oui » is the demo: any other value of the setting changes no page, no icon, no manifest, and neither /credits nor the demo's own read exists", async () => {
    const plain: Record<string, string> = {};
    for (const p of [...pagesOf().map((x) => x.path), "/manifest.webmanifest", "/favicon-16x16.png", "/health", `${ME}api/demo`, `${ME}api/thread`]) plain[p] = await get(p, env);
    for (const value of ["", "non", "OUI", "Oui", "1", "true", " oui"]) {
      const other = demoEnv({ TARI_ENV: "live", DEMO: value });
      for (const [p, was] of Object.entries(plain)) expect(await get(p, other), `${JSON.stringify(value)} ${p}`).toBe(was);
      expect(demo.isDemo(demoEnv({ DEMO: value })), JSON.stringify(value)).toBe(false);
    }
    // And only on the test copy: a variable or a secret named DEMO put on live by mistake, « oui » and all, changes nothing.
    for (const copy of ["live", undefined, "", "Test"]) expect(demo.isDemo(demoEnv({ TARI_ENV: copy })), String(copy)).toBe(false);
    expect(demo.isDemo(demoEnv())).toBe(true);
    const mistaken = demoEnv({ TARI_ENV: "live", BOT_CALLS: "test" });
    for (const [p, was] of Object.entries(plain)) expect(await get(p, mistaken), `live with DEMO « oui » ${p}`).toBe(was);
    const missing = await anon(demo.CREDITS_PATH);
    expect([missing.status, await missing.text()]).toEqual([404, plain["/recette/nothing-there"]]);
    expect([(await call(`${ME}api/demo`)).status, plain[`${ME}api/demo`]]).toEqual([404, `{"error":"not_found"}`]);
    // No word of the demo and no mark of it is in anything live serves.
    for (const mark of ["<!--demo", "demo-band", "demo-here", "demo-stays", "demo-foot", demo.STRONG, ...DEMO_IDS.map((id) => esc(WORDS[id])), ...DEMO_IDS.map((id) => WORDS[id])]) {
      for (const [p, page] of Object.entries(plain)) expect(page, `${p}: ${mark}`).not.toContain(mark);
    }
  });

  it("every mark sits in a marked block: a demo's page with its blocks taken out is the page without the setting — but for the copy's own name in its head", async () => {
    const e = demoEnv();
    const less = (page: string) => page.replace(demo.BLOCKS, "")
      .replace(`<meta name="apple-mobile-web-app-title" content="${WORDS["demo.name"]}">`, `<meta name="apple-mobile-web-app-title" content="Tari Kitchen">`);
    // A visitor's recipe page too — `call` is her signed-in phone, whose page also holds « Corriger cette
    // recette » — and the page's one script file, which is no page: the same bytes on the demo.
    const visited = async (en: Env) => (await anon(`/recette/${recipeId}`, {}, en)).text();
    expect(less(await visited(e))).toBe(await visited(env));
    expect(await visited(e)).toContain(`<script src="${readers.SHARE_PATH}" defer></script>`);
    expect(await get(readers.SHARE_PATH, e)).toBe(await get(readers.SHARE_PATH, env));
    for (const { path } of pagesOf().filter((p) => p.path !== demo.CREDITS_PATH)) {
      const [dressed, plain] = [await get(path, e), await get(path, env)];
      expect(dressed, path).not.toBe(plain);
      expect(less(dressed), path).toBe(plain);
      // Nothing of a mark stands outside a block.
      for (const mark of ["demo-band", "demo-stays", "demo-foot", "demo-js", demo.STRONG]) expect(less(dressed), `${path}: ${mark}`).not.toContain(mark);
      // The page's ground and the phone's own frame are live's: no block sets either, and the line above her box is nowhere.
      for (const mark of dressed.match(demo.BLOCKS)!) expect(mark, path).not.toMatch(/--bg\s*:|theme-color|(^|[\s,}])(html|body)[^{}]*\{[^}]*background/);
      expect(dressed, path).not.toContain("demo-here");
      expect(dressed, path).not.toContain(esc(WORDS["demo.here"]));
    }
  });

  it("the model is sent the same request with the setting on or off, byte for byte: a call rebuilt from its rows under either is what was sent", async () => {
    const stub = stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words, for the request's proof", undefined, demoEnv());
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    const [row] = await rows<Record<string, any>>("SELECT * FROM model_call WHERE turn_id = ?", turn);
    const spec: data.CallSpec = {
      turnId: row!.turn_id, run: row!.run, n: row!.n, systemSha: row!.system_sha256, settingsSha: row!.settings_sha256, contextSha: row!.context_sha256,
      messageIds: JSON.parse(row!.message_ids), photoIds: JSON.parse(row!.photo_ids), toolResults: JSON.parse(row!.tool_results),
    };
    const [off, on] = [JSON.stringify(buildRequest(await data.requestParts(env, spec))), JSON.stringify(buildRequest(await data.requestParts(demoEnv(), spec)))];
    expect(on).toBe(off);
    expect(on).toBe(stub.sent[0]!.text);
    for (const id of DEMO_IDS) expect(on, id).not.toContain(WORDS[id]);
    expect(on).not.toMatch(/d[ée]mo/i);
  });
});

describe("the marks, where DEMO is « oui »", () => {
  it("every page takes the band as the first thing in its body — its one phrase, nothing to touch — the band's style after the look's, and its head the name « Démo »", async () => {
    const e = demoEnv();
    expect(demo.BAND).toBe(`<div class="demo-band" id="demo-band" role="note">${WORDS["demo.band"]}</div>`);
    expect(demo.BAND).not.toMatch(/<a\b|href|<button/); // no link: she goes from one icon to the other on her Home Screen
    for (const { path, foot, hers } of [...pagesOf(), { path: `${ME}nowhere`, foot: 0, hers: 0 }]) {
      const page = await get(path, e);
      expect(page, path).toMatch(/<body[^>]*><!--demo--><div class="demo-band" id="demo-band"/); // a row of its own, above the page's own top bar
      expect([count(page, demo.BAND), count(page, demo.STYLE), count(page, demo.SCRIPT), count(page, demo.FOOT), count(page, demo.STAYS)], path).toEqual([1, 1, 1, foot, hers]);
      // Drawn after the look: the demo's style is the last thing in the head, after the look's stylesheet.
      expect(page, path).toContain(`<!--demo-->${demo.STYLE}<!--/demo--></head>`);
      expect(page, path).toContain(`<meta name="apple-mobile-web-app-title" content="${WORDS["demo.name"]}">`);    }
  });

  it("the band is the copy's, never a look's: whatever theme, size, cards or variant a page is dressed in, the same blocks follow it, the style last", () => {
    const plain = demo.dressed(readers.sitePage("Made up", "home", "<main class=\"page\"></main>"), "/");
    for (const theme of ["gris", "creme", "sauge", "brique"]) {
      const page = demo.dressed(readers.sitePage("Made up", "home", "<main class=\"page\"></main>", { ...AS_BUILT, theme, textSize: "tres-grand", cardStyle: "photo", css: ":root { --made-up: 1; }" } as readers.Dressed), "/");
      expect(page).toContain(`<body class="home theme-${theme} size-tres-grand cards-photo"><!--demo--><div class="demo-band"`);
      // After the variant's own styles; and the phone's frame takes the readers page's own ground, said once, as on live.
      expect(page.indexOf(demo.STYLE)).toBeGreaterThan(page.indexOf(`<style id="variante">`));
      expect(page.match(/<meta name="theme-color"[^>]*>/g)).toEqual([`<meta name="theme-color" content="${readersGround({ ...AS_BUILT, theme })}">`]);
      expect(page.match(demo.BLOCKS)).toEqual(plain.match(demo.BLOCKS));
    }
    // Its words are of the site's own size: each is its written figure × the base, where a page sets no size too.
    expect(demo.STYLE).toContain(`calc(17px * var(--type, ${typed(1)}))`);
    expect(demo.STYLE).not.toContain("var(--type, 1)");
  });

  it("a look is still judged true: her site drawn small in a look's card, and the pages under his key that a release's pictures are taken of, carry no mark", async () => {
    const e = demoEnv({ TARI_ENV: "test" });
    await addHisKey();
    // Her signed-in phone asks its home with a look to preview: the page as live would serve it, no block in it.
    const small = await (await anon("/?apercu=" + "a".repeat(32), { headers: { cookie: COOKIE } }, e)).text();
    expect(small).toContain(`id="titre"`); // the home…
    expect(small).not.toMatch(/\/cuisine|hbar|<dialog|rows-menu/); // …as a visitor sees it: no « Menu » in the card (design/product.md)
    expect(await (await anon("/", { headers: { cookie: COOKIE } }, e)).text()).toContain(`id="menu"`); // her signed-in phone's own home
    expect(small).not.toMatch(demo.BLOCKS);
    // Anyone else adding that word to the address gets the demo's home, marked like any page of it.
    expect(await (await anon("/?apercu=" + "a".repeat(32), {}, e)).text()).toContain(demo.BAND);
    for (const path of ["", "recette/nothing-there", "cuisine/"]) {
      const page = await (await anon(`/o/${HIS_KEY}/apercu/${path}`, {}, e)).text();
      expect(page, path).toContain("<!doctype html>");
      expect(page, path).not.toMatch(demo.BLOCKS);
    }
  });

  it("its name and icons: the manifest says « Démo », its colours live's (v2.108) — in place of the test copy's own name too; each icon has live's size and kind, on the site's light grey (v2.110), and is never live's own", async () => {
    const e = demoEnv();
    const manifest = await (await anon("/manifest.webmanifest", {}, e)).json<Record<string, unknown>>();
    expect(manifest).toEqual({ ...install.manifest(env), name: "Démo", short_name: "Démo" });
    expect([manifest.background_color, manifest.theme_color]).toEqual([install.GROUND, install.GROUND]);
    expect((await (await anon("/manifest.webmanifest", {}, demoEnv({ TARI_ENV: "test" }))).json<Record<string, unknown>>()).name).toBe("Démo");
    expect(await (await anon("/", {}, demoEnv({ TARI_ENV: "test" }))).text()).not.toContain("Tari Test");
    for (const [path, size] of Object.entries(install.ICONS)) {
      const [mine, lives] = [await anon(path, {}, e), await anon(path)];
      expect([mine.status, mine.headers.get("content-type")], path).toEqual([200, lives.headers.get("content-type")]);
      const [all, was] = [new Uint8Array(await mine.arrayBuffer()), new Uint8Array(await lives.arrayBuffer())];
      const ico = path.endsWith(".ico");
      if (ico) expect([...all.subarray(0, 8), all[22], all[38]]).toEqual([0, 0, 1, 0, 3, 0, 16, 16, 32, 48]); // live's three sizes
      const png = ico ? all.subarray(new DataView(all.buffer).getUint32(22 + 12, true)) : all; // the .ico's second: 32
      const head = new DataView(png.buffer, png.byteOffset + 16, 10);
      expect([head.getUint32(0), head.getUint32(4), head.getUint8(8), head.getUint8(9)], path).toEqual([size, size, 8, 2]); // RGB: opaque, as live's
      expect(all, path).not.toEqual(was);
    }
    // What stands in each picture, and where: test-node/kit-icons.test.ts.
  });

  it("« Crédits photos »: a page at /credits, a line a photo — the keeper's own words, letter for letter, leading to the photo's page and to the licence — linked from the foot of the home, a recipe and the page for an address that leads nowhere, and from no other", async () => {
    const res = await anon(demo.CREDITS_PATH, {}, demoEnv());
    const page = await res.text();
    expect(res.status).toBe(200);
    expect(page).toContain(`<title>${WORDS["demo.credits"]}</title>`);
    expect(page).toContain(`<h1 class="large">${WORDS["demo.credits"]}</h1>`);
    expect(demo.CREDIT_LINES).toHaveLength(MADE_UP_CREDITS.length);
    const items = [...page.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]!);
    expect(items).toHaveLength(MADE_UP_CREDITS.length);
    items.forEach((item, i) => {
      const c = demo.CREDIT_LINES[i]!;
      // What is read is the keeper's line and nothing else; its two links are the photo's own page and the licence's address.
      expect(item.replace(/<[^>]+>/g, "")).toBe(esc(c.line));
      expect([...item.matchAll(/<a href="([^"]+)">/g)].map((m) => m[1])).toEqual([esc(c.page), esc(c.licence_url)]);
      expect(item).toContain(`<a href="${esc(c.licence_url)}">${esc(c.licence)}</a>`);
    });
    expect(page).toContain(`<a class="group backrow" href="/">`);
    expect(demo.FOOT).toBe(`<footer class="demo-foot"><a href="/credits">${WORDS["demo.credits"]}</a></footer>`);
  });

  it("the credits exist only while a line is owed (v2.109): with one line, the link at the foot of the home, a recipe and the missing page, and the page; with none, no link anywhere and the page's address leads nowhere; no sentence about generated photos", async () => {
    const lines = demo.CREDIT_LINES as unknown as object[], kept = [...lines];
    const link = `href="${demo.CREDITS_PATH}"`, read = async (path: string) => { const res = await anon(path, {}, demoEnv()); return { status: res.status, page: await res.text() }; };
    const paths = ["/", `/recette/${recipeId}`, "/recette/nothing-there"];
    try {
      lines.splice(1); // one line owed
      expect(demo.owesCredits()).toBe(true);
      for (const path of paths) expect([path, (await read(path)).page.includes(link)]).toEqual([path, true]);
      const page = await read(demo.CREDITS_PATH);
      expect([page.status, [...page.page.matchAll(/<li>/g)].length, page.page.includes("intelligence artificielle")]).toEqual([200, 1, false]);
      lines.splice(0); // none owed
      expect(demo.owesCredits()).toBe(false);
      for (const path of paths) expect([path, (await read(path)).page.includes(link), (await read(path)).page.includes(WORDS["demo.credits"])]).toEqual([path, false, false]);
      const gone = await read(demo.CREDITS_PATH), nowhere = await read("/recette/nothing-there");
      expect([gone.status, gone.page]).toEqual([404, nowhere.page]); // as any address that leads nowhere
    } finally { lines.splice(0, lines.length, ...kept); }
    expect(demo.CREDIT_LINES).toHaveLength(kept.length);
  });

  it("the demo's own file today: no credit is owed — every credited photo was replaced by a generated one — so the demo as deployed draws no link and has no credits page", async () => {
    expect(REAL_CREDITS).toEqual([]);
    CREDITS_NOW.splice(0, CREDITS_NOW.length, ...REAL_CREDITS);
    try {
      expect(demo.owesCredits()).toBe(false);
      for (const path of ["/", `/recette/${recipeId}`, "/recette/nothing-there"]) expect([path, (await (await anon(path, {}, demoEnv())).text()).includes('<footer class="demo-foot"')]).toEqual([path, false]);
      expect((await anon(demo.CREDITS_PATH, {}, demoEnv())).status).toBe(404);
    } finally { CREDITS_NOW.splice(0, CREDITS_NOW.length, ...MADE_UP_CREDITS); }
  });

  it("her thread's frame ends as on live, with no line above her box (v2.108); and none of the demo's words is a row, in her thread's read, or in what the model is sent", async () => {
    const e = demoEnv();
    expect(await get(ME, e)).toContain(`<ol class="flow" id="thread"></ol></main>`);
    const stub = stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words told to the demo", undefined, e);
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    for (const words of [...DEMO_IDS.map((id) => WORDS[id]), "démo", "Démo"]) {
      expect(JSON.stringify(stub.sent.map((s) => s.body)), words).not.toContain(words);
      expect(await (await call(`${ME}api/thread`, {}, e)).text(), words).not.toContain(words);
      expect(await rows("SELECT id FROM message WHERE instr(text, ?) > 0", words), words).toEqual([]);
    }
  });

  it("« Je garde » on the demo answers with the kept look's own ground, as on live (v2.108)", async () => {
    const lookId = newId();
    await env.DB.prepare("INSERT INTO look (id, theme, text_size, proposed_by) VALUES (?, 'creme', 'normal', 'chat')").bind(lookId).run();
    const kept = await (await post(`${ME}api/look/${lookId}/keep`, {}, demoEnv())).json<{ tapped: string; look: { ground: string } }>();
    expect([kept.tapped, kept.look.ground]).toEqual(["done", groundOf({ ...AS_BUILT, theme: "creme" })]);
    // …and her pages wear it: the demo's home is live's home in that look, but for its marks — on the readers' own ground for it.
    // Its home lists recipes, so its frame is the band's colour, the same in every look, and its body wears that look.
    const home = await (await anon("/", {}, demoEnv())).text();
    expect(home).toContain(`<meta name="theme-color" content="#f9ae3d">`);
    expect(home).toContain(`<body class="home vivante `);
  });

  it("the second fixed line: the server names the replies whose turn noted a wish or a message for him — the turn's last line from the chat, and no other reply; its words wait in her page for the demo's script", async () => {
    const e = demoEnv();
    const named = async () => (await (await call(`${ME}api/demo`, {}, e)).json<{ stays: string[] }>()).stays;
    const before = await named();
    const lastLine = async (turn: string | null) => (await rows<{ id: string }>("SELECT id FROM message WHERE turn_id = ? AND who = 'chat' ORDER BY rowid DESC LIMIT 1", turn))[0]!.id;
    stubModel([say("A made-up reply to plain words.")]);
    const plain = await send("made-up plain words", undefined, e);
    // A wish noted before its card was offered: as its turn wrote it then.
    stubModel([say(`Made up. ${WORDS["wish.noted"]}`)]);
    const wish = await send("un souhait inventé dans la démo", undefined, e);
    await env.DB.prepare("INSERT INTO wish (id, kind, text, summary, turn_id) VALUES (?, 'souhait', 'un souhait inventé dans la démo', 'made up', ?)").bind(newId(), wish.turn).run();
    // One noted from its card: the line is under that card, not under a reply (e2e/demo.spec.ts).
    const offered = stubModel([ask(tool("note_wish", "toolu_o", { words: "un autre", summary: "made up", kind: "souhait", step: "offer", card: "" })), say("Made up, I cannot.")]);
    await send("un autre", undefined, e);
    expect(await (await call(`${ME}api/card/${toolResult(offered.sent[1]!).value.card}/note`, { method: "POST" }, e)).json()).toEqual({ tapped: "done" });
    // One she said yes to: the line is under the reply that answers her; a no has none.
    const answered: string[] = [];
    for (const step of ["yes", "no"]) {
      const o = stubModel([ask(tool("note_wish", "toolu_p", { words: `encore un, ${step}`, summary: "made up", kind: "souhait", step: "offer", card: "" })), say("Made up, I cannot.")]);
      await send(`encore un, ${step}`, undefined, e);
      stubModel([ask(tool("note_wish", "toolu_q", { words: "made up", summary: "made up", kind: "souhait", step, card: toolResult(o.sent[1]!).value.card })), say("Made up, answered.")]);
      answered.push(await lastLine((await send(`made-up ${step}`, undefined, e)).turn));
    }
    stubModel([ask(tool("note_wish", "toolu_g", { words: "un message inventé pour lui", summary: "made up", kind: "pour Guillaume" }))]);
    const relay = await send("un message inventé pour lui", undefined, e);
    for (const t of [plain, wish, relay]) expect(await ended(t.turn)).toEqual({ status: "fait", error_kind: null });
    expect((await named()).slice(before.length)).toEqual([await lastLine(wish.turn), answered[0], await lastLine(relay.turn)]);
    expect(await named()).not.toContain(await lastLine(plain.turn));
    // The chat's own sentences are untouched: the wish's reply still ends as on live, and the message for him is its fixed line.
    expect((await rows<{ text: string }>("SELECT text FROM message WHERE id = ?", await lastLine(relay.turn)))[0]!.text).toBe(WORDS["wish.relay"]);
    expect(demo.STAYS).toBe(`<template id="demo-stays"><p class="demo-stays">${esc(WORDS["demo.stays"])}</p></template>`);
    expect(await get(ME, e)).toContain(`${demo.STAYS}${demo.SCRIPT}<!--/demo--></body>`);
    // A read, and her section's alone: with no sign-in it is refused like any of her routes.
    expect((await anon(`${ME}api/demo`, {}, e)).status).toBe(401);
  });

  it("the second fixed line never stands under a reply that noted a « problème », which does reach him — also when the same turn noted a wish; it still stands under the wish beside it", async () => {
    const e = demoEnv();
    const named = async () => (await (await call(`${ME}api/demo`, {}, e)).json<{ stays: string[] }>()).stays;
    const before = await named();
    const lastLine = async (turn: string | null) => (await rows<{ id: string }>("SELECT id FROM message WHERE turn_id = ? AND who = 'chat' ORDER BY rowid DESC LIMIT 1", turn))[0]!.id;
    const note = (id: string, kind: string) => tool("note_wish", id, { words: "des mots inventés", summary: "made-up summary of it", kind });
    stubModel([ask(note("toolu_p", "problème")), say(`Made up. ${WORDS["wish.problem"]}`)]);
    const problem = await send("des mots inventés, rien ne marche", undefined, e);
    // A wish of theirs, noted before its card was offered.
    const wished = (turn: string | null) => env.DB.prepare("INSERT INTO wish (id, kind, text, summary, turn_id) VALUES (?, 'souhait', 'un souhait inventé', 'made up', ?)").bind(newId(), turn).run();
    stubModel([ask(note("toolu_b2", "problème")), say(`Made up. ${WORDS["wish.problem"]}`)]);
    const both = await send("des mots inventés, et un souhait", undefined, e);
    stubModel([say(`Made up. ${WORDS["wish.noted"]}`)]);
    const wish = await send("des mots inventés pour un souhait", undefined, e);
    for (const t of [both, wish]) await wished(t.turn);
    for (const t of [problem, both, wish]) expect(await ended(t.turn)).toEqual({ status: "fait", error_kind: null });
    // The three turns did note what they were meant to: without it, the line's absence would prove nothing.
    expect(await rows("SELECT kind FROM wish WHERE turn_id IN (?, ?) ORDER BY kind", problem.turn, both.turn)).toEqual([{ kind: "problème" }, { kind: "problème" }, { kind: "souhait" }]);
    expect((await named()).slice(before.length)).toEqual([await lastLine(wish.turn)]);
  });

  it("her empty box's hint is the demo's own there, set before her page's script runs, and in her kitchen alone; the correction's hint and live's box keep theirs (v2.115)", async () => {
    const e = demoEnv(), hers = await get(ME, e), live = await get(ME, env);
    expect(count(hers, demo.HINT)).toBe(1);
    expect(demo.HINT).toContain(`W.hint="${WORDS["demo.hint"]}";`);
    expect(hers.indexOf("window.W=")).toBeLessThan(hers.indexOf(demo.HINT));
    expect(hers).toContain(`"hintFix":"${WORDS["box.hint.fix"]}"`);
    for (const page of [live, await get(ME, testEnv)]) {
      expect(page).toContain(`placeholder="${WORDS["box.hint"]}"`);
      expect(page).not.toContain("pour essayer");
    }
    for (const { path } of pagesOf().filter((p) => p.path !== ME)) expect(await get(path, e), path).not.toContain("demo-hint");
  });

  it("the test copy's limit, as its block of the configuration writes it (test-node/shape.test.ts holds the values): $2 on 10 March 2026 alone, $1 every other day", () => {
    const test = { DAILY_CAP_MICRO: 1_000_000, DAILY_CAP_RAISED_MICRO: 2_000_000, DAILY_CAP_RAISED_FROM: "2026-03-10", DAILY_CAP_RAISED_TO: "2026-03-10" };
    const on = (iso: string) => capMicro(test, new Date(iso));
    expect([on("2026-03-10T00:00:00Z"), on("2026-03-10T23:59:59.999Z")]).toEqual([2_000_000, 2_000_000]);
    expect([on("2026-03-09T23:59:59.999Z"), on("2026-03-11T00:00:00Z"), on("2027-03-10T12:00:00Z")]).toEqual([1_000_000, 1_000_000, 1_000_000]);
  });

  it("/health is untouched by the setting: the same fields, the copy's own name", async () => {
    expect(await (await anon("/health", {}, demoEnv())).json()).toEqual(await (await anon("/health", {}, testEnv)).json());
  });
});
