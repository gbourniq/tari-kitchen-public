// The Anthropic client (design/architecture.md §8): the official SDK with its own retries off, the failure kinds of
// §6's table, costs in integer micro-dollars rounded up. Only the turn object imports this module: the readers' pages never do.

import Anthropic, { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { isPassing } from "./kinds";

/** Two retries, before any answer only, after 0.5 then 1 s (§6, the failures' table). */
export const RETRY_WAITS_MS = [500, 1000] as const;

/** Dollars per million tokens — so micro-dollars per token. */
// One table for the one model the chat calls: Opus 5.6 is priced as 5.5 was — thinking is billed as output.
const PRICE = { input: 4, output: 20, cacheWrite5m: 5, cacheRead: 0.2 } as const;

export type Failure = { kind: string; passing: boolean; retry: boolean; status: number | null; waitMs: number; detail: string };

let fetchForTests: typeof fetch | undefined;
/** The tests' strict stub stands in for the network here; nothing else sets it. */
export function useFetchForTests(f: typeof fetch | undefined) {
  fetchForTests = f;
}

/** Always passed to the SDK, so it never reads an address from the environment; a loopback one only for browser tests. */
function baseURL(env: Env): string {
  const asked = env.MODEL_BASE_URL;
  return typeof asked === "string" && /^http:\/\/127\.0\.0\.1:\d+$/.test(asked) ? asked : "https://api.anthropic.com";
}

export async function callModel(env: Env, params: Anthropic.MessageCreateParamsNonStreaming, timeoutMs: number) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY ?? null, baseURL: baseURL(env), maxRetries: 0, fetch: fetchForTests });
  return client.messages.create(params, { timeout: timeoutMs, maxRetries: 0 });
}

/** What a failed attempt was, and whether the loop may try again; never a character of the key. */
export function failureOf(e: unknown): Failure {
  const detail = (e instanceof Error ? e.message : String(e)).replace(/sk-ant-[\w-]+/g, "[clé]").slice(0, 300);
  const named = name(e, detail);
  // Whether a failure is passing has one source, the list of kinds (kinds.ts); a retry is this client's own matter.
  return { status: null, waitMs: 0, detail, ...named, passing: isPassing(named.kind) };
}

function name(e: unknown, detail: string): { kind: string; retry: boolean; status?: number; waitMs?: number } {
  if (e instanceof APIConnectionTimeoutError) return { kind: "timeout", retry: false };
  // A connection cut is never retried: a request cut there may still be charged.
  if (e instanceof APIConnectionError) return { kind: "network", retry: false };
  if (!(e instanceof APIError) || typeof e.status !== "number") return { kind: "error", retry: false };
  const status = e.status;
  const body = `${JSON.stringify(e.error ?? null)} ${detail}`;
  const after = Number(e.headers?.get("retry-after") ?? "NaN");
  // The limits are never retried (§6): the workspace's own, the tier's cap, a used-up credit.
  if (status === 400 && /reached your specified (workspace )?API usage limits/.test(body)) return { status, kind: "workspace_limit", retry: false };
  if (status === 429 && body.includes("enforced_spend_limit_reached")) return { status, kind: "tier_cap", retry: false };
  // A used-up credit: its message is known, its status is not — `billing_error` or the message, at any 4xx (research, « (engine) »).
  if (status === 402 || (status < 500 && /credit balance is too low|billing_error/i.test(body))) return { status, kind: "credit_out", retry: false };
  if (status === 529 || body.includes("overloaded_error")) return { status, kind: "overloaded", retry: true };
  if (status >= 500 || status === 408 || status === 409) return { status, kind: "server_error", retry: true };
  if (status === 429) {
    const soon = Number.isFinite(after) && after <= 10;
    return { status, kind: "rate_limit", retry: soon, waitMs: soon ? after * 1000 : 0 };
  }
  if (status === 401 || status === 403) return { status, kind: "auth", retry: false };
  return { status, kind: "bad_request", retry: false };
}

/** A call's cost from its usage, rounded up so the ledger never under-counts. */
export function costMicro(u: Anthropic.Usage): number {
  return Math.ceil(u.input_tokens * PRICE.input + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite5m
    + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + u.output_tokens * PRICE.output);
}

/**
 * The reservation before a call (§8, « The caps »): the input at the 5-minute cache-write price — the highest input
 * price a call can pay here — plus all of `max_tokens` at the output price. The input is counted from above, since
 * nothing is tokenised before the call: one token for each byte of the request's text, image data left out, and each
 * image ⌈w/28⌉ × ⌈h/28⌉ tokens (research, Q3).
 */
export function reservationMicro(textBytes: number, images: { width: number; height: number }[], maxTokens: number): number {
  const imageTokens = images.reduce((sum, i) => sum + Math.ceil(i.width / 28) * Math.ceil(i.height / 28), 0);
  return Math.ceil((textBytes + imageTokens) * PRICE.cacheWrite5m + maxTokens * PRICE.output);
}
