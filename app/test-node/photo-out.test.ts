// A photo taken out of her thread, its rules as the database holds them (design/decisions.md): the Worker's own functions, run by Node on an SQLite made of this project's migrations, with a bucket
// in memory. No Workers runtime here: the routes, the model and her page are test/photo-out.test.ts's and
// e2e/photo-out.spec.ts's. Every row, photo and key is made up.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import "./worker-modules.mjs";

const files = ["../src/data.ts", "../src/recipes.ts", "../src/export.ts", "../src/ids.ts", "../src/request.ts"];
const [data, recipes, exported, ids, request] = await Promise.all(files.map((f) => import(f))) as Record<string, any>[] as [any, any, any, any, any];
const newId = ids.newId as () => string;

/** D1 as these functions use it, over one SQLite: « ?1 » and « ? » alike. */
function database() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const statement = (sql: string, given: unknown[] = []) => {
    const run = () => {
      const s = db.prepare(sql), numbered = /\?\d/.test(sql);
      const values = (numbered ? [Object.fromEntries(given.map((v, i) => [`?${i + 1}`, v]).filter(([name]) => new RegExp(`\\${name}(?!\\d)`).test(sql)))] : given) as any[];
      const results = s.all(...values) as Record<string, unknown>[];
      return { results, meta: { changes: Number((db.prepare("SELECT changes() AS n").get() as { n: number }).n) } };
    };
    return { bind: (...more: unknown[]) => statement(sql, more), all: async () => run(), run: async () => run(), first: async () => run().results[0] ?? null, now: run };
  };
  return { db, DB: { prepare: (sql: string) => statement(sql), batch: async (all: { now: () => unknown }[]) => all.map((s) => s.now()) } };
}

function kitchen() {
  const { db, DB } = database(), bucket = new Map<string, Uint8Array>();
  const FILES = { head: async (key: string) => (bucket.has(key) ? { key } : null), get: async (key: string) => (bucket.has(key) ? { key, body: bucket.get(key) } : null) };
  const env = { DB, FILES };
  let minute = 0;
  const at = () => `2026-12-28T10:${String(minute++).padStart(2, "0")}:00.000Z`;
  return {
    env, bucket, db,
    /** A message of hers with one photo, and its file; `sha`: the same picture sent again. */
    send(sha = newId() + newId()) {
      const [message, photo] = [newId(), newId()];
      db.prepare("INSERT INTO photo (id, sha256, bytes, width, height, type, message_id) VALUES (?, ?, 3, 800, 600, 'image/jpeg', ?)").run(photo, sha, message);
      db.prepare("INSERT INTO message (id, who, text, photo_ids, at) VALUES (?, 'elle', 'made-up words', ?, ?)").run(message, JSON.stringify([photo]), at());
      bucket.set(`photos/${sha}.jpg`, new Uint8Array([1, 2, 3]));
      return { message, photo, sha };
    },
    /** A recipe whose versions have these bodies; `published`: the version online, or none. */
    recipe(state: string, bodies: unknown[], published: number | null = null) {
      const id = newId();
      db.prepare("INSERT INTO recipe (id, state, latest_version, published_version, slug, ever_published) VALUES (?, ?, ?, ?, ?, ?)").run(id, state, bodies.length, published, published ? id : null, published ? 1 : 0);
      bodies.forEach((body, i) => db.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, ?, ?, 'tool')").run(id, i + 1, typeof body === "string" ? body : JSON.stringify(body)));
      return id;
    },
    thread: () => data.thread(env) as Promise<{ id: string; photos: string[]; out: string[]; held: string[]; resend: string[] }[]>,
    move: (photo: string, out: boolean, who = "elle") => data.movePhoto(env, photo, out, who) as Promise<string>,
    events: () => (db.prepare("SELECT kind, who FROM event WHERE kind LIKE 'photo re%' ORDER BY id").all() as { kind: string; who: string }[]).map((e) => `${e.kind} ${e.who}`),
  };
}
const holds = (photo: string, title = "Made-up tarte") => ({ title, photos: [{ id: photo, kind: "plat" }] });

