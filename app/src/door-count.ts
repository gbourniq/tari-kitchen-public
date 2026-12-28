// How many codes may be tried at the door, and by whom (design/decisions.md). Three parts, each with its
// own count, so that no stranger's try is ever taken from hers:
//   · `porte`  — a visitor: 5 in a quarter of an hour, 10 in a Paris day, and 20 a day for all of them together. That
//     last figure is the protection: the code has six digits, and whoever has many addresses walks past the others;
//   · `maison` — an address where her kitchen was opened in the last 30 days: 5, 10, and 30 for all of them;
//   · `passe`  — a link he sent her: 5 in all, for 24 hours, or for ten minutes once a right code came through it.
// One order for all: the link, the reserve, the visitor. A link that is dead gives way to the next part, and so does a
// reserve spent for the day; a pause of a quarter of an hour does not, since it opens by itself.
// A try is a row of `comptage` written BEFORE its code is looked at, by one conditional insert that holds every limit
// of its part: a burst cannot pass it, and a Worker that dies in between has spent one try and nothing else. A right
// code gives its row back, by that row's own id: 128 random bits, never used again, so it can only ever be its own.

import { newId, sha256Hex } from "./ids";
import { dayOf, home, visitor } from "./visitor";

type Limits = { quarter: number; day: number; all: number };
const LIMITS: Record<"porte" | "maison", Limits> = { porte: { quarter: 5, day: 10, all: 20 }, maison: { quarter: 5, day: 10, all: 30 } };
export const LINK_TRIES = 5;
const QUARTER_MS = 15 * 60_000;
/** How long a link still opens after a right code came through it. */
const LINK_AFTER_MS = 10 * 60_000;
/** An address counts this many Paris days after her kitchen was last opened there, and is then deleted. */
const ADDRESS_DAYS = 30;

export type Part = { kind: "porte" | "maison" | "passe"; who: string };
/** Whether another code may be tried now: `pause` when the quarter of an hour alone refuses it, `day` when more does. */
export type Doorway = "open" | "pause" | "day";

/** What a link is known by here: its SHA-256. Null for anything that is not shaped as one. */
const linkPrint = async (given: unknown): Promise<string | null> => (typeof given === "string" && /^[0-9a-f]{64}$/.test(given) ? sha256Hex(given) : null);

/**
 * Whose try it may be, in the one order: a link whose end has not passed, the reserve of an address of hers, a visitor's
 * part — the last one is always there. An unknown link counts for nothing.
 */
async function partsOf(request: Request, env: Env, given: unknown, now: Date): Promise<Part[]> {
  const [link, house, who] = await Promise.all([linkPrint(given), home(request, env), visitor(request, env, "porte", now)]);
  const [live, known] = await env.DB.batch([
    env.DB.prepare("SELECT 1 FROM passe WHERE sha256 = ? AND until > ?").bind(link ?? "", now.toISOString()),
    // Only while the sign-in that taught it is not revoked: a lost phone's address goes with its sign-in.
    env.DB.prepare("SELECT 1 FROM adresse a JOIN session s ON s.id = a.session_id AND s.revoked_at IS NULL WHERE a.who = ? AND a.day >= ?").bind(house ?? "", dayOf(now, ADDRESS_DAYS)),
  ]);
  return [
    ...(link && live!.results.length ? [{ kind: "passe", who: link } as const] : []),
    ...(house && known!.results.length ? [{ kind: "maison", who: house } as const] : []),
    { kind: "porte", who },
  ];
}

/** The three counts of a part, as SQL: ?1 its kind, ?2 whose, ?3 the Paris day, ?4 a quarter of an hour ago. A link's five are counted whatever the day. */
const QUARTER = "(SELECT count(*) FROM comptage WHERE kind = ?1 AND who = ?2 AND at > ?4)";
const DAY = "(SELECT count(*) FROM comptage WHERE kind = ?1 AND who = ?2 AND (day = ?3 OR kind = 'passe'))";
const ALL = "(SELECT count(*) FROM comptage WHERE kind = ?1 AND day = ?3)";
type Counts = { quarter: number; day: number; everyone: number };

const counts = (env: Env, { kind, who }: Part, now: Date) =>
  env.DB.prepare(`SELECT ${QUARTER} AS quarter, ${DAY} AS day, ${ALL} AS everyone`).bind(kind, who, dayOf(now), new Date(now.getTime() - QUARTER_MS).toISOString());

function doorway({ kind }: Part, n: Counts): Doorway {
  if (kind === "passe") return n.day >= LINK_TRIES ? "day" : "open";
  const most = LIMITS[kind];
  return n.day >= most.day || n.everyone >= most.all ? "day" : n.quarter >= most.quarter ? "pause" : "open";
}

/** What the door is for these parts, in their order: one whose day is spent gives way to the next; a pause does not. */
async function stateOf(env: Env, parts: Part[], now: Date): Promise<Doorway> {
  const all = await env.DB.batch<Counts>(parts.map((part) => counts(env, part, now)));
  return parts.map((part, i) => doorway(part, all[i]!.results[0]!)).find((state) => state !== "day") ?? "day";
}

/** What the code screen shows: counted, never written. */
export const look = async (request: Request, env: Env, given: string | null, now: Date): Promise<Doorway> => stateOf(env, await partsOf(request, env, given, now), now);

/** The alerte of a day when the site's ceiling is reached, one a Paris day: door-link.ts reads it. */
export const DAY_SPENT = "porte du jour";
/** The visitors' tries of one Paris day, ?1. */
const CEILING = "(SELECT count(*) FROM comptage WHERE kind = 'porte' AND day = ?1)";

