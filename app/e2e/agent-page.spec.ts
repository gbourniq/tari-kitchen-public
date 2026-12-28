// Her page about her agent, as drawn (design/product.md): every word there with no script and with reduced
// motion; nothing wider than the screen, nothing read under 16 px, 48 px to touch, from 320 to 834 px at the three text
// sizes; headings follow her text's size; no request but its own files; the way back opens her thread, what she had
// typed still there. Chromium at a phone's size: not a phone.

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { AGENT_PATH, AGENT_TITLE, HE_READS } from "../src/agent-words.ts";
import { typed } from "../src/dress.ts";
import { CHAT, plain } from "./fixtures.mjs";

const ME = "/cuisine/", HERE = `${ME}${AGENT_PATH}`;

test("her page about her agent: whole and readable at every width and text size, two columns only where there is room, no request but its files", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto(HERE);
  await expect(page.locator("h1")).toHaveText(AGENT_TITLE);
  await page.waitForLoadState("networkidle");
  // Her living dress's sheet; the touch's script; « Menu »'s, and its one question once the page is shown: the page of the rows, for the wishes' (design/product.md).
  expect(asked.filter((path) => path !== HERE && !/^\/touch-[0-9a-f]+\.js$|^\/cuisine\/page\/(?:(?:cuisine|comptoir)-[0-9a-f]+\.css|menu-[0-9a-f]+\.mjs)$|^\/cuisine\/menu$|icon|manifest|favicon/.test(path))).toEqual([]);
  for (const width of [320, 375, 393, 834]) for (const [size, figure] of [["normal", 1], ["grand", 1.15], ["tres-grand", 1.3]] as const) for (const theme of ["creme", "gris"]) {
    await page.setViewportSize({ width, height: 760 });
    await page.evaluate(([s, t]) => { document.body.className = document.body.className.replace(/\b(size|theme)-\S+/g, "").replace(/\s+/g, " ").trim() + ` size-${s} theme-${t}`; }, [size, theme] as const);
    const seen = await page.evaluate(() => {
      const px = (sel: string) => Math.round(parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize) * 100) / 100, sides = [...document.querySelectorAll(".a-pair > div")].map((d) => d.getBoundingClientRect());
      const words = [...document.querySelectorAll<HTMLElement>("body *")].filter((n) => n.getClientRects().length && !n.matches(".unseen") && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()));
      // The dot of « Quoi de neuf ? » on « Menu » moves nothing of the page; what it says is for a screen reader, in a box of 1 px on purpose.
      const places = () => [...document.querySelectorAll("main, main *")].map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(" "); }).join("|");
      const menu = document.getElementById("menu")!, dot = menu.querySelector(".neuf"), withIt = places();
      dot?.remove();
      const still = places() === withIt;
      if (dot) menu.append(dot);
      return { dot: !!dot, still, sideways: document.documentElement.scrollWidth > innerWidth, small: words.filter((n) => parseFloat(getComputedStyle(n).fontSize) < 16).length, cut: words.filter((n) => getComputedStyle(n).display !== "inline" && n.scrollWidth > n.clientWidth + 1).map((n) => n.className || n.tagName),
        out: words.filter((n) => { const r = n.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 1; }).length, touch: [...document.querySelectorAll("a:not(#panel a)")].every((a) => a.getBoundingClientRect().height >= 48),
        title: px("main h1"), heading: px("main h2"), step: px("main h3"), beside: sides[1]!.left >= sides[0]!.right, moves: [...document.querySelectorAll("*")].filter((n) => getComputedStyle(n).animationName !== "none").length, serif: /serif/.test(getComputedStyle(document.querySelector("main h2")!).fontFamily) };
    });
    const by = (n: number) => Math.round(n * typed(figure) * 100) / 100;
    expect(seen, `${width} px, ${size}, ${theme}`).toEqual({ dot: true, still: true, sideways: false, small: 0, cut: [], out: 0, touch: true, title: by(CHAT && width >= 360 ? 40 : 34), heading: by(CHAT && width >= 360 ? 29 : 26), step: by(19), beside: width >= 640, moves: 0, serif: true });
    if (process.env.TARI_KEEP_SHOT && theme === "creme") { // in two halves: past 16,384 real pixels Chromium draws the page's top again in place of its end
      const half = Math.ceil(await page.evaluate(() => document.documentElement.scrollHeight) / 2);
      for (const part of [0, 1]) await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/agent-${width}-${size}-${part + 1}.png`, fullPage: true, clip: { x: 0, y: part * half, width, height: half } });
    }
  }
  const seen = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(seen.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(" | ")}`)).toEqual([]);
});

test("the same words with no script and with reduced motion; it scrolls under a finger to its last line", async ({ page, browser, baseURL }) => {
  await page.goto(HERE);
  const words = await page.locator("main").innerText();
  expect(plain(words)).toContain(HE_READS);
  const still = await browser.newContext({ baseURL, javaScriptEnabled: false, reducedMotion: "reduce", storageState: await page.context().storageState() }), quiet = await still.newPage();
  await quiet.goto(HERE);
  expect(await quiet.locator("main").innerText()).toBe(words);
  await still.close();
  await page.mouse.move(180, 400);
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(40); }
  expect(await page.evaluate(() => document.querySelector("main")!.lastElementChild!.getBoundingClientRect().bottom <= innerHeight + 1)).toBe(true);
});

test("the two ways to her chat, « Menu » at the top and the button after the examples, open her thread, and what she had typed is still in her box", async ({ page }) => {
  for (const which of ["by the menu", "by the button"]) {
    await page.goto(ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await page.fill("#text", `made-up words half written ${which}`);
    await page.goto(HERE);
    if (which === "by the menu") await page.locator("#menu").click();
    await page.locator(which === "by the menu" ? `.rows-menu a[href="${ME}"]` : 'main a[href="./"]').click();
    await page.waitForURL((url) => url.pathname === ME);
    await expect(page.locator("#thread li").first()).toBeVisible();
    await expect(page.locator("#text")).toHaveValue(`made-up words half written ${which}`);
    await page.fill("#text", "");
  }
});
