// A recipe's foot on the readers' site (design/decisions.md): « Partager » for any visitor — the
// readers' pages' first script — and, for her alone, « Corriger cette recette », the way to that recipe in her
// kitchen. Chromium at a phone's size with stand-ins for the share sheet and the clipboard: not a phone (hard rule 5).

import { expect, test, type Browser, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const body = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const left = async () => ((await (await fetch(`${STUB}/__stub/sent`)).json()) as { left: number }).left;

/** A made-up recipe of hers, published from her kitchen: its title and its public path. */
async function published(page: Page, name: string) {
  const title = `${name} ${Date.now()}`;
  const input = { recipe_id: null, title, category: null, serves: "4", time: "1 h", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: ["Made-up step."], tip: null, story: null, photos: null, later: null, remove: [] };
  await script([body([{ type: "tool_use", id: "toolu_site", name: "save_draft", input }], "tool_use"), body([{ type: "text", text: `A made-up reply about ${title}.` }], "end_turn")]);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await page.fill("#text", `made-up words about ${title}`);
  await page.click("#send");
  await expect(page.locator("#thread li.chat").last()).toHaveText(`A made-up reply about ${title}.`, { timeout: 25_000 });
  await page.locator("#thread li.card").last().getByRole("button", { name: WORDS["btn.publish"] }).click();
  const see = page.locator("#thread li.card").last().getByRole("link", { name: WORDS["btn.see"] });
  await expect(see).toBeVisible();
  return { title, path: new URL((await see.getAttribute("href"))!, page.url()).pathname };
}
/** A visitor: a browser with no sign-in. */
const visitor = (browser: Browser, more: object = {}) => browser.newContext({ storageState: { cookies: [], origins: [] }, ...more });
/** Stand-ins set before the page's script runs: a share sheet that records what it is given and answers as told; a clipboard that records. */
const STANDINS = (sheet: "none" | "takes" | "refuses" | "closed") => {
  const w = window as any;
  w.__shared = []; w.__copied = [];
  if (sheet === "none") Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
  else Object.defineProperty(navigator, "share", { configurable: true, value: (data: unknown) => {
    w.__shared.push(data);
    if (sheet === "takes") return Promise.resolve();
    return Promise.reject(Object.assign(new Error("made-up"), { name: sheet === "closed" ? "AbortError" : "NotAllowedError" }));
  } });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (t: string) => { w.__copied.push(t); return Promise.resolve(); } } });
};
const seen = (page: Page) => page.evaluate(() => ({ shared: (window as any).__shared, copied: (window as any).__copied }));

