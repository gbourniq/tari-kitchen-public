// He is told of a day whose tries at the door are spent, once, with a button that makes a link for her; the same link
// under his key (design/decisions.md). Telegram is the stand-in: no test reaches a network. Every code,
// key, link and address here is made up; the clock is the test's own, but for a press, which comes at the real one.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { oneTry } from "../src/door";
import { DAY_SPENT, learnAddress } from "../src/door-count";
import { tellDoor } from "../src/door-link";
import { tellHim } from "../src/him";
import { sha256Hex } from "../src/ids";
import { ORIGIN, SESSION, addHerKey, anon, call, rows } from "./helpers";
import { OWNER, type TgCall, type TgReply, methods, stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { HIS_KEY, NOTHING, addHisKey, answers, press } from "./wish-helpers";

const live = (more: Partial<Env> = {}) => withBot({ TARI_ENV: "live", TELL_HIM: "oui", ...more });
const plus = (at: Date, minutes: number) => new Date(at.getTime() + minutes * 60_000);
const tryFrom = (ip: string, code: string, now: Date, passe?: string) =>
  oneTry(new Request(`${ORIGIN}/porte`, { method: "POST", headers: { origin: ORIGIN, "cf-connecting-ip": ip }, body: JSON.stringify({ code, passe }) }), env, now).then((r) => r.json<{ state: string }>());
/** Four strangers, five wrong codes each: the whole site's twenty, and the alerte of the day. */
async function spend(now: Date) {
  for (let n = 1; n <= 4; n++) for (let i = 0; i < 5; i++) await tryFrom(`203.0.113.${n}`, "135790", now);
}
const texts = (calls: TgCall[]) => calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);
const button = (calls: TgCall[]) => calls.find((c) => c.json?.reply_markup)!.json!.reply_markup.inline_keyboard[0][0] as { text: string; callback_data: string };
const linksMade = async () => (await rows("SELECT * FROM passe")).length;
const opened = () => rows<{ who: string; data: string }>("SELECT who, data FROM event WHERE kind = 'porte ouverte' ORDER BY id");
const TOLD = "<b>Chef Tari (live): too many wrong codes today. The door is closed until midnight, Paris time, to any new place</b>\nWhere she has opened her kitchen in the last 30 days, it may still open. Phones already signed in are not affected. If she calls you, tap the button, or ask Claude for a link for her.";
/** What a link's message says, and the link in it. */
const LINK_TEXT = /^<b>A link for her door<\/b>\n(https:\/\/your-domain.example\/porte\?passe=([0-9a-f]{64}))\nSend it to her\. It works for 24 hours and five tries, ten minutes once it has opened, and still asks for her code: alone, it opens nothing\.$/;

