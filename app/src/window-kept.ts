// The windows of the dishes, made once behind an answer and kept as rows (design/decisions.md to E).
// Which photos: those of a dish, in the published version of a recipe on the site — never a paper page, a photo of her
// thread, or a draft; but where her chat wears the living dress, also those of a card still open, one a read of her thread. When: after her « Publier », and one photo a visit of a reader's page, whoever reads. NOBODY WAITS
// FOR IT AND NOTHING FAILS FOR IT: a failure is one event, `fenêtre`, and no row. No page draws with a window yet.
// The readers' pages import this file: it imports neither data.ts nor the model.
//
// The points come from Cloudflare's Images binding (small.ts has its page and its limits): `rgb` is in the binding's
// types and its page does not say it works, so what comes back is measured, and a PNG is asked for and read when it is
// not what was asked. The local binding of Wrangler refuses `rgb`; the true service has not been tried.

import { cleanJpeg } from "./jpeg";
import { readPng } from "./png";
import { Late, smallKey, within } from "./small";
import { METHOD, SIDE, findWindow, type Found } from "./window";

/** How long an answer is waited for. Nobody waits with it, but what runs behind an answer is stopped after 30 s. */
const ASK_MS = 5_000;
/** As in small.ts: a photo that failed is left alone for an hour by this instance; after an answer that never came, all are for ten minutes. */
const AGAIN_MS = 60 * 60_000, REST_MS = 10 * 60_000;
const failed = new Map<string, number>();
let restsUntil = 0;

/** A row that counts: his own always, the method's when it is the one now in the code. */
const COUNTS = (method: string) => `(w.made_by = 'lui' OR w.method = ${method})`;

export type WindowRow = {
  sha256: string; method: number | null; sure: number; x: number | null; y: number | null; w: number | null; h: number | null; r: number | null;
  crop_x: number | null; crop_y: number | null; crop_w: number | null; crop_h: number | null; tone: string | null; made_by: string;
};

/** The one that counts for a photo: the newest of his, else the newest of this method's; null: the whole photo, as when it is not sure. */
export async function windowOf(env: Env, sha: string): Promise<WindowRow | null> {
  return env.DB.prepare(`SELECT sha256, method, sure, x, y, w, h, r, crop_x, crop_y, crop_w, crop_h, tone, made_by FROM photo_window w
    WHERE sha256 = ?1 AND ${COUNTS("?2")} ORDER BY made_by = 'lui' DESC, id DESC LIMIT 1`).bind(sha, METHOD).first<WindowRow>();
}

/** The same for many photos: each with its row that counts; a photo with none is not in the answer. */
const EACH = (method: string) => `SELECT p.id, k.sha256, method, sure, x, y, w, h, r, crop_x, crop_y, crop_w, crop_h, tone, made_by
    FROM photo p JOIN photo_window k ON k.id = (SELECT w.id FROM photo_window w WHERE w.sha256 = p.sha256 AND ${COUNTS(method)} ORDER BY w.made_by = 'lui' DESC, w.id DESC LIMIT 1)`;
const byPhoto = (rows: (WindowRow & { id: string })[]) => new Map(rows.map(({ id, ...row }): [string, WindowRow] => [id, row]));

