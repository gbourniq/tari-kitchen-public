// The windows of the dishes as the site makes and keeps them (design/decisions.md to E): behind her
// « Publier » and behind a visit, one photo a visit; the points raw, else out of a PNG; which photos never; a failure is
// one event and no row; which row counts; and no page changed by any of it, to the byte. The calculation itself is
// test-node/window.test.ts's. The binding is a stand-in that counts what it is asked, but where the local one of the
// Workers runtime is named. Every recipe and word is made up; the photos are drawn here or an example's.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import KEPT from "../src/examples/pictures.json";
import { PICTURES } from "../src/examples/pictures";
import { newId, sha256Hex } from "../src/ids";
import worker from "../src/index";
import { smallKey } from "../src/small";
import { METHOD, findWindow } from "../src/window";
import { oneWindow, pointsOf, windowOf, windowsOfCard } from "../src/window-kept";
import { COOKIE, JFIF, ME, ORIGIN, addHerKey, anon, call, fakeJpeg, post, rows, undressed } from "./helpers";

beforeAll(addHerKey);

// --- made-up points: a round plate on a wooden table, 160 × 120, and the same as a PNG of the plainest kind

const [W, H] = [160, 120];
const RGB = Uint8Array.from({ length: W * H * 3 }, (_, i) => {
  const p = Math.floor(i / 3), d = Math.hypot((p % W) + 0.5 - 90, Math.floor(p / W) + 0.5 - 58);
  return (d < 29 ? [170, 70, 30] : d < 42 ? [250, 250, 248] : [120, 84, 52])[i % 3]!;
});
const PLATE = findWindow(RGB, W, H);
async function png(rgb: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const lines = new Uint8Array((width * 3 + 1) * height), word = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  for (let y = 0; y < height; y++) lines.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const folded = new Uint8Array(await new Response(new Blob([lines]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const part = (name: string, data: ArrayLike<number>) => [...word(data.length), ...new TextEncoder().encode(name), ...Array.from(data), 0, 0, 0, 0]; // its check sum is not read
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...part("IHDR", [...word(width), ...word(height), 8, 2, 0, 0, 0]), ...part("IDAT", folded), ...part("IEND", [])]);
}

type Answer = Uint8Array | Response | Promise<Uint8Array>;
/** The Images binding, stood in for: what it was asked, and its answer for each format. */
function images(raw: () => Answer = () => RGB, asPng: () => Answer = () => png(RGB, W, H)) {
  const asked: { bytes: number; how?: unknown; format?: string }[] = [];
  const IMAGES = { input(stream: ReadableStream<Uint8Array>) {
    const one: (typeof asked)[number] = { bytes: 0 };
    asked.push(one);
    const chain = {
      transform(how: unknown) { one.how = how; return chain; },
      async output({ format }: { format: string }) {
        one.format = format;
        one.bytes = (await new Response(stream).arrayBuffer()).byteLength;
        const given = await (format === "rgb" ? raw() : asPng());
        return { response: () => (given instanceof Response ? given : new Response(given as Uint8Array<ArrayBuffer>)) };
      },
    };
    return chain;
  } };
  return { asked, env: { ...env, IMAGES } as unknown as Env };
}
const refuse = (why: string) => () => { throw new Error(why); };
const refusing = (why = "a made-up refusal") => images(refuse(why), refuse(why));

/** The site with a database that is changed or that fails where a statement names something. */
function dbWith(e: Env, change: (sql: string) => string): Env {
  const DB = new Proxy(env.DB, { get(target, prop) {
    if (prop === "prepare") return (sql: string) => target.prepare(change(sql));
    const value = Reflect.get(target, prop) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  } });
  return { ...e, DB } as Env;
}
/** An hour later, for the one event an hour: the table is append-only, so it is the question that moves. */
const anHourLater = (e: Env) => dbWith(e, (sql) => (sql.includes("'fenêtre'") ? sql.replace("'-1 hour'", "'+1 hour'") : sql));

let wide = 1000; // a width of its own for each photo: the same bytes twice are one stored object
async function stored(bytes: Uint8Array = fakeJpeg(wide += 4, wide * 3 / 4, [JFIF]), width = 1000) {
  const id = newId(), sha = await sha256Hex(bytes);
  await env.FILES.put(`photos/${sha}.jpg`, bytes);
  await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height) VALUES (?, ?, ?, 'image/jpeg', ?, 750)").bind(id, sha, bytes.byteLength, width).run();
  return { id, sha, bytes };
}
type Stored = Awaited<ReturnType<typeof stored>>;
/** A made-up recipe, a draft with its card open, or already on the site. */
async function recipe(photos: { photo: Stored; kind?: string | null }[], state: "brouillon" | "publiée" = "brouillon") {
  const [id, card] = [newId(), newId()], online = state === "publiée";
  const body = { title: `Made-up dish ${id}`, category: "Plats", ingredients: [{ text: "1 made-up thing" }], steps: ["A made-up step."], photos: photos.map((p) => ({ id: p.photo.id, kind: p.kind === undefined ? "plat" : p.kind })) };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES (?, ?, ?, 1, ?, ?)").bind(id, state, online ? 1 : 0, online ? 1 : null, id),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify(body)),
    env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, ?)").bind(card, id, online ? "faite" : "ouverte"),
  ]);
  return { id, card };
}
const windows = (sha: string) => rows<Record<string, unknown>>("SELECT * FROM photo_window WHERE sha256 = ? ORDER BY id", sha);
const told = async () => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'fenêtre' ORDER BY id")).map((r) => JSON.parse(r.data) as { cause: string; photo: string });
const publish = (card: string, e: Env) => post(`${ME}api/card/${card}/publish`, {}, e);
const row = (sha: string, by: string, method: number | null, sure = 0) =>
  env.DB.prepare("INSERT INTO photo_window (sha256, method, sure, made_by) VALUES (?, ?, ?, ?)").bind(sha, method, sure, by).run();
