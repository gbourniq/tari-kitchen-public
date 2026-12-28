// She can take a wish back, and want it again (design/decisions.md): one event a touch, the state read
// from the newest, no row changed, nothing deleted; only a wish that is « Noté » and that nobody took up; a wish taken
// back gets no card, no three-day alerte, and the runner never takes it; he is told on live, once for that wish,
// quoting what she had asked; wanting it again tells him as a new wish does. Every word here is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { tellHim, tookBack } from "../src/him";
import { esc } from "../src/pages";
import { TOUCH_TAG } from "../src/touch";
import { herWishList, tellOfWaitingWishes } from "../src/wishes";
import { WORDS } from "../src/words";
import { COOKIE, ME, addHerKey, anon, call, post, rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { addHisKey, claim, seedTaken, seedWish } from "./wish-helpers";

beforeAll(async () => { await addHerKey(); await addHisKey(); });
afterEach(() => unstubTelegram());

const NB = " ";
const touch = (id: string, what: "retirer" | "reprendre") => post(`${ME}souhaits/${id}/${what}`, {});
const wish = async (id: string) => (await herWishList(env)).find((w) => w.id === id)!;
const eventsOf = (id: string) => rows<{ kind: string; who: string | null }>("SELECT kind, who FROM event WHERE json_extract(data, '$.wish') = ? ORDER BY id", id);
const page = async () => (await call(`${ME}souhaits`)).text();
const rowOf = (html: string, text: string) => html.slice(html.lastIndexOf("<li>", html.indexOf(text)), html.indexOf("</li>", html.indexOf(text)));
const back2 = (id: string) => `/cuisine/souhaits?ouvert=${id}#w-${id}`;
const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
const sentTexts = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);

