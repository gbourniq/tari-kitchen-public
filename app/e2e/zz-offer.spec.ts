// The card of the home offered by a release, as she sees it (design/decisions.md). The code offers
// none, so the three rows src/look/offer.ts would write are put in the local database here; that it writes them, once,
// is test/home-offer.test.ts's. Last by its name: its line stays in the shared thread. Chromium, not a phone.

import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { WORDS } from "../src/words.ts";

function sql(command: string): void {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
}

test("« Voici ton site, autrement » under the chat's line; « Non merci » closes it for good", async ({ page }) => {
  const id = () => crypto.randomUUID().replaceAll("-", ""), [look, message] = [id(), id()];
  sql(`INSERT INTO look (id, home, proposed_by) VALUES ('${look}', 'vivante', 'lui');
    INSERT INTO message (id, who, text, fixed_id) VALUES ('${message}', 'chat', '${WORDS["offer.ready"].replaceAll("'", "''")}', 'offer.ready');
    INSERT INTO event (kind, who, data) VALUES ('look proposé', 'lui', '${JSON.stringify({ look, given: {}, offer: "vivante", message })}');`);
  await page.goto("/cuisine/");
  const card = page.locator(`#thread li[data-look="${look}"]`);
  await expect(card.getByRole("heading")).toHaveText(WORDS["card.offer"]);
  await expect(page.locator("#thread")).toContainText(WORDS["offer.ready"]);
  if (process.env.TARI_KEEP_SHOT) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/carte-offre-390.png` }); }
  await card.getByRole("button", { name: WORDS["btn.nothanks"] }).click();
  await expect(card.getByRole("button", { name: WORDS["btn.nothanks"] })).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#thread")).toContainText(WORDS["offer.ready"]);
  await expect(page.getByRole("button", { name: WORDS["btn.nothanks"] })).toHaveCount(0);
});
