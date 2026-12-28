// Her box always fits above the keyboard (design/decisions.md): « Photo » and « Envoyer » whole at every
// size of letters, with photos, long words and a question above them; how to speak gives its place to her first word.
// The visible heights are guesses at an iPhone's with its keyboard: Chromium at a phone's size, not a phone.

import { devices, expect, test } from "@playwright/test";
import { WORDS } from "../src/words.ts";
import { add, caret, crowded, pretend, speaking, table } from "./box-fits.mjs";
import { plain } from "./fixtures.mjs";

const ME = "/cuisine/";
test.use({ userAgent: devices["iPhone 15"].userAgent });

for (const [width, height, visible] of [[393, 852, 390], [393, 852, 470], [375, 667, 387], [320, 568, 329], [852, 393, 393]] as const) {
  test(`${width} × ${height}, ${visible} px seen above the keyboard: the two buttons whole, her line, the photos' crosses, the question and « Menu » in view, her words by whole lines — three sizes, no photo, one, five, none to six lines`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await page.addInitScript(pretend, height);
    await page.goto(ME);
    const rows = await page.evaluate(table, { visible });
    if (process.env.TARI_KEEP_TABLE) console.log(`TABLE ${JSON.stringify(rows.map((r) => [width, r.visible, r.size, r.question ? "q" : "", r.photos, r.lines, r.when, r.past, r.high, r.wrong.join(", ")]))}`);
    expect(rows.length).toBeGreaterThan(80);
    expect(await page.evaluate(() => (window as any).__faults)).toEqual([]);
    expect(rows.filter((r) => r.wrong.length).map((r) => `${r.size}${r.question ? ", a question" : ""}, ${r.photos} photos, ${r.lines} lines, ${r.when}: ${r.wrong.join(", ")} (${r.past} px, ${r.high} lines)`)).toEqual([]);
    expect(rows.find((r) => r.size === "normal" && !r.question && !r.photos && r.lines === 5)!.high).toBe(5);
  });
}

test("how to speak: there at rest, gone at her first word on every phone, back when the box is empty; her words and the two buttons do not move", async ({ page }) => {
  for (const [width, height, visible] of [[393, 852, 390], [320, 568, 329]] as const) {
    await page.setViewportSize({ width, height });
    await page.addInitScript(pretend, height);
    await page.goto(ME);
    for (const seen of await page.evaluate(speaking, visible)) expect(seen, `${width}, ${seen.seen} px`).toMatchObject({ first: true, blank: true, word: false, stays: true, back: true, again: true });
  }
});

for (const [width, height, visible] of [[393, 852, 390], [375, 667, 387], [320, 568, 329]] as const) {
  test(`${width} × ${height}, a photo alone in her box (v2.191 B, C): once it has arrived how to speak stands there, not « C'est prêt… »; her first letter takes it away and moves neither her words nor the two buttons, at three sizes of letters`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(pretend, height);
    await page.goto(ME);
    expect(await page.evaluate(add, "photo" as const)).toEqual({ speak: true, said: "" });
    await expect(page.locator("#send")).toBeEnabled(); // it can leave as it is
    for (const size of ["normal", "grand", "tres-grand"]) {
      await page.evaluate((s) => { document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + s; }, size);
      for (const seen of await page.evaluate(speaking, visible)) expect(seen, `${size}, ${seen.seen} px`).toMatchObject({ first: true, blank: true, word: false, stays: true, back: true, again: true });
    }
    // With words beside it, « C'est prêt… » comes as for any words, six seconds after the last letter; emptied again, how to speak is back.
    await page.fill("#text", "Des mots inventés.");
    await expect(page.locator("#note")).toHaveText(WORDS["box.ready"], { timeout: 9000 });
    await page.fill("#text", "");
    await expect(page.locator("#speak")).toBeVisible();
    await expect(page.locator("#note")).toBeHidden();
    await page.waitForTimeout(6500);
    await expect(page.locator("#speak")).toBeVisible();
    await expect(page.locator("#note")).toBeHidden();
  });

  test(`${width} × ${height}, a fault's sentence, a question and a photo at once (v2.188): the fault, the two buttons, her line, the cross and « Menu » are in view at three sizes of letters; the question gives way for them alone, its words then its label, and is back with the room`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(pretend, height);
    await page.goto(ME);
    expect(plain((await page.evaluate(add, "fault" as const)).said)).toBe(WORDS["err.photo.kind"]);
    const rows = await page.evaluate(crowded, visible);
    if (process.env.TARI_KEEP_TABLE) console.log(`CROWDED ${JSON.stringify(rows.map((r) => [width, r.size, r.up, r.words, r.label, r.question, r.blanks, r.wrong.join(", ")]))}`);
    expect(rows).toHaveLength(18);
    for (const r of rows) {
      const at = `${r.size}, the keyboard ${r.up ? "up" : "gone"}, « ${r.words} »`;
      expect(r.wrong, at).toEqual([]);
      if (!r.label) expect(r.question, at).toBe(false); // never the label before the words
      if (!r.question) expect(r.blanks, at).toBe(false); // never before the box's own blanks
      if (!r.up) expect([r.label, r.question], at).toEqual([true, true]); // back with the room
      expect([r.still, plain(r.hint)], at).toEqual([true, WORDS["box.hint.fix"]]); // it is still that recipe she corrects
    }
    if (width === 393) expect(rows.filter((r) => r.size === "normal").every((r) => r.question)).toBe(true); // nothing given up where there is room
    expect(await page.evaluate(() => (window as any).__faults)).toEqual([]);
  });
}

test("the line she writes comes into view with the keyboard, though the box keeps its lines; scrolled away by her own hand after that, it stays where she put it (v2.191 C)", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.addInitScript(pretend, 852);
  await page.goto(ME);
  await expect(page.locator("#thread li").first()).toBeVisible();
  const seen = await page.evaluate(caret);
  expect(seen.same).toBe(true);
  expect(seen.away).toBeGreaterThan(seen.line * 2); // it was out of view: her second line, above what the box showed
  expect(seen.at).toBeLessThanOrEqual(seen.line + seen.pad); // her second line is whole
  expect(seen.after).toBe(seen.put);
});
