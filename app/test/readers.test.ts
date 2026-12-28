// The readers' pages (design/architecture.md §3, §4, §12; design/look.md, « Grand »): the home and a recipe's page from
// published versions only — never a draft, a later change, her chat or the door — a published recipe's photos and no
// other, a withdrawn recipe's plain page, and what a request with no sign-in may write: one `vue` a path a minute.
// Every recipe, word and photo here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { AWAKE_PATH, AWAKE_TAG } from "../src/awake";
import { newId } from "../src/ids";
import { AS_BUILT } from "../src/dress";
import { DRAWING_FILES } from "../src/drawing-files";
import { homePage, missingPage, pictureOf, ingredientLine, ingredientsPart } from "../src/readers";
import { readBody } from "../src/recipes";
import { WORDS } from "../src/words";
import { COOKIE, JFIF, ME, addHerKey, classicHome, anon, call, fakeJpeg, post, publish, putPhoto, rows, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";

beforeAll(async () => { await addHerKey(); await classicHome(); }); // what this home draws; the living one is test/living.test.ts's
// The letter's tests, whatever drawings ship: the drawings in its place are test/drawing.test.ts's.
for (const name of Object.keys(DRAWING_FILES)) delete DRAWING_FILES[name];

const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });

/** A made-up recipe saved by one turn, with photos of the sizes given; returns its id and its photos' ids. */
async function recipe(input: Record<string, unknown>, photos: { width: number; height: number; kind: string }[] = []) {
  const messageId = newId();
  const ids: string[] = [];
  for (const p of photos) {
    const id = newId();
    await putPhoto(id, messageId, fakeJpeg(p.width, p.height, [JFIF]));
    ids.push(id);
  }
  const stub = stubModel([ask(saveDraft("toolu_f", { ...input, photos: ids.map((id, i) => ({ id, kind: photos[i]!.kind })) })), say("Made up.")]);
  await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: ids });
  await turns().idle();
  return { id: toolResult(stub.sent[1]!).value.id as string, photos: ids };
}
const get = async (path: string) => {
  const res = await call(path);
  return { res, page: await res.text() };
};

describe("the home", () => {
  it("with no recipe published: the title and the empty-book line, calm — and a draft changes nothing", async () => {
    await recipe({ title: "Made-up draft never shown", category: "Plats" });
    const { res, page } = await get("/");
    expect(res.status).toBe(200);
    expect(page).toContain(WORDS["fam.empty"]);
    expect(page).not.toContain("Made-up draft never shown");
    expect(res.headers.get("cache-control")).toBeNull();
  });

  it("lists published recipes by category as a meal runs, newest first in each, each with its photo, its title and the time when she gave one (v2.111)", async () => {
    const dessert = await recipe({ title: "Made-up tart", category: "Desserts" }, [{ width: 800, height: 600, kind: "plat" }]);
    const stew = await recipe({ title: "Made-up stew", category: "Plats", serves: "6", time: "1 h 15 de cuisson" });
    const paper = await recipe({ title: "Made-up gratin", category: "Plats", serves: "une grande tablée" }, [{ width: 600, height: 800, kind: "recette papier" }]);
    const soup = await recipe({ title: "Made-up soup", category: "Soupes" });
    const other = await recipe({ title: "Made-up jam", category: "Confitures" });
    for (const r of [dessert, stew, paper, soup, other]) await publish(r.id);
    const { page: whole } = await get("/"), page = whole.slice(whole.indexOf(`class="cat"`)); // the list alone: the big picture above it is test/cover.test.ts's
    const order = ["Soupes", "Made-up soup", "Plats", "Made-up gratin", "Made-up stew", "Desserts", "Made-up tart", "Confitures", "Made-up jam"];
    expect(order.map((w) => page.indexOf(`>${w}<`)).every((at, i, all) => at > 0 && (i === 0 || at > all[i - 1]!))).toBe(true);
    expect(page).toContain(`<span class="thumb dish pz"><img src="/photo/${dessert.photos[0]}-720.jpg" alt="" width="72" height="72"></span>`); // the small copies
    expect(page).toContain(`<span class="thumb paper pz"><img src="/photo/${paper.photos[0]}-720.jpg" alt="" width="54" height="72"></span>`);
    expect(page).toContain(`<span class="thumb letter soupes" aria-hidden="true">M</span>`);
    // One plain time in one form; a recipe without one has no second line, whatever else it holds.
    expect(page).toContain(`<span class="rtitle">Made-up stew</span><span class="rsub">1\u00a0h\u00a015</span></span>`);
    expect(page).toContain(`<span class="rtext"><span class="rtitle">Made-up gratin</span></span>`);
    expect(page.split(`class="rsub"`)).toHaveLength(2);
    // No servings in the list, in her words or in ours; the recipe's page and her card still say them.
    for (const never of ["Pour ", "une grande tablée"]) expect(page).not.toContain(never);
    expect((await get(`/recette/${stew.id}`)).page).toContain("<span>Pour 6 personnes</span>");
    expect((await get(`/recette/${paper.id}`)).page).toContain("<span>une grande tablée</span>");
    const hers = (await (await call(`${ME}api/thread`)).json<{ cards: { recipe: string; serves: string }[] }>()).cards;
    expect([stew.id, paper.id].map((id) => hers.find((c) => c.recipe === id)!.serves)).toEqual(["6", "une grande tablée"]);
    expect(page).toContain(`href="/recette/${stew.id}"`);
    expect(page).not.toContain(WORDS["fam.empty"]);
    expect(page).not.toContain("Made-up draft never shown");
    // Nothing of hers but the recipes: no way into her section, no chat, no door's mark.
    for (const never of ["/cuisine", `href="/porte"`, WORDS["fam.mine"], WORDS["head.todo"].split(" ")[0]!, "brouillon"]) expect(page).not.toContain(never);
  });
});

