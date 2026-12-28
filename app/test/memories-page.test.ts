// « Mes souvenirs », her page, its row in « Menu » and the two lines of a recipe's card (design/decisions.md, points 3 and 5): what each shows and when, one row a touch and none twice, and that nothing of it is on a page
// anyone else opens. Every way out of the ruling's table is memories-leak.test.ts's. Memories are planted through
// src/memories.ts. Every word, dish and name below is made up.

import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AGENT_PATH } from "../src/agent-words";
import { EXAMPLES } from "../src/examples/index";
import { newId, sha256Hex } from "../src/ids";
import { change, keep, take } from "../src/memories";
import { esc } from "../src/pages";
import { tie } from "../src/tie";
import { TOUCH_TAG } from "../src/touch";
import { WORDS } from "../src/words";
import { COOKIE, ME, ORIGIN, addHerKey, anon, call, classicHome, post, rows, siteHome } from "./helpers";
import { HIS_KEY, addHisKey } from "./wish-helpers";

const HERE = `${ME}souvenirs`, SESSION = "5e".repeat(16);
const own = (id: keyof typeof WORDS) => esc(tie(WORDS[id]));
const LONG = "Au bal de Farfelonde, grand-mère Zélie portait sa tarte comme une couronne.";
type Fields = { title?: string; story?: string; tip?: string; steps?: string[]; category?: string };
type Card = { id: string; recipe: string; line: string; memories?: number; exposes?: true };

beforeAll(async () => { await addHerKey(); await addHisKey(); });
beforeEach(async () => { await siteHome(); });

const bodyOf = (f: Fields) => JSON.stringify({ title: "Plat inventé", category: "Plats", ingredients: [{ text: "2 œufs", unsure: false }], steps: ["Cuire."], tip: "", story: "", ...f });
/** A made-up recipe with these versions; `shown`: which one is on her site, 0 for none. */
async function recipe(versions: Fields[], shown = 0, state = shown ? "publiée" : "brouillon"): Promise<string> {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, shown ? id : null, state, shown ? 1 : 0, versions.length, shown || null),
    ...versions.map((v, i) => env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, ?, ?, 'tool')").bind(id, i + 1, bodyOf(v))),
  ]);
  return id;
}
async function card(of: string, version: number, kind = "recette", state = "ouverte"): Promise<string> {
  const id = newId();
  await env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, ?, ?, ?, ?)").bind(id, kind, of, version, state).run();
  return id;
}
const kept = async (of: string, words: string) => (await keep(env, of, words))!.id;
const page = async (at = HERE, e: Env = env) => (await call(at, {}, e)).text();
const mine = (id: string) => rows<{ how: string; session_id: string | null }>("SELECT how, session_id FROM souvenir WHERE souvenir = ? ORDER BY id", id);
/** What the page writes of one memory. */
const row = (html: string, id: string) => new RegExp(`<li id="s-${id}">.*?</li>`, "s").exec(html)?.[0] ?? "";
const cardOf = async (id: string) => ((await (await call(`${ME}api/thread`)).json()) as { cards: Card[] }).cards.find((c) => c.id === id)!;
const count = async (table: string) => (await rows<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))[0]!.n;
const faulty: Env = { ...env, DB: new Proxy(env.DB, { get(db, p) {
  if (p === "prepare") return (sql: string) => db.prepare(/souvenir/i.test(sql) ? "SELECT made_up FROM nowhere" : sql);
  const v = Reflect.get(db, p) as unknown;
  return typeof v === "function" ? v.bind(db) : v;
} }) } as Env;

