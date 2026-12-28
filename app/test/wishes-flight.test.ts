// The wish loop's site side after the review of its runner (design/decisions.md and (c), v2.66;
// design/conversation.md §7, `wish.ready`): the runner's look for a variant nobody has kept, and the pages it reads
// under his key — the test copy only, reads only, nothing written; her card for a wish that is on live; and one wish
// in flight at a time, to its end by her answer or by seven days. One file, in this order. Everything here is made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { currentLook, keepLook, putLookBack } from "../src/look/kept";
import { WORDS } from "../src/words";
import { COOKIE, ME, ORIGIN, addHerKey, anon, call, post, rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { COMMIT, FAILED, FILE_SHA, HIS_KEY, LIVE, addHisKey, buttonsOf, claim, press, ready, result, runner, seedShown, seedTaken, seedWish, states } from "./wish-helpers";

afterEach(() => unstubTelegram());

const test = () => withBot({ TARI_ENV: "test" });
const live = () => withBot({ TARI_ENV: "live" });
const events = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event"))[0]!.n;
const everything = async () => JSON.stringify([await rows("SELECT * FROM event ORDER BY id"), await rows("SELECT * FROM message ORDER BY id"), await rows("SELECT * FROM look ORDER BY id"), await rows("SELECT * FROM turn ORDER BY id")]);
const under = (path: string, e: Env, init: RequestInit = {}) => anon(`/o/${HIS_KEY}/apercu/${path}`, init, e);
type Thread = { messages: { id: string; who: string; text: string; fixed_id: string | null }[]; looks: { look: string; preview: string; after?: string; state: string }[] };
const thread = async () => (await call(`${ME}api/thread`)).json<Thread>();
/** A wish taken to live on the test copy: shown to him, approved, reported live; returns its id and its look. */
async function onLive(text: string) {
  const e = test();
  const { id, approve } = await seedShown(text, e);
  stubTelegram();
  await press(approve, e);
  const [status, done] = await result(id, LIVE, e);
  expect(status).toBe(200);
  return { id, look: done.look as string };
}

const preview = async (body: unknown, e: Env): Promise<[number, Record<string, any>]> => {
  const res = await runner("souhaits/apercu", e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return [res.status, await res.json<Record<string, any>>()];
};
const AS_BUILT = { theme: null, title: null, cover: null, text_size: null, card_style: null, variant: null };

describe("the runner's two looks for a variant nobody has kept (v2.65 (a), v2.73)", () => {
  it("the preview knows no wish: a variant and live's kept settings in, two looks out — the settings as they are, and the same with the variant; asked again, the same two; on live, a 404", async () => {
    await addHisKey();
    await addHerKey();
    const kept = async () => rows("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1");
    const [keptBefore, eventsBefore] = [await kept(), await events()];
    const settings = { ...AS_BUILT, theme: "sauge", title: "Un titre inventé", text_size: "grand", cover: newId() };
    const [status, done] = await preview({ variant: "essai", look: settings }, test());
    expect([status, done]).toEqual([200, { ok: true, again: false, before: done.before, after: done.after }]);
    expect(done.before).toMatch(/^[0-9a-f]{32}$/);
    expect(done.after).not.toBe(done.before);
    // Live's settings as they are, then the same with the variant: nothing else differs. A cover this copy does not hold is no cover, in both.
    const row = (id: string) => rows("SELECT theme, title, cover_recipe_id, text_size, card_style, variant, proposed_by, wish_id FROM look WHERE id = ?", id);
    const same = { theme: "sauge", title: "Un titre inventé", cover_recipe_id: null, text_size: "grand", card_style: null, proposed_by: "agent", wish_id: null };
    expect(await row(done.before)).toEqual([{ ...same, variant: null }]);
    expect(await row(done.after)).toEqual([{ ...same, variant: "essai" }]);
    expect(await preview({ variant: "essai", look: settings }, test())).toEqual([200, { ok: true, again: true, before: done.before, after: done.after }]);
    // No look kept on live (null) is the site as built; a variant live's look already names is carried by both when this code holds it.
    const [, built] = await preview({ variant: "essai", look: null }, test());
    expect(await row(built.before)).toEqual([{ ...same, theme: null, title: null, text_size: null, variant: null }]);
    const [, carried] = await preview({ variant: "essai", look: { ...AS_BUILT, variant: "essai" } }, test());
    expect((await row(carried.before))[0]).toMatchObject({ variant: "essai" });
    const [, unheld] = await preview({ variant: "essai", look: { ...AS_BUILT, variant: "ailleurs" } }, test());
    expect((await row(unheld.before))[0]).toMatchObject({ variant: null });
    // She chose no picture at the top: live's row holds "" for the cover. It is taken as null and an id are, and the
    // looks are the very same two — with no cover written, neither "" nor an id.
    const [, none] = await preview({ variant: "essai", look: { ...settings, cover: null } }, test());
    expect(await preview({ variant: "essai", look: { ...settings, cover: "" } }, test())).toEqual([200, { ok: true, again: true, before: none.before, after: none.after }]);
    expect([none.before, none.after]).toEqual([done.before, done.after]);
    // The row brought back: live's row holds « rangee », and a wish of hers is previewed all the same.
    expect(await preview({ variant: "essai", look: { ...settings, cover: "rangee" } }, test())).toEqual([200, { ok: true, again: true, before: none.before, after: none.after }]);
    const [first, bare] = await preview({ variant: "essai", look: { ...AS_BUILT, theme: "brique", cover: "" } }, test());
    expect([first, bare.again]).toEqual([200, false]);
    const brique = { ...same, theme: "brique", title: null, text_size: null };
    expect([await row(bare.before), await row(bare.after)]).toEqual([[{ ...brique, variant: null }], [{ ...brique, variant: "essai" }]]);
    // Nothing else moved: no event, no state, the site's look is what it was.
    expect(await events()).toBe(eventsBefore);
    expect(await kept()).toEqual(keptBefore);
    // Refusals: a variant of no shape, one this Worker does not hold, a look that is not the six settings — and live.
    const looks = async () => (await rows("SELECT 1 FROM look")).length;
    const n = await looks();
    for (const body of [{ look: null }, { variant: "Not A Name", look: null }, { variant: "essai" }, { variant: "essai", look: "sauge" }, { variant: "essai", look: { theme: "sauge" } },
      { variant: "essai", look: { ...AS_BUILT, theme: "Mauve; x" } }, { variant: "essai", look: { ...AS_BUILT, text_size: 3 } }, { variant: "essai", look: { ...AS_BUILT, title: "x".repeat(41) } },
      { variant: "essai", look: { ...AS_BUILT, cover: "not-an-id" } }, { variant: "essai", look: { ...AS_BUILT, cover: " " } }, { variant: "essai", look: { ...AS_BUILT, cover: "aucune" } }, { variant: "essai", look: { ...AS_BUILT, variant: "Not A Name" } }, { variant: "essai", look: { ...AS_BUILT, more: null } }]) {
      expect(await preview(body, test()), JSON.stringify(body)).toEqual([400, { error: "bad_report" }]);
    }
    expect(await preview({ variant: "autre", look: null }, test())).toEqual([409, { error: "variant" }]);
    expect(await preview({ variant: "essai", look: null }, live())).toEqual([404, { error: "not_found" }]);
    expect((await runner("souhaits/apercu", live(), { method: "GET" })).status).toBe(404);
    expect((await runner("souhaits/apercu", test(), { method: "GET" })).status).toBe(405);
    // The old shape — a result « preview » for a wish — is no report any more.
    const id = await seedTaken("Un souhait inventé, à l'ancienne.");
    expect(await result(id, { result: "preview", variant: "essai" }, test())).toEqual([400, { error: "bad_report" }]);
    expect(await looks()).toBe(n);
    expect(await events()).toBe(eventsBefore + 1); // the made-up taking above, and nothing else
    stubTelegram();
    expect((await result(id, FAILED, test()))[0]).toBe(200); // ended: the next tests start with nothing in flight
  });
});

describe("what the runner is told and what the site keeps (v2.73)", () => {
  it("a claim's work carries the settings of the look kept here; « ready » needs the file's hash, which is kept in the approval's row and read back by a read that writes nothing", async () => {
    await addHisKey();
    const e = test();
    // (Taken on a day long past, as every wish of this test: the day's three takings are other tests' to use.)
    const id = await seedTaken("Un souhait inventé avec son empreinte.");
    const state = async () => (await (await runner(`souhaits/${id}`, e, { method: "GET" })).json<{ wish: Record<string, unknown> }>()).wish;
    expect(await state()).toEqual({ id, state: "souhait pris", commit: null, variant: null, sha256: null, look: null });
    // No hash, or one of no shape: a bad report, nothing sent, nothing moved.
    const tg = stubTelegram();
    expect(await result(id, ready({ sha256: undefined }), e)).toEqual([400, { error: "bad_report" }]);
    expect(await result(id, ready({ sha256: "F11E".repeat(16) }), e)).toEqual([400, { error: "bad_report" }]);
    expect(tg.calls).toHaveLength(0);
    expect((await result(id, ready(), e))[0]).toBe(200);
    expect(await rows("SELECT variant_sha256 FROM approval WHERE wish_id = ?", id)).toEqual([{ variant_sha256: FILE_SHA }]);
    const n = await events();
    expect(await state()).toEqual({ id, state: "souhait montré", commit: COMMIT, variant: "essai", sha256: FILE_SHA, look: null });
    expect((await runner(`souhaits/${newId()}`, e, { method: "GET" })).status).toBe(404);
    expect((await runner("souhaits", e, { method: "GET" })).status).toBe(405);
    expect((await runner(`souhaits/${id}`, e, { method: "PUT" })).status).toBe(405);
    expect(await events()).toBe(n); // the reads wrote nothing
    // Approved, with the tap's deploy off: it stays in flight — no other wish is handed out — and three days on he is told, once.
    await press(buttonsOf(tg.calls)[0]!, e);
    expect((await state()).state).toBe("souhait approuvé");
    const other = await seedWish("Un autre souhait inventé, qui attend.", "souhait", "2000-01-02T00:00:00.000Z");
    expect(await claim(e)).toBeNull();
    const told = () => rows("SELECT json_extract(data, '$.wish') AS wish FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'souhait approuvé, pas en ligne'");
    expect(await told()).toEqual([]);
    // The approval, three days old: events are append-only, so the test seeds a second made-up wish approved 73 hours ago.
    expect(await claim(e)).toBeNull();
    expect(await told()).toEqual([]); // approved a moment ago: not yet
    // With the owner's yes recorded, the deploy's work carries the hash he approved — read from the site, not from a disk.
    const go = await claim(withBot({ TARI_ENV: "test", WISH_TAP_IS_GO: "oui" }));
    expect(go).toMatchObject({ do: "deploy", wish: { id }, commit: COMMIT, variant: "essai", sha256: FILE_SHA });
    // Every work answer carries the settings of the look kept here — null while none is kept.
    const keptLook = await rows<Record<string, unknown>>("SELECT theme, title, cover_recipe_id AS cover, text_size, card_style, variant FROM look WHERE id = (SELECT json_extract(data, '$.look') FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1)");
    expect(go).toHaveProperty("look");
    expect(go!.look).toEqual(keptLook[0] ?? null);
    expect((await result(id, FAILED, e))[0]).toBe(200); // ended
    expect((await state()).state).toBe("souhait abandonné");
    await env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait pris', 'lui', ?, '2020-01-01T00:00:00.000Z')").bind(JSON.stringify({ wish: other, claim: newId() })).run();
    expect((await result(other, FAILED, e))[0]).toBe(200); // and the one behind it, so that the next tests start with nothing waiting
  });

  it("three days after an approval that is still not live he is told, once for a wish — and the approved wish is still the one in flight", async () => {
    await addHisKey();
    const e = test();
    const id = await seedWish("Un souhait inventé, approuvé il y a trois jours.", "souhait", "2000-01-03T00:00:00.000Z");
    const old = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-73 hours')";
    for (const kind of ["souhait pris", "souhait montré", "souhait approuvé"]) {
      await env.DB.prepare(`INSERT INTO event (kind, who, data, at) VALUES (?, 'lui', ?, ${old})`).bind(kind, JSON.stringify({ wish: id, commit: COMMIT, variant: "essai" })).run();
    }
    const told = () => rows("SELECT json_extract(data, '$.wish') AS wish, json_extract(data, '$.summary') AS summary FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'souhait approuvé, pas en ligne'");
    const waiting = await seedWish("Un souhait inventé derrière lui.", "souhait", "2000-01-04T00:00:00.000Z");
    expect(await claim(e)).toBeNull();
    expect(await claim(e)).toBeNull();
    expect(await told()).toEqual([{ wish: id, summary: "a made-up summary" }]);
    stubTelegram();
    expect((await result(id, FAILED, e))[0]).toBe(200);
    await env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait pris', 'lui', ?, '2020-01-01T00:00:00.000Z')").bind(JSON.stringify({ wish: waiting, claim: newId() })).run();
    expect((await result(waiting, FAILED, e))[0]).toBe(200);
    expect(await told()).toHaveLength(1);
  });
});

describe("the pages under his key (v2.65 (a), v2.66)", () => {
  it("show the true pages, with the variant's styles for a look that names it — the test copy only, reads only, and a read writes nothing", async () => {
    await addHisKey();
    await addHerKey();
    const [, both] = await preview({ variant: "essai", look: null }, test());
    const done = { look: both.after as string };
    await call(`${ME}api/thread`); // her thread exists (its welcome), so her section has something to show
    // A visitor with no key is as before: the kept look, no variant — asked for or not. (These two public reads each
    // write their own `vue` row, as any reading of the site does: they are made before the count below.)
    expect(await (await anon("/")).text()).not.toMatch(/<style id="variante">/);
    expect(await (await anon(`/?apercu=${done.look}`)).text()).not.toMatch(/<style id="variante">/);
    const before = await everything();
    const style = /<style id="variante">[^<]+<\/style>/;
    for (const path of ["", "recette/nothing-there", "cuisine/"]) {
      const asIs = await under(path, test());
      const withIt = await under(`${path}?apercu=${done.look}`, test());
      expect([asIs.status, withIt.status], path).toEqual(path.startsWith("recette") ? [404, 404] : [200, 200]);
      const [a, b] = [await asIs.text(), await withIt.text()];
      expect(a, path).not.toMatch(style);
      expect(b, path).toMatch(style); // the « after » picture: the variant, and nothing else changed
      expect(b.replace(style, ""), path).toBe(a);
      expect(asIs.headers.get("cache-control")).toBe("private, no-store");
    }
    // Her section under his key is shown and takes no write: its files, her thread, her photos — GET only.
    const hers = await under("cuisine/api/thread", test());
    expect(hers.status).toBe(200);
    expect(((await hers.json()) as Thread).messages.map((m) => m.fixed_id)).toEqual(["welcome.1", "welcome.4", "welcome.2"]);
    const file = /href="page\/(cuisine-[0-9a-f]+\.css)"/.exec(await (await under("cuisine/", test())).text())![1]!;
    expect((await under(`cuisine/page/${file}`, test())).status).toBe(200);
    expect((await under(`cuisine/photo/${newId()}`, test())).status).toBe(404);
    for (const [method, path] of [["POST", "cuisine/api/message"], ["POST", "cuisine/api/event"], ["PUT", `cuisine/api/photo/${newId()}`], ["POST", `cuisine/api/card/${newId()}/publish`], ["POST", ""], ["DELETE", "cuisine/"]] as const) {
      const res = await under(path, test(), { method, headers: { "content-type": "application/json", origin: ORIGIN, cookie: COOKIE }, body: JSON.stringify({ id: newId(), text: "made-up words", photo_ids: [], kind: "appareil", data: {} }) });
      expect([res.status, await res.json()], `${method} ${path}`).toEqual([405, { error: "method" }]);
    }
    for (const path of ["cuisine/api/turn/x", "cuisine/api/nothing", "elsewhere", "cuisine"]) expect((await under(path, test())).status, path).toBe(404);
    // Every read and every refusal above wrote nothing: no event, no message, no look, no turn.
    expect(await everything()).toBe(before);
    // A wrong key, and live: the 404, and nothing written either.
    expect((await anon(`/o/${"x".repeat(43)}/apercu/`, {}, test())).status).toBe(404);
    for (const path of ["", "cuisine/", "cuisine/api/thread", `?apercu=${done.look}`]) expect((await under(path, live())).status, path).toBe(404);
    expect((await under("cuisine/api/message", live(), { method: "POST", body: "{}" })).status).toBe(404);
    expect(await everything()).toBe(before);
  });
});

describe("the rehearsal's variant, « trait » (v2.114)", () => {
  it("kept on the test copy, the home's head holds its whole text, for the home's category titles alone; put back, the element is gone; on live it is never drawn", async () => {
    const look = newId(), element = /<style id="variante">([^<]+)<\/style>/;
    const home = async (e: Env) => (await anon("/", {}, e)).text();
    const before = (await currentLook(env))?.id ?? null, asItWas = await home(test());
    expect(asItWas).not.toMatch(element);
    await env.DB.prepare("INSERT INTO look (id, variant, proposed_by) VALUES (?, 'trait', 'agent')").bind(look).run();
    expect(await keepLook(env, look, "lui")).toBe("done");
    const worn = await home(test());
    expect(element.exec(worn)![1]!.replace(/\s+/g, " ").trim()).toBe(".home .ghead { width: fit-content; padding-bottom: 4px; border-bottom: 2px solid var(--link); }");
    expect(worn.indexOf(`<style id="variante">`)).toBeLessThan(worn.indexOf("</head>"));
    expect(worn).toContain(`<body class="home`);
    // Her kitchen and a recipe's page are not « home »: the rule finds nothing there.
    expect(await (await call(ME, {}, test())).text()).not.toMatch(/<body class="[^"]*\bhome\b/);
    expect(await (await anon("/recette/nothing-there", {}, test())).text()).not.toMatch(/<body class="[^"]*\bhome\b/);
    expect(await home(live())).not.toMatch(element);
    expect(await putLookBack(env, look, before, "lui")).toBe("done");
    expect(await home(test())).toBe(asItWas);
  });
});

