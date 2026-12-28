// The five settings, the data side (app/src/look/settings.ts, propose.ts, kept.ts; design/decisions.md's rows for (a), v2.35): `propose_look` writes a proposed look and never a kept one, refuses
// every value the settings do not hold, and her tap — keep, decline, put back — is one event, once. The tool is
// called here as the loop will call it; no model, real or stand-in, is needed to run it. Every recipe, title, photo
// and look below is made up.

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { currentLook, declineLook, keepLook, lookById, lookCards, putLookBack } from "../src/look/kept";
import { proposeLook } from "../src/look/propose";
import { CARD_STYLES, MAX_TITLE, PROPOSE_LOOK, SETTINGS, TEXT_SIZES, THEMES, checkLook, checkSetting, drawn } from "../src/look/settings";
import { rows } from "./helpers";

/** A made-up recipe of one version, in `state`, with `photos` redrawn photos; returns its id. */
async function recipe(state: "brouillon" | "publiée" | "retirée", photos = 1, kind = "plat"): Promise<string> {
  const id = newId();
  const photoIds = Array.from({ length: photos }, () => newId());
  await env.DB.batch([
    ...photoIds.map((p) => env.DB.prepare("INSERT INTO photo (id, sha256, bytes, width, height, type) VALUES (?, ?, 10, 40, 30, 'image/jpeg')").bind(p, p + p)),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')")
      .bind(id, JSON.stringify({ title: "Made-up dish", photos: photoIds.map((p) => ({ id: p, kind })) })),
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, ?2, ?3, 1, ?4)")
      .bind(id, state, state === "brouillon" ? 0 : 1, state === "brouillon" ? null : 1),
  ]);
  return id;
}
const site = async () => (await currentLook(env))?.id ?? null;
const counts = async () => (await rows<{ n: number }>("SELECT (SELECT count(*) FROM look) * 100000 + (SELECT count(*) FROM event) AS n"))[0]!.n;
const keptEvents = () => rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'look gardé' ORDER BY id");
/** A proposal that must go through — one setting, or several as an object; returns the look's id. */
async function propose(setting: string | Record<string, string | null>, value = "", turn = newId()): Promise<string> {
  const out = await proposeLook(env, typeof setting === "string" ? { [setting]: value } : setting, turn);
  if ("refused" in out) throw new Error(`refused: ${out.refused}`);
  return out.card.look;
}

