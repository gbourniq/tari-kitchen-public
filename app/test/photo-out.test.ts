// « Retirer cette photo » (design/decisions.md): one event takes a photo out of her thread, its
// opposite puts it back, no row changed and no file deleted. While it is out: the quiet line in her thread, 404 at its
// two addresses, no image of it to the model — carried, or in a retried turn — and no file of it in the night's manifest.
// Refused while a recipe holds it; waiting while a turn runs; once under a double touch; nothing for a phone not signed in.
// Every word, photo, key and reply here is made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as data from "../src/data";
import { nightlyExport } from "../src/export";
import { newId, sha256Hex } from "../src/ids";
import { buildRequest } from "../src/request";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, anon, call, fakeJpeg, post, publish, putPhoto, rows, send, toolResult, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, type Sent } from "./stub-model";
import { HIS_KEY, addHisKey } from "./wish-helpers";

vi.setConfig({ testTimeout: 30_000 }); // a turn failed in passing waits its two retries; an export reads every table

const O = `/o/${HIS_KEY}/`;
beforeAll(async () => {
  await addHerKey();
  await addHisKey();
});

type Msg = { id: string; fixed_id: string | null; photos: string[]; shapes: number[][]; unreadable: number; out: string[]; held: string[]; resend: string[]; retry: string | null; turn: string | null };
const thread = async () => (await (await call(`${ME}api/thread`)).json<{ messages: Msg[] }>()).messages;
const hers = async (id: string) => (await thread()).find((m) => m.id === id)!;
const move = (id: string, way: "out" | "back") => post(`${ME}api/photo/${id}/${way}`, {});
const moved = async (id: string, way: "out" | "back") => { const r = await move(id, way); return [r.status, await r.json()]; };
const say = (t: string) => ({ body: message([text(t)]) });
/** Her thread's two addresses of a photo, the large one and the small one. */
const both = (id: string) => [`${ME}photo/${id}`, `${ME}photo/${id}/720`];
const statuses = async (id: string) => { const all: number[] = []; for (const path of both(id)) all.push((await call(path)).status); return all; };
/** The photo's two events, whoever wrote them, oldest first. */
const events = async (id: string) => (await rows<{ kind: string; who: string; data: string }>(
  "SELECT kind, who, data FROM event WHERE kind IN ('photo retirée', 'photo remise') AND json_extract(data, '$.photo') = ? ORDER BY id", id))
  .map((e) => [e.kind, e.who, JSON.parse(e.data)]);
/** Whether a request holds this photo as an image, by its label. The tests of a file share one thread: others' photos may be there too. */
const shows = (sent: Sent, id: string) => (sent.body.messages[0].content as { type: string; text?: string }[])
  .some((c, i, all) => !!c.text?.startsWith(`Photo ${id}, sent `) && all[i + 1]?.type === "image");
/** A picture no other test sends: two sendings of one picture share one file. */
let width = 300;
const picture = () => fakeJpeg((width += 4), 240, [JFIF]);

