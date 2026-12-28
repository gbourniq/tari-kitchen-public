// What waits, on « Menu » (design/product.md, v2.152): the number of « À compléter » in a disc after the word, and its
// row first in the panel and on the page of the rows — written by the server on every page of hers, and by nobody for a
// visitor, a wrong cookie or the preview under his key. How it is drawn, and its ring, are e2e/menu-waiting.spec.ts's.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { AGENT_PATH } from "../src/agent-words";
import { menuLink, menuRows } from "../src/menu";
import { newId } from "../src/ids";
import { waiting } from "../src/recipes";
import { WORDS } from "../src/words";
import { COOKIE, addHerKey, anon, call } from "./helpers";

const TODO = WORDS["head.todo"].split(" · ")[0]!;
const DISC = /<a class="menu" id="menu"[^>]*>.*?<\/svg>([^<]*)(?:<span class="waits"><span class="unseen">([^<]*)<\/span><span class="wait-n">(\d+)<\/span><\/span>)?(?:<!--neuf-->)?<\/a>/;
const ROW = /<li class="row-waits"><a id="todo-row" href="\/cuisine\/#a-completer"( hidden)?><span>([^<]*)<\/span><span class="unseen"> · <\/span><span class="wait-n">(\d*)<\/span><\/a><\/li>/;

describe("the number and the row, as they are written", () => {
  it("« Menu · À compléter · 4 » for who hears it, its figure once; nothing waiting: « Menu », and no disc at all", () => {
    expect(DISC.exec(menuLink(4))!.slice(1)).toEqual([WORDS["head.menu"], ` · ${TODO} · `, "4"]);
    for (const none of [menuLink(), menuLink(0)]) { expect(DISC.exec(none)![1]).toBe(WORDS["head.menu"]); expect(none).not.toMatch(/waits|wait-n|unseen/); }
    expect(TODO).toBe("À compléter");
  });

  it("the row is the first, before her chat's, is never the page she is on, and is hidden when nothing waits", () => {
    for (const here of [null, "chat", "site", "wishes", "studio", "news", "agent"] as const) for (const n of [0, 4, 12]) {
      const rows = menuRows("Made up", 0, here, n);
      expect(rows.startsWith(`<ul class="rows-menu"><li class="row-waits">`)).toBe(true);
      expect(ROW.exec(rows)!.slice(1)).toEqual(n ? [undefined, TODO, String(n)] : [" hidden", TODO, ""]);
      expect(ROW.exec(rows)![0]).not.toContain("aria-current");
    }
  });
});

describe("who is given it", () => {
  const draft = (id: string, state = "brouillon") => env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES (?, ?, ?, 1, ?, ?)").bind(id, state, state === "publiée" ? 1 : 0, state === "publiée" ? 1 : null, state === "publiée" ? `made-up-${id.slice(0, 6)}` : null),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(id, JSON.stringify({ title: `Made-up ${id.slice(0, 6)}`, photos: [], ingredients: [], steps: [] })),
  ]);
  const site = newId();
  const hers = () => ["/", `/recette/made-up-${site.slice(0, 6)}`, "/cuisine/", "/cuisine/souhaits", "/cuisine/belle-photo", `/cuisine/${AGENT_PATH}`];
  const read = async (path: string) => (await (await anon(path, { headers: { cookie: COOKIE } })).text());
  beforeAll(async () => { await addHerKey(); await draft(site, "publiée"); await draft(newId()); await draft(newId()); });

  it("her signed-in phone, on every page of hers and on the page of the rows: the number of her list, the same on « Menu » and on the row", async () => {
    const n = await waiting(env), thread = await (await call("/cuisine/api/thread")).json<{ todo: unknown[] }>();
    expect(n).toBeGreaterThanOrEqual(2);
    expect(thread.todo).toHaveLength(n); // the list itself
    for (const path of hers()) {
      const page = await read(path);
      expect([DISC.exec(page)?.[3], ROW.exec(page)?.[3], ROW.exec(page)?.[1]], path).toEqual([String(n), String(n), undefined]);
    }
    const rows = await read("/cuisine/menu");
    expect([ROW.exec(rows)?.[3], rows.includes(`id="menu"`)]).toEqual([String(n), false]);
  });

  it("one more recipe that waits, one more at the next page", async () => {
    const n = await waiting(env);
    await draft(newId());
    expect(DISC.exec(await read("/"))![3]).toBe(String(n + 1));
  });

  it("not a visitor, who costs no read of it; nor a cookie that signs nobody in, whose page is the visitor's to the byte", async () => {
    const asked: string[] = [];
    const DB = new Proxy(env.DB, { get: (db, key) => { const it = Reflect.get(db, key); return typeof it !== "function" ? it : (...a: unknown[]) => { if (key === "prepare") asked.push(String(a[0])); return (it as (...a: unknown[]) => unknown).apply(db, a); }; } });
    for (const path of hers().slice(0, 2)) {
      asked.length = 0;
      const visitor = await (await anon(path, undefined, { ...env, DB })).text(), without = [...asked];
      asked.length = 0;
      await anon(path, { headers: { cookie: COOKIE } }, { ...env, DB });
      const more = asked.filter((sql) => !without.includes(sql));
      expect(more.some((sql) => /FROM session/.test(sql)), path).toBe(true); // what her phone alone asks: her sign-in, and the list
      expect(more.length, path).toBeGreaterThan(1);
      const wrong = await (await anon(path, { headers: { cookie: `cuisine=${"0f".repeat(32)}` } })).text();
      expect(wrong === visitor, path).toBe(true);
      expect(visitor, path).not.toMatch(/wait-n|todo-row|a-completer/);
    }
  });
});
