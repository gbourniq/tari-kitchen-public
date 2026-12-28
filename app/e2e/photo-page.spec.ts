// « Tari Studio » (design/decisions.md), in a real browser: her touch copies the exact text and says so,
// aloud too; where the phone refuses, the text is shown and selected and never « Copié »; nothing cut or sideways and
// every touch 48 px, from 320 to 834 px, in the three text sizes; it scrolls under a real wheel; the way in is a row of
// « Menu » (menu.spec.ts); ChatGPT opens outside, and her unsent words are still in her box when she comes back. Nothing leaves this machine: the address outside is answered here. Chromium at a phone's size: not a
// phone.

import { expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { CHAT, whole } from "./fixtures.mjs";

const ME = "/cuisine/", HERE = `${ME}belle-photo`;
const TEXT = WORDS["belle.ask"].split("¶").join("\n");
/** A string of the site as the server draws it: its French spaces tied. */
const drawn = (words: string) => words.replace(/« /g, "« ").replace(/ »/g, " »").replace(/ ([:;!?])/g, " $1");
const sized = (page: Page, size: string) => page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + ` size-${s}`; }, size);

test("her touch copies the exact text, its line breaks real and no « ¶ »: the button says « Copié » and stays so, and it is said to a screen reader", async ({ page, context, baseURL }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL!).origin });
  await page.goto(HERE);
  const button = page.locator("#copier"), said = page.locator("#copie-dit");
  await expect(button).toHaveText(WORDS["belle.copy"]);
  await expect(page.locator("#demande")).toBeHidden();
  await expect(said).toHaveAttribute("role", "status");
  await expect(said).toHaveText("");
  await button.click();
  await expect(button).toHaveText(WORDS["belle.copied"]);
  await expect(said).toHaveText(WORDS["belle.copied"]);
  const held = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  expect(held).toBe(TEXT);
  expect(held).not.toContain("¶");
  await expect(page.locator("#a-la-main")).toBeHidden();
  await page.waitForTimeout(2_500);
  await expect(button).toHaveText(WORDS["belle.copied"]);
});

test("the copy refused: the older way is tried; refused too, the text is shown and selected whole, one line says how, and never « Copié »; with no script the text is in view and no button is dead", async ({ page, browser, baseURL }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.asked = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t: string) => { w.asked.push(["clipboard", t]); return Promise.reject(new Error("made up: refused")); } } });
    document.execCommand = ((what: string) => { w.asked.push([what, (document.activeElement as HTMLTextAreaElement).value]); return w.olderWay === true; }) as typeof document.execCommand;
  });
  await page.goto(HERE);
  await page.locator("#copier").click();
  await expect(page.locator("#demande")).toBeVisible();
  await expect(page.locator("#a-la-main")).toHaveText(drawn(WORDS["belle.hand"]));
  await expect(page.locator("#a-la-main")).toBeVisible();
  await expect(page.locator("#copie-dit")).toHaveText(drawn(WORDS["belle.hand"]));
  // Never « Copié » when nothing was; and no « Copier » of ours is left beside the line that names the phone's own.
  await expect(page.locator("#copier")).toHaveText(WORDS["belle.copy"]);
  await expect(page.locator("#copier")).toBeHidden();
  await expect(page.getByRole("button")).toHaveCount(CHAT ? 1 : 0); // with the dress, « Recommencer » under the card
  expect(await page.evaluate(() => (window as any).asked)).toEqual([["clipboard", TEXT], ["copy", TEXT]]);
  expect((await page.evaluate(() => getSelection()!.toString())).trim()).toBe(TEXT);
  await expect(page.locator("textarea")).toHaveCount(0);
  // The page opened again, the clipboard refused and the older way answering: « Copié », and the text stays put away.
  await page.reload();
  await page.evaluate(() => { (window as any).olderWay = true; });
  await page.locator("#copier").click();
  await expect(page.locator("#copier")).toHaveText(WORDS["belle.copied"]);
  await expect(page.locator("#demande")).toBeHidden();
  await expect(page.locator("#a-la-main")).toBeHidden();

  const bare = await browser.newContext({ baseURL, javaScriptEnabled: false, storageState: await page.context().storageState() }), still = await bare.newPage();
  await still.goto(HERE);
  await expect(still.locator("#demande")).toBeVisible();
  await expect(still.locator("#copier")).toBeHidden();
  await bare.close();
});

