// The pages that lead nowhere in the living home's dress (design/decisions.md: src/lost.ts): the same
// words and the same one way back, the orange or her colour, the cat on the recipe taken back alone.

import { describe, expect, it } from "vitest";
import { AS_BUILT, THEME_COLOURS } from "../src/dress";
import { faultPage, missingPage, type Dressed } from "../src/readers";
import { WORDS } from "../src/words";
import { anon } from "./helpers";

const LIVING: Dressed = { ...AS_BUILT, home: "vivante" };
const frame = (page: string) => /<meta name="theme-color" content="([^"]+)">/.exec(page)![1];
const PAGES = { missing: [missingPage(false, LIVING), WORDS["readers.missing"]], gone: [missingPage(true, LIVING), WORDS["readers.gone"]], fault: [faultPage(), WORDS["readers.fault"]] } as const;

describe("the pages that lead nowhere", () => {
  it.each(Object.entries(PAGES))("%s: its sentence, one way back and nothing else to touch, on the orange, page and frame", (_, [page, words]) => {
    expect(page).toContain(`<p class="group emptyline">${words.replace("n'", "n’")}</p><a class="group backrow" href="/">${WORDS["fam.back"]}</a></main></body>`);
    expect(page.match(/<a |<button|<input/g)).toHaveLength(1);
    expect([frame(page), page.includes(":root { --ground: #f9ae3d;")]).toEqual(["#f9ae3d", true]);
    expect(page).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(page).not.toMatch(/<link|<script|\/cuisine/);
  });

  it("the cat stands on the recipe taken back alone, right above the sentence; the site's name on the two others, still the heading", () => {
    expect(PAGES.gone[0]).toMatch(/<main class="page nothing"><img class="mascot mascot-gone"[^>]*width="120" height="120"><p /);
    expect(PAGES.gone[0]).not.toContain("<h1");
    for (const [page] of [PAGES.missing, PAGES.fault]) {
      expect(page).toContain(`<main class="page nothing"><h1>${WORDS["fam.title"]}</h1><p `);
      expect(page).not.toContain("<img");
    }
  });

  it("her colour once she kept one, but for the fault; her name for the site, escaped", () => {
    const kept: Dressed = { ...LIVING, theme: "sauge", themeKept: true, title: "Made-up <b> & co" };
    expect(frame(missingPage(false, kept))).toBe(THEME_COLOURS.sauge!.hers);
    expect(missingPage(false, kept)).toContain("<h1>Made-up &lt;b&gt; &amp; co</h1>");
    expect(frame(missingPage(false, { ...kept, themeKept: false }))).toBe("#f9ae3d");
  });

  it("they follow the home's switch: a look that names the home before has its page as it was; an address no page reads a look for has the site's own", async () => {
    expect(missingPage(false, { ...AS_BUILT, home: "classique" })).toContain('<body class="recipe ');
    const page = await (await anon("/made-up-nowhere")).text();
    expect(page).toContain('<body class="perdue">');
  });
});
