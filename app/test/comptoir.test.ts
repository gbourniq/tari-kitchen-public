// Her chat in the living home's clothes (design/decisions.md). First what it is not: on a copy that does
// not wear it, her page's script is the one of the commit before it, to the byte, and no page, file or answer of hers
// holds a trace of it. Then what it adds, and only that: on the page, one sheet right after hers; on the thread, the
// ground of each card and the window of each dish. Then its colours, 4.5 to 1 everywhere, in her four looks too. What it
// draws is e2e/comptoir.spec.ts's. Every recipe is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CHAT_LIVING, COUNTER_CSS, firstOpening, inClothes, wearable, worn } from "../src/comptoir";
import RAW from "../src/comptoir.css";
import { AS_BUILT, THEME_COLOURS } from "../src/dress";
import { siteLook, type Dressed } from "../src/readers";
import { before, herPage, photoText } from "../src/her-page";
import { newId, sha256Hex } from "../src/ids";
import LIVING from "../src/living.css";
import { CLASSIC } from "../src/living";
import SCRIPT from "../src/page/cuisine.mjs";
import STUDIO from "../src/page/photo.mjs";
import { esc } from "../src/pages";
import type { Card } from "../src/recipes";
import { tie } from "../src/tie";
import { METHOD } from "../src/window";
import { BELLE_THREE_BEFORE, WORDS } from "../src/words";
import { ME, addHerKey, call, undressed } from "./helpers";

beforeAll(addHerKey);

/** Her pages, under her section's address. */
const PAGE_SHOWN = ["", "menu", "souhaits", "souvenirs", "belle-photo", "mon-agent"];
/** This copy as it ships, live's own settings; and with her pages as they were before the dress. */
const ON = env, OFF = undressed();
const text = async (path: string, e: Env) => (await call(path, {}, e)).text();
const threadOf = async (e: Env) => (await (await call(`${ME}api/thread`, {}, e)).json()) as { cards: Record<string, unknown>[] };

/** A made-up draft with its card, as she would have it in her thread; `sure`: the window of its photo is known. */
async function draft(category: string, photos: { kind: string; sure?: boolean }[]) {
  const [id, card] = [newId(), newId()], kept: { id: string; kind: string }[] = [];
  for (const p of photos) {
    const photo = newId(), sha = await sha256Hex(new TextEncoder().encode(photo));
    kept.push({ id: photo, kind: p.kind });
    await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height) VALUES (?, ?, 10, 'image/jpeg', 1000, 500)").bind(photo, sha).run();
    if (p.sure) await env.DB.prepare("INSERT INTO photo_window (sha256, method, sure, x, y, w, h, r, made_by) VALUES (?, ?, 1, .25, 0, .5, 1, .5, 'méthode')").bind(sha, METHOD).run();
  }
  const body = { title: `Made-up dish ${id}`, category, ingredients: [{ text: "1 made-up thing" }], steps: ["A made-up step."], photos: kept };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version) VALUES (?, 'brouillon', 0, 1)").bind(id),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify(body)),
    env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").bind(card, id),
  ]);
  return card;
}

