// The recipes' half of the data module (design/architecture.md §5): with data.ts, the only code holding the D1
// binding. A recipe, its versions and their bodies read field by field; the cards; the wishes; which recipes a turn
// touched; the « À compléter » query. Every change appends a version — nothing is rewritten, nothing deleted — and
// each tool's writes go in one db.batch(), all or nothing, with its `turn_recipe` row.

import { isPlaceholder } from "./kinds";
import { ANSWERED, NOT_TAKEN_BACK, PHOTOS_ONLINE, PHOTOS_OUT, THREAD_TURNS, WHOLE, alone, tapFailed, together, type AfterReply, type Begin, type Reading } from "./data";
import { newId, onceId } from "./ids";
import { howMuchOf, pieceOf } from "./quantity";
import { WORDS } from "./words";

/** Five photos a recipe at most. */
export const MAX_PHOTOS = 5;
/** The fields the chat may ask for, in the order of design/conversation.md §3.7. */
export const GAP_FIELDS = ["unsure", "ingredients", "steps", "serves", "time", "dish_photo", "tip", "story"] as const;
export type GapField = (typeof GAP_FIELDS)[number];
export const PHOTO_KINDS = ["plat", "recette papier"] as const;

export type Ingredient = { text: string; unsure: boolean };
export type PhotoRef = { id: string; kind: string | null };
export type Later = { asked: number; later: number; last_asked: string | null };
export type Body = {
  title: string; category: string; serves: string; time: string; ingredients: Ingredient[]; steps: string[];
  tip: string; story: string; photos: PhotoRef[]; later: Partial<Record<GapField, Later>>; words: string[];
};
export type RecipeRow = {
  id: string; state: string; ever_published: number; latest_version: number; published_version: number | null;
  slug: string | null; body: Body; raw: Record<string, unknown>; version_at: string;
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const count = (v: unknown) => (typeof v === "number" && v > 0 ? Math.floor(v) : 0);

/**
 * A body read field by field (§5): a field it lacks is a gap, a field the spine does not know is left where it is.
 * The skeleton's bodies (`title`, `recipe` as free text, `words`, `photos`) read as a recipe with gaps.
 */
/**
 * A version's body as stored. A row whose body is not a JSON object — `null`, a list, text that does not parse, as a
 * restore or a hand-made row could leave it — reads as a recipe with nothing in it, never as a crash of her chat.
 */
export function bodyOf(stored: unknown): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(String(stored));
    return raw !== null && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function readBody(raw: Record<string, unknown>): Body {
  return {
    title: str(raw.title), category: str(raw.category), serves: str(raw.serves), time: str(raw.time),
    ingredients: list(raw.ingredients).flatMap((i) => {
      const text = str(typeof i === "string" ? i : (i as Ingredient | null)?.text);
      return text ? [{ text, unsure: typeof i === "object" && (i as Ingredient).unsure === true }] : [];
    }),
    steps: list(raw.steps).map(str).filter(Boolean),
    tip: str(raw.tip), story: str(raw.story),
    photos: list(raw.photos).flatMap((p) => {
      const id = str((p as PhotoRef | null)?.id);
      return id ? [{ id, kind: str((p as PhotoRef).kind) || null }] : [];
    }),
    later: {}, // never read from a body: the counts are events (laterOf, below); an older body's `later` is ignored
    words: (typeof raw.words === "string" ? [raw.words] : list(raw.words)).map(str).filter(Boolean),
  };
}

/** A duration in a step: « 40 minutes », « 20 min », « 1 h 30 », « 2 heures » — a figure, then minutes or hours. */
export const DURATION = /\d\s*(?:min(?:ute)?s?|mn|h|heures?)(?![\p{L}\d°])/iu;

/** What a recipe still lacks, in the order the chat asks (design/conversation.md §3.7). */
export function missing(body: Body, raw: Record<string, unknown> = {}): GapField[] {
  const has: Record<GapField, boolean> = {
    // (Not in her own messages, kept with the recipe: the mark she has copied there would never be settled.)
    unsure: !body.ingredients.some((i) => i.unsure) && !JSON.stringify({ ...raw, words: null }).includes("(à vérifier)"),
    ingredients: body.ingredients.length > 0,
    steps: body.steps.length > 0,
    serves: body.serves !== "",
    // A step that already says how long — a figure with minutes or hours — and the recipe is not
    // counted as lacking its time, nor asked for it: the field stays empty, and no total is made up from the steps.
    time: body.time !== "" || body.steps.some((step) => DURATION.test(step)),
    // Asked only when a paper page is all there is (§6, row 6).
    dish_photo: !body.photos.some((p) => p.kind === "recette papier") || body.photos.some((p) => p.kind === "plat"),
    tip: body.tip !== "",
    story: body.story !== "",
  };
  // A copy of an example (src/examples/): nobody asks her about what she did not write — neither its time, nor for how
  // many, nor a tip, nor a story. A photo of her own dish is the one thing it waits for, since it came with none.
  if (copiedFrom(raw)) Object.assign(has, { serves: true, time: true, tip: true, story: true, dish_photo: body.photos.some((p) => p.kind === "plat") });
  return GAP_FIELDS.filter((f) => !has[f]);
}

/** The example a recipe was copied from, by its id, kept in every version's body; null for a recipe she gave. */
export const copiedFrom = (raw: Record<string, unknown>): string | null => (typeof raw.example === "string" && raw.example ? raw.example : null);

/** Whether the chat may still ask a field unprompted: never after two « plus tard »; her tip and the story once. */
export function askable(field: GapField, body: Body): boolean {
  const l = body.later[field];
  if (!l) return true;
  return l.later < 2 && !((field === "tip" || field === "story") && l.asked >= 1);
}

const RECIPES = `SELECT r.id, r.state, r.ever_published, r.latest_version, r.published_version, r.slug, v.body, v.at AS version_at
  FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version`;

function asRecipe(row: Record<string, unknown>, later: Map<string, Body["later"]>): RecipeRow {
  const raw = bodyOf(row.body);
  return { ...(row as unknown as RecipeRow), raw, body: { ...readBody(raw), later: later.get(row.id as string) ?? {} } };
}

/**
 * The « plus tard » counts (§5 and design/decisions.md v2.22): history, not a version. Each one `save_draft` gives is an event
 * `plus tard`; what the chat is shown and « ne plus demander » read the newest one for a recipe and a field — derived
 * here at each read, never stored in a body.
 */
const LATER = "SELECT recipe_id, data FROM event WHERE kind = 'plus tard' AND (?1 IS NULL OR recipe_id = ?1) ORDER BY id";

function laterOf(rows: Record<string, unknown>[]): Map<string, Body["later"]> {
  const out = new Map<string, Body["later"]>();
  for (const row of rows) {
    const d = JSON.parse(row.data as string) as { field?: unknown; asked?: unknown; later?: unknown; last_asked?: unknown };
    if (!(GAP_FIELDS as readonly unknown[]).includes(d.field)) continue;
    const of = out.get(row.recipe_id as string) ?? {};
    of[d.field as GapField] = { asked: count(d.asked), later: count(d.later), last_asked: str(d.last_asked) || null };
    out.set(row.recipe_id as string, of);
  }
  return out;
}

/** The events of one save's `later` entries, for the batch that writes them. */
function laterEvents(env: Env, turnId: string, recipeId: string, later: Body["later"]) {
  return Object.entries(later).map(([field, l]) =>
    env.DB.prepare("INSERT INTO event (kind, turn_id, recipe_id, data) VALUES ('plus tard', ?, ?, ?)").bind(turnId, recipeId, JSON.stringify({ field, ...l })));
}

/** A save that gives `later` alone: the events, and nothing more — no version, no card, no tie to the turn. */
export async function addLater(env: Env, turnId: string, recipeId: string, later: Body["later"]) {
  const events = laterEvents(env, turnId, recipeId, later);
  if (events.length) await env.DB.batch(events);
}

// --- what the readers read (§3, §4): a published recipe, as its published version says it — never the latest

export type Published = { id: string; slug: string; body: Body; photos: { id: string; kind: string | null; width: number; height: number }[] };

const PUBLISHED = `SELECT r.id, r.slug, v.body FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version
  WHERE r.state = 'publiée' AND r.slug IS NOT NULL`;

type Size = { id: string; width: number; height: number };
/** The photos a page may draw. Not one taken out of her thread, which only an older version brought back can still name. */
const DRAWN = `SELECT id, width, height FROM photo WHERE original = 0 AND width IS NOT NULL AND id NOT IN ${PHOTOS_OUT}`;
const SIZES = `${DRAWN} AND id IN`;
const readPublished = (row: Record<string, unknown>) => ({ id: row.id as string, slug: row.slug as string, body: readBody(bodyOf(row.body)) });

/** A published recipe with its photos' sizes. A photo with no stored, redrawn row is left out: the page never shows a broken image. */
function withPhotos(b: ReturnType<typeof readPublished>, sizes: Map<string, Size>): Published {
  return { ...b, photos: b.body.photos.flatMap((p) => (sizes.has(p.id) ? [{ ...p, ...sizes.get(p.id)! }] : [])) };
}

async function asPublished(env: Env, rows: Record<string, unknown>[]): Promise<Published[]> {
  const bodies = rows.map(readPublished);
  const ids = bodies.flatMap((b) => b.body.photos.map((p) => p.id));
  const results = ids.length ? (await env.DB.prepare(`${SIZES} (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<Size>()).results : [];
  const sizes = new Map(results.map((p) => [p.id, p]));
  return bodies.map((b) => withPhotos(b, sizes));
}

/** Every published recipe, the most recently published version first. */
export async function published(env: Env): Promise<Published[]> {
  const { results } = await env.DB.prepare(`${PUBLISHED} ORDER BY v.at DESC, r.id`).all<Record<string, unknown>>();
  return asPublished(env, results);
}

/**
 * The recipes in the order of her FIRST « Publier » on each, the newest first. Not the list's order,
 * which follows the published version: an old recipe set right and published again is not her latest one.
 */
export async function publishedFirst(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare(`SELECT recipe_id FROM event WHERE kind = 'tap' AND recipe_id IS NOT NULL
    AND json_extract(data, '$.tap') = 'publish' GROUP BY recipe_id ORDER BY min(id) DESC`).all<{ recipe_id: string }>();
  return results.map((r) => r.recipe_id);
}

/** The ids a published body's photos hold, read by the database itself; a body or an entry it cannot read holds none, as `readBody` has it. */
const ITS_PHOTOS = `SELECT CASE h.type WHEN 'object' THEN json_extract(h.value, '$.id') END FROM recipe r
  JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version, json_each(CASE WHEN json_valid(v.body) THEN v.body ELSE '{}' END, '$.photos') h
  WHERE r.state = 'publiée' AND r.slug = ?`;

/** One published recipe by its address: the recipe and its photos' sizes in ONE round trip, since its reader waits for it. */
export async function publishedBySlug(env: Env, slug: string): Promise<Published | null> {
  const [found, sizes] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`${PUBLISHED} AND r.slug = ?`).bind(slug), env.DB.prepare(`${SIZES} (${ITS_PHOTOS})`).bind(slug),
  ]);
  const row = found!.results[0];
  return row ? withPhotos(readPublished(row), new Map((sizes!.results as Size[]).map((p) => [p.id, p]))) : null;
}

/** Whether a recipe of this address was once on the site and is no longer (`readers.gone`). */
export async function withdrawnSlug(env: Env, slug: string): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 AS x FROM recipe WHERE slug = ? AND state <> 'publiée'").bind(slug).first()) !== null;
}

/** The stored file of a photo the site may show: one a published version of a published recipe holds (§3, §4). */
export async function publicPhotoSha(env: Env, id: string): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT p.sha256 FROM photo p WHERE p.id = ?1 AND p.original = 0 AND p.id NOT IN ${PHOTOS_OUT}
    AND p.id IN ${PHOTOS_ONLINE}`).bind(id).first<{ sha256: string }>();
  return row?.sha256 ?? null;
}

/**
 * A row a request with no sign-in may cause (§12, « What a stranger can make the site write », v2.17): one a minute at
 * most for its kind — and, when a path is given, for that path — by one conditional insert, so two requests at once
 * cannot both write and a flood fills nothing. `vue`: a reader's page served. `porte`: the code screen served.
 */
export async function addBounded(env: Env, kind: "vue" | "porte", data: Record<string, unknown>, path: string | null = null) {
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM event WHERE kind = ?1
    AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 seconds') AND (?3 IS NULL OR json_extract(data, '$.path') = ?3))`)
    .bind(kind, JSON.stringify(path === null ? data : { path, ...data }), path).run();
}

/** Every recipe with its latest version, oldest first. */
export const recipes = (env: Env) => alone(env, recipesReading(env));
export const recipesReading = (env: Env): Reading<RecipeRow[]> => ({
  ask: [env.DB.prepare(`${RECIPES} ORDER BY r.at, r.id`), env.DB.prepare(LATER).bind(null)],
  tell: ([rows, later]) => { const counts = laterOf(later!); return rows!.map((row) => asRecipe(row, counts)); },
});

export async function recipe(env: Env, id: string): Promise<RecipeRow | null> {
  const [rows, later] = await env.DB.batch<Record<string, unknown>>([env.DB.prepare(`${RECIPES} WHERE r.id = ?`).bind(id), env.DB.prepare(LATER).bind(id)]);
  const row = rows!.results[0];
  return row ? asRecipe(row, laterOf(later!.results)) : null;
}

export async function versionBody(env: Env, recipeId: string, n: number): Promise<{ body: Body; at: string } | null> {
  const row = await env.DB.prepare("SELECT body, at FROM recipe_version WHERE recipe_id = ? AND n = ?").bind(recipeId, n)
    .first<{ body: string; at: string }>();
  return row ? { body: readBody(bodyOf(row.body)), at: row.at } : null;
}

/**
 * For a recipe never published, the version to bring back when none is named (§8, `prepare_restore`, v2.18): the
 * newest one not written by the turn that wrote the latest — what it held before that turn changed it — with its
 * body as stored. Null when every version is that turn's.
 */
export async function versionBefore(env: Env, recipeId: string, n: number | null): Promise<{ n: number; body: Record<string, unknown> } | null> {
  const row = await env.DB.prepare(`SELECT v.n, v.body FROM recipe_version v JOIN recipe r ON r.id = v.recipe_id
    JOIN recipe_version l ON l.recipe_id = r.id AND l.n = r.latest_version
    WHERE v.recipe_id = ?1 AND v.n < r.latest_version AND (v.n = ?2 OR (?2 IS NULL AND coalesce(v.turn_id, '') <> coalesce(l.turn_id, '')))
    ORDER BY v.n DESC LIMIT 1`).bind(recipeId, n).first<{ n: number; body: string }>();
  return row ? { n: row.n, body: bodyOf(row.body) } : null;
}

export async function versions(env: Env, recipeId: string) {
  const { results } = await env.DB.prepare("SELECT n, at, made_by FROM recipe_version WHERE recipe_id = ? ORDER BY n")
    .bind(recipeId).all<{ n: number; at: string; made_by: string }>();
  return results;
}

// --- cards (§6): a newer card on a recipe folds the older open ones; the tie to the turn, in the same batch

function touch(env: Env, turnId: string, recipeId: string, how: string) {
  return env.DB.prepare("INSERT OR IGNORE INTO turn_recipe (turn_id, recipe_id, how) VALUES (?, ?, ?)").bind(turnId, recipeId, how);
}

/** A card on a recipe, at `version` or — when null — at the recipe's latest version as the batch leaves it. */
export function newCard(env: Env, cardId: string, kind: string, recipeId: string, version: number | null, turnId: string | null) {
  return [
    env.DB.prepare("UPDATE card SET state = 'remplacée' WHERE recipe_id = ? AND state = 'ouverte'").bind(recipeId),
    cardBeside(env, cardId, kind, recipeId, version, turnId),
  ];
}
/** The same card with nothing folded: for a question of hers alone, which promises that nothing changes (`takeOff`). */
const cardBeside = (env: Env, cardId: string, kind: string, recipeId: string, version: number | null, turnId: string | null) =>
  env.DB.prepare(`INSERT INTO card (id, kind, recipe_id, version, state, turn_id)
      SELECT ?1, ?2, id, coalesce(?4, latest_version), 'ouverte', ?5 FROM recipe WHERE id = ?3`).bind(cardId, kind, recipeId, version, turnId);

/** A turn's tie to a recipe alone — `find_recipe`'s first match, a tap on « À compléter » (§5). */
export async function touchRecipe(env: Env, turnId: string, recipeId: string, how: string) {
  await touch(env, turnId, recipeId, how).run();
}

// --- save_draft (§8): a new recipe at version 1, or version n+1 of one, with its `recette` card

export type Saved = { id: string; version: number; state: string; card: string };

export async function createRecipe(env: Env, turnId: string, body: object, later: Body["later"] = {}): Promise<Saved> {
  const id = newId();
  const card = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version) VALUES (?, 'brouillon', 0, 1)").bind(id),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by, turn_id) VALUES (?, 1, ?, 'tool', ?)")
      .bind(id, JSON.stringify(body), turnId),
    ...newCard(env, card, "recette", id, null, turnId),
    touch(env, turnId, id, "save_draft"),
    ...laterEvents(env, turnId, id, later),
  ]);
  return { id, version: 1, state: "brouillon", card };
}

