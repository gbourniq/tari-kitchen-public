// He is told by a message, from live only (design/decisions.md, v2.87): the five causes, each once a
// Paris day, one message an hour over all. Nothing sent where
// the setting is not; a send that fails writes one event and breaks nothing. And the day's limit, dated: a raise on
// the two UTC days named, the ordinary amount before and after, and never on a copy that names none. All made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { capMicro } from "../src/cap";
import { MESSAGES, NOT_TOLD, TOLD, messageForHim, said, tellHim, textOf, tookBack } from "../src/him";
import { esc } from "../src/telegram";
import { rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";

afterEach(() => unstubTelegram());

const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
const alerte = (data: object, at: Date, turn: string | null = null) =>
  env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify(data), at.toISOString()).run();
const told = () => rows<{ cause: string; day: string }>("SELECT json_extract(data, '$.cause') AS cause, json_extract(data, '$.day') AS day FROM event WHERE kind = 'prévenu' ORDER BY id");
const sentTexts = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);

describe("the day's limit, dated (M3)", () => {
  const liveSettings = { DAILY_CAP_MICRO: 4_000_000, DAILY_CAP_RAISED_MICRO: 8_000_000, DAILY_CAP_RAISED_FROM: "2026-03-10", DAILY_CAP_RAISED_TO: "2026-03-11" };
  it("$4 on the 9th, $8 on the 10th and the 11th, $4 again on the 12th — by the UTC day, from its first second to its last", () => {
    const on = (iso: string) => capMicro(liveSettings, new Date(iso));
    expect([on("2026-03-09T12:00:00Z"), on("2026-03-09T23:59:59.999Z")]).toEqual([4_000_000, 4_000_000]);
    expect([on("2026-03-10T00:00:00Z"), on("2026-03-10T20:00:00Z"), on("2026-03-11T00:00:00Z"), on("2026-03-11T23:59:59.999Z")]).toEqual([8_000_000, 8_000_000, 8_000_000, 8_000_000]);
    expect([on("2026-03-12T00:00:00Z"), on("2026-03-12T12:00:00Z"), on("2027-03-10T12:00:00Z")]).toEqual([4_000_000, 4_000_000, 4_000_000]);
  });
  it("a copy that names no raise is never raised — the test copy; and a raise that is not one (smaller, or with a day that is not a day) changes nothing", () => {
    const within = new Date("2026-03-10T12:00:00Z");
    expect(capMicro({ DAILY_CAP_MICRO: 8_000_000 }, within)).toBe(8_000_000);
    expect(capMicro({ ...liveSettings, DAILY_CAP_RAISED_MICRO: 1_000_000 }, within)).toBe(4_000_000);
    expect(capMicro({ ...liveSettings, DAILY_CAP_RAISED_FROM: "10 March" }, within)).toBe(4_000_000);
    expect(capMicro({ ...liveSettings, DAILY_CAP_RAISED_TO: undefined }, within)).toBe(4_000_000);
    for (const day of ["2026-02-01", "2026-03-09", "2026-01-01", "2026-01-02"]) expect(capMicro(env, new Date(`${day}T12:00:00Z`)), day).toBe(Number(env.DAILY_CAP_MICRO)); // this run's own settings: never raised
  });
});

