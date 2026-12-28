// Every touch is seen on the readers' pages, and a wait has one sign (design/decisions.md): each kind of
// control pressed and held takes the pressed ground, in the four looks; the title, the hidden door, shows nothing; a page
// that is slow to come keeps the control pressed and draws one line after 0.3 s; nothing is left pressed on the way back.
// The script's own rules are test-node/touch.test.ts's. Everything is made up. Chromium at a phone's size: what an
// iPhone draws under a finger is his to see.

import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });

/** One made-up recipe on the site; returns its address. */
async function published(page: Page): Promise<string> {
  const title = `Made-up touched ${String(Date.now()).slice(-6)}`;
  const input = { recipe_id: null, title, category: "Plats", serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["A made-up step."], tip: null, story: null, photos: null, later: null, remove: [] };
  await fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify([body([{ type: "tool_use", id: "toolu_touch", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply: ${title}.` }], "end_turn")]) });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up: ${title}`);
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: `A made-up reply: ${title}.` })).toHaveCount(1, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"], exact: true }).click();
  await expect(page.locator("#thread li.card").last().locator(".rc-state, .bravo")).toContainText(/Sur ton site depuis le |C'est sur ton site\./);
  await page.goto("/");
  return (await page.locator(".rrow").filter({ hasText: title }).getAttribute("href"))!;
}
const wear = (page: Page, theme: string) => page.evaluate((t) => { document.body.className = document.body.className.replace(/\btheme-\S+/, `theme-${t}`); }, theme);
/** What a control shows, and the pressed ground of the look it stands in. */
const ground = (page: Page, sel: string) => page.locator(sel).first().evaluate((n) => {
  const probe = document.createElement("i");
  probe.style.color = "var(--touch)";
  document.body.append(probe);
  const s = getComputedStyle(n), seen = { pressed: s.backgroundColor === getComputedStyle(probe).color, flash: s.getPropertyValue("-webkit-tap-highlight-color"), lit: n.classList.contains("going") };
  probe.remove();
  return seen;
});

/**
 * The recipe is slow: 1.2 s. While a page is awaited Playwright reads nothing of the one still shown, so that page notes
 * what `look` returns, frame by frame from the touch on `row`, by its own clock; it is read once the recipe is here.
 */
async function touchedAndSlow<T>(page: Page, recipe: string, row: string, look: () => T): Promise<{ at: number; seen: T }[]> {
  await page.route((url) => url.pathname === recipe, async (route) => { await new Promise((done) => setTimeout(done, 1200)); await route.continue(); }, { times: 1 });
  await page.evaluate(([sel, source]) => {
    const read = (0, eval)(`(${source})`), notes: object[] = [];
    document.querySelector(sel!)!.addEventListener("click", () => {
      const from = performance.now();
      (function frame() {
        notes.push({ at: performance.now() - from, seen: read() });
        sessionStorage.setItem("made-up-seen", JSON.stringify(notes));
        requestAnimationFrame(frame);
      })();
    });
  }, [row, String(look)]);
  await page.locator(row).click({ noWaitAfter: true });
  await page.waitForURL((url) => url.pathname === recipe);
  return page.evaluate(() => JSON.parse(sessionStorage.getItem("made-up-seen")!));
}

test("each control pressed and held takes the pressed ground within 0.1 s, in the four looks; the site's title shows nothing", async ({ page }) => {
  test.setTimeout(120_000);
  const recipe = await published(page), row = `.rrow[href="${recipe}"]`;
  const FLASH = "rgba(23, 24, 26, 0.14)";
  for (const [address, controls] of [["/", [row, "#menu"]], [recipe, [".back", "#menu",".act:not([hidden])", "a.act", ".backrow"]], ["/recette/made-up-nowhere", [".backrow"]]] as const) {
    await page.goto(address);
    for (const theme of ["creme", "gris", "sauge", "brique"]) {
      await wear(page, theme);
      for (const sel of controls) {
        const one = page.locator(sel).first(), at = `${address}, ${sel}, ${theme}`;
        await one.scrollIntoViewIfNeeded();
        expect(await ground(page, sel), at).toEqual({ pressed: false, flash: FLASH, lit: false });
        const box = (await one.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect.poll(() => ground(page, sel).then((g) => g.pressed), { message: at, timeout: 100, intervals: [10] }).toBe(true);
        // Let go beside it: no click, nothing held.
        await page.mouse.move(1, 1);
        await page.mouse.up();
        await expect.poll(() => ground(page, sel).then((g) => g.pressed || g.lit), { message: `${at}, let go`, timeout: 1000 }).toBe(false);
      }
    }
  }
  // The hidden door: no ground, no flash of the phone's.
  await page.goto("/");
  const title = page.locator("#titre .large"), box = (await title.boundingBox())!;
  const drawn = () => title.evaluate((n) => { const s = getComputedStyle(n); return [s.backgroundColor, s.color, s.opacity, s.getPropertyValue("-webkit-tap-highlight-color")]; });
  const before = await drawn();
  expect(before[3]).toBe("rgba(0, 0, 0, 0)");
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  expect(await drawn()).toEqual(before);
  await page.mouse.up();
  expect(await page.locator(".going, .going-line").count()).toBe(0);
});

test("a photo not there keeps its place and its ground, with no room for a broken picture's sign: still on its way at a tap, or refused by the site; a whole one is not touched (K36)", async ({ page }) => {
  test.setTimeout(90_000);
  const recipe = await published(page), row = `.rrow[href="${recipe}"]`;
  await page.route((url) => url.pathname === "/photo/made-up-never", () => {});
  await page.route((url) => url.pathname === "/photo/made-up-refused", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  // Three photos as a row draws them: never answered, refused, whole.
  await page.evaluate(() => {
    const whole = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>');
    for (const [name, src] of [["never", "/photo/made-up-never"], ["refused", "/photo/made-up-refused"], ["whole", whole]] as const) {
      const p = document.createElement("img");
      p.className = "thumb"; p.id = name; p.alt = ""; p.src = src;
      document.querySelector("main")!.prepend(p);
    }
  });
  /** Of each: its size, the room left inside its padding, where a browser draws its sign, and its ground. */
  const drawn = () => ["never", "refused", "whole"].map((id) => {
    const n = document.getElementById(id)!, s = getComputedStyle(n), r = n.getBoundingClientRect(), px = (v: string) => parseFloat(v);
    return { size: [r.width, r.height], room: [r.width - px(s.paddingLeft) - px(s.paddingRight), r.height - px(s.paddingTop) - px(s.paddingBottom)].map(Math.round), ground: s.backgroundColor };
  });
  await expect.poll(async () => (await page.evaluate(drawn))[1]!.room).toEqual([0, 0]);
  const [before, , whole] = await page.evaluate(drawn);
  expect(before!.size[0]).toBeGreaterThan(40);
  expect(before!.room).toEqual(before!.size.map(Math.round)); // while it comes, nothing is changed
  expect(before!.ground).not.toBe("rgba(0, 0, 0, 0)");
  const quiet = { size: before!.size, room: [0, 0], ground: before!.ground };
  const notes = await touchedAndSlow(page, recipe, row, drawn);
  expect(notes.at(-1)!.at).toBeGreaterThan(300);
  // From the frame after the touch until the page is gone.
  for (const { at, seen } of notes.slice(1)) expect(seen, `${at} ms`).toEqual([quiet, quiet, whole]);
});

test("a page slow to come: the row stays pressed, no line at 0.2 s, the line after 0.3 s — whole and still with reduced motion; nothing is left on the way back", async ({ page }) => {
  test.setTimeout(90_000);
  const recipe = await published(page), row = `.rrow[href="${recipe}"]`;
  for (const still of [false, true]) {
    await page.emulateMedia({ reducedMotion: still ? "reduce" : "no-preference" });
    await page.goto("/");
    const notes = await touchedAndSlow(page, recipe, row, () => {
      const probe = document.body.appendChild(document.createElement("i")), as = (colour: string) => { probe.style.color = colour; return getComputedStyle(probe).color; };
      const held = [...document.querySelectorAll(".going")], lines = [...document.querySelectorAll(".going-line")], r = lines[0]?.getBoundingClientRect(), part = lines[0] && getComputedStyle(lines[0], "::before");
      const seen = {
        held: held.map((n) => [n.getAttribute("href"), getComputedStyle(n).backgroundColor === as("var(--touch)")]), lines: lines.length,
        line: r && part ? { top: r.top, height: r.height, wide: r.width === document.documentElement.clientWidth, colour: part.backgroundColor === as("var(--link)"), moves: part.animationName !== "none", whole: parseFloat(part.width) === r.width, spoken: lines[0]!.getAttribute("aria-hidden") } : null,
      };
      probe.remove();
      return seen;
    });
    expect(notes.filter((n) => n.at < 295 && n.seen.lines > 0)).toEqual([]);
    for (const { at, seen } of notes.slice(1)) expect(seen.held, `${at} ms`).toEqual([[recipe, true]]);
    expect(notes.at(-1)!.seen).toMatchObject({ lines: 1, line: { top: 0, height: 3, wide: true, colour: true, moves: !still, whole: still, spoken: "true" } });
    await expect(page.locator(".going, .going-line")).toHaveCount(0);
    await page.goBack();
    await expect(page.locator(row)).toBeVisible();
    await expect(page.locator(".going, .going-line")).toHaveCount(0);
    expect((await ground(page, row)).pressed).toBe(false);
  }
});

test("a small photo the site does not give is drawn from its large address, asked once; one truly gone is not asked again", async ({ page }) => {
  const id = "0".repeat(32), asked: string[] = [];
  // A real picture of the repository: of a one-pixel one, Chrome keeps the small copy's density once `srcset` is gone and reads a width of 0.
  const picture = readFileSync(new URL("./showcase-photos/clafoutis-1.jpg", import.meta.url));
  let gone = false;
  await page.route("**/photo/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    return gone || path.includes("-720") ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ status: 200, contentType: "image/jpeg", body: picture });
  });
  const add = () => page.evaluate((name) => {
    document.body.insertAdjacentHTML("beforeend", `<img id="made-up" src="/photo/${name}-720.jpg" srcset="/photo/${name}-720.jpg 720w, /photo/${name}.jpg 2048w" sizes="180px" width="72" height="72" alt="">`);
  }, id);
  await page.goto("/");
  await add();
  const img = page.locator("#made-up");
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  expect(asked.at(-1)).toBe(`/photo/${id}.jpg`);
  gone = true;
  await img.evaluate((i) => i.remove());
  asked.length = 0;
  await page.reload();
  await add();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.style.boxSizing)).toBe("border-box");
  await page.waitForTimeout(500);
  expect(asked.filter((path) => path.includes(id))).toEqual([`/photo/${id}-720.jpg`, `/photo/${id}.jpg`]); // the home's own photos aside
});