export async function addVersion(env: Env, turnId: string, recipeId: string, body: object, how = "save_draft", later: Body["later"] = {}): Promise<Saved> {
  const card = newId();
  const done = await env.DB.batch<{ latest_version: number; state: string }>([
    env.DB.prepare(`INSERT INTO recipe_version (recipe_id, n, body, made_by, turn_id)
      SELECT id, latest_version + 1, ?2, 'tool', ?3 FROM recipe WHERE id = ?1`).bind(recipeId, JSON.stringify(body), turnId),
    env.DB.prepare("UPDATE recipe SET latest_version = latest_version + 1 WHERE id = ?").bind(recipeId),
    ...newCard(env, card, "recette", recipeId, null, turnId),
    touch(env, turnId, recipeId, how),
    ...laterEvents(env, turnId, recipeId, later),
    env.DB.prepare("SELECT latest_version, state FROM recipe WHERE id = ?").bind(recipeId),
  ]);
  const now = done[done.length - 1]!.results[0]!;
  return { id: recipeId, version: now.latest_version, state: now.state, card };
}

// --- the cards as her page draws them, and her taps (§6, « Each tap »): each tap's writes in one batch, all or nothing

/** A card with what it shows: the version it is about, read field by field, and where the recipe stands. */
export type Card = {
  id: string; kind: string; state: string; recipe: string; version: number; turn: string | null; at: string;
  /** Which line says where it stands: `state.draft` · `state.pending` · `state.published` · `state.replaced` · `withdraw.done` · `restore.done`; `open` for a withdrawal or a restore not yet tapped; `aside` for the last card of a recipe set aside before it was ever published: no line, nothing newer took its place. */
  line: "draft" | "pending" | "published" | "replaced" | "withdrawn" | "restored" | "open" | "aside";
  /** When her tap used it, and when its version was written (the restore card's « comme elle était le … »). */
  done_at: string | null; version_at: string;
  /** The recipe's public address, once it is on the site. */
  slug: string | null;
  title: string; category: string; serves: string; time: string; ingredients: Ingredient[]; steps: string[]; tip: string; story: string;
  photos: { id: string; kind: string | null; width: number; height: number }[];
  /** The card's quiet line (design/conversation.md §3.7): the id of the `gap.*` string for the first missing thing, or null when nothing is asked. */
  gap: string | null;
  /** On a card with its buttons: where its first ingredient to check stands, and how its button names it (quantity.ts). */
  doubt: { at: number; of: string | null } | null;
  /** …or, when no ingredient is to check, which step has the button: apart, so that a page older than it draws none. */
  doubtStep: number | null;
};

