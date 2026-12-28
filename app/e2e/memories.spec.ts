// « Mes souvenirs » (design/decisions.md): what only a browser can show of her page and of the card's two
// lines — a touch and the page comes back on that memory, in view; the phone's own way back; a sign-in that has ended
// with the page open; nothing cut at 320, 375 and 390 px in her smallest and largest letters, in the four themes.
// Chromium at a phone's size, not a phone. Every word is made up; the rows are written as src/memories.ts writes them,
// for no route makes one yet.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { WORDS } from "../src/words.ts";
import { plain } from "./fixtures.mjs";

const ME = "/cuisine/", HERE = `${ME}souvenirs`;
const WIDTHS = [[320, 700], [375, 667], [390, 844]] as const, SIZES = ["normal", "tres-grand"] as const;
const hex = () => crypto.randomUUID().replaceAll("-", "");
const quoted = (words: string) => `'${words.replaceAll("'", "''")}'`;

function sql(command: string): unknown[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}
const recipeSql = (id: string, title: string, story: string, card = hex()) => `INSERT INTO recipe (id, state, ever_published, latest_version) VALUES ('${id}', 'brouillon', 0, 1);`
  + `INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES ('${id}', 1, ${quoted(JSON.stringify({ title, category: "Desserts", ingredients: [{ text: "3 pommes" }], steps: ["Cuire."], tip: "", story }))}, 'tool');`
  + `INSERT INTO card (id, kind, recipe_id, version, state) VALUES ('${card}', 'recette', '${id}', 1, 'ouverte');`;
const memorySql = (id: string, of: string, text: string, how = "dit") => `INSERT INTO souvenir (souvenir, recipe_id, text, how) VALUES ('${id}', '${of}', ${quoted(text)}, '${how}');`;
const dressed = (page: Page, kind: "size" | "theme", to: string) => page.evaluate(([kind, to]) => { document.body.className = document.body.className.replace(new RegExp(`\\b${kind}-\\S+`, "g"), "").trim() + ` ${kind}-${to}`; }, [kind, to] as const);
/** What is wrong of these elements: sideways, cut, out of the screen, or too small to touch. */
const faults = (page: Page, of: string) => page.evaluate((of) => {
  const out: string[] = document.documentElement.scrollWidth > innerWidth ? ["sideways"] : [];
  for (const n of document.querySelectorAll<HTMLElement>(of)) {
    if (!n.getClientRects().length || n.matches(".unseen")) continue;
    const r = n.getBoundingClientRect(), says = `${n.tagName}.${n.className}: ${n.textContent!.slice(0, 30)}`;
    if (getComputedStyle(n).display !== "inline" && n.scrollWidth > n.clientWidth + 1) out.push(`cut ${says}`);
    if (r.left < 0 || r.right > innerWidth + 0.5) out.push(`out ${says}`);
    if (n.matches("a, button, summary") && r.height < 47.5) out.push(`${Math.round(r.height)} px ${says}`);
  }
  return out;
}, of);
const axe = async (page: Page, of: string) => (await new AxeBuilder({ page }).include(of).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);

test("one touch takes a memory out, one puts it back: the page comes back on it, open and clear of the bar, even at the foot of a long page; by the phone's own way back it says what is true", async ({ page }) => {
  const [dish, id] = [hex(), hex()], words = `Un souvenir inventé ${id.slice(0, 8)}, à retirer.`;
  sql(recipeSql(dish, "Tarte aux touches", "") + memorySql(id, dish, words) + Array.from({ length: 12 }, (_, i) => memorySql(hex(), dish, `Un autre souvenir inventé, le numéro ${i + 1}.`)).join(""));
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height });
    await page.goto(ME); // the page before, for the way back
    await page.goto(HERE);
    const row = page.locator(`#s-${id}`), act = row.locator("button.w-act");
    const landed = async (says: string, folded: boolean) => {
      await expect(page).toHaveURL(new RegExp(`/cuisine/souvenirs\\?ouvert=${id}#s-${id}$`));
      await expect(act).toHaveText(says);
      await expect(page.locator(".w-old")).toHaveCount(folded ? 1 : 0);
      if (folded) await expect(page.locator(".w-old")).toHaveAttribute("open", "");
      await expect(row.locator(".w-said")).toHaveText(words);
      await expect(row.locator(".w-said")).toBeInViewport({ ratio: 1 });
      await expect(act).toBeInViewport({ ratio: 1 });
      expect(await row.evaluate((n) => n.getBoundingClientRect().top - document.querySelector(".ehead")!.getBoundingClientRect().bottom), `${width} px`).toBeGreaterThanOrEqual(0);
    };
    await act.click();
    await landed(WORDS["memories.back"], true);
    await page.goBack(); // the page as it was before the touch is asked for again: `no-store`
    await expect(act).toHaveText(WORDS["memories.back"]);
    await page.goto(`${HERE}?ouvert=${id}#s-${id}`);
    await act.click();
    await landed(WORDS["memories.drop"], false);
  }
  expect((sql(`SELECT how FROM souvenir WHERE souvenir = '${id}' ORDER BY id`) as { how: string }[]).map((r) => r.how)).toEqual(["dit", "retiré", "remis", "retiré", "remis", "retiré", "remis"]);
});

