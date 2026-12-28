// Every touch in her kitchen is seen (design/decisions.md), as touch.spec.ts holds it for the site: each
// control pressed takes the one pressed ground, in the four looks; a dark one gets lighter, stays dark and keeps its white sign; « Menu »,
// whose panel opens on the page, leaves nothing pressed behind, and a row of it that is slow to answer shows the wait.
// Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { CHAT, openTodo } from "./fixtures.mjs";
import { WORDS } from "../src/words.ts";

const ME = "/cuisine/";
const wear = (page: Page, theme: string) => page.evaluate((t) => { document.body.className = document.body.className.replace(/\btheme-\S+/, `theme-${t}`); if (document.body.classList.contains("comptoir")) document.body.classList.add("a-elle"); }, theme); // a look she has kept, as the page says it in the living dress
/** Whether a control has the ground asked for, as this look mixes it, and the colour of its words on it. */
const ground = (page: Page, sel: string, asked = "var(--touch)") => page.locator(sel).first().evaluate((n, colour) => {
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.color = colour;
  const is = getComputedStyle(n).backgroundColor === getComputedStyle(probe).color;
  probe.remove();
  return is;
}, asked);
/** « Envoyer » pressed: near-black, a step lighter; in the living dress the lit red, a step darker, its word cream. */
const DARK = CHAT ? "color-mix(in srgb, var(--feu) 88%, #000)" : "color-mix(in srgb, var(--main) 78%, white)";

/** Pressed, held, and let go beside it: no click, nothing held. */
async function pressed(page: Page, sel: string, at: string, asked?: string) {
  const one = page.locator(sel).first();
  await one.scrollIntoViewIfNeeded();
  expect(await ground(page, sel, asked), `${at}, before`).toBe(false);
  const box = (await one.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // The page says after how many of its own frames the ground is there: a clock out here counts this computer's other work.
  await one.evaluate((n, colour) => {
    n.addEventListener("pointerdown", () => {
      let frames = 0;
      (function look() {
        const probe = document.body.appendChild(document.createElement("i"));
        probe.style.color = colour;
        const there = getComputedStyle(n).backgroundColor === getComputedStyle(probe).color;
        probe.remove();
        if (there || frames > 60) (window as any).__frames = there ? frames : -1;
        else { frames++; requestAnimationFrame(look); }
      })();
    }, { once: true });
  }, asked ?? "var(--touch)");
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => (window as any).__frames ?? null), { message: at }).not.toBeNull();
  const frames = await page.evaluate(() => { const f = (window as any).__frames; delete (window as any).__frames; return f; });
  expect(frames, `${at}: frames before its ground`).toBeGreaterThanOrEqual(0);
  expect(frames, `${at}: frames before its ground`).toBeLessThanOrEqual(2);
  expect(await ground(page, sel, asked), `${at}, held`).toBe(true);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect.poll(() => ground(page, sel, asked), { message: `${at}, let go`, timeout: 1000 }).toBe(false);
}

