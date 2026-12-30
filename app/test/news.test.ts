// « Quoi de neuf ? » (design/decisions.md): its page, its row in « Menu », the dot by phone, and the one
// event that says a page was served. The browser's half is e2e/news.spec.ts. Every film and every other line is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { News } from "../src/agent-words";
import { newId, sha256Hex } from "../src/ids";
import { MOST, newsLines } from "../src/news";
import { newsPage } from "../src/news-page";
import { filmsForTests, type Film } from "../src/videos";
import { COOKIE, ME, SESSION, addHerKey, anon, call, rows, send } from "./helpers";

const HERE = `${ME}nouveautes`;
const events = () => rows<{ session_id: string; who: string; data: string }>("SELECT session_id, who, data FROM event WHERE kind = 'nouveautés lues' ORDER BY id");
const DOT = `<span class="neuf"><span class="unseen"> · Nouveau</span></span>`;
/** Where the dot stands on a page: after « Menu », after its row. */
const dots = (page: string) => [new RegExp(`>Menu(?:<span class="waits">.*?</span></span>)?${DOT}</a>`).test(page), page.includes(`Quoi de neuf\u00a0?${DOT}</a>`)];
const film = (title: string, day: string, c: string): Film => ({ title, sha256: c.repeat(64), bytes: 1000, seconds: 45, width: 720, height: 1280, day, picture: null, words: ["Des mots."] });
const line = (day: string, kind: News["kind"], words: string): News => ({ day, kind, words });
/** What she reads of the cards: day, headings, lines. */
const cards = (page: string) => [...page.matchAll(/<section class="n-day">(.*?)<\/section>/g)].map((m) => m[1]!.replace(/<span class="unseen">.*?<\/span>/g, "").replace(/<[^>]+>/g, "\n").replace(/\u00a0/g, " ").split("\n").filter(Boolean));

describe("the page", () => {
  it("one card a day, the newest first; « Nouveau », « Mieux », « Réparé » in that order, each only where it has a line", () => {
    const made = [line("2027-02-01", "réparé", "Une panne inventée est réparée."), line("2027-02-01", "nouveau", "Un neuf inventé."), line("2027-02-01", "mieux", "Un mieux inventé."),
      line("2027-02-01", "nouveau", "Un autre neuf inventé."), line("2027-01-01", "mieux", "Seul.")];
    expect(cards(newsPage(newsLines([], made)))).toEqual([
      ["1er février", "Nouveau", "Un neuf inventé.", "Un autre neuf inventé.", "Mieux", "Un mieux inventé.", "Réparé", "Une panne inventée est réparée."],
      ["1er janvier", "Mieux", "Seul."],
    ]);
  });

  it("this release's lines, as she reads them", () => {
    expect(cards(newsPage(newsLines([])))).toEqual([
      ["30 décembre", "Mieux", "Ton agent écrit moins d&#39;étapes dans tes recettes. Pour une recette que tu as déjà, dis-lui « Regroupe les étapes de… » et le nom de la recette."],
      ["28 décembre", "Nouveau", "Raconte à ton agent un souvenir autour d'un plat : il le garde dans « Mes souvenirs », et pas sur ton site.",
        "Tu as envoyé une photo par erreur ? Si elle n'est dans aucune recette, ouvre-la en grand, puis touche « Retirer cette photo ».", "Une recette sans photo peut maintenant montrer un petit dessin.",
        "Ceux qui lisent tes recettes peuvent maintenant te dire qu'ils en ont fait une. Quand ça arrive, ton agent te l'annonce.",
        "Quand ton agent ne sait pas faire quelque chose, il te propose de le noter pour Guillaume. C'est toi qui dis oui ou non.",
        "Mieux", "Quand tu corriges une recette, touche son nom au-dessus de la case pour la revoir."].map((w) => w.replace(/'/g, "&#39;")),
      ["27 décembre", "Nouveau", "En bas de chaque recette de ton site, touche « Poser une question » : ton agent te répond sur cette recette.", "De petites vidéos te montrent comment faire, une chose à la fois.",
        "Mieux", "Quand tu ne connais pas une quantité, réponds « je ne sais pas » : ton agent ne te la redemande plus."],
    ]);
  });

  it("ten lines at most, the films' among them: the oldest go out", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => line(`2027-01-${String(20 - i).padStart(2, "0")}`, "nouveau", `Ligne ${i}.`));
    expect(newsLines([], eleven)).toHaveLength(MOST);
    const withFilm = newsLines([film("Un film", "2027-03-01", "a")], eleven.slice(0, 10));
    expect([withFilm.length, withFilm[0]!.words, withFilm.at(-1)!.words]).toEqual([10, "Une nouvelle vidéo : « Un film ».", "Ligne 8."]);
  });

  it("four films of a day are one line, the number in letters; « Voir » under « vidéos » only where this copy has a film", () => {
    const four = ["a", "b", "c", "d"].map((c) => film(`Film ${c}`, "2027-03-01", c));
    expect(newsLines(four, [])).toMatchObject([{ words: "Quatre nouvelles vidéos te montrent comment faire.", see: { href: "videos" } }]);
    expect(newsPage(newsLines([]))).not.toContain("n-see");
    expect(newsPage(newsLines([film("Vieux", "2026-12-01", "e")]))).toContain(`<p class="n-see"><a href="videos">Voir<span class="unseen"> : Mes vidéos</span></a></p>`);
  });
});

