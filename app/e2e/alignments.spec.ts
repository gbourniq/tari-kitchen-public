// The edges of the bar, of the panel and of her pages, compared by pixel (design/product.md, « For the next batch »;
// design/decisions.md), at four widths and in the three text sizes. The numbers on
// « Menu » are put there by its own script; the other marks are the page's own, or put there as the server writes them.
// Every word is made up. Chromium at a phone's size: not a phone.

import { expect, test, type Page } from "@playwright/test";
import { AGENT_PATH } from "../src/agent-words.ts";
import { WORDS } from "../src/words.ts";
import { openTodo } from "./fixtures.mjs";

const ME = "/cuisine/", ROWS = "/cuisine/menu", WISHES = "/cuisine/souhaits";
const WIDTHS = [320, 375, 393, 1200], SIZES = ["normal", "grand", "tres-grand"] as const;
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);
const says = (page: Page, n: number) => page.evaluate((k) => (window as unknown as { menuWaiting: (n: number) => void }).menuWaiting(k), n);
const ready = async (page: Page, path: string) => { await page.goto(path); if (path === ME) await expect(page.locator("#thread li").first()).toBeVisible(); };
/** `measure`, at each width and each text size: what it finds wrong, with where. */
async function everywhere(page: Page, measure: () => Promise<string[]>): Promise<string[]> {
  const wrong: string[] = [];
  for (const width of WIDTHS) for (const size of SIZES) {
    await page.setViewportSize({ width, height: 800 });
    await sized(page, size);
    wrong.push(...(await measure()).map((w) => `${width}, ${size}: ${w}`));
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wrong.push(`${width}, ${size}: sideways`);
  }
  return wrong;
}

test("(a) the page's title: 6 px after « Menu » on one line, as before; under its strokes on two lines; in the living dress, whose « Menu » is a pill, 12 px after it (8 on a narrow screen) and under its edge; « Menu » whole to touch, 48 px", async ({ page }) => {
  test.setTimeout(120_000);
  let under = 0;
  for (const path of [ME, WISHES, "/cuisine/belle-photo", `/cuisine/${AGENT_PATH}`, "/", ROWS]) {
    await ready(page, path);
    expect(await everywhere(page, async () => {
      const wrong: string[] = [];
      for (const n of path === ROWS ? [0] : [0, 4, 12]) {
        if (path !== ROWS) await says(page, n);
        const seen = await page.evaluate(() => {
          const bar = document.querySelector(".hbar")!, title = bar.querySelector(":scope > h1"), menu = bar.querySelector(":scope > .menu"), out: string[] = [], words = document.createRange();
          if (title) words.selectNodeContents(title);
          const w = title ? words.getBoundingClientRect() : null, m = menu?.getBoundingClientRect();
          const strokes = menu ? menu.querySelector("svg")!.getBoundingClientRect().left : bar.getBoundingClientRect().left + parseFloat(getComputedStyle(bar).paddingLeft) + 10;
          // Her own pages in the dress: the pill stands 14 px from the side, and what is under it at its edge.
          const pill = document.body.classList.contains("comptoir"), edge = pill ? (m ? m.left : strokes - 10) : strokes, after = pill ? (innerWidth < 360 ? 8 : 12) : 6;
          const below = !!w && (!m || w.top >= m.bottom - 0.5);
          if (w && below && Math.abs(w.left - edge) > 0.5) out.push(`the title at ${w.left}, not ${edge}`);
          if (w && !below && Math.abs(w.left - m!.right - after) > 0.5) out.push(`the title ${w.left - m!.right} px after « Menu »`);
          if (m && (m.height < 47.5 || m.width < 47.5)) out.push(`${m.width} × ${m.height} to touch`);
          for (const x of m ? [m.left + 2, (m.left + m.right) / 2, m.right - 2] : []) if (!menu!.contains(document.elementFromPoint(x, (m!.top + m!.bottom) / 2))) out.push(`« Menu » covered at ${x}`);
          return { out, under: below && !!m };
        });
        if (seen.under) under++;
        wrong.push(...seen.out.map((o) => `${n} waiting: ${o}`));
      }
      return wrong;
    }), path).toEqual([]);
  }
  expect(under).toBeGreaterThan(0); // else the second line was never seen
});

