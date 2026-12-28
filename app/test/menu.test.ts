// « Menu » (design/product.md, v2.136; design/product.md, v2.145): at the top left of every page of hers, the rest behind that one word —
// a panel, or a page of the same rows. What the chat's script needs stays in her page, with the panel's script or
// without it. That a visitor sees and receives nothing of it is menu-visitor.test.ts's.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import CHAT from "../src/page/cuisine.mjs";
import SCRIPT from "../src/page/menu.mjs";
import { agentPage } from "../src/agent-page";
import { AGENT_PATH, AGENT_TITLE } from "../src/agent-words";
import { newsLines } from "../src/news";
import { memoriesPage } from "../src/memories-page";
import { newsPage } from "../src/news-page";
import { AS_BUILT } from "../src/dress";
import { LOOK_PATH, homePage, recipePage } from "../src/readers";
import { herPage, menuPage, photoPage, wishesPage } from "../src/her-page";
import { readBody, type Published } from "../src/recipes";
import { TOUCH_TAG } from "../src/touch";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, rows } from "./helpers";

const HERE = `${ME}menu`;
const everything = async () => JSON.stringify(await Promise.all(["event", "message", "photo", "look", "wish"].map((table) => rows(`SELECT * FROM ${table}`))));
const list = (page: string) => /<ul class="rows-menu">.*?<\/ul>/.exec(page)?.[0] ?? "";
const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
const plain = (html: string) => html.replace(/ /g, " ").replace(/&#39;/g, "'");

describe("what the chat's script finds in her page", () => {
  it("every element it asks for by its id is there, once: one missing would stop her whole page", () => {
    const asked = [...new Set([...CHAT.matchAll(/(?:\$|getElementById)\("([a-z-]+)"\)/g)].map((m) => m[1]!))], page = herPage();
    for (const id of ["site", "wishes", "todo", "todo-title", "todo-list", "todo-close", "text", "scroller", "thread"]) expect(asked, id).toContain(id);
    // Three it draws itself, and looks for before drawing them again: no page ever served them.
    const missing = asked.filter((id) => !ids(page).includes(id));
    expect(missing.sort()).toEqual(["variante", "viewer", "wait"]);
    for (const id of missing) expect(CHAT, id).toContain(`.id = "${id}"`);
    expect(ids(page).length).toBe(new Set(ids(page)).size);
  });

  it("« À compléter » is the same disclosure, in the line, after « Menu » and the name; its list is the group right under what opens", () => {
    expect(herPage()).toContain(`</h1><details class="todo" id="todo" hidden><summary hidden></summary><div class="todo-open"><h2 id="todo-title" tabindex="-1">À compléter</h2><ul class="group" id="todo-list"></ul>`
      + `<button type="button" class="btn wide" id="todo-close">${WORDS["todo.close"]}</button></div></details><div class="find-acts">`);
  });

  it("the wishes' icon stands beside the link, never inside: the script rewrites everything inside", () => {
    expect(herPage()).toMatch(/<li><svg [^>]*>(?:<path [^>]*>)+<\/svg><a id="wishes" href="\/cuisine\/souhaits" hidden><\/a><\/li>/);
  });
});

/** Every page of hers that has « Menu » (design/product.md), with the row it marks, and the two that mark none. */
const ONE = [{ id: "made-up", slug: "made-up", body: { ...readBody({}), title: "Made-up row", category: "Plats" }, photos: [] }] as unknown as Published[];
const HERS = { signedIn: true };
const PAGES: Record<string, [string, string | null]> = {
  "her chat": [herPage(), "/cuisine/"], "her wishes": [wishesPage([]), "/cuisine/souhaits"], "her memories": [memoriesPage([], () => []), "/cuisine/souvenirs"], "Tari Studio": [photoPage(), "/cuisine/belle-photo"], "her agent": [agentPage(), `/cuisine/${AGENT_PATH}`], "what's new": [newsPage(newsLines([])), "/cuisine/nouveautes"],
  "her home": [homePage(ONE, HERS), "/"], "her empty home": [homePage([], HERS), "/"], "a recipe": [recipePage(ONE[0]!, HERS), null],
};
const LINK = new RegExp(`<a class="menu" id="menu" href="/cuisine/menu" aria-haspopup="dialog"><svg [^>]*><path d="M3 6h18M3 12h13M3 18h18"/></svg>${WORDS["head.menu"]}(?:<!--neuf-->)?</a>`);
const unmarked = (rows: string) => rows.replace(` aria-current="page"`, "");
/** The row of her memories: on every page of hers, a recipe's included, always there and with no number. */
const MEMORIES = /<li><svg [^>]*><path d="M7 3h10v18l-5-4-5 4Z"\/><\/svg><a href="\/cuisine\/souvenirs">Mes souvenirs<\/a><\/li>/;

describe("« Menu » at the top left, on every page of hers (design/product.md)", () => {
  it("first in the bar, a real link to the page of the rows; then what that page has beside it, and « Tari Agent » nowhere in a bar but as her chat's own name", () => {
    const bar = (page: string) => /<div class="[^"]*\bhbar\b[^"]*">(.*?)<\/div><\/header>/.exec(page)![1]!, after = (page: string) => bar(page).replace(LINK, "").replace(/<svg.*?<\/svg>/g, "");
    for (const [name, [page]] of Object.entries(PAGES)) expect(bar(page).search(LINK), name).toBe(0);
    expect(after(PAGES["her chat"]![0])).toMatch(new RegExp(`^<h1>${WORDS["head.title"]}</h1><details class="todo" `));
    expect(after(PAGES["her wishes"]![0])).toBe(`<h1>${WORDS["wishes.title"]}</h1>`);
    expect(plain(after(PAGES["Tari Studio"]![0]))).toBe(`<h1>${WORDS["belle.title"]}</h1>`);
    expect(plain(after(PAGES["what's new"]![0]))).toBe(`<h1>${WORDS["news.title"]}</h1>`);
    for (const alone of ["her agent", "her home", "her empty home"]) expect(after(PAGES[alone]![0]), alone).toBe("");
    expect(after(PAGES["a recipe"]![0])).toBe(`<a class="back" href="/" data-find="${WORDS["find.back"]}">${WORDS["fam.back"]}</a>`);
  });

  it("the panel is a dialog named by its heading, « Menu », served closed, the last thing of the page but its script", () => {
    for (const [name, [page]] of Object.entries(PAGES)) expect(page, name).toContain(`<dialog class="panel" id="panel" aria-labelledby="panel-title"><div class="panel-in"><div class="panel-top"><h2 id="panel-title">${WORDS["head.menu"]}</h2>`
      + `<button type="button" id="panel-close">${WORDS["todo.close"]}</button></div><ul class="rows-menu">`);
  });

  it("the page she is on is marked, that one alone; on a recipe and on the page of the rows, none", () => {
    for (const [name, [page, row]] of Object.entries({ ...PAGES, "the page of the rows": [menuPage(0), null] as [string, null] })) {
      expect([...list(page).matchAll(/ href="([^"]+)" aria-current="page"/g)].map((m) => m[1]), name).toEqual(row ? [row] : []);
      expect(page.split("aria-current=").length, name).toBe(row ? 2 : 1); // nowhere else in the page
    }
  });

  it("a page of the readers' carries the styles in itself, for her alone, and its script by its full address; its own stylesheet is the visitor's", () => {
    for (const name of ["her home", "her empty home", "a recipe"]) {
      const page = PAGES[name]![0];
      expect(page, name).toMatch(/<style id="menu-style">[^<]*\.hbar[^<]*\.rows-menu[^<]*<\/style>/);
      expect(page, name).toMatch(/<script src="\/cuisine\/page\/menu-[0-9a-f]+\.mjs"><\/script><\/body>/);
      expect(page, name).toContain(`<link rel="stylesheet" href="${LOOK_PATH}">`);
      expect(/<style id="menu-style">(.*?)<\/style>/s.exec(page)![1]!, name).not.toMatch(/(?:font-size|line-height): [0-9.]+px/); // her text size moves it too
    }
  });
});

describe("one list of rows, two ways to show it", () => {
  it("the same rows in the same order on every page: with no wish the lists are the same to the letter, but for the mark", () => {
    for (const [name, [page]] of Object.entries(PAGES)) expect(unmarked(list(page)), name).toBe(list(menuPage(0)));
    expect(list(menuPage(0))).toMatch(MEMORIES);
    expect([...list(herPage()).matchAll(/ href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/cuisine/#a-completer", "/cuisine/", "/", "/cuisine/belle-photo", "/cuisine/souhaits", "/cuisine/souvenirs", "/cuisine/nouveautes", `/cuisine/${AGENT_PATH}`]);
    // After what waits (menu-waiting.test.ts), her chat, with nothing under it; its last the page about her agent, by that page's own title.
    expect(list(menuPage(0))).toMatch(new RegExp(`^<ul class="rows-menu"><li class="row-waits">.*?</li><li><svg [^>]*>.*?</svg><a href="/cuisine/">${WORDS["fam.mine"]}</a></li>`));
    expect(plain(list(herPage()))).toMatch(new RegExp(`<a href="/cuisine/${AGENT_PATH}">${AGENT_TITLE.replace("?", "\\?")}</a></li></ul>$`));
    for (const words of [WORDS["head.site"], WORDS["fam.title"], WORDS["belle.title"], WORDS["belle.what"]]) expect(plain(list(herPage()))).toContain(words);
  });

  it("the page's count is written by the server as the chat's script writes the panel's", () => {
    const page = list(menuPage(7)), link = /<a id="wishes".*?<\/a>/;
    expect(page).toContain(`<a id="wishes" href="/cuisine/souhaits"><span>${WORDS["wishes.title"]}</span><span class="unseen"> · </span><span class="todo-n">7</span></a>`);
    expect(CHAT).toContain(`el("span", "", W.wishes), unseen(" · "), el("span", "todo-n", String(n || 0))`);
    expect(page.replace(link, "")).toBe(unmarked(list(herPage())).replace(link, ""));
  });

  it("her site's own title is under « Voir mon site », whole, and read as text", () => {
    const title = "Les bonnes recettes d'ici & d'ailleurs";
    for (const page of [herPage({ ...AS_BUILT, title }), menuPage(0, { ...AS_BUILT, title })]) {
      expect(list(page)).toContain("<small>Les bonnes recettes d’ici &amp; d’ailleurs</small>"); // as the home draws it
      expect(list(page)).not.toContain(WORDS["fam.title"]);
    }
  });

  it("« Belle photo » is nowhere she can read it", () => {
    for (const page of [herPage(), menuPage(3), photoPage(), wishesPage([])]) expect(page).not.toMatch(/belle\s+photo/i);
  });
});

describe("the page of the same rows", () => {
  beforeAll(addHerKey);

  it("signed out: the code screen; any other method, or anything after its address, is not found", async () => {
    const out = await anon("/cuisine/menu");
    expect([out.status, out.headers.get("location")]).toEqual([303, "/porte"]);
    expect((await call(HERE, { method: "POST" })).status).toBe(404);
    expect((await call(`${HERE}/more`)).status).toBe(404);
  });

  it("signed in: never cached, no script but the touch's, writes nothing; its title alone in the bar: it is the menu", async () => {
    const before = await everything(), res = await call(HERE), page = await res.text();
    expect([res.status, res.headers.get("cache-control"), res.headers.get("referrer-policy")]).toEqual([200, "no-store", "no-referrer"]);
    expect(page).toContain(`<div class="ebar hbar"><h1>${WORDS["head.menu"]}</h1></div></header>`);
    expect(page).toMatch(/<body class="[^"]*\bsouhaits\b[^"]*">/);
    expect(page.replace(TOUCH_TAG, "")).not.toContain("<script");
    expect(await everything()).toBe(before);
  });

  it("her wishes are counted by the server: no row before the first, then the row with its count", async () => {
    const had = (await rows<{ n: number }>("SELECT count(*) AS n FROM wish WHERE kind = 'souhait'"))[0]!.n;
    if (had === 0) expect(await (await call(HERE)).text()).toContain(`<a id="wishes" href="/cuisine/souhaits" hidden></a>`);
    await env.DB.prepare("INSERT INTO wish (id, kind, text, summary) VALUES (?, 'souhait', 'Un souhait inventé', 'made up')").bind("a7".repeat(16)).run();
    expect(await (await call(HERE)).text()).toContain(`<span class="todo-n">${had + 1}</span></a>`);
  });
});

describe("the panel's script", () => {
  beforeAll(addHerKey);
  const TAG = /<script src="(page\/menu-[0-9a-f]+\.mjs)"><\/script>/;

  it("asks one thing, the page « Menu » leads to, and never in her chat; keeps nothing, and is served to her alone under a name that changes with it", async () => {
    expect(SCRIPT).not.toMatch(/XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage\.setItem|import\s/); // it reads and forgets the search's key, and writes none
    expect(SCRIPT.match(/fetch\([^,]*,/g)).toEqual(["fetch(/** @type {HTMLAnchorElement} */ (menu).href,"]);
    expect(SCRIPT.indexOf(`document.getElementById("thread")) return;`)).toBeGreaterThan(0);
    expect(SCRIPT.indexOf(`document.getElementById("thread")) return;`)).toBeLessThan(SCRIPT.indexOf("fetch("));
    const name = TAG.exec(herPage())![1]!, file = await call(`${ME}${name}`);
    expect([file.status, file.headers.get("content-type"), await file.text()]).toEqual([200, "text/javascript; charset=utf-8", SCRIPT]);
    expect((await anon(`/cuisine/${name}`)).status).toBe(303);
  });

  it("is one tag of her page and nothing else: without it, every element and the way to the page are still there", () => {
    const without = herPage().replace(TAG, "");
    expect(without).not.toContain("page/menu-");
    expect(without).toContain(`id="menu" href="/cuisine/menu"`);
    expect(ids(without)).toEqual(ids(herPage()));
  });

  it("the touch's script stands once in the head of every page of hers, the page of the rows too (design/product.md, v2.146)", () => {
    for (const [name, page] of [...Object.entries(PAGES).map(([n, [p]]) => [n, p] as const), ["the page of the rows", menuPage(0)] as const]) {
      expect(page.split(TOUCH_TAG).length, name).toBe(2);
      expect(page.indexOf(TOUCH_TAG), name).toBeLessThan(page.indexOf("</head>"));
    }
  });

  it("is, with the touch's, the one script of her wishes and of the page about her agent, which are whole without it", () => {
    for (const name of ["her wishes", "her agent"]) {
      const page = PAGES[name]![0].replace(TOUCH_TAG, "");
      expect(page.match(/<script/g), name).toHaveLength(1);
      expect(page.replace(TAG, ""), name).not.toContain("<script");
      expect(page.replace(TAG, ""), name).toMatch(LINK);
    }
  });
});
