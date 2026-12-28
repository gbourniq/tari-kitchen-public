// The bot as a transport (app/src/telegram.ts; design/decisions.md), and the variants'
// registry (app/src/look/index.ts): when there is a bot, what is sent and how; a failed send never sent again and
// the token in no answer; the webhook's three checks in their order. Telegram is a stand-in (test/stub-telegram.ts).

import { afterEach, describe, expect, it } from "vitest";
import { MAX_VARIANT_LINES, variantCss, variantNames, variantRefusal } from "../src/look/index";
import { answerTap, botOf, dropButtons, esc, quote, receive, sendAlbum, sendText } from "../src/telegram";
import { BOT, OWNER, methods, stubTelegram, unstubTelegram } from "./stub-telegram";
import { JPEG, PNG } from "./wish-helpers";

afterEach(() => unstubTelegram());

const bot = botOf(BOT)!;
const update = (from: unknown, data: unknown = "ok:x") => ({ update_id: 1, callback_query: { id: "q", from: { id: from }, data } });
const hook = (path: string, secret: string | null, body: unknown = update(OWNER)) => {
  const headers: Record<string, string> = secret === null ? {} : { "x-telegram-bot-api-secret-token": secret };
  return receive(new Request("https://your-domain.example/tg/x", { method: "POST", headers, body: JSON.stringify(body) }), bot, path);
};

describe("the bot is optional", () => {
  it("exists only with all four secrets, each of its shape", () => {
    expect(bot).toEqual({ token: BOT.TELEGRAM_BOT_TOKEN, secret: BOT.TELEGRAM_WEBHOOK_SECRET, path: BOT.TELEGRAM_WEBHOOK_PATH, owner: "424242" });
    expect(botOf({})).toBeNull();
    for (const name of Object.keys(BOT) as (keyof typeof BOT)[]) {
      expect(botOf({ ...BOT, [name]: undefined }), name).toBeNull();
      expect(botOf({ ...BOT, [name]: "" }), name).toBeNull();
    }
    expect(botOf({ ...BOT, TELEGRAM_WEBHOOK_PATH: "short" })).toBeNull();
    expect(botOf({ ...BOT, TELEGRAM_WEBHOOK_SECRET: "has a space in it, so not Telegram's" })).toBeNull();
    expect(botOf({ ...BOT, TELEGRAM_OWNER_ID: "@someone" })).toBeNull();
    expect(botOf({ ...BOT, TELEGRAM_OWNER_ID: "-100123" })).toBeNull();
    expect(botOf({ ...BOT, TELEGRAM_BOT_TOKEN: "a/token?with#an-address-in-it" })).toBeNull();
  });
});

describe("words that are not this code's own", () => {
  it("are cut, then escaped for Telegram's HTML mode, and marked as a quotation", () => {
    expect(esc(`<b>&"x"</b>`)).toBe("&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;");
    expect(quote("abcdef", 6)).toBe("<blockquote>abcdef</blockquote>");
    expect(quote("<<<<", 3)).toBe("<blockquote>&lt;&lt;…</blockquote>");
    expect(quote("👩‍🍳👩‍🍳👩‍🍳", 4)).not.toMatch(/[\uD800-\uDBFF]…/); // never half of a character
  });
});

describe("sending", () => {
  it("a text goes to his chat alone, in HTML mode, its buttons on one row; with no buttons, no keyboard at all", async () => {
    const tg = stubTelegram();
    expect(await sendText(bot, "made up", [{ text: "Approve", data: "ok:1" }, { text: "Refuse", data: "non:1" }])).toEqual({ ok: true });
    await sendText(bot, "made up");
    expect(tg.calls[0]!.url).toBe(`https://api.telegram.org/bot${BOT.TELEGRAM_BOT_TOKEN}/sendMessage`);
    expect(tg.calls[0]!.json).toEqual({
      chat_id: OWNER, text: "made up", parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "Approve", callback_data: "ok:1" }, { text: "Refuse", callback_data: "non:1" }]] },
    });
    expect(tg.calls[1]!.json).toEqual({ chat_id: OWNER, text: "made up", parse_mode: "HTML" });
    // Two sends in a row are paced a second apart.
    expect(tg.sleeps).toHaveLength(1);
    expect(tg.sleeps[0]!).toBeGreaterThan(0);
    expect(tg.sleeps[0]!).toBeLessThanOrEqual(1_100);
  });

  it("an album is one multipart call: each picture attached under its name, with its caption — and no keyboard", async () => {
    const tg = stubTelegram();
    expect(await sendAlbum(bot, [{ bytes: PNG, type: "image/png", caption: "one" }, { bytes: JPEG, type: "image/jpeg", caption: "two" }])).toEqual({ ok: true });
    expect(methods(tg)).toEqual(["sendMediaGroup"]);
    const form = tg.calls[0]!.form!;
    expect(form.get("chat_id")).toBe("424242");
    expect(JSON.parse(form.get("media") as string)).toEqual([
      { type: "photo", media: "attach://p0", caption: "one" }, { type: "photo", media: "attach://p1", caption: "two" },
    ]);
    expect(new Uint8Array(await (form.get("p0") as File).arrayBuffer())).toEqual(PNG);
    expect((form.get("p1") as File).type).toBe("image/jpeg");
    expect(form.has("reply_markup")).toBe(false);
  });

  it("a refused or cut send fails once, is never sent again, and says nothing that holds the token", async () => {
    const tg = stubTelegram({ sendMessage: [
      "network",
      { status: 400, body: { ok: false, description: `Bad Request: ${BOT.TELEGRAM_BOT_TOKEN}` } },
      { status: 502, body: "a made-up gateway page" },
    ] });
    expect(await sendText(bot, "made up")).toEqual({ ok: false, why: "network" });
    expect(await sendText(bot, "made up")).toEqual({ ok: false, why: "status 400" });
    expect(await sendText(bot, "made up")).toEqual({ ok: false, why: "status 502" });
    expect(tg.calls).toHaveLength(3);
    // With no stand-in, nothing reaches a network: the send fails and throws nothing.
    unstubTelegram();
    expect(await sendText(bot, "made up")).toEqual({ ok: false, why: "network" });
  });

  it("a press is answered with its line or with none, and is never held back by the pace", async () => {
    const tg = stubTelegram();
    await answerTap(bot, "q1", "made up");
    await answerTap(bot, "q2", "");
    expect(tg.calls.map((c) => c.json)).toEqual([{ callback_query_id: "q1", text: "made up" }, { callback_query_id: "q2" }]);
    expect(tg.sleeps).toEqual([]);
  });
});