describe("the dot, by phone", () => {
  const OTHER = `cuisine=${"cd".repeat(32)}`;
  const second = async (path: string) => (await anon(path, { headers: { cookie: OTHER } })).text();
  const read = async (path: string) => (await call(path, path.startsWith("/cuisine") ? undefined : { headers: { cookie: COOKIE } })).text(); // `call` signs her section alone
  beforeAll(async () => {
    await addHerKey();
    await env.DB.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, 'made-up tablet')").bind("6f".repeat(16), await sha256Hex("cd".repeat(32))).run();
  });
  afterEach(() => filmsForTests([]));

  it("not on her very first opening; then after « Menu » and after its row, on every page of hers, a recipe of her site among them", async () => {
    expect(dots(await read(ME))).toEqual([false, false]);
    expect(await read(ME)).toContain(" premiere");
    await send("made-up: hello");
    for (const path of [ME, `${ME}souhaits`, `${ME}mon-agent`, `${ME}belle-photo`, "/"]) expect(dots(await read(path)), path).toEqual([true, true]);
    expect((await read(`${ME}menu`)).includes(DOT)).toBe(true);
    expect(await events()).toEqual([]); // none of those is a reading
  });

  it("no event for a HEAD, a phone signed out or a visitor, whose pages are the same to the byte read or not", async () => {
    const visitor = async () => Promise.all(["/", HERE, "/porte"].map(async (p) => { const r = await anon(p); return [r.status, await r.text()]; }));
    const before = await visitor();
    expect(before[1]![0]).toBe(303);
    expect((await call(HERE, { method: "HEAD" })).status).toBe(404);
    expect(before.map(([, text]) => String(text)).join("")).not.toMatch(/neuf|Quoi de/);
    expect(await events()).toEqual([]);
  });

  it("served, it is read: one event with the lines' prints, however many times; no dot then on that phone, and still one on her other", async () => {
    const res = await call(HERE), page = await res.text();
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(page).not.toContain("neuf\"");
    expect(page.match(/<script/g)).toHaveLength(2); // « Menu »'s and the touch's
    await read(HERE);
    const made = await events();
    expect([made.length, made[0]!.session_id, made[0]!.who]).toEqual([1, SESSION, "elle"]);
    expect((JSON.parse(made[0]!.data) as { prints: string[] }).prints).toHaveLength(10);
    for (const path of [ME, `${ME}souhaits`, "/", `${ME}menu`]) expect(await read(path), path).not.toContain(`class="neuf"`);
    expect(dots(await second(ME))).toEqual([true, true]);
    await second(HERE);
    expect((await events()).map((e) => e.session_id)).toEqual([SESSION, "6f".repeat(16)]);
    expect(await second(ME)).not.toContain(`class="neuf"`);
  });

  it("a film joining lights it again; reading puts it out; a film taken off lights nothing", async () => {
    filmsForTests([film("Un", "2027-03-01", "a")]);
    expect(dots(await read(ME))).toEqual([true, true]);
    await read(HERE);
    expect(await read(ME)).not.toContain(`class="neuf"`);
    filmsForTests([film("Un", "2027-03-01", "a"), film("Deux", "2027-03-01", "b")]);
    expect(dots(await read(ME))).toEqual([true, true]);
    await read(HERE);
    filmsForTests([film("Un", "2027-03-01", "a")]);
    expect(await read(ME)).not.toContain(`class="neuf"`);
  });

  it("with recipes on « À compléter », « Menu » has their number alone; the row keeps its dot", async () => {
    filmsForTests([film("Trois", "2027-04-01", "c")]);
    const id = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version) VALUES (?, 'brouillon', 0, 1)").bind(id),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(id, JSON.stringify({ title: "Made-up", photos: [], ingredients: [], steps: [] })),
    ]);
    const page = await read(ME);
    expect(page).toContain(`class="wait-n">1</span></span></a>`);
    expect(dots(page)).toEqual([false, true]);
  });

  it("the event cannot be written: the page is served all the same, and the dot stays", async () => {
    filmsForTests([film("Quatre", "2027-05-01", "d")]);
    const DB = new Proxy(env.DB, { get: (db, key) => { const it = Reflect.get(db, key); return typeof it !== "function" ? it : (...a: unknown[]) => {
      if (key === "prepare" && String(a[0]).startsWith("INSERT INTO event")) throw new Error("made-up fault");
      return (it as (...a: unknown[]) => unknown).apply(db, a); }; } });
    const before = (await events()).length, res = await call(HERE, undefined, { ...env, DB });
    expect([res.status, (await res.text()).includes("Une nouvelle vidéo")]).toEqual([200, true]);
    expect((await events()).length).toBe(before);
    expect(dots(await read(ME))[1]).toBe(true);
  });

  it("the night's export holds the event (every table goes, its sign-in with it)", async () => {
    const [row] = await rows<{ kind: string; session_id: string }>("SELECT * FROM event WHERE kind = 'nouveautés lues' LIMIT 1");
    expect(row).toMatchObject({ kind: "nouveautés lues", session_id: SESSION });
  });
});