test("a sign-in that ended with the page open: a touch leads to the code screen and writes nothing, and the way back does not bring her words again", async ({ browser, baseURL }) => {
  const [dish, id, session, token] = [hex(), hex(), hex(), hex() + hex()], words = `Un souvenir inventé ${id.slice(0, 8)}, d'un téléphone qui n'est plus le sien.`;
  sql(recipeSql(dish, "Tarte du téléphone", "") + memorySql(id, dish, words) + `INSERT INTO session (id, sha256, device) VALUES ('${session}', '${createHash("sha256").update(token).digest("hex")}', 'made-up browser');`);
  const context = await browser.newContext({ baseURL, viewport: { width: 320, height: 700 }, storageState: { cookies: [{ name: "cuisine", value: token, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] } });
  const page = await context.newPage();
  await page.goto(HERE);
  await expect(page.locator(`#s-${id}`)).toContainText(words);
  // Nothing of it is kept on the phone beside the page itself: no store, no cache.
  expect(await page.evaluate(async () => [JSON.stringify({ ...localStorage, ...sessionStorage }), (await caches.keys()).length, (await navigator.serviceWorker?.getRegistrations())?.length ?? 0]).then(([kept, ...n]) => [String(kept).includes("souvenir"), ...n])).toEqual([false, 0, 0]);
  sql(`UPDATE session SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = '${session}'`);
  await page.locator(`#s-${id} button`).click();
  await expect(page).toHaveURL(/\/porte$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/porte$/);
  expect(await page.content()).not.toContain(words);
  expect(sql(`SELECT how FROM souvenir WHERE souvenir = '${id}'`)).toEqual([{ how: "dit" }]);
  await context.close();
});

test("the page with one, many and a very long memory, one taken out, at 320, 375 and 390 px, in her smallest and largest letters and the four themes: nothing sideways, cut or too small to touch", async ({ page }) => {
  test.setTimeout(90_000);
  const [dish, other, out] = [hex(), hex(), hex()];
  sql(recipeSql(dish, "Un gâteau inventé anticonstitutionnellement moelleux, de grand-mère Zélie", "") + recipeSql(other, "Soupe inventée", "")
    + memorySql(hex(), other, "Un seul, tout court.") + memorySql(hex(), dish, `${"Une phrase inventée, qui ne finit pas.\n".repeat(30)}${"Motsanscoupure".repeat(12)}`)
    + memorySql(out, dish, "Un mot retiré.") + memorySql(out, dish, "Un mot retiré.", "retiré"));
  await page.goto(`${HERE}?ouvert=${out}`);
  await expect(page.locator(".w-old")).toHaveAttribute("open", "");
  for (const theme of ["creme", "sauge", "brique", "gris"]) {
    await dressed(page, "theme", theme);
    for (const [width, height] of WIDTHS) for (const size of SIZES) {
      await page.setViewportSize({ width, height });
      await dressed(page, "size", size);
      expect(await faults(page, "main, main *, .ehead *"), `${theme}, ${width} px, ${size}`).toEqual([]);
    }
    expect(await axe(page, "body"), theme).toEqual([]);
  }
});

test("on the recipe's card: the line right above « Publier », the quiet link that lands on the dish's heading; both whole at every size, and « Mes souvenirs » in « Menu »", async ({ page }) => {
  test.setTimeout(90_000);
  const [dish, card] = [hex(), hex()], words = `Au bal inventé ${dish.slice(0, 6)}, tout le monde a dansé pieds nus dans la cour.`;
  sql(recipeSql(dish, "Tarte du bal", words, card) + memorySql(hex(), dish, words) + memorySql(hex(), dish, "Un deuxième, tout court."));
  await page.goto(ME);
  const shown = page.locator(`#thread li[data-card="${card}"]`), line = shown.locator(".m-public"), link = shown.locator(".m-of a");
  await expect(line).toHaveText(WORDS["card.memory.public"]);
  expect(await line.evaluate((n) => n.nextElementSibling!.matches(".rc-acts") && n.nextElementSibling!.querySelector("button")!.textContent)).toBe(WORDS["btn.publish"]);
  await expect(link).toHaveText(WORDS["card.memories"].replace("{n}", "2"));
  for (const [width, height] of WIDTHS) for (const size of SIZES) {
    await page.setViewportSize({ width, height });
    await dressed(page, "size", size);
    expect(await faults(page, `li[data-card="${card}"] :is(.m-public, .m-of, .m-of a)`), `the card, ${width} px, ${size}`).toEqual([]);
    await page.locator("#menu").click();
    expect(await faults(page, "#panel .rows-menu > li, #panel .rows-menu a"), `« Menu », ${width} px, ${size}`).toEqual([]);
    const row = page.locator(`#panel a[href="${HERE}"]`);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport({ ratio: 1 });
    await page.locator("#panel-close").click();
  }
  expect(await axe(page, `li[data-card="${card}"]`)).toEqual([]);
  await dressed(page, "size", "normal");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/cuisine/souvenirs#r-${dish}$`));
  await expect(page.locator(`#r-${dish} > h2`)).toBeInViewport({ ratio: 1 });
  expect(plain(await page.locator(`#r-${dish} > h2`).textContent())).toBe("Tarte du bal");
  // Published: the line has gone, and the page says her site holds it.
  await page.goBack();
  await shown.getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(shown.locator(".m-public")).toHaveCount(0);
  await expect(link).toBeVisible();
  await page.goto(HERE);
  await expect(page.locator(`#r-${dish} li`).last().locator(".w-day")).toContainText(WORDS["memories.public"]);
  await expect(page.locator(`#r-${dish} li`).first().locator(".w-day")).not.toContainText(WORDS["memories.public"]);
});