test("at 320, 375, 393 and 834 px, in the three text sizes, the (i) closed and open, the text shown: nothing cut, nothing sideways, nothing under 16 px, every touch 48 px; it scrolls to its last line under a real wheel", async ({ page }) => {
  await page.goto(HERE);
  await expect(page.locator(".b-tips li").first()).toBeHidden(); // closed until touched
  await page.locator(".b-tips > summary").click();
  await expect(page.locator(".b-tips li")).toHaveCount(6);
  await expect(page.locator(".b-tips li").first()).toBeVisible();
  for (const [width, height] of [[320, 568], [375, 667], [393, 852], [834, 1112]] as const) for (const size of ["normal", "grand", "tres-grand"]) for (const [open, shown] of [[false, false], [true, false], [true, true]] as const) {
    const at = `${width} × ${height}, ${size}, the (i) ${open ? "open" : "closed"}${shown ? ", the text shown" : ""}`;
    await page.setViewportSize({ width, height });
    await sized(page, size);
    await page.evaluate(([o, s]) => { document.querySelector<HTMLDetailsElement>(".b-tips")!.open = o; document.getElementById("demande")!.hidden = document.getElementById("a-la-main")!.hidden = !s; scrollTo(0, 0); }, [open, shown] as const);
    expect(await page.evaluate(() => {
      const out: string[] = [];
      for (const n of document.querySelectorAll<HTMLElement>("body *")) {
        if (n.matches("script, style, .unseen, #demo-band, #demo-band *") || !n.getClientRects().length) continue;
        const r = n.getBoundingClientRect(), words = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()), name = n.id || n.className || n.tagName;
        if (words && parseFloat(getComputedStyle(n).fontSize) < 16) out.push(`${name}: small`);
        if (words && (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline" || r.left < 0 || r.right > innerWidth)) out.push(`${name}: cut`);
        if (n.matches("a, button, summary") && (r.height < 47.5 || r.width < 48)) out.push(`${name}: ${Math.round(r.width)} × ${Math.round(r.height)}`);
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push("sideways");
      return out;
    }), at).toEqual([]);
    // A real wheel, never a scroll asked by the page: a page held to the screen refuses the one and accepts the other.
    const over = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    if (open && width <= 375 && size === "tres-grand") expect(over, at).toBeGreaterThan(0); // so the wheel is truly tried
    if (over > 0) {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, over + 200);
      await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: `${at}: ${over} px below the screen` }).toBeGreaterThanOrEqual(over - 1);
    }
    expect(await page.evaluate((o) => document.querySelector(o ? ".b-tips li:last-child" : ".b-tips > summary")!.getBoundingClientRect().bottom <= innerHeight + 1, open), at).toBe(true);
  }
});

test("her very first screen, the welcome alone, at 390 × 844 and the largest text: its last sentence is whole above her box", async ({ page }) => {
  await page.route("**/cuisine/api/thread*", async (route) => {
    const answer = await route.fetch({ url: whole(route.request().url()) }), j = (await answer.json()) as { messages: { fixed_id: string | null }[] };
    const welcome = j.messages.filter((m) => m.fixed_id?.startsWith("welcome.")).map((m) => ({ ...m, at: "2026-01-01T00:00:00.000Z" }));
    return route.fulfill({ response: answer, json: { ...j, messages: welcome, cards: [], looks: [], todo: [], corrects: {}, recalls: {}, avis: null, turn: null } });
  });
  await page.route((url) => url.pathname === ME, async (route) => {
    const answer = await route.fetch();
    return route.fulfill({ response: answer, body: (await answer.text()).replace(/\bsize-(normal|grand|tres-grand)\b(?=[^<>]*">)/, "size-tres-grand") });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ME);
  await expect(page.locator("#thread li.chat .them").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const view = document.getElementById("scroller")!.getBoundingClientRect(), last = [...document.querySelectorAll("#thread li.chat .them")].at(-1)!.getBoundingClientRect();
    return { largest: document.body.classList.contains("size-tres-grand"), below: Math.max(0, Math.round(last.bottom - view.bottom)), above: Math.max(0, Math.round(view.top - last.top)) };
  })).toEqual({ largest: true, below: 0, above: 0 });
});

test("from her kitchen and back: ChatGPT opens outside, told nothing of where she came from, and her unsent words are still in her box", async ({ page, context }) => {
  const words = `made-up words not sent ${Date.now()}`;
  let told: Record<string, string> | null = null;
  await context.route("https://chatgpt.com/**", (route) => { told = route.request().headers(); return route.fulfill({ contentType: "text/html", body: "<title>made up</title>" }); });
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", words);
  await page.locator("#menu").click();
  await page.locator("#belle-photo").click();
  await expect(page).toHaveURL(/\/cuisine\/belle-photo$/);
  await expect(page.locator("h1")).toHaveText(WORDS["belle.title"]);
  if (CHAT) await page.locator("#copier").click(); // the card, which holds the way out
  const [outside] = await Promise.all([context.waitForEvent("page"), page.locator("#chatgpt").click()]);
  await outside.waitForLoadState();
  expect([outside.url(), await outside.evaluate(() => window.opener), told!["referer"] ?? null]).toEqual(["https://chatgpt.com/#native", null, null]);
  await outside.close();
  await expect(page).toHaveURL(/\/cuisine\/belle-photo$/); // her page is where she left it
  await (CHAT ? page.locator("#retour") : page.locator(".b-steps").getByRole("link", { name: WORDS["fam.mine"] })).click();
  await expect(page).toHaveURL(/\/cuisine\/$/);
  await expect(page.locator("#text")).toHaveValue(words);
  await page.fill("#text", ""); // nothing is left in the box for a later test
});
