// The door in Chromium at a phone's size (design/architecture.md §3, §4, §17; design/conversation.md): three taps
// on the home's title, the page's own keys, a wrong code, the right one, her section, and « Ma cuisine » on the site
// for that phone only; and the owner's link, on a day whose tries are spent. A browser that is not signed
// in. At most four wrong codes here: the fifth in a quarter of an hour would close the door for the file's other tests
// (a right one spends nothing). Desktop Chromium only: the taps on a real phone are test T13; the same two ways in are
// tried in this computer WebKit by e2e/door-webkit.mjs, by hand.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CODE } from "./fixtures.mjs";

test.use({ storageState: { cookies: [], origins: [] } });

function sql(command: string): void {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
}
/** Every try the page makes: where it is sent, the page it names, and what it carries. */
const triesOf = (page: Page) => {
  const seen: { url: string; origin: string | undefined; body: Record<string, unknown> }[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/porte")) void r.allHeaders().then((h) => seen.push({ url: r.url(), origin: h["origin"], body: r.postDataJSON() as Record<string, unknown> })); });
  return seen;
};

const title = (page: Page) => page.locator("#titre .large");
const type = async (page: Page, digits: string) => {
  for (const d of digits) await page.getByRole("button", { name: d, exact: true }).click();
};
const accessible = async (page: Page) => {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};

test("her section's address without a sign-in shows the code screen, never her thread", async ({ page }) => {
  await page.goto("/cuisine/");
  await expect(page).toHaveURL(/\/porte$/);
  await expect(page.locator(".door-ask")).toHaveText(WORDS["door.ask"]);
  await expect(page.locator("#thread")).toHaveCount(0);
});

test("two taps on the title open nothing, and three slow ones neither; nothing marks the door", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(WORDS["fam.mine"])).toHaveCount(0);
  await title(page).click();
  await title(page).click();
  await page.waitForTimeout(1700);
  await title(page).click();
  await page.waitForTimeout(1700);
  await title(page).click();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("a[href*=porte]")).toHaveCount(0);
});

test("a paused code screen comes back by itself: asked again when she returns to it, its keys live once the pause is over (the review's m12)", async ({ page }) => {
  await page.goto("/porte");
  // The door answers « pause » to this try (the answer is made here: a real pause would close the door for the other tests).
  await page.route("**/porte", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 200, contentType: "application/json", body: '{"state":"pause"}' }) : route.continue()));
  await type(page, "135790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.pause"]);
  await expect(page.getByRole("button", { name: "1", exact: true })).toBeDisabled();
  // She comes back to the screen: it asks the door again, and the door — not paused in truth — gives her the keys.
  const asked = page.waitForRequest((r) => r.url().endsWith("/porte") && r.method() === "GET");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await asked;
  await expect(page.getByRole("button", { name: "1", exact: true })).toBeEnabled();
  await expect(page.locator(".door-msg")).toHaveText("");
});

test("a try at the door that never reached the site: the circles empty, « Pas de connexion… » where the wrong-code line shows; then the same code is heard (v2.63)", async ({ page }) => {
  await page.goto("/porte");
  let cut = true, reached = 0;
  await page.route("**/porte", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (cut) return route.abort("connectionfailed"); // it never leaves the phone: the site counts no try
    reached += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"state":"wrong"}' });
  });
  await type(page, "135790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.offline"]);
  await expect(page.locator(".pins > i.on")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "1", exact: true })).toBeEnabled();
  expect(reached).toBe(0);
  // The site could not hear it (a fault of its own): the same line, never « wrong ».
  cut = false;
  await page.unroute("**/porte");
  await page.route("**/porte", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "text/plain", body: "made-up fault" }) : route.continue()));
  await type(page, "135790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.offline"]);
});

test("a try the site refuses to hear (403): « Demande à Guillaume » and the keys pale, never « Pas de connexion… » (v2.204)", async ({ page }) => {
  await page.goto("/porte");
  await page.route("**/porte", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 403, contentType: "application/json", body: '{"error":"origin"}' }) : route.continue()));
  await type(page, "135790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.closed"]);
  await expect(page.locator(".pins > i.on")).toHaveCount(0);
  await expect(page.locator(".key:not([disabled])")).toHaveCount(0);
});