describe("he is told by a message (M4)", () => {
  // Each case its own made-up day, far apart, so that one case's messages are never another's hour.
  const at = (day: string, time = "20:14:00") => new Date(`${day}T${time}Z`);

  it("nothing where the setting is not, or the bot: the test copy never sends, whatever happened", async () => {
    const now = at("2031-01-10");
    await alerte({ cause: "plafond du jour", passing: false }, now, "made-up-turn");
    const tg = stubTelegram();
    expect(env.TELL_HIM).not.toBe("oui"); // this run's own settings: off
    expect(await tellHim(withBot({ TARI_ENV: "test" }), now)).toBe("nothing");
    expect(await tellHim(withBot({ TARI_ENV: "live", TELL_HIM: "non" }), now)).toBe("nothing");
    expect(await tellHim({ ...env, TELL_HIM: "oui", TELEGRAM_BOT_TOKEN: undefined } as Env, now)).toBe("nothing"); // no bot
    expect(tg.calls).toHaveLength(0);
    expect((await told()).filter((t) => t.day === "2031-01-10")).toEqual([]);
  });

  it("the causes that stop her, each with its fixed words — the head, what she sees and what to do, the Paris time — and nothing of hers", async () => {
    const causes: [string, object, string | null][] = [
      ["cap", { cause: "plafond du jour", passing: false }, "made-up-turn-1"], ["cut", { cause: "cut", passing: true }, "made-up-turn-2"],
      ["failed", { cause: "refusal", passing: false }, "made-up-turn-3"], ["door", { cause: "porte fermée" }, null], ["tap", { cause: "tap échoué", tap: "publish", status: 500 }, null],
      ["signin", { cause: "nouvelle connexion", session: "made-up-session", ua: "made-up" }, null],
      ["message", { cause: "message refusé", status: 400, length: 20_001 }, null], ["photo", { cause: "photo refusée", status: 413, type: "image/jpeg", bytes: 9 }, null], ["nokey", { cause: "clé absente", message: "made-up-message-id" }, null],
      ["failed", { cause: "clé absente", passing: false }, "made-up-turn-4"], // a turn that ran without the key is an answer that failed, as before
    ];
    for (const [i, [cause, data, turn]] of causes.entries()) {
      const now = at(`2031-02-${String(10 + i).padStart(2, "0")}`); // a day each: one an hour is another test's
      await alerte({ ...data, title: "Un titre inventé à elle", message: "made-up words of hers" }, now, turn);
      const tg = stubTelegram();
      expect(await tellHim(live(), now), cause).toBe("sent");
      const [what, then] = MESSAGES[cause]!;
      expect(sentTexts(tg), cause).toEqual([`<b>Chef Tari (live): ${esc(what)}</b>\n${esc(then)}\n21:14 in Paris`]);
      expect(textOf(cause, now)).toContain(`Chef Tari (live): `);
      expect(textOf(cause, now).endsWith("\n21:14 in Paris")).toBe(true); // 20:14 UTC, in winter
      expect(textOf(cause, now)).not.toMatch(/inventé|made-up/);
    }
    expect([textOf("forhim", at("2031-07-01"), true), textOf("forhim", at("2031-07-01"))].map((t) => t.split("\n")[1]!.split(" Nothing")[0])).toEqual([TOLD, NOT_TOLD]); // not known to have been told: said so
    expect(textOf("cap", at("2031-07-01"))).toMatch(/\n22:14 in Paris$/); // summer time
    // Any other alerte is not one of them: nothing.
    const quiet = at("2031-03-01");
    await alerte({ cause: "made-up cause", status: 400 }, quiet);
    const tg = stubTelegram();
    expect(await tellHim(live(), quiet)).toBe("nothing");
    expect(tg.calls).toHaveLength(0);
  });

  it("once a Paris day for a cause, and one message an hour over all causes — the second cause waits for its hour, and is told then", async () => {
    const first = at("2031-04-10", "09:00:00");
    await alerte({ cause: "cut", passing: true }, first, "made-up-turn-a");
    const tg = stubTelegram();
    expect(await tellHim(live(), first)).toBe("sent");
    // The same cause again that day, and another cause ten minutes on: nothing more within the hour.
    const soon = at("2031-04-10", "09:10:00");
    await alerte({ cause: "cut", passing: true }, soon, "made-up-turn-b");
    await alerte({ cause: "tap échoué", tap: "publish", status: 500 }, soon);
    expect(await tellHim(live(), soon)).toBe("nothing");
    expect(await tellHim(live(), at("2031-04-10", "09:59:00"))).toBe("nothing");
    expect(sentTexts(tg)).toHaveLength(1);
    // The hour over: the other cause goes; the first is not told twice that day.
    expect(await tellHim(live(), at("2031-04-10", "10:01:00"))).toBe("sent");
    expect(await tellHim(live(), at("2031-04-10", "12:00:00"))).toBe("nothing");
    expect(sentTexts(tg)).toHaveLength(2);
    expect((await told()).filter((t) => t.day === "2031-04-10")).toEqual([{ cause: "cut", day: "2031-04-10" }, { cause: "tap", day: "2031-04-10" }]);
    // The day is Paris's: 23:30 UTC is already the 11th there, and a cut that evening is told again.
    const late = at("2031-04-10", "23:30:00");
    await alerte({ cause: "cut", passing: true }, late, "made-up-turn-c");
    expect(await tellHim(live(), late)).toBe("sent");
    expect((await told()).at(-1)).toEqual({ cause: "cut", day: "2031-04-11" });
  });

  it("the two causes that wait for him (v2.93): a message she left for him, a wish about her site — read from what note_wish writes, each with its own words, nothing of hers; told again when she leaves something newer; the test copy sends none", async () => {
    const noted = (kind: string, at: Date) => alerte({ cause: kind, wish: "made-up-wish-id", summary: "un résumé inventé à elle" }, at, "made-up-turn");
    const ten = at("2031-06-10", "08:00:00"); // 10:00 in Paris, in summer
    const tg = stubTelegram();
    // Three wishes within the hour: one message; then one more after the hour, carrying the rest.
    await noted("souhait", ten);
    expect(await tellHim(withBot({ TARI_ENV: "test" }), ten)).toBe("nothing"); // the test copy: nothing, whatever she noted
    expect(tg.calls).toHaveLength(0);
    expect(await tellHim(live(), new Date(ten.getTime() + 60_000))).toBe("sent");
    expect(sentTexts(tg)).toEqual([`<b>Chef Tari (live): she asked for a change to her site</b>\nIt is noted in « Mes souhaits », where she can see it. Nothing else happens by itself: ask Claude to read you what she asked today.\n10:01 in Paris`]);
    await noted("souhait", new Date(ten.getTime() + 10 * 60_000));
    await noted("souhait", new Date(ten.getTime() + 20 * 60_000));
    expect(await tellHim(live(), new Date(ten.getTime() + 30 * 60_000))).toBe("nothing");
    expect(await tellHim(live(), new Date(ten.getTime() + 62 * 60_000))).toBe("sent"); // one more, for the two left since
    expect(await tellHim(live(), new Date(ten.getTime() + 3 * 3_600_000))).toBe("nothing"); // nothing newer: nothing more
    expect(sentTexts(tg)).toHaveLength(2);
    // 20:00 the same day: something newer — told again.
    const twenty = new Date(ten.getTime() + 10 * 3_600_000);
    await noted("souhait", twenty);
    expect(await tellHim(live(), twenty)).toBe("sent");
    expect(sentTexts(tg)).toHaveLength(3);
    // A message for him is not silenced by a wish: it goes once the hour has passed — both, an hour apart.
    await noted("pour Guillaume", new Date(twenty.getTime() + 5 * 60_000));
    expect(await tellHim(live(), new Date(twenty.getTime() + 6 * 60_000))).toBe("nothing");
    expect(await tellHim(live(), new Date(twenty.getTime() + 61 * 60_000))).toBe("sent");
    expect(sentTexts(tg).at(-1)).toBe(`<b>Chef Tari (live): she left a message for you</b>\nShe may not know it is noted: her answer had not arrived when this was sent. Nothing else happens by itself: ask Claude to read you what she left today.\n21:01 in Paris`);
    for (const text of sentTexts(tg)) expect(text).not.toMatch(/inventé|made-up/);
    // Midnight in Paris changes nothing for these two: nothing newer the next day, nothing told; something newer, told.
    const nextDay = new Date(ten.getTime() + 24 * 3_600_000);
    expect(await tellHim(live(), nextDay)).toBe("nothing");
    await noted("pour Guillaume", nextDay);
    expect(await tellHim(live(), new Date(nextDay.getTime() + 60_000))).toBe("sent");
    // Another alerte that merely shares the word — not note_wish's — is not one of them.
    const other = at("2031-06-20");
    await alerte({ cause: "souhait repris", wish: "made-up-wish-id", summary: "x" }, other);
    await alerte({ cause: "souhait en attente", wish: "made-up-wish-id", summary: "x" }, other);
    expect(await tellHim(live(), other)).toBe("nothing");
  });

  it("the message she left for him quotes her — that cause alone (v2.95): escaped, cut at 200 on a whole character, line breaks made spaces; the newest, and how many came before; a marker planted in everything she said is in no other cause's text, in no log, and nothing leaves the test copy", async () => {
    const MARK = "zzmarqueurzz";
    const left = (words: string, when: Date) => env.DB.batch([
      env.DB.prepare("INSERT INTO wish (id, kind, text, summary, at) VALUES (?, 'pour Guillaume', ?, ?, ?)").bind(crypto.randomUUID().replace(/-/g, ""), words, `résumé ${MARK}`, when.toISOString()),
      env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', 'made-up-turn', ?, ?)").bind(JSON.stringify({ cause: "pour Guillaume", wish: "made-up-wish-id", summary: `résumé ${MARK}` }), when.toISOString()),
    ]);
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
    // What Telegram would read as formatting or a link, a line break, an astral character: plain text, nothing broken.
    const t0 = at("2032-01-10", "09:00:00");
    const tricky = `${MARK} <b>gras</b> & <a href="https://exemple.invalid/x">lien</a> *étoiles* _souligné_ [crochets](parenthèses)\ndeuxième ligne \u{1F370} "guillemets"`;
    await left(tricky, t0);
    const tg = stubTelegram();
    expect(await tellHim(withBot({ TARI_ENV: "test" }), t0)).toBe("nothing");
    expect(tg.calls).toHaveLength(0);
    expect(await tellHim(live(), t0)).toBe("sent");
    expect(sentTexts(tg)).toEqual([[
      "<b>Chef Tari (live): she left a message for you</b>",
      `She said: « ${MARK} &lt;b&gt;gras&lt;/b&gt; &amp; &lt;a href=&quot;https://exemple.invalid/x&quot;&gt;lien&lt;/a&gt; *étoiles* _souligné_ [crochets](parenthèses) deuxième ligne \u{1F370} &quot;guillemets&quot; »`,
      "She may not know it is noted: her answer had not arrived when this was sent.", // no answer that ended well stands behind this made-up one
      "10:00 in Paris",
    ].join("\n")]);
    expect(sentTexts(tg)[0]).not.toMatch(/<a |<b>g|\n.*\n.*\n.*\n.*\n/); // no tag of hers; four lines, no fifth
    expect(tg.calls.at(-1)!.json!.parse_mode).toBe("HTML");
    // Cut at 200, never through a character: a long message ending on an astral character at the cut.
    const long = `${MARK} ${"a".repeat(185)}\u{1F370}\u{1F370}\u{1F370} and more made-up words after the cut`; // the cut falls between a character's two halves
    expect(said(long)).toBe(`${MARK} ${"a".repeat(185)}…`); // 198 whole characters and « … »: the half left at the cut is let go
    expect(said(`${MARK} ${"a".repeat(184)}\u{1F370}\u{1F370} and more`)).toBe(`${MARK} ${"a".repeat(184)}\u{1F370}…`); // a whole one just before the cut is kept
    expect(/[\uD800-\uDBFF]…$/.test(said(long))).toBe(false);
    expect(said("made-up\n\nshort  words")).toBe("made-up short words");
    expect(said("x".repeat(200))).toHaveLength(200);
    expect(said("x".repeat(201))).toBe(`${"x".repeat(199)}…`);
    // Six digits in a row may be her code (made up here): hidden, however she spaces them, and before the cut.
    const code = String(9 * 53_087), spaced = (by: string) => [...code].join(by);
    for (const typed of [code, spaced(" "), spaced("."), spaced("-"), spaced("\u00a0"), spaced("\n"), `${code.slice(0, 3)} ${code.slice(3)}`, `${code.slice(0, 2)}-${code.slice(2, 4)}-${code.slice(4)}`]) {
      expect(said(typed), typed).toBe("······");
      for (const text of [messageForHim(`mon code ${typed} ne marche pas`, 0, t0, true), tookBack(`mon code ${typed} ne marche pas`, t0)]) expect(text, typed).toContain("« mon code ······ ne marche pas »");
    }
    // Nothing between the six: hidden beside another number too.
    expect(said(`mon code ${code} 2 fois`)).toBe("mon code ······ 2 fois");
    expect(said(`${code} ${code}`)).toBe("······ ······");
    expect(said(`essai 2 ${code}, puis 06 12 34 56 78`)).toBe("essai 2 ······, puis 06 12 34 56 78");
    // A quantity: six digits with something between them and a unit after them go through whole; six unbroken ones never.
    for (const unit of ["g", "kg", "mg", "ml", "cl", "dl", "l", "min", "minutes", "h", "euros", "degrés", "°", "€", "KG"]) for (const gap of [" ", ""]) {
      expect(said(`mets 250-300${gap}${unit}, puis rien`), unit).toBe(`mets 250-300${gap}${unit}, puis rien`);
      expect(said(`mets ${code}${gap}${unit}, puis rien`), unit).toBe(`mets ······${gap}${unit}, puis rien`);
    }
    for (const whole of ["250-300 g", "180-200 degrés", "100 000 euros"]) expect(said(whole)).toBe(whole);
    for (const after of ["généré", "le matin", "l'autre jour", "l’autre jour", "hier", "minuscule"]) expect(said(`12 34 56 ${after}`), after).toMatch(/^······ /);
    // Not six, or part of a longer run: a telephone number she leaves for him reaches him whole, quantities too.
    for (const kept of ["06 12 34 56 78", "0612345678", "06.12.34.56.78", "+33 6 12 34 56 78", "1000 1500", `${code}1`, "200 g 150 g"]) expect(said(`appelle au ${kept} demain`), kept).toBe(`appelle au ${kept} demain`);
    expect(said("12345 et 6")).toBe("12345 et 6"); // five, then one more after a word
    for (const before of [194, 195, 196, 199]) expect(said(`${"x".repeat(before)} ${code} et la suite`), String(before)).not.toMatch(/\d/); // astride the 200th
    expect(said(`${"x".repeat(192)} ${code}`)).toBe(`${"x".repeat(192)} ······`);
    // Near the word « code »: whatever signs stand between the digits, and whatever number they touch.
    const pairs = [code.slice(0, 2), code.slice(2, 4), code.slice(4)];
    for (const by of ["/", ", ", " - ", " / ", " : ", "_", " "]) for (const around of [(c: string) => `mon code ${c} ne marche pas`, (c: string) => `il refuse ${c}, mon code`, (c: string) => `Codes : ${c}`]) {
      const typed = around(pairs.join(by));
      expect(said(typed), typed).toBe(around("······"));
    }
    expect(said(`mon code ${pairs.join(" ")} 2 fois`)).toBe("mon code ······ fois");
    expect(said(`le code à 19:30 ${pairs.join(" ")} rien`)).toBe("le code à ······ rien");
    expect(said(`le code, ${pairs.join(" ")} g`)).toBe("le code, ······ g"); // a unit saves nothing there
    // …and only near it: twenty characters, the word itself, six digits.
    for (const whole of [`${pairs.join("/")} sur l'étiquette`, `ce code est écrit tout en bas du paquet ${pairs.join("/")}`, `je décode ${pairs.join("/")}`, "le code du 24/12", "le code 1, 2, 3",
      "le code ne marche pas, 06 12 34 56 78", "le code : 0612345678", "le code +33 6 12 34 56 78"]) expect(said(whole), whole).toBe(whole);
    // Three since he was last told: the newest quoted, and « 2 earlier »; then one alone, and « 1 earlier » worded for one.
    const t1 = new Date(t0.getTime() + 2 * 3_600_000);
    await left(`${MARK} le premier des trois`, t1);
    await left(`${MARK} le deuxième des trois`, new Date(t1.getTime() + 60_000));
    await left(`${MARK} le troisième, le plus récent`, new Date(t1.getTime() + 120_000));
    expect(await tellHim(live(), new Date(t1.getTime() + 180_000))).toBe("sent");
    expect(sentTexts(tg).at(-1)!.split("\n").slice(1, 3)).toEqual([`She said: « ${MARK} le troisième, le plus récent »`, "And 2 earlier since you were last told: ask Claude to read them to you."]);
    const t2 = new Date(t1.getTime() + 3 * 3_600_000);
    await left(`${MARK} un`, t2);
    await left(`${MARK} deux`, new Date(t2.getTime() + 60_000));
    expect(await tellHim(live(), new Date(t2.getTime() + 120_000))).toBe("sent");
    expect(sentTexts(tg).at(-1)!.split("\n").slice(1, 3)).toEqual([`She said: « ${MARK} deux »`, "And 1 earlier since you were last told: ask Claude to read it to you."]);
    // ONLY that cause quotes: the six others, on a day when everything she said and every alerte's own data holds the marker.
    const others: [string, object, string | null][] = [
      ["wish", { cause: "souhait", wish: "made-up-wish-id", summary: MARK }, "made-up-turn"], ["cap", { cause: "plafond du jour", passing: false, note: MARK }, "made-up-turn"],
      ["cut", { cause: "cut", passing: true, note: MARK }, "made-up-turn"], ["failed", { cause: "refusal", passing: false, note: MARK }, "made-up-turn"],
      ["door", { cause: "porte fermée", note: MARK }, null], ["tap", { cause: "tap échoué", tap: "publish", status: 500, note: MARK }, null],
    ];
    for (const [i, [cause, data, turn]] of others.entries()) {
      const when = at(`2032-02-${String(10 + i).padStart(2, "0")}`);
      await env.DB.prepare("INSERT INTO wish (id, kind, text, summary, at) VALUES (?, 'souhait', ?, ?, ?)").bind(crypto.randomUUID().replace(/-/g, ""), `${MARK} un souhait inventé`, MARK, when.toISOString()).run();
      await alerte(data, when, turn);
      expect(await tellHim(live(), when), cause).toBe("sent");
      expect(sentTexts(tg).at(-1), cause).toBe(textOf(cause, when));
      expect(sentTexts(tg).at(-1), cause).not.toContain(MARK);
    }
    // A send that fails is swallowed as before — one event, which holds none of her words — and nothing of hers is logged.
    unstubTelegram();
    const t3 = at("2032-03-10");
    await left(`${MARK} un message dont l'envoi échoue`, t3);
    stubTelegram({ sendMessage: ["network", "network", "network", "network", "network", "network"] });
    expect(await tellHim(live(), t3)).toBe("failed");
    expect(JSON.stringify(await rows("SELECT data FROM event WHERE kind IN ('prévenu', 'prévenu échoué')"))).not.toContain(MARK);
    expect(logged.join("\n")).not.toContain(MARK);
    spy.mockRestore();
  });

  it("each of the two after an answer that ended well, one that failed, one still running (v2.201, 6): a wish's words are the same three times and quote nothing of hers; a message for him says she was told only when her answer ended well with the site's own line", async () => {
    const MARK = "zzmarqueursouhaitzz";
    /** A made-up answer: its status, and the chat's line it wrote, if any. */
    const answer = async (status: string, line: string | null, when: Date) => {
      const id = crypto.randomUUID().replace(/-/g, "");
      await env.DB.batch([
        env.DB.prepare("INSERT INTO turn (id, status, started_at, at) VALUES (?, ?, ?, ?)").bind(id, status, when.toISOString(), when.toISOString()),
        ...(line === null ? [] : [env.DB.prepare("INSERT INTO message (id, who, text, fixed_id, turn_id, at) VALUES (?, 'chat', 'Des mots inventés.', ?, ?, ?)").bind(crypto.randomUUID().replace(/-/g, ""), line || null, id, when.toISOString())]),
      ]);
      return id;
    };
    const left = (kind: string, turn: string, when: Date, quoted = true) => env.DB.batch([
      ...(quoted ? [env.DB.prepare("INSERT INTO wish (id, kind, text, summary, turn_id, at) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID().replace(/-/g, ""), kind, `${MARK} des mots inventés`, `résumé ${MARK}`, turn, when.toISOString())] : []),
      env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify({ cause: kind, wish: "made-up-wish-id", summary: `résumé ${MARK}` }), when.toISOString()),
    ]);
    const WISH = "It is noted in « Mes souhaits », where she can see it. Nothing else happens by itself: ask Claude to read you what she asked today.";
    const KNOWS = "She was told it is noted, and to call you if it is urgent.", MAY_NOT = "She may not know it is noted: her answer had not arrived when this was sent.";
    // One answer at most is running at a time (the database holds it): that case is each list's last, and is ended before the next begins.
    const cases = [["fait", "wish.relay", true], ["fait", "", false], ["échoué", null, false], ["coupé", null, false], ["en cours", null, false]] as const;
    let day = 0;
    for (const kind of ["souhait", "pour Guillaume", "pour Guillaume, no row"]) for (const [status, line, knows] of cases) {
      const when = new Date(at("2033-01-01").getTime() + (day += 3) * 86_400_000), what = `${kind} · ${status} · ${line}`;
      const turn = await answer(status, line, when), forHim = kind !== "souhait";
      await left(forHim ? "pour Guillaume" : kind, turn, when, !kind.endsWith("no row"));
      const tg = stubTelegram();
      // Her message for him waits for the end of the answer that notes it.
      if (forHim && status === "en cours") {
        expect(await tellHim(live(), when), what).toBe("nothing");
        await env.DB.prepare("UPDATE turn SET status = 'fait' WHERE id = ?").bind(turn).run();
      }
      expect(await tellHim(live(), when), what).toBe("sent");
      const [text] = sentTexts(tg), then = knows ? KNOWS : MAY_NOT, failed = status === "échoué" || status === "coupé";
      if (!forHim) { expect(text, what).toBe(`<b>Chef Tari (live): she asked for a change to her site</b>\n${WISH}\n21:14 in Paris`); expect(text, what).not.toContain(MARK); }
      else if (kind.endsWith("no row")) expect(text, what).toBe(`<b>Chef Tari (live): she left a message for you</b>\n${then} Nothing else happens by itself: ask Claude to read you what she left today.\n21:14 in Paris`);
      else expect(text, what).toBe(`<b>Chef Tari (live): she left a message for you</b>\n${failed ? "Her words are not quoted here: the site could not check them." : `She said: « ${MARK} des mots inventés »`}\n${then}\n21:14 in Paris`);
      unstubTelegram();
      if (status === "en cours" && !forHim) await env.DB.prepare("UPDATE turn SET status = 'fait' WHERE id = ?").bind(turn).run();
    }
    // Two messages: what is said is about the one he is quoted, the newest — never the one before it.
    for (const [first, second, then] of [["fait", "échoué", MAY_NOT], ["échoué", "fait", KNOWS]] as const) {
      const when = new Date(at("2033-01-01").getTime() + (day += 3) * 86_400_000), next = new Date(when.getTime() + 60_000);
      await left("pour Guillaume", await answer(first, first === "fait" ? "wish.relay" : null, when), when);
      await left("pour Guillaume", await answer(second, second === "fait" ? "wish.relay" : null, next), next);
      const tg = stubTelegram();
      expect(await tellHim(live(), next)).toBe("sent");
      expect(sentTexts(tg)[0]!.split("\n").slice(2, 4)).toEqual(["And 1 earlier since you were last told: ask Claude to read it to you.", then]);
      unstubTelegram();
    }
    // A wish wanted again tells him as a new one does, in the same words.
    const again = new Date(at("2033-01-01").getTime() + (day += 3) * 86_400_000);
    await env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait revoulu', 'elle', ?, ?)").bind(JSON.stringify({ wish: "made-up-wish-id" }), again.toISOString()).run();
    const tg = stubTelegram();
    expect(await tellHim(live(), again)).toBe("sent");
    expect(sentTexts(tg)).toEqual([`<b>Chef Tari (live): she asked for a change to her site</b>\n${WISH}\n21:14 in Paris`]);
  });

  it("a cause held back by the hour's limit is sent once the hour has passed — also when that is after midnight in Paris: noted at 23:50, an earlier message at 23:30 (v2.93)", async () => {
    // Winter: Paris is UTC+1. 22:30 UTC is 23:30 in Paris on the 10th; 23:35 UTC is 00:35 on the 11th.
    const halfPast = at("2031-11-10", "22:30:00");
    await alerte({ cause: "tap échoué", tap: "publish", status: 500 }, halfPast);
    const tg = stubTelegram();
    expect(await tellHim(live(), halfPast)).toBe("sent");
    const tenTo = at("2031-11-10", "22:50:00");
    await alerte({ cause: "pour Guillaume", wish: "made-up-wish-id", summary: "x" }, tenTo, "made-up-turn");
    expect(await tellHim(live(), tenTo)).toBe("nothing");
    expect(await tellHim(live(), at("2031-11-10", "22:59:00"))).toBe("nothing"); // 23:59 in Paris: still within the hour
    expect(await tellHim(live(), at("2031-11-10", "23:20:00"))).toBe("nothing"); // 00:20 in Paris, the next day: still within the hour
    // The hour over, after midnight in Paris: it goes — told for the day it was noted on, so not twice.
    expect(await tellHim(live(), at("2031-11-10", "23:35:00"))).toBe("sent");
    expect(sentTexts(tg).at(-1)).toMatch(/^<b>Chef Tari \(live\): she left a message for you<\/b>\n.*\n00:35 in Paris$/);
    expect((await told()).filter((t) => t.day.startsWith("2031-11-1")).map((t) => t.cause)).toEqual(["tap", "forhim"]);
    expect(await tellHim(live(), at("2031-11-11", "02:00:00"))).toBe("nothing");
    // The same across midnight for one of the five: a cut at 23:50, held by a message at 23:30, goes at 00:35 — told
    // for the day it happened on, so a cut on the new day is told too, and that one once.
    const late = at("2031-12-10", "22:30:00");
    await alerte({ cause: "porte fermée" }, late);
    expect(await tellHim(live(), late)).toBe("sent");
    await alerte({ cause: "cut", passing: true }, at("2031-12-10", "22:50:00"), "made-up-turn-late");
    expect(await tellHim(live(), at("2031-12-10", "22:55:00"))).toBe("nothing");
    expect(await tellHim(live(), at("2031-12-10", "23:35:00"))).toBe("sent");
    expect((await told()).at(-1)).toEqual({ cause: "cut", day: "2031-12-10" });
    await alerte({ cause: "cut", passing: true }, at("2031-12-11", "09:00:00"), "made-up-turn-morning");
    expect(await tellHim(live(), at("2031-12-11", "09:01:00"))).toBe("sent");
    expect((await told()).at(-1)).toEqual({ cause: "cut", day: "2031-12-11" });
    expect(await tellHim(live(), at("2031-12-11", "15:00:00"))).toBe("nothing");
    // And what is two days old is not dug up: only yesterday's and today's are looked at.
    const old = at("2031-11-20");
    await alerte({ cause: "cut", passing: true }, new Date(old.getTime() - 3 * 86_400_000), "made-up-turn");
    expect(await tellHim(live(), old)).toBe("nothing");
  });

  it("two requests at once send one message; a send that fails writes one event, throws nothing, and is tried again after its hour — the cause's day is not spent", async () => {
    const now = at("2031-05-10");
    await alerte({ cause: "porte fermée" }, now);
    const tg = stubTelegram();
    const both = await Promise.all([tellHim(live(), now), tellHim(live(), now)]);
    expect(both.sort()).toEqual(["nothing", "sent"]);
    expect(sentTexts(tg)).toHaveLength(1);
    unstubTelegram();
    const next = at("2031-05-12");
    await alerte({ cause: "plafond du jour", passing: false }, next, "made-up-turn-d");
    stubTelegram({ sendMessage: ["network", "network", "network", "network", "network", "network"] });
    expect(await tellHim(live(), next)).toBe("failed");
    expect(await rows("SELECT json_extract(data, '$.cause') AS cause FROM event WHERE kind = 'prévenu échoué' AND json_extract(data, '$.day') = '2031-05-12'")).toEqual([{ cause: "cap" }]);
    // A send that failed does not spend the cause's day: nothing more within its hour, then it is tried again, and goes.
    unstubTelegram();
    const again = stubTelegram();
    expect(await tellHim(live(), new Date(next.getTime() + 30 * 60_000))).toBe("nothing");
    expect(await tellHim(live(), new Date(next.getTime() + 61 * 60_000))).toBe("sent");
    expect(sentTexts(again)).toHaveLength(1);
    expect(await tellHim(live(), new Date(next.getTime() + 3 * 3_600_000))).toBe("nothing"); // told now: once that day
  });

  it("answers that keep failing in passing (v2.106, row 8): the third within sixty minutes tells him, once a Paris day, in its fixed words; two do not, nor three spread wider, nor one turn counted twice", async () => {
    const failed = (when: Date, turn: string, cause = "overloaded") => alerte({ cause, passing: true, note: "made-up words of hers" }, when, turn);
    const t = at("2033-02-10", "18:00:00"), min = (n: number) => new Date(t.getTime() + n * 60_000);
    const tg = stubTelegram();
    await failed(min(0), "made-up-p1");
    await failed(min(10), "made-up-p2", "timeout");
    expect(await tellHim(live(), min(11))).toBe("nothing"); // two: a retry that will work is the ordinary case
    await failed(min(12), "made-up-p2", "network"); // the same attempt recorded again is not a third
    expect(await tellHim(live(), min(13))).toBe("nothing");
    await failed(min(60), "made-up-p3", "network"); // the third, sixty minutes after the first
    expect(await tellHim(withBot({ TARI_ENV: "test" }), min(60))).toBe("nothing"); // the test copy: nothing
    expect(await tellHim(live(), min(60))).toBe("sent");
    expect(sentTexts(tg)).toEqual(["<b>Chef Tari (live): several answers failed in the last hour</b>\nHer messages are kept and she can tap « Réessayer ». Usually Claude's service is busy and it passes by itself; if it goes on, look at Claude's status page.\n20:00 in Paris"]);
    // More the same evening: once that Paris day.
    for (const n of [61, 62, 63, 64]) await failed(min(n), `made-up-p-more-${n}`);
    expect(await tellHim(live(), min(150))).toBe("nothing");
    // Three spread over more than an hour: nothing.
    const wide = at("2033-03-10", "18:00:00");
    for (const [i, n] of [0, 31, 62].entries()) await failed(new Date(wide.getTime() + n * 60_000), `made-up-wide-${i}`);
    expect(await tellHim(live(), new Date(wide.getTime() + 63 * 60_000))).toBe("nothing");
    expect(sentTexts(tg)).toHaveLength(1);
    // An answer CUT is not one of the three — it has its own message: two failures and a cut tell him of the cut alone,
    // and three cuts of the cut alone, once.
    for (const [day, causes] of [["2033-05-20", ["overloaded", "cut", "network"]], ["2033-06-20", ["cut", "cut", "cut"]]] as const) {
      const t2 = at(day, "10:00:00");
      for (const [i, cause] of causes.entries()) await failed(new Date(t2.getTime() + i * 60_000), `made-up-${day}-${i}`, cause);
      expect([day, await tellHim(live(), new Date(t2.getTime() + 3 * 60_000))]).toEqual([day, "sent"]);
      expect([day, await tellHim(live(), new Date(t2.getTime() + 64 * 60_000))]).toEqual([day, "nothing"]);
      expect((await told()).filter((x) => x.day === day)).toEqual([{ cause: "cut", day }]);
    }
    // It holds to the one message an hour over all causes: held back by another, it goes when the hour is over.
    const held = at("2033-04-10", "10:00:00");
    await alerte({ cause: "porte fermée" }, held);
    expect(await tellHim(live(), held)).toBe("sent");
    for (const n of [1, 2, 3]) await failed(new Date(held.getTime() + n * 60_000), `made-up-held-${n}`);
    expect(await tellHim(live(), new Date(held.getTime() + 4 * 60_000))).toBe("nothing");
    expect(await tellHim(live(), new Date(held.getTime() + 61 * 60_000))).toBe("sent");
    expect((await told()).at(-1)).toEqual({ cause: "passing", day: "2033-04-10" });
  });
});