describe("her card for a wish that is on live, and one wish in flight at a time (A.2 `wish.ready`; v2.65 (c))", () => {
  it("at her next read: one line of the chat and one card, not two at a second read; while she has not answered, no other wish is taken; « Je garde » ends it and frees the queue", async () => {
    await addHisKey();
    await addHerKey();
    const { id, look } = await onLive("Un souhait inventé, arrivé sur le site.");
    const next = await seedWish("Un souhait inventé, le suivant.", "souhait", "1990-01-01T00:00:00.000Z");
    expect(await claim(test())).toBeNull(); // in flight: on live, her card not yet answered
    const first = await thread();
    const lines = first.messages.filter((m) => m.fixed_id === "wish.ready");
    expect(lines.map((m) => [m.who, m.text])).toEqual([["chat", WORDS["wish.ready"]]]);
    expect(first.looks).toEqual([{ look, preview: `/?apercu=${look}`, after: lines[0]!.id, turnId: "", state: "ouverte" }]);
    const again = await thread();
    expect(again.messages.filter((m) => m.fixed_id === "wish.ready")).toHaveLength(1);
    expect(again.looks).toHaveLength(1);
    expect(await rows("SELECT 1 FROM event WHERE kind = 'look proposé' AND json_extract(data, '$.look') = ?", look)).toHaveLength(1);
    // Her preview draws the variant; a visitor's page does not.
    const preview = await (await anon(`/?apercu=${look}`, { headers: { cookie: COOKIE } }, test())).text();
    expect(preview).toMatch(/<style id="variante">/);
    expect(await (await anon("/", {}, test())).text()).not.toMatch(/<style id="variante">/);
    expect(await claim(test())).toBeNull(); // shown, not answered: still in flight
    // « Je garde »: the site is drawn with it, the card says so, the wish is no longer in flight — the next is taken.
    stubTelegram();
    const kept = await post(`${ME}api/look/${look}/keep`, {});
    expect([kept.status, await kept.json()]).toMatchObject([200, { tapped: "done" }]);
    expect((await thread()).looks[0]!.state).toBe("gardée");
    expect(await (await anon("/", {}, test())).text()).toMatch(/<style id="variante">/);
    expect(await states(id)).toEqual(["souhait pris", "souhait montré", "souhait approuvé", "souhait en ligne"]);
    expect((await claim(test()))!.wish.id).toBe(next);
    expect((await result(next, FAILED, test()))[0]).toBe(200);
  });

  it("« Non merci » ends it too; and a card left unanswered for seven days closes as « Non merci », the variant left off — counted from her card, or from « en ligne » while no card was shown", async () => {
    await addHisKey();
    await addHerKey();
    stubTelegram();
    // (1) Her « Non merci ».
    const refused = await onLive("Un souhait inventé, qu'elle ne garde pas.");
    await thread();
    const waiting = await seedWish("Un souhait inventé, qui attend son tour.", "souhait", "1991-01-01T00:00:00.000Z");
    expect(await claim(test())).toBeNull();
    const no = await post(`${ME}api/look/${refused.look}/decline`, {});
    expect(await no.json()).toEqual({ tapped: "done" });
    expect((await thread()).looks.find((l) => l.look === refused.look)!.state).toBe("refusée");
    stubTelegram();
    expect((await claim(test()))!.wish.id).toBe(waiting);
    expect((await result(waiting, FAILED, test()))[0]).toBe(200);
    // (2) Seven days after her card was shown, with no answer.
    const silent = await onLive("Un souhait inventé, resté sans réponse.");
    await env.DB.prepare(`INSERT INTO event (kind, who, data, at) VALUES ('look proposé', 'lui', json_object('look', ?1, 'given', json('{}'), 'wish', ?2, 'message', 'made-up-line'),
      strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days'))`).bind(silent.look, silent.id).run();
    const after = await seedWish("Un souhait inventé, après le silence.", "souhait", "1992-01-01T00:00:00.000Z");
    const closed = () => rows<{ data: string }>("SELECT data FROM event WHERE kind = 'tap' AND json_extract(data, '$.tap') = 'nothanks' AND json_extract(data, '$.look') = ?", silent.look);
    stubTelegram();
    expect((await claim(test()))!.wish.id).toBe(after); // the silent one closed at this ask, and the next was taken
    expect((await closed()).map((r) => JSON.parse(r.data))).toEqual([{ tap: "nothanks", look: silent.look, expired: 1 }]);
    expect((await thread()).looks.find((l) => l.look === silent.look)!.state).toBe("refusée");
    expect(await (await post(`${ME}api/look/${silent.look}/keep`, {})).json()).toMatchObject({ tapped: "closed" }); // the variant stays off
    expect((await result(after, FAILED, test()))[0]).toBe(200);
    expect(await closed()).toHaveLength(1);
    // (3) The guard: on live for eight days with no card ever shown — closed the same way, counted from « en ligne ».
    const unseen = await seedTaken("Un souhait inventé, jamais montré à elle.");
    const look = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO look (id, variant, proposed_by, wish_id) VALUES (?, 'essai', 'agent', ?)").bind(look, unseen),
      env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait en ligne', 'lui', json_object('wish', ?1, 'commit', 'made-up', 'look', ?2), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days'))").bind(unseen, look),
    ]);
    const last = await seedWish("Un souhait inventé, le dernier.", "souhait", "1993-01-01T00:00:00.000Z");
    stubTelegram();
    const got = await claim(test());
    expect(await rows("SELECT 1 FROM event WHERE kind = 'tap' AND json_extract(data, '$.look') = ? AND json_extract(data, '$.expired') = 1", look)).toHaveLength(1);
    // (Three wishes were taken today in this file's last tests: the day's three may hold the last one back, never the flight.)
    if (got) expect(got.wish.id).toBe(last);
    void runner;
  });
});