describe("her page", () => {
  it("with none: whose page it is, then how to begin; no list, nothing folded, no last line", async () => {
    const html = await page();
    expect(html).toContain(`<main class="wishes"><p class="m-lead">${own("memories.lead")}</p><p class="w-empty">${own("memories.empty")}</p></main>`);
    expect(html).toContain(`<h1>${own("memories.title")}</h1>`);
    for (const id of ["memories.how", "memories.drop", "memories.back"] as const) expect(html, id).not.toContain(own(id));
  });

  it("a heading a recipe, the one last added to first, by its title of the day; each memory whole, as text, with its day and its words to touch; last, how to add one", async () => {
    const [tarte, soupe] = [await recipe([{ title: "Tarte d'avant" }, { title: "Tarte <b>inventée</b>" }]), await recipe([{ title: "Soupe inventée" }], 1)];
    const first = await kept(tarte, "Un <i>premier</i> mot,\nsur deux lignes & plus."), second = await kept(soupe, "La soupe du soir où il a neigé."), third = await kept(tarte, "Un deuxième, plus tard.");
    const res = await call(HERE), html = await res.text();
    expect([res.status, res.headers.get("cache-control"), res.headers.get("referrer-policy")]).toEqual([200, "no-store", "same-origin"]);
    expect([...html.matchAll(/<section class="w-group" id="r-([0-9a-f]{32})"><h2>(.*?)<\/h2>/g)].map((m) => [m[1], m[2]])).toEqual([[tarte, "Tarte &lt;b&gt;inventée&lt;/b&gt;"], [soupe, "Soupe inventée"]]);
    expect([...html.matchAll(/<li id="s-([0-9a-f]{32})">/g)].map((m) => m[1])).toEqual([third, first, second]);
    const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(new Date()).replace(/^1 /, "1er ");
    expect(row(html, first)).toBe(`<li id="s-${first}"><p class="w-said">Un &lt;i&gt;premier&lt;/i&gt; mot,\nsur deux lignes &amp; plus.</p><p class="w-day">${day}</p>`
      + `<form class="w-form" method="post" action="souvenirs/${first}/retirer"><button type="submit" class="w-act">${own("memories.drop")}</button></form></li>`);
    expect(html).toContain(`<main class="wishes"><p class="m-lead">${own("memories.lead")}</p><section`);
    expect(html).toContain(`</section><p class="m-how">${own("memories.how")}</p></main>`);
    expect(html).not.toContain(own("memories.empty"));
    // Its row in the panel is the page she is on; no script but the touch's and « Menu »'s; nothing written by reading it.
    expect(html).toContain(`<a href="/cuisine/souvenirs" aria-current="page">`);
    expect(html.replace(TOUCH_TAG, "").match(/<script[^>]*>/g)).toEqual([expect.stringMatching(/^<script src="page\/menu-[0-9a-f]+\.mjs">$/)]);
    const before = [await count("event"), await count("souvenir")];
    await page();
    expect([await count("event"), await count("souvenir")]).toEqual(before);
  });

  it("the day is the one she told it, « 1er » and in Paris, with its year when it is not this one; a correction shows the new words and keeps that day", async () => {
    const dish = await recipe([{}]), old = newId();
    await env.DB.prepare("INSERT INTO souvenir (souvenir, recipe_id, text, how, at) VALUES (?, ?, 'Un vieux mot.', 'dit', '2021-04-30T22:30:00.000Z')").bind(old, dish).run();
    await change(env, old, "Un vieux mot corrigé.");
    const said = row(await page(), old);
    expect(said).toContain(`<p class="w-said">Un vieux mot corrigé.</p><p class="w-day">1er mai 2021</p>`);
    expect(said).not.toContain("Un vieux mot.");
  });

  it("whatever becomes of the recipe — a draft, set aside, withdrawn — its memory stays", async () => {
    for (const [title, shown, state] of [["Un brouillon", 0, "brouillon"], ["Une mise de côté", 0, "retirée"], ["Une retirée", 1, "retirée"]] as const) {
      const id = await kept(await recipe([{ title }], shown, state), `Un mot gardé pour ${title}.`);
      expect(row(await page(), id), title).toContain(`Un mot gardé pour ${title}.`);
    }
  });
});

