// Something that does not work for her: the chat notes it by itself, in her words, with help in the same reply; he is told at
// once, apart from the other causes and their hour; one message every five minutes at most, none lost, a failed send
// tried again; nothing leaves the test copy. Telegram and the model are stand-ins; every word here is made up.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { QUOTE_HER, herWords, tellHim, tellProblems } from "../src/him";
import { newId } from "../src/ids";
import { TOOLS } from "../src/prompt";
import { headed, botOf } from "../src/telegram";
import type { TurnObject } from "../src/turn";
import { WORDS } from "../src/words";
import { ME, addHerKey, alertes, call, chatLines, ended, rows, send, toolResult, turns } from "./helpers";
import { message, stubModel, text, tool } from "./stub-model";
import { stubTelegram, unstubTelegram, withBot, type TgReply } from "./stub-telegram";

beforeAll(() => addHerKey());
afterEach(() => unstubTelegram());

const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
/** With her words, whichever way QUOTE_HER stands; without them is a case of its own. */
const quoting = (e: Env, now: Date) => tellProblems(e, now, true);
const say = (t: string) => ({ body: message([text(t)]) });
const ask = (block: object) => ({ body: message([block], "tool_use") });
const sentTexts = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);
const down = (n: number): Record<string, TgReply[]> => ({ sendMessage: Array.from({ length: n }, () => "network" as const) });

describe("note_wish, its third kind", () => {
  it("something that does not work: her words verbatim, an alerte, and the chat still speaks — help first, then the fixed sentence; it is no wish of hers, and « Mes souhaits » does not list it", async () => {
    expect((TOOLS.find((t) => t.name === "note_wish")!.input_schema.properties as Record<string, { enum?: string[] }>).kind!.enum).toEqual(["souhait", "problème", "pour Guillaume"]);
    expect(WORDS["wish.problem"]).toBe("C'est noté, je préviens Guillaume tout de suite.");
    const before = await (await call(`${ME}api/thread`)).json<{ wishes: number }>();
    const reply = `Une aide inventée. ${WORDS["wish.problem"]}`;
    const stub = stubModel([ask(tool("note_wish", "toolu_p", { words: "made-up: the button does nothing", summary: "made-up summary", kind: "problème" })), say(reply)]);
    const { turn, messageId } = await send("made-up: the button does nothing");
    expect(toolResult(stub.sent[1]!).value).toEqual({ noted: true, end_your_reply_with: WORDS["wish.problem"] });
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect((await chatLines(turn))[0]).toEqual({ text: reply, fixed_id: null }); // a reply of the chat's own: the help is said
    expect(await rows("SELECT kind, text, message_id FROM wish WHERE turn_id = ?", turn)).toEqual([{ kind: "problème", text: "made-up: the button does nothing", message_id: messageId }]);
    expect(await alertes(turn)).toEqual([expect.objectContaining({ cause: "problème", summary: "made-up summary" })]);
    expect((await (await call(`${ME}api/thread`)).json<{ wishes: number }>()).wishes).toBe(before.wishes);
    expect(await (await call(`${ME}souhaits`)).text()).not.toContain("made-up: the button does nothing");
    // The two older kinds are as they were; any other is refused, and nothing is written.
    const other = stubModel([ask(tool("note_wish", "toolu_x", { words: "made up", summary: "made up", kind: "autre" })), say("Made up.")]);
    const odd = await send("made-up odd kind");
    expect(toolResult(other.sent[1]!).is_error).toBe(true);
    expect(await rows("SELECT 1 FROM wish WHERE turn_id = ?", odd.turn)).toEqual([]);
    expect(WORDS["wish.relay"]).toBe("C'est noté pour Guillaume. Si c'est pressé, appelle-le.");
  });
});

