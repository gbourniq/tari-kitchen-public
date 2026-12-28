// The small copies of the photos (design/decisions.md): made once by the Images binding, stored beside
// the large one, served behind the large one's own check at every read; the large one in its place when it cannot be
// made; which address each page draws; and what must not know they exist — the export, the request to the model.
// The binding is a stand-in that counts what it is asked, but in the last test but one, which uses the local one of
// the Workers runtime. Every photo, recipe and word here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as data from "../src/data";
import { AS_BUILT } from "../src/dress";
import { nightlyExport } from "../src/export";
import { homePage, recipePage } from "../src/readers";
import { newId, sha256Hex } from "../src/ids";
import { cleanJpeg } from "../src/jpeg";
import { readBody } from "../src/recipes";
import { buildRequest } from "../src/request";
import { smallKey } from "../src/small";
import { EXIF, JFIF, ME, addHerKey, call, fakeJpeg, post, publish, putPhoto, rows, send, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";
import { HIS_KEY, addHisKey } from "./wish-helpers";

beforeAll(async () => {
  await addHerKey();
  await addHisKey();
});

const DAY = "private, max-age=86400";
const YEAR = "private, max-age=31536000, immutable";
const ASK_AGAIN = "private, no-cache";
const SMALL_ONE = fakeJpeg(720, 540, [JFIF]);

type Asked = { bytes: number; transform?: unknown; output?: unknown };
/** The Images binding, stood in for: what it was asked, and the answer given — by default a made-up JPEG of 720 × 540. */
function images(answer: () => Uint8Array | Response | Promise<Uint8Array> = () => SMALL_ONE) {
  const asked: Asked[] = [];
  const IMAGES = {
    input(stream: ReadableStream<Uint8Array>) {
      const one: Asked = { bytes: 0 };
      asked.push(one);
      const chain = {
        transform(how: unknown) { one.transform = how; return chain; },
        async output(how: unknown) {
          one.output = how;
          one.bytes = (await new Response(stream).arrayBuffer()).byteLength;
          const given = await answer();
          return { response: () => (given instanceof Response ? given : new Response(given, { headers: { "content-type": "image/jpeg" } })) };
        },
      };
      return chain;
    },
  };
  return { asked, env: { ...env, IMAGES } as unknown as Env };
}
const refusing = (why = "a made-up refusal") => images(() => { throw new Error(why); });

/** An hour later, for the one event an hour: the table is append-only, so it is the question that moves. */
function anHourLater(e: Env): Env {
  const DB = new Proxy(env.DB, {
    get(target, prop) {
      if (prop === "prepare") return (sql: string) => target.prepare(sql.includes("'petite photo'") ? sql.replace("'-1 hour'", "'+1 hour'") : sql);
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { ...e, DB } as Env;
}

let wide = 1000; // a width of its own for each photo: the same bytes twice are one stored object
const made = (height = 750) => fakeJpeg(wide++, height, [JFIF]);
/** A photo in her chat, in no recipe. */
async function herPhoto(bytes = made()) {
  const id = newId();
  expect((await putPhoto(id, newId(), bytes)).status).toBe(200);
  return { id, bytes, key: smallKey(await sha256Hex(bytes)) };
}
const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
/** A made-up recipe holding one photo, published by her tap unless told otherwise. */
async function readersPhoto(bytes = made(), published = true) {
  const [messageId, id] = [newId(), newId()];
  expect((await putPhoto(id, messageId, bytes)).status).toBe(200);
  const stub = stubModel([ask(saveDraft("toolu_s", { title: `Made-up dish ${id}`, photos: [{ id, kind: "plat" }] })), say("Made up.")]);
  await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [id] });
  await turns().idle();
  const recipe = toolResult(stub.sent[1]!).value.id as string;
  if (published) await publish(recipe);
  return { id, recipe, bytes, key: smallKey(await sha256Hex(bytes)) };
}
const readers = (id: string) => `/photo/${id}-720.jpg`;
const hers = (id: string) => `${ME}photo/${id}/720`;
const bytesOf = async (res: Response) => new Uint8Array(await res.arrayBuffer());
const smalls = async () => (await env.FILES.list({ prefix: "small/" })).objects.map((o) => o.key);
const told = async () => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'petite photo' ORDER BY id")).map((r) => JSON.parse(r.data) as { cause: string; photo: string });
const alerts = async () => (await rows("SELECT 1 FROM event WHERE kind = 'alerte'")).length;

describe("a small copy is made once and served from the bucket ever after", () => {
  it("asked twice, made once: 720 px at most, never enlarged, a JPEG at quality 80, from the large one's bytes; stored under the large one's hash; kept a day by the readers' phone", async () => {
    const p = await readersPhoto(), site = images();
    const first = await call(readers(p.id), {}, site.env);
    expect([first.status, first.headers.get("content-type"), first.headers.get("cache-control")]).toEqual([200, "image/jpeg", DAY]);
    expect(await bytesOf(first)).toEqual(SMALL_ONE);
    expect(p.key).toBe(`small/${await sha256Hex(p.bytes)}-720.jpg`);
    expect(await bytesOf(new Response((await env.FILES.get(p.key))!.body))).toEqual(SMALL_ONE);
    const second = await call(readers(p.id), {}, site.env);
    expect([second.status, second.headers.get("cache-control"), await bytesOf(second)]).toEqual([200, DAY, SMALL_ONE]);
    expect(site.asked).toEqual([{ bytes: p.bytes.byteLength, transform: { width: 720, height: 720, fit: "scale-down" }, output: { format: "image/jpeg", quality: 80 } }]);
  });

  it("her thread's and the readers' are one copy: made at the first ask of either; hers kept a year", async () => {
    const p = await readersPhoto(), site = images();
    const res = await call(hers(p.id), {}, site.env);
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, "image/jpeg", YEAR, SMALL_ONE]);
    expect((await call(readers(p.id), {}, site.env)).status).toBe(200);
    expect(site.asked).toHaveLength(1);
  });

  it("asked by ten at once: ten times the small one, one object, no error, nothing told", async () => {
    const p = await readersPhoto(), site = images(), before = await told();
    const all = await Promise.all(Array.from({ length: 10 }, () => call(readers(p.id), {}, site.env)));
    for (const res of all) expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, DAY, SMALL_ONE]);
    expect((await smalls()).filter((k) => k === p.key)).toHaveLength(1);
    expect(await told()).toEqual(before);
    const asked = site.asked.length;
    await call(readers(p.id), {}, site.env);
    expect(site.asked).toHaveLength(asked); // and from then on, none
  });

  it("the second of two writes in error, the first one's there: served, no error, nothing told", async () => {
    const p = await readersPhoto(), before = await told();
    // The other reader's copy lands while this one is being made, and the bucket then fails this one's write.
    const site = images(async () => { await env.FILES.put(p.key, SMALL_ONE); return SMALL_ONE; });
    const FILES = new Proxy(env.FILES, {
      get(target, prop) {
        if (prop === "put") return () => { throw new Error("a made-up failure of the bucket"); };
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const res = await call(readers(p.id), {}, { ...site.env, FILES } as Env);
    expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, DAY, SMALL_ONE]);
    expect(await told()).toEqual(before);
  });

  it("a 304 when the phone holds it, and a part of it when a part is asked for — on both sites", async () => {
    const p = await readersPhoto(), site = images();
    for (const [path, kept] of [[readers(p.id), DAY], [hers(p.id), YEAR]] as const) {
      const etag = (await call(path, {}, site.env)).headers.get("etag")!;
      const again = await call(path, { headers: { "if-none-match": etag } }, site.env);
      expect([again.status, again.headers.get("cache-control"), (await bytesOf(again)).byteLength]).toEqual([304, kept, 0]);
      const part = await call(path, { headers: { range: "bytes=2-5" } }, site.env);
      expect([part.status, part.headers.get("content-range"), await bytesOf(part)]).toEqual([206, `bytes 2-5/${SMALL_ONE.byteLength}`, SMALL_ONE.slice(2, 6)]);
    }
    expect(site.asked).toHaveLength(1);
  });

  it("what the maker writes about the photo is taken out before it is stored, as at an upload", async () => {
    const p = await readersPhoto(), site = images(() => fakeJpeg(720, 540, [JFIF, EXIF]));
    expect(await bytesOf(await call(readers(p.id), {}, site.env))).toEqual(SMALL_ONE);
  });

  it("a photo of 720 px or less is its own small copy: nothing made, nothing stored, kept as long as any other", async () => {
    const p = await readersPhoto(fakeJpeg(540, 720, [JFIF])), site = images();
    for (const [path, kept] of [[readers(p.id), DAY], [hers(p.id), YEAR]] as const) {
      const res = await call(path, {}, site.env);
      expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, kept, p.bytes]);
    }
    expect(site.asked).toEqual([]);
    expect(await smalls()).not.toContain(p.key);
  });
});

