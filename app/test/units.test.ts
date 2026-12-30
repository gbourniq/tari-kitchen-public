// The pure pieces: the JPEG check (design/architecture.md §5), the failure kinds of §6's table that the turn tests
// cannot reach through the stub, and the costs of §8.

import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { onceId, sameInConstantTime } from "../src/ids";
import { cleanJpeg } from "../src/jpeg";
import { LIMIT_KINDS, PASSING_KINDS, isPassing } from "../src/kinds";
import { appleJpeg } from "./apple-jpeg";
import { costMicro, failureOf, reservationMicro } from "../src/model";
import { EXIF, JFIF, fakeJpeg } from "./helpers";

describe("the JPEG check: the server strips, it does not refuse", () => {
  it("reads a JPEG's size from its frame header and leaves a clean one byte for byte", () => {
    const clean = fakeJpeg(2048, 1536, [JFIF]);
    expect(cleanJpeg(clean)).toEqual({ ok: true, width: 2048, height: 1536, bytes: clean });
  });
  it("drops APP1 to APP13, APP15 and COM, keeps APP0, APP2 and APP14, and copies the rest byte for byte", () => {
    const segment = (marker: number) => [0xff, marker, 0x00, 0x04, marker, 0x00];
    const keptOnes = [JFIF, segment(0xe2), segment(0xee)];
    const droppedOnes = [EXIF, ...[0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xeb, 0xec, 0xed, 0xef, 0xfe].map(segment)];
    const mixed = fakeJpeg(640, 480, [keptOnes[0]!, droppedOnes[0]!, keptOnes[1]!, ...droppedOnes.slice(1), keptOnes[2]!]);
    expect(cleanJpeg(mixed)).toEqual({ ok: true, width: 640, height: 480, bytes: fakeJpeg(640, 480, keptOnes) });
  });
  it("a JPEG as Apple's encoder writes it loses its Exif and Photoshop blocks, and nothing else", () => {
    const apple = appleJpeg();
    const text = (b: Uint8Array) => String.fromCharCode(...b);
    expect(text(apple)).toContain("Exif\0\0");
    const cleaned = cleanJpeg(apple);
    expect(cleaned).toMatchObject({ ok: true, width: 64, height: 48 });
    if (!cleaned.ok) return;
    expect(text(cleaned.bytes)).not.toMatch(/Exif|Photoshop/);
    expect(apple.length - cleaned.bytes.length).toBe(2 + 76 + 2 + 56); // the two blocks, each with its marker
    expect(text(cleaned.bytes.subarray(0, 20))).toBe(text(apple.subarray(0, 20))); // SOI and JFIF, kept
    expect(text(cleaned.bytes.subarray(20))).toBe(text(apple.subarray(20 + 78 + 58))); // the rest, byte for byte
    expect(cleanJpeg(cleaned.bytes)).toEqual(cleaned); // cleaning twice changes nothing
  });
  it("refuses anything that is not a whole JPEG header", () => {
    const whole = fakeJpeg(10, 10, [JFIF]);
    for (const bytes of [new Uint8Array([0x89, 0x50, 0x4e, 0x47]), whole.slice(0, 12), new Uint8Array([0xff, 0xd8, 0xff, 0xda])]) {
      expect(cleanJpeg(bytes)).toEqual({ ok: false, reason: "not_jpeg" });
    }
  });
});

