// What the demo sends him (design/decisions.md): the bot stays on the test copy, so every message it
// sends from there says where it comes from. Every sender is run twice — on a copy without the setting `DEMO`, where
// its words are held here to the letter, as they were; and on the demo, where the same words carry the head « Chef
// Tari (demo): » and nothing else differs. A button goes out from the demo only while Telegram calls the demo's own
// address. And a claim of the wish loop, on the demo, names the wish it takes. Telegram is a stand-in; every wish,
// look and token is made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { MESSAGES, messageForHim, tellHim, textOf } from "../src/him";
import { newId } from "../src/ids";
import { DEMO_HEAD, NO_BUTTONS, botOf, headed } from "../src/telegram";
import { tellLookKept } from "../src/wishes";
import { rows } from "./helpers";
import { BOT, type TgCall, stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { COMMIT, FAILED, addHisKey, claim, press, ready, result, runner, seedTaken, seedWish, states } from "./wish-helpers";

afterEach(() => unstubTelegram());

/** Live — no setting; the demo while the bot calls it; the demo once the bot calls live; the demo with no word of whose address it is. */
const plain = () => withBot({ TARI_ENV: "live" });
const demoEnv = (more: Record<string, unknown> = {}) => withBot({ TARI_ENV: "test", DEMO: "oui", ...more } as Partial<Env>);
const called = () => demoEnv({ BOT_CALLS: "test" });
const texts = (calls: TgCall[]) => calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);
const markups = (calls: TgCall[]) => calls.filter((c) => c.method === "sendMessage").map((c) => (c.json!.reply_markup?.inline_keyboard[0] as { text: string }[] | undefined)?.map((b) => b.text) ?? null);
const captions = (calls: TgCall[]) => calls.filter((c) => c.method === "sendMediaGroup").flatMap((c) => (JSON.parse(String(c.form!.get("media"))) as { caption: string }[]).map((m) => m.caption));
const HTML_HEAD = "<b>Chef Tari (demo):</b> ";

describe("a claim on the demo names the wish it takes (v2.92)", () => {
  const named = async (e: Env, wish: unknown) =>
    (await (await runner("souhaits", e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wish }) })).json<{ work: Record<string, any> | null }>()).work;

  it("with no wish named it takes none, however long one has waited; named, the rehearsal's own wish is taken, and no other; on live a claim's body is not read and the oldest goes first, as before", async () => {
    await addHisKey();
    const hers = await seedWish("Un souhait inventé, le plus ancien — le sien.", "souhait", "2026-01-01T10:00:00.000Z");
    const rehearsal = await seedWish("Un souhait inventé par la répétition.", "souhait", "2026-01-02T10:00:00.000Z");
    stubTelegram();
    // The demo: a bare claim, or one naming nothing that waits, takes nothing — her wish is left where it is.
    expect(await claim(called())).toBeNull();
    for (const nothing of [null, "", "not-an-id", newId(), 42, { id: rehearsal }]) expect(await named(called(), nothing), JSON.stringify(nothing)).toBeNull();
    expect([await states(hers), await states(rehearsal)]).toEqual([[], []]);
    // Named: that wish, and it alone.
    const work = await named(called(), rehearsal);
    expect([work?.do, work?.wish.id, work?.wish.text]).toEqual(["write", rehearsal, "Un souhait inventé par la répétition."]);
    expect([await states(hers), await states(rehearsal)]).toEqual([[], ["souhait pris"]]);
    expect(await named(called(), hers)).toBeNull(); // one wish in flight at a time, there as anywhere
    expect((await result(rehearsal, FAILED, called()))[0]).toBe(200);
    // Live: the body is not read — a claim that « names » the newer wish is handed the oldest waiting, as any claim is.
    const newer = await seedWish("Un autre souhait inventé, plus récent.", "souhait", "2026-01-03T10:00:00.000Z");
    expect((await named(plain(), newer))?.wish.id).toBe(hers);
    expect(await states(newer)).toEqual([]);
    expect((await result(hers, FAILED, plain()))[0]).toBe(200);
  });
});