describe("the settings' values", () => {
  it("are five, with four themes, three text sizes and two card styles; the tool's schema names exactly them", () => {
    expect(SETTINGS).toEqual(["theme", "title", "cover", "text_size", "card_style"]);
    expect([THEMES.length, TEXT_SIZES.length, CARD_STYLES.length, MAX_TITLE]).toEqual([4, 3, 2, 40]);
    // All five at once, each required. No field may be null: the tool's names are theme, title, cover, size, cards, each with a value for « as it is ».
    expect(PROPOSE_LOOK).toMatchObject({ name: "propose_look", strict: true, input_schema: { required: ["theme", "title", "cover", "size", "cards"], additionalProperties: false } });
    const props = PROPOSE_LOOK.input_schema.properties as Record<string, { type: string; enum?: string[] }>;
    expect(Object.keys(props)).toEqual(["theme", "title", "cover", "size", "cards"]);
    for (const p of Object.values(props)) expect(p.type).toBe("string"); // never a union type
    expect([props.theme!.enum, props.size!.enum, props.cards!.enum]).toEqual([[...THEMES, "inchange"], [...TEXT_SIZES, "inchange"], [...CARD_STYLES, "inchange"]]);
    // The engine reads « inchange » and the empty string as the kept look's value; « aucune » takes the cover away;
    // a call that leaves all five as they are is refused.
    expect(checkLook({ theme: "inchange", title: "", cover: "", size: TEXT_SIZES[1], cards: "inchange" })).toEqual({ given: { text_size: TEXT_SIZES[1] } });
    expect(checkLook({ theme: THEMES[2], title: " Made-up ", cover: "aucune", size: "inchange", cards: CARD_STYLES[1] })).toEqual({ given: { theme: THEMES[2], title: "Made-up", cover: "", card_style: CARD_STYLES[1] } });
    expect(checkLook({ theme: "inchange", title: "", cover: "", size: "inchange", cards: "inchange" })).toHaveProperty("refused");
    // « rangee » brings the row back: a value of its own, never the same as « aucune »; written otherwise, refused.
    expect(checkLook({ theme: "inchange", title: "", cover: "rangee", size: "inchange", cards: "inchange" })).toEqual({ given: { cover: "rangee" } });
    for (const cover of ["Rangee", "rangée", " rangee"]) expect(checkLook({ theme: "inchange", title: "", cover, size: "inchange", cards: "inchange" })).toHaveProperty("refused");
    expect(checkLook({ theme: "inchange", title: "", cover: "", size: "made-up", cards: "inchange" })).toHaveProperty("refused");
  });

  it("the five at once: the given ones checked, null left out; one wrong value, an unknown setting or nothing given refuses the whole call", () => {
    const cover = newId();
    expect(checkLook({ theme: THEMES[3], title: null, cover: null, text_size: TEXT_SIZES[1], card_style: null })).toEqual({ given: { theme: THEMES[3], text_size: TEXT_SIZES[1] } });
    expect(checkLook({ theme: THEMES[1], title: " Made-up ", cover, text_size: TEXT_SIZES[2], card_style: CARD_STYLES[1] }))
      .toEqual({ given: { theme: THEMES[1], title: "Made-up", cover, text_size: TEXT_SIZES[2], card_style: CARD_STYLES[1] } });
    for (const bad of [{}, { theme: null, title: null, cover: null, text_size: null, card_style: null }, { theme: THEMES[1], text_size: "petit" }, { theme: THEMES[1], font: "x" }, { setting: "theme", value: THEMES[1] }, { title: 3 }]) {
      expect(checkLook(bad)).toHaveProperty("refused");
    }
  });

  it("every listed value passes; any other value, setting or type is refused", () => {
    for (const [setting, list] of [["theme", THEMES], ["text_size", TEXT_SIZES], ["card_style", CARD_STYLES]] as const) {
      for (const value of list) expect(checkSetting(setting, value)).toEqual({ setting, value });
      for (const value of ["", "made-up", list[0]!.toUpperCase(), ` ${list[0]}`]) expect(checkSetting(setting, value)).toHaveProperty("refused");
    }
    expect(checkSetting("theme", TEXT_SIZES[1])).toHaveProperty("refused"); // a value of another setting
    for (const [setting, value] of [["font", "x"], [null, "x"], ["theme", null], ["theme", 3], ["title", ["x"]], ["cover", "not-an-id"], ["cover", "AB".repeat(16)]]) {
      expect(checkSetting(setting, value)).toHaveProperty("refused");
    }
  });

  it("a title: forty characters pass and forty-one are refused, counted as she reads them; markup or a line break is refused", () => {
    const forty = "é".repeat(39) + "🍲"; // forty characters, more than forty UTF-16 units
    expect(checkSetting("title", forty)).toEqual({ setting: "title", value: forty });
    expect(checkSetting("title", `${forty}a`)).toHaveProperty("refused");
    expect(checkSetting("title", "  La cuisine   de  made-up  ")).toEqual({ setting: "title", value: "La cuisine de made-up" });
    for (const bad of ["", "   ", "<b>Made-up</b>", "Made-up <script>", "a > b", "one\ntwo", "tab\there"]) {
      expect(checkSetting("title", bad)).toHaveProperty("refused");
    }
    for (const plain of ["L'atelier d'une made-up – « chez elle »", "Made-up & made-up"]) expect(checkSetting("title", plain)).toEqual({ setting: "title", value: plain });
  });

  it("a look is drawn from checked values only: null and anything unknown is the look as built", () => {
    const built = { theme: THEMES[0], textSize: TEXT_SIZES[0], cardStyle: CARD_STYLES[0], title: null, coverRecipeId: null, variant: null };
    expect(drawn(null)).toEqual(built);
    const row = { id: newId(), theme: "made-up", title: "<i>x</i>", cover_recipe_id: "nope", text_size: null, card_style: "made-up", variant: null, home: null, proposed_by: "lui", wish_id: null, at: "" };
    expect(drawn(row)).toEqual(built);
    const cover = newId();
    expect(drawn({ ...row, theme: THEMES[2], title: "Made-up title", cover_recipe_id: cover, text_size: TEXT_SIZES[2], card_style: CARD_STYLES[1], variant: "essai" }))
      .toEqual({ theme: THEMES[2], textSize: TEXT_SIZES[2], cardStyle: CARD_STYLES[1], title: "Made-up title", coverRecipeId: cover, variant: "essai" });
  });
});

