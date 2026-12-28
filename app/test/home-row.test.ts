// The row of recipes on the home (design/decisions.md): which recipes, from the published ones and
// the date in Paris alone, over many days, and what the page carries for them. Its sliding is e2e/home-top.spec.ts's,
// its script's logic test-node/home-row.test.ts's. Everything here is made up.

import { describe, expect, it } from "vitest";
import { AS_BUILT } from "../src/dress";
import { homePage, newestDish, recipePage } from "../src/readers";
import { ofTheDay, parisDay } from "../src/home-row";
import { newId } from "../src/ids";
import { readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";
import { ME, addHerKey, classicHome, call, post, publish, putPhoto, fakeJpeg, JFIF, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";

const made = (n: number, kind: string | null = "plat", more: object = {}) => ({ id: `made-up-${n}`, slug: `made-up-${n}`,
  body: { ...readBody({}), title: `Made-up dish ${n}`, category: `Made-up heading ${n}`, ...more },
  photos: kind ? [{ id: String(n).padStart(32, "0"), kind, width: 1200, height: 900 }] : [] }) as unknown as Published;
/** `n` recipes, the list's newest first; `firsts` in the same order: n, n−1, … 1. */
const book = (n: number) => Array.from({ length: n }, (_, i) => made(n - i));
const firsts = (all: Published[]) => all.map((r) => r.id);
const VISITOR = { signedIn: false };
const noon = (day: number) => new Date(Date.UTC(2027, 0, 1 + day, 11));
const home = (all: Published[], now = noon(0), order = firsts(all), look = AS_BUILT) => homePage(all, VISITOR, look, newestDish(all, order), now);
const figure = (page: string) => /<figure class="cover rangee">.*?<\/figure>/s.exec(page)?.[0] ?? null;
const cards = (page: string) => [...(figure(page) ?? "").matchAll(/<a class="carte( on)?" href="\/recette\/([^"]+)">(.*?)<\/a>/gs)].map((m) => ({
  slug: m[2]!, html: m[3]!, head: /<span class="(?:cvlatest|cvhead)">([^<]*)</.exec(m[3]!)![1], latest: m[3]!.includes(`class="cvlatest"`) }));
const slugs = (page: string) => cards(page).map((c) => c.slug);

describe("the day, counted in Paris", () => {
  it("turns at midnight there, winter and summer, and one at a time across both changes of hour", () => {
    expect(parisDay(new Date("2027-01-10T22:59:59Z"))).toBe(parisDay(new Date("2027-01-10T00:00:00Z")));
    expect(parisDay(new Date("2027-01-10T23:00:00Z"))).toBe(parisDay(new Date("2027-01-10T00:00:00Z")) + 1);
    expect(parisDay(new Date("2027-07-10T22:00:00Z"))).toBe(parisDay(new Date("2027-07-10T12:00:00Z")) + 1);
    for (const change of ["2027-03-27", "2027-10-30"]) {
      const from = Date.parse(`${change}T12:00:00Z`);
      expect([0, 1, 2, 3].map((d) => parisDay(new Date(from + d * 86_400_000)) - parisDay(new Date(from)))).toEqual([0, 1, 2, 3]);
    }
  });
});

describe("five a day, round and round", () => {
  it("over many days and many sizes: five different ones, the next day the next five, every one seen after as many days as it takes", () => {
    for (let n = 6; n <= 46; n++) {
      const older = Array.from({ length: n }, (_, i) => i), seen = new Set<number>();
      for (let day = 20_000; day < 20_000 + Math.ceil(n / 5); day++) {
        const five = ofTheDay(older, day);
        expect(new Set(five).size, `${n}`).toBe(5);
        expect(ofTheDay(older, day + 1)[0]).toBe((five[4]! + 1) % n);
        five.forEach((x) => seen.add(x));
      }
      expect(seen.size, `${n}`).toBe(n);
    }
    for (let n = 0; n <= 5; n++) expect(ofTheDay(Array.from({ length: n }, (_, i) => i), 123)).toEqual(Array.from({ length: n }, (_, i) => i));
  });
});

