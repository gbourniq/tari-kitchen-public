// « Je l'ai faite » (design/decisions.md): the touch, the limits, the one line a day in her chat, and the
// setting that turns it all off — each case that needs no browser (e2e/cooked.spec.ts has
// the rest). The clock is moved by `Date` alone, each test on days of its own. Every recipe and word here is made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKED_PATH, cookedDay } from "../src/cooked";
import { cookedAsk, cookedWords } from "../src/cooked-line";
import { exampleOf } from "../src/examples/index";
import { siteLook } from "../src/readers";
import { newId } from "../src/ids";
import { examplePage } from "../src/living";
import { WORDS } from "../src/words";
import { ME, ORIGIN, addHerKey, anon, call, noKey, rows } from "./helpers";
import { HIS_KEY, addHisKey, seedWish } from "./wish-helpers";

/** Turned off; with nothing set it is on, as the site ships. */
const OFF = { ...env, COOKED: "non" } as Env;

beforeAll(async () => { await addHerKey(); await addHisKey(); });
// What an earlier test left untold is marked told, so that each test reads its own dishes alone.
beforeEach(async () => {
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'cuisiné dit', json_object('upto', coalesce(max(id), 0), 'day', 'made up', 'line', 'made up') FROM event`).run();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

let dayOfTest = 0;
/** Noon in Paris on a day no other test uses. */
const noon = () => vi.setSystemTime(new Date(Date.UTC(2027, 0, 2 + ++dayOfTest * 3, 11)));

async function dish(title: string, state = "publiée"): Promise<{ id: string; slug: string }> {
  const id = newId(), slug = `made-up-${id}`, published = state === "brouillon" ? null : 1;
  const body = JSON.stringify({ title, category: "Plats", ingredients: [], steps: ["Made-up step."], photos: [] });
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?, ?, ?, ?, 1, ?)").bind(id, slug, state, published ? 1 : 0, published),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(id, body),
  ]);
  return { id, slug };
}
const withdraw = (id: string) => env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(id).run();

let visitors = 0;
/** Another visitor at each touch, unless the test says who: made-up addresses. */
const someone = () => `198.18.${++visitors >> 8}.${visitors & 255}`;
const from = (address: string): Record<string, string> => ({ origin: ORIGIN, "cf-connecting-ip": address });
const touch = (slug: string, e: Env = env, headers: Record<string, string> = from(someone())) =>
  anon(`/recette/${slug}/faite`, { method: "POST", headers }, e);
/** The day's reservations. */
const prints = () => rows<{ who: string; what: string; day: string }>("SELECT who, what, day FROM comptage WHERE kind = 'faite' AND day = ?", cookedDay(new Date()));
const promised = async (slug: string, address = someone()) => {
  const res = await touch(slug, env, from(address));
  expect(res.status).toBe(200);
  return (await res.json<{ promised: boolean }>()).promised;
};
const touches = (id: string) => rows<{ data: string; who: string | null; device: string | null; session_id: string | null; turn_id: string | null; card_id: string | null }>(
  "SELECT data, who, device, session_id, turn_id, card_id FROM event WHERE kind = 'cuisiné' AND recipe_id = ?", id);
const allTouches = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'cuisiné'"))[0]!.n;

type Told = { id: string; who: string; text: string; fixed_id: string | null };
const read = async (e: Env = env) => {
  const res = await call(`${ME}api/thread`, undefined, e);
  expect(res.status).toBe(200);
  return res.json<{ messages: Told[]; corrects: Record<string, unknown>; turn: string | null }>();
};
/** A thread at rest: a message of hers and the chat's answer after it. */
const atRest = () => env.DB.prepare(`INSERT INTO message (id, who, text) VALUES (?, 'elle', 'un message inventé'), (?, 'chat', 'une réponse inventée')`).bind(newId(), newId()).run();
const lines = async () => (await rows<{ text: string }>("SELECT text FROM message WHERE fixed_id = 'cooked.line' ORDER BY rowid")).map((r) => r.text);
const said = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'cuisiné dit' AND json_extract(data, '$.line') <> 'made up'"))[0]!.n;
/** The same database, something done just after its `after`th batch, or a statement changed on its way. */
const db = (o: { after?: (n: number) => Promise<unknown>; sql?: (sql: string) => string }): Env => {
  let n = 0;
  return { ...env, DB: {
    prepare: (sql: string) => env.DB.prepare(o.sql ? o.sql(sql) : sql),
    batch: async (all: D1PreparedStatement[]) => { const done = await env.DB.batch(all); await o.after?.(++n); return done; },
  } } as unknown as Env;
};

describe("the touch", () => {
  it("forty visitors at once on one dish: one row, forty thanks that promise; the touch keeps the recipe, its version and the day; the reservation, a print", async () => {
    noon();
    const tart = await dish("Made-up tart");
    const all = await Promise.all(Array.from({ length: 40 }, () => promised(tart.slug)));
    expect(all).toEqual(Array(40).fill(true));
    expect(await touches(tart.id)).toEqual([{ data: JSON.stringify({ version: 1, day: cookedDay(new Date()) }), who: null, device: null, session_id: null, turn_id: null, card_id: null }]);
    expect(await prints()).toEqual([{ who: expect.stringMatching(/^[0-9a-f]{64}$/), what: tart.id, day: cookedDay(new Date()) }]);
  });

  it("a visitor's two dishes a day: the third promises nothing and writes no row; a dish already counted still promises and takes nothing of the two; another visitor, and the next day, are open", async () => {
    noon();
    const [a, b, c] = [await dish("Made-up first"), await dish("Made-up second"), await dish("Made-up third")], [one, other] = [someone(), someone()], before = await allTouches();
    expect([await promised(a.slug, one), await promised(b.slug, one), await promised(c.slug, one)]).toEqual([true, true, false]);
    expect([await allTouches(), await touches(c.id), (await prints()).length]).toEqual([before + 2, [], 2]);
    expect([await promised(a.slug, one), await promised(a.slug, other), await promised(b.slug, other), await promised(c.slug, one)]).toEqual([true, true, true, false]);
    expect([await allTouches(), (await prints()).length]).toEqual([before + 2, 2]);
    expect(await promised(c.slug, other)).toBe(true);
    noon();
    expect([await promised(c.slug, one), await promised(b.slug, one), await promised(a.slug, one)]).toEqual([true, true, false]);
  });

  it("forty at once from one address, on five dishes: two rows, and two reservations of one print", async () => {
    noon();
    const dishes = await Promise.all(Array.from({ length: 5 }, (_, i) => dish(`Made-up burst ${i}`))), one = someone(), before = await allTouches();
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => promised(dishes[i % 5]!.slug, one)));
    expect(all.filter(Boolean)).toHaveLength(16); // the eight touches of each of the two dishes counted
    const kept = await prints();
    expect([await allTouches(), kept.length, new Set(kept.map((k) => k.who)).size]).toEqual([before + 2, 2, 1]);
  });

  it("touches of the day kept with no reservation, as another version of the site keeps them, count for their dish and for the six", async () => {
    noon();
    const dishes = await Promise.all(Array.from({ length: 7 }, (_, i) => dish(`Made-up other ${i}`))), before = await allTouches();
    await env.DB.batch(dishes.slice(0, 5).map((d) => env.DB.prepare("INSERT INTO event (kind, recipe_id, data) VALUES ('cuisiné', ?, json_object('version', 1, 'day', ?))").bind(d.id, cookedDay(new Date()))));
    expect([await promised(dishes[0]!.slug), await promised(dishes[5]!.slug), await promised(dishes[6]!.slug)]).toEqual([true, true, false]);
    expect([await allTouches(), (await prints()).length]).toEqual([before + 6, 1]);
  });

  it("the print is of one day: another the next day; and no address in any row", async () => {
    noon();
    const [a, b, one] = [await dish("Made-up tart"), await dish("Made-up cake"), "198.19.201.202"];
    await promised(a.slug, one);
    const first = (await prints())[0]!.who;
    noon();
    await promised(b.slug, one);
    expect((await prints())[0]!.who).not.toBe(first);
    expect(JSON.stringify([await rows("SELECT * FROM comptage"), await rows("SELECT * FROM event")])).not.toContain(one);
  });

  it("with no key on this version: one common visitor, « sans clé », and the touch is heard", async () => {
    noon();
    const heard = [];
    for (const d of [await dish("Made-up tart"), await dish("Made-up cake"), await dish("Made-up pie")]) heard.push((await (await touch(d.slug, noKey())).json<{ promised: boolean }>()).promised);
    expect([heard, (await prints()).map((k) => k.who)]).toEqual([[true, true, false], ["sans clé", "sans clé"]]);
  });

  it("a seventh recipe the same day writes no row and promises nothing; a recipe already counted still does; the next day is open again", async () => {
    noon();
    const dishes = await Promise.all(Array.from({ length: 7 }, (_, i) => dish(`Made-up dish ${i}`)));
    const before = await allTouches();
    for (const d of dishes.slice(0, 6)) expect(await promised(d.slug)).toBe(true);
    expect(await promised(dishes[6]!.slug)).toBe(false);
    expect([await touches(dishes[6]!.id), await allTouches()]).toEqual([[], before + 6]);
    expect(await promised(dishes[0]!.slug)).toBe(true);
    noon();
    expect(await promised(dishes[6]!.slug)).toBe(true);
  });

  it("an Origin foreign or missing is refused; so is her signed-in phone; nothing written", async () => {
    noon();
    const tart = await dish("Made-up tart");
    for (const headers of [{}, { origin: "https://elsewhere.test" }, { origin: "null" }] as Record<string, string>[]) expect((await touch(tart.slug, env, headers)).status).toBe(403);
    expect((await call(`/recette/${tart.slug}/faite`, { method: "POST", headers: { origin: ORIGIN, cookie: `cuisine=${"ab".repeat(32)}` } })).status).toBe(403);
    expect(await touches(tart.id)).toEqual([]);
  });

  it("a program that says it comes from the site's own page and calls the address of nine dishes three times each: two rows, nothing in them about who called, one line in her chat, and nothing more that day when it comes back", async () => {
    noon();
    const dishes = await Promise.all(Array.from({ length: 9 }, (_, i) => dish(`Made-up feast ${i}`))), before = await allTouches();
    const headers = { origin: ORIGIN, "user-agent": "made-up-program/1", "cf-connecting-ip": "192.0.2.1" };
    const calls = await Promise.all([1, 2, 3].flatMap(() => dishes.map((d) => touch(d.slug, env, headers))));
    expect(new Set(calls.map((r) => r.status))).toEqual(new Set([200]));
    expect(await allTouches()).toBe(before + 2);
    expect(JSON.stringify(await rows("SELECT * FROM event WHERE kind = 'cuisiné' ORDER BY id DESC LIMIT 2"))).not.toMatch(/made-up-program|192\.0\.2\.1/);
    await atRest();
    const had = (await lines()).length;
    await read();
    for (const d of dishes) await touch(d.slug, env, headers);
    await read();
    expect([(await lines()).length, await allTouches()]).toEqual([had + 1, before + 2]);
    expect((await lines()).at(-1)).toMatch(/^Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « Made-up feast \d » et « Made-up feast \d »\.$/);
  });

  it("a full week of a program with as many addresses as it wants: six rows a day at most, and one line a day in her chat", async () => {
    const dishes = await Promise.all(Array.from({ length: 9 }, (_, i) => dish(`Made-up week ${i}`))), before = await allTouches();
    await atRest();
    const had = (await lines()).length;
    for (let day = 1; day <= 7; day++) {
      noon();
      for (let time = 0; time < 3; time++) {
        await Promise.all(dishes.map((d) => touch(d.slug)));
        await read();
      }
      expect([await allTouches(), (await lines()).length], `day ${day}`).toEqual([before + 6 * day, had + day]);
    }
    expect((await lines()).at(-1)).toMatch(/^Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « Made-up week \d », « Made-up week \d » et 4 autres\.$/);
  });

  it("anything but the page's own request is refused: a body, a question in the address, one step more or less, another method; the page's own, with an empty body, is heard", async () => {
    noon();
    const tart = await dish("Made-up tart"), at = `/recette/${tart.slug}/faite`, headers = { origin: ORIGIN };
    const statuses = await Promise.all([
      anon(at, { method: "POST", headers, body: "made-up words" }), anon(`${at}?a=1`, { method: "POST", headers }),
      anon(`${at}/`, { method: "POST", headers }), anon(`/recette/${tart.slug}`, { method: "POST", headers }), anon(at), anon(at, { method: "PUT", headers }),
    ].map(async (r) => (await r).status));
    expect([statuses, await touches(tart.id)]).toEqual([[400, 400, 405, 405, 404, 405], []]);
    expect((await anon(at, { method: "POST", headers, body: "" })).status).toBe(200);
    expect(await touches(tart.id)).toHaveLength(1);
  });

  it("two at once for the day's last place, and for two dishes past it: never a seventh", async () => {
    noon();
    const dishes = await Promise.all(Array.from({ length: 8 }, (_, i) => dish(`Made-up race ${i}`))), before = await allTouches();
    for (const d of dishes.slice(0, 5)) await promised(d.slug);
    const last = await Promise.all(dishes.slice(5).map((d) => promised(d.slug)));
    expect([last.filter(Boolean).length, await allTouches()]).toEqual([1, before + 6]);
  });

  it.skip("an example, a preview under his key: no script and no touch", async () => {
    noon();
    const tart = await dish("Made-up tart");
    const before = await allTouches();
    expect(examplePage(exampleOf("cassis")!, await siteLook(env), { signedIn: false }, false)).not.toContain(COOKED_PATH);
    expect((await touch("cassis")).status).toBe(404);
    expect((await anon("/exemple/cassis/faite", { method: "POST", headers: { origin: ORIGIN } })).status).toBe(405);
    const preview = await anon(`/o/${HIS_KEY}/apercu/recette/${tart.slug}`, undefined, { ...env, TARI_ENV: "test" } as Env);
    expect(preview.status).toBe(200);
    expect(await preview.text()).not.toContain(COOKED_PATH);
    expect(await allTouches()).toBe(before);
  });

  it("a draft, a withdrawn recipe, an unknown or unreadable address: 404, nothing written", async () => {
    noon();
    const [draft, gone, before] = [await dish("Made-up draft", "brouillon"), await dish("Made-up gone", "retirée"), await allTouches()];
    for (const slug of [draft.slug, gone.slug, "made-up-nowhere", "%"]) {
      const res = await touch(slug);
      expect([slug, res.status, await res.json()]).toEqual([slug, 404, { error: "not_found" }]); // the page reads this word
    }
    expect(await allTouches()).toBe(before);
  });

  it("midnight in Paris, not in UTC, starts a new day", async () => {
    const tart = await dish("Made-up tart");
    vi.setSystemTime(new Date("2027-07-01T21:59:00Z")); // 23:59 in Paris
    expect(await promised(tart.slug)).toBe(true);
    vi.setSystemTime(new Date("2027-07-01T22:01:00Z")); // 00:01 the next day
    expect(await promised(tart.slug)).toBe(true);
    expect((await touches(tart.id)).map((t) => JSON.parse(t.data).day)).toEqual(["2027-07-01", "2027-07-02"]);
    expect(cookedDay(new Date("2027-01-15T23:00:00Z"))).toBe("2027-01-16"); // winter time: an hour ahead
  });
});

describe("the page", () => {
  it("a visitor's recipe page carries the script's tag, with no button in its markup; her signed-in phone has neither", async () => {
    const tart = await dish("Made-up tart");
    const visitor = await (await anon(`/recette/${tart.slug}`)).text();
    expect(visitor).toContain(`<script src="${COOKED_PATH}" data-button="Je l&#39;ai faite"`);
    expect(visitor.match(/<button[^>]*>/g)).toHaveLength(1); // « Partager » alone
    expect((await anon(`/recette/${tart.slug}`)).headers.get("cache-control")).toBe("private, no-cache"); // never this page to her, nor hers to a visitor
    const hers = await (await call(`/recette/${tart.slug}`, { headers: { cookie: `cuisine=${"ab".repeat(32)}` } })).text();
    expect(hers).not.toContain(COOKED_PATH);
    expect(hers).not.toContain("l&#39;ai faite");
    const script = await anon(COOKED_PATH);
    expect([script.status, script.headers.get("content-type")]).toEqual([200, "text/javascript; charset=utf-8"]);
  });

  it("turned off by « non »: the page as it was without it, to the byte; no address, no script; no line in her chat", async () => {
    noon();
    const tart = await dish("Made-up tart");
    const on = await (await anon(`/recette/${tart.slug}`)).text();
    const without = on.replace(new RegExp(`<script src="${COOKED_PATH}"[^>]*></script>`), "");
    expect(without).not.toBe(on);
    expect(await (await anon(`/recette/${tart.slug}`, undefined, OFF)).text()).toBe(without);
    expect((await touch(tart.slug, OFF)).status).toBe(405);
    expect((await anon(COOKED_PATH, undefined, OFF)).status).toBe(404);
    expect(await touches(tart.id)).toEqual([]);
    // What was kept while it was on stays, and says nothing while it is off.
    await promised(tart.slug);
    await atRest();
    const had = await lines();
    await read(OFF);
    expect([await lines(), (await touches(tart.id)).length]).toEqual([had, 1]);
  });
});

describe("the line in her chat", () => {
  it("one dish: last in her thread at her next opening, once; a second read says nothing", async () => {
    noon();
    const tart = await dish("Tarte inventée");
    await promised(tart.slug);
    await atRest();
    const told = await said(), first = await read();
    expect(first.messages.at(-1)).toMatchObject({ who: "chat", fixed_id: "cooked.line", text: "Bonne nouvelle : on me dit que quelqu'un a fait ta recette « Tarte inventée »." });
    expect((await read()).messages.filter((m) => m.id === first.messages.at(-1)!.id)).toHaveLength(1);
    expect(await said()).toBe(told + 1);
  });

  it("two reads at once: one line, no touch lost", async () => {
    noon();
    const [a, b] = [await dish("Plat inventé A"), await dish("Plat inventé B")];
    await promised(a.slug);
    await promised(b.slug);
    await atRest();
    const had = (await lines()).length, told = await said();
    await Promise.all([read(), read()]);
    expect((await lines()).slice(had)).toEqual(["Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « Plat inventé A » et « Plat inventé B »."]);
    expect(await said()).toBe(told + 1);
  });

  it("one a day: a touch after the day's line waits for the next day, and is told then", async () => {
    noon();
    const [a, b] = [await dish("Soupe inventée"), await dish("Gratin inventé")];
    await promised(a.slug);
    await atRest();
    await read();
    const had = (await lines()).length;
    await promised(b.slug);
    await read();
    expect(await lines()).toHaveLength(had);
    noon();
    await read();
    expect((await lines()).slice(had)).toEqual(["Bonne nouvelle : on me dit que quelqu'un a fait ta recette « Gratin inventé »."]);
  });

  it("all the dishes in one line, each named once, in the order first touched", () => {
    expect(cookedWords(["A", "B", "C"])).toBe("Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « A », « B » et « C ».");
    expect(cookedWords(["A", "B", "C", "D", "E"])).toBe("Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « A », « B » et 3 autres.");
  });

  it("a turn that starts before the line is written: no line, no `cuisiné dit`, told at a later read", async () => {
    noon();
    const tart = await dish("Flan inventé"), turn = newId();
    await promised(tart.slug);
    await atRest();
    const had = (await lines()).length, told = await said();
    await read(db({ after: async (n) => { if (n === 1) await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', '2099-01-01'))").bind(turn).run(); } }));
    expect([(await lines()).length, await said()]).toEqual([had, told]);
    await env.DB.prepare("UPDATE turn SET status = 'fait', ms = 1 WHERE id = ?").bind(turn).run();
    await read();
    expect([(await lines()).length, await said()]).toEqual([had + 1, told + 1]);
  });

  it("a recipe withdrawn meanwhile is not named; with none left, no line", async () => {
    noon();
    const [kept, gone] = [await dish("Crêpe inventée"), await dish("Plat retiré inventé")];
    await promised(gone.slug);
    await withdraw(gone.id);
    await atRest();
    const had = (await lines()).length;
    await read();
    expect(await lines()).toHaveLength(had);
    await promised(kept.slug);
    await read();
    expect((await lines()).slice(had)).toEqual(["Bonne nouvelle : on me dit que quelqu'un a fait ta recette « Crêpe inventée »."]);
  });

  it("a recipe renamed after it was cooked is told by its name of today; one withdrawn, then put back, is told once it is back", async () => {
    noon();
    const [renamed, back] = [await dish("Ancien nom inventé"), await dish("Retour inventé")];
    await promised(renamed.slug);
    await promised(back.slug);
    await withdraw(back.id);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) SELECT recipe_id, 2, json_set(body, '$.title', 'Nouveau nom inventé'), 'made up' FROM recipe_version WHERE recipe_id = ? AND n = 1").bind(renamed.id),
      env.DB.prepare("UPDATE recipe SET latest_version = 2, published_version = 2 WHERE id = ?").bind(renamed.id),
    ]);
    await env.DB.prepare("UPDATE recipe SET state = 'publiée' WHERE id = ?").bind(back.id).run();
    await atRest();
    const had = (await lines()).length;
    await read();
    expect((await lines()).slice(had)).toEqual(["Bonne nouvelle : on me dit que quelqu'un a fait tes recettes « Nouveau nom inventé » et « Retour inventé »."]);
  });

  it("beside three ends of his, all owed at the same read: his lines first, the good news last, in one read", async () => {
    noon();
    const wishes = [await seedWish("un souhait inventé 0"), await seedWish("un souhait inventé 1"), await seedWish("un souhait inventé 2")];
    for (const id of wishes) expect((await anon(`/o/${HIS_KEY}/problemes/${id}`, { method: "POST", body: JSON.stringify({ end: "fait" }) })).status).toBe(200);
    await promised((await dish("Brioche inventée")).slug);
    await atRest();
    const after = (await read()).messages.slice(-4);
    expect(after.map((m) => m.fixed_id)).toEqual(["wish.done", "wish.done", "wish.done", "cooked.line"]);
    expect(after.slice(0, 3).map((m) => m.text)).toEqual([0, 1, 2].map((i) => `Tu m'avais demandé : « un souhait inventé ${i} » C'est fait.`));
  });

  it("a title with <b> or « » is plain text, a `$` included", async () => {
    noon();
    const title = "Tarte <b>très</b> « bonne » & $1";
    await promised((await dish(title)).slug);
    await atRest();
    expect((await read()).messages.at(-1)!.text).toBe(WORDS["cooked.one"].replace("{titre}", () => title));
  });

  it("a question held above her box stays: the line comes after it and asks nothing", async () => {
    noon();
    const tart = await dish("Cake inventé"), [card, ask] = [newId(), newId()];
    await promised(tart.slug);
    await atRest();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").bind(card, tart.id),
      env.DB.prepare("INSERT INTO message (id, who, text, fixed_id) VALUES (?, 'chat', 'Dis-moi ce qui ne va pas.', 'correct.ask')").bind(ask),
      env.DB.prepare("INSERT INTO event (kind, who, recipe_id, card_id, data) VALUES ('tap', 'elle', ?, ?, json_object('tap', 'correct', 'line', ?))").bind(tart.id, card, ask),
    ]);
    const after = await read();
    expect(after.messages.slice(-2).map((m) => m.fixed_id)).toEqual(["correct.ask", "cooked.line"]);
    // Her page holds the last line after her own message that `corrects` names: still the question, never the news.
    expect(Object.keys(after.corrects)).toContain(ask);
    expect(Object.keys(after.corrects)).not.toContain(after.messages.at(-1)!.id);
  });

  it.each([
    ["the question", (sql: string) => (sql.includes("d.kind = 'cuisiné dit'") ? "SELECT 1 FROM a_table_that_is_not_there" : sql)],
    ["the question, before it is asked,", (sql: string) => { if (sql.includes("d.kind = 'cuisiné dit'")) throw new Error("made up"); return sql; }],
    ["the write", (sql: string) => (sql.startsWith("INSERT INTO event (kind, data) SELECT 'cuisiné dit'") ? "INSERT INTO a_table_that_is_not_there VALUES (?1, ?2, ?3)" : sql)],
  ])("%s refused by the database: her chat opens as before, nothing is half written, and the line comes at a later read", async (name, sql) => {
    noon();
    await promised((await dish(`Mousse inventée, ${name}`)).slug);
    await atRest();
    const had = (await lines()).length, told = await said(), spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await read(db({ sql }));
    expect(spy.mock.calls.some(([what]) => what === "cooked")).toBe(true);
    spy.mockRestore();
    expect([(await lines()).length, await said()]).toEqual([had, told]);
    await read();
    expect([(await lines()).length, await said()]).toEqual([had + 1, told + 1]);
  });

  it("a restored copy does not say it again", async () => {
    noon();
    await promised((await dish("Clafoutis inventé")).slug);
    await atRest();
    await read();
    await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS);
    // As restore.sh puts rows back: each its own INSERT OR IGNORE.
    for (const table of ["session", "message", "event", "recipe", "recipe_version"]) {
      for (const row of await rows(`SELECT * FROM ${table} ORDER BY rowid`)) {
        const columns = Object.keys(row);
        await env.BACKUP_DB.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
      }
    }
    const count = async () => (await env.BACKUP_DB.prepare("SELECT count(*) AS n FROM message WHERE fixed_id = 'cooked.line'").first<{ n: number }>())!.n;
    const before = await count();
    const restored = { ...env, DB: env.BACKUP_DB } as Env;
    await read(restored);
    noon(); // …nor on a later day
    await read(restored);
    expect(await count()).toBe(before);
  });

  it("what it costs in rows, with five years of touches kept: her read's question under twenty, a touch under sixty", async () => {
    noon();
    await env.DB.batch([
      env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10950) INSERT INTO event (kind, recipe_id, data) SELECT 'cuisiné', 'made up', json_object('version', 1, 'day', 'made up') FROM n`),
      env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1825) INSERT INTO event (kind, data) SELECT 'cuisiné dit', json_object('upto', (SELECT max(id) FROM event WHERE kind = 'cuisiné'), 'day', 'made up', 'line', 'made up') FROM n`),
    ]);
    const tart = await dish("Pain inventé");
    await atRest();
    let read = 0;
    const counting = { ...env, DB: { prepare: (sql: string) => env.DB.prepare(sql), batch: async (all: D1PreparedStatement[]) => { const done = await env.DB.batch(all); read += done.reduce((n, r) => n + r.meta.rows_read, 0); return done; } } } as unknown as Env;
    expect((await touch(tart.slug, counting)).status).toBe(200);
    const touched = read;
    const asked = (await cookedAsk(env))!, question = (await asked.ask.all()).meta.rows_read;
    expect([touched < 60, question < 20], `a touch ${touched}, the question ${question}`).toEqual([true, true]);
  });
});
