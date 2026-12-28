// Who is asking, as a print and never as an address (design/decisions.md): the address Cloudflare names in
// `CF-Connecting-IP`, written one way, then HMAC-SHA-256 under a key that is in no backup. The address itself goes
// nowhere: no table, no event, no log, no error. The door counts by it (door-count.ts), and « Je l'ai faite » (cooked.ts).
//
// WITH NO ANTHROPIC_API_KEY — a copy on this machine, a version older than its key — there is no print at all: a hash
// under no key could be undone by trying every address, and must never pass for one that cannot. Everyone is then one
// common visitor, the plain words `NO_KEY`, and no address is learned as hers. Signing in works, under a visitor's limits.

import { parisDay } from "./home-row";
import { toHex } from "./ids";

/** Everyone whose address is missing or cannot be read: one common visitor. */
export const NO_ADDRESS = "aucune";
/** Everyone, where there is no key to make a print with. */
export const NO_KEY = "sans clé";

/** `back`: that many days before it. */
export const dayOf = (at: Date, back = 0): string => new Date((parisDay(at) - back) * 86_400_000).toISOString().slice(0, 10);

function fourNumbers(text: string): number[] | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(text)) return null;
  const numbers = text.split(".").map(Number);
  return numbers.every((n) => n < 256) ? numbers : null;
}

/**
 * One address, one writing. IPv4 as it is. IPv6: capitals and « :: » written out, then its first four groups alone, the
 * last 64 bits naming the device; an IPv4 dressed as an IPv6 (`::ffff:1.2.3.4`) is that IPv4. Anything else: `NO_ADDRESS`.
 */
export function plainAddress(given: string | null): string {
  const text = (given ?? "").trim().toLowerCase();
  const four = fourNumbers(text);
  if (four) return four.join(".");
  // Its last 32 bits may be written as an IPv4: they become two groups like the others.
  const dotted = /^(.*:)([^:]*\.[^:]*)$/.exec(text), tail = dotted ? fourNumbers(dotted[2]!) : null;
  if (dotted && !tail) return NO_ADDRESS;
  const whole = tail ? `${dotted![1]}${(tail[0]! * 256 + tail[1]!).toString(16)}:${(tail[2]! * 256 + tail[3]!).toString(16)}` : text;
  const halves = whole.split("::").map((half) => (half === "" ? [] : half.split(":")));
  const written = halves.flat(), missing = 8 - written.length;
  if (halves.length > 2 || !written.every((g) => /^[0-9a-f]{1,4}$/.test(g)) || (halves.length === 2 ? missing < 1 : missing !== 0)) return NO_ADDRESS;
  const groups = [...halves[0]!, ...Array<string>(missing).fill("0"), ...(halves[1] ?? [])].map((g) => parseInt(g, 16));
  if (groups[5] === 0xffff && groups.slice(0, 5).every((g) => g === 0)) return groups.slice(6).flatMap((g) => [g >> 8, g & 255]).join(".");
  return groups.slice(0, 4).map((g) => g.toString(16).padStart(4, "0")).join(":");
}

async function print(env: Env, words: string): Promise<string | null> {
  if (!env.ANTHROPIC_API_KEY) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.ANTHROPIC_API_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(words))));
}

const addressOf = (request: Request) => plainAddress(request.headers.get("cf-connecting-ip"));

/** A visitor for one Paris day and one use: the day after, or for the other use, another print. */
export async function visitor(request: Request, env: Env, use: "porte" | "faite", now: Date): Promise<string> {
  return (await print(env, `${use}|${dayOf(now)}|${addressOf(request)}`)) ?? NO_KEY;
}

/** The print of an address where her kitchen may be opened, the same every day; null when there is no address, or no key. */
export async function home(request: Request, env: Env): Promise<string | null> {
  const address = addressOf(request);
  return address === NO_ADDRESS ? null : print(env, `maison|${address}`);
}
