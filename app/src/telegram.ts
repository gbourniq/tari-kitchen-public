// The site's Telegram bot, as a transport and nothing more: it
// sends to one chat — his — a text with or without buttons, or pictures as one album (an album carries no buttons:
// they are a second message); it answers a press; and it says whether a webhook request is Telegram's and whose
// press it carries. No database here: what a press may do is wishes.ts's.
//
// The bot is optional. TELEGRAM_BOT_TOKEN,
// TELEGRAM_WEBHOOK_SECRET, TELEGRAM_WEBHOOK_PATH, TELEGRAM_OWNER_ID. With any of them missing or misshapen there is
// no bot (`botOf` → null): nothing is sent, the webhook's address does not exist, every other page is untouched.
// The limits are Telegram's own (research/telegram-bot-api.md): a text of 4,096 characters in HTML mode, where
// `<`, `>` and `&` must be escaped; an album of 2 to 10 pictures; a button's data of 64 bytes; one message a second
// in a chat. The token is in every request's address, so no address and no error's text is logged or returned.

//
// ON THE DEMO the bot stays, and what it sends says where it comes from — decided here, in the one place
// every message leaves by, so that no sender can forget it:
//   · every text and every picture's caption is headed « Chef Tari (demo): » (`headed`, below), as live's messages
//     of what stops her are headed « Chef Tari (live): » — he never takes a demo's message for hers;
//   · a button goes out only where its tap can come back: Telegram calls ONE address, named by the demo's setting
//     `BOT_CALLS` (a copy's name). While it names this copy the demo's messages keep their buttons; from the day it
//     names live they are text alone — a tap that would land on live, about a row live has never seen, is worse
//     than none. Absent, it names no copy: text alone.
// Where the setting `DEMO` is absent — live — nothing of this runs: a message is, byte for byte, what its sender wrote.

import { isDemo } from "./demo/setting";
import { sameInConstantTime, sha256Hex } from "./ids";

/** `demo`: only on the demo — whether a tap on a button of this copy's messages can come back to it. */
export type Bot = { token: string; secret: string; path: string; owner: string; demo?: { buttons: boolean } };
export type Button = { text: string; data: string };
export type Picture = { bytes: Uint8Array; type: "image/png" | "image/jpeg"; caption: string };
export type Sent = { ok: true } | { ok: false; why: string };
/** A press: the query's id, the sender's account id as digits, the button's data, and the message it stands under when Telegram names it. */
export type Tap = { id: string; from: string; data: string; message?: number };
export type Received = { status: 404 | 401 } | { status: 200; tap: Tap | null; owner: boolean };

/** One message a second in a chat (Telegram's Bots FAQ), with a margin. */
const PACE_MS = 1_100;
/** What setWebhook allows for `secret_token` — and, here, for the secret path too; never shorter than 16. */
const SECRET_SHAPE = /^[A-Za-z0-9_-]{16,256}$/;

type Transport = { fetch: typeof fetch; sleep: (ms: number) => Promise<void> };
const REAL: Transport = { fetch: (input, init) => fetch(input, init), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };
let transport = REAL;
let lastSendAt = 0;
/** The tests' stand-in for the network and the clock; nothing else sets it. `undefined` puts the real ones back. */
export function useTransportForTests(t: Transport | undefined) {
  transport = t ?? REAL;
  lastSendAt = 0;
}