/** Every photo left without a window by a test before this one is given one, so that the net has nothing but this test's. */
async function settled() {
  const left = await rows<{ sha256: string }>("SELECT DISTINCT sha256 FROM photo WHERE sha256 NOT IN (SELECT sha256 FROM photo_window)");
  for (const { sha256 } of left) await row(sha256, "méthode", METHOD);
}

describe("behind « Publier »", () => {
  it("each photo of a dish has one row: the points asked raw at 160 px, from the small copy when it is there, else from the large one; nothing else is stored", async () => {
    const [one, two] = [await stored(), await stored()], small = fakeJpeg(720, 540, [JFIF]), site = images();
    await env.FILES.put(smallKey(one.sha), small);
    const { card } = await recipe([{ photo: one }, { photo: two }]), before = (await env.FILES.list()).objects.length;
    const res = await publish(card, site.env);
    expect([res.status, await res.json()]).toEqual([200, { tapped: "done" }]);
    const how = { width: 160, height: 160, fit: "scale-down" };
    expect(site.asked).toEqual([{ bytes: small.byteLength, how, format: "rgb" }, { bytes: two.bytes.byteLength, how, format: "rgb" }]);
    if (!PLATE.sure) throw new Error(PLATE.why);
    const { window: at, crop, tone } = PLATE;
    for (const p of [one, two]) {
      expect(await windows(p.sha)).toEqual([{ id: expect.any(Number), sha256: p.sha, method: METHOD, sure: 1, ...at, crop_x: crop.x, crop_y: crop.y, crop_w: crop.w, crop_h: crop.h, tone, made_by: "méthode", at: expect.any(String) }]);
    }
    expect((await env.FILES.list()).objects).toHaveLength(before);
    await publish(card, site.env); // a second tap on the used button
    expect(site.asked).toHaveLength(2);
  });

  it("« not sure » is a row like another, its numbers empty: the photo is not worked out again", async () => {
    const p = await stored(), plain = images(() => new Uint8Array(W * H * 3).fill(120)), { card } = await recipe([{ photo: p }]);
    await publish(card, plain.env);
    expect(await windows(p.sha)).toEqual([expect.objectContaining({ sure: 0, x: null, r: null, crop_w: null, tone: null, made_by: "méthode" })]);
    await oneWindow(plain.env);
    expect(plain.asked).toHaveLength(1);
  });

  it("never a paper page, a photo without a kind, a draft's, one of her thread, nor another recipe's", async () => {
    await settled();
    const [paper, none, draft, thread, other] = [await stored(), await stored(), await stored(), await stored(), await stored()], site = images();
    await recipe([{ photo: draft }]);
    await recipe([{ photo: other }], "publiée");
    const { card } = await recipe([{ photo: paper, kind: "recette papier" }, { photo: none, kind: null }]);
    expect((await publish(card, site.env)).status).toBe(200);
    expect(site.asked).toEqual([]);
    for (let n = 0; n < 3; n++) await oneWindow(site.env); // the net takes the one that is on the site as a dish, and it alone
    expect(site.asked).toHaveLength(1);
    expect(await windows(other.sha)).toHaveLength(1);
    for (const p of [paper, none, draft, thread]) expect(await windows(p.sha)).toEqual([]);
  });

  it("taken off the site before its window is made, or while it is: nothing breaks, nothing told", async () => {
    const [a, b] = [await stored(), await stored()], before = await told();
    const off = (id: string) => env.DB.prepare("UPDATE recipe SET state = 'retirée' WHERE id = ?").bind(id).run();
    const one = await recipe([{ photo: a }], "publiée"), two = await recipe([{ photo: b }], "publiée");
    await off(one.id);
    const site = images();
    await windowsOfCard(site.env, one.card);
    expect(site.asked).toEqual([]);
    await windowsOfCard(images(async () => { await off(two.id); return RGB; }).env, two.card);
    expect(await windows(b.sha)).toHaveLength(1);
    expect(await told()).toEqual(before);
    await windowsOfCard(site.env, newId()); // a card that is not there
    await windowsOfCard(site.env, "'; made up");
    expect(site.asked).toEqual([]);
  });
});