describe("who may see it is asked again at every read", () => {
  it("withdrawn between two reads: 404 at both addresses, kept by nobody, though the copy is in the bucket; published again, there again", async () => {
    const p = await readersPhoto(), site = images();
    expect((await call(readers(p.id), {}, site.env)).status).toBe(200);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(p.recipe).run();
    for (const path of [readers(p.id), `/photo/${p.id}.jpg`]) {
      const res = await call(path, {}, site.env);
      expect([path, res.status, res.headers.get("cache-control")]).toEqual([path, 404, "no-store"]);
    }
    expect(await smalls()).toContain(p.key);
    await env.DB.prepare("UPDATE recipe SET state = 'publiée' WHERE id = ?").bind(p.recipe).run();
    expect((await call(readers(p.id), {}, site.env)).status).toBe(200);
    expect(site.asked).toHaveLength(1);
  });

  it("a draft's photo, one that does not exist, an address of another shape: 404, `no-store`, and nothing is made", async () => {
    const draft = await readersPhoto(made(), false), site = images();
    for (const path of [readers(draft.id), readers(newId()), `/photo/${draft.id}-721.jpg`, `/photo/${draft.id}-720-720.jpg`, `/photo/${draft.id}-720`, "/photo/-720.jpg"]) {
      const res = await call(path, {}, site.env);
      expect([path, res.status, res.headers.get("cache-control")]).toEqual([path, 404, "no-store"]);
    }
    for (const path of [hers(newId()), `${ME}photo/${draft.id}/721`, `${ME}photo/not-an-id/720`]) expect((await call(path, {}, site.env)).status, path).toBe(404);
    expect(site.asked).toEqual([]);
  });

  it("an original is never shrunk, and served at neither address", async () => {
    const id = newId(), site = images();
    expect((await putPhoto(id, newId(), new TextEncoder().encode("made-up bytes no page could redraw"), "original", "image/heic")).status).toBe(200);
    for (const path of [readers(id), hers(id)]) expect((await call(path, {}, site.env)).status, path).toBe(404);
    expect(site.asked).toEqual([]);
  });
});

