// The five settings, wired (design/decisions.md; design/look.md, « The five settings,
// drawn »): the chat's tool makes a proposed look and its card — never a kept one; her tap alone keeps it; every page
// is then drawn in it; the preview is her signed-in phone's alone. The look's own data side is test/look-settings.
// One file, in this order. Every recipe, word and photo here is made up.

import { beforeAll, describe, expect, it } from "vitest";
import { THEME_COLOURS, AS_BUILT } from "../src/dress";
import { sitePage } from "../src/readers";
import { herPage } from "../src/her-page";
import { newId } from "../src/ids";
import { css as trait } from "../src/look/variants/trait";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, classicHome, anon, call, fakeJpeg, post, publish, putPhoto, rows, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" }; // each « as it is »
type Look = { look: string; preview: string; turnId: string; state: string; given: Record<string, string> };
const looks = async () => (await (await call(`${ME}api/thread`)).json<{ looks: Look[] }>()).looks;
const home = async (path = "/", signedIn = false) => {
  const res = await (signedIn ? call(path, { headers: { cookie: "" } }) : anon(path));
  return { res, page: await res.text() };
};
/** The home as her signed-in phone gets it (the tests' sign-in rides `call` on her section only: here by hand). */
const hers = async (path: string) => {
  const { COOKIE } = await import("./helpers");
  const res = await anon(path, { headers: { cookie: COOKIE } });
  return { res, page: await res.text() };
};
const bodyClass = (page: string) => /<body class="([^"]+)"/.exec(page)![1]!;
/** She asks; the chat calls propose_look; returns the turn, the tool's result and the look's card. */
async function propose(input: Record<string, unknown>) {
  const stub = stubModel([ask(tool("propose_look", "toolu_look", { ...NOTHING, ...input })), say("Made up: here is your site with it.")]);
  const sent = await send("made-up: I would like my site to look different");
  return { turn: sent.turn!, result: toolResult(stub.sent[1]!), card: (await looks()).at(-1)! };
}
const tap = async (look: string, action: string) => {
  const res = await post(`${ME}api/look/${look}/${action}`, {});
  return { status: res.status, body: res.status === 200 ? await res.json<{ tapped: string }>() : null };
};

describe("a look proposed by the chat", () => {
  it("is a card in her thread and nothing on her site: the tool never approves; the preview is her signed-in phone's alone, never cached, never a reading", async () => {
    const before = (await home()).page;
    expect(bodyClass(before)).toBe("home vivante theme-creme size-normal cards-ligne");
    const { turn, result, card } = await propose({ theme: "creme", size: "grand" });
    expect(result.value).toMatchObject({ card: { look: card.look, given: { theme: "creme", text_size: "grand" } } }); // the engine's own names
    expect(card).toMatchObject({ turnId: turn, state: "ouverte", preview: `/?apercu=${card.look}` });
    expect((await home()).page).toBe(before); // her site is unchanged
    // The preview: her phone sees the change; anyone else asking the same address gets the site as it is.
    const views = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'vue'"))[0]!.n;
    const seen = await views();
    const shown = await hers(card.preview);
    expect(bodyClass(shown.page)).toBe("home vivante theme-creme size-grand cards-ligne");
    expect(shown.res.headers.get("cache-control")).toBe("private, no-store");
    expect(await views()).toBe(seen);
    expect(bodyClass((await home(card.preview)).page)).toBe("home vivante theme-creme size-normal cards-ligne");
    expect(bodyClass((await hers(`/?apercu=${newId()}`)).page)).toBe("home vivante theme-creme size-normal cards-ligne"); // no such look: the site as it is
  });

  it("a value the settings do not hold is refused to the model and writes nothing", async () => {
    const n = (await looks()).length;
    const stub = stubModel([ask(tool("propose_look", "toolu_bad", { ...NOTHING, theme: "made-up colour" })), say("Made up.")]);
    await send("made-up words");
    expect(toolResult(stub.sent[1]!)).toMatchObject({ is_error: true });
    expect(await looks()).toHaveLength(n);
  });
});