describe("a wish she takes back, and wants again (v2.115)", () => {
  it("« En attente » holds the words to touch; one touch: the wish stays, in her words, « Retiré » among the old ones, the words become « Finalement, je le veux »; one more puts it back; each time the page comes back on that wish, open — one event each, no row changed, nothing deleted", async () => {
    const text = "Un souhait inventé repris ensuite.";
    const id = await seedWish(text);
    const stored = JSON.stringify(await rows("SELECT * FROM wish WHERE id = ?", id));
    let row = rowOf(await page(), text);
    expect(row).toContain(`<form class="w-form" method="post" action="souhaits/${id}/retirer"><button type="submit" class="w-act">${esc(WORDS["wishes.drop"])}</button></form>`);
    expect(await page()).toContain(`<section class="w-group w-noted"><h2>${WORDS["wishes.noted"]}</h2>`);
    expect([(await wish(id)).tag, (await wish(id)).canDrop]).toEqual(["noted", true]);

    const back = await touch(id, "retirer");
    expect([back.status, back.headers.get("location"), back.headers.get("cache-control")]).toEqual([303, back2(id), "no-store"]);
    const there = await (await call(back2(id))).text(); // where she is sent: the folded group open, that wish open
    expect(there).toContain(`<details class="w-group w-old" open>`);
    expect(there).toContain(`<details id="w-${id}" open>`);
    expect(await eventsOf(id)).toEqual([{ kind: "souhait retiré", who: "elle" }]);
    row = rowOf(await page(), text);
    expect(row).toContain(text); // still there, in her words
    expect(row).toContain(`<span class="w-state">${WORDS["wishes.dropped"]}</span>`);
    expect(row).toContain(`action="souhaits/${id}/reprendre"><button type="submit" class="w-act">${esc(WORDS["wishes.back"])}</button>`);
    expect(row).not.toContain(esc(WORDS["wishes.drop"]));
    // A second touch of the same kind — a page left open — writes nothing.
    await touch(id, "retirer");
    expect(await eventsOf(id)).toHaveLength(1);

    await touch(id, "reprendre");
    expect(await eventsOf(id)).toEqual([{ kind: "souhait retiré", who: "elle" }, { kind: "souhait revoulu", who: "elle" }]);
    expect((await wish(id)).tag).toBe("noted");
    await touch(id, "reprendre");
    expect(await eventsOf(id)).toHaveLength(2);
    expect(JSON.stringify(await rows("SELECT * FROM wish WHERE id = ?", id))).toBe(stored); // no row changed
    expect((await page()).replace(TOUCH_TAG, "").match(/<script[^>]*>/g)).toEqual([expect.stringMatching(/^<script src="page\/menu-[0-9a-f]+\.mjs">$/)]); // still no script on this page but the touch's and « Menu »'s
    expect((await call(`${ME}souhaits?ouvert=not-an-id`)).status).toBe(200);
    expect((await touch("not-an-id", "retirer")).headers.get("location")).toBe("/cuisine/souhaits");
    expect([WORDS["wishes.drop"], WORDS["wishes.dropped"], WORDS["wishes.back"]]).toEqual(["Je n'en veux plus", "Retiré", "Finalement, je le veux"]);
  });

  it("only a wish nobody took up: one the runner has taken, an id that is no wish of hers, a message for him — no words to touch, and a forced touch writes nothing; without a sign-in, the door", async () => {
    const taken = await seedTaken("Un souhait inventé déjà pris.");
    const forHim = await seedWish("Un mot inventé pour lui.", "pour Guillaume");
    expect([(await wish(taken)).tag, (await wish(taken)).canDrop]).toEqual(["noted", false]);
    expect(rowOf(await page(), "Un souhait inventé déjà pris.")).not.toContain("w-act");
    const before = (await rows("SELECT id FROM event")).length;
    for (const id of [taken, forHim, "0".repeat(32), "not-an-id"]) for (const what of ["retirer", "reprendre"] as const) expect((await touch(id, what)).status).toBe(303);
    expect((await rows("SELECT id FROM event")).length).toBe(before);
    const out = await anon(`/cuisine/souhaits/${taken}/retirer`, { method: "POST" });
    expect([out.status, out.headers.get("location")]).toEqual([303, "/porte"]);
    const other = await anon(`/cuisine/souhaits/${taken}/retirer`, { method: "POST", headers: { cookie: "cuisine=" + "ab".repeat(32), origin: "https://made-up.invalid" } });
    expect(other.status).toBe(403); // a write from another site is refused, as every write is
  });

  it("her form is heard from a real browser: « Mes souhaits » says « same-origin », so its form names the site — every other page of hers still says « no-referrer »; a form that names no origin (« null ») is refused, the lock unchanged", async () => {
    const id = await seedWish("Un souhait inventé pour le formulaire.");
    const wishes = await call(`${ME}souhaits`);
    expect([wishes.status, wishes.headers.get("referrer-policy"), wishes.headers.get("cache-control")]).toEqual([200, "same-origin", "no-store"]);
    for (const path of [ME, `${ME}api/thread`]) expect((await call(path)).headers.get("referrer-policy")).toBe("no-referrer");
    // What a browser sends from a page that says « no-referrer »: `Origin: null`. Refused, and nothing written.
    const before = (await rows("SELECT id FROM event")).length;
    const nameless = await anon(`/cuisine/souhaits/${id}/retirer`, { method: "POST", headers: { cookie: COOKIE, origin: "null" } });
    expect([nameless.status, (await rows("SELECT id FROM event")).length]).toEqual([403, before]);
    // What it sends from this page now: the site's own origin. Heard.
    const heard = await anon(`/cuisine/souhaits/${id}/retirer`, { method: "POST", headers: { cookie: COOKIE, origin: "https://your-domain.example", "content-type": "application/x-www-form-urlencoded" } });
    expect([heard.status, heard.headers.get("location"), (await wish(id)).tag]).toEqual([303, back2(id), "dropped"]);
  });

  it("a wish taken back: the runner never takes it, and no three-day alerte is written for it; wanted again, it waits as before", async () => {
    const id = await seedWish("Un souhait inventé que le coureur ne prend pas.", "souhait", new Date(Date.now() - 5 * 86_400_000).toISOString());
    // Every other made-up wish of this file is out of the queue: refused, whatever its state was.
    await env.DB.prepare("INSERT INTO event (kind, who, data) SELECT 'souhait refusé', 'lui', json_object('wish', w.id) FROM wish w WHERE w.kind = 'souhait' AND w.id <> ?").bind(id).run();
    await touch(id, "retirer");
    stubTelegram();
    expect(await claim(withBot({ TARI_ENV: "live" }))).toBeNull();
    expect(await tellOfWaitingWishes(env)).toBe(0);
    await touch(id, "reprendre");
    expect(await tellOfWaitingWishes(env)).toBe(1);
    expect((await claim(withBot({ TARI_ENV: "live" })))?.wish.id).toBe(id);
  });

  it("he is told on live, once for that wish, quoting what she had asked — escaped, 200 characters at most; the test copy sends none; taken back and wanted again before he is told: no word of the taking back", async () => {
    const at = new Date("2034-03-10T19:14:00Z"), min = (n: number) => new Date(at.getTime() + n * 60_000);
    const asked = `Un <b>souhait</b> inventé & « marqué » ${"très long ".repeat(30)}`;
    const id = await seedWish(asked, "souhait", min(-60).toISOString());
    const back = (wishId: string, kind: string, when: Date) => env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES (?, 'elle', ?, ?)").bind(kind, JSON.stringify({ wish: wishId }), when.toISOString()).run();
    await back(id, "souhait retiré", min(0));
    const tg = stubTelegram();
    expect(await tellHim(withBot({ TARI_ENV: "test" }), min(1))).toBe("nothing");
    expect(await tellHim(live(), min(1))).toBe("sent");
    const [text] = sentTexts(tg);
    expect(text!.split("\n")).toEqual(["<b>Chef Tari (live): she took a wish back</b>", expect.stringMatching(/^She had asked: « Un &lt;b&gt;souhait&lt;\/b&gt; inventé &amp; « marqué » très long .*… »$/), "20:15 in Paris"]);
    expect(text).toBe(tookBack(asked, min(1)));
    expect(text!.split("\n")[1]!.length).toBeLessThan(260);
    // Once for that wish: not again that day, nor the next; a second wish taken back is told in its turn.
    expect(await tellHim(live(), min(120))).toBe("nothing");
    expect(await tellHim(live(), min(60 * 30))).toBe("nothing");
    const second = await seedWish("Un deuxième souhait inventé.", "souhait", min(100).toISOString());
    await back(second, "souhait retiré", min(60 * 31));
    expect(await tellHim(live(), min(60 * 31 + 1))).toBe("sent");
    expect(sentTexts(tg).at(-1)).toContain("She had asked: « Un deuxième souhait inventé. »");
    // Taken back then wanted again before any message: nothing says « took back »; the wanting again tells him as a new wish does.
    const day = new Date("2034-05-10T19:14:00Z"), later = (n: number) => new Date(day.getTime() + n * 60_000);
    const third = await seedWish("Un troisième souhait inventé.", "souhait", later(-600).toISOString());
    await back(third, "souhait retiré", later(0));
    await back(third, "souhait revoulu", later(1));
    expect(await tellHim(live(), later(2))).toBe("sent");
    expect(sentTexts(tg).at(-1)).toMatch(/^<b>Chef Tari \(live\): she asked for a change to her site<\/b>/);
    expect(await tellHim(live(), later(70))).toBe("nothing");
    expect(sentTexts(tg).some((t) => t.includes("troisième"))).toBe(false);
    void NB;
  });
});
