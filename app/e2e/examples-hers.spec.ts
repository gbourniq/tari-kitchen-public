// « En faire ma recette », from the touch to her chat (design/decisions.md), at a phone's size in
// desktop browsers only. The page of an example is drawn elsewhere: here its form is sent as that page sends it. The
// model is never called; the examples are the code's own.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const [first, second] = JSON.parse(readFileSync(new URL("../src/examples/texts.json", import.meta.url), "utf8")) as [{ id: string; title: string }, { id: string; title: string }];

/** A statement on the browser tests' own local database, as in e2e/cards.spec.ts. */
function sql(command: string) {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
}
/** Her copies leave with this file: the other tests of a run find her site as they expect it. */
test.afterAll(() => sql("UPDATE recipe SET state = 'retirée' WHERE id IN (SELECT recipe_id FROM event WHERE kind = 'exemple' AND json_extract(data, '$.act') = 'copy')"));

const make = async (page: Page, id: string) => ((await (await page.request.post(`${ME}api/exemples/${id}/copie`)).json()) as { to: string }).to;
const ready = (page: Page) => page.waitForFunction(() => document.documentElement.dataset.ready === "1");
/** The card's « Publier », whole between the bar and her box. */
const publishInView = (page: Page, card: string) => page.evaluate((id) => {
  const b = document.querySelector(`li[data-card="${id}"] button.btn.main`)?.getBoundingClientRect(), box = document.querySelector("#text")!.getBoundingClientRect();
  return !!b && b.top > 60 && b.bottom < box.top;
}, card);

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`a plain form at ${width} px lands on the card, its line above it and « Publier » in view; the address is cleaned; nothing is in her box, and nothing is asked of her agent`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    let asked = 0;
    page.on("request", (r) => { if (r.url().endsWith("/api/message")) asked += 1; });
    await page.goto("/"); // a page of the readers': her chat is « no-referrer », and a form of its own would be refused
    await page.evaluate((to) => { const f = document.createElement("form"); f.method = "post"; f.action = to; document.body.append(f); f.submit(); }, `${ME}api/exemples/${first.id}/copie`);
    await page.waitForURL((u) => u.pathname === ME && u.search === "");
    await ready(page);
    const card = (await make(page, first.id)).slice(-32); // made already: the same one
    await expect(page.locator(`li[data-card="${card}"]`)).toBeVisible();
    await expect.poll(() => publishInView(page, card)).toBe(true);
    const line = await page.locator(`li[data-card="${card}"]`).evaluate((li) => li.previousElementSibling?.textContent ?? "");
    expect(plain(line).replaceAll("’", "'")).toContain(WORDS["ex.done"].replace("{titre}", first.title));
    await expect(page.locator("#text")).toHaveValue("");
    await expect(page.locator("#text")).not.toBeFocused(); // no keyboard over her card
    if (process.env.TARI_KEEP_SHOT) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/copie-${width}.png` });
    await page.reload();
    await ready(page);
    expect(new URL(page.url()).search).toBe("");
    expect(asked).toBe(0);
  });
}

test("words she had begun stay in her box; the way in to a copy that is there already lands on the same card, and a card her site does not have lands nowhere", async ({ page }) => {
  await page.goto(ME);
  await ready(page);
  await page.fill("#text", "Des mots inventés.");
  const to = await make(page, second.id);
  expect(await make(page, second.id)).toBe(to);
  await make(page, first.id);
  for (let again = 0; again < 2; again++) {
    await page.goto(to);
    await ready(page);
    await expect.poll(() => publishInView(page, to.slice(-32))).toBe(true);
    await expect(page.locator("#text")).toHaveValue("Des mots inventés.");
    await page.goto("/");
  }
  await page.goto(`${ME}?carte=${"0".repeat(32)}`);
  await ready(page);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await expect(page.locator("#text")).toHaveValue("Des mots inventés.");
  await page.fill("#text", "");
});