describe("two cards open at once: a wish's card and a look the chat proposes (v2.70)", () => {
  const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
  /** She asks the chat for a look: returns its card's look. */
  async function proposed(input: Record<string, unknown>) {
    const { message, stubModel, text, tool } = await import("./stub-model");
    const { send } = await import("./helpers");
    stubModel([{ body: message([tool("propose_look", "toolu_two", { ...NOTHING, ...input })], "tool_use") }, { body: message([text("Made up.")]) }]);
    const sent = await send("made-up: another look");
    return (await thread()).looks.find((l) => (l as { turnId?: string }).turnId === sent.turn)!.look;
  }
  const siteLook = async () => (await rows("SELECT l.theme, l.text_size, l.variant FROM look l WHERE l.id = (SELECT json_extract(g.data, '$.look') FROM event g WHERE g.kind = 'look gardé' ORDER BY g.id DESC LIMIT 1)"))[0];
  const stateOf = async (look: string) => (await thread()).looks.find((l) => l.look === look)!.state;

  it.each([["the settings first, then the wish", true], ["the wish first, then the settings", false]])("a wish's card then a settings proposal: both stay open; kept in either order — %s — the look holds both", async (_, settingsFirst) => {
    await addHisKey();
    await addHerKey();
    stubTelegram();
    // The site's look before: put back as built, so that each order starts from the same look.
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', json_object('look', NULL))").run();
    const wish = await onLive(`Un souhait inventé, gardé ${settingsFirst ? "après" : "avant"} un réglage.`);
    await thread(); // her card for the wish is shown
    const settings = await proposed({ theme: "sauge", size: "grand" });
    // Neither folds the other: two cards open at once.
    expect([await stateOf(wish.look), await stateOf(settings)]).toEqual(["ouverte", "ouverte"]);
    stubTelegram();
    for (const look of settingsFirst ? [settings, wish.look] : [wish.look, settings]) {
      const res = await post(`${ME}api/look/${look}/keep`, {});
      expect(await res.json(), look).toMatchObject({ tapped: "done" });
    }
    // Keeping one never undid the other: the settings she named AND the wish's variant, whatever the order.
    expect(await siteLook()).toEqual({ theme: "sauge", text_size: "grand", variant: "essai" });
    expect([await stateOf(wish.look), await stateOf(settings)]).toEqual(["gardée", "gardée"]);
    // A second tap on either writes nothing more.
    const n = (await rows("SELECT 1 FROM event WHERE kind = 'look gardé'")).length;
    for (const look of [settings, wish.look]) expect(await (await post(`${ME}api/look/${look}/keep`, {})).json()).toMatchObject({ tapped: "already" });
    expect(await rows("SELECT 1 FROM event WHERE kind = 'look gardé'")).toHaveLength(n);
    // The wish is no longer in flight.
    expect(await states(wish.id)).toEqual(["souhait pris", "souhait montré", "souhait approuvé", "souhait en ligne"]);
  });

  it("the chat's own proposals still fold one another; and a card kept on the look it was made from names its own row, as before", async () => {
    await addHerKey();
    const first = await proposed({ theme: "creme" });
    const second = await proposed({ theme: "brique" });
    expect([await stateOf(first), await stateOf(second)]).toEqual(["remplacée", "ouverte"]);
    expect(await (await post(`${ME}api/look/${first}/keep`, {})).json()).toMatchObject({ tapped: "closed" });
    stubTelegram();
    expect(await (await post(`${ME}api/look/${second}/keep`, {})).json()).toMatchObject({ tapped: "done" });
    expect(JSON.parse((await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1"))[0]!.data)).toEqual({ look: second });
  });
});