describe("a small copy that cannot be made: the large one, never kept, and never a hole", () => {
  it("the service refuses: the large one with `no-cache` on both sites; one event with the cause and the photo, one an hour for the whole site, and no `alerte`; not tried again at each read", async () => {
    const p = await readersPhoto(), other = await readersPhoto(), site = refusing("9422: a made-up limit"), before = await told(), quiet = await alerts();
    for (const path of [readers(p.id), hers(p.id)]) {
      const res = await call(path, {}, site.env);
      expect([path, res.status, res.headers.get("content-type"), res.headers.get("cache-control"), await bytesOf(res)]).toEqual([path, 200, "image/jpeg", ASK_AGAIN, p.bytes]);
    }
    expect(site.asked).toHaveLength(1); // the second read did not ask again
    expect((await told()).slice(before.length)).toEqual([{ cause: "9422: a made-up limit", photo: p.id }]);
    const res = await call(readers(other.id), {}, site.env); // another photo, the same hour
    expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, ASK_AGAIN, other.bytes]);
    expect(await told()).toHaveLength(before.length + 1);
    expect(await alerts()).toBe(quiet);
    for (const key of [p.key, other.key]) expect(await smalls()).not.toContain(key);
  });

  // One test for each form a refusal may take: the binding's page does not say how an error arrives. An answer that never
  // comes is the last test of this file.
  const notThere = () => { const none = { ...env } as Partial<Env>; delete none.IMAGES; return none as Env; };
  const cutOff = () => new ReadableStream({ start(c) { c.enqueue(SMALL_ONE.slice(0, 40)); c.error(new Error("made up, cut on the way")); } });
  const forms: [string, () => Env, RegExp][] = [
    ["thrown, the month's limit", () => refusing("error 9422: a made-up limit").env, /9422/],
    ["thrown at once, before anything is read", () => ({ ...env, IMAGES: { input() { throw new Error("made up, at once"); } } }) as unknown as Env, /^made up, at once$/],
    ["thrown, with a very long message", () => refusing("x".repeat(5000)).env, /^x{200}$/],
    ["an answer in error that says the limit", () => images(() => new Response("error 9422: a made-up limit", { status: 429 })).env, /^answered 429: error 9422/],
    ["an answer in error that holds a picture", () => images(() => new Response(SMALL_ONE, { status: 500 })).env, /^answered 500/],
    ["an answer that is not a picture", () => images(() => new TextEncoder().encode("<html>made up</html>")).env, /^the answer is not a small JPEG$/],
    ["an empty answer", () => images(() => new Uint8Array()).env, /^an empty answer$/],
    ["a picture as large as before", () => images(() => fakeJpeg(1600, 1200, [JFIF])).env, /^the answer is not a small JPEG$/],
    ["a picture cut short, its end missing", () => images(() => SMALL_ONE.slice(0, -2)).env, /^the answer is not a small JPEG$/],
    ["a picture whose bytes stop on the way", () => images(() => new Response(cutOff())).env, /./],
    ["the binding is not there", notThere, /./],
  ];
  it.each(forms)("%s: the large one on both sites, never to be kept, nothing stored, the cause told", async (_, site, cause) => {
    const p = await readersPhoto(), e = anHourLater(site());
    for (const path of [readers(p.id), hers(p.id)]) {
      const res = await call(path, {}, e);
      expect([path, res.status, res.headers.get("content-type"), res.headers.get("cache-control"), await bytesOf(res)]).toEqual([path, 200, "image/jpeg", ASK_AGAIN, p.bytes]);
    }
    const last = (await told()).at(-1)!;
    expect(last.photo).toBe(p.id);
    expect(last.cause).toMatch(cause);
    expect(await smalls()).not.toContain(p.key);
    // The large one is as it was sent, whole.
    expect(await bytesOf(new Response((await env.FILES.get(`photos/${await sha256Hex(p.bytes)}.jpg`))!.body))).toEqual(p.bytes);
  });

  it("the event itself refused by the database: the photo is served all the same", async () => {
    const p = await readersPhoto(), site = refusing();
    const DB = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === "prepare") return (sql: string) => { if (sql.includes("'petite photo'")) throw new Error("a made-up failure of the database"); return target.prepare(sql); };
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const res = await call(readers(p.id), {}, { ...site.env, DB } as Env);
    expect([res.status, await bytesOf(res)]).toEqual([200, p.bytes]);
  });

  it("the copy made since — by another instance — is served at the next ask: a phone that got the large one is not told « unchanged »", async () => {
    const p = await readersPhoto(), site = refusing();
    const standIn = await call(readers(p.id), {}, site.env);
    expect(standIn.headers.get("cache-control")).toBe(ASK_AGAIN);
    await env.FILES.put(p.key, SMALL_ONE);
    const next = await call(readers(p.id), { headers: { "if-none-match": standIn.headers.get("etag")! } }, site.env);
    expect([next.status, next.headers.get("cache-control"), await bytesOf(next)]).toEqual([200, DAY, SMALL_ONE]);
  });

  it("the stand-in answers a 304 and a range too, still never to be kept", async () => {
    const p = await readersPhoto(), site = refusing();
    const etag = (await call(readers(p.id), {}, site.env)).headers.get("etag")!;
    const same = await call(readers(p.id), { headers: { "if-none-match": etag } }, site.env);
    expect([same.status, same.headers.get("cache-control")]).toEqual([304, ASK_AGAIN]);
    const part = await call(hers(p.id), { headers: { range: "bytes=0-1" } }, site.env);
    expect([part.status, part.headers.get("cache-control"), await bytesOf(part)]).toEqual([206, ASK_AGAIN, new Uint8Array([0xff, 0xd8])]);
  });
});