test("one recipe row nobody can read never empties her thread, stops a turn's photos or the site's", async () => {
  for (const unreadable of ["not JSON at all", "", "[1", '{"photos":["a word"]}', '{"photos":"a word"}', '{"photos":{"id":3}}', "null"]) {
    const k = kitchen(), one = k.send(), other = k.send();
    const lost = k.recipe("brouillon", [unreadable]);
    k.recipe("publiée", [unreadable], 1);
    k.recipe("publiée", [holds(other.photo)], 1);
    // The lines of « Corriger », read with her thread: one is about the recipe nobody can read.
    k.db.prepare("INSERT INTO event (kind, who, recipe_id, card_id, data) VALUES ('tap', 'elle', ?, 'made-up', json_object('tap', 'correct', 'line', ?))").run(lost, one.message);
    assert.deepEqual(await data.alone(k.env, recipes.correctLines(k.env)), {}, unreadable);
    const thread = await k.thread();
    assert.deepEqual(thread.map((m) => [m.photos, m.held]), [[[one.photo], []], [[other.photo], [other.photo]]], unreadable);
    // The turn that comes after hers: its photos carried, the one a recipe holds left out.
    const [turn, before] = [newId(), newId()];
    k.db.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'fait', '2026-12-28T10:30:00.000Z'), (?, 'fait', '2026-12-28T10:40:00.000Z')").run(before, turn);
    for (const m of [one.message, other.message]) k.db.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").run(before, m);
    assert.deepEqual((await data.carriedPhotos(k.env, turn, [], 10)).map((p: { id: string }) => p.id), [one.photo], unreadable);
    assert.equal(await recipes.publicPhotoSha(k.env, other.photo), other.sha, unreadable);
    assert.equal((await data.lastPhotos(k.env)).length, 2);
    assert.equal(await k.move(one.photo, true), "done", unreadable);
  }
});

test("held from the version that names it, a draft included; taken off the recipe, it may go", async () => {
  const k = kitchen(), { photo } = k.send();
  const draft = k.recipe("brouillon", [holds(photo)]);
  assert.deepEqual((await k.thread())[0]!.held, [photo]);
  assert.equal(await k.move(photo, true), "held");
  k.db.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, ?, 'tool')").run(draft, JSON.stringify({ title: "Made-up tarte", photos: [] }));
  k.db.prepare("UPDATE recipe SET latest_version = 2 WHERE id = ?").run(draft);
  assert.deepEqual((await k.thread())[0]!.held, []);
  assert.equal(await k.move(photo, true), "done");
  assert.deepEqual(k.events(), ["photo retirée elle"]);
});

test("a recipe withdrawn or set aside does not hold its photo: out it goes; the recipe brought back is drawn without it", async () => {
  for (const published of [1, null]) {
    const k = kitchen(), { photo } = k.send();
    const recipe = k.recipe(published ? "publiée" : "brouillon", [holds(photo)], published);
    assert.equal(await k.move(photo, true), "held");
    k.db.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").run(recipe);
    assert.deepEqual((await k.thread())[0]!.held, []);
    assert.equal(await k.move(photo, true), "done");
    k.db.prepare("UPDATE recipe SET state = ? WHERE id = ?").run(published ? "publiée" : "brouillon", recipe);
    if (published) assert.deepEqual((await recipes.published(k.env)).map((r: { body: { title: string }; photos: unknown[] }) => [r.body.title, r.photos]), [["Made-up tarte", []]]);
    assert.equal(await recipes.publicPhotoSha(k.env, photo), null);
    const [now] = await k.thread();
    assert.deepEqual([now!.photos, now!.out], [[], [photo]]);
  }
});

test("« Remettre » never puts a photo on the site: refused, to her and to him, while the version online names it; the same picture sent again is in her chat alone", async () => {
  const k = kitchen(), { photo, sha } = k.send();
  const recipe = k.recipe("publiée", [holds(photo), { title: "Made-up tarte", photos: [] }], 2);
  assert.equal(await k.move(photo, true), "done");
  assert.deepEqual((await k.thread())[0]!.resend, []);
  // Its recipe has changed since: the version that names it is on her site again.
  k.db.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 3, ?, 'restore')").run(recipe, JSON.stringify(holds(photo)));
  k.db.prepare("UPDATE recipe SET latest_version = 3, published_version = 3 WHERE id = ?").run(recipe);
  assert.deepEqual((await k.thread())[0]!.resend, [photo]);
  for (const who of ["elle", "lui"]) assert.equal(await k.move(photo, false, who), "resend");
  assert.deepEqual(k.events(), ["photo retirée elle"]);
  assert.equal(await recipes.publicPhotoSha(k.env, photo), null);
  const again = k.send(sha);
  assert.deepEqual((await k.thread()).map((m) => m.photos), [[], [again.photo]]);
  for (const id of [photo, again.photo]) assert.equal(await recipes.publicPhotoSha(k.env, id), null);
  assert.deepEqual((await recipes.published(k.env))[0].photos, []);
  // Withdrawn, the recipe is not on the site: nothing refuses the return any more.
  k.db.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").run(recipe);
  assert.equal(await k.move(photo, false), "done");
});