describe("the failure kinds", () => {
  const api = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    APIError.generate(status, body as object, "made up", new Headers(headers));
  it.each([
    ["a timeout: passing, never retried", new APIConnectionTimeoutError(), { kind: "timeout", passing: true, retry: false }],
    ["a connection cut: passing, never retried", new APIConnectionError({ message: "made up" }), { kind: "network", passing: true, retry: false }],
    ["408", api(408, {}), { kind: "server_error", passing: true, retry: true }],
    ["409", api(409, {}), { kind: "server_error", passing: true, retry: true }],
    ["429 with retry-after 3 s", api(429, {}, { "retry-after": "3" }), { kind: "rate_limit", passing: true, retry: true, waitMs: 3000 }],
    ["429 with retry-after 30 s", api(429, {}, { "retry-after": "30" }), { kind: "rate_limit", passing: true, retry: false }],
    ["a used-up credit by its type, at any 4xx", api(403, { type: "error", error: { type: "billing_error", message: "made up" } }), { kind: "credit_out", passing: false, retry: false }],
    ["402", api(402, { type: "error", error: { type: "billing_error", message: "made up" } }), { kind: "credit_out", passing: false, retry: false }],
    ["the owner's own limit", api(400, { type: "error", error: { message: "You have reached your specified API usage limits" } }), { kind: "workspace_limit", passing: false }],
  ])("%s", (_, error, want) => {
    expect(failureOf(error)).toMatchObject(want);
  });
  it("« passing » has one source, the list of kinds: each named failure is passing exactly when its kind is on it", () => {
    const named = [new APIConnectionTimeoutError(), new APIConnectionError({ message: "made up" }), new Error("made up"), api(529, {}), api(500, {}),
      api(429, {}), api(401, {}), api(400, {}), api(402, {}), api(400, { error: { message: "You have reached your specified API usage limits" } })];
    const kinds = named.map((e) => failureOf(e));
    expect(kinds.map((f) => f.kind)).toEqual(["timeout", "network", "error", "overloaded", "server_error", "rate_limit", "auth", "bad_request", "credit_out", "workspace_limit"]);
    for (const f of kinds) expect([f.kind, f.passing]).toEqual([f.kind, (PASSING_KINDS as readonly string[]).includes(f.kind)]);
    expect(PASSING_KINDS.filter((k) => !isPassing(k))).toEqual([]);
    expect(LIMIT_KINDS.filter((k) => isPassing(k))).toEqual([]);
    expect([...PASSING_KINDS]).toEqual(["overloaded", "server_error", "rate_limit", "timeout", "network", "error", "cut", "turn object", "schema_enforcement_failed", "sauvegarde refusée", "six appels, message gardé"]);
    expect([...LIMIT_KINDS]).toEqual(["plafond du jour", "workspace_limit", "tier_cap", "credit_out", "clé absente", "auth"]);
  });
  it("never keeps a key in what it records", () => {
    expect(failureOf(new Error("bad sk-ant-api03-made-up-key")).detail).not.toContain("sk-ant");
  });
});

describe("costs, in micro-dollars rounded up", () => {
  it("prices a call's usage: input $4, output $20, a 5-minute cache write $5, a cache read $0.20 per million tokens", () => {
    expect(costMicro({ input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 1, cache_read_input_tokens: 1 } as never)).toBe(30);
    expect(costMicro({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 3 } as never)).toBe(1);
  });
  it("reserves the input at the 5-minute cache-write price and all of max_tokens at the output price", () => {
    // A 2,048 × 1,536 photo is ⌈2048/28⌉ × ⌈1536/28⌉ = 74 × 55 = 4,070 tokens (design/architecture.md §8).
    expect(reservationMicro(1000, [{ width: 2048, height: 1536 }], 8000)).toBe((1000 + 4070) * 5 + 8000 * 20);
  });
});

describe("ids", () => {
  it("a line written once has the same id from the same input, another from another", async () => {
    expect(await onceId("a", "err.chat")).toBe(await onceId("a", "err.chat"));
    expect(await onceId("a", "err.chat")).not.toBe(await onceId("b", "err.chat"));
    expect(await onceId("a", "err.chat")).toMatch(/^[0-9a-f]{32}$/);
  });
  it("compares in constant time, and only equal strings are equal", () => {
    expect(sameInConstantTime("abc", "abc")).toBe(true);
    expect(sameInConstantTime("abc", "abd")).toBe(false);
    expect(sameInConstantTime("abc", "abcd")).toBe(false);
  });
});