const logged: string[] = [];
beforeEach(async () => {
  logged.length = 0;
  vi.spyOn(console, "error").mockImplementation((...said) => void logged.push(said.map(String).join(" ")));
  await addHisKey();
  await env.DB.batch(["comptage", "adresse", "passe"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); unstubTelegram(); });

describe("he is told", () => {
  it("once a Paris day, though another cause was told a minute before; again the next day it happens", async () => {
    const now = new Date("2032-01-10T09:00:00Z"), tg = stubTelegram();
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', ?, ?)").bind(JSON.stringify({ cause: "porte fermée" }), plus(now, -1).toISOString()).run();
    expect(await tellHim(live(), plus(now, -1))).toBe("sent");
    expect(texts(tg.calls)[0]).toContain("wrong codes at a place she uses, sign-in there is paused for fifteen minutes");
    await spend(now);
    expect(await tellDoor(live(), now)).toBe("sent");
    expect([texts(tg.calls)[1], button(tg.calls)]).toEqual([TOLD, { text: "Make a link for her", callback_data: expect.stringMatching(/^porte:[0-9a-f]{32}$/) }]);
    for (const later of [1, 6, 70, 600]) expect(await tellDoor(live(), plus(now, later))).toBe("nothing");
    const next = new Date("2032-01-11T09:00:00Z");
    expect(await tellDoor(live(), next)).toBe("nothing");
    await spend(next);
    expect([await tellDoor(live(), next), texts(tg.calls).length]).toEqual(["sent", 3]);
  });

  it("two requests at once: one message", async () => {
    const now = new Date("2032-01-15T09:00:00Z"), tg = stubTelegram();
    await spend(now);
    expect((await Promise.all([1, 2, 3, 4].map(() => tellDoor(live(), now)))).sort()).toEqual(["nothing", "nothing", "nothing", "sent"]);
    expect(texts(tg.calls)).toEqual([TOLD]);
  });

  it("Telegram down, then back: one try every five minutes, and one message", async () => {
    const now = new Date("2032-01-20T09:00:00Z"), down: TgReply[] = ["network", { status: 500, body: { ok: false } }], tg = stubTelegram({ sendMessage: down });
    await spend(now);
    expect(await tellDoor(live(), now)).toBe("failed");
    expect(await tellDoor(live(), plus(now, 4))).toBe("nothing");
    expect(await tellDoor(live(), plus(now, 6))).toBe("failed");
    expect(await tellDoor(live(), plus(now, 12))).toBe("sent");
    expect(await tellDoor(live(), plus(now, 18))).toBe("nothing");
    expect([methods(tg).length, (await rows("SELECT id FROM event WHERE kind = 'porte dite' AND json_extract(data, '$.day') = '2032-01-20'")).length]).toEqual([3, 1]);
  });

  it("Telegram refusing three times in a row: an hour between two tries, and one message once it answers", async () => {
    const now = new Date("2032-02-10T09:00:00Z"), tg = stubTelegram({ sendMessage: ["network", "network", "network", "network"] });
    await spend(now);
    const said: [number, string][] = [];
    for (const after of [0, 6, 12, 18, 71, 73, 100, 134, 140]) said.push([after, await tellDoor(live(), plus(now, after))]);
    expect(said).toEqual([[0, "failed"], [6, "failed"], [12, "failed"], [18, "nothing"], [71, "nothing"], [73, "failed"], [100, "nothing"], [134, "sent"], [140, "nothing"]]);
    expect(methods(tg).length).toBe(5);
  });

  it("of the site's ceiling alone: neither the ten of an address of hers nor the thirty of all of them send anything", async () => {
    await addHerKey();
    const tg = stubTelegram(), now = new Date("2032-02-15T09:00:00Z"), later = plus(now, 20);
    for (const n of [1, 2, 3]) {
      const ip = `198.51.100.${n}`;
      await learnAddress(new Request(`${ORIGIN}/cuisine/`, { headers: { "cf-connecting-ip": ip } }), env, SESSION, now);
      for (const at of [now, later]) for (let i = 0; i < 5; i++) await tryFrom(ip, "135790", at);
      expect(await tellDoor(live(), later)).toBe("nothing");
    }
    expect([await rows("SELECT kind, count(*) AS n FROM comptage GROUP BY kind"), tg.calls]).toEqual([[{ kind: "maison", n: 30 }], []]);
    await spend(later);
    expect([await tellDoor(live(), later), texts(tg.calls)]).toEqual(["sent", [TOLD]]);
  });

  it("only while the door is truly closed: the right code as the last try gives its place back, leaves no alerte, and he is told nothing", async () => {
    const now = new Date("2032-01-25T09:00:00Z"), tg = stubTelegram();
    for (let i = 0; i < 19; i++) await tryFrom(`203.0.113.${1 + Math.floor(i / 5)}`, "135790", now);
    expect(await tryFrom("203.0.113.9", env.HER_CODE!, now)).toEqual({ state: "open", to: "/cuisine/" });
    const alertes = async () => (await rows(`SELECT id FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = '${DAY_SPENT}' AND json_extract(data, '$.day') = '2032-01-25'`)).length;
    expect([await alertes(), await tellDoor(live(), now), tg.calls.length]).toEqual([0, "nothing", 0]);
    await tryFrom("203.0.113.9", "135790", now);
    expect([await alertes(), await tellDoor(live(), now)]).toEqual([1, "sent"]);
  });

  it("though the wrong code that ended the day left no alerte: the next refused try writes it, once, and he is told", async () => {
    const now = new Date("2032-01-26T09:00:00Z"), tg = stubTelegram();
    for (let i = 0; i < 19; i++) await tryFrom(`203.0.113.${1 + Math.floor(i / 5)}`, "135790", now);
    // The twentieth reserved, and nothing after it: its Worker died there.
    await env.DB.prepare("INSERT INTO comptage (id, kind, who, day, at) SELECT 'the-twentieth', kind, who, day, at FROM comptage WHERE kind = 'porte' LIMIT 1").run();
    expect(await tellDoor(live(), now)).toBe("nothing");
    for (let i = 0; i < 3; i++) expect(await tryFrom("203.0.113.9", "135790", now)).toEqual({ state: "day" });
    const alertes = await rows(`SELECT id FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = '${DAY_SPENT}' AND json_extract(data, '$.day') = '2032-01-26'`);
    expect([alertes.length, (await rows("SELECT id FROM comptage WHERE kind = 'porte'")).length]).toEqual([1, 20]);
    // An alerte alone is not enough: with a place given back the door is open, and nothing leaves.
    await env.DB.prepare("DELETE FROM comptage WHERE id = 'the-twentieth'").run();
    expect([await tellDoor(live(), now), tg.calls.length]).toEqual(["nothing", 0]);
    await tryFrom("203.0.113.9", "135790", now);
    expect([await tellDoor(live(), now), texts(tg.calls)]).toEqual(["sent", [TOLD]]);
  });

  it("by the demo too, headed by its own name; nowhere without the setting, or without a bot", async () => {
    const now = new Date("2032-01-30T09:00:00Z"), tg = stubTelegram();
    await spend(now);
    for (const e of [live({ TELL_HIM: undefined }), { ...env, TELL_HIM: "oui", TELEGRAM_BOT_TOKEN: undefined } as Env]) expect(await tellDoor(e, now)).toBe("nothing");
    expect(tg.calls).toEqual([]);
    expect(await tellDoor(withBot({ TARI_ENV: "test", DEMO: "oui", BOT_CALLS: "test", TELL_HIM: "problème" } as Partial<Env>), now)).toBe("sent");
    expect(texts(tg.calls)).toEqual([TOLD.replace("(live)", "(demo)")]);
    expect(button(tg.calls).text).toBe("Make a link for her");
  });

  it("by the site itself, behind the answer to the try that spends the last one", async () => {
    const tg = stubTelegram(), at = (n: number) => anon("/porte", { method: "POST", headers: { origin: ORIGIN, "cf-connecting-ip": `203.0.113.${n}` }, body: JSON.stringify({ code: "135790" }) }, live());
    for (let i = 0; i < 19; i++) await at(1 + Math.floor(i / 5));
    expect(texts(tg.calls)).not.toContain(TOLD);
    expect(await (await at(4)).json()).toEqual({ state: "day" });
    expect(texts(tg.calls).filter((t) => t === TOLD).length).toBe(1);
  });

  it("Telegram down at that moment: behind her section's next opening, on a phone already signed in, once", async () => {
    await addHerKey();
    const now = new Date("2032-02-25T09:00:00Z");
    stubTelegram({ sendMessage: ["network"] });
    await spend(now);
    expect(await tellDoor(live(), now)).toBe("failed");
    const tg = stubTelegram();
    vi.useFakeTimers({ toFake: ["Date"], now: plus(now, 6) });
    for (let i = 0; i < 2; i++) expect((await call("/cuisine/", undefined, live())).status).toBe(200);
    expect(texts(tg.calls).filter((t) => t === TOLD).length).toBe(1);
  });
});

describe("his button", () => {
  /** A message he was sent `minutes` ago, and its button's data. */
  async function told(minutes = 0) {
    const now = plus(new Date(), -minutes), tg = stubTelegram();
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', json_object('cause', ?, 'day', 'made up'), ?)").bind(DAY_SPENT, now.toISOString()).run();
    const token = (await sha256Hex(crypto.randomUUID())).slice(0, 32);
    await env.DB.prepare("INSERT INTO approval (id, token_sha256, kind, expires_at) VALUES (?, ?, 'porte', ?)").bind(crypto.randomUUID(), await sha256Hex(token), plus(now, 24 * 60).toISOString()).run();
    return { tg, data: `porte:${token}` };
  }

  it("makes one link, sent to him with no preview; what is kept is its hash and who asked; it opens her door with her code", async () => {
    const { tg, data } = await told(), before = (await opened()).length;
    expect((await press(data, live(), { message: 7 })).status).toBe(200);
    const sent = tg.calls.find((c) => c.method === "sendMessage")!.json!, found = LINK_TEXT.exec(sent.text)!;
    expect([sent.chat_id, sent.link_preview_options, sent.reply_markup]).toEqual([OWNER, { is_disabled: true }, undefined]);
    expect([answers(tg.calls), methods(tg)]).toEqual([["Done: the link is in this chat."], ["sendMessage", "answerCallbackQuery", "editMessageReplyMarkup"]]);
    const kept = await rows<{ sha256: string; until: string; at: string }>("SELECT * FROM passe");
    expect(kept.map((k) => [k.sha256, Date.parse(k.until) - Date.parse(k.at)])).toEqual([[await sha256Hex(found[2]!), 24 * 3_600_000]]);
    const said = (await opened()).slice(before);
    expect(said.map((e) => [e.who, JSON.parse(e.data).by])).toEqual([["lui", "bouton"]]);
    expect(JSON.stringify([await rows("SELECT * FROM event"), await rows("SELECT * FROM approval"), kept, logged])).not.toContain(found[2]!);
    // A second press: nothing more, and the button goes.
    await press(data, live(), { message: 7 });
    expect([answers(tg.calls)[1], await linksMade(), (await opened()).length]).toEqual([NOTHING, 1, before + 1]);
    const now = new Date();
    expect(await tryFrom("203.0.113.50", env.HER_CODE!, now, found[2]!)).toEqual({ state: "open", to: "/cuisine/" });
    expect(await rows("SELECT until FROM passe")).toEqual([{ until: plus(now, 10).toISOString() }]);
  });

  it("two presses at once make one link", async () => {
    const { tg, data } = await told();
    await Promise.all([press(data, live(), { id: "one" }), press(data, live(), { id: "two" })]);
    expect([await linksMade(), texts(tg.calls).length, answers(tg.calls).sort()]).toEqual([1, 1, ["Done: the link is in this chat.", NOTHING]]);
  });

  it("another account, a wrong secret, the 25th hour, a token of no button: no link", async () => {
    const before = (await opened()).length;
    const { tg, data } = await told();
    await press(data, live(), { from: OWNER + 1 });
    expect((await press(data, live(), { secret: "made-up-other-secret-01" })).status).toBe(401);
    expect((await press(data, live(), { path: "made-up-other-path-00001" })).status).toBe(404);
    expect(answers(tg.calls)).toEqual([undefined]);
    const old = await told(25 * 60);
    for (const each of [old.data, `porte:${"0".repeat(32)}`, `ok:${data.slice(6)}`, `retour:${data.slice(6)}`]) await press(each, live());
    expect(answers(old.tg.calls)).toEqual([NOTHING, NOTHING, NOTHING, NOTHING]);
    expect([await linksMade(), (await opened()).length, texts(old.tg.calls)]).toEqual([0, before, []]);
    await press(data, live()); // his own, still good after all of it
    expect(await linksMade()).toBe(1);
  });

  it("Telegram refusing the link: he is told how to have one, and the log holds no link", async () => {
    const { data } = await told(), tg = stubTelegram({ sendMessage: ["network"] });
    await press(data, live());
    expect(answers(tg.calls)).toEqual(["The link could not be sent to you. Ask Claude for one."]);
    expect(logged.join()).not.toMatch(/passe=|[0-9a-f]{64}/);
  });
});

describe("under his key", () => {
  const ask = (key: string, init: RequestInit = { method: "POST" }, more = "") => anon(`/o/${key}/porte${more}`, init);

  it("a link that opens her door, never stored; the event says a command asked", async () => {
    const before = (await opened()).length, res = await ask(HIS_KEY);
    const body = await res.json<{ link: string; until: string }>();
    expect([res.status, res.headers.get("cache-control"), Object.keys(body)]).toEqual([200, "no-store", ["link", "until"]]);
    const [, passe] = /^https:\/\/your-domain.example\/porte\?passe=([0-9a-f]{64})$/.exec(body.link)!;
    expect((await opened()).slice(before)).toEqual([{ who: "lui", data: '{"by":"commande"}' }]);
    expect(await rows("SELECT sha256, until FROM passe")).toEqual([{ sha256: await sha256Hex(passe!), until: body.until }]);
    expect(await tryFrom("203.0.113.51", env.HER_CODE!, new Date(), passe)).toEqual({ state: "open", to: "/cuisine/" });
  });

  it("a wrong key, no key, another method, an address longer: 404, and nothing written", async () => {
    const before = (await opened()).length;
    for (const res of [await ask("x".repeat(43)), await ask(""), await ask(HIS_KEY, {}), await ask(HIS_KEY, { method: "PUT" }), await ask(HIS_KEY, { method: "POST" }, "/made-up")]) expect(res.status).toBe(404);
    expect([await linksMade(), (await opened()).length]).toEqual([0, before]);
  });
});