/** By their ids, in one question. */
export async function windowsOf(env: Env, ids: string[]): Promise<Map<string, WindowRow>> {
  if (!ids.length) return new Map();
  return byPhoto((await env.DB.prepare(`${EACH("?2")} WHERE p.id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids), METHOD).all<WindowRow & { id: string }>()).results);
}

/** All there are, as a reading her thread's one batch takes in (data.ts, `Reading`): which photos its cards name is known only once they are read. `asked` false: no question, none. */
export const windowsReading = (env: Env, asked: boolean) => ({
  ask: asked ? [env.DB.prepare(EACH("?1")).bind(METHOD)] : [],
  tell: (rows: Record<string, unknown>[][]) => byPhoto((rows[0] ?? []) as (WindowRow & { id: string })[]),
});

/** The photos of dishes on the site that no row counts for; `card`: those of that card's recipe alone. */
async function without(env: Env, card: string | null): Promise<{ id: string; sha256: string }[]> {
  const { results } = await env.DB.prepare(`SELECT min(p.id) AS id, p.sha256 FROM recipe r
      JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version,
      json_each(CASE WHEN json_valid(v.body) THEN v.body ELSE '{}' END, '$.photos') h
      JOIN photo p ON p.id = CASE h.type WHEN 'object' THEN json_extract(h.value, '$.id') END
    WHERE r.state = 'publiée' AND (?2 IS NULL OR r.id = (SELECT recipe_id FROM card WHERE id = ?2))
      AND CASE h.type WHEN 'object' THEN json_extract(h.value, '$.kind') END = 'plat' AND p.original = 0 AND p.width IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM photo_window w WHERE w.sha256 = p.sha256 AND ${COUNTS("?1")})
    GROUP BY p.sha256 ORDER BY min(p.rowid)`).bind(METHOD, card).all<{ id: string; sha256: string }>();
  return results;
}

const resting = (sha: string) => Date.now() < restsUntil || Date.now() - (failed.get(sha) ?? -Infinity) < AGAIN_MS;

/** Behind her « Publier »: the windows of that card's recipe, one after the other. Never an error. */
export async function windowsOfCard(env: Env, card: string): Promise<void> {
  try {
    for (const p of await without(env, card)) if (!resting(p.sha256)) await make(env, p);
  } catch (e) { lost(e); }
}

/** The net, behind a reader's page: ONE photo, so that no job ever runs over all of hers. Never an error. */
export async function oneWindow(env: Env): Promise<void> {
  try {
    if (Date.now() < restsUntil) return;
    const next = (await without(env, null)).find((p) => !resting(p.sha256));
    if (next) await make(env, next);
  } catch (e) { lost(e); }
}

/** Behind her thread, where her chat wears the living dress: ONE dish photo of a card of hers that is still open,
 * the newest card's first. The card shows it whole until then, and through its window when she next opens it. Never an error.
 */
export async function oneDraftWindow(env: Env): Promise<void> {
  try {
    if (Date.now() < restsUntil) return;
    const { results } = await env.DB.prepare(`SELECT min(p.id) AS id, p.sha256 FROM card c
        JOIN recipe_version v ON v.recipe_id = c.recipe_id AND v.n = c.version,
        json_each(CASE WHEN json_valid(v.body) THEN v.body ELSE '{}' END, '$.photos') h
        JOIN photo p ON p.id = CASE h.type WHEN 'object' THEN json_extract(h.value, '$.id') END
      WHERE c.kind = 'recette' AND c.state = 'ouverte'
        AND CASE h.type WHEN 'object' THEN json_extract(h.value, '$.kind') END = 'plat' AND p.original = 0 AND p.width IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM photo_window w WHERE w.sha256 = p.sha256 AND ${COUNTS("?1")})
      GROUP BY p.sha256 ORDER BY max(c.rowid) DESC`).bind(METHOD).all<{ id: string; sha256: string }>();
    const next = results.find((p) => !resting(p.sha256));
    if (next) await make(env, next);
  } catch (e) { lost(e); }
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const lost = (e: unknown) => console.error("fenêtre", said(e));

async function make(env: Env, { id, sha256 }: { id: string; sha256: string }): Promise<void> {
  try {
    // The small copy, which her thread has nearly always made; else the large one. None is made here.
    const photo = (await env.FILES.get(smallKey(sha256))) ?? (await env.FILES.get(`photos/${sha256}.jpg`));
    if (!photo) throw new Error("the photo is not in the bucket");
    const { rgb, width, height } = await pointsOf(env, new Uint8Array(await photo.arrayBuffer()));
    await keep(env, sha256, findWindow(rgb, width, height));
  } catch (e) {
    failed.set(sha256, Date.now());
    if (e instanceof Late) restsUntil = Date.now() + REST_MS;
    await tell(env, id, said(e));
  }
}

/** One row, « not sure » like another. Two visits at once may both have worked it out: the second write finds the first's row. */
async function keep(env: Env, sha: string, found: Found): Promise<void> {
  const { window: at, crop } = found.sure ? found : { window: null, crop: null };
  await env.DB.prepare(`INSERT INTO photo_window (sha256, method, sure, x, y, w, h, r, crop_x, crop_y, crop_w, crop_h, tone, made_by)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'méthode' WHERE NOT EXISTS (SELECT 1 FROM photo_window w WHERE w.sha256 = ?1 AND ${COUNTS("?2")})`)
    .bind(sha, METHOD, found.sure ? 1 : 0, at?.x ?? null, at?.y ?? null, at?.w ?? null, at?.h ?? null, at?.r ?? null,
      crop?.x ?? null, crop?.y ?? null, crop?.w ?? null, crop?.h ?? null, found.tone).run();
}

type Points = { rgb: Uint8Array; width: number; height: number };

/** The photo at `SIDE` px on its long side, as RGB: raw if the service gives it so, else out of a PNG. */
export async function pointsOf(env: Env, jpeg: Uint8Array): Promise<Points> {
  const size = cleanJpeg(jpeg);
  if (!size.ok) throw new Error("the stored photo is not a JPEG");
  const ask = (format: "rgb" | "image/png") => within(ASK_MS, (async () => {
    const done = await env.IMAGES.input(new Blob([jpeg as Uint8Array<ArrayBuffer>]).stream()).transform({ width: SIDE, height: SIDE, fit: "scale-down" }).output({ format });
    const answer = done.response();
    if (!answer.ok) throw new Error(`answered ${answer.status}: ${(await answer.text()).slice(0, 150)}`);
    return new Uint8Array(await answer.arrayBuffer());
  })());
  try {
    const rgb = await ask("rgb"), shape = shapeOf(rgb.length, size.width, size.height);
    if (shape) return { rgb, ...shape };
  } catch (e) {
    if (e instanceof Late) throw e; // the service is silent: it is not asked a second time
  }
  const read = await readPng(await ask("image/png"), SIDE);
  if (!shapeOf(read.rgb.length, size.width, size.height, read)) throw new Error(`a copy of ${read.width} × ${read.height} for a photo of ${size.width} × ${size.height}`);
  return read;
}

/**
 * The width and height of a copy that holds `length` bytes, three a point — or null when it is no copy of that photo.
 * The short side may be one point off: how the service rounds it is not said.
 */
function shapeOf(length: number, width: number, height: number, read?: { width: number; height: number }): { width: number; height: number } | null {
  const by = Math.min(1, SIDE / Math.max(width, height)), long = Math.round(Math.max(width, height) * by), short = Math.min(width, height) * by;
  const other = length / 3 / long;
  if (!Number.isInteger(other) || other < 1 || Math.abs(other - short) > 1) return null;
  const shape = width >= height ? { width: long, height: other } : { width: other, height: long };
  return !read || (read.width === shape.width && read.height === shape.height) ? shape : null;
}

/** One event, `fenêtre`, with the cause and the photo's id: one an hour at most for the whole site, as small.ts does. Nothing goes to his phone. */
async function tell(env: Env, id: string, cause: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'fenêtre', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'fenêtre' AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour'))`)
    .bind(JSON.stringify({ cause: cause.slice(0, 200), photo: id })).run();
}