describe("her two touches", () => {
  it("one row each, none twice, her sign-in on it; the page comes back on that memory, folded with the others taken out and open, then in its place", async () => {
    const dish = await recipe([{ title: "Plat aux touches" }]), id = await kept(dish, "Un mot à retirer."), other = await kept(dish, "Un mot qui reste.");
    const touch = (what: string) => post(`${HERE}/${id}/${what}`, {}), back = `/cuisine/souvenirs?ouvert=${id}#s-${id}`;
    const out = await touch("retirer");
    expect([out.status, out.headers.get("location"), out.headers.get("cache-control")]).toEqual([303, back, "no-store"]);
    await touch("retirer");
    expect(await mine(id)).toEqual([{ how: "dit", session_id: null }, { how: "retiré", session_id: SESSION }]);
    let html = await page(back);
    const folded = html.slice(html.indexOf('<details class="w-group w-old"'));
    expect(folded).toContain(`<details class="w-group w-old" open><summary><h2>Retirés (1)</h2></summary><h3>Plat aux touches</h3><ul class="w-list"><li id="s-${id}">`);
    expect(row(folded, id)).toContain(`action="souvenirs/${id}/reprendre"><button type="submit" class="w-act">${own("memories.back")}</button>`);
    expect(html.indexOf("Un mot à retirer.")).toBeGreaterThan(html.indexOf("w-old"));
    expect(row(html, other)).toContain(own("memories.drop"));
    expect(html.indexOf(own("memories.how"))).toBeGreaterThan(html.indexOf("</details>")); // the last line of all
    html = await page();
    expect(html).toContain('<details class="w-group w-old"><summary>'); // folded, when she comes by herself
    await touch("reprendre");
    await touch("reprendre");
    expect((await mine(id)).map((r) => r.how)).toEqual(["dit", "retiré", "remis"]);
    html = await page(back);
    expect(html).not.toContain("w-old");
    expect(row(html, id)).toContain(own("memories.drop"));
  });

  it("the only one taken out: how to begin, and the one she can put back", async () => {
    await env.DB.prepare("INSERT INTO souvenir (souvenir, recipe_id, text, how) SELECT m.souvenir, m.recipe_id, m.text, 'retiré' FROM souvenir m WHERE m.id = (SELECT max(n.id) FROM souvenir n WHERE n.souvenir = m.souvenir) AND m.how <> 'retiré'").run();
    const html = await page();
    expect(html).toContain(`<p class="w-empty">${own("memories.empty")}</p><details class="w-group w-old">`);
    expect(html).not.toContain(own("memories.how"));
  });

  it("no sign-in, one that has ended, another site's form or one that names no site: refused, and nothing written; an id that is no memory of hers changes nothing", async () => {
    const id = await kept(await recipe([{}]), "Un mot que personne d'autre ne touche."), before = await count("souvenir"), ended = "cd".repeat(32);
    await env.DB.prepare("INSERT INTO session (id, sha256, device, revoked_at) VALUES (?, ?, 'made-up phone', '2026-01-01T00:00:00.000Z')").bind(newId(), await sha256Hex(ended)).run();
    const send = (what: string, headers: Record<string, string>) => anon(`${HERE}/${id}/${what}`, { method: "POST", headers });
    for (const what of ["retirer", "reprendre"]) {
      for (const cookie of ["", `cuisine=${ended}`]) {
        const res = await send(what, { origin: ORIGIN, cookie });
        expect([res.status, res.headers.get("location"), await res.text()]).toEqual([303, "/porte", ""]);
      }
      for (const origin of ["https://made-up.invalid", "null"]) expect((await send(what, { origin, cookie: COOKIE })).status).toBe(403);
    }
    for (const [none, to] of [["not-an-id", "/cuisine/souvenirs"], ["0".repeat(32), `/cuisine/souvenirs?ouvert=${"0".repeat(32)}#s-${"0".repeat(32)}`]]) {
      const res = await post(`${HERE}/${none}/retirer`, {});
      expect([res.status, res.headers.get("location")]).toEqual([303, to]);
    }
    expect(await count("souvenir")).toBe(before);
    expect((await call(`${HERE}/${id}/retirer`)).status).toBe(404); // a link is no touch
    expect((await call(`${HERE}/${id}/effacer`, { method: "POST" })).status).toBe(404);
    expect((await call(`${HERE}?ouvert=<script>`)).status).toBe(200);
    // Heard from the page itself, as a browser sends its form.
    expect((await send("retirer", { origin: ORIGIN, cookie: COOKIE, "content-type": "application/x-www-form-urlencoded" })).status).toBe(303);
    expect(await count("souvenir")).toBe(before + 1);
  });
});

