// Shared by the wish loop's tests: his made-up key, the runner's two calls and a press as Telegram sends it — each
// through the Worker's own entry, so the routes of src/index.ts are what is tested — and made-up wishes put in a
// given state. Nothing here is hers or his.

import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import { anon, rows } from "./helpers";
import { BOT, OWNER, type TgCall, stubTelegram, withBot } from "./stub-telegram";

/** A made-up key of his key's shape: 43 URL-safe characters. */
export const HIS_KEY = "aMadeUpOwnerKey_neverHis_000000000000000000";
export const COMMIT = "c0ffee0000000000000000000000000000000001";
export const OTHER_COMMIT = "c0ffee0000000000000000000000000000000002";
/** A made-up hash of a variant's file, of a SHA-256's shape. */
export const FILE_SHA = "f11e".repeat(16);
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
export const NOTHING = "This button no longer works."; // unknown, used or expired: one notice
export const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

export async function addHisKey(key = HIS_KEY) {
  await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who) VALUES (?, 'lui')").bind(await sha256Hex(key)).run();
}

/** The runner's call: `path` is what follows /o/<key>/. */
export const runner = (path: string, e: Env, init: RequestInit = { method: "POST" }, key = HIS_KEY) => anon(`/o/${key}/${path}`, init, e);

/** CLAIM, and its answer's `work`. */
export const claim = async (e: Env) => (await (await runner("souhaits", e)).json<{ work: Record<string, any> | null }>()).work;

/** RESULT for a wish: the status and the JSON answered. */
export async function result(wishId: string, body: unknown, e: Env): Promise<[number, Record<string, any>]> {
  const res = await runner(`souhaits/${wishId}`, e, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return [res.status, await res.json<Record<string, any>>()];
}

/** A "ready" report: the commit, the variant, six made-up pictures unless told otherwise. */
export const ready = (more: Record<string, unknown> = {}) =>
  ({ result: "ready", commit: COMMIT, variant: "essai", sha256: FILE_SHA, images: [PNG, PNG, JPEG, PNG, PNG, JPEG].map(base64), ...more });
export const FAILED = { result: "failed", stage: "made up", tried: "made up" };
export const LIVE = { result: "live", commit: COMMIT, variant: "essai" };

/** A made-up wish, waiting. `at` places it among the others: the oldest is handed out first. */
export async function seedWish(text = "Un souhait inventé pour le test.", kind = "souhait", at = new Date().toISOString()): Promise<string> {
  const id = newId();
  await env.DB.prepare("INSERT INTO wish (id, kind, text, summary, at) VALUES (?, ?, ?, 'a made-up summary', ?)").bind(id, kind, text, at).run();
  return id;
}

/** The same wish as taken by the runner — on a day long past, so it does not count among today's three. */
export async function seedTaken(text?: string, at?: string): Promise<string> {
  const id = await seedWish(text, "souhait", at);
  await env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait pris', 'lui', ?, '2020-01-01T00:00:00.000Z')")
    .bind(JSON.stringify({ wish: id, claim: newId() })).run();
  return id;
}

/** The buttons of the last message sent with any: their callback data, in order. */
export function buttonsOf(calls: TgCall[]): string[] {
  const sent = calls.filter((c) => c.method === "sendMessage" && c.json?.reply_markup).at(-1);
  return (sent?.json?.reply_markup.inline_keyboard[0] as { callback_data: string }[] | undefined ?? []).map((b) => b.callback_data);
}

/** A wish taken, then shown to him by a "ready" report: its id and the two buttons' data, « ok:<token> » and « non:<token> ». */
export async function seedShown(text?: string, e: Env = withBot()) {
  await addHisKey();
  const id = await seedTaken(text);
  const tg = stubTelegram();
  expect(await result(id, ready(), e)).toEqual([200, { ok: true, again: false }]);
  const [approve = "", refuse = ""] = buttonsOf(tg.calls);
  expect(approve).toMatch(/^ok:[0-9a-f]{32}$/);
  expect(refuse).toBe(`non:${approve.slice(3)}`);
  return { id, approve, refuse, token: approve.slice(3) };
}

/** A press as Telegram delivers it: at the secret path, with its header, from an account. */
export function press(data: string, e: Env, more: { from?: number; path?: string; secret?: string | null; id?: string; message?: number } = {}): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const secret = more.secret === undefined ? BOT.TELEGRAM_WEBHOOK_SECRET : more.secret;
  if (secret !== null) headers["x-telegram-bot-api-secret-token"] = secret;
  const update = { update_id: 1, callback_query: { id: more.id ?? "a-made-up-query", from: { id: more.from ?? OWNER, is_bot: false }, data, ...(more.message === undefined ? {} : { message: { message_id: more.message, date: 1, chat: { id: OWNER, type: "private" } } }) } };
  return anon(`/tg/${more.path ?? BOT.TELEGRAM_WEBHOOK_PATH}`, { method: "POST", headers, body: JSON.stringify(update) }, e);
}

/** A wish's states so far, oldest first. */
export async function states(wishId: string): Promise<string[]> {
  return (await rows<{ kind: string }>("SELECT kind FROM event WHERE kind LIKE 'souhait %' AND json_extract(data, '$.wish') = ? ORDER BY id", wishId))
    .map((r) => r.kind);
}

export const count = async (table: string) => (await rows<{ n: number }>(`SELECT count(*) AS n FROM ${table}`))[0]!.n;

/** Every row of the tables the loop may write, as one text: equal before and after means nothing changed. */
export const written = async () => JSON.stringify([await rows("SELECT * FROM event ORDER BY id"), await rows("SELECT * FROM approval ORDER BY id"), await rows("SELECT * FROM look ORDER BY id")]);

/** What each press was answered: the text of every answerCallbackQuery, undefined when it carried none. */
export const answers = (calls: TgCall[]) => calls.filter((c) => c.method === "answerCallbackQuery").map((c) => c.json?.text as string | undefined);

/** What he reads of this copy's state under his key, `/o/<key>/sante` (src/health.ts). */
export async function state(e: Env = env): Promise<Record<string, unknown>> {
  await addHisKey();
  const res = await runner("sante", e, { method: "GET" });
  expect(res.status).toBe(200);
  return res.json<Record<string, unknown>>();
}
