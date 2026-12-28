// An id is 128
// random bits as 32 lower-case hex; any other shape is refused before a query.

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

export function newId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

const ID_SHAPE = /^[0-9a-f]{32}$/;

export function isId(value: unknown): value is string {
  return typeof value === "string" && ID_SHAPE.test(value);
}

/**
 * The id of a line the server writes once for a thing — `err.chat` for a turn, `err.photo.kind` for a photo: the same
 * input always gives the same id, so `INSERT OR IGNORE` makes a second writer, or a second run, write nothing.
 */
export async function onceId(of: string, fixedId: string): Promise<string> {
  return (await sha256Hex(`${of}:${fixedId}`)).slice(0, 32);
}

/** Equal strings, compared in a time that does not depend on where they differ (design/architecture.md §3, §4). */
export function sameInConstantTime(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
