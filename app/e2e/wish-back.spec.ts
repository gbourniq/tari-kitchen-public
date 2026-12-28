// She takes a wish back on « Mes souhaits », and wants it again (design/decisions.md). What
// only a browser can show is here: the words are a real thing to touch, 48 px tall, inside the open wish; one touch and
// the page comes back on that wish, open and in view; nothing is cut at 375 px or at the largest text. Chromium at a phone's size.

import { expect, test, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { WORDS } from "../src/words.ts";

const ME = "/cuisine/";

function sql(command: string): unknown[] {
  const done = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE || ".wrangler/e2e-state", "--json", "--command", command],
    { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`the local database refused a statement: ${done.stderr || done.stdout}`);
  return (JSON.parse(done.stdout) as { results: unknown[] }[])[0]!.results;
}

// The two pictures, when asked for (TARI_KEEP_SHOT, this file alone, so that the page holds these made-up wishes only):
// the cream look at 375 px, the page closed, then one wish open; then at 320 px in the largest text, a number on « Menu ».
test("pictures of « Mes souhaits » at 375 px", async ({ page }) => {
  test.skip(!process.env.TARI_KEEP_SHOT, "asked for by TARI_KEEP_SHOT only");
  const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
  const wish = (id: string, summary: string, words: string, at: string) => `INSERT INTO wish (id, kind, text, summary, at) VALUES ('${id}', 'souhait', '${words}', '${summary}', '${at}');`;
  const event = (kind: string, data: object) => `INSERT INTO event (kind, who, data) VALUES ('${kind}', 'lui', '${JSON.stringify(data)}');`;
  const [seen, look, gone, open, commit] = [hex(), hex(), hex(), hex(), "c0ffee".padEnd(40, "0")];
  sql([
    wish(seen, "un fond plus clair pour les recettes", "Je voudrais que ce soit plus clair derrière les recettes, le texte se lirait mieux.", "2026-12-23T18:00:00.000Z"),
    `INSERT INTO look (id, variant, proposed_by, wish_id) VALUES ('${look}', 'essai', 'agent', '${seen}');`,
    event("souhait pris", { wish: seen }), event("souhait montré", { wish: seen, commit, variant: "essai" }), event("souhait approuvé", { wish: seen, commit }), event("souhait en ligne", { wish: seen, commit, look }),
    wish(open, "des titres écrits plus gros", "Les titres sont un peu petits.\nEst-ce que tu peux les faire plus gros, comme dans un livre ?", "2026-12-22T10:00:00.000Z"),
    wish(hex(), "une page pour les confitures", "Il me faudrait un coin à part pour les confitures.", "2026-12-21T10:00:00.000Z"),
    wish(gone, "des fleurs en haut de la page", "Mets-moi des fleurs tout en haut.", "2026-12-20T10:00:00.000Z"),
    event("souhait retiré", { wish: gone }),
  ].join(" "));
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(ME);
  await expect(page.locator(`#thread li[data-look="${look}"]`)).toHaveCount(1, { timeout: 25_000 });
  await page.goto(`${ME}souhaits`);
  await expect(page.locator("body")).toHaveClass(/theme-creme/);
  await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/souhaits-375-fermes.png`, fullPage: true });
  await page.locator(`#w-${open} > summary`).click();
  await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/souhaits-375-ouvert.png`, fullPage: true });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => {
    document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-tres-grand";
    (window as unknown as { menuWaiting: (n: number) => void }).menuWaiting(2);
  });
  await page.screenshot({ path: `${process.env.TARI_KEEP_SHOT}/souhaits-320-tres-grand.png`, fullPage: true });
});

test("« Je n'en veux plus », then « Finalement, je le veux »: inside the open row, one touch each; the page comes back on that wish, open and in view, even in the folded group; 48 px to touch, nothing sideways or cut at 320 and 375 px in the three text sizes", async ({ page }) => {
  const run = Date.now().toString(16).padStart(32, "0").slice(-32), words = `Un souhait inventé ${run.slice(-8)} pour le retirer`;
  sql(`INSERT INTO wish (id, kind, text, summary) VALUES ('${run}', 'souhait', '${words}', 'un résumé inventé, à retirer')`);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/cuisine/souhaits");
  const wish = page.locator(`#w-${run}`), act = wish.locator("button.w-act");
  await expect(act).toBeHidden(); // nothing to take back by a finger that slips
  await wish.locator("summary").click();
  await expect(wish.locator(".w-said")).toHaveText(words);
  await expect(act).toHaveText(WORDS["wishes.drop"]);
  const measure = () => wish.evaluate((d) => {
    const act = d.querySelector(".w-act") as HTMLElement, b = act.getBoundingClientRect();
    const words = document.createRange(); words.selectNodeContents(act);
    return { tall: Math.round(b.height) >= 48 && d.querySelector("summary")!.getBoundingClientRect().height >= 48,
      whole: act.scrollWidth <= act.clientWidth + 1 && words.getClientRects().length === 1 && b.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth,
      type: parseFloat(getComputedStyle(act).fontSize) >= 16 && parseFloat(getComputedStyle(d.querySelector(".w-day")!).fontSize) >= 16 };
  });
  const standing = { tall: true, whole: true, type: true };
  const sizes = async () => {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 667 });
      for (const size of ["normal", "grand", "tres-grand"]) {
        await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
        expect(await measure(), `${width} px, ${size}`).toEqual(standing);
      }
    }
    await page.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-normal"; });
    await page.setViewportSize({ width: 375, height: 667 });
  };
  await sizes();
  await act.click();
  await expect(page).toHaveURL(new RegExp(`/cuisine/souhaits\\?ouvert=${run}#w-${run}$`));
  await expect(page.locator(".w-old")).toHaveAttribute("open", "");
  await expect(wish).toHaveAttribute("open", "");
  await expect(wish.locator("summary")).toBeInViewport({ ratio: 1 });
  await expect(wish.locator(".w-state")).toHaveText(WORDS["wishes.dropped"]);
  await expect(act).toHaveText(WORDS["wishes.back"]);
  await expect(act).toBeInViewport({ ratio: 1 }); // the way back is in her view
  await expect(wish.locator(".w-said")).toHaveText(words); // still there, in her words
  await sizes();
  await act.click();
  await expect(page.locator(".w-noted").locator(`#w-${run}`)).toHaveAttribute("open", "");
  await expect(wish.locator("summary")).toBeInViewport({ ratio: 1 });
  await expect(act).toHaveText(WORDS["wishes.drop"]);
  expect((sql(`SELECT kind FROM event WHERE json_extract(data, '$.wish') = '${run}' ORDER BY id`) as { kind: string }[]).map((e) => e.kind)).toEqual(["souhait retiré", "souhait revoulu"]);
});

