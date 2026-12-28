// « Mes vidéos » (design/product.md): the list is empty for every copy, so nothing of it shows; with made-up
// films, her page, the row in « Menu » and the address that serves a film in pieces — hers alone, and only a print
// that is in the list. The player itself is e2e/videos.spec.ts's.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AGENT_PATH } from "../src/agent-words";
import { STAND_IN, standInOf } from "../src/demo/videos";
import { EXAMPLES } from "../src/examples/index";
import { sha256Hex } from "../src/ids";
import { FILMS, filmsForTests, filmsOf, type Film } from "../src/videos";
import { lengthOf } from "../src/videos-page";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, rows } from "./helpers";

const HERE = `${ME}videos`;
const DEMO = { ...env, TARI_ENV: "test", DEMO: "oui" } as unknown as Env;
const BYTES = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256);
const film = (sha256: string, title: string, day: string, more: Partial<Film> = {}): Film =>
  ({ title, sha256, bytes: 1000, seconds: 90, width: 720, height: 1280, day, picture: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer, words: ["Des mots inventés.", "Et d'autres <mots>."], ...more });
const row = `<a href="/cuisine/videos">${WORDS["videos.title"]}</a>`;
const list = (page: string) => /<ul class="rows-menu">.*?<\/ul>/.exec(page)?.[0] ?? "";
const titles = (page: string) => [...page.matchAll(/<h2 id="v-\d+">([^<]*)<\/h2>/g)].map((m) => m[1]!.replace(/ /g, " "));

let sha = "";
beforeAll(async () => {
  await addHerKey();
  sha = await sha256Hex(BYTES);
  await env.FILES.put(`videos/${sha}.mp4`, BYTES);
});
afterEach(() => filmsForTests([]));

describe("no film: nothing of it anywhere", () => {
  it("the list is empty, on live and on the demo, and the demo's stand-in can never be live's, its setting there or not", async () => {
    expect(FILMS).toEqual([]);
    expect([await filmsOf(env), await filmsOf(DEMO)]).toEqual([[], STAND_IN ? [STAND_IN] : []]);
    const made = film("aa".repeat(32), "Made up", "2026-12-26");
    expect(standInOf(DEMO, made)).toEqual([made]);
    for (const other of [env, { TARI_ENV: "live", DEMO: "oui" }, { TARI_ENV: "test" }, { DEMO: "oui" }]) expect(standInOf(other, made)).toEqual([]);
    expect(standInOf(DEMO, null)).toEqual([]);
  });

  it("the film to try the player with is the demo's, through the site itself: its page there, and a bucket without its file is a film that does not start; under live's name, not found", async () => {
    if (!STAND_IN) return;
    const there = await call(HERE, undefined, DEMO), page = await there.text();
    expect([there.status, titles(page), page.includes(STAND_IN.words[0]!)]).toEqual([200, [STAND_IN.title], true]);
    expect((await call(`${ME}video/${STAND_IN.sha256}.jpg`, undefined, DEMO)).status).toBe(200);
    expect((await call(`${ME}video/${STAND_IN.sha256}.mp4`, undefined, DEMO)).status).toBe(404);
    expect((await anon(`/cuisine/video/${STAND_IN.sha256}.jpg`, undefined, DEMO)).status).toBe(404);
    const live = { ...DEMO, TARI_ENV: "live" } as unknown as Env;
    for (const path of ["videos", `video/${STAND_IN.sha256}.jpg`, `video/${STAND_IN.sha256}.mp4`]) expect((await call(ME + path, undefined, live)).status, path).toBe(404);
  });

  it("no row in the panel nor on the page of the rows, no mark left behind, and the page not found; signed out, the code screen", async () => {
    for (const path of [ME, `${ME}menu`, `${ME}souhaits`, `${ME}belle-photo`, `${ME}${AGENT_PATH}`]) {
      const page = await (await call(path)).text();
      expect(list(page), path).not.toBe("");
      expect(page, path).not.toMatch(/videos|<!--/);
    }
    expect((await call(HERE)).status).toBe(404);
    expect((await call(`${ME}video/${sha}.mp4`)).status).toBe(404); // in the bucket, and in no list
    const out = await anon(HERE);
    expect([out.status, out.headers.get("location")]).toEqual([303, "/porte"]);
  });

  it("whatever is written in a list: a real print, inside the ruling's length and weight, a picture of 100 kB at most, its words, one film a print", () => {
    const all = [...FILMS, ...(STAND_IN ? [STAND_IN] : [])];
    for (const f of all) {
      expect(f.sha256, f.title).toMatch(/^[0-9a-f]{64}$/);
      expect(f.bytes > 0 && f.bytes <= 25_000_000 && f.seconds > 0 && f.seconds <= 120 && f.width === 720 && f.height > 720, f.title).toBe(true);
      expect(new Uint8Array(f.picture!).slice(0, 2), f.title).toEqual(new Uint8Array([0xff, 0xd8]));
      expect(f.picture!.byteLength, f.title).toBeLessThanOrEqual(100_000);
      expect(f.day, f.title).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(f.title.trim() !== "" && f.words.length > 0, f.title).toBe(true);
    }
    expect(new Set(all.map((f) => f.sha256)).size).toBe(all.length);
  });
});