test("« Partager » at a recipe's foot, for any visitor: hidden until the page's script has run; the phone's share sheet is given the title and the bare address; with no sheet, or a sheet that refuses, the address is copied and « Lien copié » shows two seconds; a closed sheet says nothing", async ({ page, browser, baseURL }) => {
  const made = await published(page, "Made-up tarte d'été");
  const address = `${baseURL}${made.path}`;
  // Without the script: the button is in the page and not shown — never a dead button.
  const still = await visitor(browser, { javaScriptEnabled: false });
  const plain = await still.newPage();
  await plain.goto(made.path);
  await expect(plain.locator("#partager")).toHaveCount(1);
  await expect(plain.locator("#partager")).toBeHidden();
  await still.close();

  const open = async (sheet: "none" | "takes" | "refuses" | "closed") => {
    const context = await visitor(browser);
    const p = await context.newPage();
    await p.addInitScript(STANDINS, sheet);
    await p.goto(`${made.path}?apercu=made-up#etape`); // whatever follows the path is never passed on
    await expect(p.locator("#partager")).toBeVisible();
    return { context, p, button: p.locator("#partager") };
  };
  // The one script: a file of the site's own, no inline handler; the button's place and size.
  const first = await open("takes");
  expect(await first.p.evaluate(() => {
    const b = document.getElementById("partager")!, r = b.getBoundingClientRect(), steps = document.querySelector(".steps")!.getBoundingClientRect(), back = document.querySelector(".backrow")!.getBoundingClientRect();
    const tag = document.querySelector('script[src^="/partager-"]') as HTMLScriptElement | null;
    return { file: tag !== null && new URL(tag.src).origin === location.origin, inline: b.getAttribute("onclick"), word: b.textContent, tall: Math.round(r.height), afterSteps: r.top >= steps.bottom, aboveBack: r.bottom <= back.top,
      left: Math.round(r.left) === Math.round(steps.left) || r.left < innerWidth / 2, inside: r.right <= innerWidth, quiet: getComputedStyle(b).backgroundColor, edge: parseFloat(getComputedStyle(b).borderTopWidth), mine: document.body.textContent!.includes("Corriger cette recette") };
  })).toEqual({ file: true, inline: null, word: WORDS["fam.share"], tall: 48, afterSteps: true, aboveBack: true, left: true, inside: true, quiet: "rgba(0, 0, 0, 0)", edge: 1, mine: false });
  // A share sheet that takes it: the recipe's title and its bare address; nothing copied, nothing said.
  await first.button.click();
  expect(await seen(first.p)).toEqual({ shared: [{ title: "Made-up tarte d’été " + made.title.split(" ").at(-1), url: address }], copied: [] });
  await expect(first.button).toHaveText(WORDS["fam.share"]);
  await first.context.close();
  // No sheet: the clipboard holds the bare address; « Lien copié » shows, is said, then goes.
  for (const sheet of ["none", "refuses"] as const) {
    const it = await open(sheet);
    await it.button.click();
    await expect(it.button).toHaveText(WORDS["fam.copied"]);
    await expect(it.p.locator("#partage-dit")).toHaveText(WORDS["fam.copied"]);
    expect(await it.p.locator("#partage-dit").evaluate((s) => [s.getAttribute("role"), s.getAttribute("aria-live")])).toEqual(["status", "polite"]);
    expect((await seen(it.p)).copied, sheet).toEqual([address]);
    expect((await seen(it.p)).shared.length, sheet).toBe(sheet === "none" ? 0 : 1);
    await expect(it.button).toHaveText(WORDS["fam.share"], { timeout: 4000 });
    await expect(it.p.locator("#partage-dit")).toHaveText("");
    await it.context.close();
  }
  // A visitor who closes the sheet: not a refusal — nothing copied, nothing said.
  const closed = await open("closed");
  await closed.button.click();
  await closed.p.waitForTimeout(300);
  expect(await seen(closed.p)).toMatchObject({ copied: [] });
  await expect(closed.button).toHaveText(WORDS["fam.share"]);
  await closed.context.close();
  // The home has no such button.
  const home = await visitor(browser);
  const h = await home.newPage();
  await h.goto("/");
  await expect(h.locator("#partager")).toHaveCount(0);
  await home.close();
});