test("« Mes souhaits » taller than the screen scrolls under a finger: the last of fourteen wishes comes into view, is opened and its words touched, and comes back in view, at 375 and 393 px; the code screen scrolls too at the largest text; her kitchen itself never does", async ({ page, browser, baseURL }) => {
  const run = (Date.now() % 1e9).toString(16).padStart(9, "0");
  // The oldest wishes of all, so that the fourteenth is the last that waits.
  sql(Array.from({ length: 14 }, (_, i) => `INSERT INTO wish (id, kind, text, summary, at) VALUES ('${run}${String(14 - i).padStart(23, "0")}', 'souhait', 'Un souhait inventé et long, ${run}, le numéro ${i + 1}', 'un résumé inventé qui tient sur deux lignes d''un téléphone, numéro ${i + 1}', '2020-01-${String(20 - i).padStart(2, "0")}T10:00:00.000Z');`).join(" "));
  const id = `${run}${"1".padStart(23, "0")}`;
  // As a finger or a wheel moves a page, never by program: a program scrolls also what a finger cannot.
  const wheel = async (on: Page = page) => {
    const { width, height } = on.viewportSize()!;
    await on.mouse.move(width / 2, height / 2);
    for (let i = 0, before = -1; i < 60; i++) {
      await on.mouse.wheel(0, 600);
      await on.waitForTimeout(60);
      const now = await on.evaluate(() => window.scrollY);
      if (now === before) break;
      before = now;
    }
    return on.evaluate(() => window.scrollY);
  };
  const last = page.locator(`#w-${id}`), line = last.locator("summary"), act = last.locator(".w-act");
  /** Where a finger would touch: nothing brings it into view first. */
  const tap = async (what: typeof act, width: number, height: number) => {
    const at = (await what.boundingBox())!;
    expect(at.y >= 0 && at.y + at.height <= height, `${width} px: ${JSON.stringify(at)}`).toBe(true);
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  };
  const reach = async (what: typeof act, width: number, height: number) => {
    await page.mouse.move(width / 2, height / 2);
    for (let i = 0; i < 60 && await what.evaluate((b) => b.getBoundingClientRect().bottom > innerHeight - 8); i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
  };
  for (const [width, height] of [[375, 667], [393, 852]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`${ME}souhaits`);
    expect(await line.evaluate((b) => b.getBoundingClientRect().top > innerHeight), "below the fold at first").toBe(true);
    // Down to it: the groups that follow « En attente » may stand under it, so the wheel stops once it is in view.
    await reach(line, width, height);
    await tap(line, width, height);
    await reach(act, width, height); // opened, her words push the words to touch down: under the fold on a small phone
    await tap(act, width, height);
    await expect(act).toHaveText(WORDS["wishes.back"]);
    await expect(act).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await tap(act, width, height);
    await expect(act).toHaveText(WORDS["wishes.drop"]);
    await expect(line).toBeInViewport({ ratio: 1 });
  }
  // A reopened wish comes clear of the bar, also where the number on « Menu » sends the title to a second line: the
  // browser's own way to the address's « #w-… » keeps the same margin as `scrollIntoView`.
  let two = 0;
  for (const width of [320, 360, 375, 393]) for (const size of ["normal", "grand", "tres-grand"]) {
    await page.setViewportSize({ width, height: 667 });
    await page.goto(`${ME}souhaits`);
    const seen = await page.evaluate(([s, i]) => {
      document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s;
      (window as unknown as { menuWaiting: (n: number) => void }).menuWaiting(12);
      const wish = document.getElementById(`w-${i}`) as HTMLDetailsElement;
      wish.open = true;
      window.scrollTo(0, document.documentElement.scrollHeight);
      wish.scrollIntoView();
      const bar = document.querySelector(".ehead")!.getBoundingClientRect();
      return { bar: bar.height, gap: wish.getBoundingClientRect().top - bar.bottom };
    }, [size, id] as const);
    if (seen.bar > 70) two++;
    expect(seen.gap, `${width} px, ${size}: a bar of ${seen.bar} px`).toBeGreaterThanOrEqual(0);
  }
  expect(two, "the two-line bar was met").toBeGreaterThan(0);
  // The code screen, at the largest text on the smallest phone: its last line is reached the same way — as a visitor sees
  // it, for a phone signed in is sent on to her kitchen.
  const visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 320, height: 568 } }), door = await visitor.newPage();
  await door.goto("/porte");
  await expect(door.locator(".keys")).toBeVisible();
  await door.evaluate(() => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-tres-grand"; });
  const help = () => door.evaluate(() => document.querySelector(".door-help")!.getBoundingClientRect().bottom <= innerHeight + 1);
  expect(await help(), "below the fold at first").toBe(false);
  await wheel(door);
  expect(await help()).toBe(true);
  await visitor.close();
  // Her kitchen is a frame of its own: her thread moves inside it, the page never.
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  expect(await wheel()).toBe(0);
});
