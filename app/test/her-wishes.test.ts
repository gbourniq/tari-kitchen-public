// « Mes souhaits » (design/decisions.md): her wishes in one place, each with a state read
// from the rows that exist — one test a state — and the page itself: four groups, one short line a wish with her own
// words behind it; her session only, never cached, everything escaped, a read that writes nothing. All made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { wishesPage } from "../src/her-page";
import { newId } from "../src/ids";
import { putLookBack } from "../src/look/kept";
import { esc } from "../src/pages";
import { TOUCH_TAG } from "../src/touch";
import { herWishList, type HerWish, type WishTag } from "../src/wishes";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, post, rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, LIVE, addHisKey, buttonsOf, press, result, seedShown, seedTaken, seedWish } from "./wish-helpers";

afterEach(() => unstubTelegram());

const e = () => withBot({ TARI_ENV: "test" });
const tagOf = async (id: string, now?: number) => (await herWishList(env, now)).find((w) => w.id === id)!.tag;
const everything = async () => JSON.stringify([await rows("SELECT * FROM event ORDER BY id"), await rows("SELECT * FROM message ORDER BY id"), await rows("SELECT * FROM look ORDER BY id")]);
const page = async () => (await call(`${ME}souhaits`)).text();
const kept = async () => (await rows<{ look: string | null }>("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1"))[0]?.look ?? null;
/** A made-up wish taken to live: shown to him, approved, reported live; then her thread read, which shows its card. */
async function onLive(text: string, read = true) {
  const { id, approve } = await seedShown(text, e());
  stubTelegram();
  await press(approve, e());
  const [status, done] = await result(id, LIVE, e());
  expect(status).toBe(200);
  if (read) await call(`${ME}api/thread`);
  return { id, look: done.look as string };
}