/** Otherwise none. */
export function botOf(env: Pick<Env, "TELEGRAM_BOT_TOKEN" | "TELEGRAM_WEBHOOK_SECRET" | "TELEGRAM_WEBHOOK_PATH" | "TELEGRAM_OWNER_ID">): Bot | null {
  const [token = "", secret = "", path = "", owner = ""] = [env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_WEBHOOK_SECRET, env.TELEGRAM_WEBHOOK_PATH, env.TELEGRAM_OWNER_ID];
  const whole = /^[^\s/?#]{10,200}$/.test(token) && SECRET_SHAPE.test(secret) && SECRET_SHAPE.test(path) && /^[1-9]\d{0,14}$/.test(owner);
  if (!whole) return null;
  if (!isDemo(env)) return { token, secret, path, owner };
  // The demo's two settings are lines of one block of the configuration: read without a declared type (demo/setting.ts).
  const { BOT_CALLS: calls, TARI_ENV: copy } = env as { BOT_CALLS?: unknown; TARI_ENV?: unknown };
  return { token, secret, path, owner, demo: { buttons: typeof calls === "string" && calls === copy } };
}

/** The last line of a demo's message whose buttons are left out. */
export const NO_BUTTONS = "Demo: nothing to tap here. Buttons work on the live site only.";
/** The head of everything a demo sends him. */
export const DEMO_HEAD = "Chef Tari (demo): ";
/** A head a sender wrote itself, as live's messages of what stops her carry (him.ts): its copy's name. */
const OWN_HEAD = /^<b>Chef Tari \([a-z]+\): /;

/**
 * THE one function that heads a message: on the demo, a text in HTML mode is headed « Chef Tari
 * (demo): » — and a text whose sender headed it for live says « demo » in that head, never both; a caption, which is
 * plain text, takes the same head plainly. On any other copy the words are returned exactly as given.
 */
export function headed(bot: Bot, words: string, kind: "html" | "plain" = "html"): string {
  if (!bot.demo) return words;
  if (kind === "plain") return `${DEMO_HEAD}${words}`;
  return OWN_HEAD.test(words) ? words.replace(OWN_HEAD, `<b>${DEMO_HEAD}`) : `<b>${DEMO_HEAD.trim()}</b> ${words}`;
}

/** For Telegram's HTML mode: the three characters its page names, and the quote mark. */
export function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** A unit is a whole word — « 12 34 56 généré », « … le matin », « … l'autre jour » are no quantity —, a degree or a euro. */
const SIX = /(?<!\d)\d{6}(?!\d)|(?<!\d[\s.-]?)\d(?:[\s.-]?\d){5}(?![\s.-]?\d)(?!\s?(?:(?:g|kg|mg|ml|cl|dl|l|min|minutes|h|euros)(?![\p{L}\p{M}\p{N}'’])|degr|°|€))/giu;

const CODE = String.raw`(?<![\p{L}\p{N}])codes?(?![\p{L}\p{N}])`, RUN = String.raw`(?<!\d)\d(?:[^\p{L}\p{N}]{0,3}\d){5,}`;
const NEAR_CODE = new RegExp(`(?<=${CODE}[^]{0,20})${RUN}|${RUN}(?=[^]{0,20}${CODE})`, "giu");
/** A French number, 06 12 34 56 78 or +33 6 12 34 56 78: ten figures, the same sign or none between its pairs. */
const PHONE = /^(?:0|(?:00)?33[\s.-]?)[1-9]([\s.-]?)\d\d(?:\1\d\d){3}$/;

/**
 * Her words without what may be her code: exactly six digits (door.ts), one space, line break, dot or hyphen between
 * them at most, and not part of a longer run — a telephone number she leaves for him must reach him. Six with nothing
 * between them are hidden whatever stands beside them: « 123456 2 fois », or the code typed twice. Written with
 * something between them, they are left when a unit follows: « 250-300 g », « 100 000 euros ».
 * NEAR THE WORD « code », within twenty characters on either side, any run of six digits or more is hidden, whatever
 * signs stand between them and whatever number it touches: « code 12/34/56 », « 12, 34, 56 », « 19:30 12 34 56 ». A
 * telephone number written as one is left there too. Digits written in letters are not seen.
 * Asked by every message that quotes her, or an agent about her, before it cuts them: a cut could leave five of the six.
 */
export const hideCode = (words: string): string => words.replace(SIX, "······").replace(NEAR_CODE, (run) => (PHONE.test(run) ? run : "······"));

/** Someone's words — hers, or an agent's — as a quotation: cut to `max` UTF-16 units, the larger of the two ways a
 * length is counted (never half of a character), then escaped. */
export function quote(words: string, max: number): string {
  return `<blockquote>${esc(words.length <= max ? words : `${words.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`)}</blockquote>`;
}

/** Two strings compared through their SHA-256, in a time that depends on neither's content or length. */
async function same(a: string, b: string): Promise<boolean> {
  return sameInConstantTime(await sha256Hex(a), await sha256Hex(b));
}

/** One call of the Bot API. Never throws, never sent twice: a cut request may have arrived. */
async function api(bot: Bot, method: string, body: Record<string, unknown> | FormData): Promise<Sent> {
  const init: RequestInit = body instanceof FormData
    ? { method: "POST", body }
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  try {
    const response = await transport.fetch(`https://api.telegram.org/bot${bot.token}/${method}`, { ...init, signal: AbortSignal.timeout(15_000) });
    const answer = (await response.json().catch(() => null)) as { ok?: unknown } | null;
    return answer?.ok === true ? { ok: true } : { ok: false, why: `status ${response.status}` };
  } catch {
    return { ok: false, why: "network" };
  }
}

/** One send a second to his chat: waits out what is left of the second since the last one. */
async function paced(bot: Bot, method: string, body: Record<string, unknown> | FormData): Promise<Sent> {
  const wait = lastSendAt + PACE_MS - Date.now();
  if (wait > 0) await transport.sleep(wait);
  const sent = await api(bot, method, body);
  lastSendAt = Date.now();
  return sent;
}

/** A text to his chat, in HTML mode — whatever is not this code's own words must have gone through `esc` — with at
 * most one row of buttons. `preview` false: an address in it is not opened by Telegram to show what is behind it. `silent`: his phone does not ring. */
export function sendText(bot: Bot, html: string, buttons: Button[] = [], preview = true, silent = false): Promise<Sent> {
  // On the demo a button goes out only while a tap can come back to this copy; otherwise the text alone.
  const shown = bot.demo && !bot.demo.buttons ? [] : buttons;
  // …and a message that would have carried buttons says so in its last line: no button is drawn that nothing would answer.
  const text = shown.length < buttons.length ? `${html}\n\n${NO_BUTTONS}` : html;
  const keyboard = { inline_keyboard: [shown.map((b) => ({ text: b.text, callback_data: b.data }))] };
  return paced(bot, "sendMessage", { chat_id: Number(bot.owner), text: headed(bot, text), parse_mode: "HTML", ...(silent ? { disable_notification: true } : {}), ...(preview ? {} : { link_preview_options: { is_disabled: true } }), ...(shown.length > 0 ? { reply_markup: keyboard } : {}) });
}

/** Two to ten pictures to his chat as one album, each uploaded in the same form with its plain caption. */
export function sendAlbum(bot: Bot, pictures: Picture[]): Promise<Sent> {
  const form = new FormData();
  form.append("chat_id", bot.owner);
  form.append("media", JSON.stringify(pictures.map((p, i) => ({ type: "photo", media: `attach://p${i}`, caption: headed(bot, p.caption, "plain") }))));
  pictures.forEach((p, i) => form.append(`p${i}`, new Blob([p.bytes], { type: p.type }), `p${i}`));
  return paced(bot, "sendMediaGroup", form);
}

/** Every press is answered, so his app stops waiting. */
export function answerTap(bot: Bot, tapId: string, text: string): Promise<Sent> {
  return api(bot, "answerCallbackQuery", text ? { callback_query_id: tapId, text } : { callback_query_id: tapId });
}

/** The buttons under one of its own messages are taken off, its words left as they are: one that can do nothing more must not
 * look alive. */
export function dropButtons(bot: Bot, message: number): Promise<Sent> {
  return api(bot, "editMessageReplyMarkup", { chat_id: Number(bot.owner), message_id: message });
}

/**
 * A request at the webhook's address, checked in this order and no other (v2.29 (c)5):
 *   1. the secret path — wrong: 404, as any address that does not exist;
 *   2. Telegram's own header — missing or wrong: 401; the body is not read before this;
 *   3. only then, whose press it is.
 * Each comparison is in constant time. Anything that is not a press — a message, a misshapen body — is no tap.
 */
export async function receive(request: Request, bot: Bot, path: string): Promise<Received> {
  if (!(await same(path, bot.path))) return { status: 404 };
  if (!(await same(request.headers.get("x-telegram-bot-api-secret-token") ?? "", bot.secret))) return { status: 401 };
  const update = (await request.json().catch(() => null)) as { callback_query?: { id?: unknown; from?: { id?: unknown } | null; data?: unknown; message?: { message_id?: unknown } | null } | null } | null;
  const query = update?.callback_query;
  const from = query?.from?.id;
  if (!query || typeof query.id !== "string" || typeof from !== "number" || !Number.isSafeInteger(from)) return { status: 200, tap: null, owner: false };
  const under = query.message?.message_id;
  const tap: Tap = { id: query.id, from: String(from), data: typeof query.data === "string" ? query.data.slice(0, 64) : "", ...(typeof under === "number" && Number.isSafeInteger(under) ? { message: under } : {}) };
  return { status: 200, tap, owner: await same(tap.from, bot.owner) };
}
