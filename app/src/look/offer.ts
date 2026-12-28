// Another home, offered to her once by a release (design/decisions.md): the look she has kept with this
// home, the event that names it, a line of the chat and its card. Made at a read of her thread, as the card of a wish is
// (wishes.ts, `showHerWishes`): no command on her database, no turn, no word from the model. While HOME_OFFER is empty
// not one question is asked. What she answers is kept.ts's; « Non merci » is final, since an offer is never made twice.

import { onceId } from "../ids";
import { HOME_OFFER } from "./home-offer";
import { KEPT_LOOK } from "./kept";

let offered: string = HOME_OFFER;
/** For the tests alone, as model.ts's `useFetchForTests`: the constant is empty in the code. */
export const offerForTests = (name: string): void => { offered = name; };

/** The ruling gives no figure: this one is the builder's. */
const FIRST_DAYS = 7;
/** Before that many recipes on her site have a photo of their dish, the home offered would draw today's (living.ts). */
export const DISHES_FROM = 4;

/** Whether the offer of `?1` is still to be made. */
const DUE = `NOT EXISTS (SELECT 1 FROM event o WHERE o.kind = 'look proposé' AND json_extract(o.data, '$.offer') = ?1)
  AND (SELECT min(m.at) FROM message m WHERE m.who = 'elle') < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${FIRST_DAYS} days')
  AND (SELECT count(*) FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version WHERE r.state = 'publiée'
    AND EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(v.body) THEN v.body ELSE '{}' END, '$.photos') h
      WHERE CASE h.type WHEN 'object' THEN json_extract(h.value, '$.kind') END = 'plat')) >= ${DISHES_FROM}`;

/** Asked beside the thread's first questions (her.ts): one, and none at all while nothing is offered. */
export const offerDue = (env: Env): D1PreparedStatement[] => (offered ? [env.DB.prepare(`SELECT 1 AS due WHERE ${DUE}`).bind(offered)] : []);

/** The offer, once however many reads arrive together: every id follows from the home's name, and the event is asked again as it is written. */
export async function makeOffer(env: Env, line: string): Promise<void> {
  await write(env, line).catch((e) => console.error("offer", e instanceof Error ? e.message : String(e))); // her thread is answered all the same
}
async function write(env: Env, line: string): Promise<void> {
  const [lookId, messageId] = [await onceId(`offre:${offered}`, "look"), await onceId(`offre:${offered}`, "offer.ready")];
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, home, proposed_by)
      SELECT ?2, k.theme, k.title, k.cover_recipe_id, k.text_size, k.card_style, k.variant, ?1, 'lui'
      FROM (SELECT 1) AS one LEFT JOIN look k ON k.id = ${KEPT_LOOK} WHERE ${DUE}`).bind(offered, lookId),
    env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id) SELECT ?2, 'chat', ?3, 'offer.ready' WHERE ${DUE}`).bind(offered, messageId, line),
    env.DB.prepare(`INSERT INTO event (kind, who, data) SELECT 'look proposé', 'lui', json_object('look', ?2, 'given', json('{}'), 'offer', ?1, 'message', ?3)
      WHERE ${DUE}`).bind(offered, lookId, messageId),
  ]);
}