describe("with films", () => {
  it("one: the row just before the page about her agent, on every page of hers, the readers' on her phone among them; marked on its own page alone", async () => {
    filmsForTests([film(sha, "Made-up film", "2026-12-26")]);
    const cookie = { headers: { cookie: "cuisine=" + "ab".repeat(32) } };
    const pages: [string, Response][] = [["/", await anon("/", cookie)]];
    for (const path of [ME, `${ME}menu`, `${ME}souhaits`, `${ME}belle-photo`, `${ME}${AGENT_PATH}`, HERE]) pages.push([path, await call(path)]);
    for (const [path, res] of pages) {
      const rowsThere = list(await res.text()), hrefs = [...rowsThere.matchAll(/ href="([^"]+)"/g)].map((m) => m[1]);
      expect(hrefs.slice(-2), path).toEqual([HERE, `/cuisine/${AGENT_PATH}`]);
      expect(rowsThere, path).toContain(path === HERE ? row.replace(`">`, `" aria-current="page">`) : row);
      expect(rowsThere).not.toMatch(/<!--/);
    }
  });

  it("an example's page too, on her phone; signed out, nothing of it", async () => {
    filmsForTests([film(sha, "Made-up film", "2026-12-26")]);
    const path = `/exemple/${EXAMPLES[0]!.id}`, hers = await anon(path, { headers: { cookie: "cuisine=" + "ab".repeat(32) } }), rowsThere = list(await hers.text());
    expect([hers.status, [...rowsThere.matchAll(/ href="([^"]+)"/g)].map((m) => m[1]).slice(-2)]).toEqual([200, [HERE, `/cuisine/${AGENT_PATH}`]]);
    const out = await anon(path);
    expect([out.status, /\/cuisine\/videos|<!--videos/.test(await out.text())]).toEqual([200, false]);
  });

  it("the page: « Menu » and the title in the bar; the film's title, the player, its length, then all its words, folded; never cached, writes nothing", async () => {
    filmsForTests([film(sha, "Découvrir ton site : le film", "2026-12-26")]);
    const all = async () => JSON.stringify(await Promise.all(["event", "message", "photo", "look", "wish"].map((t) => rows(`SELECT * FROM ${t}`))));
    const before = await all(), res = await call(HERE), page = await res.text();
    expect([res.status, res.headers.get("cache-control"), res.headers.get("referrer-policy")]).toEqual([200, "no-store", "no-referrer"]);
    expect(await all()).toBe(before);
    expect(page).toContain(`</a><h1>${WORDS["videos.title"]}</h1></div></header>`);
    expect(page.replace(/ /g, " ")).toContain(`<section class="v-film" style="--w: 720; --h: 1280" id="f-${sha.slice(0, 16)}"><h2 id="v-1">Découvrir ton site : le film</h2>`
      + `<video controls playsinline preload="none" width="720" height="1280" src="video/${sha}.mp4" poster="video/${sha}.jpg" aria-labelledby="v-1"></video>`
      + `<p class="v-fail" role="status" data-words="${WORDS["videos.fail"]}"></p><p class="v-long">1 min 30</p>`
      + `<details class="v-words"><summary>${WORDS["videos.words"]}</summary><p>Des mots inventés.</p><p>Et d&#39;autres &lt;mots&gt;.</p></details></section></main>`);
    expect(page).not.toMatch(/autoplay|\bloop\b/);
    // One film: its block and nothing else.
    expect(titles(page)).toHaveLength(1);
    const script = /<script src="(page\/videos-[0-9a-f]+\.mjs)"><\/script>/.exec(page)![1]!;
    expect((await call(ME + script)).headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect((await anon(ME + script)).status).toBe(303);
  });

  it("several: the newest first, the later written before when the day is the same; from the third on the picture waits to come near", async () => {
    const at = (n: number) => String(n).repeat(64);
    filmsForTests([film(sha, "Le premier", "2026-12-26"), film(at(2), "Le même jour", "2026-12-26"), film(at(4), "Le dernier", "2027-02-01"), film(at(3), "Le deuxième", "2027-01-10")]);
    const page = await (await call(HERE)).text();
    expect(titles(page)).toEqual(["Le dernier", "Le deuxième", "Le même jour", "Le premier"]);
    expect([...page.matchAll(/ (poster|data-poster)="video\/(.)/g)].map((m) => m[1])).toEqual(["poster", "poster", "data-poster", "data-poster"]);
  });

  it("a length as it is said", () => {
    expect([45, 60, 61.4, 89.6, 90, 120].map((s) => lengthOf(s).replace(/\u00a0/g, " "))).toEqual(["45 s", "1 min", "1 min 01", "1 min 30", "1 min 30", "2 min"]);
  });
});

describe("the film's address", () => {
  const ask = (range?: string, more: Record<string, string> = {}, path = `${ME}video/${sha}.mp4`) => call(path, { headers: { ...(range ? { range } : {}), ...more } });
  const got = async (res: Response) => [res.status, res.headers.get("content-range"), new Uint8Array(await res.arrayBuffer())];

  it("pieces: the first two bytes, one in the middle, to the end, the last hundred, and one that begins inside and ends past it", async () => {
    filmsForTests([film(sha, "Made up", "2026-12-26")]);
    expect(await got(await ask("bytes=0-1"))).toEqual([206, "bytes 0-1/1000", BYTES.slice(0, 2)]);
    expect(await got(await ask("bytes=500-599"))).toEqual([206, "bytes 500-599/1000", BYTES.slice(500, 600)]);
    expect(await got(await ask("bytes=900-"))).toEqual([206, "bytes 900-999/1000", BYTES.slice(900)]);
    expect(await got(await ask("bytes=-100"))).toEqual([206, "bytes 900-999/1000", BYTES.slice(900)]);
    expect(await got(await ask("bytes=990-5000"))).toEqual([206, "bytes 990-999/1000", BYTES.slice(990)]);
    expect(await got(await ask("bytes=0-"))).toEqual([206, "bytes 0-999/1000", BYTES]);
    expect(await got(await ask("bytes=-5000"))).toEqual([206, "bytes 0-999/1000", BYTES]);
  });

  it("whole without a range; its type, its length, kept a year by her phone alone; a piece past the end 416; what is no range is answered whole", async () => {
    filmsForTests([film(sha, "Made up", "2026-12-26")]);
    const whole = await ask(), h = (r: Response, name: string) => r.headers.get(name);
    expect([whole.status, h(whole, "content-type"), h(whole, "accept-ranges"), h(whole, "content-length"), h(whole, "cache-control"), h(whole, "x-robots-tag")])
      .toEqual([200, "video/mp4", "bytes", "1000", "private, max-age=31536000, immutable", "noindex, nofollow"]);
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(BYTES);
    const piece = await ask("bytes=0-1");
    expect([h(piece, "content-length"), h(piece, "accept-ranges"), h(piece, "content-type")]).toEqual(["2", "bytes", "video/mp4"]);
    for (const past of ["bytes=1000-", "bytes=5000-6000", "bytes=-0"]) {
      const res = await ask(past);
      expect([res.status, h(res, "content-range"), h(res, "cache-control"), await res.text()], past).toEqual([416, "bytes */1000", "no-store", ""]);
    }
    for (const none of ["bytes=9-2", "lines=0-1", "bytes=abc", "bytes=0-1,4-5"]) expect(await got(await ask(none)), none).toEqual([200, null, BYTES]);
  });

  it("already held: 304 with no body; a piece asked under another film's mark is given whole", async () => {
    filmsForTests([film(sha, "Made up", "2026-12-26")]);
    const etag = (await ask()).headers.get("etag")!;
    const held = await ask(undefined, { "if-none-match": etag });
    expect([held.status, await held.text()]).toEqual([304, ""]);
    expect((await ask("bytes=0-1", { "if-range": etag })).status).toBe(206);
    expect((await ask("bytes=0-1", { "if-range": `"another"` })).status).toBe(200);
  });

  it("404 for a print in no list, a film whose file is not there, any other name or method; the picture beside it", async () => {
    const gone = "b0".repeat(32);
    filmsForTests([film(sha, "Made up", "2026-12-26"), film(gone, "Not there", "2026-12-26")]);
    await env.FILES.put(`videos/${"c0".repeat(32)}.mp4`, BYTES); // in the bucket, not in the list
    for (const name of [`${"c0".repeat(32)}.mp4`, `${gone}.mp4`, `${"c0".repeat(32)}.jpg`, `${sha}`, `${sha}.mov`, `${sha.toUpperCase()}.mp4`, `x${sha}.mp4`, "", `..%2Fphotos%2F${sha}.jpg`, "__proto__.mp4"]) {
      const res = await ask("bytes=0-1", {}, `${ME}video/${name}`);
      expect(res.status, name).toBe(404);
      expect(res.headers.get("cache-control"), name).toBe("no-store");
    }
    expect((await ask(undefined, {}, `${ME}video/${sha}.mp4/more`)).status).toBe(404);
    expect((await call(`${ME}video/${sha}.mp4`, { method: "POST" })).status).toBe(404);
    const picture = await ask(undefined, {}, `${ME}video/${sha}.jpg`);
    expect([picture.status, picture.headers.get("content-type"), picture.headers.get("cache-control"), (await picture.arrayBuffer()).byteLength]).toEqual([200, "image/jpeg", "private, max-age=86400", 4]);
  });

  it("signed out, or with a cookie that signs nobody in: 404 for the film and its picture, the same as for a print that never was, and not a word of it", async () => {
    filmsForTests([film(sha, "Made up", "2026-12-26")]);
    const never = await (await anon(`/cuisine/video/${"d0".repeat(32)}.mp4`)).text();
    for (const headers of [{ range: "bytes=0-1" }, { range: "bytes=0-1", cookie: `cuisine=${"cd".repeat(32)}` }] as Record<string, string>[]) for (const ext of ["mp4", "jpg"]) {
      const res = await anon(`/cuisine/video/${sha}.${ext}`, { headers });
      expect([res.status, res.headers.get("cache-control"), res.headers.get("accept-ranges"), res.headers.get("etag"), await res.text()]).toEqual([404, "no-store", null, null, never]);
    }
    expect((await anon(HERE)).headers.get("location")).toBe("/porte");
  });
});

describe("a visitor", () => {
  it("receives the same bytes whether there is a film or not, and no address of the readers' answers for it", async () => {
    const paths = ["/", "/porte", "/recette/made-up", "/videos", `/video/${sha}.mp4`, `/videos/${sha}.mp4`, "/robots.txt", "/health"];
    const read = async () => Promise.all(paths.map(async (path) => { const res = await anon(path); return [path, res.status, await res.text()]; }));
    const before = await read();
    filmsForTests([film(sha, "Made up", "2026-12-26")]);
    expect(await read()).toEqual(before);
    expect(JSON.stringify(before)).not.toMatch(/Mes vidéos|\/cuisine\/videos/);
    for (const [path, status] of before.filter(([p]) => /video/.test(String(p)))) expect(status, String(path)).toBe(404);
  });
});