describe("« Aussi sur ton site »", () => {
  const MARK = ` · ${own("memories.public")}</p>`;
  /** Each case's own words: her whole site is read, so two cases that shared some would mark each other. */
  const marked = async (ids: string[]) => { const html = await page(); return ids.map((id) => row(html, id).includes(MARK)); };

  it("only while a page on her site holds the memory's words: not in a change that waits, not once withdrawn, not for that page's own title alone; still said of one she took out", async () => {
    const WORDS_OF = {
      there: "Tante Pulchérie gardait la recette sous une pile de draps brodés.", waits: "Le facteur Anselme goûtait toujours la croûte avant de sonner.",
      gone: "Nous avons ri jusqu'au matin quand le four a fumé.", title: "Gâteau renversé du cousin Théodule de Farfelonde", nowhere: "Ma voisine Philomène chantait faux en pelant les châtaignes.",
    };
    const there = await recipe([{ story: `Une histoire. ${WORDS_OF.there}` }], 1), waits = await recipe([{}, { story: WORDS_OF.waits }], 1);
    const ids = [await kept(there, WORDS_OF.there), await kept(waits, WORDS_OF.waits), await kept(await recipe([{ story: WORDS_OF.gone }], 1, "retirée"), WORDS_OF.gone),
      await kept(await recipe([{ title: WORDS_OF.title }], 1), WORDS_OF.title), await kept(await recipe([{}], 1), WORDS_OF.nowhere)];
    expect(await marked(ids)).toEqual([true, false, false, false, false]);
    // The waiting change published, then that memory taken out; the story taken out of the first.
    await env.DB.batch([
      env.DB.prepare("UPDATE recipe SET published_version = 2 WHERE id = ?").bind(waits),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, ?, 'tool')").bind(there, bodyOf({})),
      env.DB.prepare("UPDATE recipe SET latest_version = 2, published_version = 2 WHERE id = ?").bind(there),
    ]);
    await take(env, ids[1]!, true);
    expect(await marked(ids)).toEqual([false, true, false, false, false]);
  });

  it("every published recipe is read, each against its own title: a memory of a dish that is not on her site, whose words another recipe shows, is marked, until that one leaves", async () => {
    const words = "Oncle Barnabé a versé le rhum deux fois sans le dire.", named = "Brioche des trois lunes de Sainte Farfelue";
    const other = await recipe([{ story: `Une histoire. ${words}` }], 1), titled = await recipe([{ title: named }], 1), told = await recipe([{ story: named }], 1);
    const ids = [await kept(await recipe([{}]), words), await kept(await recipe([{}], 1, "retirée"), named), await kept(titled, `${named}, celle du dimanche.`)];
    expect(await marked(ids)).toEqual([true, true, true]); // the title of one page excuses nothing on another
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id IN (?, ?)").bind(other, told).run();
    expect(await marked(ids)).toEqual([false, false, false]);
  });

  it("common words: said of the memory's own recipe, whose page holds them; not of another dish's memory; a title alone, long as it is, says nothing of its own dish", async () => {
    const words = "C'est la recette de ma grand-mère.", long = "Daube du cousin Fulgence à la mode de Grandvaucel";
    const own = await kept(await recipe([{ story: words }], 1), words), other = await kept(await recipe([{}], 1), words), named = await kept(await recipe([{ title: long }], 1), `${long}, celle des noces.`);
    expect(await marked([own, other, named])).toEqual([true, false, false]);
  });

  it("a short memory that is only a common step is not said to be there; one that is in a story is", async () => {
    const step = await kept(await recipe([{ steps: ["Cuire à feu doux."] }], 1), "Cuire à feu doux"), story = await kept(await recipe([{ story: "Toujours remuer en chantant, disait-elle." }], 1), "Remuer en chantant");
    expect(await marked([step, story])).toEqual([false, true]);
  });
});