describe("the points", () => {
  const photo = (w = 1600, h = 1200) => fakeJpeg(w, h, [JFIF]);
  it("raw when they are the size of the photo's copy, a point more or less on the short side; else a PNG is asked for and read", async () => {
    // The points are compared as one text: number by number, eight times over, they took this test past its 5 s on a busy computer.
    const said = (rgb: Uint8Array) => Array.from(rgb).join(), RIGHT = { rgb: said(RGB), width: W, height: H };
    const points = async (e: Env) => { const p = await pointsOf(e, photo()); return { ...p, rgb: said(p.rgb) }; };
    const raw = images();
    expect(await points(raw.env)).toEqual(RIGHT);
    expect(raw.asked.map((a) => a.format)).toEqual(["rgb"]);
    const line = new Uint8Array(W * 3), [less, much] = [RGB.slice(W * 3), new Uint8Array([...RGB, ...line, ...line])];
    expect(await pointsOf(images(() => less).env, photo())).toMatchObject({ width: W, height: H - 1 });
    for (const [what, answer] of [["an error", refuse("made up")], ["another size", () => much], ["not whole points", () => RGB.slice(1)], ["nothing", () => new Uint8Array()],
      ["with a fourth channel", () => new Uint8Array(W * H * 4)], ["a refusal", () => new Response("error 9520: made up", { status: 415 })], ["a JPEG", () => photo()]] as [string, () => Answer][]) {
      const site = images(answer);
      expect(await points(site.env), what).toEqual(RIGHT);
      expect(site.asked.map((a) => a.format), what).toEqual(["rgb", "image/png"]);
    }
  });

  it("a small photo is never enlarged, a very long one keeps a point of width", async () => {
    expect(await pointsOf(images(() => new Uint8Array(80 * 60 * 3)).env, photo(80, 60))).toMatchObject({ width: 80, height: 60 });
    expect(await pointsOf(images(() => new Uint8Array(160 * 3)).env, photo(1, 400))).toMatchObject({ width: 1, height: 160 });
  });

  it("a PNG of another photo's shape, or too large, is refused", async () => {
    const lying = await png(new Uint8Array(120 * 160 * 3), 120, 160), large = await png(new Uint8Array(200 * 150 * 3), 200, 150);
    await expect(pointsOf(images(refuse("no"), () => lying).env, photo())).rejects.toThrow("a copy of 120 × 160 for a photo of 1600 × 1200");
    await expect(pointsOf(images(refuse("no"), () => large).env, photo())).rejects.toThrow("a PNG of 200 × 150");
  });

  it.skip("the local binding of the Workers runtime: `rgb` is refused with a 415 and its PNG is read; an example's photo has, in its row, the window kept beside its picture, or nearly", async () => {
    const id = "tarte-tatin", bytes = new Uint8Array(PICTURES[id]!.page), kept = KEPT.find((k) => k.id === id)!.window;
    const raw = await env.IMAGES.input(new Blob([bytes]).stream()).transform({ width: 160, height: 160, fit: "scale-down" }).output({ format: "rgb" }).then((r) => r.response().status, (e: Error) => e.message);
    expect(String(raw)).toMatch(/415|not supported in local mode/);
    const p = await stored(bytes), { card } = await recipe([{ photo: p }]);
    await publish(card, env);
    const found = (await windows(p.sha))[0]!;
    expect(found).toMatchObject({ sure: 1, r: kept.window!.r });
    for (const k of ["x", "y", "w", "h"] as const) expect(Math.abs((found[k] as number) - kept.window![k]), k).toBeLessThan(0.05);
  });
});