describe("he is told at once", () => {
  // The case above noted one of its own, on the real clock: it is marked told, so that each case below owes only its own.
  const forget = () => env.DB.prepare("INSERT INTO event (kind, data, at) SELECT 'problème dit', json_object('upto', coalesce(max(id), 0)), '2000-01-01T00:00:00.000Z' FROM event").run();
  const at = (iso: string) => new Date(iso);
  const plus = (d: Date, minutes: number, seconds = 0) => new Date(d.getTime() + minutes * 60_000 + seconds * 1000);
  /** `answer`: how its turn ended and what the chat said there; by default, well, with the fixed sentence. */
  const problem = async (words: string, when: Date, answer: { status: string; reply: string } = { status: "fait", reply: `Une aide inventée. ${WORDS["wish.problem"]}` }) => {
    const id = newId(), said = newId(), turn = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO turn (id, status, started_at, at) VALUES (?, ?, ?, ?)").bind(turn, answer.status, when.toISOString(), when.toISOString()),
      env.DB.prepare("INSERT INTO message (id, who, text, turn_id, at) VALUES (?, 'chat', ?, ?, ?)").bind(newId(), answer.reply, turn, plus(when, 0, 6).toISOString()),
      env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', ?, ?)").bind(said, words, when.toISOString()),
      env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, turn_id, at) VALUES (?, 'problème', ?, 'made up', ?, ?, ?)").bind(id, words, said, turn, plus(when, 0, 5).toISOString()),
      env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', 'made-up-turn', ?, ?)").bind(JSON.stringify({ cause: "problème", wish: id, summary: "made up" }), plus(when, 0, 5).toISOString()),
    ]);
  };
  const event = (kind: string, data: object, when: Date) =>
    env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES (?, 'elle', ?, ?)").bind(kind, JSON.stringify(data), when.toISOString()).run();

  it("her words escaped and cut as a message for him is, the Paris time, the last button she touched within the hour — and said on one line whatever she wrote", async () => {
    await forget();
    const t = at("2034-01-10T09:00:00Z");
    await event("tap", { tap: "publish" }, plus(t, -2));
    await event("photo", { bytes: 1 }, plus(t, -1)); // not a button
    await event("tap", { tap: "site" }, plus(t, 0, 2)); // after her message: not « before »
    await problem(`le <b>bouton</b> & "rien"\nne se passe ${"x".repeat(300)}`, t);
    const tg = stubTelegram();
    expect(await quoting(live(), plus(t, 0, 10))).toEqual({ did: "sent", again: null });
    const [said] = sentTexts(tg), lines = said!.split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe("<b>Chef Tari (live): something does not work for her</b>");
    expect(lines[1]).toMatch(/^At 10:00 in Paris she said: « le &lt;b&gt;bouton&lt;\/b&gt; &amp; &quot;rien&quot; ne se passe x+… »$/);
    expect(lines[1]!.match(/x+/)![0]).toHaveLength(199 - "le <b>bouton</b> & \"rien\" ne se passe ".length);
    expect(lines[2]).toBe("Last button before that: « Publier », at 09:58");
    expect(lines[3]).toBe("She was told you are being told now. Ask Claude to look.");
    // A button that failed says so; one older than the hour, or none, is not said.
    const u = at("2034-01-11T09:00:00Z");
    await event("erreur", { message: "tap correct: 500", tap: "correct", status: 500 }, plus(u, -1));
    await problem("un mot inventé", u);
    expect((await quoting(live(), plus(u, 1))).did).toBe("sent");
    expect(sentTexts(tg).at(-1)).toContain("\nLast button before that: « Corriger », at 09:59 — it failed\n");
    const v = at("2034-01-12T09:00:00Z");
    await event("tap", { tap: "publish" }, plus(v, -61));
    await problem("un autre mot inventé", v);
    expect((await quoting(live(), plus(v, 1))).did).toBe("sent");
    expect(sentTexts(tg).at(-1)).not.toContain("Last button");
    // The cross above her box has no word: said plainly, touched or failed — and not when « Publier » is what closed the question.
    const cross = async (day: string, kind: string, data: object, ...before: object[]) => {
      const w = at(`${day}T09:00:00Z`);
      for (const one of before) await event("tap", one, plus(w, -2));
      await event(kind, data, plus(w, -1));
      await problem("un mot inventé", w);
      expect((await quoting(live(), plus(w, 1))).did).toBe("sent");
      return sentTexts(tg).at(-1)!.split("\n")[2];
    };
    expect(await cross("2034-01-13", "tap", { tap: "correct-back", line: "made-up" })).toBe("Last button before that: « × » (it closes the question above her box), at 09:59");
    expect(await cross("2034-01-14", "erreur", { message: "tap uncorrect: 500", tap: "uncorrect", status: 500 })).toBe("Last button before that: « × » (it closes the question above her box), at 09:59 — it failed");
    expect(await cross("2034-01-15", "tap", { tap: "correct-back", line: "made-up", by: "publish" }, { tap: "publish" })).toBe("Last button before that: « Publier », at 09:58");
    // « Poser une question » is told by its own words, though its event is on « Corriger »'s road.
    expect(await cross("2034-01-16", "tap", { tap: "correct", line: "made-up", question: true })).toBe("Last button before that: « Poser une question », at 09:59");
    // On a demo that had the setting — none has it — the head would say « demo », as every message of its own does.
    expect(headed(botOf(withBot({ TARI_ENV: "test", DEMO: "oui" } as Partial<Env>))!, said!).split("\n")[0]).toBe("<b>Chef Tari (demo): something does not work for her</b>");
  });

  it("quoted as the site sends it: plain text whatever she typed, accents kept, no preview of an address, 200 characters at most and « … »", async () => {
    await forget();
    const t = at("2034-01-25T09:00:00Z"), tg = stubTelegram();
    expect(QUOTE_HER).toBe(true);
    await problem("ça <i>tourne</i> & *rien* _ne_ vient, là : https://example.test/été œuf", t);
    await tellProblems(live(), t);
    expect(sentTexts(tg)[0]!.split("\n")[1]).toBe("At 10:00 in Paris she said: « ça &lt;i&gt;tourne&lt;/i&gt; &amp; *rien* _ne_ vient, là : https://example.test/été œuf »");
    const long = "é".repeat(201), whole = "è".repeat(200);
    await problem(long, plus(t, 10));
    await problem(whole, plus(t, 11));
    await tellProblems(live(), plus(t, 12));
    expect(sentTexts(tg)[1]!.split("\n").slice(1, 3)).toEqual([`At 10:10 in Paris she said: « ${"é".repeat(199)}… »`, `At 10:11 in Paris she said: « ${whole} »`]); // both quoted, the oldest first
    for (const c of tg.calls) expect(c.json).toMatchObject({ parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });

  it("« She was told » is said only when she was: not after an answer that failed or was cut, nor while it is written, nor when the reply does not say it — nor for several when one was not", async () => {
    await forget();
    const t = at("2034-01-28T09:00:00Z"), tg = stubTelegram(), whole = `Une aide inventée. ${WORDS["wish.problem"]}`;
    const cases = [{ status: "échoué", reply: WORDS["err.chat"] }, { status: "coupé", reply: WORDS["err.chat"] }, { status: "échoué", reply: whole }, { status: "en cours", reply: whole }, { status: "fait", reply: "Une aide inventée, sans la phrase." }];
    for (const [i, answer] of cases.entries()) {
      const when = plus(t, i * 10);
      await problem("un mot inventé", when, answer);
      if (answer.status === "en cours") { // while it is written he is told nothing; at its end, whatever that is, he is
        expect((await quoting(live(), plus(when, 1))).did).toBe("nothing");
        await env.DB.prepare("UPDATE turn SET status = 'coupé' WHERE status = 'en cours'").run(); // one runs at a time
      }
      expect((await quoting(live(), plus(when, 1))).did).toBe("sent");
      expect(sentTexts(tg).at(-1)!.split("\n").at(-1), answer.status).toBe("Ask Claude to look.");
    }
    await problem("un mot inventé", plus(t, 60));
    await problem("un autre", plus(t, 61), cases[0]);
    await tellProblems(live(), plus(t, 62), false);
    expect(sentTexts(tg).at(-1)!.split("\n").at(-1)).toBe("Ask Claude to read it to you.");
    await problem("un mot inventé", plus(t, 70));
    await quoting(live(), plus(t, 71));
    expect(sentTexts(tg).at(-1)!.split("\n").at(-1)).toBe("She was told you are being told now. Ask Claude to look.");
  });

  // What the chat noted, and what she wrote: `hers` is each message her turn took, oldest first; none, a wish with no message stored.
  const notedFrom = async (words: string, hers: string[], when: Date) => {
    const id = newId(), turn = newId(), ids = hers.map(() => newId());
    await env.DB.batch([
      ...hers.flatMap((said, i) => [
        env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', ?, ?)").bind(ids[i]!, said, plus(when, 0, i).toISOString()),
        env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(turn, ids[i]!)]),
      env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, turn_id, at) VALUES (?, 'problème', ?, 'made up', ?, ?, ?)").bind(id, words, ids.at(-1) ?? null, turn, when.toISOString()),
      env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify({ cause: "problème", wish: id, summary: "made up" }), when.toISOString()),
    ]);
  };
  const quoteAt = async (when: Date) => {
    const tg = stubTelegram();
    expect((await quoting(live(), plus(when, 1))).did).toBe("sent");
    return /she said: « (.*) »/.exec(sentTexts(tg).at(-1)!)![1];
  };

  it("an excerpt: noted words found in what she wrote, spaces aside, are quoted as noted — in any message her turn took", async () => {
    await forget();
    const recipe = "alors pour la soupe inventée il faut des carottes ".repeat(8);
    const t = at("2034-11-10T09:00:00Z");
    await notedFrom("le bouton ne fait rien", [`${recipe}et puis le  bouton\nne fait rien`], t);
    expect(await quoteAt(t)).toBe("le bouton ne fait rien");
    const u = at("2034-11-11T09:00:00Z");
    await notedFrom("le bouton ne fait rien", ["le bouton ne fait rien", "et sinon bonjour"], u); // the wish names the last message alone
    expect(await quoteAt(u)).toBe("le bouton ne fait rien");
    const v = at("2034-11-12T09:00:00Z"); // an iPhone types ’, and the noted words may hold '
    await notedFrom("L'image inventée n'est pas là", [`${recipe}Et l’image inventée n’est pas là`], v);
    expect(await quoteAt(v)).toBe("L'image inventée n'est pas là");
  });

  it("found whatever the chat put between her words: a comma, a full stop, a dash — and never inside another word of hers", () => {
    const recipe = "alors pour la soupe inventée il faut six carottes et deux œufs c'est excellent ";
    const quoted = (words: string, hers: string) => (herWords({ words, hers }) === words ? "the noted words" : "what she wrote");
    expect(quoted("Quand j'appuie, le bouton ne fait rien.", `${recipe}et quand j’appuie le bouton ne fait rien voilà`)).toBe("the noted words");
    expect(quoted("le bouton ne fait rien voilà", `${recipe}Le bouton : ne fait rien... voilà`)).toBe("the noted words"); // hers has them, the chat's does not
    expect(quoted("Œufs, c'est excellent", recipe)).toBe("the noted words"); // a letter like another, its capital aside
    for (const [noted, hers] of [["oeufs", "œufs"], ["œufs", "oeufs"], ["Œufs", "OEUFS"]] as const) expect(quoted(`${noted} c'est excellent`, `${recipe}${hers} c'est excellent`), noted).toBe("the noted words"); // one sound, two ways to type it
    expect(quoted("œufs sales", "des oeufs salés et rien ne marche")).toBe("what she wrote"); // the accents still count
    expect(quoted("soupe inventee", recipe)).toBe("what she wrote"); // an accent is hers
    expect(quoted("soupe inventée".normalize("NFD"), recipe)).toBe("the noted words"); // …however it is encoded
    // One short word: as a word of hers, yes; inside « excellent », no — then all she wrote is quoted.
    expect(quoted("Lent.", `${recipe}mais ça rame`)).toBe("what she wrote");
    expect(quoted("Lent.", `${recipe}mais c'est lent`)).toBe("the noted words");
    for (const cut of ["six carottes et deux œ", "c'est excel"]) expect(quoted(cut, recipe), cut).toBe("what she wrote"); // begun as a word of hers, ended inside one
    // A comma or a dot between two digits is part of the number.
    expect(quoted("15 kg de farine", "j'ai mis 1,5 kg de farine et rien ne marche")).toBe("what she wrote");
    expect(quoted("5 kg de farine", "j'ai mis 1.5 kg de farine et rien ne marche")).toBe("what she wrote");
    expect(quoted("J'ai mis 1,5 kg de farine.", "j'ai mis 1,5 kg de farine et rien ne marche")).toBe("the noted words");
    expect(quoted("j'en ai mis 15, rien ne marche", "j'en ai mis 15 rien ne marche")).toBe("the noted words"); // after a number, the chat's comma
    // Two numbers side by side stay two, whatever she put between them, and none is taken without the other.
    for (const [noted, hers] of [["12 l de lait", "1/2 l de lait"], ["23 œufs", "2-3 œufs"], ["23 œufs", "2 3 œufs"], ["3 œufs", "2-3 œufs"], ["j'en mets 1", "j'en mets 1/2 l"]] as const) expect(quoted(noted, `${hers} et rien ne marche`), noted).toBe("what she wrote");
    for (const [noted, hers] of [["1/2 l de lait", "1/2 l de lait"], ["2 à 3 œufs", "2 à 3 œufs"], ["2-3 œufs", "2 - 3 œufs"], ["mets 200 g 150 g", "je mets 200 g, 150 g"]] as const) expect(quoted(noted, `${hers} et rien ne marche`), noted).toBe("the noted words");
    // No letter and no digit: nothing is matched, not even by the sign a heart carries.
    for (const none of ["…", "\u{1F622}", "\u2764\uFE0F"]) expect(quoted(none, `${recipe}${none}`), none).toBe("what she wrote");
  });

  it("reworded: noted words she never wrote are not put in her mouth — what she wrote is quoted, cut at 200 with « … »", async () => {
    await forget();
    const t = at("2034-11-20T09:00:00Z");
    await notedFrom("Le bouton « Publier » est en panne.", ["ça <b>marche</b> pas quand j'appuie"], t);
    expect(await quoteAt(t)).toBe("ça &lt;b&gt;marche&lt;/b&gt; pas quand j'appuie");
    const u = at("2034-11-21T09:00:00Z");
    await notedFrom("Rien ne va plus.", ["é".repeat(150), "è".repeat(150)], u);
    expect(await quoteAt(u)).toBe(`${"é".repeat(150)} ${"è".repeat(48)}…`);
  });

  it("two messages of one turn are never joined into words she did not write: she is quoted, both messages, with no mark of ours between them", async () => {
    await forget();
    const t = at("2034-11-24T09:00:00Z");
    await notedFrom("la photo marche pas", ["la photo marche", "pas de sucre inventé"], t);
    expect(await quoteAt(t)).toBe("la photo marche pas de sucre inventé");
    const u = at("2034-11-25T09:00:00Z"); // …and a line break inside one message is still nothing
    await notedFrom("la photo marche pas", ["bonjour", "la photo marche\npas du tout"], u);
    expect(await quoteAt(u)).toBe("la photo marche pas");
    expect(herWords({ words: "un mot inventé", hers: "un\fdeux" })).toBe("un\ndeux");
  });

  it("no message stored, or one of photos alone: the noted words", async () => {
    await forget();
    const t = at("2034-11-28T09:00:00Z");
    await notedFrom("un mot inventé sans message", [], t);
    expect(await quoteAt(t)).toBe("un mot inventé sans message");
    const u = at("2034-11-29T09:00:00Z");
    await notedFrom("un mot inventé sous une photo", [""], u);
    expect(await quoteAt(u)).toBe("un mot inventé sous une photo");
  });

  it("a code she types in her complaint never leaves for Telegram: six digits in a row are hidden, a quantity is not", async () => {
    await forget();
    const t = at("2034-12-10T09:00:00Z"), code = String(9 * 53_087);
    await notedFrom(`mon code ${code} ne marche pas`, [`je mets 200 g 150 g et mon code ${code} ne marche pas`], t);
    expect(await quoteAt(t)).toBe("mon code ······ ne marche pas");
    const u = at("2034-12-11T09:00:00Z");
    await notedFrom("Le code est refusé.", [`je mets 200 g 150 g et ${[...code].join(" ")} ne marche pas`], u);
    expect(await quoteAt(u)).toBe("je mets 200 g 150 g et ······ ne marche pas");
  });

  it("without her words: that something does not work for her, when, and to ask Claude to read it to him — no word, no button of hers; QUOTE_HER alone says which of the two is sent", async () => {
    await forget();
    const t = at("2034-01-20T09:00:00Z"), tg = stubTelegram();
    await event("tap", { tap: "publish" }, plus(t, -2));
    await problem("un mot inventé", t);
    await problem("un second mot inventé", plus(t, 1));
    expect(await tellProblems(live(), plus(t, 2), false)).toEqual({ did: "sent", again: null });
    expect(sentTexts(tg)).toEqual(["<b>Chef Tari (live): something does not work for her</b>\nAt 10:00 in Paris\nAt 10:01 in Paris\nShe was told you are being told now. Ask Claude to read it to you."]);
    // As the site itself calls it, with no word on the matter: the constant's way.
    const u = at("2034-01-21T09:00:00Z");
    await problem("un mot inventé", u);
    await tellProblems(live(), u);
    expect(sentTexts(tg).at(-1)!.includes("un mot inventé")).toBe(QUOTE_HER);
  });

  it("nothing where the setting is not, or the bot", async () => {
    await forget();
    const t = at("2034-02-10T09:00:00Z");
    await problem("un mot inventé", t);
    const tg = stubTelegram();
    for (const e of [withBot({ TARI_ENV: "test" }), withBot({ TARI_ENV: "live", TELL_HIM: "non" }), { ...env, TELL_HIM: "oui", TELEGRAM_BOT_TOKEN: undefined } as Env]) {
      expect(await quoting(e, t)).toEqual({ did: "nothing", again: null });
    }
    expect(tg.calls).toEqual([]);
  });

  it("the test copy, which is the demo: this kind alone goes, headed « (demo) » — nothing else is ever sent from it, and nothing it sends can pass for hers, even without the demo's own setting", async () => {
    await forget();
    const copy = (more: object = {}) => withBot({ TARI_ENV: "test", DEMO: "oui", BOT_CALLS: "test", TELL_HIM: "problème", ...more } as Partial<Env>);
    const t = at("2034-08-10T09:00:00Z"), tg = stubTelegram();
    // Every other cause, each really raised, on its own day: silent there. The same row on live is told: it was a cause.
    const others: [string, object][] = [["cap", { cause: "plafond du jour", passing: false }], ["cut", { cause: "cut", passing: true }], ["failed", { cause: "refusal", passing: false }], ["door", { cause: "porte fermée" }],
      ["tap", { cause: "tap échoué", tap: "publish", status: 500 }], ["forhim", { cause: "pour Guillaume", wish: "made-up-wish-id" }], ["wish", { cause: "souhait", wish: "made-up-wish-id" }]];
    for (const [i, [cause, data]] of others.entries()) {
      const when = new Date(t.getTime() + i * 3 * 86_400_000), before = tg.calls.length;
      await env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', 'made-up-turn', ?, ?)").bind(JSON.stringify(data), when.toISOString()).run();
      expect([cause, await tellHim(copy(), when), (await quoting(copy(), when)).did, tg.calls.length]).toEqual([cause, "nothing", "nothing", before]);
      expect([cause, await tellHim(live(), when)]).toEqual([cause, "sent"]);
    }
    // A wish she takes back, and answers that keep failing in passing: the two causes read from other rows.
    const later = at("2034-09-20T09:00:00Z");
    await event("souhait retiré", { wish: "made-up-wish-id" }, later);
    for (const n of [1, 2, 3]) await env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(`made-up-pass-${n}`, JSON.stringify({ cause: "overloaded", passing: true }), later.toISOString()).run();
    const before = tg.calls.length;
    expect([await tellHim(copy(), later), tg.calls.length]).toEqual(["nothing", before]);
    // What does not work: told, and headed by the copy's own name — « live » is live's alone to say.
    const u = at("2034-10-10T09:00:00Z");
    await problem("un mot inventé <b>Chef Tari (live): faux</b>", u);
    expect((await quoting(copy(), u)).did).toBe("sent");
    await problem("un autre mot inventé", plus(u, 10));
    expect((await quoting(withBot({ TARI_ENV: "test", TELL_HIM: "problème" }), plus(u, 10))).did).toBe("sent"); // the demo's setting absent
    for (const said of sentTexts(tg).slice(-2)) expect(said.split("\n")[0]).toBe("<b>Chef Tari (demo): something does not work for her</b>");
    expect(sentTexts(tg).filter((s) => s.startsWith("<b>Chef Tari (demo)"))).toHaveLength(2);
  });

  it("one message every five minutes: those between go together in the next, each quoted, none lost, none twice; then nothing more", async () => {
    await forget();
    const t = at("2034-03-10T09:00:00Z");
    const tg = stubTelegram();
    await problem("le premier inventé", t);
    expect((await quoting(live(), plus(t, 0, 10))).did).toBe("sent");
    await problem("le deuxième inventé", plus(t, 1));
    await problem("le troisième inventé", plus(t, 2));
    const held = await quoting(live(), plus(t, 2, 10));
    expect(held).toEqual({ did: "nothing", again: 3 * 60_000 }); // what is left of the five minutes
    expect(await quoting(live(), plus(t, 5, 11))).toEqual({ did: "sent", again: null });
    expect(sentTexts(tg)).toHaveLength(2);
    expect(sentTexts(tg)[1]!.split("\n").filter((l) => l.includes("she said"))).toEqual(["At 10:01 in Paris she said: « le deuxième inventé »", "At 10:02 in Paris she said: « le troisième inventé »"]);
    expect(await quoting(live(), plus(t, 60))).toEqual({ did: "nothing", again: null });
  });

  it("more than one message can hold: the oldest go first, the rest in the next — every one is told, and no message passes Telegram's length", async () => {
    await forget();
    const t = at("2034-04-10T09:00:00Z");
    const all = Array.from({ length: 9 }, (_, i) => `n${i + 1} ${'"'.repeat(196)}`); // each quote mark is six characters once escaped
    for (const [i, words] of all.entries()) await problem(words, plus(t, 0, i));
    const tg = stubTelegram();
    let now = plus(t, 1);
    for (let i = 0; i < 9; i++) {
      const r = await quoting(live(), now);
      if (r.again === null) break;
      now = new Date(now.getTime() + r.again + 1000);
    }
    const said = sentTexts(tg);
    expect(said.length).toBeGreaterThan(1);
    for (const one of said) expect(one.length).toBeLessThanOrEqual(4096);
    expect(said.join("\n").match(/« n\d/g)).toEqual(all.map((_, i) => `« n${i + 1}`));
  });

  it("a send that fails loses nothing: tried again five minutes later, with what came meanwhile; after three failures in a row, once an hour — and nothing of hers is written in an event or a log", async () => {
    await forget();
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
    const t = at("2034-05-10T09:00:00Z");
    await problem("zzmarqueurzz un", t);
    stubTelegram(down(3));
    expect(await quoting(live(), t)).toEqual({ did: "failed", again: 5 * 60_000 });
    expect((await quoting(live(), plus(t, 3))).did).toBe("nothing");
    expect(await quoting(live(), plus(t, 5))).toEqual({ did: "failed", again: 5 * 60_000 });
    expect(await quoting(live(), plus(t, 10))).toEqual({ did: "failed", again: 60 * 60_000 });
    await problem("zzmarqueurzz deux", plus(t, 20));
    const tg = stubTelegram();
    expect((await quoting(live(), plus(t, 21))).did).toBe("nothing");
    expect((await quoting(live(), plus(t, 70))).did).toBe("sent");
    expect(sentTexts(tg)[0]!.match(/zzmarqueurzz \w+/g)).toEqual(["zzmarqueurzz un", "zzmarqueurzz deux"]);
    expect(await rows("SELECT 1 FROM event WHERE kind LIKE 'problème %' AND data LIKE '%zzmarqueurzz%'")).toEqual([]);
    expect(logged.join("\n")).not.toContain("zzmarqueurzz");
    spy.mockRestore();
  });

  it("apart from the other causes: held by none of their hour, spending none of it — and tellHim says nothing of it", async () => {
    await forget();
    const t = at("2034-06-10T09:00:00Z");
    const tg = stubTelegram();
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', ?, ?)").bind(JSON.stringify({ cause: "porte fermée" }), t.toISOString()).run();
    expect(await tellHim(live(), t)).toBe("sent");
    await problem("un mot inventé", plus(t, 1)); // the hour is held by the door's: it goes all the same
    expect(await tellHim(live(), plus(t, 1, 10))).toBe("nothing");
    expect((await quoting(live(), plus(t, 1, 10))).did).toBe("sent");
    const u = at("2034-06-12T09:00:00Z");
    await problem("un autre mot inventé", u);
    expect((await quoting(live(), plus(u, 0, 10))).did).toBe("sent");
    await env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', ?, ?)").bind(JSON.stringify({ cause: "porte fermée" }), plus(u, 1).toISOString()).run();
    expect(await tellHim(live(), plus(u, 1, 10))).toBe("sent"); // its hour was not spent
    expect(sentTexts(tg)).toHaveLength(4);
  });

  it("two requests at once send one message", async () => {
    await forget();
    const t = at("2034-07-10T09:00:00Z");
    await problem("un mot inventé", t);
    const tg = stubTelegram();
    const both = await Promise.all([quoting(live(), t), quoting(live(), t)]);
    expect(both.map((b) => b.did).sort()).toEqual(["nothing", "sent"]);
    expect(sentTexts(tg)).toHaveLength(1);
  });

  it("whether her page is open or not: the turn that noted it tells him as it ends, and what the five minutes hold back goes by the object's own alarm", async () => {
    await forget();
    // The turn object of the tests has live's settings for this case alone; its clock is the real one.
    const withLive = (work: (o: TurnObject, state: DurableObjectState) => Promise<void>) => runInDurableObject(turns() as unknown as DurableObjectStub<TurnObject>, async (o, state) => {
      const own = o as unknown as { env: Env }, was = own.env;
      own.env = live();
      try { await work(o, state); } finally { own.env = was; await state.storage.deleteAlarm(); }
    });
    const tg = stubTelegram();
    await withLive(async (o, state) => {
      await problem("un mot inventé, page fermée", new Date());
      await o.alarm();
      expect(sentTexts(tg)).toHaveLength(1);
      expect(await state.storage.getAlarm()).toBeNull();
      await problem("un second, dans les cinq minutes", new Date());
      await o.alarm();
      expect(sentTexts(tg)).toHaveLength(1);
      const due = (await state.storage.getAlarm())! - Date.now();
      expect(due).toBeGreaterThan(4 * 60_000);
      expect(due).toBeLessThanOrEqual(5 * 60_000 + 1000);
    });
    // Without the setting, as on the test copy: no alarm is ever set.
    await runInDurableObject(turns() as unknown as DurableObjectStub<TurnObject>, async (o, state) => {
      await o.alarm();
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });
});
