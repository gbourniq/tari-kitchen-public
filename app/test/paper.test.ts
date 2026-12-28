// A photographed page of paper on a recipe (app/src/paper.ts; design/decisions.md): which pages get its rules and its script, in both homes, and
// that a recipe without one is the same to the byte. How it opens is a browser's to say (e2e/living.spec.ts). All made up.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { lookAs, recipePage, type Reader } from "../src/readers";
import { CLASSIC, SITE_HOME, otherRecipe } from "../src/living";
import SHEETS from "../src/page/sheets.mjs";
import { withPaper } from "../src/paper";
import { readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";

const VISITOR: Reader = { signedIn: false }, PAGE = "recette papier";
const recipe = (kinds: (string | null)[], more: object = {}): Published => ({
  id: "made-up", slug: "made-up", body: { ...readBody({}), title: "Made-up tart", category: "Desserts", ingredients: [{ text: "Made-up salt", unsure: false }], steps: ["A made-up step."], ...more },
  photos: kinds.map((kind, i) => ({ id: String(i + 1).padStart(32, "0"), kind, width: 900, height: 1200 })),
}) as unknown as Published;
const HOMES = [SITE_HOME, CLASSIC];
async function drawn(r: Published, home: string, reader = VISITOR) {
  const ctx = createExecutionContext(), look = { ...lookAs(env, null), home }, page = await otherRecipe(env, ctx, r, look, recipePage(r, reader, look));
  await waitOnExecutionContext(ctx);
  return page;
}

describe("a page of paper on a recipe", () => {
  it.each(HOMES)("%s: wherever it stands among the photos, its rules and its script once, and no line more under the name (v2.192 B)", async (home) => {
    for (const kinds of [[PAGE], [PAGE, "plat"], [PAGE, PAGE], ["plat", PAGE], ["plat", "plat", PAGE, PAGE]]) {
      const page = await drawn(recipe(kinds, { time: "1 h" }), home);
      expect(page.match(/<style id="papier">/g)).toHaveLength(1);
      expect(page).toContain(`\nsheets("${WORDS["todo.close"]}");`);
      expect(page.match(/<img [^>]*class="paper"/g)).toHaveLength(kinds.filter((k) => k === PAGE).length);
      expect(page).not.toMatch(/sur-papier|Voir la recette sur papier/);
    }
  });

  it("no page of paper: the very same page, whatever it holds; nor anything of it for a title that looks like the markup", async () => {
    for (const kinds of [[], ["plat"], ["plat", "plat"], [null]]) for (const home of HOMES) expect(await drawn(recipe(kinds), home)).not.toMatch(/papier|feuilles/);
    expect(withPaper("A MADE-UP PAGE", recipe(["plat"]).photos)).toBe("A MADE-UP PAGE");
    const odd = await drawn(recipe(["plat", PAGE], { title: "Made-up $& $1 <b>" }), SITE_HOME);
    expect(odd).toContain("Made-up $&amp; $1 &lt;b&gt;</h1>");
    expect(odd.match(/<h1/g)).toHaveLength(1);
  });

  it("in the head alone, so that what she cooks by is not touched; no comment sent, no library, nothing asked of anyone", async () => {
    const page = await drawn(recipe(["plat", PAGE]), SITE_HOME), [head, body] = page.split("</head>") as [string, string];
    expect(head).toContain("function sheets(");
    expect(body).not.toMatch(/function sheets|id="papier"/);
    expect(head).not.toMatch(/@ts-check|\/\*\*/);
    expect(SHEETS).not.toMatch(/fetch\(|\bimport |https?:/);
  });
});