test("a draft, or a change that waits for « Publier », refuses no return", async () => {
  for (const [state, bodies, published] of [["brouillon", 1, null], ["publiée", 2, 1]] as const) {
    const k = kitchen(), { photo } = k.send();
    assert.equal(await k.move(photo, true), "done");
    k.recipe(state, bodies === 1 ? [holds(photo)] : [{ title: "Made-up", photos: [] }, holds(photo)], published);
    assert.deepEqual((await k.thread())[0]!.resend, []);
    assert.equal(await k.move(photo, false), "done");
    assert.equal(await recipes.publicPhotoSha(k.env, photo), null);
  }
});

test("a file that is not there: « Remettre » is refused and writes nothing; such a photo is left out of what a turn carries", async () => {
  const k = kitchen(), lost = k.send(), kept = k.send();
  assert.equal(await k.move(lost.photo, true), "done");
  k.bucket.delete(`photos/${lost.sha}.jpg`);
  assert.equal(await k.move(lost.photo, false), "resend");
  assert.deepEqual(k.events(), ["photo retirée elle"]);
  assert.equal(await k.move(kept.photo, false), "again"); // never out: nothing to say of its file
  const third = k.send();
  const [turn, before] = [newId(), newId()];
  k.db.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'fait', '2026-12-28T10:30:00.000Z'), (?, 'fait', '2026-12-28T10:40:00.000Z')").run(before, turn);
  for (const m of [kept.message, third.message]) k.db.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").run(before, m);
  const carried = async () => (await data.carriedPhotos(k.env, turn, [], 10)).map((p: { id: string }) => p.id);
  assert.deepEqual(await carried(), [kept.photo, third.photo]);
  k.bucket.delete(`photos/${kept.sha}.jpg`);
  assert.deepEqual(await carried(), [third.photo]);
});

test("while any turn runs nothing goes out, whichever message it answers; « Remettre » waits for nothing", async () => {
  const k = kitchen(), one = k.send(), other = k.send();
  assert.equal(await k.move(other.photo, true), "done");
  k.db.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))").run(newId());
  assert.equal(await k.move(one.photo, true), "busy");
  assert.equal(await k.move(other.photo, false), "done");
  assert.deepEqual(k.events(), ["photo retirée elle", "photo remise elle"]);
  k.db.prepare("UPDATE turn SET status = 'fait'").run();
  assert.equal(await k.move(one.photo, true), "done");
});

