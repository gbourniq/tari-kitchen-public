// `propose_look`, run (design/decisions.md, v2.35): the five settings at once,
// each given or null → one proposed `look` row — the site's look with the given settings changed — and what her card
// needs. A tool never approves: this file writes no kept look and cannot; only her tap does (kept.ts). Append-only,
// one batch, and the same call in the same turn writes nothing twice. A newer proposal folds the open one (kept.ts).

import { onceId } from "../ids";
import * as recipes from "../recipes";
import { KEPT_LOOK } from "./kept";
import { COLUMN, ROW_BACK, SETTINGS, checkLook, type LookCard } from "./settings";

export type Proposed = { card: LookCard; note: string } | { refused: string };

/**
 * The tool's run: `input` as the model sent it, `turnId` the turn it runs in. Refused — nothing written — for any
 * value the settings do not hold, for a call that gives nothing, and for a cover that is not a published recipe of
 * hers with a photo of the dish to show. A setting given as null keeps the value of the look she has kept.
 */
export async function proposeLook(env: Env, input: Record<string, unknown>, turnId: string): Promise<Proposed> {
  const checked = checkLook(input);
  if ("refused" in checked) return checked;
  const { given } = checked;
  if (given.cover && given.cover !== ROW_BACK) {
    const recipe = (await recipes.published(env)).find((r) => r.id === given.cover);
    if (!recipe) return { refused: "cover: this is not a published recipe of hers" };
    // Only a photo of the dish goes at the top of the home, never a paper page (design/look.md, « The five settings, drawn »).
    if (!recipe.photos.some((p) => p.kind === "plat")) return { refused: "cover: this recipe has no photo of the dish on her site" };
  }
  // The same settings in the same turn are the same look: a call made twice writes one row and one event.
  const asked = JSON.stringify(SETTINGS.map((s) => given[s] ?? null));
  const id = await onceId(`look:${asked}`, turnId);
  const values = SETTINGS.map((s, i) => `coalesce(?${i + 2}, k.${COLUMN[s]})`).join(", ");
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO look (id, ${SETTINGS.map((s) => COLUMN[s]).join(", ")}, variant, home, proposed_by)
      SELECT ?1, ${values}, k.variant, k.home, 'elle' FROM (SELECT 1) AS one LEFT JOIN look k ON k.id = ${KEPT_LOOK}`)
      .bind(id, ...SETTINGS.map((s) => given[s] ?? null)),
    env.DB.prepare(`INSERT INTO event (kind, who, turn_id, data) SELECT 'look proposé', 'elle', ?2, json_object('look', ?1, 'given', json(?3))
      WHERE NOT EXISTS (SELECT 1 FROM event p WHERE p.kind = 'look proposé' AND json_extract(p.data, '$.look') = ?1)`).bind(id, turnId, JSON.stringify(given)),
  ]);
  return {
    card: { look: id, given, preview: `/?apercu=${id}` },
    note: "The card is shown: her own site with this change, in place of any card of a look she had not answered. Nothing changes on her site before her tap.",
  };
}