test("(b) a row of the panel under her finger: its ground from one edge of the panel to the other, as that of the page she is on; in the living dress a pill of its own, 12 px from each edge; every row, that page's and the first one included", async ({ page }) => {
  for (const path of [ME, "/"]) {
    await ready(page, path);
    await says(page, 4);
    await page.locator("#menu").click();
    await expect(page.locator("#panel")).toBeVisible();
    expect(await everywhere(page, () => page.evaluate(() => {
      const edge = document.getElementById("panel")!.getBoundingClientRect(), out: string[] = [], probe = document.body.appendChild(document.createElement("i"));
      for (const a of document.querySelectorAll<HTMLElement>("#panel .rows-menu a:not([hidden])")) {
        const name = a.textContent, r = a.getBoundingClientRect(), before = JSON.stringify(r);
        if (getComputedStyle(a).boxShadow !== "none") out.push(`${name}: a shadow at rest`);
        a.classList.add("going"); // the same rule as under her finger
        const s = getComputedStyle(a), at = [...s.boxShadow.matchAll(/(-?[\d.]+)px 0px 0px 0px/g)].map((m) => Number(m[1])).sort((x, y) => x - y);
        if (document.body.classList.contains("comptoir")) { // corners of 24 px, no shadow
          if (s.boxShadow !== "none" || s.borderTopLeftRadius !== "24px" || Math.abs(r.left - edge.left - 12) > 0.5 || Math.abs(edge.right - r.right - 12) > 0.5) out.push(`${name}: ${s.boxShadow}, ${s.borderTopLeftRadius}, from ${r.left} to ${r.right}`);
          probe.style.color = "var(--touch)"; if (s.backgroundColor !== getComputedStyle(probe).color) out.push(`${name}: ${s.backgroundColor} under her finger`);
        } else if (at.length !== 2 || Math.abs(r.left + at[0]! - edge.left) > 0.5 || Math.abs(r.right + at[1]! - edge.right) > 0.5) out.push(`${name}: ${s.boxShadow}, from ${r.left} to ${r.right}`);
        if (!document.body.classList.contains("comptoir") && !s.boxShadow.includes(s.backgroundColor)) out.push(`${name}: two colours, ${s.boxShadow} and ${s.backgroundColor}`);
        if (JSON.stringify(a.getBoundingClientRect()) !== before) out.push(`${name}: it moves`);
        a.classList.remove("going");
        if (r.height < 47.5) out.push(`${name}: ${r.height} px to touch`);
      }
      return out;
    })), path).toEqual([]);
    // …and by a finger's own press, once.
    const box = (await page.locator("#panel .rows-menu a").nth(1).boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    expect(await page.locator("#panel .rows-menu a").nth(1).evaluate((a) => { const s = getComputedStyle(a); return s.boxShadow !== "none" || (document.body.classList.contains("comptoir") && s.backgroundColor !== "rgba(0, 0, 0, 0)"); }), path).toBe(true);
    await page.mouse.move(1, 1);
    await page.mouse.up();
  }
});

test("(c) « Mes souhaits »: 8 px above « Anciens souhaits », its row bringing the rest: to the eye, the space above « En attente »; alone on the page, under « À regarder », under « En attente »", async ({ page }) => {
  await ready(page, WISHES);
  // The groups as the server writes them (src/her-page.ts, `wishesPage`), so that each stands where it is asked for.
  const list = `<ul class="w-list"><li><details><summary><span class="w-line">Made-up wish</span><span class="w-day">22 déc.</span></summary></details></li></ul>`;
  const group = (tag: string) => `<section class="w-group w-${tag}"><h2>Made-up group</h2>${list}</section>`;
  const old = `<details class="w-group w-old"><summary><h2>Made-up old ones</h2></summary>${list}</details>`;
  for (const [what, groups] of Object.entries({ alone: old, "under « À regarder »": group("look") + old, "under « En attente »": group("look") + group("noted") + old })) {
    await page.evaluate((html) => { document.querySelector("main.wishes")!.innerHTML = html; }, groups);
    expect(await everywhere(page, () => page.evaluate(() => {
      const out: string[] = [], box = (n: Element) => n.getBoundingClientRect(), main = document.querySelector("main.wishes")!;
      const above = (g: Element) => box(g.querySelector("h2")!).top - (g.previousElementSibling ? box(g.previousElementSibling).bottom : box(main).top + parseFloat(getComputedStyle(main).paddingTop));
      const folded = main.querySelector(".w-old")!, noted = main.querySelector(".w-noted"), row = box(folded.querySelector("summary")!);
      const margin = row.top - (folded.previousElementSibling ? box(folded.previousElementSibling).bottom : box(main).top + parseFloat(getComputedStyle(main).paddingTop));
      if (Math.abs(margin - 8) > 0.5) out.push(`${margin} px of margin`);
      if (Math.abs(above(folded) - (noted ? above(noted) : 20)) > 5) out.push(`${above(folded)} px above its heading, not some 20`);
      if (row.height < 47.5) out.push(`${row.height} px to touch`);
      return out;
    })), what).toEqual([]);
  }
});

test("(d) her empty home: « raconte-lui » is on one line, at every width and text size", async ({ page }) => {
  await ready(page, "/");
  // This site holds recipes: the line stands there as the server writes it (test/readers.test.ts holds the writing).
  const words = WORDS["fam.empty.how"].replace("{fam.mine}", WORDS["fam.mine"]);
  await page.evaluate((html) => { document.querySelector("main")!.innerHTML = `<p class="group emptyline" style="margin-top:12px;max-width:19em;font-weight:400">${html}</p>`; },
    words.replace("raconte-lui", `<span class="nb" style="white-space:nowrap">raconte-lui</span>`));
  await expect(page.locator(".nb")).toHaveText("raconte-lui");
  expect(await everywhere(page, () => page.evaluate(() => {
    const line = document.querySelector<HTMLElement>(".emptyline")!, lines = document.querySelector(".nb")!.getClientRects().length;
    return [...(lines === 1 ? [] : [`on ${lines} lines`]), ...(line.scrollWidth <= line.clientWidth + 1 ? [] : ["cut"])];
  }))).toEqual([]);
});

test("(e) the disc of the first row, with 4, 10, 12 and 99: clear of the words, inside the edge, centred on the icons, round at one figure; in the panel and on the page of the rows; the disc in the bar as it was", async ({ page }) => {
  for (const path of [ME, "/", ROWS]) {
    await ready(page, path);
    if (path !== ROWS) { await says(page, 4); await page.locator("#menu").click(); await expect(page.locator("#panel")).toBeVisible(); }
    expect(await everywhere(page, () => page.evaluate(() => {
      const out: string[] = [], row = document.querySelector<HTMLElement>(".rows-menu > .row-waits > a")!, disc = row.querySelector<HTMLElement>(".wait-n")!, box = (n: Element) => n.getBoundingClientRect();
      row.hidden = false;
      const icon = box(document.querySelectorAll(".rows-menu > li")[1]!.querySelector("svg")!), edge = document.getElementById("panel") ? box(document.getElementById("panel")!).left : 0;
      for (const n of [4, 10, 12, 99]) {
        disc.textContent = String(n);
        const d = box(disc), words = box(row.firstElementChild!), said = `${n}: from ${d.left} to ${d.right}, the words at ${words.left}`;
        if (words.left - d.right < 5) out.push(`${said}, not clear of them`);
        if (d.left < edge + 2) out.push(`${said}, at the edge`);
        if (Math.abs((d.left + d.right - icon.left - icon.right) / 2) > 0.6) out.push(`${said}, not on the icons' column`);
        if (n < 10 ? Math.abs(d.width - d.height) > 0.6 : d.width < d.height - 0.6) out.push(`${said}, not round: ${d.width} × ${d.height}`);
        if (disc.scrollWidth > disc.clientWidth + 1) out.push(`${said}, its figures cut`);
        if (box(row).height < 47.5) out.push(`${said}, ${box(row).height} px to touch`);
      }
      const bar = document.querySelector("#menu .wait-n");
      if (bar && Math.abs(parseFloat(getComputedStyle(bar).paddingLeft) - 0.45 * parseFloat(getComputedStyle(bar).fontSize)) > 0.1) out.push("the bar's own disc has changed");
      return out;
    })), path).toEqual([]);
  }
});

test("(f) « À compléter », open, with one line and with twenty: its heading, « Fermer », its rows' words and the lines between them on one edge, that of the bar's strokes — in the living dress, that of the page's own words; the arrows on the other; the touch from side to side", async ({ page }) => {
  for (const many of [1, 20]) {
    await page.unroute("**/cuisine/api/thread*");
    await page.route("**/cuisine/api/thread*", async (route) => {
      const read = await route.fetch();
      await route.fulfill({ response: read, json: { ...(await read.json()), turn: null, avis: null, todo: Array.from({ length: many }, (_, i) => ({ recipe_id: String(i).padStart(32, "b"), title: `Made-up recipe ${i}, under a title long enough for a second line`, missing: ["steps"], unpublished: false, changed: false, ask: { fixed_id: "ask.steps", text: "Made-up question?" }, card: null })) } });
    });
    await page.goto(ROWS); // so that the next one is a new page, not a mark on the same
    await ready(page, ME);
    await openTodo(page);
    await expect(page.locator("#todo-list li")).toHaveCount(many);
    expect(await everywhere(page, () => page.evaluate(() => {
      const out: string[] = [], box = (n: Element) => n.getBoundingClientRect(), off = (a: number, b: number) => Math.abs(a - b) > 0.5;
      const left = document.body.classList.contains("comptoir") ? box(document.querySelector(".hbar")!).left + 20 : box(document.querySelector("#menu > svg")!).left, title = document.createRange(), sheet = box(document.querySelector(".todo-open")!), close = box(document.getElementById("todo-close")!);
      title.selectNodeContents(document.getElementById("todo-title")!);
      if (off(title.getBoundingClientRect().left, left)) out.push(`its heading at ${title.getBoundingClientRect().left}, not ${left}`);
      if (off(close.left, left)) out.push(`« Fermer » at ${close.left}`);
      const right = close.right;
      for (const [i, li] of [...document.querySelectorAll("#todo-list li")].entries()) {
        const b = li.querySelector("button")!, r = box(b), arrow = getComputedStyle(b, "::after"), line = getComputedStyle(li, "::before");
        if (off(box(b.querySelector("b")!).left, left)) out.push(`row ${i} at ${box(b.querySelector("b")!).left}`);
        // A square turned by 45 degrees: its point is some 2 px past its box, which is its margin.
        const point = r.right - parseFloat(getComputedStyle(b).paddingRight) - parseFloat(arrow.marginRight) + (Math.SQRT2 - 1) * parseFloat(arrow.width) / 2;
        if (Math.abs(point - right) > 1) out.push(`row ${i}, its arrow ends at ${point}, not ${right}`);
        if (i && (off(box(li).left + parseFloat(line.left), left) || off(box(li).right - parseFloat(line.right), right))) out.push(`the line above row ${i}: ${line.left}, ${line.right}`);
        if (r.height < 47.5 || off(r.left, sheet.left) || off(r.right, sheet.right)) out.push(`row ${i}: the touch from ${r.left} to ${r.right}, ${r.height} px`);
      }
      return out;
    })), `${many}`).toEqual([]);
  }
});