describe("the phone's frame round the readers' pages (design/look.md, v2.120)", () => {
  it("is the page's own ground, theme by theme, with no variant or one that sets none; a variant's when it sets one; her kitchen's and the code screen's never move", () => {
    const frame = (page: string) => /<meta name="theme-color" content="([^"]+)">/.exec(page)![1];
    const variant = "html:has(> body:is(#v, .home)), body:is(#v, .home) { --bg: #abcdef; } body:is(#v, .home).theme-sauge { --bg: #123456; }", plain = ":root { --bg: #abcdef; }";
    for (const [theme, hers, readers] of [["gris", "#f0f0ee", "#f5f4f1"], ["creme", "#f5efe2", "#f8f3e7"], ["sauge", "#e9efe6", "#eef3eb"], ["brique", "#f3e9e4", "#f7eeea"]] as const) {
      const look = { ...AS_BUILT, theme };
      for (const body of ["home", "recipe"]) {
        expect(frame(sitePage("Made up", body, "", look))).toBe(readers);
        for (const css of [trait, plain]) expect(frame(sitePage("Made up", body, "", { ...look, css } as typeof look))).toBe(readers); // a plain rule loses on the page, so on the frame
        expect(frame(sitePage("Made up", body, "", { ...look, css: variant } as typeof look))).toBe(theme === "sauge" ? "#123456" : "#abcdef");
      }
      // Her kitchen and the code screen are dressed neither by the readers' sheet nor by a variant: their frame stays with their page.
      for (const css of [undefined, variant]) {
        expect(frame(herPage({ ...look, css }))).toBe(hers);
        expect(frame(sitePage("Made up", "porte", "", { ...look, css } as typeof look))).toBe(hers);
      }
    }
  });
});