describe("the row on the home", () => {
  it("« Dernière recette » first, then five of the others, from the oldest; never the first again; the same all day, for her as for a visitor", () => {
    const all = book(12), today = home(all, new Date("2027-01-05T00:10:00Z"));
    const [first, ...five] = cards(today);
    expect([first!.slug, first!.head, first!.latest]).toEqual(["made-up-12", WORDS["fam.latest"], true]);
    expect(five).toHaveLength(5);
    for (const c of five) expect([c.latest, c.head, c.slug === "made-up-12"]).toEqual([false, `Made-up heading ${c.slug.slice(8)}`, false]);
    const day = parisDay(new Date("2027-01-05T00:10:00Z")), oldest = Array.from({ length: 11 }, (_, i) => `made-up-${i + 1}`);
    expect(five.map((c) => c.slug)).toEqual(ofTheDay(oldest, day));
    expect(slugs(home(all, new Date("2027-01-05T22:50:00Z")))).toEqual(slugs(today));
    expect(slugs(homePage(all, { signedIn: true }, AS_BUILT, newestDish(all, firsts(all)), new Date("2027-01-05T12:00:00Z")))).toEqual(slugs(today));
    expect(slugs(home(all, new Date("2027-01-05T23:00:00Z")))).not.toEqual(slugs(today));
    const seen = new Set<string>();
    for (let d = 0; d < 30; d++) {
      const got = slugs(home(all, noon(d)));
      expect([got.length, new Set(got).size, got[0]]).toEqual([6, 6, "made-up-12"]);
      got.forEach((s) => seen.add(s));
    }
    expect(seen.size).toBe(12);
  });

  it("six or fewer with a photo: all of them; a paper page or no photo is never in it", () => {
    const all = [made(6), made(5, "recette papier"), made(4), made(3, null), made(2), made(1)];
    for (let d = 0; d < 5; d++) expect(slugs(home(all, noon(d)))).toEqual(["made-up-6", "made-up-1", "made-up-2", "made-up-4"]);
  });

  it("the newest has no photo of its dish: the row starts with the newest that has one, its heading in the place of « Dernière recette »", () => {
    const got = cards(home([made(4, "recette papier"), made(3), made(2), made(1)]));
    expect([got.map((c) => c.slug), got[0]!.head, got[0]!.latest]).toEqual([["made-up-3", "made-up-1", "made-up-2"], "Made-up heading 3", false]);
  });

  it("fewer than two with a photo: no row, the single picture as before; none: nothing", () => {
    const one = home([made(4, null), made(3), made(2, "recette papier"), made(1, null)]);
    expect([figure(one), one.includes(`<figure class="cover"><a href="/recette/made-up-3"><span class="pz">`)]).toEqual([null, true]);
    expect(home([made(4, null), made(3, null), made(2, null), made(1, null)])).not.toContain("<figure");
    expect(home(book(3))).not.toContain("<figure");
  });

  it("what she chose still rules: that recipe alone and still; with « aucune » nothing is asked (no `newest`), and a look's card draws none", () => {
    const all = book(8), page = home(all, noon(0), firsts(all), { ...AS_BUILT, coverRecipeId: "made-up-2" });
    expect([figure(page), page.includes(`<figure class="cover"><a href="/recette/made-up-2">`)]).toEqual([null, true]);
    expect(homePage(all, VISITOR)).not.toMatch(/<figure|rangee"/);
  });

  it("the first photo is asked with the page, every other one only when it shows; the words are there for all without the script; two buttons hidden until it runs", () => {
    const row = figure(home(book(8)))!, imgs = [...row.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    expect(imgs.map((i) => i.includes(`loading="lazy"`))).toEqual([false, true, true, true, true, true]);
    for (const i of imgs) expect(i).toMatch(/src="\/photo\/\d{32}\.jpg" alt="" width="1200" height="900"/);
    expect(row).not.toContain("vit"); // the class under which the other words are hidden: the script's alone
    expect([...row.matchAll(/<button [^>]*>/g)].map((m) => m[0])).toEqual([
      `<button type="button" class="go prev" aria-label="${WORDS["fam.row.prev"]}" hidden>`,
      `<button type="button" class="go next" aria-label="${WORDS["fam.row.next"]}" hidden>`]);
    const page = home(book(8));
    expect(page.indexOf("const WAITS")).toBeGreaterThan(page.indexOf(`<figure class="cover rangee">`));
    expect(page.indexOf("const WAITS")).toBeLessThan(page.indexOf(`<section class="cat"`)); // just after the row: before any lazy photo is asked
  });

  it("her words as text, never markup; a long name is the smaller one", () => {
    const got = cards(home([made(2, "plat", { title: "Made-up <b>l'été</b> with a very long made-up name" }), made(1), made(3), made(4)]));
    expect(got[0]!.html).toContain(`<span class="cvtitle lg">Made-up &lt;b&gt;l’été&lt;/b&gt;`);
  });
});

describe("on the site itself", () => {
  it("published recipes alone: a draft with a photo is nowhere in a visitor's page", async () => {
    await addHerKey();
    await classicHome();
    const say = (t: string) => ({ body: message([text(t)]) });
    async function dish(title: string, out = true) {
      const messageId = newId(), photoId = newId();
      await putPhoto(photoId, messageId, fakeJpeg(800, 600, [JFIF]));
      const stub = stubModel([{ body: message([saveDraft("toolu_r", { title, category: "Plats", photos: [{ id: photoId, kind: "plat" }] })], "tool_use") }, say("Made up.")]);
      await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [photoId] });
      await turns().idle();
      if (out) await publish(toolResult(stub.sent[1]!).value.id as string);
      return photoId;
    }
    const published = [];
    for (let i = 0; i < 4; i++) published.push(await dish(`Made-up row ${i}`));
    const kept = await dish("Made-up never out", false);
    const page = await (await call("/", { headers: {} })).text();
    expect(cards(page).map((c) => c.html.match(/\/photo\/([0-9a-f]+)\.jpg/)![1])).toEqual([published[3], published[0], published[1], published[2]]);
    expect(page).not.toContain("Made-up never out");
    expect(page).not.toContain(kept);
  });
});