describe("taken out of her thread, and put back", () => {
  it("out: the thread names it as out, both its addresses are 404; its row, its file and her message stay; back: all as before, at both", async () => {
    stubModel([say("A made-up reply.")]);
    const bytes = picture();
    const { messageId, photoIds: [id] } = await send("made-up words with a photo", bytes);
    expect(await hers(messageId)).toMatchObject({ photos: [id], out: [], held: [] });
    expect(await statuses(id!)).toEqual([200, 200]);
    const before = [await rows("SELECT * FROM photo WHERE id = ?", id), await rows("SELECT * FROM message WHERE id = ?", messageId)];

    expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);
    expect(await hers(messageId)).toMatchObject({ photos: [], shapes: [], unreadable: 0, out: [id] });
    for (const path of both(id!)) {
      const gone = await call(path);
      expect([gone.status, gone.headers.get("cache-control")], path).toEqual([404, "no-store"]);
    }
    expect([await rows("SELECT * FROM photo WHERE id = ?", id), await rows("SELECT * FROM message WHERE id = ?", messageId)]).toEqual(before);
    expect(await env.FILES.head(`photos/${await sha256Hex(bytes)}.jpg`)).not.toBeNull();

    expect(await moved(id!, "back")).toEqual([200, { tapped: "done" }]);
    expect(await hers(messageId)).toMatchObject({ photos: [id], out: [] });
    for (const path of both(id!)) {
      const back = await call(path);
      expect([back.status, new Uint8Array(await back.arrayBuffer())], path).toEqual([200, bytes]); // 720 px or less: its own small copy
    }
    expect(await events(id!)).toEqual([["photo retirée", "elle", { photo: id, from: "thread" }], ["photo remise", "elle", { photo: id, from: "thread" }]]);
    expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]); // and out again: the last event is the state
    expect((await hers(messageId)).out).toEqual([id]);
  });

  it("the original out, its improved copy sent after it is another photo: still there, at both its addresses", async () => {
    stubModel([say("A made-up reply."), say("A made-up reply.")]);
    const before = await send("made-up: the dish as it was taken", picture()), after = await send("made-up: the same dish, improved", picture());
    const [original, improved] = [before.photoIds[0]!, after.photoIds[0]!];
    expect(await moved(original, "out")).toEqual([200, { tapped: "done" }]);
    expect([await statuses(original), await statuses(improved)]).toEqual([[404, 404], [200, 200]]);
    expect(await hers(after.messageId)).toMatchObject({ photos: [improved], out: [] });
  });

  it("one of two photos out: the other stays, at its own shape", async () => {
    stubModel([say("A made-up reply.")]);
    const [messageId, one, two] = [newId(), newId(), newId()];
    await putPhoto(one, messageId, fakeJpeg(640, 480, [JFIF]));
    await putPhoto(two, messageId, fakeJpeg(480, 640, [JFIF]));
    await post(`${ME}api/message`, { id: messageId, text: "two made-up photos", photo_ids: [one, two] });
    await turns().idle();
    await move(one, "out");
    expect(await hers(messageId)).toMatchObject({ photos: [two], shapes: [[480, 640]], out: [one] });
  });

  it("touched twice, or on two phones at once: one event, the second answered « again » — and the same for « Remettre »", async () => {
    stubModel([say("A made-up reply.")]);
    const { photoIds: [id] } = await send("made-up words", picture());
    for (const way of ["out", "back"] as const) {
      const two = await Promise.all([moved(id!, way), moved(id!, way)]);
      expect(two.map(([status, body]) => `${status} ${(body as { tapped: string }).tapped}`).sort()).toEqual(["200 again", "200 done"]);
    }
    expect((await events(id!)).map(([kind]) => kind)).toEqual(["photo retirée", "photo remise"]);
    expect(await moved(id!, "back")).toEqual([200, { tapped: "again" }]); // never out, or back already: nothing to do
  });

  it("a phone not signed in: 401 and nothing written; another site's page: 403; an unknown photo or another word: 404", async () => {
    stubModel([say("A made-up reply.")]);
    const { messageId, photoIds: [id] } = await send("made-up words", picture());
    for (const way of ["out", "back"]) expect((await anon(`${ME}api/photo/${id}/${way}`, { method: "POST", headers: { origin: "https://your-domain.example" } })).status).toBe(401);
    expect((await anon(`${ME}api/photo/${id}/out`, { method: "POST", headers: { origin: "https://made-up.example", cookie: `cuisine=${"ab".repeat(32)}` } })).status).toBe(403);
    for (const path of [`${newId()}/out`, "not-an-id/out", `${id}/delete`]) expect((await post(`${ME}api/photo/${path}`, {})).status, path).toBe(404);
    expect((await call(`${ME}api/photo/${id}/out`)).status).toBe(404); // a read never takes a photo out
    expect(await events(id!)).toEqual([]);
    expect((await hers(messageId)).photos).toEqual([id]);
  });

  it("a touch her phone kept carries its hour: put back since, it answers « again » and nothing is written; an hour that is no hour counts for none (v2.133)", async () => {
    stubModel([say("A made-up reply.")]);
    const { photoIds: [id] } = await send("made-up words", picture());
    const kept = async (since: string) => (await post(`${ME}api/photo/${id}/out`, { since })).json();
    const before = new Date(Date.now() - 60_000).toISOString();
    await move(id!, "out");
    await move(id!, "back");
    expect(await kept(before)).toEqual({ tapped: "again" });
    expect(await events(id!)).toHaveLength(2);
    expect(await kept("made-up hour")).toEqual({ tapped: "done" });
  });

  it("the « × » on a chosen photo is an event of the same name and changes nothing here, whatever her page puts in it; her page cannot write « photo remise »", async () => {
    stubModel([say("A made-up reply.")]);
    const { messageId, photoIds: [id] } = await send("made-up words", picture());
    expect((await post(`${ME}api/event`, { kind: "photo retirée", data: { photo: id, state: "stored", from: "thread" } })).status).toBe(200);
    expect((await events(id!)).map((e) => e[2])).toEqual([{ photo: id, state: "stored" }]);
    expect((await hers(messageId)).photos).toEqual([id]);
    expect(await statuses(id!)).toEqual([200, 200]);
    expect((await nightlyExport(env, new Date("2027-02-01T02:00:00.000Z")))!.photos.map((p) => p.id)).toContain(id);
    expect((await post(`${ME}api/event`, { kind: "photo remise", data: { photo: id } })).status).toBe(400);
  });
});

