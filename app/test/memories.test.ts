// Her memories (design/decisions.md): the ground alone — what each function of src/memories.ts promises,
// the one comparison, the night's export and a restore. Every word, name and dish here is made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { nightlyExport } from "../src/export";
import { newId } from "../src/ids";
import { COMMON_WORDS, RELATIVES, change, counts, holdsMemory, keep, list, take, texts } from "../src/memories";
import { rows } from "./helpers";

vi.setConfig({ testTimeout: 30_000 });

const STORY = "Tante Zélie la préparait au Moulin-Rouillé, le soir où l'orage a coupé la lumière.";

/** A made-up recipe, a draft, with this title. */
async function dish(title = "Tourte inventée", withEnv: Env = env) {
  const id = newId();
  await withEnv.DB.batch([
    withEnv.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(id),
    withEnv.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title })),
  ]);
  return id;
}
const told = async (recipe: string, text = STORY) => (await keep(env, recipe, text))!.id;
const kept = (id: string) => rows<Record<string, unknown>>("SELECT recipe_id, text, how, message_id, turn_id, session_id FROM souvenir WHERE souvenir = ? ORDER BY id", id);
const hows = async (id: string) => (await kept(id)).map((r) => r.how);
const written = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM souvenir"))[0]!.n;

describe("keep", () => {
  it("writes one row, « dit », whole, with where it comes from; its id is 32 hex", async () => {
    const recipe = await dish(), from = { message: newId(), turn: newId(), session: newId() };
    const made = await keep(env, recipe, `  ${STORY}\n`, from);
    expect(made).toEqual({ id: expect.stringMatching(/^[0-9a-f]{32}$/), was: "new" });
    expect(await kept(made!.id)).toEqual([{ recipe_id: recipe, text: STORY, how: "dit", message_id: from.message, turn_id: from.turn, session_id: from.session }]);
  });

  it("the same words twice on one recipe: the first one's id, and no row; on another recipe, another memory", async () => {
    const recipe = await dish(), id = await told(recipe), before = await written();
    expect(await keep(env, recipe, `${STORY} `)).toEqual({ id, was: "here" });
    expect(await written()).toBe(before);
    expect(await keep(env, await dish(), STORY)).toMatchObject({ was: "new" });
  });

  it("two at the same moment write once, and give the same id", async () => {
    const recipe = await dish(), both = await Promise.all([keep(env, recipe, STORY), keep(env, recipe, STORY), keep(env, recipe, STORY)]);
    expect(new Set(both.map((k) => k!.id)).size).toBe(1);
    expect(both.map((k) => k!.was).sort()).toEqual(["here", "here", "new"]);
    expect(await hows(both[0]!.id)).toEqual(["dit"]);
  });

  it("the words of one she had taken out: that one comes back, never a second", async () => {
    const recipe = await dish(), id = await told(recipe);
    await take(env, id, true);
    expect(await keep(env, recipe, STORY)).toEqual({ id, was: "out" });
    expect(await hows(id)).toEqual(["dit", "retiré", "remis"]);
  });

  it("words a memory no longer has make a new one", async () => {
    const recipe = await dish(), id = await told(recipe);
    await change(env, id, "Tante Zélie, un tout autre soir.");
    const again = await keep(env, recipe, STORY);
    expect(again!.was).toBe("new");
    expect(again!.id).not.toBe(id);
  });

  it("no words, or no such recipe: null, and nothing written", async () => {
    const before = await written();
    expect([await keep(env, await dish(), " \n "), await keep(env, newId(), STORY)]).toEqual([null, null]);
    expect(await written()).toBe(before);
  });
});