describe("the time on a large photo (design/decisions.md, v2.166, C)", () => {
  const pills = (page: string) => [...page.matchAll(/<span class="pill">([^<]*)<\/span>/g)].map((m) => m[1]!.replace(/ /g, " "));
  const under = (page: string) => [...page.matchAll(/<span class="rsub">([^<]*)<\/span>/g)].map((m) => m[1]!.replace(/ /g, " "));
  const timed = (time: string, kind: string | null = "plat", n = 1) => made(n, kind, { time });

  it("one plain time or nothing, each of the ruling's examples; on a home of one to three recipes it takes the place of the time under the name", () => {
    for (const [time, want] of [["1 h 15 de cuisson", ["1 h 15"]], ["1 h 30 à 180 °C", ["1 h 30"]], ["10 min de cuisson, 2 h au frais", []], ["", []]] as const) {
      const page = home([timed(time)]);
      expect([pills(page), under(page)], time).toEqual([want, []]);
    }
    // After the name, so a screen reader says it once, there.
    expect(home([timed("45 min")])).toMatch(/<span class="rtitle">Made-up dish 1<\/span><\/span><span class="pill">45.min<\/span><\/a>/);
  });

  it("never on a list's small photo, a paper page or a recipe with no photo: there it stays under the name; never on a recipe's page", () => {
    const paper = home([timed("45 min", "recette papier"), timed("45 min", null, 2)]);
    expect([pills(paper), under(paper)]).toEqual([[], ["45 min", "45 min"]]);
    const four = home([timed("45 min", "plat", 4), made(3, null), made(2, null), made(1, null)]);
    expect([pills(four), under(four)]).toEqual([[], ["45 min"]]);
    expect(recipePage(timed("45 min"), VISITOR)).not.toContain(`class="pill"`);
  });

  it("on the row: after each card's name, the recipe's own", () => {
    const all = [made(4, "plat", { time: "1 h 15 de cuisson" }), made(3, "plat", { time: "10 min, 2 h au frais" }), made(2), made(1)];
    const row = cards(home(all));
    expect(row.map((c) => [c.slug, pills(c.html)])).toEqual([["made-up-4", ["1 h 15"]], ["made-up-1", []], ["made-up-2", []], ["made-up-3", []]]);
    expect(row[0]!.html).toMatch(/<\/span><\/span><\/span><span class="pill">1.h.15<\/span>$/);
  });
});