describe("the preview under his key makes nothing", () => {
  const under = (id: string, e: Env) => call(`/o/${HIS_KEY}/apercu/cuisine/photo/${id}/720`, {}, { ...e, TARI_ENV: "test" } as Env);
  it("the copy already made, else the large one; the binding never asked, nothing stored, no event; an unknown photo 404; nothing on live", async () => {
    const p = await herPhoto(), site = images();
    const events = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event"))[0]!.n;
    const [before, stored] = [await events(), await smalls()];
    const large = await under(p.id, site.env);
    expect([large.status, large.headers.get("cache-control"), await bytesOf(large)]).toEqual([200, "private, no-store", p.bytes]);
    expect([site.asked.length, await events(), await smalls()]).toEqual([0, before, stored]);
    expect((await call(hers(p.id), {}, site.env)).status).toBe(200);
    expect(await bytesOf(await under(p.id, site.env))).toEqual(SMALL_ONE);
    expect(site.asked).toHaveLength(1);
    expect((await under(newId(), site.env)).status).toBe(404);
    expect((await call(`/o/${HIS_KEY}/apercu/cuisine/photo/${p.id}/720`, {}, { ...site.env, TARI_ENV: "live" } as Env)).status).toBe(404);
  });
});

describe("the copy of 1,200 px, for a recipe's page on a phone (v2.170 A)", () => {
  const middle = (id: string) => `/photo/${id}-1200.jpg`;
  const MIDDLE_ONE = fakeJpeg(1200, 900, [JFIF]);

  it("made once, kept beside the small one under the large one's hash, a day in the readers' phone; the two do not take each other's place", async () => {
    const p = await readersPhoto(fakeJpeg(1600, 1201, [JFIF])), site = images(() => MIDDLE_ONE), small = images(), key = p.key.replace("-720", "-1200");
    for (let i = 0; i < 2; i++) {
      const res = await call(middle(p.id), {}, site.env);
      expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, "image/jpeg", DAY, MIDDLE_ONE]);
    }
    expect(site.asked).toEqual([{ bytes: p.bytes.byteLength, transform: { width: 1200, height: 1200, fit: "scale-down" }, output: { format: "image/jpeg", quality: 80 } }]);
    expect(await smalls()).toContain(key);
    expect(await smalls()).not.toContain(p.key);
    expect(await bytesOf(await call(readers(p.id), {}, small.env))).toEqual(SMALL_ONE);
    expect(await bytesOf(await call(middle(p.id), {}, small.env))).toEqual(MIDDLE_ONE);
    expect(small.asked).toHaveLength(1);
  });

  it("refused by the service: the large one, never to be kept, asked once; the small copy of the same photo is still made", async () => {
    const p = await readersPhoto(fakeJpeg(1600, 1202, [JFIF])), site = refusing();
    for (let i = 0; i < 2; i++) {
      const res = await call(middle(p.id), {}, site.env);
      expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, ASK_AGAIN, p.bytes]);
    }
    expect(site.asked).toHaveLength(1);
    expect(await bytesOf(await call(readers(p.id), {}, images().env))).toEqual(SMALL_ONE);
  });

  it("a photo of 1,200 px or less is its own; a draft's, a withdrawn recipe's and an unknown one: 404, `no-store`, nothing made; her kitchen has no such address", async () => {
    const own = await readersPhoto(fakeJpeg(1200, 901, [JFIF])), draft = await readersPhoto(made(), false), gone = await readersPhoto(), site = images(() => MIDDLE_ONE);
    const res = await call(middle(own.id), {}, site.env);
    expect([res.status, res.headers.get("cache-control"), await bytesOf(res)]).toEqual([200, DAY, own.bytes]);
    await env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(gone.recipe).run();
    for (const path of [middle(draft.id), middle(gone.id), middle(newId())]) {
      const no = await call(path, {}, site.env);
      expect([path, no.status, no.headers.get("cache-control")]).toEqual([path, 404, "no-store"]);
    }
    expect((await call(`${ME}photo/${own.id}/1200`, {}, site.env)).status).toBe(404);
    expect(site.asked).toEqual([]);
  });
});

