// The look card shows her the part that changed (design/decisions.md): her home drawn without the photo
// at its top — unless that photo is the very thing proposed — so that the first category stands inside the card's
// frame; and once he has put a look back, the card and one line of her thread say so. Everything here is made up.
// Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
function sql(command: string): any[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}
const NOTHING = { theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" };
const last = (page: Page) => page.locator("#thread li[data-look]").last();

/** She sends words; the stand-in for the model calls one tool, then answers. */
async function ask(page: Page, name: string, input: object, words: string) {
  await script([body([{ type: "tool_use", id: "toolu_look", name, input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${words}.` }], "end_turn")]);
  await page.fill("#text", `made-up: ${words}`);
  await expect(page.locator("#send")).toBeEnabled();
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${words}.` })).toHaveCount(1, { timeout: 25_000 });
}

/**
 * What the newest look card's frame holds: is the photo at the top drawn, and which of the two is whole inside the frame.
 * Found, brought into view and read in one call: her thread may be drawn again between two, and the card held from the
 * first is then no longer in the page. Asked again until the home inside the frame is whole.
 */
async function framed(page: Page) {
  const read = () => page.evaluate(() => {
    const frame = [...document.querySelectorAll("#thread li[data-look]")].at(-1)?.querySelector(".lframe"), site = frame?.querySelector("iframe");
    if (!frame || !site) return null;
    frame.scrollIntoView({ block: "nearest" });
    const inner = site.contentDocument;
    if (inner?.readyState !== "complete" || !inner.querySelector(".ghead") || ![...inner.querySelectorAll<HTMLImageElement>(".cover img")].every((i) => i.complete)) return null;
    const scale = site.getBoundingClientRect().width / site.offsetWidth;
    const bottom = (sel: string) => { const n = inner.querySelector(sel); return n ? Math.round(n.getBoundingClientRect().bottom * scale) : null; };
    const cover = bottom(".cover"), heading = bottom(".ghead"), row = bottom(".rows li");
    return { cover: cover !== null, frame: frame.clientHeight, heading, row, headingInside: heading !== null && heading <= frame.clientHeight,
      coverStartsInside: cover !== null && inner.querySelector(".cover")!.getBoundingClientRect().top * scale < frame.clientHeight / 2 };
  });
  let seen: Awaited<ReturnType<typeof read>> = null;
  await expect.poll(async () => (seen = await read()) !== null, { timeout: 25_000 }).toBe(true);
  return seen!;
}

for (const [width, height] of [[375, 667], [393, 852]] as const) test(`${width} × ${height}: a card that changes anything but the photo at the top shows the first category inside its frame; one that changes that photo shows the photo; kept, then put back by him, the card and her thread's last line say so (v2.117)`, async ({ page }) => {
  test.setTimeout(150_000);
  const run = `${width}-${Date.now()}`;
  await page.setViewportSize({ width, height });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  // Four dishes of hers, each published with its photo: the row of dishes, at the end, is drawn from four recipes on her site (src/readers.ts, `BIG_FROM`) — this test's own, never what another file has left.
  for (const [name, colour] of [[`Made-up first dish ${run}`, "#7d4f00"], [`Made-up second dish ${run}`, "#a13543"], [`Made-up third dish ${run}`, "#9c3c10"], [`Made-up covered dish ${run}`, "#b5651d"]] as const) {
    const picture = await page.evaluate((ground) => { const c = document.createElement("canvas"); c.width = 1200; c.height = 900; const g = c.getContext("2d")!; g.fillStyle = ground; g.fillRect(0, 0, 1200, 900); return c.toDataURL("image/png").split(",")[1]!; }, colour);
    await page.setInputFiles("#photo", { name: "made-up.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    await expect(page.locator("#tray li")).toHaveCount(1);
    await page.fill("#text", "made-up");
    await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
    const photo = sql("SELECT id FROM photo WHERE original = 0 ORDER BY at DESC LIMIT 1")[0].id as string;
    await ask(page, "save_draft", { recipe_id: null, title: name, category: "Entrées", serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: [{ id: photo, kind: "plat" }], later: null, remove: [] }, `the dish: ${name}`);
    await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
    await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  }
  const recipe = sql(`SELECT recipe_id FROM recipe_version WHERE json_extract(body, '$.title') = 'Made-up covered dish ${run}' LIMIT 1`)[0].recipe_id as string;

  // The photo at the top, proposed: the card shows it — before and after her « Je garde ».
  await ask(page, "propose_look", { ...NOTHING, cover: recipe }, `the photo at the top ${run}`);
  expect(await framed(page)).toMatchObject({ cover: true, coverStartsInside: true });
  await last(page).getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(last(page).locator(".rc-state")).toHaveText(WORDS["look.kept"]);
  await expect(last(page).locator(".rc-else")).toHaveText(WORDS["look.undo"]);
  expect(await framed(page)).toMatchObject({ cover: true, coverStartsInside: true });

  // Anything else, on a site that has that photo: the first category's title is inside the frame.
  const shown: Record<string, unknown> = {};
  for (const [what, input] of Object.entries({ colours: { theme: "sauge" }, tiles: { cards: "photo" }, "larger text": { size: "grand" }, "a long title": { title: "Made-up kitchen of forty characters long" },
    "largest text": { size: "tres-grand" } })) {
    await ask(page, "propose_look", { ...NOTHING, ...input }, `${what} ${run}`);
    const seen = await framed(page);
    shown[what] = seen;
    expect(seen, `${what}: ${JSON.stringify(seen)}`).toMatchObject({ cover: false, headingInside: true });
  }
  console.log(`frame at ${width}: ${JSON.stringify(shown)}`);

  // Kept: her site has its photo still, the card's picture has not jumped to it.
  await ask(page, "propose_look", { ...NOTHING, theme: "brique" }, `brick ${run}`);
  await last(page).getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(last(page).locator(".rc-state")).toHaveText(WORDS["look.kept"]);
  expect(await framed(page)).toMatchObject({ cover: false, headingInside: true });
  await expect.poll(() => last(page).locator("iframe").evaluate((f: HTMLIFrameElement) => f.contentDocument?.body?.className ?? "")).toContain("theme-brique"); // her thread is drawn again after her touch: the picture loads once more

  // His button: one event, as his tap writes it. Her card and her thread say it at her next opening, once.
  const [now, before] = sql("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 2");
  sql(`INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', '${JSON.stringify({ look: before.look, undoes: now.look })}');`);
  const lines = () => page.locator("#thread li.chat").filter({ hasText: WORDS["look.undone"].split(" : ")[1]! }).filter({ hasText: "Ton site est remis comme avant" });
  let shown1 = 0; // her thread opens on its last messages, where older lines of this kind may stand: the second opening adds none
  for (const opening of [1, 2]) {
    await page.goto(ME);
    await expect(last(page).locator(".rc-state"), `opening ${opening}`).toHaveText(/^Remis comme avant\s: Guillaume t'en parlera$/);
    await expect(last(page).locator("button")).toHaveCount(0);
    expect(await page.locator("#thread li.chat").last().innerText()).toMatch(/^Ton site est remis comme avant\s: Guillaume t'en parlera\.$/);
    if (opening === 1) shown1 = await lines().count(); else await expect(lines()).toHaveCount(shown1);
  }
  expect(await last(page).locator(".rc-state").evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // A photo she chose, then the row of recipes again: drawn in the card before her tap, on her site after it.
  const [dish] = sql("SELECT r.id FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version WHERE r.state = 'publiée' AND v.body LIKE '%\"plat\"%' LIMIT 1");
  const tops = () => last(page).locator("iframe").evaluate((f: HTMLIFrameElement) => { const d = f.contentDocument!; return { row: d.querySelectorAll(".rangee .carte").length, one: d.querySelectorAll(".cover:not(.rangee)").length }; });
  const keep = async () => { await last(page).getByRole("button", { name: WORDS["btn.keep"] }).click(); await expect(last(page).locator(".rc-state")).toHaveText(WORDS["look.kept"]); };
  await ask(page, "propose_look", { ...NOTHING, cover: dish.id }, `that one alone ${run}`);
  await expect.poll(tops).toEqual({ row: 0, one: 1 });
  await keep();
  await ask(page, "propose_look", { ...NOTHING, cover: "rangee" }, `the row again ${run}`);
  await expect.poll(async () => { const t = await tops(); return [t.row > 1, t.one]; }).toEqual([true, 0]);
  await keep();
  const site = await page.context().newPage();
  await site.goto("/");
  await expect(site.locator(".rangee .carte").first()).toBeVisible();
  await site.close();
  // The look as built again, with no photo at the top, for the tests after this one.
  await ask(page, "propose_look", { theme: "creme", title: "Tari Kitchen", cover: "aucune", size: "normal", cards: "ligne" }, `as it was ${run}`);
  await last(page).getByRole("button", { name: WORDS["btn.keep"] }).click();
  await expect(last(page).locator(".rc-state")).toHaveText(WORDS["look.kept"]);
});