describe("the net, behind a reader's page", () => {
  it("one photo a visit — the home, a recipe's page, a visitor or she — until none is left; then nothing is asked", async () => {
    await settled();
    const three = [await stored(), await stored(), await stored()], { id } = await recipe(three.map((photo) => ({ photo })), "publiée"), site = images();
    const had = async () => (await Promise.all(three.map((p) => windows(p.sha)))).map((w) => w.length);
    await anon("/", undefined, site.env);
    expect(await had()).toEqual([1, 0, 0]);
    await anon(`/recette/${id}`, undefined, site.env);
    expect(await had()).toEqual([1, 1, 0]);
    await anon("/", { headers: { cookie: COOKIE } }, site.env);
    await anon("/", undefined, site.env);
    expect(await had()).toEqual([1, 1, 1]);
    expect(site.asked).toHaveLength(3);
  });

  it("two visits at once: one row; the same picture under two ids: one row", async () => {
    await settled();
    const p = await stored(), twin = await stored(p.bytes), site = images();
    await recipe([{ photo: p }, { photo: twin }], "publiée");
    await Promise.all([anon("/", undefined, site.env), anon("/", undefined, site.env)]);
    await oneWindow(site.env);
    expect(await windows(p.sha)).toHaveLength(1);
  });

  it("a page is the same to the byte with no window, a sure one, one of his, or the service refusing: for a visitor and for her, the home and a recipe", async () => {
    await settled();
    const p = await stored(), { id } = await recipe([{ photo: p }], "publiée"), four = [];
    const pages = async (e: Env) => {
      const out: string[] = [];
      for (const path of ["/", `/recette/${id}`]) for (const init of [undefined, { headers: { cookie: COOKIE } }]) {
        const res = await anon(path, init, e);
        expect(res.status).toBe(200);
        out.push(`${JSON.stringify([...res.headers])}\n${await res.text()}`);
      }
      return out;
    };
    four.push(await pages(anHourLater(refusing().env)));
    expect(await windows(p.sha)).toEqual([]);
    await row(p.sha, "méthode", METHOD, 1);
    four.push(await pages(env));
    await row(p.sha, "lui", null);
    four.push(await pages(env));
    for (const page of four[0]!) expect(page).toContain(p.id);
    expect(four[1]).toEqual(four[0]);
    expect(four[2]).toEqual(four[0]);
  });
});