/** A try of one part: `id` is its row, null when a limit refused it and nothing was written; `left`, what that part is once it is counted. */
async function take(env: Env, part: Part, now: Date): Promise<{ id: string | null; left: Doorway }> {
  const id = newId(), { kind, who } = part, most = kind === "passe" ? null : LIMITS[kind];
  const room = most
    ? `${QUARTER} < ${most.quarter} AND ${DAY} < ${most.day} AND ${ALL} < ${most.all}`
    : `${DAY} < ${LINK_TRIES} AND EXISTS (SELECT 1 FROM passe WHERE sha256 = ?2 AND until > ?6)`;
  const [wrote, after] = await env.DB.batch<Counts>([
    env.DB.prepare(`INSERT INTO comptage (id, kind, who, day, at) SELECT ?5, ?1, ?2, ?3, ?6 WHERE ${room}`)
      .bind(kind, who, dayOf(now), new Date(now.getTime() - QUARTER_MS).toISOString(), id, now.toISOString()),
    counts(env, part, now),
  ]);
  return { id: wrote!.meta.changes === 1 ? id : null, left: doorway(part, after!.results[0]!) };
}

/**
 * One try reserved, or not: `id` is null when every part refused it and nothing was written. A part that refuses — for
 * the day, or a link that has just died — gives way to the next one here too, so that tries at the same instant follow
 * the screen's order. `left` is what the door is once this try is counted, so that the one which shuts it can say so at
 * once; the last try of a part that gives way says what the next one then allows.
 */
export async function reserve(request: Request, env: Env, given: unknown, now: Date): Promise<{ part: Part; id: string | null; left: Doorway }> {
  const parts = await partsOf(request, env, given, now);
  for (;;) {
    const part = parts.shift()!, { id, left } = await take(env, part, now);
    if (!parts.length || left === "pause") return { part, id, left };
    if (id !== null) return { part, id, left: left === "day" ? await stateOf(env, parts, now) : left };
  }
}

/**
 * The alerte of the day, for the batch of a wrong code: written with the visitor's one that leaves the site's ceiling
 * reached. A right code gives its try back and ends no day; a reserve or a link that is spent still has the next part.
 */
export function dayEnds(env: Env, { kind }: Part, now: Date): D1PreparedStatement[] {
  if (kind !== "porte") return [];
  return [env.DB.prepare(`INSERT INTO event (kind, data, at) SELECT 'alerte', json_object('cause', '${DAY_SPENT}', 'day', ?1), ?2
    WHERE ${CEILING} >= ${LIMITS.porte.all}
      AND NOT EXISTS (SELECT 1 FROM event e WHERE e.kind = 'alerte' AND e.at >= strftime('%Y-%m-%dT%H:%M:%fZ', ?2, '-26 hours') AND json_extract(e.data, '$.cause') = '${DAY_SPENT}' AND json_extract(e.data, '$.day') = ?1)`)
    .bind(dayOf(now), now.toISOString())];
}

/**
 * What a right code gives back, for the batch of its sign-in: its own row. A link that carried it ends ten minutes from
 * now, never later than it was: an answer lost on a weak signal lets her type her code again, and a second right code
 * moves nothing.
 */
export const givenBack = (env: Env, part: Part, id: string, now: Date): D1PreparedStatement[] => [
  env.DB.prepare("DELETE FROM comptage WHERE id = ?").bind(id),
  ...(part.kind === "passe" ? [env.DB.prepare("UPDATE passe SET until = ?2 WHERE sha256 = ?1 AND until > ?2").bind(part.who, new Date(now.getTime() + LINK_AFTER_MS).toISOString())] : []),
];

/** Whether the site's ceiling is truly reached at this instant: what he is told must be true when it leaves. */
export async function dayIsSpent(env: Env, now: Date): Promise<boolean> {
  return (await env.DB.prepare(`SELECT ${CEILING} >= ${LIMITS.porte.all} AS spent`).bind(dayOf(now)).first<{ spent: number }>())!.spent === 1;
}

/**
 * Her kitchen was just opened from here by a live sign-in: this address is hers for thirty days. Behind the answer
 * (index.ts), once a day for an address; one a lost phone taught is taken over by the phone she has. A fault costs her
 * nothing: it is logged by its name alone, since a database's own words could hold what was asked of it.
 */
export async function learnAddress(request: Request, env: Env, session: string, now = new Date()): Promise<void> {
  try {
    const who = await home(request, env);
    if (!who) return;
    await env.DB.prepare(`INSERT INTO adresse (who, session_id, day) VALUES (?1, ?2, ?3)
      ON CONFLICT (who) DO UPDATE SET session_id = excluded.session_id, day = excluded.day
      WHERE adresse.day < excluded.day OR NOT EXISTS (SELECT 1 FROM session s WHERE s.id = adresse.session_id AND s.revoked_at IS NULL)`)
      .bind(who, session, dayOf(now)).run();
  } catch (e) {
    console.error("address not kept", e instanceof Error ? e.name : "thrown");
  }
}

/**
 * Each night, before the export (index.ts): what is past is deleted — the counts of the days before today in Paris, the
 * addresses not opened from for thirty days, the links whose end has passed. A link still alive keeps its tries, made
 * before midnight or not: its five are five in all. These are the only rows of the site that are ever deleted.
 */
export async function forgetPast(env: Env, now: Date): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM passe WHERE until <= ?").bind(now.toISOString()),
    env.DB.prepare("DELETE FROM comptage WHERE day < ? AND NOT (kind = 'passe' AND who IN (SELECT sha256 FROM passe))").bind(dayOf(now)),
    env.DB.prepare("DELETE FROM adresse WHERE day < ?").bind(dayOf(now, ADDRESS_DAYS)),
  ]);
}