describe("the recipe's card in her chat", () => {
  it("how many memories the dish has, on its open card and on the one her site shows; not those taken out; nothing on a card with none, on an older one or on a question", async () => {
    const [draft, live, none] = [await recipe([{}]), await recipe([{}, {}], 1), await recipe([{}])];
    await kept(draft, "Un mot du brouillon.");
    await take(env, await kept(live, "Un mot retiré."), true);
    for (const words of ["Un mot.", "Un autre mot."]) await kept(live, words);
    const ids = [await card(draft, 1), await card(live, 1, "recette", "faite"), await card(live, 2), await card(none, 1), await card(live, 1, "recette", "remplacée"), await card(live, 1, "retrait")];
    const seen = [];
    for (const id of ids) seen.push((await cardOf(id)).memories);
    expect(seen).toEqual([1, 2, 2, undefined, undefined, undefined]);
  });

  it("the line, each time that touch would put on her site a memory it does not show now: a first « Publier », a change, an old version brought back, a withdrawn recipe; gone once published", async () => {
    const story = `Une histoire. ${LONG}`, draft = await recipe([{ story }]), change = await recipe([{}, { story }], 1), back = await recipe([{ story }, {}], 2), off = await recipe([{ story }], 1, "retirée");
    await kept(draft, LONG);
    const ids = [await card(draft, 1), await card(change, 2), await card(back, 1, "remise"), await card(off, 1), await card(back, 2)];
    const said = [];
    for (const id of ids) said.push((await cardOf(id)).exposes);
    expect(said).toEqual([true, true, true, true, undefined]);
    // Published: her site shows it, and the next change of that recipe says nothing of it.
    expect(await (await post(`${ME}api/card/${ids[0]}/publish`, {})).json()).toEqual({ tapped: "done" });
    expect((await cardOf(ids[0]!)).exposes).toBeUndefined();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, ?, 'tool')").bind(draft, bodyOf({ story, tip: "Une astuce." })),
      env.DB.prepare("UPDATE recipe SET latest_version = 2 WHERE id = ?").bind(draft),
    ]);
    expect((await cardOf(await card(draft, 2))).exposes).toBeUndefined();
  });

  it("read by the comparison, in every field and against every text ever kept — another recipe's, a corrected one, one taken out; the card's own title excuses, a short memory in a step says nothing", async () => {
    const elsewhere = await recipe([{}]), was = "Le jour du grand orage, tonton Barnabé a perdu son chapeau.", out = "La nappe bleue de Farfelonde sentait encore la lavande du jardin.";
    const id = await kept(elsewhere, was);
    await change(env, id, "Le jour du petit orage.");
    await take(env, await kept(elsewhere, out), true);
    await kept(elsewhere, "Remuer sans jamais s'arrêter");
    const line = async (f: Fields) => (await cardOf(await card(await recipe([f]), 1))).exposes;
    expect(await line({ story: was })).toBe(true);
    expect(await line({ tip: out.toUpperCase() })).toBe(true);
    expect(await line({ steps: ["Cuire.", out] })).toBe(true);
    expect(await line({ category: "Le jour du grand orage, tonton" })).toBe(true);
    expect(await line({ title: "Le jour du grand orage, tonton" })).toBeUndefined();
    expect(await line({ title: "Le jour du grand orage, tonton", story: "Le jour du grand orage, tonton riait." })).toBeUndefined();
    expect(await line({ steps: ["Remuer sans jamais s'arrêter."] })).toBeUndefined();
    expect(await line({ story: "Remuer sans jamais s'arrêter." })).toBe(true);
  });

  it("« Common words »: no line for words that say nothing, nor for a memory another recipe's page shows already, until that one leaves; a title of eight of its words has the line, though it is the card's own", async () => {
    const plain = "C'est la recette de ma grand-mère, elle la chantait en patois de Morvandiau.", shown = "Le jardinier Hyacinthe Poildeloup arrosait les fraises en smoking.";
    const long = "Gratin des sept lunes du cousin Balthazar Trouillefou";
    for (const words of [plain, shown, `${long}, un soir de foire.`]) await kept(await recipe([{}]), words);
    const other = await recipe([{ story: shown }], 1), line = async (id: string) => (await cardOf(id)).exposes;
    expect(await line(await card(await recipe([{ story: "C'est la recette de ma grand-mère." }]), 1))).toBeUndefined();
    expect(await line(await card(await recipe([{ story: plain }]), 1))).toBe(true);
    const waits = await card(await recipe([{ story: shown }]), 1);
    expect(await line(waits)).toBeUndefined();
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(other).run();
    expect(await line(waits)).toBe(true);
    expect(await line(await card(await recipe([{ title: long }]), 1))).toBe(true);
  });

  it("her memories cannot be read: her thread fails as an ordinary fault, and no card is given without its line", async () => {
    expect((await call(`${ME}api/thread`, {}, faulty)).status).toBe(500);
    expect((await call(HERE, {}, faulty)).status).toBe(500);
  });
});