describe("the line under a recipe's name on the home (design/look.md, v2.126)", () => {
  it("one plain time in one form, or nothing; the recipe's own page keeps her words whole", async () => {
    const five = [["1 h 30 à 180 °C", "1 h 30"], ["1 h 30 de cuisson", "1 h 30"], ["1 h 15 de cuisson", "1 h 15"], ["1 h 15", "1 h 15"], ["10 min de cuisson, 2 h au frais", null], ["1 h 15 <le matin>", null]] as const;
    for (const [i, [time]] of five.entries()) { const r = await recipe({ title: `Made-up time ${i}`, category: "Plats", time }); await publish(r.id); }
    const { page } = await get("/");
    for (const [i, [time, row]] of five.entries()) {
      expect(page).toContain(`<span class="rtext"><span class="rtitle">Made-up time ${i}</span>${row ? `<span class="rsub">${row.replace(/ /g, "\u00a0")}</span>` : ""}</span>`);
      const own = new RegExp(`<a class="rrow" href="(/recette/[^"]+)"[^>]*>(?:(?!</a>).)*Made-up time ${i}<`).exec(page)![1]!;
      expect((await get(own)).page).toContain(time.replace("<", "&lt;").replace(">", "&gt;"));
    }
  });
});

describe("the empty home speaks to her on a signed-in phone (design/decisions.md, v2.135)", () => {
  const said = (page: string) => page.replace(/&#39;/g, "'").replace(/\u00a0/g, " ");
  const how = WORDS["fam.empty.how"].replace("{fam.mine}", WORDS["fam.mine"]).replace("raconte-lui", `<span class="nb" style="white-space:nowrap">raconte-lui</span>`); // never broken at its hyphen

  it("signed in: the two lines in the visitor's place, under the cat, the name read from « fam.mine »", () => {
    const page = homePage([], { signedIn: true });
    expect(said(page)).toMatch(new RegExp(`mascot-home-empty"[^>]*><p class="group emptyline">${WORDS["fam.empty.hers"]}</p><p class="group emptyline"[^>]*>${how}</p><a class="btn main" href="/cuisine/">${WORDS["fam.mine"]}</a></main>`)); // under them, the button they name
    expect(page).not.toContain(WORDS["fam.empty"]);
    expect(page).not.toMatch(/\{fam/);
  });

  it("a visitor: the page as it was, to the byte — neither line, no way in, no trace", () => {
    const page = homePage([], { signedIn: false }), cat = /<img class="mascot mascot-home-empty"[^>]*>/.exec(page)![0];
    const from = page.indexOf("<body"), foot = page.indexOf("<script>", from), body = page.slice(from, foot);
    expect(body).toBe(`<body class="home theme-${AS_BUILT.theme} size-normal cards-ligne"><main class="page"><div class="titleline" id="titre"><h1 class="large">${WORDS["fam.title"]}</h1></div>${cat}<p class="group emptyline">Les premières recettes arrivent bientôt.</p></main>`);
    expect(page.slice(foot)).not.toMatch(/carnet|cuisine/i);
    expect(said(page)).not.toMatch(/Tes recettes commencent|Touche «|cuisine/);
  });

  it("one recipe published: none of the three, for her or for a visitor", () => {
    const one = [{ id: "made-up", slug: "made-up", body: { ...readBody({}), title: "Made-up row", category: "Plats" }, fresh: false, photos: [] }] as unknown as Parameters<typeof homePage>[0];
    for (const signedIn of [true, false]) for (const id of ["fam.empty", "fam.empty.hers"] as const) expect(homePage(one, { signedIn })).not.toContain(WORDS[id]);
    expect(said(homePage(one, { signedIn: true }))).not.toContain(how);
  });
});

describe("the home's photos are asked for when she comes near them (design/decisions.md, v2.116)", () => {
  it("the first screen of the list — eight rows — is asked at once; every later row lazily, decoded off the page, its width and height written; the cover never lazily", () => {
    const row = (n: number) => ({ id: `made-up-${n}`, slug: `made-up-${n}`, body: { ...readBody({}), title: `Made-up row ${n}`, category: "Plats" }, fresh: false,
      photos: [{ id: String(n).padStart(32, "0"), kind: n % 3 ? "plat" : "recette papier", width: 800, height: 600 }] });
    const all = Array.from({ length: 12 }, (_, i) => row(i + 1));
    const page = homePage(all as unknown as Parameters<typeof homePage>[0], { signedIn: false }, { ...AS_BUILT, coverRecipeId: "made-up-1" });
    const imgs = [...page.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    const cover = imgs.filter((t) => page.indexOf(t) < page.indexOf('class="cat"') && page.includes(`<figure class="cover">`) && page.indexOf(t) > page.indexOf(`<figure class="cover">`))[0]!;
    expect(cover).not.toContain("loading");
    const thumbs = imgs.filter((t) => t !== cover && /\/photo\//.test(t));
    expect(thumbs).toHaveLength(12);
    expect(thumbs.map((t) => t.includes(`loading="lazy" decoding="async"`))).toEqual([...Array(8).fill(false), ...Array(4).fill(true)]);
    for (const t of thumbs) expect(t).toMatch(/ width="\d+" height="\d+"/); // its place is kept: nothing moves when it arrives
  });
});

describe("the one picture a recipe is shown by (design/decisions.md, v2.109 (c))", () => {
  it("its first photo of the dish, a paper page only when it has no other; her card and the recipe's own page keep the stored order, photo for photo", async () => {
    const [PAGE, DISH] = [{ width: 600, height: 800, kind: "recette papier" }, { width: 800, height: 600, kind: "plat" }];
    const cases = [
      { name: "pages then dishes", photos: [PAGE, PAGE, DISH, DISH], shown: 2, paper: false },
      { name: "pages only", photos: [PAGE, PAGE], shown: 0, paper: true },
      { name: "a dish then a page", photos: [DISH, PAGE], shown: 0, paper: false },
    ];
    for (const c of cases) {
      const r = await recipe({ title: `Made-up picture, ${c.name}`, category: "Made-up pictures" }, c.photos);
      await publish(r.id);
      const slug = (await rows<{ slug: string }>("SELECT slug FROM recipe WHERE id = ?", r.id))[0]!.slug;
      const page = (await get("/")).page, home = page.slice(page.indexOf(`class="cat"`)), row = home.slice(home.lastIndexOf("<li>", home.indexOf(`>Made-up picture, ${c.name}<`)), home.indexOf(`>Made-up picture, ${c.name}<`));
      const want = r.photos[c.shown]!;
      expect([c.name, row.includes(`/photo/${want}-720.jpg`), row.includes("thumb paper"), (row.match(/\/photo\//g) ?? []).length]).toEqual([c.name, true, c.paper, 1]);
      // The recipe's own page: every photo, in the stored order.
      const own = (await get(`/recette/${slug}`)).page;
      expect([c.name, [...own.matchAll(/\/photo\/([0-9a-f]{32})\.jpg/g)].map((m) => m[1]).filter((id, i, all) => all.indexOf(id) === i)]).toEqual([c.name, r.photos]);
      // Her card: the same order.
      const card = (await (await call(`${ME}api/thread`)).json<{ cards: { recipe: string; photos: { id: string }[] }[] }>()).cards.filter((k) => k.recipe === r.id).at(-1)!;
      expect([c.name, card.photos.map((p) => p.id)]).toEqual([c.name, r.photos]);
    }
    // The one function, on its own: no photo, no picture.
    expect(pictureOf({ photos: [] })).toBeUndefined();
    expect(pictureOf({ photos: [{ kind: null, id: "a" }, { kind: "plat", id: "b" }] })).toEqual({ kind: "plat", id: "b" });
  });
});

describe("the quantity an ingredient's line begins with (design/decisions.md, v2.167, A)", () => {
  it.each([
    ["4 c. à soupe de made-up paste", "4\u00a0c. à soupe"], ["2 cuillères à café de levure", "2\u00a0cuillères à café"], ["1 cuillère de miel", "1\u00a0cuillère"], ["une pincée de sel", "une\u00a0pincée"], ["Une grosse poignée de riz", "Une\u00a0grosse poignée"],
    ["3 oignons", "3"], ["2 filets de truite", "2\u00a0filets"], ["2 filetages", "2"], ["1/4 l d'huile", "1/4\u00a0l"], ["20cl de lait", "20cl"], ["2 à 3 gousses d'ail", "2 à 3\u00a0gousses"], ["½ litre d'eau", "½\u00a0litre"],
    ["un peu d'huile", "un peu"], ["quelques feuilles de menthe", "quelques\u00a0feuilles"], ["quelques olives", "quelques"], ["un oignon", "un"], ["douze œufs", "douze"], ["1 petit chou", "1"], ["2 morceaux de courge", "2\u00a0morceaux"],
    ["sel, poivre", null], ["farine : 500 g", null], ["unité de rien", null], ["dixième de rien", null], ["un peuplier", "un"], ["", null],
  ])("« %s »", (line, bold) => {
    const drawn = ingredientLine(line);
    expect(/<b>(.*?)<\/b>/.exec(drawn)?.[1] ?? null).toBe(bold);
    // Not one of her words is moved or changed: only the space that must not break, and the apostrophe as it is drawn.
    expect(drawn.replace(/<\/?b>/g, "").replaceAll("\u00a0", " ").replaceAll("’", "'")).toBe(line);
  });
  it("a figure she has not settled keeps its « (à vérifier) », once: never twice when her line says it already", () => {
    const page = ingredientsPart([{ text: "200 g de made-up sugar", unsure: true }, { text: "3 made-up eggs (à vérifier)", unsure: true }, { text: "made-up salt", unsure: false }]);
    expect(page).toContain(`<b>200\u00a0g</b> de made-up sugar <mark class="doubt">(à vérifier)</mark></span>`);
    expect(page.split("(à vérifier)")).toHaveLength(3);
  });
});

describe("a recipe's page", () => {
  it("shows the published version, part by part — and a part with nothing in it is absent", async () => {
    const full = await recipe({
      title: "Made-up blanquette", category: "Plats", serves: "6", time: "2 h",
      ingredients: [{ text: "1,2 kg de made-up veal", unsure: false }, { text: "made-up salt", unsure: false }],
      steps: ["Made-up step one.", "Made-up step two."], tip: "A made-up tip <b>of hers</b>.", story: "A made-up story.",
    }, [{ width: 1600, height: 1200, kind: "plat" }]);
    await publish(full.id);
    const { res, page } = await get(`/recette/${full.id}`);
    expect(res.status).toBe(200);
    expect(page).toContain(`<title>Made-up blanquette – ${WORDS["fam.title"]}</title>`);
    expect(page).toContain(`<figure class="hero group"><img src="/photo/${full.photos[0]}.jpg" srcset="/photo/${full.photos[0]}-1200.jpg 1200w, /photo/${full.photos[0]}.jpg 2048w" sizes="(max-width: 480px) 400px, 100vw" alt="${WORDS["card.photo.dish"]}" width="1600" height="1200" style="background-image: url(/photo/${full.photos[0]}-720.jpg); background-position: center; background-repeat: no-repeat; background-size: cover"></figure>`);
    expect(page).toContain(`<span class="tag plats">Plats</span><span>Pour 6 personnes</span>`);
    const tick = `<li><label><input type="checkbox" autocomplete="off"><span>`, step = `<li><label><input type="radio" name="etape" autocomplete="off"><span>`, end = "</span></label></li>";
    expect(page).toContain(`${tick}<b>1,2\u00a0kg</b> de made-up veal${end}${tick}made-up salt${end}`);
    expect(page).toContain(`<p class="how">Toucher l&#39;étape en cours.</p><ol class="group steps">${step}Made-up step one.${end}${step}Made-up step two.${end}</ol>`);
    expect(page).toContain(`<h2 class="ghead">${WORDS["fam.tip"]}</h2><p class="group say">A made-up tip &lt;b&gt;of hers&lt;/b&gt;.</p>`);
    expect(page).toContain(`<h2 class="ghead">${WORDS["card.story"]}</h2>`);
    expect(page.split(WORDS["fam.back"]).length).toBe(3); // the way back at the top and at the foot
    expect(page).not.toContain(WORDS["card.tip"]); // « Ton astuce » speaks to her: the readers read « Son astuce »

    // One person, one word: « 1 » alone; a range that begins or ends by it keeps the plural.
    for (const [serves, line] of [["1", "Pour 1 personne"], ["1 à 2", "Pour 1 à 2 personnes"], ["11", "Pour 11 personnes"]] as const) {
      const r = await recipe({ title: `Made-up for ${serves}`, serves });
      await publish(r.id);
      expect((await get(`/recette/${r.id}`)).page).toContain(`<span>${line}</span>`);
    }

    const bare = await recipe({ title: "Made-up bare one" });
    await publish(bare.id);
    const short = (await get(`/recette/${bare.id}`)).page;
    for (const absent of [WORDS["card.ingredients"], WORDS["card.steps"], WORDS["fam.tip"], WORDS["card.story"], "<figure", `class="facts"`]) expect(short).not.toContain(absent);
  });

  it("up to five photos swiped, with dots, in a frame the first photo shapes; a paper page whole", async () => {
    const r = await recipe({ title: "Made-up album" }, [
      { width: 600, height: 1200, kind: "plat" }, { width: 800, height: 600, kind: "recette papier" }, { width: 800, height: 600, kind: "plat" },
    ]);
    await publish(r.id);
    const { page } = await get(`/recette/${r.id}`);
    expect(page).toContain(`<figure class="hero group photos" style="--shape: 0.8000">`); // a standing photo, held at 4:5
    expect(page).toContain(`<img id="photo-2" class="paper" src="/photo/${r.photos[1]}.jpg" srcset="/photo/${r.photos[1]}-1200.jpg 1200w, /photo/${r.photos[1]}.jpg 2048w" sizes="(max-width: 480px) 400px, 100vw" alt="${WORDS["card.photo.paper"]}" width="800" height="600">`);
    expect(page).toContain(`<div class="dots" aria-hidden="true"><i class="on"></i><i></i><i></i></div>`);
  });

  it("keeps showing the published version while a later change waits for her « Publier »", async () => {
    const r = await recipe({ title: "Made-up as published", serves: "4" });
    await publish(r.id);
    stubModel([ask(saveDraft("toolu_c", { recipe_id: r.id, title: "Made-up changed since", serves: "8" })), say("Made up.")]);
    await post(`${ME}api/message`, { id: newId(), text: "made-up correction", photo_ids: [] });
    await turns().idle();
    const { page } = await get(`/recette/${r.id}`);
    expect(page).toContain("Made-up as published");
    expect(page).toContain("Pour 4 personnes");
    expect(page).not.toContain("Made-up changed since");
    expect((await get("/")).page).not.toContain("Made-up changed since");
  });

  it("a draft's address, an unknown one: 404 with the way back; a withdrawn recipe's: 404 and `readers.gone`", async () => {
    const draft = await recipe({ title: "Made-up never published" });
    for (const path of [`/recette/${draft.id}`, "/recette/nothing-of-that-name", "/recette/"]) {
      const { res, page } = await get(path);
      expect(res.status).toBe(404);
      expect(page).toContain(WORDS["fam.back"]);
      expect(page).not.toContain("plus en ligne");
      expect(page).not.toContain("Made-up never published");
    }
    const gone = await recipe({ title: "Made-up withdrawn" });
    await publish(gone.id);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(gone.id).run();
    const { res, page } = await get(`/recette/${gone.id}`);
    expect(res.status).toBe(404);
    expect(page).toContain(WORDS["readers.gone"].replace(/'/g, "&#39;"));
    expect(page).not.toContain("Made-up withdrawn");
    expect((await get("/")).page).not.toContain("Made-up withdrawn");
  });
});

describe("a photo on the site", () => {
  it("is served only while a published version of a published recipe holds it; a draft's, an original, a withdrawn recipe's: 404", async () => {
    const shown = await recipe({ title: "Made-up shown" }, [{ width: 640, height: 480, kind: "plat" }]);
    const draft = await recipe({ title: "Made-up draft with a photo" }, [{ width: 641, height: 480, kind: "plat" }]);
    await publish(shown.id);
    const res = await call(`/photo/${shown.photos[0]}.jpg`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    // Kept a day by the phone that has seen it, and by nothing between: not asked again at each page.
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(new Uint8Array(await res.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
    const again = await call(`/photo/${shown.photos[0]}.jpg`, { headers: { "if-none-match": res.headers.get("etag")! } });
    expect([again.status, again.headers.get("cache-control")]).toEqual([304, "private, max-age=86400"]); // once the day is over: the same file, kept a day more
    // A refusal is never kept: a photo published a minute later must show.
    for (const path of [`/photo/${draft.photos[0]}.jpg`, `/photo/${newId()}.jpg`, `/photo/${shown.photos[0]}`, "/photo/not-an-id.jpg"]) {
      const refused = await call(path);
      expect([refused.status, refused.headers.get("cache-control")], path).toEqual([404, "no-store"]);
    }
    // A photo added after the publication is not public until she publishes again.
    const [messageId, later] = [newId(), newId()];
    await putPhoto(later, messageId, fakeJpeg(642, 480, [JFIF]));
    stubModel([ask(saveDraft("toolu_p", { recipe_id: shown.id, photos: [{ id: shown.photos[0], kind: "plat" }, { id: later, kind: "plat" }] })), say("Made up.")]);
    await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [later] });
    await turns().idle();
    expect((await call(`/photo/${later}.jpg`)).status).toBe(404);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(shown.id).run();
    expect((await call(`/photo/${shown.photos[0]}.jpg`)).status).toBe(404);
  });
});

describe("a recipe as it is drawn (design/decisions.md, v2.69), and an address that leads nowhere (v2.68)", () => {
  it("a straight apostrophe between two letters is drawn as the typographic one — in the title, an ingredient, a step, her tip, the story; the stored text is untouched", async () => {
    const r = await recipe({ title: "Made-up gratin d'aujourd'hui", category: "Plats", ingredients: [{ text: "2 gousses d'ail", unsure: false }, { text: "' made-up, alone", unsure: false }],
      steps: ["Faire revenir l'oignon."], tip: "Made-up : c'est meilleur tiède.", story: "Made-up : la recette d'une voisine." });
    await publish(r.id);
    const { page } = await get(`/recette/${r.id}`);
    for (const drawn of ["Made-up gratin d’aujourd’hui", "2\u00a0gousses</b> d’ail", "Faire revenir l’oignon.", "c’est meilleur tiède.", "la recette d’une voisine."]) expect(page, drawn).toContain(drawn);
    expect(page).toContain("&#39; made-up, alone"); // not between two letters: left as it is
    expect((await get("/")).page).toContain("Made-up gratin d’aujourd’hui");
    const [stored] = await rows<{ body: string }>("SELECT body FROM recipe_version WHERE recipe_id = ? ORDER BY n DESC LIMIT 1", r.id);
    expect(stored!.body).toContain("d'aujourd'hui");
    expect(stored!.body).not.toContain("’");
  });

  it("its page carries the one script that says « Résultats » when it was opened from the home's search (v2.165), for anyone; a page that leads nowhere does not", async () => {
    const r = await recipe({ title: "Made-up found again", category: "Plats" });
    await publish(r.id);
    for (const page of [(await (await anon(`/recette/${r.id}`)).text()), (await get(`/recette/${r.id}`)).page]) {
      expect(page.split(`foundBack(${JSON.stringify(WORDS["find.back"])});`)).toHaveLength(2);
      expect(page).toContain(`<a class="back" href="/"`); // as served: « Toutes les recettes »
    }
    expect((await get("/recette/nothing-of-that-name")).page).not.toContain("foundBack");
  });

  it("an address that leads nowhere has its own sentence; a recipe that was once there keeps `readers.gone`", async () => {
    const nowhere = await get("/recette/nothing-of-that-name");
    expect(nowhere.res.status).toBe(404);
    expect(nowhere.page).toContain(`<p class="group emptyline">${WORDS["readers.missing"].replace("'", "&#39;")}</p>`);
    expect(nowhere.page).not.toContain("plus en ligne");
  });

  it("the tab of a page not found says so, under the site's title or hers when she changed it; the page itself does not", async () => {
    expect((await get("/recette/nothing-of-that-name")).page).toContain("<title>Page introuvable – Tari Kitchen</title>");
    for (const gone of [false, true]) {
      for (const [title, name] of [[null, "Tari Kitchen"], ["Made-up $& kitchen", "Made-up $&amp; kitchen"]] as const) {
        const page = missingPage(gone, { ...AS_BUILT, title });
        expect(page).toContain(`<title>Page introuvable – ${name}</title>`);
        expect(page.slice(page.indexOf("<body"))).not.toContain("introuvable");
      }
    }
  });
});

describe("what a request with no sign-in may write (§12, v2.17)", () => {
  const count = async (where = "1 = 1") => (await rows<{ n: number }>(`SELECT count(*) AS n FROM event WHERE ${where}`))[0]!.n;

  it("each page fifty times in a minute: one `vue` a path that exists, none for a 404, a photo, the stylesheet or /health", async () => {
    const r = await recipe({ title: "Made-up read often" });
    await publish(r.id);
    const before = await count();
    const vues = await count("kind = 'vue'");
    const asked = ["/", `/recette/${r.id}`, "/recette/nothing-there", "/nothing-here", `/photo/${newId()}.jpg`, "/health", "/robots.txt"];
    for (const path of asked) for (let i = 0; i < 50; i++) await call(path, { headers: { "user-agent": "made-up browser" } });
    const written = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'vue' ORDER BY id");
    const paths = written.map((w) => JSON.parse(w.data).path as string);
    // At most one for each of the two pages (the home may have had its row within the minute, from a test above).
    expect(paths.filter((p) => p === `/recette/${r.id}`)).toHaveLength(1);
    expect(await count("kind = 'vue'") - vues).toBeLessThanOrEqual(2);
    expect(await count() - before).toBe(await count("kind = 'vue'") - vues);
    expect(JSON.parse(written.at(-1)!.data)).toEqual({ path: `/recette/${r.id}`, ua: "made-up browser" });
  }, 30_000);

  it("a minute later, a page read again writes its row again", async () => {
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('vue', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-61 seconds'))")
      .bind(JSON.stringify({ path: "/recette/made-up-old" })).run();
    const r = await recipe({ title: "Made-up read later" });
    await publish(r.id);
    await env.DB.prepare("UPDATE recipe SET slug = slug WHERE id = ?").bind(r.id).run();
    const before = await count("kind = 'vue'");
    await call(`/recette/${r.id}`);
    await call(`/recette/${r.id}`);
    expect(await count("kind = 'vue'") - before).toBe(1);
  });
});

describe("the look's stylesheet", () => {
  it("is served under the address every page names, kept for good by a browser", async () => {
    const href = /<link rel="stylesheet" href="([^"]+)">/.exec((await get("/")).page)![1]!;
    expect(href).toMatch(/^\/grand-[0-9a-f]+\.css$/);
    const res = await call(href);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/css; charset=utf-8");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(await res.text()).toContain(".titleline");
  });
});

describe("every touch is seen (design/decisions.md, v2.146)", () => {
  it("the one script stands once in the head of every page of the site, deferred, kept for good; the stylesheet gives the four themes the pressed ground, and never the title", async () => {
    const r = await recipe({ title: "Made-up touched" });
    await publish(r.id);
    const tags = new Set<string>();
    for (const path of ["/", `/recette/${r.id}`, "/recette/nothing-there", "/porte"]) {
      const { page } = await get(path), found = page.match(/<script src="\/touch-[0-9a-f]+\.js" defer><\/script>/g) ?? [];
      expect(found, path).toHaveLength(1);
      expect(page.indexOf(found[0]!), path).toBeLessThan(page.indexOf("</head>"));
      tags.add(found[0]!);
    }
    expect(tags.size).toBe(1);
    const file = await call(/src="([^"]+)"/.exec([...tags][0]!)![1]!);
    expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")]).toEqual([200, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable"]);
    expect(await file.text()).toContain("going");
    const css = await (await call(/<link rel="stylesheet" href="([^"]+)">/.exec((await get("/")).page)![1]!)).text();
    expect(css).toContain("--touch: color-mix(in srgb, var(--bg) 88%, var(--ink))");
    expect(css).toContain("html { -webkit-tap-highlight-color: transparent; }");
    // The last word on the phone's flash is this one: nothing after it switches it off again.
    expect(css.lastIndexOf("-webkit-tap-highlight-color")).toBe(css.indexOf("-webkit-tap-highlight-color: rgb(23 24 26 / .14)"));
  });
});

describe("the screen kept on while she cooks: the server's part (design/decisions.md, v2.160 C)", () => {
  it("a recipe with steps names the switch's script once, deferred, with its word; the page holds no switch of its own; a recipe without steps and the home name nothing; the file is served, kept for good", async () => {
    const withSteps = await recipe({ title: "Made-up with steps", steps: ["Made-up step."] });
    const without = await recipe({ title: "Made-up without steps", ingredients: [{ text: "1 made-up thing", unsure: false }] });
    for (const r of [withSteps, without]) await publish(r.id);
    const { page } = await get(`/recette/${withSteps.id}`);
    expect(page.split(AWAKE_TAG)).toHaveLength(2);
    expect(AWAKE_TAG).toContain(`data-word="Garder l&#39;écran allumé" defer`);
    expect(AWAKE_TAG).toContain(`data-hour="S&#39;arrête après une heure sans toucher l&#39;écran."`);
    expect(page.replace(AWAKE_TAG, "")).not.toMatch(/awake-\w+\.js|class="awake|role="switch"/);
    for (const path of [`/recette/${without.id}`, "/", "/recette/nothing-there"]) expect((await get(path)).page, path).not.toContain("/awake-");
    const file = await call(AWAKE_PATH);
    expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")]).toEqual([200, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable"]);
    const script = await file.text();
    expect(script).toContain(`request("screen")`);
    expect(script).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|Audio|vibrate/); // nothing stored, nothing sent, no sound
  });
});

describe("a recipe's foot (design/decisions.md, v2.101): « Partager » for any visitor, « Poser une question » and « Corriger cette recette » for her alone", () => {
  const asHer = (path: string, init: RequestInit = {}) => anon(path, { ...init, headers: { cookie: COOKIE, origin: "https://your-domain.example", ...(init.headers as Record<string, string> | undefined) } });
  const slugOf = async (id: string) => (await rows<{ slug: string }>("SELECT slug FROM recipe WHERE id = ?", id))[0]!.slug;
  const counts = async () => (await rows<{ n: number }>("SELECT (SELECT count(*) FROM card) * 1000000 + (SELECT count(*) FROM message) * 1000 + (SELECT count(*) FROM event WHERE kind = 'tap') AS n"))[0]!.n;
  const WHOLE = { ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], serves: "4", time: "1 h" };

  it("a visitor's pages hold neither the words nor the address of her control; the recipe's page holds « Partager », hidden, and names the site's one script file, which is served", async () => {
    const r = await recipe({ title: "Made-up foot", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id);
    for (const path of [`/recette/${slug}`, "/", "/recette/made-up-nowhere"]) {
      const res = await anon(path);
      const page = await res.text();
      expect([path, page.includes(WORDS["fam.edit"]), page.includes(WORDS["fam.ask"]), page.includes("/cuisine"), page.includes("?recette="), page.includes("?question=")]).toEqual([path, false, false, false, false, false]);
      expect(res.headers.get("cache-control")).toBe(path === `/recette/${slug}` ? "private, no-cache" : null); // a visitor's recipe is not hers
    }
    const page = await (await anon(`/recette/${slug}`)).text();
    expect(page).toMatch(/<button type="button" class="act" id="partager" hidden data-title="Made-up foot" data-copied="Lien copié">/);
    expect(page).toContain(`>${WORDS["fam.share"]}</span></button>`);
    expect(page).not.toMatch(/ on[a-z]+="/); // no inline handler
    const src = /<script src="(\/partager-[0-9a-f]+\.js)" defer><\/script>/.exec(page)![1]!;
    const file = await anon(src);
    expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")]).toEqual([200, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable"]);
    expect(await file.text()).toContain("location.origin+location.pathname"); // the bare address: nothing after the path
    expect(await (await anon("/")).text()).not.toContain("partager");
  });

  it("her signed-in phone: the recipe's page holds the two links, to ask then to correct, carrying the PUBLIC slug and never an internal id, in an answer no cache keeps; the home and a missing page do not", async () => {
    const r = await recipe({ title: "Made-up for her", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id);
    const res = await asHer(`/recette/${slug}`);
    const page = await res.text();
    expect(page).toContain(`<a class="act" href="/cuisine/?recette=${slug}">${WORDS["fam.edit"]}</a><a class="act" href="/cuisine/?question=${slug}">${WORDS["fam.ask"]}</a>`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    if (slug !== r.id) expect(page).not.toContain(r.id);
    for (const path of ["/", "/recette/made-up-nowhere"]) expect(await (await asHer(path)).text()).not.toMatch(new RegExp(`${WORDS["fam.edit"]}|${WORDS["fam.ask"]}`));
    // Her kitchen's address with a recipe's name and no sign-in: the code screen.
    for (const how of ["recette", "question"]) {
      const door = await anon(`/cuisine/?${how}=${slug}`);
      expect([how, door.status, door.headers.get("location")]).toEqual([how, 303, "/porte"]);
    }
  });

  /** What the agent is told with her next message, and the lines of one kind in her thread. */
  const toldWith = async (words: string) => {
    const stub = stubModel([say("Made up.")]);
    await post(`${ME}api/message`, { id: newId(), text: words, photo_ids: [] });
    await turns().idle();
    return stub.sent[0]!.body.system[1].text as string;
  };
  type Thread = { messages: { id: string; fixed_id: string | null; text: string }[]; corrects: Record<string, { title: string; card: string; recipe: string }> };
  const threadNow = async () => (await asHer(`${ME}api/thread`)).json<Thread>();
  const askedLines = async () => (await threadNow()).messages.filter((m) => m.fixed_id === "question.ask");

  it("« Poser une question »: its own line, on the card of the version online, under the recipe's title; no model call, no card, no version; a second arrival writes no second line; the event says it is a question", async () => {
    const r = await recipe({ title: "Made-up to ask about", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id), [online] = await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ? AND state = 'faite'", r.id);
    const kept = () => rows("SELECT (SELECT count(*) FROM card) AS cards, (SELECT count(*) FROM recipe_version) AS versions, (SELECT count(*) FROM turn) AS turns");
    const stub = stubModel([]), before = await kept();
    for (const _ of [1, 2]) {
      const res = await post(`${ME}api/recette/${slug}/question`, {});
      expect([res.status, await res.json()]).toEqual([200, { tapped: "done" }]);
    }
    const [line, ...more] = await askedLines();
    expect([line!.text, more]).toEqual([WORDS["question.ask"], []]);
    expect((await threadNow()).corrects[line!.id]).toEqual({ title: "Made-up to ask about", card: online!.id, recipe: r.id });
    expect((await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'tap' AND card_id = ? AND json_extract(data, '$.tap') = 'correct' ORDER BY id", online!.id)).map((e) => JSON.parse(e.data)))
      .toEqual([{ tap: "correct", line: line!.id, question: true, version: 1 }, { tap: "correct", line: line!.id, shown: true, question: true, version: 1 }]);
    expect(await kept()).toEqual(before);
    expect(stub.sent.length).toBe(0);
    // Its cross takes it back, as « Corriger »'s: the agent is told of nothing.
    expect(await (await post(`${ME}api/card/${online!.id}/uncorrect`, {})).json()).toEqual({ tapped: "done" });
    expect(await askedLines()).toEqual([]);
    expect(await toldWith("made-up: something else")).not.toContain("just before this message");
  });

  it("her next message, and that one alone, is told to the agent as a question about that recipe, to answer from it and to change nothing she does not ask for; a change that waits is said", async () => {
    const r = await recipe({ title: "Made-up asked about", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id), LINE = `She touched « Poser une question » on the page of [${r.id}] Made-up asked about just before this message: her message is a question about that recipe, unless it plainly names another. Read that recipe with find_recipe, then answer from it. Save nothing and prepare nothing unless her words ask for a change.`;
    const WAITS = " Its last change is not on her site yet: the page she was reading shows the recipe as it was before that change.";
    await post(`${ME}api/recette/${slug}/question`, {});
    const told = await toldWith("made-up: can it be frozen?");
    expect(told.split("\n")).toContain(LINE);
    expect(told).not.toContain("She touched « Corriger »");
    expect(await toldWith("made-up: and something else")).not.toContain("She touched");
    await recipe({ recipe_id: r.id, serves: "8" }); // a change that waits for « Publier »
    await post(`${ME}api/recette/${slug}/question`, {});
    const LAST = "If your answer rests on one of these, answer from what it is now, and say in one short sentence that her site still shows the other until she touches « Publier » on its card.";
    // What differs, read from the version online: with two changes that wait, from that one and not from the last but one.
    expect(await toldWith("made-up: for how many?")).toContain(`${LINE + WAITS}\nWhat differs, on her page → now:\n- for how many: 4 → 8\n${LAST}`);
    await recipe({ recipe_id: r.id, serves: "6", title: "Made-up asked about" });
    await post(`${ME}api/recette/${slug}/question`, {});
    expect(await toldWith("made-up: for how many now?")).toContain("- for how many: 4 → 6\n");
    // « Corriger » is about the newest version: nothing of it there.
    await post(`${ME}api/recette/${slug}/corriger`, {});
    expect(await toldWith("made-up: more salt")).not.toContain("What differs");
  });

  it("one line waits at a time: to ask then to correct, or the other way, the last one stands and the agent is told of that one alone; « Publier » on that recipe closes it", async () => {
    const r = await recipe({ title: "Made-up both ways", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id), touch = async (how: string) => expect((await post(`${ME}api/recette/${slug}/${how}`, {})).status).toBe(200);
    const answered = (await askedLines()).length; // the tests before this one left theirs in her thread, rightly
    await touch("question");
    expect(await askedLines()).toHaveLength(answered + 1);
    await touch("corriger");
    expect(await askedLines()).toHaveLength(answered);
    let told = await toldWith("made-up: 200 g, not 300");
    expect([told.includes("She touched « Corriger »"), told.includes("She touched « Poser une question »")]).toEqual([true, false]);
    await touch("corriger");
    await touch("question");
    told = await toldWith("made-up: can it wait until tomorrow?");
    expect([told.includes("She touched « Corriger »"), told.includes("She touched « Poser une question »")]).toEqual([false, true]);
    await recipe({ recipe_id: r.id, serves: "8" });
    await touch("question");
    const waits = (await askedLines()).at(-1)!.id;
    await publish(r.id);
    expect((await askedLines()).map((m) => m.id)).not.toContain(waits);
  });

  it("the call her page makes: « Corriger »'s own tap on the card of the version online — its line last, no model call, no new card; with a change waiting, on the open card; a second arrival is a second touch", async () => {
    const r = await recipe({ title: "Made-up to mend", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id);
    const [online] = await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ? AND state = 'faite'", r.id);
    const stub = stubModel([]);
    const cards = (await rows("SELECT id FROM card")).length;
    const first = await post(`${ME}api/recette/${slug}/corriger`, {});
    expect([first.status, await first.json()]).toEqual([200, { tapped: "done" }]);
    expect((await rows<{ fixed_id: string | null }>("SELECT fixed_id FROM message ORDER BY at DESC, id DESC LIMIT 1"))[0]!.fixed_id).toBe("correct.ask");
    expect((await rows<{ card_id: string }>("SELECT card_id FROM event WHERE kind = 'tap' AND recipe_id = ? AND json_extract(data, '$.tap') = 'correct'", r.id)).map((e) => e.card_id)).toEqual([online!.id]);
    expect((await rows("SELECT id FROM card")).length).toBe(cards); // no new card
    const asked = async () => (await rows("SELECT id FROM message WHERE fixed_id = 'correct.ask'")).length, once = await asked();
    await post(`${ME}api/recette/${slug}/corriger`, {}); // again while the line waits: as a second touch on the card's button — no second line
    expect(await asked()).toBe(once);
    expect(stub.sent.length).toBe(0); // no model call
    // A change waits: the latest card is the open one, and the tap is made on it.
    await recipe({ recipe_id: r.id, serves: "8" });
    const [open] = await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ? AND state = 'ouverte'", r.id);
    stubModel([]);
    await post(`${ME}api/recette/${slug}/corriger`, {});
    expect((await rows<{ card_id: string }>("SELECT card_id FROM event WHERE kind = 'tap' AND recipe_id = ? AND json_extract(data, '$.tap') = 'correct' ORDER BY id DESC LIMIT 1", r.id))[0]!.card_id).toBe(open!.id);
  });

  /** Published for 4, then for 8, then its first version put back by her tap on « Remettre »: the site shows a version no recipe card carries. */
  async function putBack(title: string) {
    const r = await recipe({ title, ...WHOLE });
    await publish(r.id);
    await recipe({ recipe_id: r.id, serves: "8" });
    await publish(r.id);
    const card = newId();
    await env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'remise', ?, 1, 'ouverte')").bind(card, r.id).run();
    expect(await (await post(`${ME}api/card/${card}/restore`, {})).json()).toEqual({ tapped: "done" });
    return { id: r.id, card, slug: await slugOf(r.id) };
  }
  const lastTouched = async (id: string) =>
    (await rows<{ card_id: string }>("SELECT card_id FROM event WHERE kind = 'tap' AND recipe_id = ? AND json_extract(data, '$.tap') = 'correct' ORDER BY id DESC LIMIT 1", id))[0]?.card_id;

  it("a recipe put back with « Remettre »: the restore's own card stands for it — its line last, under its title — until another version is published", async () => {
    const r = await putBack("Made-up put back");
    const res = await post(`${ME}api/recette/${r.slug}/corriger`, {});
    expect([res.status, await res.json()]).toEqual([200, { tapped: "done" }]);
    const [line] = await rows<{ id: string; fixed_id: string | null }>("SELECT id, fixed_id FROM message ORDER BY at DESC, id DESC LIMIT 1");
    expect(line!.fixed_id).toBe("correct.ask");
    const { corrects } = await (await asHer(`${ME}api/thread`)).json<{ corrects: Record<string, { title: string; card: string }> }>();
    expect(corrects[line!.id]).toEqual({ title: "Made-up put back", card: r.card, recipe: r.id });
    // Its cross, on the restore's card: her touch takes the line back, and her thread no longer holds it.
    expect(await (await post(`${ME}api/card/${r.card}/uncorrect`, {})).json()).toEqual({ tapped: "done" });
    const after = await (await asHer(`${ME}api/thread`)).json<{ messages: { id: string }[] }>();
    expect(after.messages.map((m) => m.id)).not.toContain(line!.id);
    // Another version published since: the restore's card no longer stands for the recipe; the recipe's own card does.
    await recipe({ recipe_id: r.id, serves: "10" });
    await publish(r.id);
    const [online] = await rows<{ id: string }>("SELECT c.id FROM card c JOIN recipe r ON r.id = c.recipe_id WHERE r.id = ? AND c.kind = 'recette' AND c.version = r.published_version", r.id);
    await post(`${ME}api/recette/${r.slug}/corriger`, {});
    expect(await lastTouched(r.id)).toBe(online!.id);
  });

  it("another recipe's « Corriger » still unanswered, then « Corriger cette recette » on one put back: the chat is told of the one put back, never the other", async () => {
    const a = await putBack("Made-up A put back");
    const b = await recipe({ title: "Made-up B left open", ...WHOLE });
    const [open] = await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ? AND state = 'ouverte'", b.id);
    expect(await (await post(`${ME}api/card/${open!.id}/correct`, {})).json()).toEqual({ tapped: "done" });
    const res = await post(`${ME}api/recette/${a.slug}/corriger`, {});
    const stub = stubModel([say("Made up.")]);
    await post(`${ME}api/message`, { id: newId(), text: "made-up: 200 g, not 300", photo_ids: [] });
    await turns().idle();
    const told = /She touched « Corriger » on the card of \[[^\]]+\] [^\n]*? just before/g;
    expect((stub.sent[0]!.body.system[1].text as string).match(told)).toEqual([`She touched « Corriger » on the card of [${a.id}] Made-up A put back just before`]);
    expect(res.status).toBe(200);
  });

  it("a name that leads to no recipe, a draft's, a withdrawn recipe's: not found, and nothing written; without a sign-in: refused", async () => {
    const r = await recipe({ title: "Made-up withdrawn", ...WHOLE });
    await publish(r.id);
    const slug = await slugOf(r.id);
    for (const how of ["corriger", "question"]) expect((await anon(`/cuisine/api/recette/${slug}/${how}`, { method: "POST", headers: { origin: "https://your-domain.example", "content-type": "application/json" }, body: "{}" })).status).toBe(401);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(r.id).run();
    const before = await counts();
    for (const how of ["corriger", "question"]) for (const name of [slug, "made-up-nowhere", "%E0%A4%A", r.id === slug ? "made-up-other" : r.id]) {
      const res = await post(`${ME}api/recette/${name}/${how}`, {});
      expect([how, name, res.status]).toEqual([how, name, 404]);
    }
    expect((await post(`${ME}api/recette/${slug}/made-up`, {})).status).toBe(404); // no other word is a road
    expect(await counts()).toBe(before);
  });
});