test("while the site is asked, « Un instant… » where the wrong-code line shows; no answer in fifteen seconds: « Pas de connexion… », and the keys answer again (v2.168)", async ({ page }) => {
  await page.clock.install();
  await page.goto("/porte");
  await page.route("**/porte", (route) => (route.request().method() === "POST" ? undefined : route.continue())); // held: the site never answers
  await type(page, "135790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.wait"]);
  await expect(page.locator(".pins > i.on")).toHaveCount(6);
  await page.clock.fastForward(15_500);
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.offline"]);
  await expect(page.locator(".pins > i.on")).toHaveCount(0);
  await type(page, "1");
  await expect(page.locator(".pins > i.on")).toHaveCount(1);
});

test("on a day whose tries are spent the screen says so, its keys pale; his link opens it on the same phone, its try naming this site and carrying the link in its body alone (v2.204)", async ({ page, baseURL }) => {
  const link = "d7".repeat(32), day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()), at = new Date().toISOString();
  sql(`INSERT INTO passe (sha256, until, at) VALUES ('${createHash("sha256").update(link).digest("hex")}', '${new Date(Date.now() + 3_600_000).toISOString()}', '${at}');`
    + ["porte", "maison"].map((kind) => `INSERT INTO comptage (id, kind, who, day, at) VALUES ${Array.from({ length: 30 }, (_, i) => `('made-up-${kind}-${i}', '${kind}', 'made-up-${i}', '${day}', '${at}')`).join(", ")};`).join(""));
  try {
    await page.goto("/porte");
    await expect(page.locator(".door-msg")).toHaveText(WORDS["door.day"]);
    await expect(page.locator(".key:not([disabled])")).toHaveCount(0);
    await accessible(page);
    const tries = triesOf(page);
    await page.goto(`/porte?passe=${link}`);
    await expect(page.locator(".door-msg")).toHaveText("");
    await type(page, CODE);
    await expect(page).toHaveURL(/\/cuisine\/$/);
    await expect(page.locator("#thread")).toBeAttached();
    await expect.poll(() => tries).toEqual([{ url: `${baseURL}/porte`, origin: baseURL, body: { code: CODE, passe: link } }]);
  } finally {
    sql("DELETE FROM comptage WHERE id LIKE 'made-up-%'");
  }
});

test("three taps, a wrong code, the right one: her section — and the site then shows « Ma cuisine », a reload later too", async ({ page }) => {
  await page.goto("/");
  for (let i = 0; i < 3; i++) await title(page).click();
  await expect(page).toHaveURL(/\/porte$/);
  await expect(page.locator("h1")).toHaveText(WORDS["head.title"]);
  await expect(page.locator("input, textarea, form")).toHaveCount(0); // no field: no keyboard, nothing to fill in
  await expect(page.locator(".key")).toHaveCount(11);
  await accessible(page);

  // Each digit fills a circle; « Effacer » takes the last one back; the sixth sends by itself.
  await type(page, "13");
  await expect(page.locator(".pins > i.on")).toHaveCount(2);
  await page.getByRole("button", { name: WORDS["door.erase"] }).click();
  await expect(page.locator(".pins > i.on")).toHaveCount(1);
  await type(page, "35790");
  await expect(page.locator(".door-msg")).toHaveText(WORDS["door.wrong"]);
  await expect(page.locator(".pins > i.on")).toHaveCount(0);

  await type(page, CODE);
  await expect(page).toHaveURL(/\/cuisine\/$/);
  await expect(page.locator("#thread")).toBeAttached();

  // The same phone on the site: « Menu » at its top left, and « Tari Agent » its first row: two touches and she is back.
  await page.goto("/");
  await expect(page.locator("#menu")).toHaveText(new RegExp(`^${WORDS["head.menu"]}( · .+ · [0-9]+| · ${WORDS["news.new"]})?$`));
  await page.reload();
  await page.locator("#menu").click();
  await expect(page.locator(".rows-menu a:not(#todo-row)").first()).toHaveText(WORDS["fam.mine"]);
  await page.locator(".rows-menu a:not(#todo-row)").first().click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  // And the three taps open her section at once, with no code.
  await page.goto("/");
  for (let i = 0; i < 3; i++) await title(page).click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
});
