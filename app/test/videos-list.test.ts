// The bucket's own list, videos/liste.json (design/product.md): a film joins, or goes, with no release. First
// the rule a row is held by (src/videos-list.ts), which scripts/video-check.mjs shares; then what her pages make of a
// list, right, wrong, slow or missing. Every film here is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AGENT_PATH } from "../src/agent-words";
import { sha256Hex } from "../src/ids";
import { filmsForTests, type Film } from "../src/videos";
import { rowsOf } from "../src/videos-list";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, rows } from "./helpers";

describe("a row", () => {
  const row = { title: "L'été <b>inventé</b> & « ses » plats", sha256: "ab".repeat(32), bytes: 1000, seconds: 45, width: 720, height: 1280, day: "2027-01-05", words: ["Des mots.", "D'autres."] };
  const check = (...all: unknown[]) => rowsOf(JSON.stringify(all));
  const unseen = (code: number) => `mot${String.fromCharCode(code)}mot`;

  it("right, passes with its own fields and nothing else", () => {
    expect(check({ ...row, picture: "x", hors: false, more: 1 })).toEqual({ rows: [row], off: [], wrong: [], unread: "" });
  });

  it("of each kind of wrong is left out, its field named, and its neighbour stays", () => {
    const wrong: [string, unknown[]][] = [
      ["title", ["", "   ", "…", "12", 3, null, undefined, "é".repeat(61), "deux\nlignes", ...[0x200b, 0x202e, 0x2028, 0xd800].map(unseen)]],
      ["sha256", ["", "ab", "AB".repeat(32), `${"ab".repeat(32)}\n`, "../../photos/x", 5, null]], ["bytes", [0, -1, 1.5, "1000", 25_000_001, null]],
      ["seconds", [0, 45.5, 121, "45"]], ["width", [1080, 719, "720"]], ["height", [720, 2_561, 1280.5, null]],
      ["day", ["2027-02-30", "2027-13-01", "05/01/2027", "2027-1-5", "2027-01-05T00:00:00Z", 20270105, null]],
      ["words", [[], "Des mots.", [""], [1], ["ok", null], Array(61).fill("mot"), ["a".repeat(1_001)], null]], ["hors", ["true", 1, null]],
    ];
    const other = { ...row, sha256: "cd".repeat(32) };
    for (const [field, values] of wrong) for (const value of values) {
      const read = check({ ...row, [field]: value }, other);
      expect([read.rows, read.wrong], `${field}: ${JSON.stringify(value)}`).toEqual([[other], [`row 1: ${field}`]]);
    }
    for (const none of [null, 1, "x", [], [row]]) expect(check(none, row)).toMatchObject({ rows: [row], wrong: ["row 1: no row"] });
    expect(check(row, { ...row, title: "La même" })).toMatchObject({ rows: [row], wrong: ["row 2: this film is there twice"] });
  });

  it("« hors » takes a print off, whatever else it says, before or after a row that names it", () => {
    const out = { sha256: row.sha256, hors: true };
    for (const all of [[out], [out, row], [row, out], [{ ...row, title: 5, hors: true }]]) expect(check(...all)).toEqual({ rows: [], off: [row.sha256], wrong: [], unread: "" });
    expect(check({ sha256: "x", hors: true }).off).toEqual([]);
  });

  it("in what is no list, is not looked for: the whole is left out, and why is said", () => {
    for (const [text, why] of [["", "not JSON"], ["[{", "not JSON"], ["<html>", "not JSON"], ["{}", "not an array"], ["null", "not an array"], ["64001 bytes", "weighs 64001 bytes"]] as const) {
      const read = rowsOf(text);
      expect([read.rows, read.off], text).toEqual([[], []]);
      expect(read.unread).toContain(why);
    }
  });
});