describe("hers alone", () => {
  const ROW = `<a href="/cuisine/souvenirs"`;
  it("its row in « Menu », after « Mes souhaits », always there and with no number, on her pages, her site's home and an example's page; on no page a visitor is given", async () => {
    const html = await page(`${ME}menu`);
    expect(html).toContain(`<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v18l-5-4-5 4Z"/></svg>${ROW}>${own("memories.title")}</a></li>`);
    expect(html.indexOf(ROW)).toBeGreaterThan(html.indexOf('id="wishes"'));
    expect(html.indexOf(ROW)).toBeLessThan(html.indexOf("/cuisine/nouveautes"));
    for (const path of [ME, `${ME}souhaits`, `${ME}belle-photo`, `${ME}${AGENT_PATH}`]) expect(await page(path), path).toContain(ROW);
    const example = `/exemple/${EXAMPLES[0]!.id}`;
    for (const path of ["/", example]) expect(await (await anon(path, { headers: { cookie: COOKIE } })).text(), path).toContain(ROW);
    for (const path of ["/", example, "/porte", "/made-up"]) expect(await (await anon(path)).text(), path).not.toMatch(/souvenir/i);
  });

  it("a recipe's own page, in either home: a dish with a memory and its twin without one are the same page, to the letter; on her phone the bare row of « Menu » is all it says, to a visitor nothing", async () => {
    const [dish, twin] = [await recipe([{ story: "Une histoire inventée." }], 1), await recipe([{ story: "Une histoire inventée." }], 1)];
    await kept(dish, "Un mot sur ce plat, et sur lui seul.");
    for (const home of [siteHome, classicHome]) {
      await home();
      for (const cookie of ["", COOKIE]) {
        const read = async (id: string) => (await (await anon(`/recette/${id}`, { headers: cookie ? { cookie } : {} })).text()).replaceAll(id, "<id>");
        for (const id of [dish, twin]) await read(id); // what a first reading makes behind it is made
        const html = await read(dish);
        expect(html).toContain("Une histoire inventée.");
        expect(html).toBe(await read(twin));
        const bare = `${ROW}>${own("memories.title")}</a>`;
        expect(html.split(bare).length - 1).toBe(cookie ? 1 : 0);
        expect(html.replace(bare, "")).not.toMatch(/souvenir/i);
      }
    }
  });

  it("signed out, the page leads to the door with nothing in it; under his key, on the test copy, it is not there and her cards carry no number", async () => {
    const out = await anon(HERE);
    expect([out.status, out.headers.get("location"), out.headers.get("cache-control"), await out.text()]).toEqual([303, "/porte", "no-store", ""]);
    // Its own words: a page of her site may show those of the cases above.
    const words = "La lampe de Grisemine fumait quand on parlait trop fort.", dish = await recipe([{ story: words }]), at = `/o/${HIS_KEY}/apercu/cuisine`, copy = { ...env, TARI_ENV: "test" } as Env;
    await kept(dish, words);
    const id = await card(dish, 1);
    expect(await cardOf(id)).toMatchObject({ memories: 1, exposes: true });
    const thread = (await (await anon(`${at}/api/thread`, {}, copy)).json()) as { cards: Card[] };
    expect(Object.keys(thread.cards.find((c) => c.id === id)!)).not.toEqual(expect.arrayContaining(["memories"]));
    expect(JSON.stringify(thread.cards)).not.toMatch(/"(?:memories|exposes)"/);
    expect((await anon(`${at}/souvenirs`, {}, copy)).status).toBe(404);
  });
});
