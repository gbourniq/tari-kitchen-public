// The site's look, read and kept (design/decisions.md): the look is the one named by the newest
// event `look gardé`; none yet, or null put back, is the look as built. Keeping a look, declining one and putting one
// back are each one write of one event — nothing can be half-kept, no `look` row ever changes, and a second tap
// writes nothing. Only a tap's route calls these: no tool does (propose.ts; test-node/look-settings.test.ts).

import { onceId } from "../ids";
import type { Given, LookCard, LookRow } from "./settings";

const ID = /^[0-9a-f]{32}$/;

/** The id of the site's look, as SQL: null — none kept yet, or the look as built put back. */
export const KEPT_LOOK = "(SELECT json_extract(g.data, '$.look') FROM event g WHERE g.kind = 'look gardé' ORDER BY g.id DESC LIMIT 1)";
/** A look she answered « Non merci » to. `look` is a column or a `?n`. */
const DECLINED = (look: string) => `EXISTS (SELECT 1 FROM event d WHERE d.kind = 'tap'
  AND json_extract(d.data, '$.tap') = 'nothanks' AND json_extract(d.data, '$.look') = ${look})`;
/**
 * A look she kept at least once — named by its `look gardé` event, or as the card whose change that
 * event put onto the look kept at that moment (`card`).
 */
const EVER_KEPT = (look: string) => `EXISTS (SELECT 1 FROM event g WHERE g.kind = 'look gardé'
  AND (json_extract(g.data, '$.look') = ${look} OR json_extract(g.data, '$.card') = ${look}))`;
/**
 * A look she kept and HE put back since: an event of his undoes the very look her own « Je garde »
 * on that card had made the site's — which may be the merged one — and she has not kept it again after. The same words
 * stand in wishes.ts, for a wish's card and its line in « Mes souhaits » (test-node/look-settings.test.ts holds the two equal).
 */
const PUT_BACK = (look: string) => `EXISTS (SELECT 1 FROM event u JOIN event k ON k.kind = 'look gardé' AND json_extract(k.data, '$.undoes') IS NULL
  AND (json_extract(k.data, '$.look') = ${look} OR json_extract(k.data, '$.card') = ${look})
  WHERE u.kind = 'look gardé' AND u.who = 'lui' AND json_extract(u.data, '$.undoes') = json_extract(k.data, '$.look')
    AND u.id > (SELECT max(m.id) FROM event m WHERE m.kind = 'look gardé' AND json_extract(m.data, '$.undoes') IS NULL
      AND (json_extract(m.data, '$.look') = ${look} OR json_extract(m.data, '$.card') = ${look})))`;
/**
 * A proposal folded: a newer proposal was made while she had not kept this one. Its card's buttons are
 * gone, as a replaced recipe card's are, and a late tap on it does nothing. A look she kept is never folded.
 */
const REPLACED = (look: string) => `(NOT ${EVER_KEPT(look)} AND EXISTS (SELECT 1 FROM event rp JOIN event rn ON rn.kind = 'look proposé' AND rn.id > rp.id
  WHERE rp.kind = 'look proposé' AND json_extract(rp.data, '$.look') = ${look}
    -- (v2.70) the chat's proposals fold one another; the card of a wish is not folded by them, and folds none
    AND json_extract(rp.data, '$.wish') IS NULL AND json_extract(rn.data, '$.wish') IS NULL
    -- (v2.171) nor is the card of a home a release offers, which folds none either
    AND json_extract(rp.data, '$.offer') IS NULL AND json_extract(rn.data, '$.offer') IS NULL))`;

/** The site's look: the newest kept, or null — the look as built. */
export async function currentLook(env: Env): Promise<LookRow | null> {
  return env.DB.prepare(`SELECT * FROM look WHERE id = ${KEPT_LOOK}`).first<LookRow>();
}

/** One look by its id, kept or not — for the preview of a proposed one; null for anything that is not a look. */
export async function lookById(env: Env, id: unknown): Promise<LookRow | null> {
  if (typeof id !== "string" || !ID.test(id)) return null;
  return env.DB.prepare("SELECT * FROM look WHERE id = ?").bind(id).first<LookRow>();
}

/** Whether the card of this look proposed a cover — another one, or none: only then does its picture draw one. */
export async function proposedCover(env: Env, id: string): Promise<boolean> {
  return (await env.DB.prepare(`SELECT 1 FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ?
    AND json_type(p.data, '$.given.cover') = 'text' LIMIT 1`).bind(id).first()) !== null;
}

