// « Retirer cette photo » as she meets it (design/decisions.md): the photo opened large, the quiet
// words in a row under it, which close nothing until the site has answered, the line in her thread with « Remettre », and
// back — at phones' widths and each of the three text sizes; and a page kept from the release before.
// Chromium at a phone's size: not a phone. Every photo and word here is made up.

import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { STUB, plain } from "./fixtures.mjs";

const ME = "/cuisine/";
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content: object[], stop_reason: string) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "made-up", content, stop_reason, stop_sequence: null, usage } });
const reply = (text: string) => step([{ type: "text", text }], "end_turn");
const script = (steps: object[]) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const SIZES = ["normal", "grand", "tres-grand"];
test.use({ userAgent: devices["iPhone 15"].userAgent, viewport: { width: 375, height: 812 } });

const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const sized = async (page: Page, size: string) => {
  await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
  await settle(page);
};
const accessible = async (page: Page) => {
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(found.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};

/** A message of hers with made-up photos, stored through her own routes; it opens no turn (`more`). */
async function withPhotos(page: Page, shapes: [number, number][]): Promise<string[]> {
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const ids = await page.evaluate(async (all) => {
    const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const messageId = id(), photos: string[] = [];
    for (const [w, h] of all) {
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const g = canvas.getContext("2d")!;
      g.fillStyle = `rgb(${Math.floor(Math.random() * 255)}, 120, ${Math.floor(Math.random() * 255)})`;
      g.fillRect(0, 0, w, h);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!), "image/jpeg", 0.9));
      const photo = id();
      await fetch(`api/photo/${photo}`, { method: "PUT", body: blob, headers: { "content-type": "image/jpeg", "x-message-id": messageId } });
      photos.push(photo);
    }
    await fetch("api/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: messageId, text: "made-up words with a photo to take out", photo_ids: photos, more: true }) });
    return photos;
  }, shapes);
  await page.reload();
  await expect(photo(page, ids[0]!)).toBeVisible();
  return ids;
}
const photo = (page: Page, id: string) => page.locator(`#thread img[data-photo="${id}"]`);
const viewer = (page: Page) => page.locator("#viewer");
const words = (page: Page) => viewer(page).getByRole("button", { name: WORDS["photo.out"] });
const fermer = (page: Page) => viewer(page).getByRole("button", { name: WORDS["todo.close"] });
/** Her photo opened large, drawn. */
async function opened(page: Page, id: string) {
  await photo(page, id).click();
  await expect(viewer(page)).toBeVisible();
  await expect.poll(() => viewer(page).locator("img").evaluate((i) => (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
  await settle(page);
}
/** What this phone is given at the photo's two addresses, by its own cache's rules. */
const addresses = (page: Page, id: string) => page.evaluate((p) => Promise.all(["", "/720"].map((copy) => fetch("photo/" + p + copy).then((r) => r.status))), id);

/** Every photo sent with `more` before is answered: a turn takes four messages at most, and one left waiting would take the next test's script. */
async function answerAll(page: Page) {
  await page.goto(ME);
  const id = await page.evaluate(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  const { messages } = (await (await page.request.get(`${ME}api/thread`)).json()) as { messages: { who: string }[] };
  const waiting = messages.length - 1 - messages.map((m) => m.who).lastIndexOf("chat");
  const turns = Math.ceil((waiting + 1) / 4);
  await script(Array.from({ length: turns }, (_, i) => reply(`A made-up reply to the photos, ${i}.`)));
  await page.request.post(`${ME}api/message`, { headers: { origin: new URL(page.url()).origin, "content-type": "application/json" }, data: { id, text: "made-up last words about the photos", photo_ids: [] } });
  await expect.poll(async () => {
    const { turn } = (await (await page.request.get(`${ME}api/thread`)).json()) as { turn: string | null };
    return turn === null ? ((await (await fetch(`${STUB}/__stub/sent`)).json()) as { left: number }).left : -1;
  }, { timeout: 40_000 }).toBe(0);
}

for (const [name, shape] of [["lying", [1200, 900]], ["standing", [900, 1600]]] as const) {
  test(`a ${name} photo opened large: the words in a row under it — 48 px to touch, never over the photo or off the screen, one line on a phone of today, two at most on the narrowest — at each text size; then the thread's line and « Remettre »`, async ({ page }) => {
    test.setTimeout(90_000);
    const [id] = await withPhotos(page, [shape as unknown as [number, number]]);
    for (const [width, height] of [[375, 812], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      for (const size of SIZES) {
        await sized(page, size);
        await opened(page, id!);
        const seen = await viewer(page).evaluate((v) => {
          const [shut, out] = [...v.querySelectorAll("button")].sort((a) => (a.classList.contains("viewer-close") ? -1 : 1)) as [HTMLButtonElement, HTMLButtonElement];
          const [c, o, big] = [shut, out, v.querySelector("img")!].map((n) => n.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect], range = document.createRange();
          range.selectNodeContents(out);
          const whole = (r: DOMRect) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          return { lines: range.getClientRects().length, seen: { under: o.top >= big.bottom, tall: o.height >= 48, whole: whole(o) && out.scrollWidth <= out.clientWidth && out.scrollHeight <= out.clientHeight,
            close: whole(c) && shut.scrollWidth <= shut.clientWidth, clear: big.top >= c.bottom, large: Math.max(big.width / innerWidth, big.height / innerHeight) > 0.5, focus: document.activeElement === shut,
            colour: getComputedStyle(out).color, type: parseFloat(getComputedStyle(out).fontSize) >= 17, line: getComputedStyle(out).textDecorationLine } };
        });
        const at = `${width} px, ${size}`;
        expect(seen.seen, at).toEqual({ under: true, tall: true, whole: true, close: true, clear: true, large: true, focus: true, colour: "rgb(255, 255, 255)", type: true, line: "underline" });
        expect(seen.lines, at).toBeLessThanOrEqual(width === 320 && size === "tres-grand" ? 2 : 1);
        await accessible(page);
        if (width === 375 && size === "normal") {
          // With a keyboard the two buttons are reached in turn, and nothing behind them.
          await page.keyboard.press("Tab");
          await expect(words(page)).toBeFocused();
          await page.keyboard.press("Tab");
          await expect(fermer(page)).toBeFocused();
        }
        await page.keyboard.press("Escape");
        await expect(viewer(page)).toHaveCount(0);
        await expect(photo(page, id!)).toBeVisible(); // « Fermer » or Escape takes nothing out
      }
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await opened(page, id!);
    await words(page).click();
    const line = page.locator("#thread .gone").last(), back = line.getByRole("button", { name: WORDS["photo.back"] });
    await expect(line).toContainText(WORDS["photo.gone"]);
    await expect(viewer(page)).toHaveCount(0);
    await expect(photo(page, id!)).toHaveCount(0);
    // Both addresses answer not found to this very phone, whose browser had been told to keep them for a year.
    await expect.poll(() => addresses(page, id!)).toEqual([404, 404]);
    // In the bubble's own ink, both of them.
    expect(await line.evaluate((l) => { const ink = getComputedStyle(l.parentElement!.querySelector(".me.said")!).color; return [l, l.querySelector("button")!].every((n) => getComputedStyle(n).color === ink); })).toBe(true);
    for (const width of [375, 320]) for (const size of SIZES) {
      await page.setViewportSize({ width, height: 700 });
      await sized(page, size);
      const r = await back.evaluate((b) => { const box = b.getBoundingClientRect(); return { tall: box.height >= 48, inside: box.left >= 0 && box.right <= innerWidth, sideways: document.documentElement.scrollWidth > innerWidth }; });
      expect(r, `${width} px, ${size}`).toEqual({ tall: true, inside: true, sideways: false });
      await accessible(page);
    }
    await page.reload(); // the line is the thread's own, not this page's memory
    await expect(line).toContainText(WORDS["photo.gone"]);
    await back.click();
    await expect(photo(page, id!)).toBeVisible();
    await expect(page.locator(`#thread .gone [data-photo="${id}"]`)).toHaveCount(0);
    await expect.poll(() => photo(page, id!).evaluate((i) => (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await expect.poll(() => addresses(page, id!)).toEqual([200, 200]);
  });
}

test("her touch closes nothing by itself: the photo stays open, its words at work, until the site has answered; « Fermer » still closes it, and the photo goes all the same", async ({ page }) => {
  const [one, two] = await withPhotos(page, [[800, 600], [600, 800]]);
  let release = () => {}, asked = 0;
  let held = new Promise<void>((done) => { release = done; });
  await page.route("**/cuisine/api/photo/*/out", async (route) => { asked += 1; await held; await route.continue(); });
  await opened(page, one!);
  await words(page).click();
  await expect(words(page)).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(300);
  await expect(viewer(page)).toBeVisible();
  await words(page).click({ force: true }); // again: nothing more is asked, and nothing closes
  await expect(viewer(page)).toBeVisible();
  expect(asked).toBe(1);
  release();
  await expect(viewer(page)).toHaveCount(0);
  await expect(photo(page, one!)).toHaveCount(0);

  held = new Promise<void>((done) => { release = done; });
  await opened(page, two!);
  await words(page).click();
  await fermer(page).click();
  await expect(viewer(page)).toHaveCount(0);
  await expect(photo(page, two!)).toHaveClass(/leaving/); // pale while it waits
  release();
  await expect(photo(page, two!)).toHaveCount(0);
  await expect(page.locator("#thread .gone").last()).toContainText(WORDS["photo.gone"]);
});

test("one of two photos taken out: the other stays; a double touch asks once; a turn running holds her touch, which goes by itself when it ends", async ({ page }) => {
  const [one, two] = await withPhotos(page, [[800, 600], [600, 800]]);
  const asked: string[] = [];
  let busy = 1;
  await page.route("**/cuisine/api/photo/*/out", async (route) => {
    asked.push(route.request().url());
    if (busy-- > 0) await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ busy: true }) });
    else await route.continue();
  });
  await opened(page, one!);
  // Both clicks of a double touch, on the button itself.
  await words(page).evaluate((b) => { (b as HTMLButtonElement).click(); (b as HTMLButtonElement).click(); });
  await expect(viewer(page)).toHaveCount(0);
  await expect(photo(page, one!)).toHaveClass(/leaving/); // pale while it waits
  // Opened again meanwhile, it does not offer the words a second time.
  await photo(page, one!).click();
  await expect(viewer(page)).toBeVisible();
  await expect(words(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(photo(page, one!)).toHaveCount(0, { timeout: 10_000 });
  await expect(photo(page, two!)).toBeVisible();
  expect(asked).toHaveLength(2); // refused once while the turn ran, then done
});

test("the site cannot carry it out: the photo closes and stays in her thread, not pale, and the line of any tap that failed shows; no network, its own line; signed out, her touch leads to the code screen", async ({ page }) => {
  const [id] = await withPhotos(page, [[800, 600]]);
  let status = 500;
  await page.route("**/cuisine/api/photo/*/out", (route) => (status ? route.fulfill({ status, contentType: "application/json", body: "{}" }) : route.abort()));
  for (const [answer, line] of [[500, WORDS["err.tap"]], [0, WORDS["door.offline"]]] as const) {
    status = answer;
    await opened(page, id!);
    await words(page).click();
    await expect(viewer(page)).toHaveCount(0);
    await expect.poll(async () => plain(await page.locator("#note").textContent())).toBe(line);
    await expect(photo(page, id!)).toBeVisible();
    await expect(photo(page, id!)).not.toHaveClass(/leaving/);
  }
  status = 401;
  // (This browser is signed in, so the real /porte would send it straight back: the request for it is what is held.)
  await page.route("**/porte", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>made-up code screen</title>" }));
  await opened(page, id!);
  await words(page).click();
  await expect(page).toHaveURL(/\/porte$/);
});

test("a photo a recipe holds — a draft, a page of paper — is opened with « Fermer » alone, from her thread and from the card; a thread that says nothing of recipes offers no words", async ({ page }) => {
  test.setTimeout(60_000);
  await answerAll(page);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const jpeg = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 900; canvas.height = 1200;
    const g = canvas.getContext("2d")!;
    g.fillStyle = `rgb(200, ${Math.floor(Math.random() * 255)}, 90)`;
    g.fillRect(0, 0, 900, 1200);
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1]!;
  });
  await page.setInputFiles("#photo", { name: "made-up.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") });
  const tile = page.locator("#tray .tile img");
  await expect(page.locator("#tray .ring")).toHaveCount(0, { timeout: 30_000 });
  await expect(tile).toHaveCount(1);
  const stored = page.waitForRequest((r) => r.url().endsWith("/api/message") && r.method() === "POST");
  await page.fill("#text", "made-up words with a page of paper");
  await expect(page.locator("#send")).toBeEnabled({ timeout: 25_000 });
  await page.route("**/cuisine/api/message", async (route) => {
    const { photo_ids: [id] } = route.request().postDataJSON() as { photo_ids: string[] };
    const input = { recipe_id: null, title: "Made-up page", category: "Plats", serves: null, time: null, ingredients: [{ text: "1 made-up thing", unsure: false }], steps: null, tip: null, story: null, photos: [{ id, kind: "recette papier" }], later: null, remove: [] };
    await script([step([{ type: "tool_use", id: "toolu_page", name: "save_draft", input }], "tool_use"), reply("A made-up reply to a page.")]);
    await route.continue();
  });
  await page.click("#send");
  const id = ((await stored).postDataJSON() as { photo_ids: string[] }).photo_ids[0]!;
  await expect(page.locator("#thread li.chat").filter({ hasText: "A made-up reply to a page." })).toHaveCount(1, { timeout: 25_000 });
  for (const img of [photo(page, id), page.locator(`#thread li.card img[src*="${id}"]`).last()]) {
    await img.click();
    await expect(fermer(page)).toBeVisible();
    await expect(viewer(page).getByRole("button")).toHaveCount(1);
    await expect(words(page)).toHaveCount(0);
    await fermer(page).click();
    await expect(viewer(page)).toHaveCount(0);
  }

  // The site gone back to a version that does not know this: its thread names no `held`, and nothing is offered.
  const [free] = await withPhotos(page, [[800, 600]]);
  await page.route("**/cuisine/api/thread*", async (route) => {
    const answer = await route.fetch(), body = await answer.json();
    for (const m of body.messages) { delete m.held; delete m.out; delete m.resend; }
    await route.fulfill({ response: answer, json: body });
  });
  await page.reload();
  await photo(page, free!).click();
  await expect(fermer(page)).toBeVisible();
  await expect(words(page)).toHaveCount(0);
});

test("a photo that can only be sent again: the line says so with no button, at each text size — told by her thread, or by a « Remettre » the site refuses", async ({ page }) => {
  const [id] = await withPhotos(page, [[800, 600]]);
  await opened(page, id!);
  await words(page).click();
  const line = page.locator("#thread .gone").last();
  await expect(page.locator(`#thread .gone [data-photo="${id}"]`)).toBeVisible(); // its own line, not an earlier photo's
  // Her thread is read and drawn again while the site answers: the words go to the line that stands then.
  await page.route("**/cuisine/api/photo/*/back", async (route) => {
    const read = page.waitForResponse((r) => r.url().includes("/api/thread"));
    await page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
    await read;
    await settle(page);
    await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ resend: true }) });
  });
  await line.getByRole("button", { name: WORDS["photo.back"] }).click();
  // The page ties French spaces: the words are read with every space alike.
  const said = async () => (await line.innerText()).replace(/\s+/g, " ");
  await expect.poll(said).toContain(WORDS["photo.again"]);
  await expect(line.getByRole("button")).toHaveCount(0);
  await expect(page.locator("#note")).toBeHidden();
  await page.route("**/cuisine/api/thread*", async (route) => {
    const answer = await route.fetch(), body = await answer.json();
    for (const m of body.messages) if (m.out.includes(id)) m.resend = [id];
    await route.fulfill({ response: answer, json: body });
  });
  await page.reload();
  await expect.poll(said).toBe(`${WORDS["photo.gone"]} ${WORDS["photo.again"]}`);
  await expect(line.getByRole("button")).toHaveCount(0);
  for (const width of [375, 320]) for (const size of SIZES) {
    await page.setViewportSize({ width, height: 700 });
    await sized(page, size);
    expect(await line.evaluate((l) => { const box = l.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), `${width} px, ${size}`).toBe(true);
    await accessible(page);
  }
});

test("the page closed while a turn runs: her touch is not lost, the next opening carries it out — once, so a « Remettre » after it stays", async ({ page }) => {
  const [id] = await withPhotos(page, [[800, 600]]);
  await page.route("**/cuisine/api/photo/*/out", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ busy: true }) }));
  await opened(page, id!);
  await words(page).click();
  await expect(photo(page, id!)).toHaveClass(/leaving/);
  await page.goto("about:blank");
  await page.unroute("**/cuisine/api/photo/*/out");
  await page.goto(ME);
  await expect(page.locator(`#thread .gone [data-photo="${id}"]`)).toBeVisible();
  await expect(photo(page, id!)).toHaveCount(0);
  await page.locator(`#thread .gone [data-photo="${id}"]`).click();
  await expect(photo(page, id!)).toBeVisible();
  await page.reload();
  await expect(photo(page, id!)).toBeVisible();
  await page.waitForTimeout(500); // the time an opening would take to ask for it again
  await expect(photo(page, id!)).toBeVisible();
  await expect(photo(page, id!)).not.toHaveClass(/leaving/);
});

