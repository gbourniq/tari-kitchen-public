// The legal line at the foot of the home (design/decisions.md: src/legal.ts).

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { AS_BUILT } from "../src/dress";
import { homeOf, type Dressed } from "../src/readers";
import { newId } from "../src/ids";
import { readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";
import { COOKIE, ME, addHerKey, anon, classicHome, siteHome } from "./helpers";

const SAID = "Mentions légales : site personnel, édité à titre non professionnel. Hébergeur : Cloudflare, Inc., 101 Townsend St., San Francisco, CA 94107, États-Unis.";
const FOOT = `<footer class="legal"><p>${SAID}</p></footer>`;
const SIGNED = { headers: { cookie: COOKIE } }, DEMO = { ...env, TARI_ENV: "test", DEMO: "oui" } as unknown as Env;
const made = (n: number) => ({ id: `made-up-${n}`, slug: `made-up-${n}`, photos: [], body: { ...readBody({}), title: `Made-up dish ${n}`, category: "Plats" } }) as unknown as Published;
const drawn = (n: number, reader: object, look: Partial<Dressed> = {}) => homeOf(env, null, { all: Array.from({ length: n }, (_, i) => made(i)), firsts: [], reader: { signedIn: false, ...reader }, look: { ...AS_BUILT, home: "vivante", ...look } }, () => "TODAY");

beforeAll(addHerKey);

describe("the legal line", () => {
  it("is the last thing on the home, once and to the letter: full and empty, hers and a visitor's, on the demo and its first day too", async () => {
    expect(WORDS["fam.legal"]).toBe(SAID);
    for (const n of [0, 1, 5]) for (const signedIn of [false, true]) {
      const page = await drawn(n, { signedIn });
      expect(page.split(FOOT), `${n}, ${signedIn}`).toHaveLength(2);
      expect(page.indexOf(FOOT)).toBe(page.indexOf("</main>") + "</main>".length); // outside what a search hides
    }
    for (const page of [await anon("/"), await anon("/", SIGNED), await anon("/", {}, DEMO), await anon("/accueil-vide", SIGNED, DEMO)]) expect((await page.text()).split(FOOT)).toHaveLength(2);
    await classicHome();
    expect((await (await anon("/")).text()).split(FOOT)).toHaveLength(2);
    await siteHome();
  });

  it("holds nothing to touch, no name of a person, no email, no phone; an iPhone is told not to make the address a link", async () => {
    expect(FOOT).not.toMatch(/<a |<button|href|onclick|Tari|@|\+?\d[\d .]{8,}/i);
    expect(await drawn(5, {})).toContain('<meta name="format-detection" content="address=no">');
  });

  it("its own strip and ink; in a colour she kept, the site's; never printed", async () => {
    expect(await drawn(5, {})).toContain("{ --foot: #fff5e3; --foot-ink: #5a463b; }");
    expect(await drawn(5, {}, { theme: "sauge", themeKept: true })).toContain("{ --foot: var(--bg); --foot-ink: var(--muted); }");
    expect(await drawn(5, {})).toContain("@media print { .legal { display: none; } }");
  });

  it("is on the home alone: not in a look's card, on a recipe, on a page that leads nowhere, on the code screen or in her section", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES ('made-up-l', 'publiée', 1, 1, 1, 'made-up-legal')"),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES ('made-up-l', 1, ?, 'made up')").bind(JSON.stringify({ title: "Made-up", category: "Plats", photos: [] })),
    ]);
    const look = newId();
    await env.DB.prepare("INSERT INTO look (id, title, proposed_by) VALUES (?, 'Made-up', 'lui')").bind(look).run();
    for (const path of ["/recette/made-up-legal", "/made-up-nowhere", "/porte", ME, `/?apercu=${look}`]) {
      const page = await (await anon(path, path === "/porte" ? {} : SIGNED)).text();
      expect(page, path).toContain("<!doctype html>");
      expect(page, path).not.toContain("Mentions légales");
    }
  });
});