test("« Corriger cette recette », for her alone: a link from the recipe's page to her kitchen; there « Corriger »'s own line with that recipe's title, last in her thread, nothing in focus, no model call; the address is cleaned and a reload repeats nothing; a visitor has neither the words nor the address", async ({ page, browser }) => {
  const made = await published(page, "Made-up soupe");
  const slug = made.path.split("/").at(-1)!;
  // A visitor: neither the words nor her kitchen's address — on the recipe, the home and a missing page.
  const other = await visitor(browser);
  const o = await other.newPage();
  for (const path of [made.path, "/", "/recette/made-up-nowhere"]) {
    await o.goto(path);
    const html = await o.content();
    expect([path, html.includes(WORDS["fam.edit"]), html.includes(WORDS["fam.ask"]), html.includes("/cuisine")]).toEqual([path, false, false, false]);
  }
  // …and her kitchen's address with a recipe's name, without a sign-in: the code screen.
  await o.goto(`${ME}?recette=${slug}`);
  expect(new URL(o.url()).pathname).toBe("/porte");
  await other.close();

  // Her phone: the link stands in the foot row after « Partager » and before « Poser une question », the same quiet button; none over another.
  await script([]);
  await page.goto(made.path);
  const link = page.getByRole("link", { name: WORDS["fam.edit"] });
  await expect(link).toHaveAttribute("href", `/cuisine/?recette=${slug}`);
  expect(await page.evaluate(() => {
    const foot = [...document.querySelectorAll(".acts > .act")], r = foot.map((e) => e.getBoundingClientRect());
    return { words: foot.map((e) => e.textContent), after: r.slice(1).every((b, i) => b.left >= r[i]!.right || b.top >= r[i]!.bottom), tall: r.map((b) => Math.round(b.height)), inside: r.every((b) => b.right <= innerWidth) };
  })).toEqual({ words: [WORDS["fam.share"], WORDS["fam.edit"], WORDS["fam.ask"]], after: true, tall: [48, 48, 48], inside: true });
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${ME}$`)); // the recipe's name is off the address
  // The line and her recipe's name above her box, the card in her view; her thread is shared by every test of this run: the line is known by its own id.
  await expect(page.locator(".asking-words")).toHaveText(WORDS["correct.ask"]);
  const lastId = () => page.evaluate(async () => (await (await fetch("api/thread")).json()).messages.at(-1).id as string);
  const line = await lastId();
  expect(line).toBeTruthy();
  const arrived = () => page.evaluate((title) => {
    const view = document.getElementById("scroller")!.getBoundingClientRect(), card = [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === title).at(-1), r = card?.getBoundingClientRect();
    return { about: document.querySelector(".asking .about span:not(.unseen)")?.textContent ?? "", there: !!r && r.top < view.bottom - 44 && r.bottom > view.top + 44, focus: document.activeElement === document.body || document.activeElement === null };
  }, made.title);
  await expect.poll(arrived).toEqual({ about: expect.stringContaining(made.title), there: true, focus: true });
  expect(await page.locator("#text").getAttribute("placeholder")).toBe(WORDS["box.hint.fix"]); // her box says what is awaited, on this arrival too
  expect(await left()).toBe(0); // no model call
  // Of her whole thread: the page itself opens on its last messages alone, so what it draws depends on where that part begins.
  const cardsKept = () => page.evaluate(async () => ((await (await fetch("api/thread")).json()).cards as { id: string }[]).map((c) => c.id));
  const cards = await cardsKept();
  // A reload repeats nothing.
  await page.reload();
  await expect(page.locator("#thread li").first()).toBeVisible();
  expect(await lastId()).toBe(line); // nothing written after it
  expect(await cardsKept()).toEqual(cards); // no new card
  // A name that leads to no recipe: her kitchen at its end, as on any opening; the address cleaned; nothing written.
  await page.goto(`${ME}?recette=made-up-nowhere`);
  await expect(page.locator("#thread li").first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${ME}$`));
  expect(await lastId()).toBe(line); // nothing written after it
  expect(await page.evaluate(() => { const s = document.getElementById("scroller")!; return s.scrollHeight - s.scrollTop - s.clientHeight < 2; })).toBe(true);
});

for (const [words, param, road] of [[WORDS["fam.edit"], "recette", "corriger"], [WORDS["fam.ask"], "question", "question"]] as const) {
  test(`« ${words} » whose call does not get through is said, and the recipe stays in the address: the page opened again asks again (v2.168)`, async ({ page }) => {
    const made = await published(page, "Made-up velouté"), slug = made.path.split("/").at(-1)!;
    const CALL = `**/cuisine/api/recette/*/${road}`;
    for (const how of ["no network", "a fault"]) {
      await page.route(CALL, (route) => (how === "a fault" ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : route.abort("connectionfailed")));
      await page.goto(`${ME}?${param}=${slug}`);
      await expect(page.locator("#note"), how).toHaveText(WORDS[how === "a fault" ? "readers.fault" : "door.offline"]); // what to touch again is on the page before
      expect(new URL(page.url()).search, how).toBe(`?${param}=${slug}`);
      await page.unroute(CALL);
    }
    await page.reload();
    await expect(page.locator(".asking .about")).toContainText(made.title);
    await expect(page).toHaveURL(new RegExp(`${ME}$`));
    await expect(page.locator("#note")).toBeHidden();
  });
}