test("each control of her kitchen, pressed and held, takes the pressed ground within two frames of the page in the four looks; the dark arrow gets lighter, stays dark and keeps its white sign", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(`**${ME}api/thread*`, async (route) => {
    const read = await route.fetch();
    await route.fulfill({ response: read, json: { ...(await read.json()), turn: null, avis: null, wishes: 3, todo: [0, 1].map((i) => ({ recipe_id: String(i).padStart(32, "b"), title: `Made-up recipe ${i}`, missing: ["steps"], unpublished: false, changed: false })) } });
  });
  for (const theme of ["creme", "gris", "sauge", "brique"]) {
    await page.goto(ME);
    await expect(page.locator("#todo-list li")).toHaveCount(2);
    await wear(page, theme);
    for (const sel of ["#menu", "#photo-btn"]) await pressed(page, sel, `her chat, ${sel}, ${theme}`);
    await page.fill("#text", "made-up words");
    await pressed(page, "#send", `her chat, the arrow, ${theme}`, DARK);
    expect(await page.locator("#send").evaluate((n) => getComputedStyle(n).color)).toBe("rgb(255, 255, 255)"); // on her own accent; the cream words are the dress's own red's
    await page.fill("#text", "");
    await openTodo(page);
    for (const sel of [".todo-item", "#todo-close"]) await pressed(page, sel, `« À compléter », ${sel}, ${theme}`);
    await page.locator("#todo-close").click();
    await page.locator("#menu").click();
    for (const sel of ["#panel-close", "#site", "#wishes"]) await pressed(page, sel, `« Menu », ${sel}, ${theme}`);
    await page.goto(`${ME}belle-photo`);
    await wear(page, theme);
    if (CHAT) await page.locator("#copier").click(); // the card, whose « Ouvrir ChatGPT » is the lit one: pressed, a step darker
    for (const sel of ["#menu", "#chatgpt"]) await pressed(page, sel, `Tari Studio, ${sel}, ${theme}`, CHAT && sel === "#chatgpt" ? DARK : undefined);
  }
});

test("« Menu » leaves nothing pressed: the panel open, no control held and no line; a section slow to come shows the one sign after the touch, with the panel gone, and nothing is left on the way back; the row of this page holds nothing", async ({ page }) => {
  for (const from of [ME, "/", `${ME}belle-photo`]) {
    await page.goto(from);
    if (from === ME) await expect(page.locator("#thread li").first()).toBeVisible();
    await page.locator("#menu").click();
    await expect(page.locator("#panel")).toBeVisible();
    await page.waitForTimeout(400); // past the 0.3 s after which a held control draws the line
    expect(await page.locator(".going, .going-line").count(), from).toBe(0);
    await page.locator(`#panel a[aria-current="page"]`).click();
    await expect(page.locator("#panel")).toBeHidden();
    await page.waitForTimeout(400);
    expect(await page.locator(".going, .going-line").count(), `${from}, its own row`).toBe(0);
    // Slow: 0.9 s. While a page is awaited Playwright reads nothing of the one still shown, so that page notes, frame by
    // frame from her touch, whether the panel is there and where the line is; it is read once the next page is here.
    await page.route((url) => url.pathname === `${ME}souhaits`, async (route) => { await new Promise((done) => setTimeout(done, 900)); await route.continue(); }, { times: 1 });
    await page.evaluate((words) => {
      const w = document.getElementById("wishes")!, seen: [number, boolean, number | null][] = [];
      w.textContent = words; w.hidden = false; // as after her first wish
      w.addEventListener("click", () => {
        const from = performance.now();
        (function look() {
          seen.push([performance.now() - from, (document.getElementById("panel") as HTMLDialogElement).open, document.querySelector(".going-line")?.getBoundingClientRect().top ?? null]);
          sessionStorage.setItem("made-up-seen", JSON.stringify(seen));
          requestAnimationFrame(look);
        })();
      });
    }, WORDS["wishes.title"]);
    await page.locator("#menu").click();
    await page.locator("#wishes").click({ noWaitAfter: true });
    await page.waitForURL((url) => url.pathname === `${ME}souhaits`);
    const seen: [number, boolean, number | null][] = await page.evaluate(() => JSON.parse(sessionStorage.getItem("made-up-seen")!));
    expect(seen.slice(1).filter(([, open]) => open), `${from}: the panel after the touch`).toEqual([]);
    expect(seen.filter(([at, , line]) => at < 295 && line !== null), `${from}: a line too early`).toEqual([]);
    expect(seen.at(-1)![2], `${from}: the line, at the top, while she waits`).toBe(0);
    await expect(page.locator(".going, .going-line")).toHaveCount(0);
    await page.goBack();
    await expect(page.locator("#menu")).toBeVisible();
    await expect(page.locator(".going, .going-line")).toHaveCount(0);
  }
});