describe("which photo each page draws", () => {
  type Book = Parameters<typeof homePage>[0];
  const book = (n: number, kind = "plat") => Array.from({ length: n }, (_, i) => ({ id: `made-up-${i}`, slug: `made-up-${i}`, body: { ...readBody({}), title: `Made-up row ${i}`, category: i % 2 ? "Plats" : "Desserts" }, fresh: false,
    photos: [{ id: String(i + 1).padStart(32, "0"), kind, width: 1600, height: 1200 }] })) as unknown as Book;
  const srcs = (page: string) => [...page.matchAll(/ src="\/photo\/([^"]+)"/g)].map((m) => m[1]!);
  const large = (page: string) => srcs(page).filter((s) => !s.endsWith("-720.jpg")).length;
  const AS = { signedIn: false };

  it("in lines: up to three recipes the large ones, drawn at their column's width; from the fourth the small ones alone", () => {
    for (const [n, want] of [[1, 1], [3, 3], [4, 0], [12, 0]] as const) {
      const page = homePage(book(n), AS);
      expect([n, srcs(page).length, large(page)]).toEqual([n, n, want]);
      expect(page).not.toContain("srcset");
    }
  });

  it("with a picture above, its rows are small even in a book of three, and that picture is the large one", () => {
    for (const n of [3, 12]) {
      const page = homePage(book(n), AS, { ...AS_BUILT, coverRecipeId: "made-up-0" });
      const cover = page.slice(page.indexOf(`<figure class="cover">`), page.indexOf("</figure>"));
      expect(srcs(cover)).toEqual([`${"1".padStart(32, "0")}.jpg`]);
      expect([n, large(page)]).toEqual([n, 1]);
    }
    // The newest dish, drawn there by itself from the fourth recipe on: the large one too, its row small.
    const four = book(4), page = homePage(four, AS, AS_BUILT, { recipe: four[2]!, newest: true, older: [] });
    expect(srcs(page)[0]).toBe(`${"3".padStart(32, "0")}.jpg`);
    expect([srcs(page).length, large(page)]).toEqual([5, 1]);
  });

  it("a paper page is small in any book; the size written in the page is the one it had", () => {
    const page = homePage(book(2, "recette papier"), AS);
    expect([srcs(page).length, large(page)]).toEqual([2, 0]);
    expect(page).toContain(`alt="" width="54" height="72"`);
    expect(homePage(book(4), AS)).toContain(`alt="" width="72" height="72"`);
  });

  it("in photo tiles: the small one, and the large one named for the windows where a tile passes 240 px", () => {
    for (const n of [2, 5]) {
      const page = homePage(book(n), AS, { ...AS_BUILT, cardStyle: "photo" });
      const id = "1".padStart(32, "0");
      expect(large(page)).toBe(0);
      expect(page).toContain(`src="/photo/${id}-720.jpg" srcset="/photo/${id}-720.jpg 720w, /photo/${id}.jpg 2048w"`);
      expect(page.split("srcset=")).toHaveLength(n + 1);
    }
  });

  it("a recipe's own page (v2.170 A): each photo at 1,200 px on a phone and large in a wide window; under the first alone its small copy, in the photo's own fit", () => {
    const at = (n: number) => String(n).padStart(32, "0");
    for (const [kind, fit] of [["plat", "background-size: cover"], ["recette papier", "background-size: contain; background-origin: content-box"]] as const) for (const n of [1, 3]) {
      const r = { ...book(1, kind)[0]!, photos: Array.from({ length: n }, (_, i) => ({ id: at(i + 1), kind, width: 1600, height: 1200 })) } as unknown as Book[number];
      const page = recipePage(r, AS, AS_BUILT);
      expect(srcs(page)).toEqual(r.photos.map((p) => `${p.id}.jpg`)); // a browser that knows no srcset: the large one, as before
      for (const p of r.photos) expect(page).toContain(` src="/photo/${p.id}.jpg" srcset="/photo/${p.id}-1200.jpg 1200w, /photo/${p.id}.jpg 2048w" sizes="(max-width: 480px) 400px, 100vw"`);
      expect(page.split("-720.jpg")).toHaveLength(2);
      const first = page.slice(page.indexOf(' src="/photo/'), page.indexOf(">", page.indexOf(' src="/photo/')));
      expect(first).toContain(`style="background-image: url(/photo/${at(1)}-720.jpg); background-position: center; background-repeat: no-repeat; ${fit}"`);
    }
  });
});