describe("change", () => {
  it("a new row, whole, on the same recipe; the old one stays as it was", async () => {
    const recipe = await dish(), id = await told(recipe), turn = newId();
    expect(await change(env, id, " Tante Zélie, en juin. ", { turn })).toBe("done");
    expect(await kept(id)).toMatchObject([{ text: STORY, how: "dit" }, { recipe_id: recipe, text: "Tante Zélie, en juin.", how: "corrigé", turn_id: turn }]);
    expect((await list(env, recipe)).map((m) => m.text)).toEqual(["Tante Zélie, en juin."]);
  });

  it("the same words, no words, one taken out, one that is not there: nothing written, and it says which", async () => {
    const recipe = await dish(), id = await told(recipe), before = await written();
    expect([await change(env, id, STORY), await change(env, id, "  "), await change(env, newId(), "Autre.")]).toEqual(["again", "again", "none"]);
    expect(await written()).toBe(before);
    await take(env, id, true);
    expect(await change(env, id, "Autre.")).toBe("out");
    expect(await hows(id)).toEqual(["dit", "retiré"]);
  });

  it("two at the same moment with the same words write once", async () => {
    const id = await told(await dish());
    expect((await Promise.all([change(env, id, "Autre."), change(env, id, "Autre.")])).sort()).toEqual(["again", "done"]);
    expect(await hows(id)).toEqual(["dit", "corrigé"]);
  });
});

describe("take", () => {
  it("out, then back: a row each, its words whole; a touch that changes nothing writes nothing", async () => {
    const id = await told(await dish()), session = newId();
    expect([await take(env, id, false), await take(env, id, true, { session }), await take(env, id, true), await take(env, id, false), await take(env, id, false)])
      .toEqual(["again", "done", "again", "done", "again"]);
    expect(await kept(id)).toMatchObject([{ how: "dit" }, { how: "retiré", text: STORY, session_id: session }, { how: "remis", text: STORY }]);
    expect(await take(env, newId(), true)).toBe("none");
  });

  it("two at the same moment write once", async () => {
    const id = await told(await dish());
    expect((await Promise.all([take(env, id, true), take(env, id, true)])).sort()).toEqual(["again", "done"]);
    expect(await hows(id)).toEqual(["dit", "retiré"]);
  });
});

describe("list and counts", () => {
  it("the last one told first, each once, as it is now, with the recipe's title of the day and the day it was told", async () => {
    const [one, two] = [await dish("Premier plat"), await dish("Second plat")];
    const a = await told(one, "Le premier souvenir inventé."), b = await told(two, "Le deuxième souvenir inventé."), c = await told(one, "Le troisième souvenir inventé.");
    await change(env, a, "Le premier, corrigé."); // corrected last, and still told first
    await take(env, b, true);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, ?, 'tool')").bind(one, JSON.stringify({ title: "Plat renommé" })),
      env.DB.prepare("UPDATE recipe SET latest_version = 2, state = 'retirée' WHERE id = ?").bind(one),
    ]);
    const ours = (await list(env)).filter((m) => [one, two].includes(m.recipe_id));
    expect(ours.map((m) => [m.id, m.title, m.text, m.out])).toEqual([
      [c, "Plat renommé", "Le troisième souvenir inventé.", false], [b, "Second plat", "Le deuxième souvenir inventé.", true], [a, "Plat renommé", "Le premier, corrigé.", false],
    ]);
    const [first, last] = await rows<{ at: string }>("SELECT at FROM souvenir WHERE souvenir = ? ORDER BY id", a);
    expect(ours[2]).toMatchObject({ told_at: first!.at, at: last!.at });
    expect((await list(env, one)).map((m) => m.id)).toEqual([c, a]);
    const n = await counts(env);
    expect([n.get(one), n.get(two)]).toEqual([2, undefined]); // the one taken out is not counted
  });

  it("a recipe whose body cannot be read costs nothing: its title is empty, its memory whole", async () => {
    for (const body of ["null", "[]", "{ cut", '{"title":7}']) {
      const recipe = newId();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(recipe),
        env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(recipe, body),
      ]);
      await told(recipe);
      expect(await list(env, recipe), body).toMatchObject([{ title: "", text: STORY }]);
      // Only what these tests need to stay readable for the export below.
      await env.DB.batch([
        env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, '{}', 'tool')").bind(recipe),
        env.DB.prepare("UPDATE recipe SET latest_version = 2 WHERE id = ?").bind(recipe),
      ]);
    }
  });

  it("texts: every text ever kept, corrected and taken out ones too, each once", async () => {
    const recipe = await dish(), id = await told(recipe);
    await change(env, id, "Un autre soir inventé.");
    await take(env, id, true);
    expect((await texts(env)).filter((t) => t.id === id).map((t) => t.text).sort()).toEqual([STORY, "Un autre soir inventé."].sort());
    // A story that still holds the first words is seen, though she corrected them and took the memory out since.
    expect(holdsMemory(`On dit que ${STORY}`, await texts(env))).not.toBeNull();
  });

  it("a database that fails is an error, never « no memory »", async () => {
    const broken = { ...env, DB: env.BACKUP_DB } as Env; // no table there yet
    await expect(texts(broken)).rejects.toThrow();
  });
});