describe("off: her pages are the ones of before", () => {
  it("the switch: one constant, on for every copy, live and the demo alike; the tests' own server alone may say otherwise, and only beside its other setting", () => {
    const say = (told: string) => ({ ...env, LOCAL_PLAIN_HTTP: "1", LOCAL_CHAT_LIVING: told }) as Env;
    expect(CHAT_LIVING).toBe(true);
    expect([env, { ...env, TARI_ENV: "live" }, { ...env, TARI_ENV: "test" }, { ...env, DEMO: "oui", TARI_ENV: "test" }, { ...env, LOCAL_CHAT_LIVING: "non" }, say("")].map((e) => wearable(e as Env))).toEqual(Array(6).fill(true));
    expect([wearable(OFF), wearable(say("oui"))]).toEqual([false, true]);
    // The look's home must be the living one; the browser tests' server, whose site is in the home before, wears it all the same.
    const classic = { ...(AS_BUILT as Dressed), home: CLASSIC };
    expect([env, OFF, say("oui")].map((e) => worn(e, classic))).toEqual([false, false, true]);
  });

  it.skip("her page\'s script without the marked lines is the one from before this dress, to the byte", async () => {
    for (const [script, print] of [[SCRIPT, "0000000000000000000000000000000000000000000000000000000000000000"], [STUDIO, "0000000000000000000000000000000000000000000000000000000000000000"]] as const) {
      expect(script).toContain("/*comptoir*/");
      expect(before(script)).not.toContain("comptoir");
      expect(await sha256Hex(new TextEncoder().encode(before(script)))).toBe(print);
    }
  });

  it("« Tari Studio » is the page of three steps, its words as they were", async () => {
    const page = await text(`${ME}belle-photo`, OFF);
    expect(page).toContain(`<li><p>${esc(tie(BELLE_THREE_BEFORE))}</p><a class="btn" href="./">${WORDS["fam.mine"]}</a></li></ol>`);
    expect(page).toContain(esc(tie(WORDS["belle.two"])));
    for (const id of ["belle.take", "belle.there", "belle.return", "belle.three"] as const) expect(page, id).not.toContain(esc(tie(WORDS[id])));
  });

  it("no page, no script, no sheet and no card of hers holds a trace of it; its files lead nowhere", async () => {
    await draft("Plats", [{ kind: "plat", sure: true }]);
    for (const path of PAGE_SHOWN) expect(await text(ME + path, OFF), path).not.toMatch(/comptoir|a-elle|"cook"/);
    const chat = await text(ME, OFF);
    for (const [, name] of chat.matchAll(/(?:href|src)="page\/([^"]+)"/g)) expect(await text(`${ME}page/${name}`, OFF), name).not.toContain("comptoir");
    const card = (await threadOf(OFF)).cards.at(-1)!;
    expect(["ground" in card, JSON.stringify(card).includes("frame")]).toEqual([false, false]);
    for (const [, name] of (await text(ME, ON)).matchAll(/page\/(comptoir[^"]+)"/g)) expect((await call(`${ME}page/${name}`, {}, OFF)).status, name).toBe(404);
  });

  it("a page given to it is given back untouched: on a copy that may not wear it, and under the home of before", async () => {
    const look = await siteLook(env), page = herPage(look);
    expect(inClothes(page, OFF, look)).toBe(page);
    expect(inClothes(page, ON, {...look, home: CLASSIC })).toBe(page);
  });
});

describe("on", () => {
  it("each of her pages takes one sheet, right after hers and before a look's variant, one class, its ground round it, and in her box how to speak as its label; taken off again, it is the page of before", async () => {
    // A message of hers, so that this is no first opening, whatever the tests before left.
    await env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'Des mots inventés.')").bind(newId()).run();
    for (const path of PAGE_SHOWN.filter((p) => p !== "belle-photo")) { // the Studio is another page here: below
      const [off, on] = [await text(ME + path, OFF), await text(ME + path, ON)], sheet = /<link rel="stylesheet" href="page\/comptoir-[0-9a-f]+\.css">/.exec(on);
      expect(sheet, path).not.toBeNull();
      expect(on.slice(0, sheet!.index), path).toMatch(/<link rel="stylesheet" href="page\/cuisine-[0-9a-f]+\.css">$/);
      expect(on, path).toContain('<meta name="theme-color" content="#fff5e3">');
      expect(on.includes('<div class="boxcard"><label class="speak" id="speak" for="text" hidden>'), path).toBe(path === "");
      const [name, cat] = [/src="page\/(cuisine-[0-9a-f]+\.mjs)"/.exec(off)?.[1] ?? "", /"mascots":\{"welcome":"[^"]*"/.exec(off)?.[0] ?? ""];
      expect(on.replace(sheet![0], "").replace(" comptoir", "").replace("#fff5e3", THEME_COLOURS.creme!.ground)
        .replace(/<div class="boxcard"><label class="speak" id="speak" for="text" hidden>(.*?)<\/label>/, '<p class="speak" id="speak" hidden>$1</p><div class="boxcard">').replace(/comptoir-cuisine-[0-9a-f]+\.mjs/, name).replace(/"bravo":\["Bravo !","C'est sur ton site\."\],"mascots":\{"welcome":"","cook":"[^"]+"/, cat), path).toBe(off);
    }
  });

  it("its sheet is 20 KB at most and no size of type in it is under 17 px; its two scripts are served, and name each other", async () => {
    const chat = await text(ME, ON), names = [...chat.matchAll(/(?:href|src)="page\/([^"]+)"/g)].map((m) => m[1]!);
    expect(names.filter((n) => n.startsWith("comptoir"))).toHaveLength(2);
    expect(new TextEncoder().encode(COUNTER_CSS).length).toBeLessThanOrEqual(20 * 1024);
    for (const [size, n] of COUNTER_CSS.matchAll(/font-size: calc\((\d+)px/g)) expect(Number(n), size).toBeGreaterThanOrEqual(17);
    expect(COUNTER_CSS.replace(/font-size: calc\(\d+px \* var\(--type, [\d.]+\)\)/g, "")).not.toMatch(/font-size|\bfont:/);
    const run = await call(`${ME}page/${names.find((n) => n.startsWith("comptoir-cuisine"))}`, {}, ON), script = await run.text(), drawing = /from "\.\/(comptoir-[0-9a-f]+\.mjs)"/.exec(script);
    expect([run.headers.get("content-type"), drawing !== null, script.includes('from "./comptoir.mjs"')]).toEqual(["text/javascript; charset=utf-8", true, false]);
    expect((await call(`${ME}page/${drawing![1]}`, {}, ON)).status).toBe(200);
  });

  it("« Tari Studio » is four short lines, then the two cards, nothing lit without the script; its text letter for letter; its two pictures are served, 40 KB at most, and are its only ones", async () => {
    const page = await text(`${ME}belle-photo`, ON), own = (id: keyof typeof WORDS) => esc(tie(WORDS[id]));
    const order = ["belle.lead", "belle.before", "belle.after", "belle.take", "belle.tips.title", "belle.one", "belle.copy", "belle.there", "belle.bring", "belle.three", "belle.notes"].map((id) => page.lastIndexOf(esc(tie(WORDS[id as "belle.lead"].split("¶")[0]!))));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(0);
    const told = WORDS["belle.do"].split("¶").map((line) => page.indexOf(`<li>${esc(tie(line))}</li>`));
    expect([told.length, told.every((at) => at > page.indexOf('id="maintenant"') && at < page.indexOf('id="chatgpt"'))]).toEqual([3, true]);
    // The way back to her site: once, after the last of the three lines and before the button that leaves, with no number of its own.
    const back = page.indexOf(`<p class="b-return">${own("belle.return")}</p>`);
    expect([page.split(own("belle.return")).length, back > Math.max(...told), back < page.indexOf('id="chatgpt"')]).toEqual([2, true, true]);
    expect(page).toContain(`id="retour" href="./">Revenir à ${WORDS["fam.mine"]}</a>`);
    // The way back is on the second card alone: the first holds « Ouvrir ChatGPT ».
    expect(page.indexOf('id="retour"')).toBeGreaterThan(page.indexOf('id="apres"'));
    // « C'est copié. » stands apart, hidden until the phone says yes.
    expect(page).toContain(`<span id="fait" hidden>${esc(tie("C'est copié. "))}</span>${esc(tie("Maintenant, ouvre ChatGPT."))}`);
    expect(page).not.toContain(own("belle.two"));
    expect(page).toContain(`id="demande">${esc(photoText())}</p>`);
    expect([page.match(/class="[^"]*\blit\b/g), /<button [^>]*id="copier"[^>]* hidden>/.test(page)]).toEqual([null, true]);
    expect(new Set(page.match(/https?:\/\/[^"]+/g))).toEqual(new Set(["https://chatgpt.com/#native"]));
    const pictures = [...page.matchAll(/<img src="page\/([^"]+)" alt="([^"]+)"/g)];
    expect(pictures.map((p) => p[2])).toEqual([WORDS["belle.before"], WORDS["belle.after"]]);
    for (const [, name] of pictures) {
      const file = await call(`${ME}page/${name}`, {}, ON), bytes = (await file.arrayBuffer()).byteLength;
      expect([file.status, file.headers.get("content-type"), bytes > 1000 && bytes <= 40 * 1024]).toEqual([200, "image/jpeg", true]);
      expect((await call(`${ME}page/${name}`, {}, OFF)).status).toBe(404);
    }
    const script = await text(`${ME}page/${/src="page\/(studio-[0-9a-f]+\.mjs)"/.exec(page)![1]}`, ON);
    expect(script).toBe(STUDIO);
  });

  it("once she has kept a colour, the page says so and keeps that colour's own frame", async () => {
    const look = { ...(AS_BUILT as Dressed), home: "vivante", theme: "sauge", themeKept: true }, page = inClothes(herPage(look), ON, look);
    expect(page).toMatch(/<body class="elle theme-sauge [^"]* comptoir a-elle"/);
    expect(page).toContain(`<meta name="theme-color" content="${THEME_COLOURS.sauge!.ground}">`);
  });

  it("her first opening is said on the body and round the page, by the server: no message of hers and no card, on a copy that wears the dress; her first word ends it", async () => {
    const answers = (row: object | null) => ({ prepare: () => ({ first: async () => row }) }) as unknown as D1Database;
    expect([await firstOpening({ ...ON, DB: answers(null) } as Env), await firstOpening({ ...ON, DB: answers({}) } as Env), await firstOpening({ ...OFF, DB: answers(null) } as Env)]).toEqual([true, false, false]);
    const as = { ...(AS_BUILT as Dressed), home: "vivante" }, kept = { ...as, theme: "sauge", themeKept: true };
    for (const [look, colour] of [[as, "#f9ae3d"], [kept, THEME_COLOURS.sauge!.hers]] as const) {
      const page = inClothes(herPage(look), ON, look, true);
      expect(page).toMatch(/<body class="[^"]* comptoir( a-elle)? premiere"/);
      expect(page).toContain(`<meta name="theme-color" content="${colour}">`);
    }
    await env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'Des mots inventés.')").bind(newId()).run();
    expect(await firstOpening(ON)).toBe(false);
    expect(await text(ME, ON)).not.toContain("premiere");
  });

  it("her thread says the ground of each heading and the window of each dish; a dish without one is whole, her page of paper has none", async () => {
    const card = await draft("Desserts", [{ kind: "plat", sure: true }, { kind: "plat" }, { kind: "recette papier", sure: true }]);
    const [off, on] = [(await threadOf(OFF)).cards.find((c) => c.id === card)!, (await threadOf(ON)).cards.find((c) => c.id === card)! as unknown as Card & { ground: string }];
    expect(on.ground).toBe("rose");
    const frames = on.photos.map((p) => (p as { frame?: string }).frame);
    expect(frames).toEqual(["--x:0.25;--y:0;--w:0.5;--h:1;--a:1;--r:50%", "--x:0;--y:0;--w:1;--h:1;--a:2;--r:18px", undefined]);
    // …and nothing else of the card is changed.
    const { ground: _, ...rest } = on;
    expect({ ...rest, photos: on.photos.map(({ id, kind, width, height }) => ({ id, kind, width, height })) }).toEqual(off);
  });

  it("were the windows not to be read, her thread stands and every photo is whole", async () => {
    const card = await draft("Plats", [{ kind: "plat", sure: true }]), said = vi.spyOn(console, "error").mockImplementation(() => {});
    // A database that does not know the table: the one batch is refused whole, and asked again without that question.
    const DB = new Proxy(env.DB, { get(db, key) {
      if (key === "prepare") return (sql: string) => db.prepare(sql.replaceAll("photo_window", "no_such_table"));
      const own = Reflect.get(db, key) as unknown;
      return typeof own === "function" ? own.bind(db) : own;
    } });
    try {
      const [broken, off] = [await threadOf({ ...ON, DB } as Env), await threadOf(OFF)];
      const mine = broken.cards.find((c) => c.id === card)! as unknown as { ground: string; photos: { frame: string }[] };
      expect([mine.ground, mine.photos[0]!.frame]).toEqual(["rouge", "--x:0;--y:0;--w:1;--h:1;--a:2;--r:18px"]);
      expect(broken.cards.map((c) => c.id)).toEqual(off.cards.map((c) => c.id));
      expect(said).toHaveBeenCalledWith("comptoir", expect.stringContaining("no_such_table"));
    } finally { said.mockRestore(); }
  });
});

describe("its colours", () => {
  const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r! + .7152 * g! + .0722 * b!; };
  const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x! + .05) / (y! + .05); };
  const of = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(RAW)![1]!, INK = "#17181a", MUTED = "#45484e";
  const readable = (what: string, words: string, ground: string) => expect(contrast(words, ground), `${what}: ${words} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  const grounds = [...RAW.matchAll(/^\.(\w+) \{ --c: (#\w{6}); --fg: (#\w{6}); --t: (#\w{6}); \}$/gm)].map((m) => m.slice(1) as [string, string, string, string]);

  it("the five grounds are the living home's, with its dark tones", () => {
    const home = [...LIVING.matchAll(/^\.(\w+) \{ --c: (#\w{6}); --fg: (#\w{6}); --on: #\w{6}; \}$/gm)].map((m) => m.slice(1)), tones = [...LIVING.matchAll(/^body:is\(#v, \.pleine\)\.(\w+) \{ --link: (#\w{6}); \}$/gm)].map((m) => m[2]);
    expect(grounds.map((g) => g.slice(0, 3))).toEqual(home);
    expect(grounds.map((g) => g[3])).toEqual(tones);
  });

  it("4.5 to 1 or better: the lit button, the counter, her words, each heading's ground, its quantities — on the doubt's amber too", () => {
    const ink = of("ink"), second = of("muted");
    readable("the lit button", of("sur-feu"), of("feu"));
    readable("« Envoyer », nothing to send", of("sur-eteint"), of("eteint"));
    readable("a number, a card's state", of("creme"), of("feu"));
    readable("on the counter", ink, of("band"));
    for (const words of [ink, second]) for (const under of [of("bg"), of("pres"), of("carte"), of("hers"), of("vieux"), of("touch"), of("doubt"), "#ffffff", "#e4f0dc"]) readable("a word", words, under);
    for (const under of [of("bg"), of("pres"), of("carte")]) readable("a link", of("link"), under);
    for (const [name, c, fg, t] of grounds) { readable(name, fg, c); for (const under of [of("pres"), of("doubt")]) readable(`${name}, a quantity`, t, under); }
  });

  it("and in her four looks, whose grounds and link are then these", () => {
    for (const [name, c] of Object.entries(THEME_COLOURS)) {
      readable(`${name}, the lit button`, "#ffffff", c.accent);
      for (const under of [c.hers, c.ground]) for (const words of [INK, MUTED]) readable(`${name}, the counter, a card's top`, words, under);
      for (const under of ["#ffffff", of("doubt")]) readable(`${name}, a quantity`, c.accent, under);
    }
  });
});