describe("the model", () => {
  it("is not shown it again in her next turns, up to three back; put back within them, it is", async () => {
    const stub = stubModel(["one", "two", "three", "four"].map((n) => say(`Made-up reply ${n}.`)));
    const { photoIds: [id] } = await send("made-up words with a photo", picture());
    expect(shows(stub.sent[0]!, id!)).toBe(true);
    await move(id!, "out");
    await send("made-up words after it");
    await send("more made-up words");
    expect([shows(stub.sent[1]!, id!), shows(stub.sent[2]!, id!)]).toEqual([false, false]);
    const named = await rows<{ photo_ids: string }>("SELECT photo_ids FROM model_call ORDER BY rowid DESC LIMIT 3");
    expect(named.map((r) => r.photo_ids.includes(id!))).toEqual([false, false, true]);
    await move(id!, "back");
    await send("the last made-up words");
    expect(shows(stub.sent[3]!, id!)).toBe(true);
    expect(stub.sent[3]!.text).toContain(`Photo ${id}, sent before and not yet in a recipe`);
  });

  it("cannot put it in a recipe while it is out, and is refused in the words it was already sent for a photo that cannot be shown", async () => {
    stubModel([say("A made-up reply.")]);
    const { photoIds: [id] } = await send("made-up words with a photo", picture());
    await move(id!, "out");
    const stub = stubModel([{ body: message([saveDraft("toolu_out", { title: "Made-up recipe", photos: [{ id, kind: "plat" }] })], "tool_use") }, say("A made-up reply.")]);
    await send("made-up: mets la photo dans une recette");
    expect(toolResult(stub.sent[1]!)).toMatchObject({ is_error: true, value: expect.stringContaining(`photo ${id} is not a photo of hers that can be shown`) });
  });

  it("a retried turn whose photo is out runs on her words alone — and that call is rebuilt from its rows to the letter once the photo is back", async () => {
    const down = () => apiError(500, "api_error", "made up");
    stubModel([down(), down(), down()]);
    const failed = await send("made-up words sent with a photo", picture());
    const [id] = failed.photoIds;
    expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);
    expect((await thread()).find((m) => m.fixed_id === "err.chat" && m.turn === failed.turn)!.retry).toBe(failed.turn);
    const stub = stubModel([say("A made-up reply to her words.")]);
    const { turn } = await (await post(`${ME}api/turn/${failed.turn}/retry`, {})).json<{ turn: string }>();
    await turns().idle();
    expect(shows(stub.sent[0]!, id!)).toBe(false);
    const asked = (stub.sent[0]!.body.messages[0].content as { text?: string }[]).at(-1)!.text;
    expect(asked).toMatch(/^Her new messages, to answer now:\n[^\n]*made-up words sent with a photo$/); // no mark in the photo's place
    expect(stub.sent[0]!.text).not.toContain(id);
    expect(await rows("SELECT status FROM turn WHERE id = ?", turn)).toEqual([{ status: "fait" }]);
    await move(id!, "back");
    const [r] = await rows<Record<string, any>>("SELECT * FROM model_call WHERE turn_id = ?", turn);
    const rebuilt = JSON.stringify(buildRequest(await data.requestParts(env, {
      turnId: r!.turn_id, run: r!.run, n: r!.n, systemSha: r!.system_sha256, settingsSha: r!.settings_sha256, contextSha: r!.context_sha256,
      messageIds: JSON.parse(r!.message_ids), photoIds: JSON.parse(r!.photo_ids), toolResults: JSON.parse(r!.tool_results),
    })));
    expect(rebuilt).toBe(stub.sent[0]!.text);
    expect(await sha256Hex(rebuilt)).toBe(r!.request_sha256);
  });

  it("a failed turn that held that photo and no word: « Réessayer » goes, a forced retry opens no turn and calls nothing; put back, the button is there again", async () => {
    const down = () => apiError(500, "api_error", "made up");
    stubModel([down(), down(), down()]);
    const failed = await send("", picture());
    const [id] = failed.photoIds;
    const button = async () => (await thread()).find((m) => m.fixed_id === "err.chat" && m.turn === failed.turn)!.retry;
    expect(await button()).toBe(failed.turn);
    await move(id!, "out");
    expect(await button()).toBeNull();
    stubModel([]);
    const forced = await post(`${ME}api/turn/${failed.turn}/retry`, {});
    expect([forced.status, await forced.json()]).toEqual([409, { turn: null }]);
    await turns().idle();
    expect(await rows("SELECT 1 FROM turn WHERE retry_of = ?", failed.turn)).toEqual([]);
    await move(id!, "back");
    expect(await button()).toBe(failed.turn);
  });

  it("taken out while her agent reads it: 409 « busy » and no event; once the turn has ended, it is done", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    stubModel([{ ...say("A made-up late reply."), wait: gate }]);
    const [messageId, id] = [newId(), newId()];
    await putPhoto(id, messageId, picture());
    await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [id] });
    expect(await moved(id, "out")).toEqual([409, { busy: true }]);
    expect(await events(id)).toEqual([]);
    release();
    await turns().idle();
    expect(await moved(id, "out")).toEqual([200, { tapped: "done" }]);
  });
});