test("his command is refused the same way, and is told so; nothing deletes a row or a file", async () => {
  const k = kitchen(), { photo, sha } = k.send(), key = "madeUpOwnerKeyForTheTest_not_his_0000000000";
  k.db.prepare("INSERT INTO access_key (sha256, who) VALUES (?, 'lui')").run(await ids.sha256Hex(key));
  const his = async (way: string) => { const r = await exported.ownerSection(new Request(`https://made-up.example/o/${key}/photo/${photo}/${way}`, { method: "POST" }), k.env, [key, "photo", photo, way]); return [r.status, await r.json()]; };
  assert.deepEqual(await his("out"), [200, { tapped: "done" }]);
  k.recipe("publiée", [holds(photo)], 1);
  assert.deepEqual(await his("back"), [409, { resend: true }]);
  assert.deepEqual(k.events(), ["photo retirée lui"]);
  assert.equal((k.db.prepare("SELECT count(*) AS n FROM photo").get() as { n: number }).n, 1);
  assert.ok(k.bucket.has(`photos/${sha}.jpg`));
  for (const name of ["data.ts", "export.ts", "her.ts", "recipes.ts"]) assert.doesNotMatch(readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"), /FILES\.delete|DELETE FROM/, name);
});

/** Three of her new messages answered in one turn: words and a photo that is out, that photo alone, words alone. */
const made = (render: number) => ({
  settings: { request: { model: "made-up-model", max_tokens: 100, output_config: { effort: "low" }, tool_choice: { type: "auto" }, tools: [] }, about: { provider: "made-up", sdk: "0", render } },
  system: "Made-up fixed part.", context: "Made-up context.",
  messages: [
    { id: "m1", who: "elle", text: "made-up older words", at: "2026-12-28T10:05:00.000Z", photo_ids: ["p1"] },
    { id: "m2", who: "elle", text: "made-up words", at: "2026-12-28T10:06:00.000Z", photo_ids: ["p1", "p2"] },
    { id: "m3", who: "elle", text: "", at: "2026-12-28T10:07:00.000Z", photo_ids: ["p1"] },
    { id: "m4", who: "elle", text: "made-up last words", at: "2026-12-28T10:08:00.000Z", photo_ids: [] },
  ],
  turnInputIds: ["m2", "m3", "m4"], photos: [{ id: "p1", original: 0 }, { id: "p2", original: 0 }],
  images: [{ id: "p2", base64: "bWFkZS11cA==" }], earlier: [], toolResults: [],
});

test("the model is sent nothing in a photo's place: no word it was not sent before, a message left empty left out, an older message as it was (v2.133)", () => {
  assert.equal(request.RENDER, 5);
  const lines = (render: number) => (request.buildRequest(made(render)).messages[0].content as { type: string; text?: string }[]).flatMap((b) => (b.text ?? "[an image]").split("\n"));
  const before = lines(4), now = lines(5);
  assert.deepEqual(now, [
    "Her thread before this turn, oldest first:", "[2026-12-28 11:05] elle: made-up older words [photo p1]",
    "Photo p2, sent with her new messages:", "[an image]",
    "Her new messages, to answer now:", "[2026-12-28 11:06] elle: made-up words [photo p2]", "[2026-12-28 11:08] elle: made-up last words",
  ]);
  // Every line is one the builder sent before, less the mark of the photo that is out: nothing is added.
  const older = before.indexOf("Her new messages, to answer now:");
  const less = before.map((l, i) => (i > older ? l.replace(" [photo p1]", "") : l));
  assert.deepEqual(now.filter((l) => !less.includes(l)), []);
  // The rest of the request is the same, to the letter; and a call kept under 4 is rebuilt as it was sent.
  const rest = (render: number) => ({ ...request.buildRequest(made(render)), messages: null });
  assert.deepEqual(rest(5), rest(4));
  assert.ok(before.includes("[2026-12-28 11:07] elle: [photo p1]"));
});

test("a touch kept while a turn ran carries its hour: put back since, on any phone, it does nothing; put back before it, it is carried out (v2.133)", async () => {
  const k = kitchen(), { photo } = k.send();
  const ask = (since: string) => data.movePhoto(k.env, photo, true, "elle", null, since) as Promise<string>;
  const hour = (kind: string, at: string) => k.db.prepare("INSERT INTO event (kind, who, data, at) VALUES (?, 'elle', ?, ?)").run(kind, JSON.stringify({ photo, from: "thread" }), at);
  hour("photo retirée", "2026-12-28T10:10:00.000Z");
  hour("photo remise", "2026-12-28T10:20:00.000Z");
  assert.equal(await ask("2026-12-28T10:15:00.000Z"), "again");
  assert.equal(k.events().length, 2);
  assert.deepEqual((await k.thread())[0]!.photos, [photo]);
  // A recipe holds it now: refused as ever, and nothing written.
  const recipe = k.recipe("brouillon", [holds(photo)]);
  assert.equal(await ask("2026-12-28T10:25:00.000Z"), "held");
  k.db.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").run(recipe);
  assert.equal(await ask("2026-12-28T10:25:00.000Z"), "done");
  assert.deepEqual((await k.thread())[0]!.out, [photo]);
});

test("« Publier » on a version nobody can read publishes nothing: refused, the card and the recipe as they were, one alerte naming the recipe — and her page's own report adds none (v2.133)", async () => {
  for (const unreadable of ["not JSON at all", "", "[1", "null", "[]"]) {
    const k = kitchen(), recipe = k.recipe("brouillon", [unreadable]), card = newId();
    k.db.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").run(card, recipe);
    const as = () => [k.db.prepare("SELECT * FROM recipe").all(), k.db.prepare("SELECT * FROM card").all()];
    const before = as();
    for (let i = 0; i < 2; i++) assert.equal(await recipes.publish(k.env, card, null), "none", unreadable);
    await data.tapFailed(k.env, "publish", { card }, 404); // what her page reports of a tap that did not work
    assert.deepEqual(as(), before);
    const told = (k.db.prepare("SELECT data FROM event WHERE kind = 'alerte'").all() as { data: string }[]).map((e) => JSON.parse(e.data));
    assert.deepEqual(told, [{ cause: "tap échoué", tap: "publish", card, recipe, status: 404 }], unreadable);
  }
});

test("a thumb down on a reply that touched a recipe nobody can read: kept, and he is told, that title left out (v2.133)", async () => {
  const k = kitchen(), reply = newId(), turn = newId();
  k.db.prepare("INSERT INTO message (id, who, text, turn_id) VALUES (?, 'chat', 'A made-up reply.', ?)").run(reply, turn);
  for (const body of ["not JSON at all", { title: "Made-up tarte" }]) k.db.prepare("INSERT INTO turn_recipe (turn_id, recipe_id, how) VALUES (?, ?, 'save_draft')").run(turn, k.recipe("brouillon", [body]));
  assert.equal(await data.addAvis(k.env, null, reply, "down", null), true);
  assert.equal(await data.addAvis(k.env, null, reply, "down", "quantity"), true);
  assert.equal((await data.latestAvis(k.env)).value, "down");
  const told = (k.db.prepare("SELECT data FROM event WHERE kind = 'alerte' ORDER BY id").all() as { data: string }[]).map((e) => JSON.parse(e.data).recipes);
  assert.deepEqual(told, [["Made-up tarte"], ["Made-up tarte"]]);
});
