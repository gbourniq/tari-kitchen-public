// A drawing in the place of the letter (app/src/drawing.ts; design/decisions.md, 8): both homes' rows,
// the file's address, and the letter whenever the file is not there. Which drawing is test-node/drawing.test.ts's.
// Every recipe and every file here is made up.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DRAWINGS, drawingPath, letterThumb, type Drawing } from "../src/drawing";
import { DRAWING_FILES } from "../src/drawing-files";
import { homeOf, homePage, lookAs, type Reader } from "../src/readers";
import { readBody, type Published } from "../src/recipes";
import { COOKIE, addHerKey, anon } from "./helpers";

beforeAll(addHerKey);

const SHIPPED = { ...DRAWING_FILES };
/** Only the named drawings' files are there, made up. */
function files(...names: readonly Drawing[]): void {
  for (const name of DRAWINGS) delete DRAWING_FILES[name];
  for (const name of names) DRAWING_FILES[name] = btoa(`made-up ${name}`);
}
afterEach(() => { files(); Object.assign(DRAWING_FILES, SHIPPED); });

const recipe = (n: number, title: string, category: string, kind: string | null = null): Published => ({
  id: `made-up-${n}`, slug: `made-up-${n}`, body: { ...readBody({}), title, category },
  photos: kind ? [{ id: `p-${n}`, kind, width: 1200, height: 900 }] : [],
}) as unknown as Published;
const BOOK = [recipe(1, "Tarte aux fruits", "Desserts"), recipe(2, "Crème brûlée", "Desserts"), recipe(3, "Gratin de chou", "Plats", "plat"), recipe(4, "Quiche de Colette", "Plats", "recette papier")];
const look = lookAs(env, { id: "made-up", theme: null, title: null, cover_recipe_id: null, text_size: null, card_style: null, variant: null, home: "vivante", proposed_by: "elle", wish_id: null, at: "2026-12-27T00:00:00.000Z" });

/** Both homes: the living one, and the one of before. */
async function homes(signedIn: boolean): Promise<[string, string][]> {
  const reader: Reader = signedIn ? { signedIn: true, waiting: 0 } : { signedIn: false }, ctx = createExecutionContext();
  const living = await homeOf(env, ctx, { all: BOOK, firsts: [], reader, look, now: new Date("2026-12-27T12:00:00Z") }, () => "TODAY");
  await waitOnExecutionContext(ctx);
  return [["the living home", living], ["the home of before", homePage(BOOK, reader, look)]];
}
const row = (page: string, n: number) => page.match(new RegExp(`<a class="rrow" href="/recette/made-up-${n}"[^>]*>[\\s\\S]*?</a>`))![0];

describe("the drawing in the letter's place", () => {
  it("in both homes, for a visitor and for her; a photo of hers, a paper page too, takes its place; only what is drawn is asked for", async () => {
    files(...DRAWINGS);
    for (const signedIn of [false, true]) for (const [which, page] of await homes(signedIn)) {
      expect(row(page, 1), which).toContain(`src="${drawingPath("tarte")}"`);
      expect(row(page, 2), which).not.toContain("dessin");
      expect(row(page, 2), which).toContain(">C</span>");
      for (const n of [3, 4]) expect(row(page, n), `${which}, ${n}`).not.toContain("dessin");
      expect([...new Set(page.match(/\/dessin-[\w-]+\.webp/g))], which).toEqual([drawingPath("tarte")]);
    }
  });

  it("nothing read aloud, asked for late, and the letter back if it does not arrive", () => {
    files("tarte");
    expect(letterThumb("tarte aux fruits", "Desserts", "", ` loading="lazy"`)).toBe(`<span class="thumb letter" aria-hidden="true" data-l="T">`
      + `<img class="dessin" src="${drawingPath("tarte")}" alt="" width="208" height="208" style="display:block;width:82%;height:0;min-height:82%;margin:auto;object-fit:contain" loading="lazy" onerror="this.parentNode.textContent=this.parentNode.dataset.l"></span>`);
  });

  it("a drawing's file missing: the letter, as before, and neither home asks for anything", async () => {
    files("soupes");
    expect(letterThumb("Tarte aux fruits", "Desserts", " desserts")).toBe(`<span class="thumb letter desserts" aria-hidden="true">T</span>`);
    for (const [which, page] of await homes(false)) {
      expect(page, which).not.toContain("/dessin-");
      expect(row(page, 1), which).toContain(">T</span>");
    }
  });

  it("the file is served at its address alone, as a WebP kept a year", async () => {
    files("tarte");
    const got = await anon(drawingPath("tarte")!);
    expect([got.status, got.headers.get("content-type"), got.headers.get("cache-control")]).toEqual([200, "image/webp", "public, max-age=31536000, immutable"]);
    expect(await got.text()).toBe("made-up tarte");
    expect((await anon("/dessin-tarte-0.webp")).status).toBe(404);
    expect((await anon(drawingPath("tarte")!, { headers: { cookie: COOKIE } })).status).toBe(200);
  });
});