const M = (text: string) => ({ id: "m", recipe_id: "r", text });
const has = (text: string, memory: string, options?: Parameters<typeof holdsMemory>[2]) => holdsMemory(text, [M(memory)], options)?.words ?? null;

describe("holdsMemory", () => {
  const eight = "un deux trois quatre cinq six sept huit neuf dix";

  it("six words in a row, not five; eight in an ingredient or a step, not seven", () => {
    expect(has("zzz deux trois quatre cinq six sept zzz", eight)).toBe("deux trois quatre cinq six sept");
    expect(has("zzz deux trois quatre cinq six zzz", eight)).toBeNull();
    expect(has("un deux trois quatre cinq zzz six sept huit neuf dix", eight)).toBeNull();
    expect(has("deux trois quatre cinq six sept huit", eight, { kind: "cooking" })).toBeNull();
    expect(has("deux trois quatre cinq six sept huit neuf", eight, { kind: "cooking" })).toBe("deux trois quatre cinq six sept huit neuf");
  });

  it("the whole memory when it is shorter, three words at least", () => {
    expect(has("C'était chez Tante Zélie, en juin.", "chez Tante Zélie")).toBe("chez Tante Zélie");
    expect(has("C'était chez Tante Alma.", "chez Tante Zélie")).toBeNull();
    for (const short of ["Tante Zélie", "Zélie", "", " … ", "🌿"]) expect(has("Chez Tante Zélie … 🌿", short), short).toBeNull();
  });

  it("a short memory is never held whole by an ingredient or a step (eight words alone), nor by a title, a category, a time or servings (six alone)", () => {
    const seven = "un deux trois quatre cinq six sept";
    expect([has(seven, seven, { kind: "cooking" }), has(seven, seven, { kind: "short" }), has(seven, seven)]).toEqual([null, seven, seven]);
    expect(has("Cuire à feu doux une heure.", "Cuire à feu doux", { kind: "cooking" })).toBeNull();
    expect(has("Tarte aux pommes", "Tarte aux pommes", { kind: "short" })).toBeNull();
    expect(has("Tarte aux pommes", "Tarte aux pommes")).toBe("Tarte aux pommes");
    expect(has("un deux trois quatre cinq", "un deux trois quatre cinq", { kind: "short" })).toBeNull();
    expect(has("deux trois quatre cinq six sept", eight, { kind: "short" })).toBe("deux trois quatre cinq six sept");
  });

  it("a memory with a letter the fold loses is compared as she wrote it too, whole: capitals, blanks and punctuation aside", () => {
    const sea = "Нина готовила его летом у самого моря.";
    expect(has("Говорят, НИНА готовила\n его летом у самого моря, да.", sea)).toBe("НИНА готовила\n его летом у самого моря");
    expect(has("Нина готовила его летом", sea)).toBeNull(); // a part of it: whole, or not at all
    expect(has(sea, sea, { known: [`— ${sea}`] })).toBeNull();
    expect(has("夏に海で、祖母が作った。", "祖母が作った")).toBe("祖母が作った"); // no blank to count words by
    expect(has("Ο ΝΊΚΟΣ γελούσε", "ο Νίκος γελούσε")).not.toBeNull(); // a letter written two ways in small, one in capitals
    // Only a part folds away: a year and a name are left, and what is lost still counts.
    expect(has("Нина и Zélie, 1962", "Нина и Zélie, 1962")).toBe("Нина и Zélie, 1962");
    expect(has("Zélie, 1962", "Нина и Zélie, 1962")).toBeNull();
    // A step or a title: only one as long as the run asked of it there.
    expect([has("Борщ", "Борщ", { kind: "short" }), has(sea, sea, { kind: "short" }), has(sea, sea, { kind: "cooking" })]).toEqual([null, sea.slice(0, -1), null]);
  });

  it("folded as the search folds: accents, œ, both apostrophes, hyphens, line breaks, punctuation; the words given back as the text has them", () => {
    const memory = "L’œuf de l’Aïeule, au Moulin-Rouillé, en 1962";
    expect(has("Avant : l'OEUF — de l'aieule\n\nau moulin rouille (en 1962) !", memory)).toBe("l'OEUF — de l'aieule\n\nau moulin rouille (en 1962");
    expect(has("L’œuf de l’Aïeule au Moulin‑Rouillé en 1962", memory)).not.toBeNull(); // accents written apart, a hyphen that does not break
  });

  it("a word is whole: neither its beginning nor its end is it", () => {
    expect(has("chez tante Zélienne", "chez tante Zélie")).toBeNull();
    expect(has("rechez tante Zélie", "chez tante Zélie")).toBeNull();
  });

  it("the longest run is given back, and which memory", () => {
    const [a, b] = [M("rien de tout cela ici non plus"), { id: "b", recipe_id: "r", text: eight }];
    expect(holdsMemory(`zzz ${eight} zzz`, [a, b])).toEqual({ memory: b, words: eight });
  });

  it("what everyone may read already does not count: a run whole in the recipe's title, or in what its version holds; one word past it counts", () => {
    const title = "Tarte aux prunes de Tante Zélie", memory = `La ${title}, sous le tilleul, le dimanche.`;
    expect(has(`La fameuse ${title} !`, memory)).not.toBeNull();
    expect(has(`La fameuse ${title} !`, memory, { known: [title] })).toBeNull();
    expect(has(`${title}, sous le tilleul`, memory, { known: [title] })).toBe("aux prunes de Tante Zélie, sous le tilleul"); // from the first run that is not whole in the title
    // The version already holds the first half: the other half still counts.
    const [first, second] = ["un deux trois quatre cinq six", "sept huit neuf dix onze douze"];
    expect(has(first, `${first} ${second}`, { known: [first] })).toBeNull();
    expect(has(`${first} zzz ${second}`, `${first} ${second}`, { known: [first] })).toBe(second);
  });

  it("a recipe's title: eight words in a row, not seven", () => {
    const seven = "un deux trois quatre cinq six sept";
    expect([has(seven, eight, { kind: "title" }), has(`${seven} huit`, eight, { kind: "title" })]).toEqual([null, `${seven} huit`]);
  });

  // The list as the ruling writes it: a word more, or one less, is red here, and needs a ruling.
  const LIST = "a au aux c ce cette d de des du en est et l la le les ma mes mon que un une vient fait faisait"
    + " grand mere maman mamie pere papa papi papy tante tata tatie oncle tonton soeur frere cousin cousine belle beau famille"
    + " recette recettes plat plats cuisine";
  it(`the words that say nothing, the whole list: ${LIST}`, () => {
    expect(COMMON_WORDS.join(" ")).toBe(LIST);
  });
  const NAMING = "mere maman mamie pere papa papi papy tante tata tatie oncle tonton soeur frere cousin cousine";
  it(`those of them that name a relative, the whole list: ${NAMING}`, () => {
    expect(RELATIVES.join(" ")).toBe(NAMING);
    expect(RELATIVES.filter((w) => !COMMON_WORDS.includes(w))).toEqual([]);
  });
  it("two relatives in all that the text shares with the memory: it counts, though no six words of it hold both; one, or the second one outside what they share: excused", () => {
    const common = "", far = "La famille de ma mère est la famille du cousin.";
    expect(has("Papa est en fait de la famille de ma mère.", "Papa est en fait de la famille de ma mère", { common })).toBe("Papa est en fait de la famille de ma mère");
    expect(has("Un plat de mon grand-père.", "Un plat de mon grand-père et de ma grand-mère", { common })).toBeNull();
    // The text names a second one, but not with the memory's words there.
    expect(has("Un plat de mon grand-père, la recette est de tata.", "Un plat de mon grand-père et de ma grand-mère", { common })).toBeNull();
    // Begun twice in the text, and only the second time with all of the memory's words.
    expect(has("La famille de ma mère est belle.", far, { common })).toBeNull();
    expect(has(`La famille de ma mère est belle. ${far}`, far, { common })).not.toBeNull();
    // Whole in what may be read already: not counted, as ever.
    expect(has("Le père de mon père.", "Le père de mon père", { common, known: ["Le père de mon père"] })).toBeNull();
  });

  it("asked for, a run of those words, or of the title given, is passed over, and the next runs still count; not asked for, nothing is excused", () => {
    const memory = "C'est la recette de ma grand-mère, elle la faisait quand mon frère était malade.", plain = "C'est la recette de ma grand-mère.";
    expect([has(plain, memory), has(plain, memory, { common: "" })]).toEqual(["C'est la recette de ma grand-mère", null]);
    expect(has(`${plain} Elle la faisait quand mon frère était malade.`, memory, { common: "" })).toMatch(/quand mon frère était malade$/);
    expect([has("Tarte aux pommes", "Tarte aux pommes", { common: "" }), has("Tarte aux pommes", "Tarte aux pommes", { common: "Tarte fine aux pommes" })]).toEqual(["Tarte aux pommes", null]);
    // Without it, the title is only what may be read already: whole, or not at all.
    expect(has("Tarte aux pommes", "Tarte aux pommes", { known: ["Tarte fine aux pommes"] })).toBe("Tarte aux pommes");
  });

  it("nothing to compare: null", () => {
    expect([holdsMemory("", [M(eight)]), holdsMemory(eight, []), holdsMemory("un deux", [M(eight)])]).toEqual([null, null, null]);
  });
});