/**
 * What became of a tap. `done`: this tap wrote the event. `already`: the site already was as the tap asks — a second
 * tap, or two at once: nothing written. `closed`: the look was declined, folded by a newer proposal, or kept before
 * this « Non merci ».
 * `unknown`: no such look. Only `done` changed anything.
 */
export type Tapped = "done" | "already" | "closed" | "unknown";

async function after(env: Env, wrote: boolean, id: string, same: (kept: string | null, declined: boolean) => Tapped): Promise<Tapped> {
  if (wrote) return "done";
  const row = await env.DB.prepare(`SELECT (SELECT 1 FROM look WHERE id = ?1) AS found, ${KEPT_LOOK} AS kept, ${DECLINED("?1")} AS declined`)
    .bind(id).first<{ found: number | null; kept: string | null; declined: number }>();
  return row?.found ? same(row.kept, row.declined === 1) : "unknown";
}

/**
 * « Je garde »: one event `look gardé` naming the look — the readers see it from then. One statement: written only
 * if the look exists, was not declined, and is not already the site's look, so of two taps one writes.
 */
export async function keepLook(env: Env, lookId: string, who: "elle" | "lui" = "elle"): Promise<Tapped> {
  if (!ID.test(lookId)) return "unknown";
  // « Je garde » puts the card's OWN CHANGE — the settings she named, or the wish's variant — onto the
  // look kept AT THAT MOMENT, never a whole look as it was when the card was made: two cards may be open at once, and
  // keeping one never undoes the other, in either order. When the kept look has not moved since the card was made,
  // the card's own row is already exactly that, and it is the one kept; otherwise the merged look is written, and the
  // event names it with the card it came from.
  const [card, now] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`SELECT l.*, (SELECT p.data FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = l.id ORDER BY p.id LIMIT 1) AS proposed
      FROM look l WHERE l.id = ?`).bind(lookId),
    env.DB.prepare(`SELECT * FROM look WHERE id = ${KEPT_LOOK}`),
  ]);
  const own = card!.results[0] as (LookRow & { proposed: string | null }) | undefined;
  const kept = (now!.results[0] as LookRow | undefined) ?? null;
  const proposal = own?.proposed ? (JSON.parse(own.proposed) as { given?: Given; wish?: string; offer?: string }) : null;
  const merged = own && proposal ? {
    theme: proposal.given?.theme ?? kept?.theme ?? null, title: proposal.given?.title ?? kept?.title ?? null,
    cover_recipe_id: proposal.given?.cover ?? kept?.cover_recipe_id ?? null, text_size: proposal.given?.text_size ?? kept?.text_size ?? null,
    card_style: proposal.given?.card_style ?? kept?.card_style ?? null, variant: proposal.wish ? own.variant : kept?.variant ?? null,
    home: proposal.offer ? own.home : kept?.home ?? null, // a card changes the home only if it proposes one
  } : null;
  const same = !merged || (["theme", "title", "cover_recipe_id", "text_size", "card_style", "variant", "home"] as const).every((c) => (merged[c] ?? null) === (own![c] ?? null));
  if (same) {
    const made = await env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look gardé', ?2, json_object('look', l.id)
      FROM look l WHERE l.id = ?1 AND ${KEPT_LOOK} IS NOT l.id AND NOT ${DECLINED("l.id")} AND NOT ${REPLACED("l.id")}`).bind(lookId, who).run();
    return after(env, made.meta.changes === 1, lookId, (keptNow) => (keptNow === lookId ? "already" : "closed"));
  }
  // The merged look: one row for this card on that kept look, however often the tap arrives; then the event, written
  // only if the card was not kept, declined or folded — so of two taps one writes.
  const mergedId = await onceId(`gardé:${lookId}`, kept?.id ?? "as built");
  const done = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, home, proposed_by, wish_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(mergedId, merged!.theme, merged!.title, merged!.cover_recipe_id, merged!.text_size, merged!.card_style, merged!.variant, merged!.home, own!.proposed_by, own!.wish_id),
    env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look gardé', ?3, json_object('look', ?2, 'card', l.id)
      FROM look l WHERE l.id = ?1 AND NOT ${EVER_KEPT("l.id")} AND NOT ${DECLINED("l.id")} AND NOT ${REPLACED("l.id")}`).bind(lookId, mergedId, who),
  ]);
  if (done[1]!.meta.changes === 1) return "done";
  const again = await env.DB.prepare(`SELECT ${EVER_KEPT("?1")} AS kept`).bind(lookId).first<{ kept: number }>();
  return again?.kept ? "already" : "closed";
}