describe("propose_look", () => {
  it("a tool never approves: a proposal writes one look row, by her, and its card — and the site's look is unchanged", async () => {
    const before = await site();
    const turn = newId();
    const out = await proposeLook(env, { theme: THEMES[1], title: null, cover: null, text_size: null, card_style: null }, turn);
    if ("refused" in out) throw new Error(out.refused);
    expect(out.card).toEqual({ look: out.card.look, given: { theme: THEMES[1] }, preview: `/?apercu=${out.card.look}` });
    expect(await lookById(env, out.card.look)).toMatchObject({ theme: THEMES[1], proposed_by: "elle", wish_id: null });
    expect(await site()).toBe(before);
    expect(await rows("SELECT 1 FROM event WHERE kind = 'look gardé' AND json_extract(data, '$.look') = ?", out.card.look)).toEqual([]);
    expect(await lookCards(env, [turn])).toEqual([{ ...out.card, turnId: turn, state: "ouverte" }]);
  });

  it("changes one setting and keeps the others of the site's look, its variant included", async () => {
    const base = newId();
    await env.DB.prepare("INSERT INTO look (id, theme, title, text_size, variant, proposed_by) VALUES (?, ?, 'Made-up title', ?, 'essai', 'agent')")
      .bind(base, THEMES[3], TEXT_SIZES[1]).run();
    expect(await keepLook(env, base)).toBe("done");
    const next = await lookById(env, await propose("card_style", CARD_STYLES[1]));
    expect(next).toMatchObject({ theme: THEMES[3], title: "Made-up title", text_size: TEXT_SIZES[1], card_style: CARD_STYLES[1], variant: "essai", cover_recipe_id: null, proposed_by: "elle" });
    expect(await lookById(env, base)).toMatchObject({ card_style: null }); // the kept row is never rewritten
    expect(await site()).toBe(base);
  });

  it("refuses, and writes nothing: a value not listed, a long or marked-up title, a cover that is not a published recipe of hers with a photo", async () => {
    const before = await counts();
    const refused: Record<string, unknown>[] = [
      { theme: "made-up" }, { text_size: "petit" }, { card_style: "" }, { title: "x".repeat(41) }, { title: "<img src=x>" }, { "made-up": "x" }, {},
      { theme: null, title: null, cover: null, text_size: null, card_style: null },
      { theme: THEMES[1], text_size: "petit" }, // one wrong value refuses the right one beside it
      { cover: await recipe("brouillon") }, { cover: await recipe("retirée") }, { cover: await recipe("publiée", 0) },
      { cover: await recipe("publiée", 2, "recette papier") }, // a paper page is never the cover
      { cover: newId() }, { cover: "1" }, { theme: THEMES[2], cover: newId() },
    ];
    const after = await counts(); // the made-up recipes write no look and no event
    expect(after).toBe(before);
    for (const input of refused) expect(await proposeLook(env, input, newId())).toHaveProperty("refused");
    expect(await counts()).toBe(before);
  });

  it("a cover is a published recipe of hers, named by the recipe; a title is stored as checked", async () => {
    const dish = await recipe("publiée", 2);
    expect(await lookById(env, await propose("cover", dish))).toMatchObject({ cover_recipe_id: dish });
    expect(await lookById(env, await propose("title", "  Made-up   kitchen "))).toMatchObject({ title: "Made-up kitchen" });
  });

  it("the same call twice in a turn, or twice at once, is one look and one card", async () => {
    const turn = newId();
    const before = await counts();
    const [a, b] = await Promise.all([propose("text_size", TEXT_SIZES[2], turn), propose("text_size", TEXT_SIZES[2], turn)]);
    expect(await propose("text_size", TEXT_SIZES[2], turn)).toBe(a);
    expect(b).toBe(a);
    expect(await counts()).toBe(before + 100001);
    expect(await propose("text_size", TEXT_SIZES[1], turn)).not.toBe(a); // another value, another look
    expect((await lookCards(env, [turn])).map((c) => [c.given.text_size, c.state])).toEqual([[TEXT_SIZES[2], "remplacée"], [TEXT_SIZES[1], "ouverte"]]);
  });

  it("« plus gros », then « et en rouge » before any tap: the second card shows both, on the kept look — the first is never lost (v2.47)", async () => {
    // The look she has kept: a made-up title, the rest named as built (whatever an earlier test left kept).
    const kept = await propose({ title: "Made-up kept title", theme: THEMES[0], text_size: TEXT_SIZES[0], card_style: CARD_STYLES[0] });
    await keepLook(env, kept);
    const [first, second] = [newId(), newId()];
    const bigger = await propose({ theme: null, title: null, cover: null, text_size: TEXT_SIZES[1], card_style: null }, "", first);
    expect(await lookById(env, bigger)).toMatchObject({ title: "Made-up kept title", text_size: TEXT_SIZES[1], theme: THEMES[0] });
    // The chat, which has her thread, sends together what she asked together.
    const both = await propose({ theme: THEMES[3], title: null, cover: null, text_size: TEXT_SIZES[1], card_style: null }, "", second);
    expect(await lookById(env, both)).toMatchObject({ title: "Made-up kept title", text_size: TEXT_SIZES[1], theme: THEMES[3], card_style: CARD_STYLES[0] });
    expect(await site()).toBe(kept);
    // The newer proposal folds the open one: one card open, and a late tap on the folded one does nothing.
    expect((await lookCards(env, [first, second])).map((c) => [c.look, c.state])).toEqual([[bigger, "remplacée"], [both, "ouverte"]]);
    const n = await counts();
    expect([await keepLook(env, bigger), await declineLook(env, bigger)]).toEqual(["closed", "closed"]);
    expect([await counts(), await site()]).toEqual([n, kept]);
    expect(await keepLook(env, both)).toBe("done");
    expect(drawn(await currentLook(env))).toMatchObject({ title: "Made-up kept title", textSize: TEXT_SIZES[1], theme: THEMES[3] });
    // A look she kept is never folded by a later proposal: its card stays « gardée », and it can be kept again after a put back.
    await propose("card_style", CARD_STYLES[1]);
    expect((await lookCards(env, [second]))[0]!.state).toBe("gardée");
  });
});