/** The `gap.*` string of each field (design/conversation.md §3.7's table). */
const GAP_LINE: Record<GapField, string> = {
  unsure: "gap.unsure", ingredients: "gap.ingredients", steps: "gap.steps", serves: "gap.serves", time: "gap.time", dish_photo: "gap.dishphoto", tip: "gap.tip", story: "gap.story",
};

export const cards = (env: Env) => alone(env, cardsReading(env));
/** The cards of an answer that begins at `begin`: those of the turns of its messages, and those made since — all of them without it. */
export const cardsReading = (env: Env, begin: Begin = WHOLE): Reading<Card[]> => ({ ask: [
  env.DB.prepare(`SELECT c.id, c.kind, c.state, c.recipe_id, c.version, c.turn_id, c.at, v.body, v.at AS version_at,
      r.state AS recipe_state, r.ever_published, r.published_version, r.latest_version, r.slug,
      -- when her tap used it: the first tap that did, never a later touch on the used button (the review's n3)
      (SELECT min(e.at) FROM event e WHERE e.card_id = c.id AND e.kind = 'tap' AND json_extract(e.data, '$.again') IS NULL
        AND json_extract(e.data, '$.tap') IN ('publish', 'withdraw', 'restore')) AS done_at
    FROM card c JOIN recipe r ON r.id = c.recipe_id JOIN recipe_version v ON v.recipe_id = c.recipe_id AND v.n = c.version
    WHERE c.at >= ?1 OR c.turn_id IN (${THREAD_TURNS})
    ORDER BY c.at, c.id`).bind(begin.at, begin.id),
  // For the quiet line (§6, « One question, in one place », « When nothing is asked »): what the chat asked or she put
  // off, by recipe, with the turn that recorded it and whether it was since she last opened her section.
  env.DB.prepare("SELECT recipe_id, turn_id, at, data FROM event WHERE kind = 'plus tard' ORDER BY id"),
  env.DB.prepare("SELECT max(at) AS at FROM event WHERE kind = 'appareil'"),
  // Every photo's size, not only those the cards name: which they are is known only once the cards are here.
  env.DB.prepare(DRAWN),
], tell: ([results, asked, opened, photos]) => {
  const bodies = results!.map((row) => readBody(bodyOf(row.body)));
  const since = (opened![0]?.at as string | null) ?? "";
  const counts = laterOf(asked!);
  const quiet = (row: Record<string, unknown>, b: Body): string | null => {
    // Only on the card she may still act on: an open recipe card — never a folded one, a withdrawal or a restore.
    if (row.kind !== "recette" || row.state !== "ouverte") return null;
    // A card with a CHANGE WAITING asks one thing — to publish it or correct it: no quiet question there.
    if ((row.ever_published as number) === 1 && row.recipe_state === "publiée") return null;
    const mine = asked!.filter((e) => e.recipe_id === row.recipe_id);
    // The reply asked a missing thing, or she put one off, since she last opened her section: one question never shows
    // twice on her screen, and nothing is asked just after a « plus tard ». At her next opening the line may name the
    // first missing thing again, on the card she comes back to — the one card her recipe has.
    if (mine.some((e) => (e.at as string) > since)) return null;
    const first = missing(b, bodyOf(row.body)).find((f) => askable(f, { ...b, later: counts.get(row.recipe_id as string) ?? {} }));
    return first ? GAP_LINE[first] : null;
  };
  const sizes = new Map((photos as { id: string; width: number; height: number }[]).map((p) => [p.id, p]));
  return results!.map((row, i) => {
    const b = bodies[i]!;
    const state = row.state as string, kind = row.kind as string;
    // A used recipe card says « Sur ton site depuis le … » only while its own version is what the site shows (the
    // review's m4): once the recipe is withdrawn it reads as withdrawn, once a newer version is published as replaced.
    const shown = row.recipe_state === "publiée" && row.published_version === row.version;
    // (`setAside` closes the card of a recipe she never published as a replaced one is closed: read here for what it is.)
    const aside = kind === "recette" && row.recipe_state === "retirée" && (row.ever_published as number) === 0 && row.version === row.latest_version;
    const line: Card["line"] = state === "remplacée" ? (aside ? "aside" : "replaced")
      : state === "faite" ? (kind === "retrait" ? "withdrawn" : kind === "remise" ? "restored" : shown ? "published" : row.recipe_state === "retirée" ? "withdrawn" : "replaced")
        : kind !== "recette" ? "open" : (row.ever_published as number) === 1 && row.recipe_state === "publiée" ? "pending" : "draft";
    return {
      id: row.id as string, kind, state, recipe: row.recipe_id as string, version: row.version as number, turn: (row.turn_id as string | null) ?? null,
      at: row.at as string, line, done_at: (row.done_at as string | null) ?? null, version_at: row.version_at as string,
      slug: row.recipe_state === "publiée" ? ((row.slug as string | null) ?? null) : null,
      title: b.title, category: b.category, serves: b.serves, time: b.time, ingredients: b.ingredients, steps: b.steps, tip: b.tip, story: b.story,
      photos: b.photos.flatMap((p) => (sizes.has(p.id) ? [{ ...p, ...sizes.get(p.id)! }] : [])),
      gap: quiet(row, b), ...(line === "draft" || line === "pending" ? doubtOf(b) : { doubt: null, doubtStep: null }),
    };
  });
} });