describe("what must not know they exist", () => {
  it("the night's export: the photos' list is the same with a small copy in the bucket, and names none", async () => {
    const p = await readersPhoto(), site = images();
    const before = (await nightlyExport(env, new Date("2026-11-01T02:00:00.000Z")))!;
    expect((await call(readers(p.id), {}, site.env)).status).toBe(200);
    expect(await smalls()).toContain(p.key);
    const after = (await nightlyExport(env, new Date("2026-11-02T02:00:00.000Z")))!;
    expect(after.photos).toEqual(before.photos);
    expect(JSON.stringify(after)).not.toContain("small/");
    const same = (m: typeof after) => m.files.filter((f) => f.path.startsWith("recettes/") || f.path.startsWith("tables/photo."));
    expect(same(after)).toEqual(same(before)); // to the byte: each file's own hash
  });

  it("the request to the model: rebuilt after the small copy is made, it is the one that was sent, to the byte — the large photo in it", async () => {
    const bytes = made(), stub = stubModel([say("A made-up reply.")]), site = images();
    const { turn, photoIds } = await send("made-up words with a photo", bytes);
    expect((await call(hers(photoIds[0]!), {}, site.env)).status).toBe(200);
    expect(site.asked).toHaveLength(1);
    const [r] = await rows<Record<string, any>>("SELECT * FROM model_call WHERE turn_id = ?", turn);
    const rebuilt = JSON.stringify(buildRequest(await data.requestParts(env, {
      turnId: r!.turn_id, run: r!.run, n: r!.n, systemSha: r!.system_sha256, settingsSha: r!.settings_sha256, contextSha: r!.context_sha256,
      messageIds: JSON.parse(r!.message_ids), photoIds: JSON.parse(r!.photo_ids), toolResults: JSON.parse(r!.tool_results),
    })));
    expect(rebuilt).toBe(stub.sent[0]!.text);
    expect(rebuilt).toContain(btoa(String.fromCharCode(...bytes)));
    expect(rebuilt).not.toContain(btoa(String.fromCharCode(...SMALL_ONE)));
  });
});