/** « Non merci »: its tap and nothing else — once, and never for a look she has kept. The site's look is not touched. */
export async function declineLook(env: Env, lookId: string): Promise<Tapped> {
  if (!ID.test(lookId)) return "unknown";
  const made = await env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'tap', 'elle', json_object('tap', 'nothanks', 'look', l.id)
    FROM look l WHERE l.id = ?1 AND NOT ${DECLINED("l.id")} AND NOT ${EVER_KEPT("l.id")} AND NOT ${REPLACED("l.id")}`).bind(lookId).run();
  return after(env, made.meta.changes === 1, lookId, (_kept, declined) => (declined ? "already" : "closed"));
}

/**
 * Putting a look back: one more event `look gardé` naming it — `to` null is the look as built — and the look it
 * undoes, as his button's event does (src/wishes.ts, `undo`). Written only while the site's look is still `from`,
 * the look the caller saw: a second tap, or a tap after she kept another look, writes nothing.
 */
export async function putLookBack(env: Env, from: string, to: string | null, who: "elle" | "lui"): Promise<Tapped> {
  if (!ID.test(from) || (to !== null && !ID.test(to)) || from === to) return "unknown";
  const made = await env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look gardé', ?3, json_object('look', ?2, 'undoes', ?1)
    WHERE ${KEPT_LOOK} IS ?1 AND (?2 IS NULL OR EXISTS (SELECT 1 FROM look WHERE id = ?2))`).bind(from, to, who).run();
  if (made.meta.changes === 1) return "done";
  const kept = await env.DB.prepare(`SELECT ${KEPT_LOOK} AS kept`).first<{ kept: string | null }>();
  return (kept?.kept ?? null) === to ? "already" : "closed";
}

/**
 * The proposals of some turns, oldest first, for her thread's cards: which look, what was asked, in which turn, and
 * what became of it — `ouverte` until she taps or a newer proposal folds it (`remplacée`), `gardée` once she kept it,
 * `annulée` once he put it back since, `refusée`.
 */
export type LookCardState = "ouverte" | "gardée" | "annulée" | "refusée" | "remplacée";
type LookCards = (LookCard & { turnId: string; state: LookCardState })[];
export async function lookCards(env: Env, turnIds: string[]): Promise<LookCards> {
  if (!turnIds.length) return [];
  const { ask: [ask], tell } = lookReading(env, "SELECT value FROM json_each(?)");
  return tell([(await ask!.bind(JSON.stringify(turnIds)).all<Record<string, unknown>>()).results]);
}
/**
 * The same in two halves, for a read made with others (data.ts, `together`); `turns` is SQL: the ids of the turns.
 * `since`: the place her answer begins at, which `turns` then reads as `?1` and `?2` — and with these
 * turns' looks come those made since that instant, as her recipes' cards do.
 */
export function lookReading(env: Env, turns: string, since: { at: string; id: string } | null = null): { ask: D1PreparedStatement[]; tell: (rows: Record<string, unknown>[][]) => LookCards } {
  const look = "json_extract(p.data, '$.look')";
  const which = since ? `(p.turn_id IN (${turns}) OR (p.at >= ?1 AND p.turn_id IS NOT NULL AND json_extract(p.data, '$.wish') IS NULL))` : `p.turn_id IN (${turns})`;
  const ask = env.DB.prepare(`SELECT p.turn_id, p.data, ${DECLINED(look)} AS declined, ${EVER_KEPT(look)} AS kept, ${PUT_BACK(look)} AS undone, ${REPLACED(look)} AS replaced
    FROM event p WHERE p.kind = 'look proposé' AND ${which} ORDER BY p.id`);
  return { ask: [since ? ask.bind(since.at, since.id) : ask],
  tell: ([rows]) => (rows as { turn_id: string; data: string; declined: number; kept: number; undone: number; replaced: number }[]).map((r) => {
    const d = JSON.parse(r.data) as { look: string; given: Given };
    const state: LookCardState = r.undone ? "annulée" : r.kept ? "gardée" : r.declined ? "refusée" : r.replaced ? "remplacée" : "ouverte";
    return { look: d.look, given: d.given, preview: `/?apercu=${d.look}`, turnId: r.turn_id, state };
  }) };
}