describe("her tap on a look's card", () => {
  it("« Je garde » keeps it — one event, hers — and every page is drawn in it; a second tap writes nothing; a tap that names nothing is a 404", async () => {
    const { card } = await propose({ theme: "sauge", title: "Made-up kitchen & co", size: "tres-grand", cards: "photo" });
    const kept = () => rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'look gardé' ORDER BY id");
    const n = (await kept()).length;
    expect(await tap(card.look, "keep")).toMatchObject({ status: 200, body: { tapped: "done" } });
    // The answer carries what her page sets where it stands: the body's classes, the ground, the variant's sheet.
    const again = await tap(card.look, "keep");
    expect(again.body).toMatchObject({ look: { dress: expect.stringMatching(/^theme-\S+ size-\S+ cards-\S+$/), ground: expect.stringMatching(/^#[0-9a-f]{6}$/), css: "" } });
    expect((await kept()).slice(n).map((e) => [e.who, JSON.parse(e.data).look])).toEqual([["elle", card.look]]);
    expect((await looks()).find((l) => l.look === card.look)!.state).toBe("gardée");
    expect(await tap(card.look, "keep")).toMatchObject({ status: 200, body: { tapped: "already" } });
    expect(await kept()).toHaveLength(n + 1);
    // The readers' home, a page that is not there, the code screen and her own section: all in the kept look.
    const { page } = await home();
    expect(bodyClass(page)).toBe("home vivante theme-sauge size-tres-grand cards-ligne");
    expect(page).toContain(`<h1 class="large">Made-up kitchen &amp; co</h1>`);
    expect(page).toContain("<title>Made-up kitchen &amp; co</title>");
    expect(page).toContain(`<meta name="theme-color" content="#f9ae3d">`); // the band's, in any look
    // The name under the Home Screen icon does not change with her title.
    expect(page.replace(/<meta name="apple-mobile-web-app-title"[^>]*>/, "")).not.toContain(WORDS["fam.title"]);
    expect(page).toMatch(/<meta name="apple-mobile-web-app-title" content="Tari (Kitchen|Test)">/);
    // That page has its own few rules: her colour and her size of letters are in them.
    expect((await home("/recette/nothing-there")).page).toContain(`:root { --ground: ${THEME_COLOURS.sauge!.hers}; --type: 1.24; }`);
    expect(bodyClass((await home("/porte")).page)).toBe("porte theme-sauge size-tres-grand cards-photo");
    expect(bodyClass(await (await call(ME)).text())).toBe("elle theme-sauge size-tres-grand cards-photo comptoir a-elle"); // in the living dress, which gives way to a colour she kept
    expect((await tap(newId(), "keep")).status).toBe(404);
    expect((await tap(card.look, "made-up")).status).toBe(404);
  });

  it("« Non merci » changes nothing of her site, once; a newer proposal folds the open one, and a late tap on it does nothing", async () => {
    const site = bodyClass((await home()).page);
    const first = await propose({ theme: "brique" });
    expect(await tap(first.card.look, "decline")).toEqual({ status: 200, body: { tapped: "done" } });
    expect(await tap(first.card.look, "decline")).toEqual({ status: 200, body: { tapped: "already" } });
    expect(await tap(first.card.look, "keep")).toMatchObject({ status: 200, body: { tapped: "closed" } });
    expect((await looks()).find((l) => l.look === first.card.look)!.state).toBe("refusée");
    const older = await propose({ size: "normal" });
    const newer = await propose({ size: "normal", theme: "creme" });
    const all = await looks();
    expect([all.find((l) => l.look === older.card.look)!.state, all.find((l) => l.look === newer.card.look)!.state]).toEqual(["remplacée", "ouverte"]);
    expect(await tap(older.card.look, "keep")).toMatchObject({ status: 200, body: { tapped: "closed" } });
    expect(bodyClass((await home()).page)).toBe(site);
  });
});

describe("the photo at the top of the home", () => {
  it("is a published recipe's first photo of the dish, under the title; a recipe with only a paper page is refused as a cover", async () => {
    await classicHome();
    const make = async (title: string, kind: string) => {
      const [messageId, photoId] = [newId(), newId()];
      await putPhoto(photoId, messageId, fakeJpeg(800, 600, [JFIF]));
      const stub = stubModel([ask(saveDraft("toolu_c", { title, category: "Plats", photos: [{ id: photoId, kind }] })), say("Made up.")]);
      await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [photoId] });
      await turns().idle();
      const id = toolResult(stub.sent[1]!).value.id as string;
      await publish(id);
      return { id, photoId };
    };
    const dish = await make("Made-up dish for the cover", "plat");
    const paper = await make("Made-up paper page", "recette papier");
    const refused = stubModel([ask(tool("propose_look", "toolu_p", { ...NOTHING, cover: paper.id })), say("Made up.")]);
    await send("made-up words");
    expect(toolResult(refused.sent[1]!)).toMatchObject({ is_error: true });
    const { card } = await propose({ cover: dish.id });
    const shown = await hers(card.preview);
    // The cover opens its recipe: a link to that recipe's page, the recipe's title written under the picture, in the same link.
    expect(shown.page).toMatch(new RegExp(`</div><figure class="cover"><a href="/recette/[^"]+"><span class="pz"><img src="/photo/${dish.photoId}\\.jpg" alt="" width="800" height="600"></span><span class="cvline"><span class="cvtitle">[^<]+</span></span></a></figure>`));
    expect((await home()).page).not.toContain(`class="cover"`); // not kept yet
    expect((await tap(card.look, "keep")).body).toMatchObject({ tapped: "done" });
    const covered = (await home()).page;
    const link = /<figure class="cover"><a href="(\/recette\/[^"]+)"><span class="pz"><img src="\/photo\/([0-9a-f]+)\.jpg"[^>]*><\/span><span class="cvline"><span class="cvtitle">([^<]+)</.exec(covered)!;
    expect(link[2]).toBe(dish.photoId);
    // Where it leads is that recipe's own page, and what it is called is that recipe's title, as its page writes it.
    const led = await (await anon(link[1]!)).text();
    expect(led).toContain(`/photo/${dish.photoId}.jpg`);
    expect(led).toContain(`<h1 class="large">${link[3]}</h1>`);
    // The card of the cover she has just kept shows her site as it is, cover included: it is what she asked for.
    expect((await hers(`${card.preview}&site=1`)).page).toContain(`class="cover"`);
    // A card that proposes anything else draws her home WITHOUT its cover, so that what changes is in the
    // frame — while she looks, and once she has kept it; her site itself keeps its cover all along.
    const kept = await propose({ theme: "brique" });
    const small = (await hers(kept.card.preview)).page;
    expect([small.includes(`class="cover"`), bodyClass(small).includes("theme-brique"), small.includes(`class="ghead"`)]).toEqual([false, true, true]);
    // « site=1 » is the frame of a card already answered: her site as it is now, not the look the card proposed.
    expect(bodyClass((await hers(`${kept.card.preview}&site=1`)).page)).not.toContain("theme-brique");
    expect((await tap(kept.card.look, "keep")).body).toMatchObject({ tapped: "done" });
    const after = (await hers(`${kept.card.preview}&site=1`)).page;
    expect([after.includes(`class="cover"`), bodyClass(after).includes("theme-brique")]).toEqual([false, true]);
    expect((await home()).page).toContain(`class="cover"`);
    expect((await home(`${kept.card.preview}&site=1`)).page).toContain(`class="cover"`); // anyone else gets the site as it is
    // A cover proposed with something else is still a cover proposed.
    const both = await propose({ cover: dish.id, theme: "sauge" });
    expect((await hers(both.card.preview)).page).toContain(`class="cover"`);
    // « aucune » takes the photo away; left empty, the cover stays as it is.
    const none = await propose({ cover: "aucune" });
    expect((await hers(none.card.preview)).page).not.toContain(`class="cover"`);
    expect((await tap(none.card.look, "keep")).body).toMatchObject({ tapped: "done" });
    expect((await home()).page).not.toContain(`class="cover"`);
  });
});