/** What a tap did: `done` — its writes are in; `again` — the button was already used, the tap is an event only; `none` — no such card. */
export type Tapped = "done" | "again" | "none";

/**
 * Whether a used card `c` is the card of the version its recipe `r` shows on the site, as SQL. « Remettre » writes a
 * version of its own, which no recipe card carries: the restore's card stands for it — while the version its tap
 * wrote, named by that tap's event, is still the one online.
 */
const RESTORED = (c: string) => `(SELECT json_extract(w.data, '$.version') FROM event w WHERE w.kind = 'tap' AND w.card_id = ${c}.id
  AND json_extract(w.data, '$.tap') = 'restore' AND json_extract(w.data, '$.again') IS NULL ORDER BY w.id LIMIT 1)`;
const ONLINE = (c: string, r: string) => `(${c}.state = 'faite' AND ${r}.state = 'publiée'
  AND ${r}.published_version = CASE ${c}.kind WHEN 'recette' THEN ${c}.version WHEN 'remise' THEN ${RESTORED(c)} END)`;
/** The card « Corriger » may act on: a recipe's open one, or the one of the version online. */
const CORRECTABLE = (c: string, r: string) => `((${c}.kind = 'recette' AND ${c}.state = 'ouverte') OR ${ONLINE(c, r)})`;

/** Whether the card is this kind's and still open, as each statement of a tap's batch asks again. */
const OPEN = (kind: string) => `EXISTS (SELECT 1 FROM card WHERE id = ?1 AND kind = '${kind}' AND state = 'ouverte')`;
/**
 * A tap's event, with the version it is about (§12: `{ tap, version }` — « comme avant » is read from these): the
 * card's own version, or for `made`, the version the tap has just written — the recipe's latest, read after the
 * batch's own update of it.
 */
const tapEvent = (env: Env, cardId: string, session: string | null, data: object, condition: string, made = false) =>
  env.DB.prepare(`INSERT INTO event (kind, who, card_id, recipe_id, session_id, data) SELECT 'tap', 'elle', id, recipe_id, ?2,
      json_set(?3, '$.version', ${made ? "(SELECT latest_version FROM recipe WHERE id = card.recipe_id)" : "version"})
    FROM card WHERE id = ?1 AND ${condition}`).bind(cardId, session, JSON.stringify(data));

/**
 * The recipe she last touched « Corriger » on, for the turn that answers `inputIds`: her newest such
 * touch that wrote the chat's line — of two cards touched, the last — and only while it is newer than the last message
 * of hers that an earlier turn answered. Her first message after the touch is about that recipe; the one after is not.
 * `question`: the touch was « Poser une question », on the recipe's page: she wants to know something, not to change it.
 * `wish`: it was on the card of a wish (wish-card.ts), which has no recipe: that card's id.
 */
export async function correcting(env: Env): Promise<{ recipe: string | null; wish: string | null; question: boolean } | null> {
  const row = await env.DB.prepare(`SELECT e.recipe_id, json_extract(e.data, '$.question') AS question,
      (SELECT p.card_id FROM event p WHERE p.kind = 'souhait proposé' AND p.card_id = e.card_id LIMIT 1) AS wish FROM event e
    WHERE e.kind = 'tap' AND json_extract(e.data, '$.tap') = 'correct' AND json_extract(e.data, '$.again') IS NULL
      -- (the review of the hand-over, fix 3; design/decisions.md, v2.88) the line ends only on a message of hers ALREADY ANSWERED
      -- since the touch — not on those this turn answers, nor on those that wait for the next: of a pile the bound
      -- splits, the first turn has the line, and the second reads the first's reply in its thread instead
      AND e.at > coalesce((SELECT max(m.at) FROM message m WHERE m.who = 'elle' AND ${ANSWERED}), '')
      -- (design/decisions.md, v2.85; v2.86, m13) a touch whose own line she took back is left out: of two cards touched, one taken
      -- back, the other still stands
      AND NOT EXISTS (SELECT 1 FROM event b WHERE b.kind = 'tap' AND json_extract(b.data, '$.tap') = 'correct-back'
        AND json_extract(b.data, '$.line') = json_extract(e.data, '$.line'))
    ORDER BY e.id DESC LIMIT 1`).first<{ recipe_id: string | null; question: number | null; wish: string | null }>();
  return row && (row.recipe_id || row.wish) ? { recipe: row.recipe_id, wish: row.wish, question: !!row.question } : null;
}

/** The end of a tap: its card `faite` if it was open — and, if it was not, the tap recorded as an event only (« A second tap on a used button »). */
async function used(env: Env, cardId: string, kind: string, tap: string, session: string | null, changed: number): Promise<Tapped> {
  if (changed === 1) return "done";
  const again = await tapEvent(env, cardId, session, { tap, again: true }, `kind = '${kind}'`).run();
  return again.meta.changes === 1 ? "again" : "none";
}

/** A recipe's address on the site, from its title: set at its first publication, never changed; a second « tarte » is « tarte-2 ». */
async function freeSlug(env: Env, cardId: string): Promise<string> {
  const row = await env.DB.prepare(`SELECT v.body FROM card c JOIN recipe_version v ON v.recipe_id = c.recipe_id AND v.n = c.version WHERE c.id = ?`)
    .bind(cardId).first<{ body: string }>();
  const base = fold(readBody(bodyOf(row?.body ?? "{}")).title).replace(/ /g, "-").slice(0, 60).replace(/-+$/, "") || "recette";
  // No LIKE here: D1 refuses a LIKE pattern over 50 bytes, and a title's address may be 60 — « Publier » on a long
  // title failed with a 500. The addresses that begin with this one and a hyphen are
  // found by comparing their first characters.
  const { results } = await env.DB.prepare("SELECT slug FROM recipe WHERE slug = ?1 OR substr(slug, 1, ?2) = ?1 || '-'").bind(base, base.length + 1).all<{ slug: string }>();
  const taken = new Set(results.map((r) => r.slug));
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}

/** « Publier »: the card's version is what the site shows; the recipe `publiée`, with its address if it is its first time. */
export async function publish(env: Env, cardId: string, session: string | null): Promise<Tapped> {
  // The net under the net: a version whose title is a placeholder — stored before save_draft refused
  // them — is not published; the tap is answered as a refused one, and her page draws the card again.
  const asked = await env.DB.prepare(`SELECT c.recipe_id, v.body FROM card c JOIN recipe_version v ON v.recipe_id = c.recipe_id AND v.n = c.version
    WHERE c.id = ? AND c.kind = 'recette' AND c.state = 'ouverte'`).bind(cardId).first<{ recipe_id: string; body: string }>();
  const body = asked && bodyOf(asked.body), title = body?.title;
  // A version nobody can read is refused the same way, and he is told which recipe: her page's report of the
  // tap names the card alone, and adds no second alerte.
  if (asked && body && Object.keys(body).length === 0) await tapFailed(env, "publish", { card: cardId, recipe: asked.recipe_id }, 404);
  if (body && (typeof title !== "string" || title.trim() === "" || isPlaceholder(title))) return "none";
  // The address is found, then written with the tap in one batch. Two recipes of one title published in the same
  // instant may find the same one: the database refuses the second (its addresses are unique), nothing of that batch
  // is written, and the address is found again — once more is enough, the first being taken by then (the review's n10).
  for (let attempt = 0; ; attempt++) {
    const slug = await freeSlug(env, cardId);
    try {
      const done = await env.DB.batch([
        env.DB.prepare(`UPDATE recipe SET published_version = (SELECT version FROM card WHERE id = ?1), state = 'publiée', ever_published = 1,
          slug = coalesce(slug, ?2) WHERE id = (SELECT recipe_id FROM card WHERE id = ?1) AND ${OPEN("recette")}`).bind(cardId, slug),
        tapEvent(env, cardId, session, { tap: "publish" }, "kind = 'recette' AND state = 'ouverte'"),
        env.DB.prepare("UPDATE card SET state = 'faite' WHERE id = ?1 AND kind = 'recette' AND state = 'ouverte'").bind(cardId),
        // Every label of this recipe that waits, « Corriger »'s included, goes with the tap that publishes it, by the cross's own event, which says it was « Publier » (`by`) and no touch on the cross; another recipe's stays.
        env.DB.prepare(`INSERT INTO event (kind, who, card_id, recipe_id, session_id, data)
          SELECT 'tap', 'elle', t.card_id, t.recipe_id, ?2, json_object('tap', 'correct-back', 'line', m.id, 'by', 'publish')
          FROM message m JOIN event t ON t.id = (SELECT min(e.id) FROM event e WHERE e.kind = 'tap' AND json_extract(e.data, '$.tap') = 'correct' AND json_extract(e.data, '$.line') = m.id)
          WHERE ${WAITS("m")} AND t.recipe_id = (SELECT recipe_id FROM card WHERE id = ?1 AND kind = 'recette' AND state = 'faite')`).bind(cardId, session),
      ]);
      return used(env, cardId, "recette", "publish", session, done[2]!.meta.changes);
    } catch (e) {
      if (attempt >= 2 || !/UNIQUE/i.test(e instanceof Error ? e.message : String(e))) throw e;
    }
  }
}