describe("a photo a recipe holds", () => {
  it("is the recipe's first: refused while its latest or its published version holds it, taken out after; an older version brought back is drawn without it", async () => {
    stubModel([say("A made-up reply.")]);
    const bytes = picture();
    const { messageId, photoIds: [id] } = await send("made-up words with a photo", bytes);
    const saves = async (input: Record<string, unknown>) => {
      const stub = stubModel([{ body: message([saveDraft("toolu_hold", input)], "tool_use") }, say("A made-up reply.")]);
      await send("made-up words about a recipe");
      return toolResult(stub.sent[1]!).value.id as string;
    };
    const recipe = await saves({ title: "Made-up tarte with a photo", photos: [{ id, kind: "plat" }] });
    expect((await hers(messageId)).held).toEqual([id]);
    expect(await moved(id!, "out")).toEqual([409, { held: true }]); // its latest version, a draft
    await publish(recipe);
    const site = async (photo: string) => { const all: number[] = []; for (const path of [`/photo/${photo}.jpg`, `/photo/${photo}-720.jpg`, `/photo/${photo}-1200.jpg`]) all.push((await anon(path)).status); return all; };
    expect(await site(id!)).toEqual([200, 200, 200]);
    await saves({ recipe_id: recipe, photos: [] });
    expect(await moved(id!, "out")).toEqual([409, { held: true }]); // its published version still
    expect(await events(id!)).toEqual([]);
    await publish(recipe);
    expect((await hers(messageId)).held).toEqual([]);
    expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);

    // The version that named it, on her site again — as a restore does it, a new version with its body: the page is
    // whole, the photo is nowhere.
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO recipe_version (recipe_id, n, body, made_by) SELECT recipe_id, (SELECT latest_version + 1 FROM recipe WHERE id = ?1), body, 'restore'
        FROM recipe_version WHERE recipe_id = ?1 AND n = 1`).bind(recipe),
      env.DB.prepare("UPDATE recipe SET latest_version = latest_version + 1, published_version = latest_version + 1 WHERE id = ?").bind(recipe),
    ]);
    expect(await site(id!)).toEqual([404, 404, 404]);
    const page = await (await anon(`/recette/${recipe}`)).text();
    expect(page).toContain("Made-up tarte with a photo");
    expect(page).not.toContain(id);
    const { cards } = await (await call(`${ME}api/thread`)).json<{ cards: { recipe: string; photos: unknown[] }[] }>();
    expect(cards.filter((c) => c.recipe === recipe).flatMap((c) => c.photos)).toEqual([]);
    // « Remettre » would put it on her site with no « Publier »: refused, by her page and by his command.
    expect((await hers(messageId)).resend).toEqual([id]);
    expect(await moved(id!, "back")).toEqual([409, { resend: true }]);
    const his = await anon(`${O}photo/${id}/back`, { method: "POST" });
    expect([his.status, await his.json()]).toEqual([409, { resend: true }]);
    expect((await events(id!)).map(([kind]) => kind)).toEqual(["photo retirée"]);
    expect(await site(id!)).toEqual([404, 404, 404]);
    // The same photo sent again is a new one: in her chat, not on her site.
    stubModel([say("A made-up reply.")]);
    const again = await send("the same made-up photo, sent again", bytes);
    expect((await hers(again.messageId)).photos).toEqual(again.photoIds);
    for (const p of [id, again.photoIds[0]]) expect(await site(p!)).toEqual([404, 404, 404]);
  });

  it("an older version brought back that names it: the recipe is corrected and saved, without the photo, whether the save gives its photos or not; never refused (v2.201)", async () => {
    for (const [published, given] of [[false, false], [false, true], [true, false], [true, true]] as const) {
      stubModel([say("A made-up reply.")]);
      const { photoIds: [id] } = await send("made-up words with a photo", picture());
      const saves = async (input: Record<string, unknown>) => {
        const stub = stubModel([{ body: message([saveDraft("toolu_back", input)], "tool_use") }, say("A made-up reply.")]);
        await send("made-up words about a recipe");
        return toolResult(stub.sent[1]!);
      };
      const recipe = (await saves({ title: "Made-up clafoutis", photos: [{ id, kind: "plat" }] })).value.id as string;
      if (published) await publish(recipe);
      await saves({ recipe_id: recipe, photos: [] });
      if (published) await publish(recipe);
      expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);
      const ask = stubModel([{ body: message([{ type: "tool_use", id: "toolu_restore", name: "prepare_restore", input: { recipe_id: recipe, version: 1 } }], "tool_use") }, say("A made-up reply.")]);
      await send("made-up words to have it as it was");
      if (!published) expect((toolResult(ask.sent[1]!).value.now as { photos: number }).photos).toBe(0); // the reply never says it is back with a photo no card shows
      const card = toolResult(ask.sent[1]!).value.card as string; // a recipe never published is brought back at once, with no card
      expect(!!card).toBe(published);
      if (published) expect((await post(`${ME}api/card/${card}/restore`, {})).status).toBe(200);
      const latest = async () => (await rows<{ n: number; body: string }>("SELECT v.n, v.body FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version WHERE r.id = ?", recipe))[0]!;
      const was = await latest();
      expect(JSON.parse(was.body).photos).toEqual([{ id, kind: "plat" }]);
      const saved = await saves({ recipe_id: recipe, serves: "6", ...(given ? { photos: [{ id, kind: "plat" }] } : {}) });
      expect([saved.is_error ?? false, JSON.stringify(saved.value).includes(id!)]).toEqual([false, false]);
      const now = await latest();
      expect([now.n, JSON.parse(now.body).serves, JSON.parse(now.body).photos]).toEqual([was.n + 1, "6", []]);
    }
  });

  it("not once the recipe is withdrawn, or a draft is set aside: out it goes, and the recipe brought back is drawn without it (v2.131)", async () => {
    for (const published of [true, false]) {
      stubModel([say("A made-up reply.")]);
      const { messageId, photoIds: [id] } = await send("made-up words with a photo", picture());
      const stub = stubModel([{ body: message([saveDraft("toolu_aside", { title: `Made-up recipe, ${published}`, photos: [{ id, kind: "plat" }] })], "tool_use") }, say("A made-up reply.")]);
      await send("made-up words about a recipe");
      const recipe = toolResult(stub.sent[1]!).value.id as string;
      if (published) await publish(recipe);
      expect(await moved(id!, "out")).toEqual([409, { held: true }]);
      const state = (s: string) => env.DB.prepare("UPDATE recipe SET state = ? WHERE id = ?").bind(s, recipe).run();
      await state("retirée");
      expect((await hers(messageId)).held).toEqual([]);
      expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);
      await state(published ? "publiée" : "brouillon");
      expect((await anon(`/photo/${id}.jpg`)).status).toBe(404);
      const { cards } = await (await call(`${ME}api/thread`)).json<{ cards: { recipe: string; photos: unknown[] }[] }>();
      expect(cards.filter((c) => c.recipe === recipe).flatMap((c) => c.photos)).toEqual([]);
      if (published) expect(await (await anon(`/recette/${recipe}`)).text()).not.toContain(id);
    }
  });

  it("a recipe row nobody can read empties nothing: her thread is whole, and her next turn is answered", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES ('made-up-unreadable', 'brouillon', 1)"),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES ('made-up-unreadable', 1, 'not JSON at all', 'tool')"),
    ]);
    const stub = stubModel([say("A made-up reply."), say("A made-up second reply.")]);
    const { messageId, photoIds: [id] } = await send("made-up words with a photo", picture());
    expect((await hers(messageId)).photos).toEqual([id]);
    await send("made-up words after it");
    expect(shows(stub.sent[1]!, id!)).toBe(true);
  });
});

describe("a photo whose file is not there", () => {
  it("is not carried into her next turn, which is answered; and « Remettre » is refused, nothing written", async () => {
    const stub = stubModel([say("A made-up reply."), say("A made-up second reply.")]);
    const bytes = picture();
    const { photoIds: [id] } = await send("made-up words with a photo", bytes);
    await env.FILES.delete(`photos/${await sha256Hex(bytes)}.jpg`); // the test's own made-up file
    const { turn } = await send("made-up words after it");
    expect(shows(stub.sent[1]!, id!)).toBe(false);
    expect(await rows("SELECT status FROM turn WHERE id = ?", turn)).toEqual([{ status: "fait" }]);
    expect(await moved(id!, "out")).toEqual([200, { tapped: "done" }]);
    expect(await moved(id!, "back")).toEqual([409, { resend: true }]);
    expect((await events(id!)).map(([kind]) => kind)).toEqual(["photo retirée"]);
  });
});

describe("the nightly export", () => {
  it("does not list the file of a photo that is out, keeps its row and its events, and lists it again once back; a file another sending still shows stays listed", async () => {
    stubModel([say("A made-up reply."), say("A made-up reply."), say("A made-up reply.")]);
    const [mine, shared] = [picture(), picture()];
    const { photoIds: [id] } = await send("made-up words", mine);
    const { photoIds: [first] } = await send("the same made-up picture", shared);
    const { photoIds: [second] } = await send("the same made-up picture, sent again", shared);
    const key = `photos/${await sha256Hex(mine)}.jpg`, twice = `photos/${await sha256Hex(shared)}.jpg`;
    await move(id!, "out");
    await move(first!, "out");
    // A recipe whose only version names it, as an older version brought back would: its file for him names no photo.
    const recipe = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(recipe),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(recipe, JSON.stringify({ title: "Made-up", photos: [{ id, kind: "plat" }] })),
    ]);
    const out = (await nightlyExport(env, new Date("2027-01-01T02:00:00.000Z")))!;
    expect(out.photos.map((p) => p.key)).not.toContain(key);
    expect(out.photos.filter((p) => p.key === twice).map((p) => p.id)).toEqual([second]);
    const file = async (path: string) => (await env.FILES.get(`exports/2027-01-01/${path}`))!.text();
    expect(await file("tables/photo.0001.jsonl")).toContain(id);
    expect(await file("tables/event.0001.jsonl")).toContain(JSON.stringify(JSON.stringify({ photo: id, from: "thread" })));
    const md = await file(`recettes/${recipe}.md`);
    expect(md).toContain("# Made-up");
    expect(md).not.toMatch(new RegExp(`Photos|${id}|${key}`));

    await move(id!, "back");
    await move(second!, "out"); // now both sendings of that picture are out
    const back = (await nightlyExport(env, new Date("2027-01-02T02:00:00.000Z")))!;
    expect(back.photos.map((p) => p.key)).toContain(key);
    expect(back.photos.map((p) => p.key)).not.toContain(twice);
  });

  it("a night with a photo out, replayed into an empty database and bucket: the photo is out there too, at both addresses; « Remettre » says to send it again, its file not being in that night (v2.201)", async () => {
    stubModel([say("A made-up reply."), say("A made-up reply.")]);
    const one = await send("made-up words, the photo to take out", picture()), other = await send("made-up words, the photo that stays", picture());
    const [out, stays] = [one.photoIds[0]!, other.photoIds[0]!];
    await move(out, "out");
    const night = (await nightlyExport(env, new Date("2027-01-03T02:00:00.000Z")))!;
    // As restore.sh does it: the schema, each row as it stands, then the photos the manifest lists and no other.
    await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS);
    for (const part of night.files.filter((f) => f.path.startsWith("tables/") && !f.path.startsWith("tables/schema_version."))) {
      const table = part.path.slice("tables/".length).split(".")[0]!;
      for (const line of (await (await env.FILES.get(`exports/2027-01-03/${part.path}`))!.text()).split("\n").filter(Boolean)) {
        const row = JSON.parse(line) as Record<string, unknown>, columns = Object.keys(row);
        await env.BACKUP_DB.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
      }
    }
    for (const p of night.photos) {
      const stored = await env.FILES.get(p.key);
      if (stored) await env.BACKUP_FILES.put(p.key, await stored.arrayBuffer()); // (one test above has taken a made-up file away)
    }
    const backup = { ...env, DB: env.BACKUP_DB, FILES: env.BACKUP_FILES } as Env;
    const counted = async (table: string) => [env.DB, env.BACKUP_DB].map((db) => db.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n"));
    for (const table of ["message", "photo", "recipe", "recipe_version"]) { const [here, there] = await Promise.all(await counted(table)); expect(there, table).toBe(here); }
    const back = await data.thread(backup);
    expect(back.find((m) => m.id === one.messageId)).toMatchObject({ photos: [], out: [out] });
    expect(back.find((m) => m.id === other.messageId)).toMatchObject({ photos: [stays], out: [] });
    const at = async (id: string) => { const all: number[] = []; for (const path of both(id)) all.push((await call(path, {}, backup)).status); return all; };
    expect([await at(out), await at(stays)]).toEqual([[404, 404], [200, 200]]);
    expect(await data.movePhoto(backup, out, false, "elle")).toBe("resend");
  });
});

describe("by his command, under his key", () => {
  it("the same event, his name on it; the list says which photo is which and no word of hers; a wrong key or a read moves nothing", async () => {
    stubModel([say("A made-up reply.")]);
    const { messageId, photoIds: [id] } = await send("made-up words that no list repeats", picture());
    const his = async (path: string) => { const r = await anon(path, { method: "POST" }); return [r.status, r.status === 404 ? null : await r.json()]; };
    expect(await his(`/o/${"x".repeat(43)}/photo/${id}/out`)).toEqual([404, null]);
    expect(await his(`${O}photo/${id}/delete`)).toEqual([404, null]);
    expect(await his(`${O}photo/${newId()}/out`)).toEqual([404, null]);
    expect((await anon(`${O}photo/${id}/out`)).status).toBe(404);
    expect(await events(id!)).toEqual([]);
    const listed = async () => {
      const text = await (await anon(`${O}photos`)).text();
      expect(text).not.toContain("made-up words");
      return (JSON.parse(text) as { photos: { id: string }[] }).photos.find((p) => p.id === id);
    };
    expect(await listed()).toMatchObject({ id, out: 0, held: 0, original: 0 });
    expect(await his(`${O}photo/${id}/out`)).toEqual([200, { tapped: "done" }]);
    expect(await his(`${O}photo/${id}/out`)).toEqual([200, { tapped: "again" }]);
    expect(await listed()).toMatchObject({ out: 1 });
    expect((await hers(messageId)).out).toEqual([id]);
    expect(await events(id!)).toEqual([["photo retirée", "lui", { photo: id, from: "thread" }]]);
    expect(await moved(id!, "back")).toEqual([200, { tapped: "done" }]); // what he took out, she can put back
  });

  it("an original her page could not redraw can be taken out too: its grey frame goes", async () => {
    stubModel([say("A made-up reply.")]);
    const [messageId, id] = [newId(), newId()];
    await putPhoto(id, messageId, new TextEncoder().encode("made-up bytes, no image"), "original", "image/heic");
    await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [id] });
    await turns().idle();
    expect((await hers(messageId)).unreadable).toBe(1);
    expect((await anon(`${O}photo/${id}/out`, { method: "POST" })).status).toBe(200);
    expect(await hers(messageId)).toMatchObject({ unreadable: 0, out: [id] });
  });
});

describe("the words", () => {
  it("are the rulings' four", () => {
    expect([WORDS["photo.out"], WORDS["photo.gone"], WORDS["photo.back"], WORDS["photo.again"]])
      .toEqual(["Retirer cette photo", "Photo retirée.", "Remettre", "Pour remettre cette photo, envoie-la à nouveau."]);
  });
});