describe("the night and a restore", () => {
  it("tables/souvenir has every row and recettes/ not a word; replayed elsewhere, each memory is what it was, one taken out stays out, and the next is the newest", async () => {
    const recipe = await dish("Tourte de la nuit"), mark = "zorglubine";
    const out = await told(recipe, `Le soir de la ${mark}, tante Zélie riait.`), here = await told(recipe, `La ${mark} encore.`);
    await take(env, out, true);
    await change(env, here, `La ${mark}, corrigée.`);
    const night = (await nightlyExport(env, new Date("2027-02-01T02:00:00.000Z")))!;
    expect(night.tables.souvenir).toBe(await written());
    const holding: string[] = [];
    for (const f of night.files) if ((await (await env.FILES.get(`exports/2027-02-01/${f.path}`))!.text()).includes(mark)) holding.push(f.path);
    expect(holding).toEqual(["tables/souvenir.0001.jsonl"]);
    expect(night.files.filter((f) => f.path.startsWith("recettes/")).length).toBeGreaterThan(0);

    await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS);
    // The newest first: the order of the replay decides nothing, a row's own number does.
    for (const table of ["recipe", "recipe_version", "souvenir"]) for (const row of (await rows(`SELECT * FROM ${table} ORDER BY rowid DESC`))) {
      const columns = Object.keys(row);
      await env.BACKUP_DB.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
    }
    const back = { ...env, DB: env.BACKUP_DB } as Env;
    expect(await list(back)).toEqual(await list(env));
    expect((await list(back, recipe)).map((m) => [m.id, m.out])).toEqual([[here, false], [out, true]]);
    expect(await take(back, out, false)).toBe("done");
    expect((await list(back, recipe)).map((m) => [m.id, m.out])).toEqual([[here, false], [out, false]]);
  });
});