/** « Corriger »: the chat's fixed line `correct.ask`, once a card, and no model call; the card stays open. */
export async function correct(env: Env, touched: string, session: string | null, firstId: string, words: string): Promise<Tapped> {
  return (await askAbout(env, touched, session, { fixedId: "correct.ask", words, firstId, tap: {} })).tapped;
}

/**
 * « Poser une question », from a recipe's public page, for her alone: « Corriger »'s road with another line, `question.ask`.
 * The event says `question`, so that her next message is told to the agent as a question; no model call, nothing changed.
 */
export async function question(env: Env, cardId: string, session: string | null): Promise<Tapped> {
  return (await askAbout(env, cardId, session, { fixedId: "question.ask", words: WORDS["question.ask"], firstId: null, tap: { question: true } })).tapped;
}

/** The chat's fixed line about one recipe that still waits for her: written by a touch, not taken back, no message of hers since. */
export const WAITS = (m: string) => `${NOT_TAKEN_BACK(m)} AND NOT EXISTS (SELECT 1 FROM message h WHERE h.who = 'elle' AND h.at > ${m}.at)`;

/**
 * One fixed line of the chat's about one recipe, at her touch: « Corriger »'s, or the question of a line of
 * « À compléter » (`tap` then says so in the event). No model call: her next message is about that recipe.
 * One question waits at a time: another one still waiting is taken back in the same batch, by the event the cross writes.
 */
async function askAbout(env: Env, touched: string, session: string | null, ask: { fixedId: string; words: string; firstId: string | null; tap: object }): Promise<{ tapped: Tapped; line: string | null }> {
  // Her touch is honoured FOR THE RECIPE: touched at the instant an answer replaces that card, the
  // card she touched can no longer be corrected, and the tap answered with nothing written and nothing shown. The
  // tap is then made on the card of that recipe that can be — its open one, else the one of the version online.
  const now = await env.DB.prepare(`SELECT c.id FROM card c JOIN card t ON t.recipe_id = c.recipe_id JOIN recipe r ON r.id = c.recipe_id
    WHERE t.id = ?1 AND (t.kind = 'recette' OR ${ONLINE("t", "r")}) AND r.state <> 'retirée' AND ${CORRECTABLE("c", "r")}
    ORDER BY (c.id = ?1) DESC, (c.state = 'ouverte') DESC, c.at DESC, c.id DESC LIMIT 1`).bind(touched).first<{ id: string }>();
  // A recipe with no current card — withdrawn: refused; her page then reads her thread again.
  if (!now && (await env.DB.prepare("SELECT 1 FROM card c JOIN recipe r ON r.id = c.recipe_id WHERE c.id = ? AND c.kind = 'recette' AND r.state = 'retirée'").bind(touched).first())) return { tapped: "none", line: null };
  const cardId = now?.id ?? touched;
  // Also on the card of the version her site shows — beside « Voir sur le site » — writing the same line
  // as on a draft; never on a folded card, nor on one whose version the site no longer shows.
  const may = `EXISTS (SELECT 1 FROM recipe r WHERE r.id = card.recipe_id AND ${CORRECTABLE("card", "r")})`;
  // A touch is never without effect: held above her box, its line is the same one for as long as
  // it waits, wherever her thread has got to; once she has answered, it is written again. Each tap names its line, so
  // the page can say which recipe.
  const { tapped, line } = await askOn(env, cardId, session, ask, `EXISTS (SELECT 1 FROM card WHERE id = ?1 AND ${may})`, (d) => tapEvent(env, cardId, session, { ...d, ...ask.tap }, may));
  return { tapped: tapped ? "done" : await used(env, cardId, "recette", "correct", session, 0), line };
}
/** The rest of that road, of a recipe's card and of a wish's alike (wish-card.ts): `may` is SQL, whether the card `?1` can be touched; `tap`, its event. */
export async function askOn(env: Env, cardId: string, session: string | null, ask: { fixedId: string; words: string; firstId: string | null }, may: string, tap: (data: object) => D1PreparedStatement): Promise<{ tapped: boolean; line: string }> {
  const last = await env.DB.prepare(`SELECT m.id FROM message m WHERE ${NOT_TAKEN_BACK("m")} ORDER BY m.at DESC, m.id DESC LIMIT 1`).first<{ id: string }>();
  const mine = (await env.DB.prepare(`SELECT m.id FROM message m JOIN event t ON t.kind = 'tap' AND t.card_id = ?1 AND json_extract(t.data, '$.tap') = 'correct' AND json_extract(t.data, '$.line') = m.id
    WHERE m.fixed_id = ?2 AND m.text = ?3 AND ${WAITS("m")} ORDER BY t.id DESC LIMIT 1`).bind(cardId, ask.fixedId, ask.words).first<{ id: string }>())?.id;
  if (mine) {
    const again = await tap({ tap: "correct", line: mine, shown: true }).run();
    return { tapped: again.meta.changes === 1, line: mine };
  }
  // The question's id is made from what it follows: two touches in the same instant write one line, not two.
  const firstId = ask.firstId ?? await onceId(`${cardId}:${last?.id ?? ""}`, ask.fixedId);
  const taken = await env.DB.prepare("SELECT 1 FROM message WHERE id = ?").bind(firstId).first();
  const lineId = taken ? newId() : firstId;
  const done = await env.DB.batch([
    env.DB.prepare(`INSERT INTO event (kind, who, card_id, recipe_id, session_id, data)
      SELECT 'tap', 'elle', t.card_id, t.recipe_id, ?3, json_object('tap', 'correct-back', 'line', m.id)
      FROM message m JOIN event t ON t.id = (SELECT min(e.id) FROM event e WHERE e.kind = 'tap' AND json_extract(e.data, '$.tap') = 'correct' AND json_extract(e.data, '$.line') = m.id)
      WHERE m.id <> ?2 AND ${WAITS("m")} AND ${may}`).bind(cardId, lineId, session),
    env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id) SELECT ?2, 'chat', ?3, ?4 WHERE ${may}`).bind(cardId, lineId, ask.words, ask.fixedId),
    tap({ tap: "correct", line: lineId }),
  ]);
  return { tapped: done[2]!.meta.changes === 1, line: lineId };
}

/**
 * « Corriger cette recette » and « Poser une question », from a recipe's public page, for her alone: the card that « Corriger »
 * may act on, found from the recipe's PUBLIC slug — its latest open card if one stands, else the card of the version
 * her site shows. Null for a slug that names nothing, or a recipe withdrawn. Her page then makes the card's own tap.
 */
export async function cardToCorrect(env: Env, slug: string): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT c.id FROM card c JOIN recipe r ON r.id = c.recipe_id
    WHERE r.slug = ?1 AND r.state <> 'retirée' AND ${CORRECTABLE("c", "r")}
    ORDER BY (c.state = 'ouverte') DESC, c.at DESC, c.id DESC LIMIT 1`).bind(slug).first<{ id: string }>();
  return row?.id ?? null;
}