test("a touch kept on her phone does nothing, without a word, once the photo has been put back since on another one (v2.133)", async ({ page }) => {
  const [id] = await withPhotos(page, [[800, 600]]);
  await page.route("**/cuisine/api/photo/*/out", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ busy: true }) }));
  await opened(page, id!);
  await words(page).click();
  await expect(photo(page, id!)).toHaveClass(/leaving/);
  const origin = new URL(page.url()).origin;
  await page.goto("about:blank");
  await page.unroute("**/cuisine/api/photo/*/out");
  // The other phone: out, then back.
  for (const way of ["out", "back"]) await expect.poll(async () => (await page.request.post(`${ME}api/photo/${id}/${way}`, { headers: { origin } })).status()).toBe(200);
  const answers: unknown[] = [];
  await page.route(`**/cuisine/api/photo/${id}/out`, async (route) => {
    const answer = await route.fetch();
    answers.push(await answer.json());
    await route.fulfill({ response: answer });
  });
  await page.goto(ME);
  await expect.poll(() => answers).toEqual([{ tapped: "again" }]);
  await expect(photo(page, id!)).toBeVisible();
  await expect(photo(page, id!)).not.toHaveClass(/leaving/);
  await expect(page.locator("#note")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("cuisine.leaving"))).toBeNull();
});