describe("her pages, by the bucket's list", () => {
  const HERE = `${ME}videos`, LIST = "videos/liste.json", B = "b".repeat(64), C = "c".repeat(64);
  const BYTES = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 256), JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const cookie = { headers: { cookie: "cuisine=" + "ab".repeat(32) } };
  let sha = "";
  beforeAll(async () => {
    await addHerKey();
    sha = await sha256Hex(BYTES);
    await env.FILES.put(`videos/${sha}.mp4`, BYTES);
  });
  afterEach(async () => { vi.useRealTimers(); filmsForTests([]); await env.FILES.delete([LIST, `videos/${B}.mp4`, `videos/${sha}.jpg`]); });

  const film = (sha256: string, title: string, day = "2026-12-26"): Film => ({ title, sha256, bytes: 1000, seconds: 90, width: 720, height: 1280, day, picture: JPEG.buffer, words: ["Des mots."] });
  const entry = (sha256: string, more: object = {}) => ({ title: "Un film du seau", sha256, bytes: 1000, seconds: 45, width: 720, height: 1280, day: "2027-01-05", words: ["Des mots du seau."], ...more });
  /** The list put, the code's films set, and what this instance kept of an earlier list forgotten. */
  const put = async (value: unknown, code: Film[] = []) => { await env.FILES.put(LIST, typeof value === "string" ? value : JSON.stringify(value)); filmsForTests(code); };
  const page = async (withEnv: Env = env) => {
    const res = await call(HERE, undefined, withEnv);
    return [res.status, [...(await res.text()).matchAll(/<h2 id="v-\d+">([^<]*)<\/h2>/g)].map((m) => m[1]!.replace(/\s/g, " "))];
  };
  type Files = Pick<R2Bucket, "get" | "list">;
  /** The site with another way to the bucket's `get` and `list`. */
  const through = (other: (files: Files) => Partial<Record<keyof Files, (...args: never[]) => unknown>>) => {
    const mine = other(env.FILES) as Record<string, unknown>;
    return { ...env, FILES: new Proxy(env.FILES, { get: (on, name) => mine[String(name)] ?? (Reflect.get(on, name) as () => unknown).bind(on) }) } as unknown as Env;
  };

  it("a right list: the row on every page of hers, the title drawn escaped, the film in pieces and its picture from the bucket, to her alone", async () => {
    await env.FILES.put(`videos/${sha}.jpg`, JPEG);
    await put([entry(sha, { title: "L'été <b>du</b> seau" })]);
    expect(await page()).toEqual([200, ["L&#39;été &lt;b&gt;du&lt;/b&gt; seau"]]);
    for (const res of [await anon("/", cookie), await call(ME), await call(`${ME}menu`), await call(`${ME}${AGENT_PATH}`)]) expect(await res.text()).toContain(`<a href="${HERE}">${WORDS["videos.title"]}</a>`);
    const piece = await call(`${ME}video/${sha}.mp4`, { headers: { range: "bytes=0-1" } });
    expect([piece.status, piece.headers.get("content-range"), (await piece.arrayBuffer()).byteLength]).toEqual([206, "bytes 0-1/1000", 2]);
    const picture = await call(`${ME}video/${sha}.jpg`);
    expect([picture.status, picture.headers.get("content-type"), (await picture.arrayBuffer()).byteLength]).toEqual([200, "image/jpeg", 4]);
    for (const ext of ["mp4", "jpg"]) expect((await anon(`${ME}video/${sha}.${ext}`)).status, ext).toBe(404);
    for (const name of ["liste.json", "liste", `${B}.mp4`]) expect((await call(`${ME}video/${name}`)).status, name).toBe(404);
  });

  it("both lists together, by day; the same print is one film, the bucket's row; « hors » takes a film off either, its address too", async () => {
    await env.FILES.put(`videos/${B}.mp4`, BYTES);
    const code = [film(sha, "Du code")];
    await put([entry(B)], code);
    expect(await page()).toEqual([200, ["Un film du seau", "Du code"]]);
    await put([entry(sha, { title: "Le même, du seau" })], code);
    expect(await page()).toEqual([200, ["Le même, du seau"]]);
    await put([{ sha256: sha, hors: true }, entry(B)], code);
    expect(await page()).toEqual([200, ["Un film du seau"]]);
    for (const ext of ["mp4", "jpg"]) expect((await call(`${ME}video/${sha}.${ext}`)).status, ext).toBe(404);
    await put([{ sha256: sha, hors: true }], code);
    expect((await page())[0]).toBe(404);
    expect(await (await call(`${ME}menu`)).text()).not.toContain("videos");
  });

  it("one wrong row among three is left out and its film is no address; a film whose file is not there, or of another weight, is not listed", async () => {
    await env.FILES.put(`videos/${B}.mp4`, BYTES);
    await put([entry(B, { seconds: 500 }), entry(sha), entry(C, { title: "Sans fichier" })]);
    expect(await page()).toEqual([200, ["Un film du seau"]]);
    for (const print of [B, C]) expect((await call(`${ME}video/${print}.mp4`)).status, print).toBe(404);
    expect((await call(`${ME}video/${sha}.jpg`)).status).toBe(404); // no picture put: the player stands on its grey
    await put([entry(sha, { bytes: 999 })]);
    expect((await page())[0]).toBe(404);
    expect((await call(`${ME}video/${sha}.mp4`)).status).toBe(404);
  });

  it("no list, an empty one, not JSON, not a list, too heavy, the bucket at fault: the code's films alone, every page whole; one that cannot be read is told once an hour", async () => {
    const fails = () => Promise.reject(new Error("made-up fault")), down = through(() => ({ get: fails, list: fails }));
    const bad: [string, unknown, Env][] = [["none", null, env], ["empty", [], env], ["not JSON", "[{", env], ["a page", "<!doctype html>", env], ["not a list", { films: [entry(sha)] }, env],
      ["too heavy", JSON.stringify([entry(sha)]) + " ".repeat(64_000), env], ["the bucket down", [entry(sha)], down], ["no bucket", [entry(sha)], { ...env, FILES: undefined } as unknown as Env]];
    for (const [name, value, withEnv] of bad) {
      await put(value ?? "");
      if (value === null) await env.FILES.delete(LIST);
      expect((await page(withEnv))[0], name).toBe(404);
      const menu = await call(`${ME}menu`, undefined, withEnv);
      expect([menu.status, /videos/.test(await menu.text())], name).toEqual([200, false]);
      filmsForTests([film(sha, "Du code")]);
      expect(await page(withEnv), name).toEqual([200, ["Du code"]]);
    }
    const told = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'liste des films'");
    expect(told.map((e) => JSON.parse(e.data))).toEqual([{ cause: "the list is not JSON" }]);
  });

  it("a slow list holds her page a second at most: then the code's films, or what this instance last read, so that a film taken off does not come back", async () => {
    const never = () => new Promise<never>(() => {}), code = [film(B, "Du code")];
    await put([entry(sha)], code);
    const began = Date.now();
    expect(await page(through(() => ({ get: never, list: never })))).toEqual([200, ["Du code"]]);
    expect(Date.now() - began).toBeLessThan(2_500);
    let slow = false;
    const later = through((files) => ({ list: (options: R2ListOptions) => (slow ? never() : files.list(options)) }));
    await put([{ sha256: B, hors: true }], code);
    expect((await page(later))[0]).toBe(404);
    slow = true;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 301_000 });
    expect((await page(later))[0]).toBe(404);
  });

  it("the bucket is asked twice by a signed-in page that draws the menu, then not for five minutes; never for a visitor, a call, a photo or a file of hers", async () => {
    await put([entry(sha)]);
    const asked: string[] = [];
    const watched = through((files) => ({
      get: (key: string, options: R2GetOptions) => { if (key.startsWith("videos/")) asked.push("get"); return files.get(key, options); },
      list: (options: R2ListOptions) => { asked.push("list"); return files.list(options); },
    }));
    const count = async (path: string, init?: RequestInit) => { asked.length = 0; await (await anon(path, init, watched)).arrayBuffer(); return asked.join(); };
    for (const path of ["/", "/recette/made-up", ME, HERE, `${ME}video/${sha}.mp4`, "/porte", "/health"]) expect(await count(path), `a visitor, ${path}`).toBe("");
    for (const path of [`${ME}api/thread`, `${ME}photo/${"a".repeat(32)}`, `${ME}page/none.css`]) expect(await count(path, cookie), path).toBe("");
    for (const path of ["/", "/recette/made-up", ME, HERE, `${ME}menu`, `${ME}souhaits`, `${ME}${AGENT_PATH}`]) {
      filmsForTests([]);
      expect(await count(path, cookie), path).toBe("get,list");
      expect(await count(path, cookie), `${path}, again`).toBe("");
    }
    expect(await count(`${ME}video/${sha}.mp4`, cookie)).toBe("get"); // the film alone
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 301_000 });
    expect(await count(`${ME}menu`, cookie)).toBe("get,list");
    vi.useRealTimers();
    // What a visitor receives is the same to the byte, a list there or not.
    const read = () => Promise.all(["/", "/porte", "/recette/made-up", HERE, `${ME}video/${sha}.mp4`].map(async (path) => { const res = await anon(path); return [path, res.status, await res.text()]; }));
    const before = await read();
    await env.FILES.delete(LIST);
    filmsForTests([]);
    expect(await read()).toEqual(before);
  });

  it("a film put a moment ago opens at once, though this instance read the list before it", async () => {
    await put([]);
    expect((await page())[0]).toBe(404);
    await env.FILES.put(LIST, JSON.stringify([entry(sha)]));
    expect((await call(`${ME}video/${sha}.mp4`)).status).toBe(200);
  });

  it("« Quoi de neuf ? » has one line a day for the films of the bucket's list dated after 27 December, under « Nouveau »; none for the code's, none once off (v2.195)", async () => {
    const news = async () => [...(await (await call(`${ME}nouveautes`)).text()).matchAll(/<section class="n-day"><h2><time datetime="([^"]+)">.*?<\/section>/g)]
      .map((m) => [m[1], [...m[0].matchAll(/<h3>([^<]*)<\/h3>|<p>(.*?)<\/p>|<a href="([^"]*)">Voir<span class="unseen"> : ([^<]*)<\/span><\/a>/g)].map((x) => (x[1] ?? x[2] ?? `${x[3]} : ${x[4]}`).replace(/\s/g, " "))] as const);
    const other = await sha256Hex(Uint8Array.from([...BYTES].reverse()));
    await env.FILES.put(`videos/${other}.mp4`, Uint8Array.from([...BYTES].reverse()));
    await put([], [film(sha, "Du code", "2027-03-01")]);
    const before = await news();
    expect(before.map(([day]) => day)).toEqual(["2026-12-30", "2026-12-28", "2026-12-27"]);
    // One film: its title, and « Voir » to that film.
    await put([entry(sha, { title: "Payer $& plus" })]);
    let after = await news();
    expect(after[0]).toEqual(["2027-01-05", ["Nouveau", "Une nouvelle vidéo : « Payer $&amp; plus ».", `videos#f-${sha.slice(0, 16)} : Payer $&amp; plus`]]);
    expect(after.slice(1)).toEqual([...before.slice(0, -1), [before.at(-1)![0], before.at(-1)![1].slice(0, -2)]]); // ten written lines already: the film's takes the place of the oldest, alone under its « Mieux »
    expect(await (await call(HERE)).text()).toContain(` id="f-${sha.slice(0, 16)}">`);
    // Two of one day: one line, their number in letters, and « Voir » opens the page.
    await put([entry(sha), entry(other)]);
    after = await news();
    expect(after[0]).toEqual(["2027-01-05", ["Nouveau", "Deux nouvelles vidéos te montrent comment faire.", "videos : Mes vidéos"]]);
    for (const day of ["2026-12-27", "2026-12-26"]) {
      await put([entry(sha, { title: "Du premier jour", day })]);
      expect(await news(), day).toEqual(before);
    }
    await put([entry(sha, { title: "Du lendemain", day: "2026-12-28" })]);
    expect((await news()).map(([day]) => day)).toContain("2026-12-28");
    await put([{ sha256: sha, hors: true }]);
    expect((await news()).map(([day, lines]) => [day, lines.filter((l) => !l.startsWith("videos"))])).toEqual(before.map(([day, lines]) => [day, lines.filter((l) => !l.startsWith("videos"))]));
  });
});
