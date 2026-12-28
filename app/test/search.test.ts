// Search, the server's part (app/src/search.ts; design/decisions.md, part D): what is found, in which
// order, what goes back, and where her words never go. Nothing here is hers: every recipe and message is made up, and
// each test looks for words of its own, since no row is ever deleted. The positions: test-node/search-fold.test.ts.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { newId } from "../src/ids";
import type { Found, Span } from "../src/search";
import { COOKIE, ME, ORIGIN, addHerKey, anon, call, post, rows } from "./helpers";

beforeAll(async () => { await addHerKey(); });
afterEach(() => { vi.restoreAllMocks(); });

const PATH = `${ME}api/search`;
const ask = async (q: string, withEnv: Env = env): Promise<Found> => {
  const res = await post(PATH, { q }, withEnv);
  expect(res.status, q).toBe(200);
  return res.json<Found>();
};
/** A message, hers unless said; `at`: minutes after a made-up noon. */
async function say(text: string, { who = "elle", fixed = null as string | null, at = 0 } = {}) {
  const id = newId();
  await env.DB.prepare("INSERT INTO message (id, who, text, fixed_id, at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, who, text, fixed, new Date(Date.UTC(2026, 11, 18, 12, at)).toISOString()).run();
  return id;
}
/** A recipe, one version a body — an object, or the text as stored; `once`: it was on her site one day. */
async function cook(bodies: (object | string)[], state = "brouillon", slug: string | null = null, once = state === "publiée" || slug !== null) {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version) VALUES (?, ?, ?, ?, ?)").bind(id, slug, state, once ? 1 : 0, bodies.length),
    ...bodies.map((b, i) => env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, ?, ?, 'made up')").bind(id, i + 1, typeof b === "string" ? b : JSON.stringify(b))),
  ]);
  return id;
}
const at = (text: string, marks: Span[]) => marks.map((m) => text.slice(...m));

/** The same env, the database's statements listed; `batches`: how many trips made several reads at once. */
function watched() {
  const seen = { sql: [] as string[], batches: 0 };
  const DB = { prepare: (sql: string) => { seen.sql.push(sql); return env.DB.prepare(sql); }, batch: (l: D1PreparedStatement[]) => { seen.batches++; return env.DB.batch(l); } } as unknown as D1Database;
  return { env: { ...env, DB } as Env, seen, hers: () => seen.sql.filter((s) => /\b(FROM|INTO)\s+(message|recipe|card|event)\b/.test(s)) };
}

describe("how a word is found", () => {
  it("capitals, accents and « œ » never matter: « ete », « ÉTÉ » and « été » find the same, « oeuf » and « œuf » too", async () => {
    const summer = await say("La salade de l'été dernier"), eggs = [await say("Six œufs frais", { at: 1 }), await say("Casse l'œuf d'abord", { at: 2 })];
    await say("Un bœuf en daube", { at: 3 });
    for (const q of ["ete", "ÉTÉ", "été", "e\u0301te\u0301"]) expect((await ask(q)).messages.map((m) => m.id), q).toEqual([summer]);
    for (const q of ["oeuf", "œuf", "Œuf", "ŒUF"]) expect((await ask(q)).messages.map((m) => m.id), q).toEqual([...eggs].reverse());
  });

  it("« l'ail » with either apostrophe; « l » alone lights nothing beside it, and the extract is cut around « ail »", async () => {
    const id = await say(`Le lait et la levure, ${"doucement ".repeat(40)}puis l’ail haché`);
    for (const q of ["l'ail", "l’ail"]) {
      const { messages: [m] } = await ask(q);
      expect([m!.id, at(m!.text, m!.marks)]).toEqual([id, ["ail"]]);
      expect(m!.text).toMatch(/^… .*l’ail haché$/);
    }
  });

  it("every word must be there, wherever each stands in one message", async () => {
    const both = await say("Du fenouil au four, avec un peu de réglisse");
    await say("Du fenouil seul");
    expect((await ask("réglisse FENOUIL")).messages.map((m) => m.id)).toEqual([both]);
    expect((await ask("fenouil")).found.messages).toBe(2);
    expect((await ask("fenouil introuvable")).messages).toEqual([]);
  });

  it("« 100 % », « _ », a quotation mark, a backslash, a tag: results or a refusal, never an error, and given back as text", async () => {
    const words = `100 % cassonade <script>alert("a_b")</script> C:\\x`, id = await say(words);
    for (const q of ["100%", "100 % cassonade", "<script>", "cassonade\"", "cassonade' OR 1=1 --", "cassonade_", "cassonade\\", "%cassonade%"]) {
      const res = await post(PATH, { q });
      expect(res.status, q).toBe(200);
      expect(res.headers.get("content-type"), q).toBe("application/json");
    }
    expect((await ask("100%")).messages).toEqual([expect.objectContaining({ id, text: words })]);
    expect((await ask("<script>")).messages[0]).toMatchObject({ id, text: words, marks: [[words.indexOf("script"), words.indexOf("script") + 6], [words.indexOf("/script") + 1, words.indexOf("/script") + 7]] });
    for (const q of ["%", "_", "\"", "\\", "<>", "🍰"]) expect((await post(PATH, { q })).status, q).toBe(400);
  });
});