describe("her tap", () => {
  it("« Je garde » is one event: the site's look from then; a second tap, or two at once, writes nothing more", async () => {
    const turn = newId();
    const look = await propose("theme", THEMES[2], turn);
    const before = (await keptEvents()).length;
    expect((await Promise.all([keepLook(env, look), keepLook(env, look)])).sort()).toEqual(["already", "done"]);
    expect(await keepLook(env, look)).toBe("already");
    const events = await keptEvents();
    expect(events).toHaveLength(before + 1);
    expect({ who: events.at(-1)!.who, data: JSON.parse(events.at(-1)!.data) }).toEqual({ who: "elle", data: { look } });
    expect(await site()).toBe(look);
    expect((await lookCards(env, [turn]))[0]!.state).toBe("gardée");
    expect(await rows("SELECT count(*) AS n FROM look WHERE id = ?", look)).toEqual([{ n: 1 }]);
  });

  it("a look that does not exist is kept by no tap; nothing is written", async () => {
    const before = await counts();
    const was = await site();
    for (const id of [newId(), "made-up", ""]) expect(await keepLook(env, id)).toBe("unknown");
    expect(await declineLook(env, newId())).toBe("unknown");
    expect(await lookById(env, "made-up")).toBeNull();
    expect([await counts(), await site()]).toEqual([before, was]);
  });

  it("« Non merci » writes its tap and nothing else, once; the look declined cannot be kept afterwards", async () => {
    const turn = newId();
    const was = await site();
    const look = await propose("card_style", CARD_STYLES[1], turn);
    const before = await counts();
    expect((await Promise.all([declineLook(env, look), declineLook(env, look)])).sort()).toEqual(["already", "done"]);
    expect(await counts()).toBe(before + 1);
    expect(await rows("SELECT who, data FROM event WHERE kind = 'tap' AND json_extract(data, '$.look') = ?", look))
      .toEqual([{ who: "elle", data: JSON.stringify({ tap: "nothanks", look }) }]);
    expect(await keepLook(env, look)).toBe("closed");
    expect([await counts(), await site()]).toEqual([before + 1, was]);
    expect((await lookCards(env, [turn]))[0]!.state).toBe("refusée");
    // And a look she kept is not declined after.
    const kept = await propose("theme", THEMES[1]);
    await keepLook(env, kept);
    expect(await declineLook(env, kept)).toBe("closed");
    expect(await site()).toBe(kept);
  });

  it("keep B, A put back, keep B again: the site shows B, A, B — read after each", async () => {
    const [first, second] = [newId(), newId()];
    // The two cards of the chat say what became of each: only the look he put back reads so.
    const states = async () => (await lookCards(env, [first, second])).map((c) => c.state);
    const a = await propose("theme", THEMES[1], first);
    await keepLook(env, a);
    const b = await propose("theme", THEMES[3], second);
    expect(await keepLook(env, b)).toBe("done");
    expect((await currentLook(env))!.theme).toBe(THEMES[3]);
    expect(await states()).toEqual(["gardée", "gardée"]);
    expect(await putLookBack(env, b, a, "lui")).toBe("done");
    expect((await currentLook(env))!.theme).toBe(THEMES[1]);
    expect(await states()).toEqual(["gardée", "annulée"]);
    expect(await keepLook(env, b)).toBe("done");
    expect(await site()).toBe(b);
    expect(drawn(await currentLook(env)).theme).toBe(THEMES[3]);
    expect(await states()).toEqual(["gardée", "gardée"]); // kept again since: the newest of the two decides
    expect(await putLookBack(env, b, a, "elle")).toBe("done");
    expect(await states()).toEqual(["gardée", "gardée"]); // not his button: « Guillaume t'en parlera » would be untrue
  });

  it("a put back is one more event naming the look and the one it undoes; null is the look as built; twice is once", async () => {
    const look = await propose("text_size", TEXT_SIZES[1]);
    await keepLook(env, look);
    const looks = await rows("SELECT * FROM look ORDER BY id");
    const before = (await keptEvents()).length;
    expect((await Promise.all([putLookBack(env, look, null, "lui"), putLookBack(env, look, null, "lui")])).sort()).toEqual(["already", "done"]);
    expect(await currentLook(env)).toBeNull();
    const events = await keptEvents();
    expect(events).toHaveLength(before + 1);
    expect({ who: events.at(-1)!.who, data: JSON.parse(events.at(-1)!.data) }).toEqual({ who: "lui", data: { look: null, undoes: look } });
    expect(await rows("SELECT * FROM look ORDER BY id")).toEqual(looks); // no row changes
    // Not the site's look any more, a look that does not exist, a look onto itself: nothing written.
    const other = await propose("theme", THEMES[2]);
    await keepLook(env, other);
    const n = await counts();
    expect(await putLookBack(env, look, null, "lui")).toBe("closed");
    expect(await putLookBack(env, other, newId(), "elle")).toBe("closed");
    expect(await putLookBack(env, other, other, "elle")).toBe("unknown");
    expect([await counts(), await site()]).toEqual([n, other]);
  });

  it("the write fails: no kept look, the site's look unchanged, the card still open", async () => {
    const turn = newId();
    const was = await site();
    const look = await propose("theme", THEMES[2], turn);
    const before = await counts();
    const broken = { ...env, DB: { prepare: () => { throw new Error("made-up failure"); } } } as unknown as Env;
    await expect(keepLook(broken, look)).rejects.toThrow("made-up failure");
    expect([await counts(), await site()]).toEqual([before, was]);
    expect((await lookCards(env, [turn]))[0]!.state).toBe("ouverte");
  });

  it("the tables refuse a rewrite or a delete of a look, whoever asks", async () => {
    const look = await propose("theme", THEMES[1]);
    await expect(env.DB.prepare("UPDATE look SET theme = 'made-up' WHERE id = ?").bind(look).run()).rejects.toThrow(/append_only/);
    await expect(env.DB.prepare("DELETE FROM look WHERE id = ?").bind(look).run()).rejects.toThrow(/no_delete/);
  });
});
