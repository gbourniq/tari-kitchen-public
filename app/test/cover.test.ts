// The big picture of the home says what it is (design/decisions.md): the cover she chose, or the newest
// recipe that has a photo of its dish, with its name under it — each line of the ruling's first table, then the site
// itself: her « Publier » taps, a recipe corrected and published again, « aucune ». Everything here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { AS_BUILT } from "../src/dress";
import { homePage, newestDish } from "../src/readers";
import { newId } from "../src/ids";
import { currentLook, putLookBack } from "../src/look/kept";
import { publishedFirst, readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";
import { COOKIE, JFIF, ME, addHerKey, classicHome, anon, call, fakeJpeg, post, publish, putPhoto, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";

const photo = (n: number, kind: string) => ({ id: String(n).padStart(32, "0"), kind, width: 1200, height: 900 });
const made = (n: number, kind: string | null = "plat") =>
  ({ id: `made-up-${n}`, slug: `made-up-${n}`, body: { ...readBody({}), title: `Made-up dish ${n}`, category: "Plats" }, photos: kind ? [photo(n, kind)] : [] }) as unknown as Published;
const VISITOR = { signedIn: false };
/** The picture's figure, or null: which photo, where it leads, and the words under it in their order. */
// Since v2.166 a row stands there when two recipes or more have a photo of their dish and she chose none: the same
// three things are then read on its first card (the row itself is test/home-row.test.ts's).
const top = (page: string) => {
  const figure = /<figure class="cover">(.*?)<\/figure>/s.exec(page)?.[1] ?? /<figure class="cover rangee">.*?<div class="piste">(.*?)<\/a>/s.exec(page)?.[1];
  if (!figure) return null;
  const words = [...figure.matchAll(/<span class="(cvlatest|cvtitle(?: lg)?)">([^<]*)</g)].map((m) => m[2]);
  return { photo: /\/photo\/([^.]+)\.jpg/.exec(figure)![1], to: /href="([^"]+)"/.exec(figure)![1], words };
};
const shows = (n: number, ...words: string[]) => ({ photo: photo(n, "").id, to: `/recette/made-up-${n}`, words });
const LATEST = WORDS["fam.latest"];

describe("which picture, and what is said under it", () => {
  const FOUR = [made(4), made(3), made(2), made(1)], firsts = ["made-up-2", "made-up-4", "made-up-3", "made-up-1"];
  const chosen = (n: number) => ({ ...AS_BUILT, coverRecipeId: `made-up-${n}` });

  it("her choice, whatever the number of recipes: its title alone, even when it is the newest", () => {
    for (const all of [[made(1)], [made(2), made(1)], FOUR]) expect(top(homePage(all, VISITOR, chosen(1), newestDish(all, firsts)))).toEqual(shows(1, "Made-up dish 1"));
    expect(top(homePage(FOUR, VISITOR, chosen(2), newestDish(FOUR, firsts)))).toEqual(shows(2, "Made-up dish 2"));
  });

  it("no choice, four recipes: the one published for the first time most recently, « Dernière recette » above its title; the list's own order is not what counts, and does not move", () => {
    const page = homePage(FOUR, VISITOR, AS_BUILT, newestDish(FOUR, firsts));
    expect(top(page)).toEqual(shows(2, LATEST, "Made-up dish 2"));
    expect([...page.matchAll(/<span class="rtitle">([^<]*)</g)].map((m) => m[1])).toEqual([4, 3, 2, 1].map((n) => `Made-up dish ${n}`)); // it keeps its place there
  });

  it("her choice withdrawn, or left with no photo of its dish: as if she had not chosen", () => {
    const bare = [made(4), made(3), made(2), made(1, "recette papier")];
    expect(top(homePage(FOUR, VISITOR, chosen(9), newestDish(FOUR, firsts)))).toEqual(shows(2, LATEST, "Made-up dish 2"));
    expect(top(homePage(bare, VISITOR, chosen(1), newestDish(bare, firsts)))).toEqual(shows(2, LATEST, "Made-up dish 2"));
    expect(top(homePage([made(1)], VISITOR, chosen(9), newestDish([made(1)], firsts)))).toBeNull();
  });

  it("one to three recipes: none; no photo of a dish anywhere: none, and no cat", () => {
    for (const n of [0, 1, 2, 3]) expect(newestDish(FOUR.slice(0, n), firsts), `${n}`).toBeUndefined();
    const bare = [made(4, null), made(3, "recette papier"), made(2, null), made(1, null)], page = homePage(bare, VISITOR, AS_BUILT, newestDish(bare, firsts));
    expect(top(page)).toBeNull();
    expect(page).not.toContain("mascot");
  });

  it("the newest has no photo of its dish: an older one is shown, its title alone; a paper page is never the picture", () => {
    for (const kind of [null, "recette papier"]) {
      const all = [made(4), made(3), made(2, kind), made(1)];
      expect(top(homePage(all, VISITOR, AS_BUILT, newestDish(all, firsts)))).toEqual(shows(4, "Made-up dish 4"));
    }
  });

  it("a recipe with no « Publier » of hers comes after those that have one, in the list's order", () => {
    expect(newestDish(FOUR, ["made-up-1"])).toMatchObject({ recipe: { id: "made-up-1" }, newest: true });
    expect(newestDish(FOUR, [])).toMatchObject({ recipe: { id: "made-up-4" }, newest: true });
  });

  it("one link, said once by its own words: no aria-label, the image silent, its size written, never lazy; her title as text, never as markup", () => {
    const all = [{ ...made(4), body: { ...made(4).body, title: "Made-up <b>l'été</b>" } }, made(3, null), made(2, null), made(1, null)] as Published[]; // one photo alone: no row
    const figure = /<figure class="cover">.*?<\/figure>/s.exec(homePage(all, VISITOR, AS_BUILT, newestDish(all, ["made-up-4"])))![0];
    expect(figure).toBe(`<figure class="cover"><a href="/recette/made-up-4"><span class="pz"><img src="/photo/${photo(4, "").id}.jpg" alt="" width="1200" height="900"></span>`
      + `<span class="cvlatest">${LATEST}</span><span class="cvline"><span class="cvtitle">Made-up &lt;b&gt;l’été&lt;/b&gt;</span></span></a></figure>`);
  });
});

describe("on the site itself", () => {
  beforeAll(async () => { await addHerKey(); await classicHome(); });
  const say = (t: string) => ({ body: message([text(t)]) });
  const ask = (block: object) => ({ body: message([block], "tool_use") });
  const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
  /** A recipe saved by a turn and published by her tap; with `id`, a correction of that one, published again. */
  async function dish(title: string, more: { id?: string; photoId?: string } = {}) {
    const messageId = newId(), photoId = more.photoId ?? newId();
    if (!more.photoId) await putPhoto(photoId, messageId, fakeJpeg(800, 600, [JFIF]));
    const stub = stubModel([ask(saveDraft("toolu_c", { recipe_id: more.id ?? null, title, category: "Plats", photos: [{ id: photoId, kind: "plat" }] })), say("Made up.")]);
    await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: more.photoId ? [] : [photoId] });
    await turns().idle();
    const id = more.id ?? (toolResult(stub.sent[1]!).value.id as string);
    await publish(id);
    return { id, photoId };
  }
  const look = async (input: object) => {
    stubModel([ask(tool("propose_look", "toolu_l", { ...NOTHING, ...input })), say("Made up.")]);
    await send("made-up words");
    return (await (await call(`${ME}api/thread`)).json<{ looks: { look: string; preview: string }[] }>()).looks.at(-1)!;
  };
  const keep = async (id: string) => expect(await (await post(`${ME}api/look/${id}/keep`, {})).json()).toMatchObject({ tapped: "done" });
  const page = async (path = "/", hers = false) => (await anon(path, hers ? { headers: { cookie: COOKIE } } : {})).text();
  const said = async (path?: string, hers?: boolean) => { const t = top(await page(path, hers)); return t && [t.photo, ...t.words]; };

  it("the newest by her first « Publier »: an old recipe corrected and published again goes up the list, and is not « la dernière »; a look's card never draws it; « aucune » holds until she chooses", async () => {
    const [one, two] = [await dish("Made-up one"), await dish("Made-up two")];
    const three = await dish("Made-up three");
    expect(await said()).toBeNull(); // three recipes: they are shown large
    const four = await dish("Made-up four");
    for (const hers of [false, true]) expect(await said("/", hers)).toEqual([four.photoId, LATEST, "Made-up four"]);

    await dish("Made-up one, corrected", { id: one.id, photoId: one.photoId });
    const corrected = await page();
    expect([...corrected.matchAll(/<span class="rtitle">([^<]*)</g)].map((m) => m[1])[0]).toBe("Made-up one, corrected"); // the list's order, as it was
    expect(await publishedFirst(env)).toEqual([four, three, two, one].map((r) => r.id));
    expect(await said()).toEqual([four.photoId, LATEST, "Made-up four"]);

    // The small site in a look's card: no automatic picture, while she looks and once the card is answered; her own site keeps it.
    const theme = await look({ theme: "brique" });
    expect(await said(theme.preview, true)).toBeNull();
    await keep(theme.look);
    expect(await said(`${theme.preview}&site=1`, true)).toBeNull();
    expect(await said("/", true)).toEqual([four.photoId, LATEST, "Made-up four"]);
    expect(await said(theme.preview)).toEqual([four.photoId, LATEST, "Made-up four"]); // anyone else gets the site as it is

    // Her choice, drawn in its card with its name; then « aucune », which another change of look does not undo.
    const cover = await look({ cover: two.id });
    expect(await said(cover.preview, true)).toEqual([two.photoId, "Made-up two"]);
    await keep(cover.look);
    expect(await said()).toEqual([two.photoId, "Made-up two"]);
    // He puts the old look back: her home has the row again, with no choice of hers, and so has the card, answered.
    expect(await putLookBack(env, cover.look, theme.look, "lui")).toBe("done");
    for (const path of ["/", `${cover.preview}&site=1`]) expect(await said(path, true), path).toEqual([four.photoId, LATEST, "Made-up four"]);
    expect(await said(`${theme.preview}&site=1`, true)).toBeNull(); // another change's card: still no picture
    await keep(cover.look);
    const none = await look({ cover: "aucune" });
    expect(await said(none.preview, true)).toBeNull();
    await keep(none.look);
    expect(await said()).toBeNull();
    await keep((await look({ theme: "sauge" })).look);
    expect(await said()).toBeNull();
    await keep((await look({ cover: three.id })).look);
    expect(await said()).toEqual([three.photoId, "Made-up three"]);

    // « rangee »: the row again, after a chosen photo and after « aucune » alike — in its card before her
    // « Je garde », on the home after it, in the answered card too. Another change's card still draws no picture.
    const row = [four.photoId, LATEST, "Made-up four"], isRow = async (path?: string, hers?: boolean) => (await page(path, hers)).includes('<figure class="cover rangee">');
    const again = async () => {
      const back = await look({ cover: "rangee" });
      expect([await said(back.preview, true), await isRow(back.preview, true)]).toEqual([row, true]);
      expect(await isRow()).toBe(false); // nothing on her site before her tap
      await keep(back.look);
      for (const hers of [false, true]) expect([await said("/", hers), await isRow("/", hers)]).toEqual([row, true]);
      expect(await isRow(`${back.preview}&site=1`, true)).toBe(true);
      return back.look;
    };
    const chosen = (await currentLook(env))!.id, kept = await again();
    const theme2 = await look({ theme: "gris" });
    expect(await said(theme2.preview, true)).toBeNull();
    await keep(theme2.look);
    expect([(await currentLook(env))!.cover_recipe_id, await isRow()]).toEqual(["rangee", true]); // another change keeps the row
    // The last change put back, then the row's own: her chosen photo again.
    expect(await putLookBack(env, theme2.look, kept, "lui")).toBe("done");
    expect(await isRow()).toBe(true);
    expect(await putLookBack(env, kept, chosen, "lui")).toBe("done");
    expect(await said()).toEqual([three.photoId, "Made-up three"]);
    // No photo at all stays possible, and is not the row; then the row once more.
    await keep((await look({ cover: "aucune" })).look);
    expect([await said(), await isRow()]).toEqual([null, false]);
    await again();
  }, 30_000);
});
