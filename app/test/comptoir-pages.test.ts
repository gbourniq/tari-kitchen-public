// The plain pages of hers and the page to sign in, in the living dress (design/decisions.md):
// their two sheets light no button and move nothing, at most one button is lit on each page, every ink is 4.5 to 1 on
// its ground, in her four looks too, and no size of type is under 17 px. What they draw is the browsers' to see. Every
// wish and every film is made up.

import { beforeAll, describe, expect, it } from "vitest";
import { agentPage } from "../src/agent-page";
import { COUNTER_CSS, tight } from "../src/comptoir";
import DOOR from "../src/comptoir-door.css";
import PAGES from "../src/comptoir-pages.css";
import SHEET from "../src/comptoir.css";
import { AS_BUILT, THEME_COLOURS } from "../src/dress";
import { herPage, menuPage, wishesPage } from "../src/her-page";
import type { Film } from "../src/videos";
import { videosPage } from "../src/videos-page";
import type { HerWish } from "../src/wishes";
import { addHerKey, anon } from "./helpers";

beforeAll(addHerKey);

const bare = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const BOTH = [["comptoir-pages.css", bare(PAGES)], ["comptoir-door.css", bare(DOOR)]] as const;

/** What stands outside every brace: the heads of the outermost blocks. */
function outermost(css: string): string[] {
  const heads: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === "{" && depth++ === 0) heads.push(css.slice(from, i).trim());
    if (css[i] === "}" && --depth === 0) from = i + 1;
  }
  return heads;
}

describe("the two sheets", () => {
  it("are for the screen alone, move nothing, and light no button: the one lit button is comptoir.css's", () => {
    for (const [name, css] of BOTH) {
      expect(outermost(css).length, name).toBeGreaterThan(0);
      for (const head of outermost(css)) expect(head, name).toMatch(/^@media screen\b/);
      expect(css, name).not.toMatch(/animation|transition|transform|@keyframes/);
      expect(css, name).not.toMatch(/background[^;{}]*var\(--(feu|main)\)/);
    }
  });

  it("set no size of type under 17 px, and none in a shorthand; as served, hers stay within 20 KB", () => {
    for (const [name, css] of BOTH) {
      expect(css, name).not.toMatch(/\bfont:/);
      for (const [rule, size] of css.matchAll(/font-size:\s*([0-9.]+)px/g)) expect(Number(size), `${name}: ${rule}`).toBeGreaterThanOrEqual(17);
    }
    expect(new TextEncoder().encode(COUNTER_CSS).length).toBeLessThanOrEqual(20 * 1024);
  });

  it("as served, lose the spaces round a brace or a semicolon, never one in quotes or in a url()", () => {
    expect(tight(`@media (x) { .a > .b { content: "a ; { b } "; margin: 0 -8px; } .c { background: url(data:x; y { z ) ; content: ' ; ' } }`))
      .toBe(`@media (x){.a > .b{content: "a ; { b } ";margin: 0 -8px;}.c{background: url(data:x; y { z );content: ' ; '}}`);
  });
});

describe("one lit button at most", () => {
  /** What comptoir.css lights outside her thread; a card of the thread is comptoir.spec's. */
  const LIT = [".send.ready", ".w-look li:first-child > .w-see"];
  const lit = async (page: string) => {
    let n = 0;
    const counting = LIT.reduce((r, selector) => r.on(selector, { element() { n++; } }), new HTMLRewriter());
    await counting.transform(new Response(page)).text();
    return n;
  };
  const wish = (i: number, tag: HerWish["tag"]): HerWish => ({ id: `made-up-${i}`, text: "Un souhait inventé", summary: "", at: "2026-12-26T10:00:00.000Z", tag, look: tag === "look" ? `essai-${i}` : null, canDrop: false });
  const film: Film = { title: "Un film inventé", sha256: "aa".repeat(32), bytes: 1000, seconds: 90, width: 720, height: 1280, day: "2026-12-26", picture: null, words: ["Des mots inventés."] };

  it("« Mes souhaits » with three looks to see lights the newest alone", async () => {
    for (const selector of LIT) expect(SHEET).toContain(selector);
    const page = wishesPage([wish(1, "look"), wish(2, "look"), wish(3, "look"), wish(4, "noted"), wish(5, "kept")]);
    expect(page.match(/class="btn main w-see"/g)).toHaveLength(3);
    expect(await lit(page)).toBe(1);
  });

  it("« Mes vidéos », her agent's page, « Menu », her chat as it opens and the page to sign in light none", async () => {
    const door = await (await anon("/porte")).text();
    for (const [name, page] of [["videos", videosPage([film, film], AS_BUILT)], ["agent", agentPage()], ["menu", menuPage(2, AS_BUILT, 2)], ["chat", herPage(AS_BUILT)], ["door", door]] as const) {
      expect(page.length, name).toBeGreaterThan(500);
      expect(await lit(page), name).toBe(0);
    }
  });
});

describe("the colours", () => {
  const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r! + .7152 * g! + .0722 * b!; };
  const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x! + .05) / (y! + .05); };
  const of = (css: string, name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)![1]!;
  const readable = (what: string, words: string, ground: string, least = 4.5) => expect(contrast(words, ground), `${what}: ${words} on ${ground}`).toBeGreaterThanOrEqual(least);
  const INK = "#17181a", MUTED = "#45484e", BUBBLE = "#ffdc9c";

  it("the pages' inks on their grounds: a card, near white, the site's cream, her words on the example's card, a mark, a number", () => {
    const encre = of(SHEET, "ink"), grounds = [of(SHEET, "carte"), of(SHEET, "pres"), of(SHEET, "bg")];
    for (const ground of grounds) for (const words of [encre, of(SHEET, "muted"), of(SHEET, "link")]) readable("a page", words, ground);
    readable("her words on the example's card", INK, BUBBLE);
    readable("a mark, a film that does not open", INK, of(SHEET, "doubt"));
    readable("a number", of(SHEET, "creme"), encre);
    readable("the thumb given", of(SHEET, "feu"), of(SHEET, "carte"), 3);
  });

  it("and in her four looks", () => {
    for (const [name, c] of Object.entries(THEME_COLOURS)) {
      for (const under of [c.hers, c.ground, "#ffffff"]) for (const words of [INK, MUTED]) readable(name, words, under);
      readable(`${name}, a number`, "#ffffff", INK);
      readable(`${name}, the thumb given`, c.accent, c.hers, 3);
    }
  });

  it("the page to sign in keeps its orange whatever she keeps: what is read on it, on its keys, and on a key held", () => {
    expect(DOOR).not.toMatch(/--hers|a-elle/);
    for (const words of [of(DOOR, "ink"), of(DOOR, "muted"), of(DOOR, "link")]) for (const under of [of(DOOR, "bg"), of(DOOR, "paper"), of(DOOR, "touch")]) readable("the door", words, under);
  });
});