describe("« Mes souhaits »: a wish's tag, from what is stored", () => {
  it("« Noté » — the wish alone, taken, shown to him, approved, and after a try that failed: none of it is hers to follow", async () => {
    await addHisKey();
    await addHerKey();
    const waiting = await seedWish("Un souhait inventé qui attend.");
    expect(await tagOf(waiting)).toBe("noted");
    const taken = await seedTaken("Un souhait inventé, pris.");
    expect(await tagOf(taken)).toBe("noted");
    stubTelegram();
    expect((await result(taken, FAILED, e()))[0]).toBe(200);
    expect(await tagOf(taken)).toBe("noted"); // a failed try goes back to « Noté »
    const shown = await seedShown("Un souhait inventé, montré.", e());
    expect(await tagOf(shown.id)).toBe("noted");
    stubTelegram();
    await press(shown.approve, e());
    expect(await tagOf(shown.id)).toBe("noted"); // approved, not yet on her site
    expect((await result(shown.id, LIVE, e()))[0]).toBe(200);
    expect(await tagOf(shown.id)).toBe("noted"); // on live, its card not yet in her thread
    // Her card, then « Non merci »: the next tests start with nothing in flight.
    await call(`${ME}api/thread`);
    const look = (await herWishList(env)).find((w) => w.id === shown.id)!.look!;
    expect((await post(`${ME}api/look/${look}/decline`, {})).status).toBe(200);
    expect((await result(waiting, FAILED, e()))[0]).toBe(409); // (it waits still: no state)
  });

  it("« Guillaume t'en parlera » — his refusal on Telegram", async () => {
    const { id, refuse } = await seedShown("Un souhait inventé qu'il refuse.", e());
    stubTelegram();
    await press(refuse, e());
    expect(await tagOf(id)).toBe("told");
  });

  it("« À regarder » — its card open in her thread, « Voir l'essai » under its row a link to that card; « Pas gardé » once its seven days have passed, with no row written for it", async () => {
    const { id, look } = await onLive("Un souhait inventé à regarder.");
    expect(await tagOf(id)).toBe("look");
    expect(await page()).toContain(`</details><a class="btn main w-see" href="./#regarder-${look}">${esc(WORDS["wishes.see"])}</a></li>`); // under the row, seen without opening it
    const before = await everything();
    expect(await tagOf(id, Date.now() + 6 * 86_400_000)).toBe("look");
    expect(await tagOf(id, Date.now() + 8 * 86_400_000)).toBe("declined");
    expect(await everything()).toBe(before);
    expect((await post(`${ME}api/look/${look}/decline`, {})).status).toBe(200);
  });

  it("« Pas gardé » — her « Non merci »; and the seven days' own row, as a claim writes it", async () => {
    const { id, look } = await onLive("Un souhait inventé qu'elle ne garde pas.");
    expect((await post(`${ME}api/look/${look}/decline`, {})).status).toBe(200);
    expect(await tagOf(id)).toBe("declined");
    const late = await onLive("Un souhait inventé laissé sept jours.");
    await env.DB.prepare("INSERT INTO event (kind, data) VALUES ('tap', ?)").bind(JSON.stringify({ tap: "nothanks", look: late.look, expired: 1 })).run();
    expect(await tagOf(late.id)).toBe("declined");
    expect(await page()).not.toContain(`#regarder-${late.look}`);
  });

  it("« Sur ton site » — her « Je garde »; and it stays so when she later keeps another wish's card herself: only his put-back is « Remis comme avant »", async () => {
    const a = await onLive("Un souhait inventé A, gardé.");
    stubTelegram();
    expect(await (await post(`${ME}api/look/${a.look}/keep`, {})).json()).toMatchObject({ tapped: "done" });
    expect(await tagOf(a.id)).toBe("kept");
    // THE TRAP: she keeps B after A — the look kept now names B's variant, and nobody put anything back.
    const b = await onLive("Un souhait inventé B, gardé après.");
    stubTelegram();
    expect(await (await post(`${ME}api/look/${b.look}/keep`, {})).json()).toMatchObject({ tapped: "done" });
    expect([await tagOf(a.id), await tagOf(b.id)]).toEqual(["kept", "kept"]);
    // His button puts the look before B back: B alone reads so; A, kept by her and undone by nobody, stays.
    const [keptB] = await rows<{ look: string }>("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' AND (json_extract(data, '$.look') = ?1 OR json_extract(data, '$.card') = ?1)", b.look);
    const [keptA] = await rows<{ look: string }>("SELECT json_extract(data, '$.look') AS look FROM event WHERE kind = 'look gardé' AND (json_extract(data, '$.look') = ?1 OR json_extract(data, '$.card') = ?1)", a.look);
    expect(await kept()).toBe(keptB!.look);
    expect(await putLookBack(env, keptB!.look, keptA!.look, "lui")).toBe("done");
    expect([await tagOf(a.id), await tagOf(b.id)]).toEqual(["kept", "undone"]);
    // A put-back of her own is not his: nothing reads « Remis comme avant » for it.
    expect(await putLookBack(env, keptA!.look, null, "elle")).toBe("done");
    expect(await tagOf(a.id)).toBe("kept");
  });

  it("he puts a look back with his button (v2.117): the wish's tag and its card agree, and one line of the chat tells her, last in her thread, once — no turn, no row changed; another card of hers keeps its words", async () => {
    type Thread = { messages: { id: string; who: string; text: string; fixed_id: string | null; turn: string | null }[]; looks: { look: string; state: string }[]; turn: unknown };
    const thread = async () => (await call(`${ME}api/thread`)).json<Thread>();
    const stateOf = (t: Thread, look: string) => t.looks.find((l) => l.look === look)!.state;
    const undone = (t: Thread) => t.messages.filter((m) => m.fixed_id === "look.undone");
    const other = await onLive("Un souhait inventé, gardé et laissé.");
    stubTelegram();
    await post(`${ME}api/look/${other.look}/keep`, {}, e());
    const { id, look } = await onLive("Un souhait inventé, gardé puis remis comme avant.");
    const told = stubTelegram();
    await post(`${ME}api/look/${look}/keep`, {}, e());
    await vi.waitFor(() => expect(buttonsOf(told.calls)).toHaveLength(1));
    const [button = ""] = buttonsOf(told.calls);
    const before = await thread(), looksBefore = await rows("SELECT * FROM look ORDER BY id"), turnsBefore = await rows("SELECT * FROM turn ORDER BY id");
    const said = undone(before).length; // the test above put a look back too
    expect(stateOf(before, look)).toBe("gardée");
    // Nothing is said to her.
    await press(button, e(), { from: 424243 });
    expect(undone(await thread())).toHaveLength(said);
    // His tap, then the same button again, twice at once.
    await press(button, e());
    await Promise.all([press(button, e(), { id: "q2" }), press(button, e(), { id: "q3" })]);
    // Two reads at once, then a third: one line.
    await Promise.all([thread(), thread()]);
    const after = await thread();
    const [event] = await rows<{ at: string }>("SELECT at FROM event WHERE kind = 'look gardé' AND who = 'lui' ORDER BY id DESC LIMIT 1");
    expect(await rows("SELECT at FROM message WHERE fixed_id = 'look.undone' AND at = ?", event!.at)).toHaveLength(1); // the minute he did it
    expect([await tagOf(id), stateOf(after, look)]).toEqual(["undone", "annulée"]);
    expect([await tagOf(other.id), stateOf(after, other.look)]).toEqual(["kept", "gardée"]);
    expect(undone(after)).toHaveLength(said + 1);
    expect(after.messages.at(-1)).toMatchObject({ who: "chat", text: WORDS["look.undone"], fixed_id: "look.undone", turn: null });
    expect(after.messages.slice(0, -1).map((m) => m.id)).toEqual(before.messages.map((m) => m.id));
    expect([after.turn, await rows("SELECT * FROM look ORDER BY id"), await rows("SELECT * FROM turn ORDER BY id")]).toEqual([null, looksBefore, turnsBefore]);
  });

  it("only the put-back the site stands on now is said: of several she never read, the last alone; and none once a look has been kept again since (v2.117)", async () => {
    const undone = async () => (await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null }[] }>()).messages.filter((m) => m.fixed_id === "look.undone").length;
    // Written as his button and her tap write them, with no read of her thread between.
    const event = (who: string, value: object) => env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', ?, ?)").bind(who, JSON.stringify(value)).run();
    const before = await undone(), [a, b] = [newId(), newId()];
    await event("elle", { look: a });
    await event("lui", { look: null, undoes: a });
    await event("elle", { look: b });
    await event("lui", { look: null, undoes: b });
    expect(await undone()).toBe(before + 1);
    expect(await undone()).toBe(before + 1);
    await event("elle", { look: a });
    await event("lui", { look: null, undoes: a });
    await event("elle", { look: null }); // the site has moved on: « Ton site est remis comme avant » would no longer be true
    expect(await undone()).toBe(before + 1);
  });
});