/**
 * Which recipe each of « Corriger »'s lines is about: the line's message id → the recipe's title as
 * it stands now — her own title, drawn in a small tag above the line. A line written before taps named their line has none. Only of the lines of an answer that begins at `begin`. `recipe` is named too: the question may wait
 * in the page while its card stands higher than what the page holds. `past`: a message of hers follows the line, so it
 * waits no more — said here, because the page may hold a part of her thread with no message of hers in it.
 */
export const correctLines = (env: Env, begin: Begin = WHOLE): Reading<Record<string, { title: string; card: string; recipe: string; past?: true }>> => ({
  ask: [env.DB.prepare(`SELECT json_extract(e.data, '$.line') AS line, CASE WHEN json_valid(v.body) THEN json_extract(v.body, '$.title') END AS title, e.card_id AS card, e.recipe_id AS recipe,
      coalesce(m.at < (SELECT max(h.at) FROM message h WHERE h.who = 'elle'), 0) AS past
    FROM event e JOIN message m ON m.id = json_extract(e.data, '$.line') AND (m.at, m.id) >= (?1, ?2)
      JOIN recipe r ON r.id = e.recipe_id JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version
    WHERE e.kind = 'tap' AND json_extract(e.data, '$.tap') = 'correct' ORDER BY e.id`).bind(begin.at, begin.id)],
  tell: ([rows]) => Object.fromEntries((rows as { line: string; title: string | null; card: string; recipe: string; past: number }[])
    .flatMap((r) => (r.title ? [[r.line, { title: r.title, card: r.card, recipe: r.recipe, ...(r.past ? { past: true as const } : {}) }]] : []))),
});

/**
 * The way out of « Corriger »: her touch on the cross of the line's chip. One event — the tap, naming the
 * card and the line — and nothing deleted; the line is then neither drawn nor sent (data.NOT_TAKEN_BACK), and the
 * chat's context no longer names the recipe. Only while that line still waits for her: no message of hers since.
 * Read from the tap that wrote the line, so a wish's card, which has no row in `card`, is let go the same way.
 */
export async function takeBack(env: Env, cardId: string, session: string | null): Promise<Tapped> {
  const made = await env.DB.prepare(`INSERT INTO event (kind, who, card_id, recipe_id, session_id, data)
    SELECT 'tap', 'elle', w.card_id, w.recipe_id, ?2, json_object('tap', 'correct-back', 'line', m.id)
    FROM event w JOIN message m ON m.id = json_extract(w.data, '$.line')
    WHERE w.id = (SELECT t.id FROM event t WHERE t.kind = 'tap' AND t.card_id = ?1
        AND json_extract(t.data, '$.tap') = 'correct' AND json_extract(t.data, '$.line') IS NOT NULL ORDER BY t.id DESC LIMIT 1) AND ${WAITS("m")}`).bind(cardId, session).run();
  if (made.meta.changes === 1) return "done";
  return (await env.DB.prepare("SELECT 1 FROM card WHERE id = ?1 UNION ALL SELECT 1 FROM event WHERE kind = 'souhait proposé' AND card_id = ?1 LIMIT 1").bind(cardId).first()) ? "again" : "none";
}

/**
 * « La retirer de ton site », on a recipe's published card: nothing leaves the site here. The question of
 * S8 is asked — one `retrait` card, with no turn, or the one still open for that recipe — and « Retirer » on it is what
 * takes the recipe off. A change of hers that waits for « Publier » keeps its card meanwhile: « rien ne change » is said.
 * Null for a recipe that is not on her site; her page then reads her thread again.
 */
export async function takeOff(env: Env, cardId: string, session: string | null): Promise<string | null> {
  const on = await env.DB.prepare(`SELECT r.id, r.published_version AS shown, (SELECT o.id FROM card o WHERE o.recipe_id = r.id AND o.kind = 'retrait' AND o.state = 'ouverte' LIMIT 1) AS open
    FROM card c JOIN recipe r ON r.id = c.recipe_id WHERE c.id = ? AND r.state = 'publiée' AND r.published_version IS NOT NULL`).bind(cardId).first<{ id: string; shown: number; open: string | null }>();
  if (!on) return null;
  const card = on.open ?? newId();
  await env.DB.batch([...(on.open ? [] : [cardBeside(env, card, "retrait", on.id, on.shown, null)]), tapEvent(env, card, session, { tap: "takeoff" }, "kind = 'retrait'")]);
  return card;
}

/** « Retirer »: the recipe leaves the site and stays in her notebook; nothing is deleted. A card still open beside the question folds with it. */
export async function withdraw(env: Env, cardId: string, session: string | null): Promise<Tapped> {
  const done = await env.DB.batch([
    env.DB.prepare(`UPDATE recipe SET state = 'retirée' WHERE id = (SELECT recipe_id FROM card WHERE id = ?1) AND ${OPEN("retrait")}`).bind(cardId),
    tapEvent(env, cardId, session, { tap: "withdraw" }, "kind = 'retrait' AND state = 'ouverte'"),
    env.DB.prepare(`UPDATE card SET state = 'remplacée' WHERE recipe_id = (SELECT recipe_id FROM card WHERE id = ?1) AND id <> ?1 AND state = 'ouverte' AND ${OPEN("retrait")}`).bind(cardId),
    env.DB.prepare("UPDATE card SET state = 'faite' WHERE id = ?1 AND kind = 'retrait' AND state = 'ouverte'").bind(cardId),
  ]);
  return used(env, cardId, "retrait", "withdraw", session, done[3]!.meta.changes);
}

/** « Remettre »: the card's version copied as the next one, by her tap, and that one is what the site shows. */
export async function restore(env: Env, cardId: string, session: string | null): Promise<Tapped> {
  const done = await env.DB.batch([
    env.DB.prepare(`INSERT INTO recipe_version (recipe_id, n, body, made_by) SELECT r.id, r.latest_version + 1, v.body, 'tap'
      FROM card c JOIN recipe r ON r.id = c.recipe_id JOIN recipe_version v ON v.recipe_id = c.recipe_id AND v.n = c.version
      WHERE c.id = ?1 AND c.kind = 'remise' AND c.state = 'ouverte'`).bind(cardId),
    env.DB.prepare(`UPDATE recipe SET latest_version = latest_version + 1, published_version = latest_version + 1, state = 'publiée', ever_published = 1
      WHERE id = (SELECT recipe_id FROM card WHERE id = ?1) AND ${OPEN("remise")}`).bind(cardId),
    tapEvent(env, cardId, session, { tap: "restore" }, "kind = 'remise' AND state = 'ouverte'", true),
    env.DB.prepare("UPDATE card SET state = 'faite' WHERE id = ?1 AND kind = 'remise' AND state = 'ouverte'").bind(cardId),
  ]);
  return used(env, cardId, "remise", "restore", session, done[3]!.meta.changes);
}

/**
 * The recall of an unpublished change (§6; design/conversation.md §3.2): when the first turn after an opening ends, the oldest
 * recipe on a « pas encore publiée » line whose latest version was written before that opening and was never recalled
 * gets the chat's fixed line `todo.remind` with its title, and the event `rappel`. One recipe an opening at most; a
 * version is recalled once in its life; no model call. `line`: the string with « {titre} » in it. Read BEFORE the turn ends, and written by the very batch that writes its reply (data.endRun):
 * no reader finds the turn ended and the line still to come. Returns what that batch adds, or null: nothing to say.
 */
