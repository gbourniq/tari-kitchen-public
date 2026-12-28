// The stand-in for Telegram (design/architecture.md §17: no test reaches a network): it takes the place of the bot's
// transport, records each call — its method, its JSON or its form — answers `ok` unless a reply is scripted for that
// method, and records each wait instead of waiting. Every token, id and reply here is made up.

import { env } from "cloudflare:workers";
import { useTransportForTests } from "../src/telegram";

export type TgCall = { method: string; url: string; json: Record<string, any> | null; form: FormData | null };
/** A scripted answer for one call of a method, or a connection that fails. */
export type TgReply = { status?: number; body: unknown } | "network";

/** The token is of no real token's shape on purpose. */
export const BOT = {
  TELEGRAM_BOT_TOKEN: "made-up-bot-token-for-the-gate",
  TELEGRAM_WEBHOOK_SECRET: "made-up-webhook-secret-0001",
  TELEGRAM_WEBHOOK_PATH: "made-up-webhook-path-000001",
  TELEGRAM_OWNER_ID: "424242",
};
export const OWNER = 424242;

/** This version's env with the bot's secrets set, and anything more. */
export const withBot = (more: Partial<Env> = {}): Env => ({ ...env, ...BOT, ...more });

export function stubTelegram(replies: Record<string, TgReply[]> = {}) {
  const state = { calls: [] as TgCall[], sleeps: [] as number[] };
  useTransportForTests({
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const method = new URL(request.url).pathname.split("/").at(-1) ?? "";
      const isForm = (request.headers.get("content-type") ?? "").startsWith("multipart/form-data");
      state.calls.push({
        method, url: request.url,
        json: isForm ? null : await request.json<Record<string, any>>(),
        form: isForm ? await request.formData() : null,
      });
      const next = replies[method]?.shift();
      if (next === "network") throw new Error(`a made-up network failure at ${request.url}`);
      const body = next?.body ?? { ok: true, result: true };
      return new Response(JSON.stringify(body), { status: next?.status ?? 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
    sleep: async (ms: number) => {
      state.sleeps.push(ms);
    },
  });
  return state;
}

/** After each test: the real transport back — which, in tests, is a fetch that refuses (test/setup.ts). */
export const unstubTelegram = () => useTransportForTests(undefined);

export const methods = (state: { calls: TgCall[] }) => state.calls.map((c) => c.method);
