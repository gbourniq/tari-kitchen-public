// The top of the home (design/decisions.md) as the server sends it: the band and its cat, the frame's
// colour, and that nothing of the title, the door, changes. What is drawn of it is e2e/home-top.spec.ts's. Made up.

import { describe, expect, it } from "vitest";
import { AS_BUILT, readersGround } from "../src/dress";
import { homePage, look, missingPage, recipePage } from "../src/readers";
import { MASCOTS, cookPath, mascotFile } from "../src/install";
import { readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";
import { call } from "./helpers";

const made = (n: number) => ({ id: `made-up-${n}`, slug: `made-up-${n}`, photos: [],
  body: { ...readBody({}), title: `Made-up dish ${n}`, category: "Plats" } }) as unknown as Published;
const book = (n: number) => Array.from({ length: n }, (_, i) => made(i + 1));
const VISITOR = { signedIn: false };
const frame = (page: string) => /<meta name="theme-color" content="([^"]+)">/.exec(page)![1];
const BAND = "#f7cb85";

describe("the band and the cat", () => {
  it("the phone's frame takes the band's colour on the home from its first recipe; the empty home and every other page as before", () => {
    for (const theme of ["gris", "creme", "sauge", "brique"]) {
      const look = { ...AS_BUILT, theme };
      for (const n of [1, 4]) expect(frame(homePage(book(n), VISITOR, look))).toBe(BAND);
      for (const page of [homePage([], VISITOR, look), recipePage(made(1), VISITOR, look), missingPage(true, look)]) expect(frame(page)).toBe(readersGround(look));
    }
  });

  it("the cat is in the stylesheet alone, behind the title: the page holds no picture of him, and the title's markup is the door as it was", () => {
    const page = homePage(book(4), VISITOR);
    expect(page).toContain(`<div class="titleline" id="titre"><h1 class="large">${WORDS["fam.title"]}</h1></div><div class="hfind"`);
    expect(page).not.toContain("cook");
  });

  it.skip("his file is the drawn source's, served as the site's other pictures are: its own address, kept for good; never the original", async () => {
    expect(cookPath()).toMatch(/^\/mascot\/cook-[0-9a-f]+\.webp$/);
    const res = await call(cookPath());
    expect([res.status, res.headers.get("content-type"), res.headers.get("cache-control")]).toEqual([200, "image/webp", "public, max-age=31536000, immutable"]);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WEBP");
    expect(bytes.length).toBe(22314);
    expect(mascotFile("cook-0.webp")).toBeNull();
    expect(Object.keys(MASCOTS)).not.toContain("cook");
  });

  it("the stylesheet: the band under a home with a recipe alone, its heights, the strip at the top, his paws over the box, nothing on paper", async () => {
    const css = await look().text();
    expect(css).toContain(`url(${cookPath()})`);
    for (const rule of ["#f7cb85", "env(safe-area-inset-top)", "calc(124px + var(--safe))", "calc(98px + var(--safe))", "calc(108px + var(--safe))", "calc(131px + var(--safe))", "clip-path:"]) expect(css, rule).toContain(rule);
    // Every rule of the band hangs on a home that lists a recipe: the empty home keeps its own cat, alone.
    const band = css.slice(css.indexOf("/* The top of the home"), css.indexOf("/* The top of the home: end"));
    for (const [, selector] of band.matchAll(/(?:^|\})\s*([^@{}\/]+)\{/g)) for (const one of selector!.split(",")) {
      if (/\.titleline|\.hfind|\.bar/.test(one)) expect(one, one).toMatch(/:has\((?:> \.page > )?\.cat\)|:has\(> \.cat\)/);
    }
  });
});

describe("the zoom (design/decisions.md, v2.166, D)", () => {
  const photo = (n: number, kind = "plat") => ({ ...made(n), photos: [{ id: String(n).padStart(32, "0"), kind, width: 800, height: 600 }] }) as unknown as Published;

  it("every photo of the home that opens a recipe stands in a frame; a recipe's own page has none", () => {
    const page = homePage([photo(1), photo(2, "recette papier")], VISITOR);
    expect(page).toContain(`<span class="thumb dish pz"><img src="/photo/${"1".padStart(32, "0")}.jpg" alt="" width="72" height="72"></span>`);
    expect(page).toContain(`<span class="thumb paper pz"><img `);
    expect(recipePage(photo(1), VISITOR)).not.toMatch(/class="[^"]*\bpz"/);
  });

  it("with a mouse alone, on the home alone; with motion reduced, the colour alone", async () => {
    const css = await look().text();
    const moves = css.slice(css.indexOf("@media(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)"));
    expect(moves).toContain(".home a:hover .pz img { transform:scale(1.04) }");
    expect(css.match(/scale\(1\.04\)/g)).toHaveLength(1);
    expect(css).toContain("transition:transform .45s cubic-bezier(.2,.7,.2,1)");
    expect(css).toContain(".home a:hover :is(.rtitle,.cvtitle) { color:var(--link) !important }");
  });
});