describe("the buttons under a message", () => {
  it("are taken off by one call that names his chat and the message, with no keyboard and no word", async () => {
    const tg = stubTelegram({ editMessageReplyMarkup: [{ status: 200, body: { ok: true, result: true } }, "network"] });
    expect(await dropButtons(bot, 77)).toEqual({ ok: true });
    expect(tg.calls.map((c) => [c.method, c.json])).toEqual([["editMessageReplyMarkup", { chat_id: OWNER, message_id: 77 }]]);
    expect(await dropButtons(bot, 77)).toEqual({ ok: false, why: "network" });
  });
  it("a press names the message it stands under; one that names none, or no whole number, has none", async () => {
    const under = (message: unknown) => hook(BOT.TELEGRAM_WEBHOOK_PATH, BOT.TELEGRAM_WEBHOOK_SECRET, { callback_query: { ...update(OWNER).callback_query, message } });
    expect(await under({ message_id: 77, date: 0 })).toMatchObject({ tap: { message: 77 } });
    for (const none of [undefined, null, {}, { message_id: "77" }, { message_id: 7.5 }]) expect((await under(none) as { tap: object }).tap).not.toHaveProperty("message");
  });
});

describe("the webhook's three checks, in their order", () => {
  it("a wrong path is 404 whatever else is right", async () => {
    for (const path of ["made-up-webhook-path-000002", "", BOT.TELEGRAM_WEBHOOK_PATH.slice(0, -1)]) {
      expect(await hook(path, BOT.TELEGRAM_WEBHOOK_SECRET)).toEqual({ status: 404 });
    }
  });

  it("the right path with no header, or a wrong one, is 401 — his own account's press included", async () => {
    for (const secret of [null, "wrong", BOT.TELEGRAM_WEBHOOK_PATH]) expect(await hook(BOT.TELEGRAM_WEBHOOK_PATH, secret)).toEqual({ status: 401 });
  });

  it("only then is the sender looked at: his id alone is the owner's", async () => {
    expect(await hook(BOT.TELEGRAM_WEBHOOK_PATH, BOT.TELEGRAM_WEBHOOK_SECRET))
      .toEqual({ status: 200, tap: { id: "q", from: "424242", data: "ok:x" }, owner: true });
    for (const other of [424243, 42424, 4242420, 1]) {
      expect(await hook(BOT.TELEGRAM_WEBHOOK_PATH, BOT.TELEGRAM_WEBHOOK_SECRET, update(other))).toMatchObject({ status: 200, owner: false });
    }
    expect((await hook(BOT.TELEGRAM_WEBHOOK_PATH, BOT.TELEGRAM_WEBHOOK_SECRET, update(OWNER, "x".repeat(100)))) as { tap: { data: string } })
      .toMatchObject({ tap: { data: "x".repeat(64) } });
  });

  it.each([
    ["a message", { update_id: 1, message: { text: "/start", from: { id: OWNER } } }],
    ["nothing", null],
    ["a text", "ok:abc"],
    ["a press with no sender", { callback_query: { id: "q", data: "ok:abc" } }],
    ["a sender given as text", update("424242")],
    ["a sender that is no whole number", update(4242.5)],
    ["a press with no id", { callback_query: { from: { id: OWNER }, data: "ok:abc" } }],
  ])("%s passes the checks, is no press and belongs to nobody", async (_, body) => {
    expect(await hook(BOT.TELEGRAM_WEBHOOK_PATH, BOT.TELEGRAM_WEBHOOK_SECRET, body)).toEqual({ status: 200, tap: null, owner: false });
  });
});

describe("the variants' registry: code that draws a look ships switched off", () => {
  it("every registered variant is styles only; the two test variants are drawn on the test copy and never on live", () => {
    for (const name of ["essai", "trait"]) {
      expect(variantNames("test")).toContain(name);
      for (const copy of ["live", "restore", ""]) expect([variantNames(copy).includes(name), variantCss(name, copy)], `${name} on « ${copy} »`).toEqual([false, null]);
    }
    expect(variantCss(null, "test")).toBeNull();
    expect(variantCss("inconnue", "test")).toBeNull();
    for (const name of variantNames("test")) expect(variantRefusal(variantCss(name, "test")!), name).toBeNull();
  });

  it.each([
    "a { background: url(https://made-up.example/x.png) }", "@import 'x.css';", "@font-face { font-family: x }", "a::after { content: '</style>' }",
    "a { color: red } // a comment", "a { width: expression(1) }", "a::after { content: '\\3c ' }", "a {}\n".repeat(MAX_VARIANT_LINES + 1),
  ])("a variant that is not styles only is refused: %s", (css) => {
    expect(variantRefusal(css)).not.toBeNull();
  });
});
