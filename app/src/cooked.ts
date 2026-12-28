// « Je l'ai faite » (design/decisions.md): the readers' half — the page's one script and the touch. Her half,
// the line in her chat, is cooked-line.ts: the readers' pages import this file and never that one.
//
// ON as it ships. The variable `COOKED`, « non », turns it off: no button, no address, no
// line, and every page as it was without it; what was kept stays. Of the visitor: a print that nobody can read back, in
// `comptage` until the next night, never beside the touch itself. The touch is one `event`,
// `cuisiné` — the recipe, its version, the Paris day. To take it out: the two cooked* files,
// page/cooked.mjs, the `cooked.*` words, and their calls in index.ts, readers.ts and her.ts.

import { newId } from "./ids";
import SCRIPT from "./page/cooked.mjs";
import { esc } from "./pages";
import { tie } from "./tie";
import { dayOf } from "./visitor";
import { WORDS } from "./words";

/** Read without a declared type, as the demo's settings are: it is a line of the configuration only once turned off. */
export const cookedOn = (env: object): boolean => (env as { COOKED?: unknown }).COOKED !== "non";

/** Dishes a day, at most, for the whole site (« Limits »). */
export const DISHES_A_DAY = 6;

/** …and by one visitor. */
export const DISHES_A_VISITOR = 2;

export const cookedDay = (at: Date): string => dayOf(at);

export const COOKED_PATH = `/faite-${[...SCRIPT].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.js`;
export const cookedScript = (): Response =>
  new Response(SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });

/** The one tag of a recipe's page, its words on it: the button is MADE by the script, so no script is no button. */
export function cookedTag(): string {
  const words = { button: "fam.cooked", ask: "cooked.ask", yes: "cooked.yes", no: "cooked.no", thanks: "cooked.thanks", only: "cooked.thanks.only", gone: "readers.gone", failed: "avis.failed" } as const;
  return `<script src="${COOKED_PATH}" ${Object.entries(words).map(([k, id]) => `data-${k}="${esc(tie(WORDS[id]))}"`).join(" ")} defer></script>`;
}

/**
 * A touch on a published recipe, by a visitor known by a print alone (visitor.ts). In one batch: a reservation in
 * `comptage`, ONE conditional statement that holds every limit — two dishes a visitor, once a recipe, six dishes for the
 * whole site, each for one Paris day — then the touch, `cuisiné`, written only where that reservation was. So forty at
 * once pass no limit, and neither row is there without the other. `null`: no recipe is on the site at this address,
 * nothing written. `true`: a touch of this dish counts today (this one or an earlier one), she will hear of it. `false`:
 * a limit is reached, nothing written.
 * The day's dishes are looked for among the last twelve touches kept, two days' worth, never among all: a stranger who
 * insists costs the same few rows whatever the years have left there.
 */
export async function cookedTouch(env: Env, slug: string, who: string, now = new Date()): Promise<boolean | null> {
  const day = cookedDay(now), id = newId();
  const today = `(SELECT l.recipe_id FROM (SELECT e.recipe_id, e.data FROM event e WHERE e.kind = 'cuisiné' ORDER BY e.id DESC LIMIT ${2 * DISHES_A_DAY}) l WHERE json_extract(l.data, '$.day') = ?2)`;
  const counted = `r.id IN ${today}`;
  const live = "r.slug = ?1 AND r.state = 'publiée'";
  const [, , found] = await env.DB.batch<{ counted: number }>([
    env.DB.prepare(`INSERT INTO comptage (id, kind, who, what, day, at)
      SELECT ?3, 'faite', ?4, r.id, ?2, ?5 FROM recipe r
      WHERE ${live} AND NOT ${counted}
        AND (SELECT count(*) FROM ${today}) < ${DISHES_A_DAY}
        AND (SELECT count(*) FROM comptage c WHERE c.day = ?2 AND c.kind = 'faite' AND c.who = ?4) < ${DISHES_A_VISITOR}`).bind(slug, day, id, who, now.toISOString()),
    env.DB.prepare(`INSERT INTO event (kind, recipe_id, data)
      SELECT 'cuisiné', r.id, json_object('version', r.published_version, 'day', c.day) FROM comptage c JOIN recipe r ON r.id = c.what WHERE c.id = ?`).bind(id),
    env.DB.prepare(`SELECT ${counted} AS counted FROM recipe r WHERE ${live}`).bind(slug, day),
  ]);
  const row = found!.results[0];
  return row ? row.counted === 1 : null;
}