describe("behind her thread, where her chat wears the living dress (v2.178 E)", () => {
  it("one dish of an open card a read, the newest card first; never a paper page, a folded card's, nor one asked before it is answered; and on a copy that does not wear it, nothing", async () => {
    await settled();
    const [old, late, paper, folded] = [await stored(), await stored(), await stored(), await stored()], site = images(), dressed = site.env;
    const gone = await recipe([{ photo: folded }]);
    await env.DB.prepare("UPDATE card SET state = 'remplacée' WHERE id = ?").bind(gone.card).run();
    await recipe([{ photo: old }]);
    const { card } = await recipe([{ photo: paper, kind: "recette papier" }, { photo: late }]);
    const read = async (e: Env) => ((await (await call(`${ME}api/thread`, {}, e)).json()) as { cards: { id: string; photos: { id: string; frame?: string }[] }[] }).cards.find((c) => c.id === card)!.photos.find((p) => p.id === late.id)!;
    await read(undressed(site.env));
    expect(site.asked).toEqual([]);
    expect((await read(dressed)).frame).toContain("--w:1;--h:1;"); // whole: what is worked out behind this answer is for the next
    expect([(await windows(late.sha)).length, (await windows(old.sha)).length]).toEqual([1, 0]);
    expect((await read(dressed)).frame).not.toContain("--w:1;--h:1;");
    await read(dressed);
    expect([(await windows(old.sha)).length, site.asked.length]).toEqual([1, 2]);
    for (const p of [paper, folded]) expect(await windows(p.sha)).toEqual([]);
  });
});

describe("a failure: her tap and the pages as today, one event, no row", () => {
  it("the service refuses: the cause and the photo told, one an hour for the whole site; that photo left alone, another tried", async () => {
    await settled();
    const [p, other] = [await stored(), await stored()], before = (await told()).length, site = refusing("9422: a made-up limit"), { card } = await recipe([{ photo: p }, { photo: other }]);
    const res = await publish(card, anHourLater(site.env));
    expect([res.status, await res.json()]).toEqual([200, { tapped: "done" }]);
    expect((await told()).slice(before)[0]).toEqual({ cause: "9422: a made-up limit", photo: p.id });
    expect(site.asked).toHaveLength(4); // two photos, each asked raw then as a PNG
    const after = (await told()).length;
    const third = await stored(), again = refusing();
    await recipe([{ photo: third }], "publiée");
    for (let n = 0; n < 3; n++) expect((await anon("/", undefined, again.env)).status).toBe(200);
    expect(again.asked).toHaveLength(2); // the third alone, once
    expect(await told()).toHaveLength(after); // the same hour
    for (const q of [p, other, third]) expect(await windows(q.sha)).toEqual([]);
    // An hour later, the service well again: they have their rows.
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61 * 60_000), well = images();
    try { for (let n = 0; n < 3; n++) await oneWindow(well.env); } finally { clock.mockRestore(); }
    for (const q of [p, other, third]) expect(await windows(q.sha)).toHaveLength(1);
  });

  it("an answer of another kind, the photo gone from the bucket, no binding at all, the table refusing: the same", async () => {
    const none = () => { const e = { ...env } as Partial<Env>; delete e.IMAGES; return e as Env; }, page = new TextEncoder().encode("<html>made up, long enough to be taken for something else</html>");
    for (const [site, cause] of [[() => images(() => page, () => page).env, /^not a PNG$/], [none, /./], [() => images(() => RGB.slice(3), () => new Response("made up", { status: 500 })).env, /^answered 500: made up$/]] as const) {
      const p = await stored(), { card, id } = await recipe([{ photo: p }]), e = anHourLater(site());
      expect((await publish(card, e)).status).toBe(200);
      expect((await rows("SELECT state FROM recipe WHERE id = ?", id))[0]).toEqual({ state: "publiée" });
      expect((await told()).at(-1)).toMatchObject({ photo: p.id, cause: expect.stringMatching(cause) });
      expect(await windows(p.sha)).toEqual([]);
    }
    const gone = await stored(), { card } = await recipe([{ photo: gone }]);
    await env.FILES.delete(`photos/${gone.sha}.jpg`);
    expect((await publish(card, anHourLater(images().env))).status).toBe(200);
    expect((await told()).at(-1)).toEqual({ cause: "the photo is not in the bucket", photo: gone.id });
    // A database that does not know the table yet, as the site between a deploy and its migration: nothing but a line in the log.
    const said = vi.spyOn(console, "error").mockImplementation(() => {}), old = dbWith(images().env, (sql) => sql.replaceAll("photo_window", "no_such_table"));
    try {
      const last = await recipe([{ photo: await stored() }]);
      expect((await publish(last.card, old)).status).toBe(200);
      expect((await anon("/", undefined, old)).status).toBe(200);
      expect(said.mock.calls.map((c) => c[0])).toEqual(["fenêtre", "fenêtre"]);
    } finally { said.mockRestore(); }
  });
});