export async function recall(env: Env, line: string, turn: { id: string; corrected: boolean }): Promise<AfterReply | null> {
  // The recall is for a quiet moment: nothing of hers waiting, a turn that changed no recipe and did
  // not answer a « Corriger ». A turn that fails one of the three does not spend it — it waits for the next turn of
  // that opening that passes all three; still once an opening; never about a recipe the turn itself was about.
  // Whether something of hers waits is known only as the turn ends: the statements below ask it, in the same batch.
  if (turn.corrected) return null;
  const [opened, said, busy] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT max(at) AS at FROM event WHERE kind = 'appareil'"),
    env.DB.prepare("SELECT recipe_id, json_extract(data, '$.version') AS version, at FROM event WHERE kind = 'rappel'"),
    env.DB.prepare(`SELECT (SELECT count(*) FROM recipe_version WHERE turn_id = ?1) + (SELECT count(*) FROM card WHERE turn_id = ?1) AS changed,
      (SELECT json_group_array(recipe_id) FROM turn_recipe WHERE turn_id = ?1) AS about`).bind(turn.id),
  ]);
  const since = opened!.results[0]?.at as string | null;
  if (!since) return null;
  if (said!.results.some((r) => (r.at as string) > since)) return null; // once an opening
  if (Number(busy!.results[0]?.changed) > 0) return null;
  const about = new Set(JSON.parse((busy!.results[0]?.about as string | null) ?? "[]") as string[]);
  const done = new Set(said!.results.map((r) => `${r.recipe_id}:${r.version}`));
  const all = await recipes(env);
  const waiting = new Set(todoOf(all).filter((t) => t.unpublished).map((t) => t.recipe_id));
  const [first] = all.filter((r) => waiting.has(r.id) && r.version_at < since && !done.has(`${r.id}:${r.latest_version}`) && !about.has(r.id))
    .sort((a, b) => a.version_at.localeCompare(b.version_at));
  if (!first) return null;
  // ONE LINE, NOT THE CARD: its sentence alone. The event names the line, so her page can make it touchable:
  // her touch brings that recipe's latest card to the end, its buttons live, as a line of « À compléter » does.
  const lineId = newId();
  return (reply, next) => [
    // Only after a reply that was stored (a turn cut meanwhile has none), with no turn opened for something of hers that
    // waits, and for a recipe that waits still, as it was read: she may have touched « Publier » since.
    env.DB.prepare(`INSERT INTO event (kind, recipe_id, data) SELECT 'rappel', ?1, ?3
      WHERE EXISTS (SELECT 1 FROM message WHERE id = ?4) AND NOT EXISTS (SELECT 1 FROM turn WHERE id = ?5)
        AND EXISTS (SELECT 1 FROM recipe r WHERE r.id = ?1 AND r.latest_version = ?2 AND ${WAITING})
        AND NOT EXISTS (SELECT 1 FROM event WHERE kind = 'rappel' AND recipe_id = ?1 AND json_extract(data, '$.version') = ?2)`)
      .bind(first.id, first.latest_version, JSON.stringify({ recipe: first.id, version: first.latest_version, line: lineId }), reply, next),
    // A thousandth of a second after the reply: two messages of one instant are read in the order of their ids.
    env.DB.prepare(`INSERT INTO message (id, who, text, fixed_id, at) SELECT ?1, 'chat', ?2, 'todo.remind', strftime('%Y-%m-%dT%H:%M:%f', m.at, '+0.001 seconds') || 'Z'
      FROM message m WHERE m.id = ?3 AND EXISTS (SELECT 1 FROM event WHERE kind = 'rappel' AND json_extract(data, '$.line') = ?1)`)
      .bind(lineId, line.replace("{titre}", first.body.title), reply),
  ];
}

/**
 * A recipe with something waiting for her « Publier »: on her list, and not yet online as it stands — a draft, or a
 * change newer than what her site shows. SQL over the alias `r` of `recipe`.
 */
const WAITING = "r.state <> 'retirée' AND NOT (r.state = 'publiée' AND r.published_version IS r.latest_version)";

/**
 * Which recipe each recall line is about: the line's message id → the recipe, for her touch. A recall
 * written with its card, before this, has none. Only while that recipe has something waiting: once it is
 * published as it stands, or withdrawn, its old line is drawn as plain words — it stays in her thread, and is no control.
 */
export const recallLines = (env: Env, begin: Begin = WHOLE): Reading<Record<string, string>> => ({
  ask: [env.DB.prepare(`SELECT json_extract(e.data, '$.line') AS line, e.recipe_id FROM event e JOIN recipe r ON r.id = e.recipe_id
      JOIN message m ON m.id = json_extract(e.data, '$.line') AND (m.at, m.id) >= (?1, ?2)
    WHERE e.kind = 'rappel' AND ${WAITING} ORDER BY e.id`).bind(begin.at, begin.id)],
  tell: ([rows]) => Object.fromEntries((rows as { line: string; recipe_id: string }[]).map((r) => [r.line, r.recipe_id])),
});

/**
 * Which cards of a recipe a touch on « À compléter » may lead to, as SQL over the alias `r`: `asks`, the
 * one « Corriger » may act on, for a line that lacks something; `waits`, the open one whose « Publier » waits. Read
 * for the list itself (`leadsReading`), for the touch (`todoAsk`) and for `showCard`: one choice, in one place.
 */
const LEADS_TO = `SELECT r.id AS recipe,
    (SELECT c.id FROM card c WHERE c.recipe_id = r.id AND r.state <> 'retirée' AND ${CORRECTABLE("c", "r")}
      ORDER BY (c.state = 'ouverte') DESC, c.at DESC, c.id DESC LIMIT 1) AS asks,
    (SELECT c.id FROM card c WHERE c.recipe_id = r.id AND c.kind = 'recette' AND c.state = 'ouverte' AND c.version = r.latest_version AND ${WAITING}
      ORDER BY c.at DESC, c.id DESC LIMIT 1) AS waits
  FROM recipe r`;
/** Each recipe's two, for `todoOf`. */
export type Leads = Map<string, { asks: string | null; waits: string | null }>;
export const leadsReading = (env: Env): Reading<Leads> => ({
  ask: [env.DB.prepare(LEADS_TO)],
  tell: ([rows]) => new Map((rows as { recipe: string; asks: string | null; waits: string | null }[]).map((r) => [r.recipe, { asks: r.asks, waits: r.waits }])),
});

/** A tap on a « pas encore publiée » line of « À compléter »: her recipe's latest card again, its buttons live; no model call. */
export async function showCard(env: Env, recipeId: string, session: string | null): Promise<string | null> {
  // Only for a recipe that is on her list: a withdrawn one is not, and a late tap must not bring back a « Publier ». …and only for one with something waiting: for a recipe online as it stands, a new card would say a
  // change waits for her « Publier » — false. The real guard: it also covers a page left open with an old line on it.
  const leads = await env.DB.prepare(`${LEADS_TO} WHERE r.id = ? AND ${WAITING}`).bind(recipeId).first<{ waits: string | null }>();
  if (!leads) return null;
  // Where the recipe's latest card is still open, the touch shows that card again and writes nothing; a new
  // card is written only when there is none open for that version.
  if (leads.waits) return leads.waits;
  const card = newId();
  const done = await env.DB.batch([
    ...newCard(env, card, "recette", recipeId, null, null),
    env.DB.prepare(`INSERT INTO event (kind, who, card_id, recipe_id, session_id, data) SELECT 'tap', 'elle', ?1, ?2, ?3, ?4
      WHERE EXISTS (SELECT 1 FROM card WHERE id = ?1)`).bind(card, recipeId, session, JSON.stringify({ tap: "todo", field: null })),
  ]);
  return done[1]!.meta.changes === 1 ? card : null;
}

/** The label of a touch on « À compléter »: the first missing thing that applies, its fixed id and its words; nothing missing, that « Publier » waits. */
function labelOf(body: Body, lacks: GapField[], changed: boolean): { fixed_id: string; text: string } {
  const figure = lacks.includes("unsure") ? figureOf(body) : null;
  if (figure) return { fixed_id: "ask.figure", text: WORDS["ask.figure"].replace("{ingrédient}", () => figure) };
  const step = lacks.includes("unsure") ? doubtsOf(body).step : -1;
  if (step >= 0) return { fixed_id: "ask.step", text: WORDS["ask.step"].replace("{n}", String(step + 1)) };
  const id = lacks.includes("unsure") ? "gap.unsure" : lacks.includes("ingredients") ? (lacks.includes("steps") ? "ask.both" : "gap.ingredients")
    : lacks.includes("steps") ? "gap.steps" : changed ? "ask.changed" : "ask.ready";
  return { fixed_id: id, text: WORDS[id] };
}

/** What a touch on « À compléter » brings her to: a card, and the label held above her box. */
export type TodoShown = { card: string; ask: { id: string; fixed_id: string; text: string; title: string } | null };

/**
 * Her touch on a line of « À compléter », or on the recall's; no turn, no model call. Its label is a fixed
 * line on the road of « Corriger », on the recipe's open card, else the card of the version online, else — a recipe not
 * online — a new one; with nothing missing, on the card whose « Publier » waits (`showCard`). What is missing is read
 * here, never taken from her page, which may be older; off the list, null and nothing written. The tap's event names
 * the recipe and the field, null when only « Publier » is left: every line she touches is in the record.
 */
