// How long a reader's page makes its reader wait for the database: the reads that do not need one another leave together, the visit's row is written behind the answer and never
// lost without a word, and the page is the same to the byte. Every recipe, word and photo here is made up.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as demo from "../src/demo/index";
import { offered } from "../src/examples/draw";
import { shelf } from "../src/examples/kept";
import { faultPage, homeOf, missingPage, recipePage, siteLook } from "../src/readers";
import { newId } from "../src/ids";
import worker from "../src/index";
import * as install from "../src/install";
import { otherRecipe } from "../src/living";
import { withNewsDot, withVideosRow } from "../src/menu";
import { published, publishedBySlug, publishedFirst, waiting } from "../src/recipes";
import { WORDS } from "../src/words";
import { COOKIE, addHerKey, classicHome, siteHome, rows, unlinked, unmarkedNews } from "./helpers";

type Call = { sql: string; depth: number };

/**
 * The same env, its database watched: every call to it is one round trip, held 30 ms as a far one is, and `depth` is how
 * many round trips had to end, one after another, before this one could leave — so the greatest is what a reader waits.
 * `hold`: a statement whose words match never answers until it is let go, or fails as many times as asked.
 */
function watched(on: { hold?: Promise<void>; fail?: number; match?: RegExp } = {}) {
  const calls: Call[] = [];
  let done = 0, failures = on.fail ?? 0;
  const trip = async <T>(sql: string, go: () => Promise<T>): Promise<T> => {
    const call = { sql, depth: done + 1 };
    calls.push(call);
    await new Promise((r) => setTimeout(r, 30));
    if (on.match?.test(sql)) {
      if (failures > 0) { failures--; throw new Error("a made-up fault of the database"); }
      await on.hold;
    }
    const out = await go();
    done = Math.max(done, call.depth);
    return out;
  };
  const real = new Map<object, { stmt: D1PreparedStatement; sql: string }>();
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const w = {
      bind: (...v: unknown[]) => wrap(stmt.bind(...v), sql),
      first: (...a: []) => trip(sql, () => stmt.first(...a)),
      all: () => trip(sql, () => stmt.all()),
      run: () => trip(sql, () => stmt.run()),
    } as unknown as D1PreparedStatement;
    real.set(w, { stmt, sql });
    return w;
  };
  const DB = {
    prepare: (sql: string) => wrap(env.DB.prepare(sql), sql),
    batch: (list: D1PreparedStatement[]) => trip(list.map((s) => real.get(s)!.sql).join(";\n"), () => env.DB.batch(list.map((s) => real.get(s)!.stmt))),
  } as unknown as D1Database;
  return { env: { ...env, DB } as Env, calls };
}

const ask = async (path: string, withEnv: Env, cookie = false) => {
  const ctx = createExecutionContext();
  const res = await (worker as ExportedHandler<Env>).fetch!(new Request(`https://your-domain.example${path}`, { headers: { "user-agent": "made-up browser", ...(cookie ? { cookie: COOKIE } : {}) } }) as Request<unknown, IncomingRequestCfProperties>, withEnv, ctx);
  return { res, page: unlinked(await res.text()), after: () => waitOnExecutionContext(ctx) };
};
/** A page as the router sends it: its icon lines in its head. What its link shows is set aside on both sides. */
const sent = (page: string) => withNewsDot(withVideosRow(unlinked(page).replace(install.HEAD_MARK, install.headLinks(env, demo.nameOf(env))), false, ""), false);

/** A made-up published recipe written straight into the tables, its body's photos as given. */
async function book(slug: string, body: Record<string, unknown> | string, state = "publiée") {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES (?, ?, 1, 1, 1, ?)").bind(id, state, slug),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(id, typeof body === "string" ? body : JSON.stringify(body)),
  ]);
  return id;
}
async function stored(width: number | null, original = 0) {
  const id = newId();
  await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height, original) VALUES (?, ?, 1, 'image/jpeg', ?, ?, ?)").bind(id, id + id, width, width && 480, original).run();
  return id;
}