test.skip("a page kept from release 4, which does not know the event: the photo is simply no longer in her thread, nothing breaks, and no words are offered", async ({ page }) => {
  const [out, stays] = await withPhotos(page, [[800, 600], [600, 800]]);
  const faults: string[] = [];
  page.on("pageerror", (e) => faults.push(e.message));
  const old = execFileSync("git", ["show", "<A_COMMIT_OF_THAT_RELEASE>:app/src/page/cuisine.mjs"], { encoding: "utf8", maxBuffer: 1 << 24 });
  await page.route(/\/page\/(comptoir-)?cuisine-[0-9a-f]+\.mjs$/, async (route) => {
    const now = await (await route.fetch()).text(), names = new Map([...now.matchAll(/from "\.\/([a-z-]+?)-[0-9a-f]+\.mjs"/g)].map((m) => [m[1]!, m[0]]));
    await route.fulfill({ contentType: "text/javascript", body: old.replace(/from "\.\/([a-z-]+)\.mjs"/g, (as, name: string) => names.get(name) ?? as) });
  });
  await page.reload();
  const kept = (id: string) => page.locator(`#thread img[src*="${id}"]`);
  await expect(kept(out!)).toHaveCount(1);
  await kept(out!).click();
  await expect(words(page)).toHaveCount(0);
  await fermer(page).click();
  // Her other phone, on today's page, takes it out: at this page's next read it is gone, with no line in its place.
  const origin = new URL(page.url()).origin;
  await expect.poll(async () => (await page.request.post(`${ME}api/photo/${out}/out`, { headers: { origin } })).status()).toBe(200);
  await page.reload();
  await expect(kept(stays!)).toBeVisible();
  await expect(kept(out!)).toHaveCount(0);
  await expect(page.locator("#thread .gone")).toHaveCount(0);
  expect(faults).toEqual([]);
});

// Kept last: the messages stored above opened no turn and would wait in front of the next file's own, four a turn
// (box.spec.ts, the fifty parts). One made-up reply a turn answers them here.
test("(this file's own end) nothing is left waiting for a reply", async ({ page }) => {
  test.setTimeout(60_000);
  await answerAll(page);
});
