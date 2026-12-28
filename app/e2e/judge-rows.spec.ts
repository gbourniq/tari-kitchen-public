// A dish's photo needs no word under it, a
// photographed page keeps its own; the line above a card's buttons begins with the title, whatever the title holds; on
// the page for an address that never was, the title, the line and the way back are one group. Everything is made up.
// Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, STUB, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const lastCard = (page: Page) => page.locator("#thread li.card").last();

/** She sends words; the stand-in for the model saves one recipe, then answers. */
async function save(page: Page, words: string, recipe: object) {
  const input = { recipe_id: null, title: "", category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [], ...recipe };
  await script([body([{ type: "tool_use", id: "toolu_rows", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${words}.` }], "end_turn")]);
  await page.fill("#text", `made-up: ${words}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${words}.` })).toHaveCount(1, { timeout: 25_000 });
}

test("« Photo du plat » is not drawn under a dish's photo; a photographed page keeps its tag; swiping from one to the other moves nothing under them; the line above the buttons begins with the title, a colon in it or not (v2.118)", async ({ page }) => {
  test.setTimeout(90_000);
  const run = Date.now(), title = `Made-up tart: the second one ${run}`;
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const pictures = await page.evaluate(() => ["#b5651d", "#f3ead2"].map((colour) => { const c = document.createElement("canvas"); c.width = 1200; c.height = 900; const g = c.getContext("2d")!; g.fillStyle = colour; g.fillRect(0, 0, 1200, 900); return c.toDataURL("image/png").split(",")[1]!; }));
  const uploaded: string[] = [];
  page.on("response", (r) => { const at = /\/api\/photo\/([^/]+)$/.exec(new URL(r.url()).pathname); if (at && r.request().method() === "PUT" && r.ok()) uploaded.push(at[1]!); }); // each photo is put under the id her page gave it
  await page.setInputFiles("#photo", pictures.map((p, i) => ({ name: `made-up-${i}.png`, mimeType: "image/png", buffer: Buffer.from(p, "base64") })));
  await expect(page.locator("#tray li")).toHaveCount(2);
  await expect.poll(() => uploaded.length, { timeout: 25_000 }).toBe(2);
  const [dish, sheet] = uploaded as [string, string];

  await save(page, `a dish and its page ${run}`, { title, photos: [{ id: dish, kind: "plat" }, { id: sheet, kind: "recette papier" }] });
  // In the living dress both are in view, the page behind the dish: its two lines stand there, and nothing is swiped.
  const both = lastCard(page), strip = both.locator(".strip"), tag = both.locator(".rc-note"), photos = CHAT ? ".plat img" : ".strip img";
  await expect(both).not.toContainText(WORDS["card.photo.dish"]);
  if (CHAT) await expect(tag).toBeVisible();
  else await expect(tag).toBeHidden(); // the dish is in view
  // Found and read in one call: her thread may be drawn again between two, and a card no longer in the page measures 0.
  const facts = () => page.evaluate(() => { const li = [...document.querySelectorAll("#thread li.card")].at(-1)!; return Math.round(li.querySelector(".rc-facts")!.getBoundingClientRect().top - li.getBoundingClientRect().top); });
  await expect.poll(() => both.locator(photos).evaluateAll((all) => all.length === 2 && all.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true); // both photos drawn
  const before = await facts();
  expect(before).toBeGreaterThan(0);
  // Swiped to the page — again if her thread was drawn again meanwhile, which starts the strip from its first photo.
  if (!CHAT) await expect.poll(async () => { await strip.evaluate((s) => { s.scrollLeft = s.clientWidth; }); return tag.isVisible(); }).toBe(true);
  await expect(tag).toHaveText(WORDS["card.photo.paper"]);
  await expect(both.locator(".rc-public")).toHaveText(WORDS["card.photo.public"]); // said before « Publier »
  expect(await facts()).toBe(before);
  // Heard, each photo still says what it is.
  expect(await both.locator(photos).evaluateAll((all) => all.map((i) => i.getAttribute("aria-label")))).toEqual([WORDS["card.photo.dish"], WORDS["card.photo.paper"]]);
  // The title begins the line above the buttons, whole, in ink — a colon of its own cuts nothing.
  expect(plain((await both.locator(".rc-state .rest").textContent())!)).toBe(WORDS["state.draft.foot"].replace("{titre}", title));
  await expect(both.locator(".rc-state .rest b")).toHaveText(title);
  for (const size of ["normal", "tres-grand"]) {
    await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
    expect(await both.locator(".rc-state").evaluate((p) => p.scrollWidth <= p.clientWidth + 1), size).toBe(true);
  }

  await save(page, `a dish alone ${run}`, { title: `Made-up dish alone ${run}`, photos: [{ id: dish, kind: "plat" }] });
  await expect(lastCard(page).locator(photos)).toHaveCount(1);
  await expect(lastCard(page).locator(".rc-note")).toHaveCount(0); // no word, and no room kept for one
  await expect(lastCard(page)).not.toContainText(WORDS["card.photo.dish"]);
  // Nothing of this test is left waiting for a later one.
  for (const name of [title, `Made-up dish alone ${run}`]) await page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: name }) }).last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(lastCard(page).locator(".rc-tag")).toHaveText(WORDS["card.live"]);
  await expect(page.locator("#thread li.card").filter({ has: page.locator(".rc-title", { hasText: title }) }).last().locator(".rc-public")).toHaveCount(0); // on her site: it no longer « will be »
});

test("an address that never was: the title, its line and the way back are one group at every size — the line at most 40 px under the title (v2.118)", async ({ page }) => {
  for (const [width, height] of [[320, 568], [375, 667], [393, 852], [667, 375], [820, 1180], [1280, 800]] as const) for (const size of ["normal", "grand", "tres-grand"]) {
    await page.setViewportSize({ width, height });
    await page.goto("/recette/made-up-nowhere-at-all");
    await expect(page.locator(".emptyline")).toHaveText(WORDS["readers.missing"]);
    const seen = await page.evaluate((s) => {
      document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`;
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const title = box(".page.nothing > .large"), line = box(".emptyline"), back = box("a.backrow");
      return { apart: Math.round(line.top - title.bottom), under: Math.round(back.top - line.bottom), backTall: back.height >= 48, sideways: document.documentElement.scrollWidth > innerWidth };
    }, size);
    const at = `${width} × ${height}, ${size}: ${JSON.stringify(seen)}`;
    expect([seen.apart >= 0 && seen.apart <= 40, seen.under >= 0 && seen.under <= 40, seen.backTall, seen.sideways], at).toEqual([true, true, true, false]);
  }
});