/** The visits written for a page. */
const visits = async (path: string) => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'vue' AND json_extract(data, '$.path') = ?", path)).map((r) => JSON.parse(r.data));

const PATHS = ["/recette/made-up-gratin", "/recette/made-up-soup", "/recette/made-up-odd"];
beforeAll(async () => {
  await addHerKey();
  const [one, two, noSize, raw] = [await stored(640), await stored(800), await stored(null), await stored(640, 1)];
  const base = { category: "Plats", serves: "4", time: "1 h", ingredients: [{ text: "1 kg de made-up things" }], steps: ["A made-up step."], tip: "A made-up tip.", story: "A made-up story." };
  await book("made-up-gratin", { ...base, title: "Made-up gratin", photos: [{ id: one, kind: "plat" }, { id: noSize, kind: "plat" }, { id: raw, kind: "plat" }, { id: newId(), kind: "plat" }, { id: two, kind: "recette papier" }] });
  await book("made-up-soup", { ...base, title: "Made-up soup", category: "Soupes", photos: [] });
  await book("made-up-odd", { title: "Made-up odd photos", photos: ["not an object", null, 3, { kind: "plat" }, { id: two, kind: null }] });
  await book("made-up-gone", { ...base, title: "Made-up gone" }, "retirée");
});

describe("a reader's page and the database: what is asked together, and what the reader waits for", () => {
  /** What is behind the answer is left out: the visit's row, and the question of the dishes' windows. */
  const waits = (calls: Call[]) => Math.max(...calls.filter((c) => !c.sql.startsWith("INSERT") && !c.sql.includes("photo_window")).map((c) => c.depth));

  it("the page is out before the visit's row is written, and the row is written after it, once", async () => {
    await book("made-up-visited", { title: "Made-up visited" });
    for (const path of ["/recette/made-up-visited", "/"]) { // (first of this file: neither page has a row yet, and one a minute is all a page may have)
      let let_go = () => {};
      const w = watched({ match: /INSERT INTO event/, hold: new Promise<void>((r) => { let_go = r; }) });
      const { res, after } = await ask(path, w.env); // answers though the write is held: were it waited for, this would never return
      expect(res.status, path).toBe(200);
      expect(await visits(path), path).toHaveLength(0);
      let_go();
      await after();
      expect(await visits(path), path).toEqual([{ path, ua: "made-up browser" }]);
      const again = await ask(path, env);
      await again.after();
      expect(await visits(path), path).toHaveLength(1);
    }
  });

  // (The living home and its recipes do wait for them: their plates are cut by them, v2.171. A read that fails draws the home before.)
  it("the page of the home before this one is out while the question of the dishes' windows (v2.169) has no answer yet", async () => {
    await classicHome();
    for (const path of [PATHS[0]!, "/"]) {
      let let_go = () => {};
      const w = watched({ match: /photo_window/, hold: new Promise<void>((r) => { let_go = r; }) }), { res, after } = await ask(path, w.env);
      expect([res.status, w.calls.filter((c) => c.sql.includes("photo_window")).length], path).toEqual([200, 1]);
      let_go();
      await after();
    }
    await siteHome(); // the rest is on the site's own
  });

  it("a recipe's page waits for ONE round trip — the recipe, its photos' sizes, the look and, on her phone, her sign-in together; it was four, five on hers", async () => {
    for (const cookie of [false, true]) for (const path of PATHS) {
      const w = watched(), { res, after } = await ask(path, w.env, cookie);
      expect(res.status, path).toBe(200);
      expect(waits(w.calls), `${path}, ${cookie ? "her phone" : "a visitor"}`).toBe(1);
      await after();
    }
  });

  it("the home waits for two — the recipes, then their photos' sizes, everything else beside them; it was four, five on her phone", async () => {
    for (const cookie of [false, true]) {
      const w = watched(), { res, after } = await ask("/", w.env, cookie);
      expect(res.status).toBe(200);
      expect(waits(w.calls), cookie ? "her phone" : "a visitor").toBe(2);
      await after();
    }
  });

  it("a visit's row the database refuses is tried once more; refused twice, the page is still served and the loss is said in the log", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const [fail, kept, lines] of [[1, 1, 0], [2, 0, 1]] as const) {
        const slug = `made-up-refused-${fail}`, path = `/recette/${slug}`;
        await book(slug, { title: "Made-up refused" });
        said.mockClear();
        const w = watched({ match: /INSERT INTO event/, fail }), { res, after } = await ask(path, w.env);
        expect(res.status).toBe(200);
        await after();
        expect((await visits(path)).length, `${fail} faults`).toBe(kept);
        expect(said.mock.calls.length, `${fail} faults`).toBe(lines);
        if (lines) expect(String(said.mock.calls[0])).toContain(path);
      }
    } finally { said.mockRestore(); }
  });

  it("a fault of the site says so, on her home too, never that the page does not exist — and reads nothing to say it (v2.168)", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const DB = { prepare: () => { throw new Error("a made-up fault of the database"); }, batch: () => { throw new Error("a made-up fault of the database"); } } as unknown as D1Database;
      for (const path of ["/", "/recette/made-up-gratin"]) {
        const { res, page, after } = await ask(path, { ...env, DB } as Env);
        await after();
        expect([res.status, res.headers.get("cache-control"), unmarkedNews(page) === sent(faultPage())], path).toEqual([500, "no-store", true]);
      }
      expect(faultPage()).toContain(`>${WORDS["readers.fault"]}<`);
      expect(faultPage()).not.toContain(WORDS["readers.missing"].replace("'", "&#39;"));
      // It asks for no file it needs: its rules are in it, and it has no script and no picture.
      expect(faultPage()).not.toMatch(/<link|<script|<img|url\(|@import/);
      expect(faultPage()).toContain('<meta name="theme-color" content="#f9ae3d">');
    } finally { said.mockRestore(); }
  });

  it("a page that does not exist, or no longer, writes no visit and says what it said", async () => {
    for (const [path, gone] of [["/recette/made-up-gone", true], ["/recette/made-up-nowhere", false]] as const) {
      const { res, page, after } = await ask(path, env);
      await after();
      expect([res.status, unmarkedNews(page) === sent(missingPage(gone, await siteLook(env)))], path).toEqual([404, true]);
      expect(await visits(path)).toHaveLength(0);
    }
  });

  it("the page is the same to the byte: a recipe read alone is the recipe the home's list reads, whatever its photos are — no stored size, an original, a missing row, an odd entry", async () => {
    const all = await published(env), look = await siteLook(env);
    for (const signedIn of [false, true]) {
      const reader = signedIn ? { signedIn, waiting: await waiting(env) } : { signedIn };
      for (const path of PATHS) {
        const r = all.find((p) => `/recette/${p.slug}` === path)!, { page, after } = await ask(path, env, signedIn);
        await after();
        expect(await publishedBySlug(env, r.slug), path).toEqual(r);
        expect(unmarkedNews(page) === sent(await otherRecipe(env, createExecutionContext(), r, look, recipePage(r, reader, look, true))), `${path}, ${signedIn}`).toBe(true);
      }
      const home = await ask("/", env, signedIn);
      await home.after();
      expect(unmarkedNews(home.page) === sent(await homeOf(env, null, { all, firsts: await publishedFirst(env), reader, look, examples: offered(env, await shelf(env), all.length, null) }, () => ""))).toBe(true);
      expect(home.res.headers.get("cache-control")).toBe(signedIn ? "private, no-store" : "private, no-cache");
    }
    expect(all.find((p) => p.slug === "made-up-gratin")!.photos.map((p) => p.width)).toEqual([640, 800]);
    expect(all.find((p) => p.slug === "made-up-odd")!.photos).toHaveLength(1);
  });

  it("a body that cannot be read is an empty recipe, as it was, and never a page in error", async () => {
    await book("made-up-broken", "{ not json");
    const alone = await publishedBySlug(env, "made-up-broken");
    expect(alone).toMatchObject({ slug: "made-up-broken", photos: [] });
  });
});