test("« Poser une question », for her alone: her chat opens with that recipe's name and « Pose-moi ta question. » above her box, its card in her view, nothing in focus, no model call; the box keeps its usual hint; a reload repeats nothing; her question sent is told to the agent as one, and the label goes", async ({ page }) => {
  const made = await published(page, "Made-up clafoutis"), slug = made.path.split("/").at(-1)!;
  await script([]);
  await page.goto(made.path);
  const link = page.getByRole("link", { name: WORDS["fam.ask"] });
  await expect(link).toHaveAttribute("href", `/cuisine/?question=${slug}`);
  const box = page.locator("#text"), usual = async () => box.getAttribute("placeholder");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${ME}$`));
  await expect(page.locator(".asking-words")).toHaveText(WORDS["question.ask"]);
  const arrived = () => page.evaluate((title) => {
    const view = document.getElementById("scroller")!.getBoundingClientRect(), card = [...document.querySelectorAll("#thread li.card")].filter((li) => li.querySelector(".rc-title")?.textContent === title).at(-1), r = card?.getBoundingClientRect();
    return { about: document.querySelector(".asking .about span:not(.unseen)")?.textContent ?? "", there: !!r && r.top < view.bottom - 44 && r.bottom > view.top + 44, focus: document.activeElement === document.body || document.activeElement === null };
  }, made.title);
  await expect.poll(arrived).toEqual({ about: expect.stringContaining(made.title), there: true, focus: true });
  expect(await usual()).toBe(WORDS["box.hint"]); // never the correction's
  expect(await left()).toBe(0); // no model call
  const last = () => page.evaluate(async () => { const m = (await (await fetch("api/thread")).json()).messages.at(-1); return [m.id, m.fixed_id] as string[]; });
  const line = await last();
  expect(line[1]).toBe("question.ask");
  await page.reload();
  await expect(page.locator(".asking-words")).toHaveText(WORDS["question.ask"]);
  expect(await last()).toEqual(line);
  // Her question: one call, told as a question about that recipe; nothing saved, no card more.
  const cards = () => page.evaluate(async () => ((await (await fetch("api/thread")).json()).cards as { id: string }[]).map((c) => c.id)), before = await cards();
  const reply = `A made-up answer ${Date.now()}.`;
  await script([body([{ type: "text", text: reply }], "end_turn")]);
  await box.fill("made-up: can it be made the day before?");
  await page.click("#send");
  await expect(page.locator("#thread li.chat").filter({ hasText: reply })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator(".asking")).toBeHidden();
  const { sent } = (await (await fetch(`${STUB}/__stub/sent`)).json()) as { sent: unknown[] };
  expect(JSON.stringify(sent.at(-1))).toContain("She touched « Poser une question » on the page of [");
  expect(await cards()).toEqual(before);
});

/**
 * A stand-in for the phone's wake lock, set before the page's script runs: `none` takes the thing away; `gives` hands
 * out locks and counts them; `refuses` says no. `__view` sets what the page's visibility reads and tells the page.
 */
const WAKE = (how: "none" | "gives" | "refuses") => {
  const w = window as any;
  w.__locks = [];
  if (how === "none") { delete (Navigator.prototype as any).wakeLock; return; }
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: (type: string) => {
    if (how === "refuses") return Promise.reject(Object.assign(new Error("made-up"), { name: "NotAllowedError" }));
    const lock = Object.assign(new EventTarget(), { type, released: false, release() { if (!lock.released) { lock.released = true; lock.dispatchEvent(new Event("release")); } return Promise.resolve(); } });
    w.__locks.push(lock);
    return Promise.resolve(lock);
  } } });
  let view = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => view });
  w.__view = (next: string) => {
    view = next;
    if (next === "hidden") for (const lock of w.__locks) lock.release(); // as a phone does
    document.dispatchEvent(new Event("visibilitychange"));
  };
};
/** How many locks were asked for, and how many are held now. */
const locks = (page: Page) => page.evaluate(() => { const all = (window as any).__locks as { released: boolean }[]; return [all.length, all.filter((l) => !l.released).length]; });

test("« Garder l'écran allumé », beside « Étapes »: off at first; on, the screen is held; asked again when the page is back in front; let go when switched off or left; a refusal turns it off; nothing stored or sent; 48 px at the largest text on a narrow phone; no switch without the thing or the script", async ({ page, browser }) => {
  const made = await published(page, "Made-up daube");
  const open = async (how: "none" | "gives" | "refuses") => {
    const context = await visitor(browser);
    const p = await context.newPage();
    await p.addInitScript(WAKE, how);
    await p.goto(made.path);
    return { context, p, knob: p.getByRole("switch", { name: WORDS["fam.awake"] }) };
  };
  const it = await open("gives");
  await expect(it.knob).toHaveAttribute("aria-checked", "false");
  expect(await locks(it.p)).toEqual([0, 0]);
  expect(await it.p.evaluate(() => {
    const row = document.querySelector(".awake-row")!;
    return [row.firstElementChild!.className, row.nextElementSibling!.className, row.nextElementSibling!.nextElementSibling!.classList.contains("steps")];
  })).toEqual(["ghead", "how", true]);
  // Its line, there before any touch: it is the switch's description, and nothing moves when the switch is touched.
  const line = it.p.locator(".awake-no"), stepsAt = () => it.p.evaluate(() => Math.round(document.querySelector(".steps")!.getBoundingClientRect().top + window.scrollY));
  await expect(line).toHaveText(WORDS["fam.awake.hour"]);
  await expect(it.knob).toHaveAccessibleDescription(WORDS["fam.awake.hour"]);
  const stood = await stepsAt();
  const sent: string[] = [];
  it.p.on("request", (r) => sent.push(r.url()));
  await it.knob.click();
  await expect(it.knob).toHaveAttribute("aria-checked", "true");
  await expect(line).toHaveText(WORDS["fam.awake.hour"]);
  expect(await stepsAt()).toBe(stood);
  await expect.poll(() => locks(it.p)).toEqual([1, 1]);
  await it.p.evaluate(() => (window as any).__view("hidden"));
  expect(await locks(it.p)).toEqual([1, 0]);
  await expect(it.knob).toHaveAttribute("aria-checked", "true");
  await it.p.evaluate(() => (window as any).__view("visible"));
  await expect.poll(() => locks(it.p)).toEqual([2, 1]);
  await it.knob.click();
  await expect(it.knob).toHaveAttribute("aria-checked", "false");
  expect(await locks(it.p)).toEqual([2, 0]);
  await it.p.evaluate(() => { (window as any).__view("hidden"); (window as any).__view("visible"); });
  expect(await locks(it.p)).toEqual([2, 0]); // off stays off
  await it.knob.click();
  await expect.poll(() => locks(it.p)).toEqual([3, 1]);
  await it.p.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pagehide")); });
  expect(await locks(it.p)).toEqual([3, 0]);
  await expect(it.knob).toHaveAttribute("aria-checked", "false");
  expect(sent).toEqual([]);
  expect(await it.p.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ""]);
  // The largest text on a narrow phone: tall enough to touch, the switch its own size, nothing cut or sideways.
  await it.p.setViewportSize({ width: 320, height: 568 });
  expect(await it.p.evaluate(() => {
    document.body.classList.replace("size-normal", "size-tres-grand");
    const b = document.querySelector(".awake")!.getBoundingClientRect(), t = document.querySelector(".awake-track")!.getBoundingClientRect();
    return { tall: b.height >= 48, inside: b.right <= innerWidth && t.right <= b.right + 0.5, track: [Math.round(t.width), Math.round(t.height)], sideways: document.documentElement.scrollWidth > innerWidth };
  })).toEqual({ tall: true, inside: true, track: [52, 32], sideways: false });
  await it.context.close();

  const no = await open("refuses");
  await no.knob.click();
  await expect(no.knob).toHaveAttribute("aria-checked", "false");
  await expect(no.p.locator(".awake-no")).toHaveText(WORDS["fam.awake.no"]);
  await no.context.close();

  // No such thing on the phone, or a script that never came: no switch, and the recipe reads the same.
  const none = await open("none");
  await expect(none.p.locator(".steps")).toBeVisible();
  await expect(none.p.locator("#partager")).toBeVisible(); // the page's other script has run
  await expect(none.p.locator(".awake")).toHaveCount(0);
  const text = await none.p.locator("main").innerText();
  await none.context.close();
  const context = await visitor(browser);
  const p = await context.newPage();
  await p.route("**/awake-*.js", (route) => route.abort());
  await p.goto(made.path);
  await expect(p.locator("#partager")).toBeVisible();
  await expect(p.locator(".awake")).toHaveCount(0);
  expect(await p.locator("main").innerText()).toBe(text);
  await context.close();
});