export async function todoAsk(env: Env, recipeId: string, session: string | null): Promise<TodoShown | null> {
  const now = await together(env, { all: recipesReading(env), leads: leadsReading(env) });
  const line = todoOf(now.all, now.leads).find((t) => t.recipe_id === recipeId);
  if (!line) return null;
  const card = line.card ?? await showCard(env, recipeId, session);
  if (!card) return null;
  const done = await askAbout(env, card, session, { fixedId: line.ask.fixed_id, words: line.ask.text, firstId: null, tap: { field: line.missing[0] ?? null, from: "todo" } });
  return done.tapped === "done" && done.line ? { card, ask: { id: done.line, ...line.ask, title: line.title } } : null;
}

// --- prepare_withdrawal and prepare_restore (§8): a card when the readers' pages would change, the state alone when not

/** A `retrait` or `remise` card on a recipe, with the turn's tie; returns the card's id. */
export async function prepareCard(env: Env, turnId: string, kind: "retrait" | "remise", recipeId: string, version: number, how: string) {
  const card = newId();
  await env.DB.batch([...newCard(env, card, kind, recipeId, version, turnId), touch(env, turnId, recipeId, how)]);
  return card;
}

/** A recipe never published, set aside (`retirée`) or brought back (`brouillon`) on her words alone: no card (§5). */
export async function setAside(env: Env, turnId: string, recipeId: string, state: "retirée" | "brouillon", how: string): Promise<boolean> {
  const [moved] = await env.DB.batch([
    env.DB.prepare("UPDATE recipe SET state = ?2 WHERE id = ?1 AND ever_published = 0 AND state <> ?2").bind(recipeId, state),
    env.DB.prepare("UPDATE card SET state = 'remplacée' WHERE recipe_id = ?1 AND state = 'ouverte' AND ?2 = 'retirée'").bind(recipeId, state),
    touch(env, turnId, recipeId, how),
  ]);
  return moved!.meta.changes === 1;
}

/** The version published before the one the readers see now, from her taps (§6, « Each tap »); null when there is none. */
export async function publishedBefore(env: Env, recipeId: string, current: number | null): Promise<number | null> {
  const row = await env.DB.prepare(`SELECT json_extract(data, '$.version') AS v FROM event
    WHERE kind = 'tap' AND recipe_id = ?1 AND json_extract(data, '$.tap') IN ('publish', 'restore')
      AND json_extract(data, '$.version') IS NOT ?2 ORDER BY id DESC LIMIT 1`).bind(recipeId, current).first<{ v: number | null }>();
  return typeof row?.v === "number" ? row.v : null;
}

// --- note_wish (§8): her words verbatim, and an alerte, together

export async function addWish(env: Env, turnId: string, messageId: string | null, kind: string, text: string, summary: string) {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, turn_id) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, kind, text, summary, messageId, turnId),
    env.DB.prepare("INSERT INTO event (kind, turn_id, data) VALUES ('alerte', ?, ?)")
      .bind(turnId, JSON.stringify({ cause: kind, wish: id, summary })),
  ]);
  return id;
}

// --- « À compléter » (§5): derived, never stored — by the one function that says what a recipe lacks

const marked = (text: string) => text.includes(WORDS["card.unsure"]);
/** Where the first figure to check stands: ingredients before steps; -1, not there. */
function doubtsOf(body: Body): { ingredient: number; step: number } {
  const ingredient = body.ingredients.findIndex((i) => i.unsure || marked(i.text));
  return { ingredient, step: ingredient < 0 ? body.steps.findIndex(marked) : -1 };
}

/** The one button of a card with a figure to check: under that ingredient, or under that step. */
function doubtOf(body: Body): Pick<Card, "doubt" | "doubtStep"> {
  const { ingredient, step } = doubtsOf(body);
  return { doubt: ingredient < 0 ? null : { at: ingredient, of: howMuchOf(body.ingredients[ingredient]!.text) }, doubtStep: step < 0 ? null : step };
}

/** The first figure to check, as her list and its question name it: its ingredient, or the short piece of the step, the time or the tip that holds it; null when it is elsewhere, or cannot be named shortly. */
function figureOf(body: Body): string | null {
  const { ingredient, step } = doubtsOf(body);
  if (ingredient < 0) return pieceOf(step < 0 ? [body.time, body.tip].find(marked) ?? "" : body.steps[step]!);
  const text = body.ingredients[ingredient]!.text.replace(/\s*\(à vérifier\)/g, "").trim();
  return text && text.length <= 60 ? text : null;
}

/** `ask`: the label of a touch on this line, ready made, so that her page draws it in the touch itself. `changed`: the recipe IS on her site and a change to it waits — its line is `todo.changed`, never « pas encore publiée ». `card`, where `leads` is given: the card a touch on this line leads to; null when the touch would make a new one. */
export type TodoLine = { recipe_id: string; title: string; missing: GapField[]; unpublished: boolean; changed: boolean; figure?: string; ask: { fixed_id: string; text: string }; card?: string | null };
const ON_THE_LIST: readonly GapField[] = ["unsure", "ingredients", "steps"];

/** Her quiet reminder, whatever a field's `later` count: the chat is what stops asking, not the list. */
export function todoOf(all: RecipeRow[], leads?: Leads): TodoLine[] {
  return all.filter((r) => r.state !== "retirée").flatMap((r) => {
    const lacks = missing(r.body, r.raw).filter((f) => ON_THE_LIST.includes(f));
    // « pas encore publiée » (A.2, `todo.unpublished`): a published recipe with a newer version, or a brouillon never
    // published that has nothing left to ask on the list.
    const unpublished = r.state === "publiée" ? r.latest_version > (r.published_version ?? 0) : lacks.length === 0;
    const figure = lacks.includes("unsure") ? figureOf(r.body) : null;
    const changed = unpublished && r.state === "publiée";
    const to = leads?.get(r.id), card = leads ? { card: (lacks.length ? to?.asks : null) ?? to?.waits ?? null } : {};
    return lacks.length > 0 || unpublished ? [{ recipe_id: r.id, title: r.body.title, missing: lacks, unpublished, changed, ...(figure ? { figure } : {}), ask: labelOf(r.body, lacks, changed), ...card }] : [];
  });
}

/** How many lines her list has: the number on « Menu » (design/product.md). One round trip. */
export const waiting = async (env: Env): Promise<number> => todoOf(await recipes(env)).length;

// --- find_recipe (§8): her words against the titles, folded the same way on both sides

/** Lower case, accents dropped, « œ » as « oe »: `fold`'s first half, which search.ts also asks of one character at a time. */
export function unaccented(text: string): string {
  return text.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** …and punctuation as spaces (§8, « How a word is found »). */
export function fold(text: string): string {
  return unaccented(text).replace(/[^a-z0-9]+/g, " ").trim();
}

/** The small words of three letters or more she may put before any recipe's name: they name none. */
const SMALL_WORDS = new Set(["mon", "mes", "les", "des", "une", "moi"]);

/** Up to five recipes whose title or category holds a word of hers, in the order below. */
export function findIn(all: RecipeRow[], words: string): RecipeRow[] {
  // The words that count: three letters or more, and not the small words she puts before any recipe.
  const counted = (text: string) => fold(text).split(" ").filter((w) => w.length >= 3 && !SMALL_WORDS.has(w));
  const wanted = counted(words);
  const scored = all.map((r, i) => {
    const title = counted(r.body.title);
    const hay = `${fold(r.body.title)} ${fold(r.body.category)}`;
    const score = wanted.filter((w) => hay.includes(w)).length;
    // `unsaid`: her words this recipe does not hold. `extra`: the title's words she did not say. Both nought: her
    // words are the title — « ma blanquette de veau » is « Blanquette de veau », not « Blanquette de veau de Ginette ».
    return { r, i, score, unsaid: wanted.length - score, extra: title.filter((w) => !wanted.includes(w)).length };
  }).filter((s) => s.score > 0);
  // An exact title first; then a title that holds all her words before one that holds some (« la tarte de Colette »
  // is « Tarte aux pommes de Colette », not « Tarte »); then the title that adds the least to them — the shorter; the
  // newer last of all (§8, v2.24; the test run of an earlier commit, n-s). Her own plain title is never hidden behind a longer one.
  return scored.sort((a, b) => a.unsaid - b.unsaid || a.extra - b.extra || a.i - b.i).slice(0, 5).map((s) => s.r);
}