/**
 * A plain grey JPEG a decoder can really open: one component, every quantiser 1, and two Huffman tables of a single code
 * of one bit — « no difference » and « end of block » — so that a scan of zeros is a whole grey picture.
 */
function greyJpeg(width: number, height: number): Uint8Array {
  const table = (cls: number) => [0xff, 0xc4, 0x00, 0x14, cls, 1, ...Array<number>(15).fill(0), 0x00];
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  return new Uint8Array([0xff, 0xd8, ...JFIF, 0xff, 0xdb, 0x00, 0x43, 0x00, ...Array<number>(64).fill(1),
    0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0, ...table(0x00), ...table(0x10),
    0xff, 0xda, 0x00, 0x08, 1, 1, 0x00, 0x00, 0x3f, 0x00, ...Array<number>(Math.ceil((blocks * 2) / 8)).fill(0), 0xff, 0xd9]);
}

describe("with the local Images binding of the Workers runtime (Cloudflare's offline, « low-fidelity » one)", () => {
  it("a lying photo and a standing one come back at 720 px on the long side, their shape kept, and are stored", async () => {
    for (const [w, h, small] of [[1600, 1200, [720, 540]], [1200, 1600, [540, 720]]] as const) {
      const p = await readersPhoto(greyJpeg(w, h));
      const res = await call(readers(p.id));
      expect([res.status, res.headers.get("cache-control")]).toEqual([200, DAY]);
      const read = cleanJpeg(await bytesOf(res));
      expect(read.ok && [read.width, read.height]).toEqual(small);
      expect(await smalls()).toContain(p.key);
    }
  });
});