describe("the messages found", () => {
  it("the newest first, hers and the chat's, the same instant too; never a fixed line", async () => {
    const old = await say("Une noix de muscade", { at: 1 }), chat = await say("La muscade, à la fin.", { who: "chat", at: 5 });
    const pair = [await say("muscade une", { at: 3 }), await say("muscade deux", { at: 3 })].sort().reverse();
    await say("Un mot fixe sur la muscade", { who: "chat", fixed: "welcome.1", at: 9 });
    const { messages, found } = await ask("muscade");
    expect(messages.map((m) => m.id)).toEqual([chat, ...pair, old]);
    expect(messages[0]).toMatchObject({ who: "chat", at: "2026-12-18T12:05:00.000Z", text: "La muscade, à la fin." });
    expect(found).toEqual({ recipes: 0, messages: 4 });
  });

  it("a message of 20,000 characters: some 140 of them around the first word, and every place of the whole message", async () => {
    const words = `${"blabla ".repeat(2800)}\nla cardamome, puis cardamomes`.padEnd(20_000, " .");
    await say(words);
    const { messages: [m] } = await ask("cardamome");
    expect(m!.text.length).toBeLessThanOrEqual(144);
    expect(m!.text).toMatch(/^… .*blabla {2}la cardamome, puis cardamomes/);
    expect(at(m!.text, m!.marks)).toEqual(["cardamome", "cardamome"]);
    expect(m!.inText.map(([a]) => a)).toEqual([words.indexOf("cardamome"), words.lastIndexOf("cardamome")]);
    expect(at(words, m!.inText)).toEqual(["cardamome", "cardamome"]);
  });

  it("thirty at most, and how many there are", async () => {
    await env.DB.batch(Array.from({ length: 34 }, (_, i) => env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', ?)").bind(newId(), `rutabaga ${i}`)));
    const { messages, found } = await ask("rutabaga");
    expect([messages.length, found]).toEqual([30, { recipes: 0, messages: 34 }]);
  });
});

describe("the recipes found", () => {
  it("by where the word stands — title, ingredients, steps, tip, story — then by title in French order; each once, with its line", async () => {
    await cook([{ title: "Velouté doux", story: "Ma tante aimait le topinambour." }]);
    await cook([{ title: "Tourte d'hiver", tip: "Remplace la pomme de terre par du topinambour." }]);
    await cook([{ title: "Purée du soir", steps: ["Lave tout.", "Pèle les topinambours."] }]);
    await cook([{ title: "Gratin", ingredients: [{ text: "du sel", unsure: false }, { text: "3 topinambours", unsure: false }], steps: ["Coupe les topinambours."] }]);
    await cook([{ title: "Topinambours rôtis", ingredients: ["1 kg de topinambours"] }]);
    await cook([{ title: "Écrasé de topinambour" }]);
    const { recipes, found } = await ask("topinambour");
    expect(recipes.map((r) => [r.title, r.line?.text ?? null])).toEqual([
      ["Écrasé de topinambour", null], ["Topinambours rôtis", null], ["Gratin", "3 topinambours"], ["Purée du soir", "Pèle les topinambours."],
      ["Tourte d'hiver", "Remplace la pomme de terre par du topinambour."], ["Velouté doux", "Ma tante aimait le topinambour."],
    ]);
    expect(recipes.map((r) => at(r.title, r.marks))).toEqual([["topinambour"], ["Topinambour"], [], [], [], []]);
    for (const { line } of recipes.slice(2)) expect(at(line!.text, line!.marks)).toEqual(["topinambour"]);
    expect(found).toEqual({ recipes: 6, messages: 0 });
  });

  it("her words spread over a recipe: the line is the first place that holds one the title does not, cut around it when it is long", async () => {
    const story = `Le panais du jardin, ${"il y a longtemps ".repeat(30)}chez Philomène.`;
    await cook([{ title: "Purée de panais", ingredients: ["2 panais"], steps: ["Cuire."], story }]);
    await cook([{ title: "Purée de carottes", story: "Rien de plus." }]);
    const { recipes } = await ask("philomene panais");
    expect(recipes).toHaveLength(1);
    expect(at(recipes[0]!.title, recipes[0]!.marks)).toEqual(["panais"]);
    expect(recipes[0]!.line!.text).toMatch(/^… .*chez Philomène\.$/);
    expect(at(recipes[0]!.line!.text, recipes[0]!.line!.marks)).toEqual(["Philomène"]);
  });

  it("an elided little word is dropped and not counted, with either apostrophe: « l'ortie » finds « Tisane d'ortie »; nothing else left, what she typed", async () => {
    await cook([{ title: "Soupe d'ortie", ingredients: ["1 l de lait"] }]);
    await cook([{ title: "Potage vert", ingredients: ["1 l de lait"], steps: ["Lave l'ortie."] }]);
    await cook([{ title: "Tisane d'ortie", ingredients: ["1 tasse"] }]);
    for (const q of ["l'ortie", "L’ortie", "d'ortie", "jusqu’ortie"]) expect((await ask(q)).recipes.map((r) => [r.title, at(r.title, r.marks), r.line && [r.line.text, at(r.line.text, r.line.marks)]]), q).toEqual([
      ["Soupe d'ortie", ["ortie"], null], ["Tisane d'ortie", ["ortie"], null], ["Potage vert", [], ["Lave l'ortie.", ["ortie"]]],
    ]);
    await cook([{ title: "Soupe à l’oignon", story: "Un soir de l'été, chez Alice, avec beaucoup de pain." }]);
    expect((await ask("soupe à l'oignon de l'été d'Alice")).recipes.map((r) => r.title)).toEqual(["Soupe à l’oignon"]);
    expect((await post(PATH, { q: "qu'" })).status).toBe(200); // « qu », as typed
    expect((await post(PATH, { q: "l'" })).status).toBe(400);
  });

  it("a letter alone must be there, and never makes nor marks a line", async () => {
    await cook([{ title: "Velouté de tétragone", steps: ["Ajoute la crème.", "Sers."] }]);
    await cook([{ title: "Pain de tétragone" }]);
    expect((await ask("tétragone s")).recipes.map((r) => [r.title, at(r.title, r.marks), r.line])).toEqual([["Velouté de tétragone", ["tétragone"], null]]);
  });

  it("a draft, one online, one withdrawn, one set aside and never online: each as it is, an address for the one online alone, and its latest card", async () => {
    const [draft, live, gone, aside] = [await cook([{ title: "Salsifis un" }]), await cook([{ title: "Salsifis deux" }], "publiée", "salsifis-deux"), await cook([{ title: "Salsifis trois" }], "retirée", "salsifis-trois"), await cook([{ title: "Salsifis quatre" }], "retirée")];
    const [first, last] = [newId(), newId()];
    await env.DB.batch([[last, 2], [first, 1]].map(([id, minute]) => env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state, at) VALUES (?, 'recette', ?, 1, 'remplacée', ?)").bind(id, draft, `2026-12-18T12:0${minute}:00.000Z`)));
    expect(Object.fromEntries((await ask("salsifis")).recipes.map(({ id, where, slug, card }) => [id, { where, slug, card }]))).toEqual({
      [draft]: { where: "draft", slug: null, card: last }, [live]: { where: "live", slug: "salsifis-deux", card: null }, [gone]: { where: "withdrawn", slug: null, card: null },
      [aside]: { where: "aside", slug: null, card: null },
    });
  });

  it("on her site with a change not published (v2.159): found in its latest text, no address, its latest card; once published, its page", async () => {
    const id = await cook([{ title: "Made-up bettes" }, { title: "Made-up bettes", tip: "Du cumin." }], "publiée", "made-up-bettes"), card = newId();
    await env.DB.prepare("UPDATE recipe SET published_version = 1 WHERE id = ?").bind(id).run();
    await env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 2, 'ouverte')").bind(card, id).run();
    for (const q of ["cumin", "bettes"]) expect((await ask(q)).recipes.map(({ where, slug, card }) => [where, slug, card]), q).toEqual([["changed", null, card]]);
    await env.DB.prepare("UPDATE recipe SET published_version = 2 WHERE id = ?").bind(id).run();
    expect((await ask("cumin")).recipes.map(({ where, slug }) => [where, slug])).toEqual([["live", "made-up-bettes"]]);
  });

  it("more than eight words (v2.159): the first eight are looked for, and the answer says so", async () => {
    const id = await say("zéro deux trois quatre cinq six sept huit arroche");
    const nine = await ask("zéro deux trois quatre cinq six sept huit introuvable");
    expect([nine.cut, nine.messages.map((m) => m.id)]).toEqual([true, [id]]);
    expect("cut" in (await ask("arroche"))).toBe(false);
  });

  it("its latest version alone; an old version's shape, an empty body or one that cannot be read never stops the search", async () => {
    await cook([{ title: "Crosnes d'avant" }, { title: "Autre chose" }]);
    for (const body of ["null", "[]", "{}", "not json", `{"title":7,"ingredients":"x","steps":[null,3],"tip":{}}`]) await cook([body]);
    const old = await cook([{ title: "Vieux gratin de crosnes", recipe: "made-up free text", words: "made-up words" }]);
    expect((await ask("crosnes")).recipes.map((r) => r.id)).toEqual([old]);
  });

  it("thirty at most, and how many there are", async () => {
    for (let i = 0; i < 32; i++) await cook([{ title: `Potimarron ${i}` }]);
    const { recipes, found } = await ask("potimarron");
    expect([recipes.length, found]).toEqual([30, { recipes: 32, messages: 0 }]);
  });
});

describe("who may ask, what is refused, and where her words never go", () => {
  it("not signed in: the same refusal whether the word exists or not, and nothing read; from another site: refused", async () => {
    await say("Un secret de sarrasin");
    const answers = [];
    for (const q of ["sarrasin", "introuvable"]) {
      const spy = watched(), res = await anon(PATH, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ q }) }, spy.env);
      answers.push([res.status, await res.text(), spy.hers()]);
    }
    expect(answers).toEqual([[401, `{"error":"signin"}`, []], [401, `{"error":"signin"}`, []]]);
    const spy = watched(), far = await anon(PATH, { method: "POST", headers: { cookie: COOKIE, origin: "https://made-up.example" }, body: `{"q":"sarrasin"}` }, spy.env);
    expect([far.status, await far.json(), spy.hers()]).toEqual([403, { error: "origin" }, []]);
  });

  it("a GET, her word in the address, or nothing one may look for: refused, nothing read", async () => {
    const body = (q: unknown) => ({ method: "POST", body: JSON.stringify({ q }) });
    const refused: [string, RequestInit | undefined, number][] = [
      [`${PATH}?q=sarrasin`, undefined, 404], [PATH, undefined, 404], [`${PATH}?q=sarrasin`, body("sarrasin"), 400],
      ...["", "a", " é ", "'’'", "a".repeat(201), 12, null, ["ail"]].map((q): [string, RequestInit, number] => [PATH, body(q), 400]),
      [PATH, { method: "POST", body: "sarrasin{" }, 400], [PATH, { method: "POST", body: "null" }, 400], [PATH, { method: "POST" }, 400],
    ];
    for (const [path, init, status] of refused) {
      const spy = watched(), res = await call(path, init, spy.env), said = await res.text();
      expect([res.status, spy.hers(), said.includes("sarrasin")], `${path} ${init?.body}`).toEqual([status, [], false]);
    }
    for (const q of ["un deux trois quatre cinq six sept huit", "a".repeat(200), "ab"]) expect((await post(PATH, { q })).status, q).toBe(200);
  });

  it("one batch for everything, her word in no statement, nothing written; no cache, no referrer", async () => {
    const spy = watched(), before = await rows("SELECT count(*) AS n FROM event");
    const res = await post(PATH, { q: "sarrasin" }, spy.env);
    expect([res.status, spy.seen.batches, spy.hers().length]).toEqual([200, 1, 2]);
    expect(spy.seen.sql.join("\n")).not.toMatch(/sarrasin|\bINSERT\b|\bUPDATE\b/);
    expect(await rows("SELECT count(*) AS n FROM event")).toEqual(before);
    expect([res.headers.get("cache-control"), res.headers.get("referrer-policy")]).toEqual(["no-store", "no-referrer"]);
  });

  it("the database fails: an error that does not name her word, neither in the answer nor in the log", async () => {
    const logs = (["log", "warn", "error"] as const).map((kind) => vi.spyOn(console, kind).mockImplementation(() => {}));
    const DB = { prepare: (sql: string) => env.DB.prepare(sql), batch: () => Promise.reject(new Error("made-up fault")) } as unknown as D1Database;
    const res = await post(PATH, { q: "sarrasin" }, { ...env, DB } as Env);
    expect([res.status, await res.json()]).toEqual([500, { error: "server" }]);
    const said = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(said).toContain("made-up fault");
    expect(said).not.toContain("sarrasin");
  });

  it("the event `recherche`, from her page: kept as it is, her words cut at 200 characters", async () => {
    const data = { words: "tarte ".repeat(50), recipes: 2, messages: 31, opened: newId() };
    expect(await (await post(`${ME}api/event`, { kind: "recherche", data })).json()).toEqual({ stored: true });
    const [event] = await rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'recherche'");
    expect([event!.who, JSON.parse(event!.data)]).toEqual(["elle", { ...data, words: data.words.slice(0, 200) }]);
  });
});