describe("the row that counts", () => {
  it("his, even before a newer one of the method; else the newest of this method; one of another method does not count, and the photo is worked out again", async () => {
    await settled();
    const p = await stored(), site = images();
    expect(await windowOf(env, p.sha)).toBeNull();
    await row(p.sha, "méthode", METHOD - 1, 1);
    expect(await windowOf(env, p.sha)).toBeNull();
    await recipe([{ photo: p }], "publiée");
    await oneWindow(site.env);
    expect(await windowOf(env, p.sha)).toMatchObject({ method: METHOD, sure: 1, made_by: "méthode" });
    await row(p.sha, "lui", null);
    await row(p.sha, "méthode", METHOD, 1);
    expect(await windowOf(env, p.sha)).toMatchObject({ sure: 0, made_by: "lui" });
    await row(p.sha, "lui", null, 1);
    expect(await windowOf(env, p.sha)).toMatchObject({ sure: 1, made_by: "lui" });
    await oneWindow(site.env);
    expect(site.asked).toHaveLength(1);
  });

  it("one of his alone: the photo is never worked out", async () => {
    await settled();
    const p = await stored(), site = images();
    await row(p.sha, "lui", null);
    const { card } = await recipe([{ photo: p }]);
    await publish(card, site.env);
    expect(site.asked).toEqual([]);
  });

  it("a row is never changed and never taken out", async () => {
    const p = await stored();
    await row(p.sha, "méthode", METHOD);
    await expect(env.DB.prepare("UPDATE photo_window SET sure = 1 WHERE sha256 = ?").bind(p.sha).run()).rejects.toThrow(/append_only/);
    await expect(env.DB.prepare("DELETE FROM photo_window WHERE sha256 = ?").bind(p.sha).run()).rejects.toThrow(/no_delete/);
  });
});

// Last in this file on purpose: after it, this instance works out no window for ten minutes.
describe("an answer that never comes", () => {
  it("her tap and a page are answered at once; five seconds later one event, asked once and not a second time as a PNG; then nothing is asked for ten minutes", async () => {
    await settled();
    const p = await stored(), { card } = await recipe([{ photo: p }]), never = images(() => new Promise<Uint8Array>(() => {})), e = anHourLater(never.env);
    const ctx = createExecutionContext(), from = Date.now();
    const res = await (worker as ExportedHandler<Env>).fetch!(new Request(`https://your-domain.example${ME}api/card/${card}/publish`, { method: "POST", headers: { cookie: COOKIE, origin: ORIGIN } }) as Request<unknown, IncomingRequestCfProperties>, e, ctx);
    expect([res.status, await res.json()]).toEqual([200, { tapped: "done" }]);
    expect(Date.now() - from).toBeLessThan(2_500);
    await waitOnExecutionContext(ctx);
    expect((await told()).at(-1)).toEqual({ cause: "no answer in 5 s", photo: p.id });
    expect(never.asked.map((a) => a.format)).toEqual(["rgb"]);
    const other = await stored(), next = await recipe([{ photo: other }]);
    await publish(next.card, never.env);
    expect((await call("/", undefined, never.env)).status).toBe(200);
    expect(never.asked).toHaveLength(1);
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    try { await oneWindow(images().env); } finally { clock.mockRestore(); }
    expect(await windows(other.sha)).toHaveLength(1);
  }, 20_000);
});
