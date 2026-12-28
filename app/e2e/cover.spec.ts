// The big picture of the home says what it is (design/decisions.md), read on the page AS SERVED: the
// photo, « Dernière recette », the recipe's title and its chevron, one link, at the figures of the ruling — on a phone,
// a tablet and a wide window, in the four looks, the three text sizes, rows and tiles, whatever the title's length.
// Which recipe it is, and when there is none, is test/cover.test.ts's. Everything is made up. Chromium at a phone's
// size: not a phone. TARI_KEEP_SHOT, a folder, keeps pictures of it.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { onePicture, STUB } from "./fixtures.mjs";

const ME = "/cuisine/", SHOTS = process.env.TARI_KEEP_SHOT;
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });

/** One recipe saved by the stand-in for the model, its photo sent first when it has one, and published by her tap. */
async function publish(page: Page, title: string, colour?: string) {
  let photo: string | null = null;
  if (colour) {
    const png = await page.evaluate((c) => { const k = document.createElement("canvas"); k.width = 1200; k.height = 900; const g = k.getContext("2d")!; g.fillStyle = c; g.fillRect(0, 0, 1200, 900); return k.toDataURL("image/png").split(",")[1]!; }, colour);
    const sent = page.waitForResponse((r) => /\/api\/photo\/[^/]+$/.test(new URL(r.url()).pathname) && r.request().method() === "PUT" && r.ok(), { timeout: 25_000 });
    await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    photo = new URL((await sent).url()).pathname.split("/").at(-1)!;
  }
  const input = { recipe_id: null, title, category: "Plats", serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: photo ? [{ id: photo, kind: "plat" }] : null, later: null, remove: [] };
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_cover", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]) });
  await page.fill("#text", `made-up: ${title}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click({ timeout: 10_000 });
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  return photo;
}

const wear = (page: Page, theme: string, size: string, cards: string) => page.evaluate(([t, s, c]) => {
  document.body.className = document.body.className.replace(/\b(theme|size|cards)-\S+/g, "").replace(/\s+/g, " ").trim() + ` theme-${t} size-${s} cards-${c}`;
}, [theme, size, cards]);

/** The picture and its words as drawn. */
const drawn = (page: Page) => page.evaluate(() => {
  const one = (sel: string) => document.querySelector<HTMLElement>(sel)!, at = (sel: string) => one(sel).getBoundingClientRect(), round = (n: number) => Math.round(n * 100) / 100;
  const colour = (name: string) => { const i = document.body.appendChild(document.createElement("i")); i.style.color = name; const c = getComputedStyle(i).color; i.remove(); return c; };
  const link = at(".cover > a"), img = at(".cover img"), latest = document.querySelector(".cvlatest")?.getBoundingClientRect(), title = at(".cvtitle"), line = at(".cvline"), t = getComputedStyle(one(".cvtitle")), l = document.querySelector(".cvlatest"), chevron = getComputedStyle(one(".cvline"), "::after");
  const words = document.createRange(); words.selectNodeContents(one(".cvtitle"));
  const lines = [...new Set([...words.getClientRects()].map((r) => Math.round(r.top)))].length;
  return {
    ratio: round(img.width / img.height), wide: Math.abs(img.width - link.width) < 1, corner: getComputedStyle(one(".cover img")).borderTopLeftRadius, linkCorner: getComputedStyle(one(".cover > a")).borderTopLeftRadius,
    latest: l && { gap: Math.round(latest!.top - img.bottom), size: round(parseFloat(getComputedStyle(l).fontSize)), muted: getComputedStyle(l).color === colour("var(--muted)") },
    gap: Math.round(line.top - (latest ?? img).bottom), size: round(parseFloat(t.fontSize)), serif: t.fontFamily.startsWith("ui-serif"), weight: t.fontWeight, ink: t.color === colour("var(--head, var(--ink))"),
    lines, tall: Math.round(title.height) >= Math.round(lines * parseFloat(t.fontSize) * 1.2) - 1, // no line hidden
    chevron: [chevron.width, chevron.flexShrink, chevron.borderRightColor === colour("var(--link)")], room: round(line.right - title.right), centred: getComputedStyle(one(".cvline")).alignItems,
    holds: link.bottom >= line.bottom - 1 && link.top <= img.top, sideways: document.documentElement.scrollWidth > innerWidth || one(".cvtitle").scrollWidth > one(".cvtitle").clientWidth + 1,
  };
});

test("the newest recipe's photo at the top of the home, its name under it, one link: at every width, look and text size, in rows and in tiles, a short title, one of three lines and one very long word", async ({ page }) => {
  test.setTimeout(240_000);
  const run = String(Date.now()).slice(-6), title = `Made-up tarte ${run}`;
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  for (const n of [1, 2, 3]) await publish(page, `Made-up side ${n}, ${run}`);
  const photo = await publish(page, title, "#b5651d");

  await onePicture(page); // the row of recipes is e2e/home-top.spec.ts's
  await page.goto("/");
  const link = page.locator(".cover > a");
  expect(await page.locator(".cover img").getAttribute("src")).toBe(`/photo/${photo}.jpg`);
  // Said once, by its own words.
  await expect(page.getByRole("link", { name: `${WORDS["fam.latest"]} ${title}`, exact: true })).toHaveCount(1);

  const TITLES = { short: title, long: "Croustillants de la pâtissière et de son équipe aux pommes et aux épices", word: "Anticonstitutionnellementcroustillantes" };
  for (const [width, height, ratio, corner, gap] of [[320, 568, 1.67, "18px", 12], [390, 844, 1.67, "18px", 12], [834, 1112, 2, "22px", 12], [1280, 852, 2.33, "22px", 12]] as const) {
    await page.setViewportSize({ width, height });
    for (const [kind, words] of Object.entries(TITLES)) {
      await page.locator(".cvtitle").evaluate((n, w) => { n.textContent = w; }, words);
      for (const cards of ["ligne", "photo"]) for (const theme of ["gris", "creme", "sauge", "brique"]) for (const [size, by] of [["normal", 0.95], ["grand", 1.09], ["tres-grand", 1.24]] as const) {
        await wear(page, theme, size, cards);
        const at = `${width}, ${kind}, ${cards}, ${theme}, ${size}`, seen = await drawn(page);
        expect({ ...seen, lines: 0, room: 0 }, at).toEqual({
          ratio, wide: true, corner, linkCorner: "18px", latest: { gap, size: Math.round(18 * by * 100) / 100, muted: true }, gap: 2, size: Math.round(28 * by * 100) / 100, serif: true, weight: "600", ink: true,
          lines: 0, tall: true, chevron: ["10px", "0", true], room: 0, centred: "center", holds: true, sideways: false,
        });
        // The chevron keeps its own room at the right of a title that fills the line; beside a short one it follows it.
        expect(seen.room, `${at}: room for the chevron`).toBeGreaterThanOrEqual(16.9);
        if (kind === "long" && width === 320 && size === "tres-grand") expect(seen.lines, at).toBeGreaterThanOrEqual(3);
        if (SHOTS && cards === "ligne" && theme === "creme" && ((width === 320 && kind === "long" && size === "tres-grand") || (width >= 390 && kind === "short" && size === "normal"))) await page.screenshot({ path: `${SHOTS}/cover-${width}-${size}.png` });
      }
    }
  }

  // Her own title alone under the photo — her choice, or not the newest: 12 px, as between the photo and « Dernière recette ».
  await page.setViewportSize({ width: 390, height: 844 });
  await wear(page, "creme", "normal", "ligne");
  await page.locator(".cvlatest").evaluate((n) => n.remove());
  expect(await drawn(page)).toMatchObject({ latest: null, gap: 12 });

  // Under a finger: the whole link takes the pressed ground, the words as much as the photo; then it opens the recipe.
  await page.goto("/");
  const box = (await page.locator(".cvtitle").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => link.evaluate((a) => {
    const i = document.body.appendChild(document.createElement("i")); i.style.color = "var(--touch)"; const ground = getComputedStyle(i).color; i.remove();
    return [getComputedStyle(a).backgroundColor === ground, getComputedStyle(a.querySelector("img")!).opacity, getComputedStyle(a).boxShadow === `${ground} 0px 0px 0px 10px`];
  })).toEqual([true, "0.82", true]); // and 10 px of it past the words, on every side
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cover-390-pressed.png` });
  await page.setViewportSize({ width: 320, height: 568 }); // still pressed: inside the narrowest page too
  expect(await link.evaluate((a) => [document.documentElement.scrollWidth <= innerWidth, a.getBoundingClientRect().left >= 10, a.getBoundingClientRect().right <= innerWidth - 10])).toEqual([true, true, true]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.mouse.up();
  await expect(page.locator("h1.large")).toHaveText(title);
});