describe("every message the demo sends him is headed « Chef Tari (demo): » — and without the setting each is, to the letter, what it was", () => {
  it("the one function: a text is headed in bold, a caption plainly, a text its sender headed for live says « demo » in that head — and with no setting the words come back untouched", () => {
    const [live, demo] = [botOf(plain())!, botOf(called())!];
    expect(live).toEqual({ token: BOT.TELEGRAM_BOT_TOKEN, secret: BOT.TELEGRAM_WEBHOOK_SECRET, path: BOT.TELEGRAM_WEBHOOK_PATH, owner: "424242" });
    expect(demo).toEqual({ ...live, demo: { buttons: true } });
    expect([botOf(demoEnv({ BOT_CALLS: "live" }))!.demo, botOf(demoEnv())!.demo, botOf(demoEnv({ BOT_CALLS: "TEST" }))!.demo]).toEqual([{ buttons: false }, { buttons: false }, { buttons: false }]);
    for (const words of ["<b>A made-up title</b> — made up", "", "<b>Chef Tari (live): she has reached today's spending limit</b>\nMade up.\n21:14 in Paris"]) {
      expect(headed(live, words)).toBe(words);
      expect(headed(live, words, "plain")).toBe(words);
    }
    expect(DEMO_HEAD).toBe("Chef Tari (demo): ");
    expect(headed(demo, "<b>A made-up title</b> — made up")).toBe(`${HTML_HEAD}<b>A made-up title</b> — made up`);
    expect(headed(demo, "A made-up caption · 12345678", "plain")).toBe("Chef Tari (demo): A made-up caption · 12345678");
    expect(headed(demo, "<b>Chef Tari (live): made up</b>\nMade up.")).toBe("<b>Chef Tari (demo): made up</b>\nMade up.");
  });

  it("every alert him.ts can write — the thirteen causes, and the one that quotes her (v2.93, v2.95, v2.106, v2.207) — carries live's head as its sender wrote it, untouched on live; on the demo that head alone says « demo », even when her own quoted words name the other", () => {
    const [live, demo] = [botOf(plain())!, botOf(called())!], now = new Date("2032-04-02T19:00:00Z");
    const hers = "<b>Chef Tari (live): un message inventé</b> & la suite";
    const all = [...Object.keys(MESSAGES).map((cause) => textOf(cause, now)), textOf("forhim", now, true), messageForHim(hers, 0, now, true), messageForHim(hers, 2, now, false)];
    expect(all).toHaveLength(16);
    for (const words of all) {
      expect(words.startsWith("<b>Chef Tari (live): ")).toBe(true);
      expect(headed(live, words)).toBe(words);
      expect(headed(demo, words)).toBe(`<b>Chef Tari (demo): ${words.slice("<b>Chef Tari (live): ".length)}`);
    }
    // Her words stay as she wrote them, escaped: only the message's own head is the demo's.
    expect(headed(demo, messageForHim(hers, 0, now, true))).toContain("She said: « &lt;b&gt;Chef Tari (live): un message inventé&lt;/b&gt; &amp; la suite »");
  });

  it("a wish's six pictures and the message with its two buttons: on live, the captions and the words as they were; on the demo the same, each headed", async () => {
    await addHisKey();
    const run = async (e: Env) => {
      const id = await seedTaken("Un souhait inventé : « plus de couleur » <b>&</b> rien d'autre.");
      const tg = stubTelegram();
      expect(await result(id, ready({ note: "A made-up note of the agent's." }), e)).toEqual([200, { ok: true, again: false }]);
      stubTelegram(); // another stand-in: what follows is not this showing's
      expect((await result(id, FAILED, plain()))[0]).toBe(200); // ended: one wish in flight at a time
      unstubTelegram();
      return { id, tg };
    };
    const ref = (id: string) => `${id.slice(0, 8)} · ${COMMIT.slice(0, 7)}`;
    const said = (id: string) => [
      `<b>A wish of hers, drawn</b> — ${ref(id)}`,
      "She said:\n<blockquote>Un souhait inventé : « plus de couleur » &lt;b&gt;&amp;&lt;/b&gt; rien d'autre.</blockquote>",
      "The agent's note:\n<blockquote>A made-up note of the agent's.</blockquote>",
      "Variant <code>essai</code>. The six pictures just above carry the same reference.",
      "<b>Approve</b> approves the pictures only: the live deploy waits for your yes in a session.",
      "Either button works once, for 48 hours.",
    ].join("\n\n");
    const pictures = (id: string) => ["Home — before", "Home — after", "A recipe — before", "A recipe — after", "Her page — before", "Her page — after"].map((p) => `${p} · ${ref(id)}`);

    const live = await run(plain());
    expect(captions(live.tg.calls)).toEqual(pictures(live.id));
    expect(texts(live.tg.calls)).toEqual([said(live.id)]);
    expect(markups(live.tg.calls)).toEqual([["Approve", "Refuse"]]);

    const demo = await run(called());
    expect(captions(demo.tg.calls)).toEqual(pictures(demo.id).map((c) => `Chef Tari (demo): ${c}`));
    expect(texts(demo.tg.calls)).toEqual([`${HTML_HEAD}${said(demo.id)}`]);
    expect(markups(demo.tg.calls)).toEqual([["Approve", "Refuse"]]); // the bot calls the demo: a tap can come back

    // Once the bot calls live — or nothing says whose address it calls — the demo's message is text alone.
    for (const e of [demoEnv({ BOT_CALLS: "live" }), demoEnv()]) {
      const alone = await run(e);
      // …and says so in its last line.
      expect(texts(alone.tg.calls)).toEqual([`${HTML_HEAD}${said(alone.id)}\n\n${NO_BUTTONS}`]);
      expect(NO_BUTTONS).toBe("Demo: nothing to tap here. Buttons work on the live site only.");
      expect(markups(alone.tg.calls)).toEqual([null]);
      expect(captions(alone.tg.calls)).toHaveLength(6);
    }
  });

  it("a wish that could not be done well, and the look she kept: the same words, headed on the demo; the kept look's button only where its tap can come back", async () => {
    await addHisKey();
    const keep = async () => {
      const id = newId();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO look (id, theme, proposed_by) VALUES (?, 'made-up theme', 'agent')").bind(id),
        env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'elle', ?)").bind(JSON.stringify({ look: id })),
      ]);
      return id;
    };
    const dropped = (id: string) => [
      `<b>A wish of hers could not be done well</b> — ${id.slice(0, 8)}`,
      "She said:\n<blockquote>Un souhait inventé qui ne se fait pas.</blockquote>",
      "Stopped at:\n<blockquote>made up</blockquote>",
      "What was tried:\n<blockquote>made up</blockquote>",
      "Nothing is shown to her. Her wish is kept.",
    ].join("\n\n");
    const KEPT = "<b>She kept a new look</b> — the readers see it from now.\n\nOne button puts the look before it back, once, for 7 days.";
    for (const [e, head, button] of [[plain(), "", ["Put the old look back"]], [called(), HTML_HEAD, ["Put the old look back"]], [demoEnv({ BOT_CALLS: "live" }), HTML_HEAD, null]] as const) {
      const wish = await seedTaken("Un souhait inventé qui ne se fait pas.");
      const tg = stubTelegram();
      expect(await result(wish, FAILED, e)).toEqual([200, { ok: true, again: false }]);
      expect(await tellLookKept(e, await keep())).toBe(true);
      // Where the kept look's button is left out, the message ends by saying so; a message that never had one is as it was.
      expect(texts(tg.calls)).toEqual([`${head}${dropped(wish)}`, `${head}${KEPT}${button === null ? `\n\n${NO_BUTTONS}` : ""}`]);
      expect(markups(tg.calls)).toEqual([null, button]);
      unstubTelegram();
    }
  });

  it("an alerte of what stops her: `TELL_HIM` is « oui » on live alone, so the demo tells him of none — and were that value ever on a demo, its message would say « demo », never « live »", async () => {
    const at = new Date("2032-03-10T20:14:00Z");
    await env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', 'made-up-turn', ?, ?)").bind(JSON.stringify({ cause: "plafond du jour", passing: false }), at.toISOString()).run();
    const tg = stubTelegram();
    // The demo's setting lets one kind alone through, which is not this one (test-node/wish-site.test.ts; test/problem.test.ts).
    expect(await tellHim(called(), at)).toBe("nothing");
    expect(await tellHim(demoEnv({ BOT_CALLS: "test", TELL_HIM: "problème" }), at)).toBe("nothing");
    expect(tg.calls).toEqual([]);
    expect(await rows("SELECT id FROM event WHERE kind = 'prévenu' AND json_extract(data, '$.day') = '2032-03-10'")).toEqual([]);
    // With the setting — which no demo has — the head is the demo's.
    expect(await tellHim(demoEnv({ BOT_CALLS: "test", TELL_HIM: "oui" }), at)).toBe("sent");
    expect(texts(tg.calls)).toEqual(["<b>Chef Tari (demo): she has reached today's spending limit</b>\nShe reads that the chat stops until tomorrow. Her messages are kept. Nothing to do, unless you want to raise the limit.\n21:14 in Paris"]);
    // And live's own, a day later, is what it was.
    const next = new Date("2032-03-11T20:14:00Z");
    await env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', 'made-up-turn-2', ?, ?)").bind(JSON.stringify({ cause: "plafond du jour", passing: false }), next.toISOString()).run();
    expect(await tellHim(withBot({ TARI_ENV: "live", TELL_HIM: "oui" }), next)).toBe("sent");
    expect(texts(tg.calls).at(-1)).toBe("<b>Chef Tari (live): she has reached today's spending limit</b>\nShe reads that the chat stops until tomorrow. Her messages are kept. Nothing to do, unless you want to raise the limit.\n21:14 in Paris");
  });
});

describe("a button of the demo's, pressed once the bot serves live (v2.107): it finds nothing there", () => {
  it("a tap whose token live does not hold changes no row and deploys nothing, and is answered « This button no longer works. » — whichever of the three buttons it was", async () => {
    await addHisKey();
    const everything = async () => JSON.stringify(await rows("SELECT (SELECT count(*) FROM approval) AS approvals, (SELECT count(*) FROM approval WHERE used_at IS NOT NULL) AS used, (SELECT count(*) FROM event) AS events, (SELECT count(*) FROM look) AS looks, (SELECT count(*) FROM wish) AS wishes"));
    const before = await everything();
    for (const action of ["ok", "non", "retour"]) {
      const tg = stubTelegram();
      const token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
      expect((await press(`${action}:${token}`, plain())).status).toBe(200);
      expect(tg.calls.filter((c) => c.method === "answerCallbackQuery").map((c) => c.json?.text)).toEqual(["This button no longer works."]);
      expect(tg.calls.filter((c) => c.method !== "answerCallbackQuery")).toEqual([]);
      unstubTelegram();
    }
    expect(await everything()).toBe(before);
  });
});