// Last in this file on purpose: after it, this instance of the site makes no copy for ten minutes.
describe("an answer that never comes", () => {
  it("nothing at all, or a picture that never ends: the large one after five seconds and no longer; then no photo waits again for ten minutes, a copy already made is still served, and copies are made again after", async () => {
    const [silent, endless, next, before] = [await readersPhoto(), await readersPhoto(), await readersPhoto(), await readersPhoto()];
    expect((await call(readers(before.id), {}, images().env)).headers.get("cache-control")).toBe(DAY);
    const never = images(() => new Promise<Uint8Array>(() => {})), unending = images(() => new Response(new ReadableStream({ start(c) { c.enqueue(SMALL_ONE.slice(0, 40)); } })));
    const from = Date.now();
    const both = await Promise.all([call(readers(silent.id), {}, anHourLater(never.env)), call(hers(endless.id), {}, anHourLater(unending.env))]);
    expect(Date.now() - from).toBeLessThan(10_000);
    for (const [i, p] of [silent, endless].entries()) {
      expect([both[i]!.status, both[i]!.headers.get("cache-control"), await bytesOf(both[i]!)]).toEqual([200, ASK_AGAIN, p.bytes]);
      expect(await smalls()).not.toContain(p.key);
    }
    expect((await told()).slice(-2).map((t) => t.cause)).toEqual(["no answer in 5 s", "no answer in 5 s"]);
    // Another photo, the service still silent: it is not asked, so she does not wait.
    const asked = never.asked.length, res = await call(readers(next.id), {}, never.env);
    expect([res.status, res.headers.get("cache-control"), await bytesOf(res), never.asked.length]).toEqual([200, ASK_AGAIN, next.bytes, asked]);
    const kept = await call(readers(before.id), {}, never.env);
    expect([kept.headers.get("cache-control"), await bytesOf(kept)]).toEqual([DAY, SMALL_ONE]);
    // Eleven minutes later, the service well again: that photo, which never failed itself, has its copy.
    const later = Date.now() + 11 * 60_000, clock = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      const again = await call(readers(next.id), {}, images().env);
      expect([again.headers.get("cache-control"), await bytesOf(again)]).toEqual([DAY, SMALL_ONE]);
    } finally { clock.mockRestore(); }
  }, 20_000);
});