describe("« Mes souhaits »: the page", () => {
  const NB = "\u00a0";
  const made = (tag: WishTag, more: Partial<HerWish> = {}): HerWish => ({ id: newId(), text: `Des mots inventés, ${tag}.`, summary: `un souhait ${tag}`, at: "2026-12-22T08:00:00.000Z", tag, look: tag === "look" ? "made-up-look" : null, canDrop: tag === "noted", ...more });
  /** Each group drawn, in order: its heading and its wishes' short lines. */
  const groups = (html: string) => [...html.matchAll(/<(section|details) class="w-group[^"]*"[^>]*>(?:<summary>)?<h2>([^<]*)<\/h2>(.*?)<\/ul><\/\1>/g)]
    .map((g) => [g[2], [...g[3]!.matchAll(/<span class="w-line">([^<]*)<\/span>/g)].map((m) => m[1])]);
  /** One wish's row, whole. */
  const item = (html: string, id: string) => html.slice(html.indexOf(`<li><details id="w-${id}"`), html.indexOf("</li>", html.indexOf(`<li><details id="w-${id}"`)));
  const every: WishTag[] = ["noted", "look", "kept", "declined", "told", "undone", "dropped"];

  it("four groups, in the design's order, each of the seven states in its own; « Anciens souhaits » folded, counted, its state beside the day and nowhere else; an empty group is not drawn (v2.154)", () => {
    const wishes = every.map((t) => made(t));
    const html = wishesPage(wishes);
    expect(groups(html)).toEqual([
      ["À regarder", ["Un souhait look"]], ["En attente", ["Un souhait noted"]], ["Sur ton site", ["Un souhait kept"]],
      [`Anciens souhaits${"\u00a0"}(4)`, ["Un souhait declined", "Un souhait told", "Un souhait undone", "Un souhait dropped"]],
    ]);
    expect(html).toContain(`<details class="w-group w-old"><summary><h2>`); // folded
    expect([...html.matchAll(/<span class="w-day">(.*?)<\/span>(?=<\/summary>)/g)].map((m) => m[1])).toEqual([
      "22 déc.", "22 déc.", "22 déc.",
      ...["wishes.declined", "wishes.told", "wishes.undone", "wishes.dropped"].map((id) => `22 déc. · <span class="w-state">${esc(WORDS[id as keyof typeof WORDS].replace(" :", `${NB}:`))}</span>`),
    ]);
    expect(html).not.toContain("w-tag");
    for (const [tag, heading] of [["look", "À regarder"], ["noted", "En attente"], ["kept", "Sur ton site"], ["told", "Anciens souhaits\u00a0(1)"]] as const) {
      expect(groups(wishesPage([made(tag)])).map((g) => g[0])).toEqual([heading]); // one wish, one group
      expect(groups(wishesPage(every.filter((t) => t !== tag && !(tag === "told" && ["declined", "undone", "dropped"].includes(t))).map((t) => made(t)))).map((g) => g[0])).not.toContain(heading);
    }
  });

  it("a wish of the first of a month is dated « 1er », one of the 2nd « 2 » (v2.159)", () => {
    const days = (at: string) => /<span class="w-day">(.*?)<\/span>/.exec(wishesPage([made("noted", { at })]))![1];
    expect(days("2027-01-01T08:00:00.000Z")).toBe("1er janv.");
    expect(days("2027-01-02T08:00:00.000Z")).toBe("2 janv.");
  });

  it("a wish is a closed native `details`: its short line, the first letter a capital; inside, her words as she gave them; the line and the words escaped; no short line stored, her words take its place (v2.154)", () => {
    const w = made("kept", { text: "Je voudrais <b>du bleu</b> : « doux »\net des fleurs & des fruits", summary: "éclairer <le> fond & « tout »" });
    const html = wishesPage([w]);
    expect(item(html, w.id)).toBe(`<li><details id="w-${w.id}"><summary><span class="w-line">Éclairer &lt;le&gt; fond &amp; « tout »</span><span class="w-day">22 déc.</span></summary><p class="w-said">${esc(w.text)}</p></details>`);
    expect(html).not.toMatch(/<b>|<le>/);
    const none = made("noted", { text: "des mots sans résumé <ici>", summary: "" });
    expect(item(wishesPage([none]), none.id)).toContain(`<span class="w-line">Des mots sans résumé &lt;ici&gt;</span>`);
    expect(item(wishesPage([none]), none.id)).not.toContain("w-said"); // the line is her words already: not said twice
    expect(item(wishesPage([none]), none.id).match(/sans résumé/g)).toHaveLength(1);
  });

  it("a short line of 107 characters is served whole, held to two lines while closed and whole once open; 13 wishes, newest first in their group", async () => {
    const long = "Un souhait inventé dont le résumé est long, assez long pour passer les deux lignes d'un téléphone, et plus.".padEnd(107, "!").slice(0, 107);
    expect(long).toHaveLength(107);
    const w = made("noted", { summary: long });
    expect(wishesPage([w])).toContain(`<span class="w-line">${esc(long)}</span>`);
    await addHerKey();
    const css = await (await call(`${ME}page/${/href="page\/(cuisine-[0-9a-f]+\.css)"/.exec(wishesPage([w]))![1]}`)).text();
    expect(css).toMatch(/\.w-line \{[^}]*-webkit-line-clamp: 2; overflow: hidden;/);
    expect(css).toContain(".w-list details[open] > summary > .w-line { display: block; }");
    const many = Array.from({ length: 13 }, (_, i) => made("noted", { summary: `souhait ${13 - i}` }));
    expect(groups(wishesPage(many))).toEqual([["En attente", many.map((_, i) => `Souhait ${13 - i}`)]]);
  });

  it("the two touches are inside the open row, never on it; a wish to look at keeps its one touch, under the row; the wish just touched is drawn open, « Anciens souhaits » with it, and an id that is none of hers opens nothing (v2.154)", () => {
    const [noted, look, dropped, told] = [made("noted"), made("look"), made("dropped"), made("told")];
    const all = [noted, look, dropped, told];
    const html = wishesPage(all);
    for (const [w, what, words] of [[noted, "retirer", "wishes.drop"], [dropped, "reprendre", "wishes.back"]] as const) {
      expect(item(html, w.id)).toContain(`</p><form class="w-form" method="post" action="souhaits/${w.id}/${what}"><button type="submit" class="w-act">${esc(WORDS[words])}</button></form></details>`);
      expect(/<summary>.*?<\/summary>/.exec(item(html, w.id))![0]).not.toContain("w-act");
    }
    expect(item(html, look.id)).toContain(`</details><a class="btn main w-see" href="./#regarder-made-up-look">${esc(WORDS["wishes.see"])}</a>`);
    expect(item(html, look.id)).not.toContain("<form");
    expect(item(html, told.id)).not.toContain("<form");
    expect(html).not.toContain(" open");
    expect(wishesPage(all, undefined, 0, noted.id).match(/<details[^>]* open>/g)).toEqual([`<details id="w-${noted.id}" open>`]);
    expect(wishesPage(all, undefined, 0, dropped.id).match(/<details[^>]* open>/g)).toEqual([`<details class="w-group w-old" open>`, `<details id="w-${dropped.id}" open>`]);
    for (const other of ["0".repeat(32), "not-an-id", `"><script>`, null]) expect(wishesPage(all, undefined, 0, other)).toBe(html);
  });

  it("its own strings are drawn with their French spaces tied (v2.106); her words as she gave them", () => {
    const wish = made("undone", { text: "Un souhait inventé : « bleu » ?" });
    expect(wishesPage([])).toContain(`<p class="w-empty">${esc(WORDS["wishes.empty"].replace(" :", `${NB}:`))}</p>`);
    const html = wishesPage([wish]);
    expect(html).toContain(`<span class="w-state">${esc(WORDS["wishes.undone"].replace(" :", `${NB}:`))}</span>`);
    expect(html).toContain(esc(wish.text)); // plain spaces, hers
    expect([WORDS["wishes.empty"].includes(NB), WORDS["wishes.undone"].includes(NB)]).toEqual([false, false]); // stored plain
  });

  it("her session only, never cached; the short line and her own words behind it, escaped, newest first, the day; a very long wish and one with no space are served whole; her messages for him are not wishes; a read writes nothing", async () => {
    await addHerKey();
    const long = "Un souhait inventé très long. ".repeat(40).trim();
    const unbroken = "souhaitinventésansespace".repeat(20);
    await seedWish("Un <b>souhait</b> inventé & « marqué »", "souhait", "2026-12-22T08:00:00.000Z");
    await seedWish(long, "souhait", "2026-12-22T09:00:00.000Z");
    await seedWish(unbroken, "souhait", "2026-12-22T23:30:00.000Z"); // 00:30 on the 23rd in Paris
    await seedWish("Un mot inventé pour lui, pas un souhait.", "pour Guillaume", "2026-12-22T10:00:00.000Z");
    const before = await everything();
    const res = await call(`${ME}souhaits`);
    expect([res.status, res.headers.get("cache-control"), res.headers.get("content-type")]).toEqual([200, "no-store", "text/html; charset=utf-8"]);
    const html = await res.text();
    expect(html).toContain(`</a><h1>${WORDS["wishes.title"]}</h1></div></header>`); // after « Menu »
    expect(html).toContain(`<a id="wishes" href="/cuisine/souhaits" aria-current="page"><span>${WORDS["wishes.title"]}</span><span class="unseen"> · </span><span class="todo-n">${html.match(/<li><details id="w-/g)!.length}</span></a>`); // in the panel, served with the page
    expect(html).toContain("Un &lt;b&gt;souhait&lt;/b&gt; inventé &amp; « marqué »");
    expect(html).not.toContain("<b>souhait</b>");
    expect(html).toContain(long);
    expect(html).not.toContain("pas un souhait");
    expect(html).toContain(`<span class="w-line">A made-up summary</span>`); // the short line closed, her words behind it
    expect(html.indexOf(unbroken)).toBeLessThan(html.indexOf(long)); // newest first
    expect(html.indexOf(long)).toBeLessThan(html.indexOf("Un &lt;b&gt;"));
    expect(html).toContain(`<span class="w-day">23 déc.</span>`);
    expect(html).toContain(`<span class="w-day">22 déc.</span>`);
    expect(html.replace(TOUCH_TAG, "").match(/<script[^>]*>/g)).toEqual([expect.stringMatching(/^<script src="page\/menu-[0-9a-f]+\.mjs">$/)]); // no script on this page but the touch's and « Menu »'s
    expect(await everything()).toBe(before);
    // No session: the door, as for any address of her section; the readers' pages never link to it.
    const out = await anon("/cuisine/souhaits");
    expect(out.status).not.toBe(200);
    expect(await out.text()).not.toContain("souhait inventé");
    expect(await (await anon("/")).text()).not.toContain("souhaits");
    expect((await call(`${ME}souhaits`, { method: "POST" })).status).toBe(404);
    // Her thread says how many, for the card: wishes only.
    const count = (await (await call(`${ME}api/thread`)).json<{ wishes: number }>()).wishes;
    expect(count).toBe((await herWishList(env)).length);
  });
});
