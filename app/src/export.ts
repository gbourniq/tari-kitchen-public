// The nightly export and his key's routes (design/architecture.md §3, §4, §13) — the third file of the data module, beside
// data.ts and recipes.ts: it reads D1 and R2, and writes only under `exports/`, one `export` event, and an alerte the
// night it fails. The cron reads every table page by page with ordinary queries and writes, under exports/<night>/,
// `tables/<table>.<part>.jsonl` (the restore's input, in parts of about 4 MiB so no table is ever held whole),
// `recettes/<slug or id>.md` (a file a person can open) and, last, `manifest.json`. Photos are not copied: the
// manifest lists them, and the owner's computer's pull fetches those it has not got through `/o/<his key>/…`. The one thing of
// hers it changes is a turn left running, frozen as every reader freezes it (§6); a night once begun is never begun again.
// (§13, v2.207) A night's manifest read under his key leaves a `copie reprise`; two days without one, and the cron says it. A photo taken out of her thread has its row and its events exported and its file not listed, so
// no new copy of it is made; under his key he takes one out, or puts it back, as she does.

import { addEvent, freezeStuckTurns, lastPhotos, movePhoto, photosOut } from "./data";
import { exampleOf } from "./examples/index";
import { isId, sameInConstantTime, sha256Hex } from "./ids";
import { json, notFound } from "./pages";
import { readBody, type Body } from "./recipes";
import { WORDS } from "./words";

/** Rows a query; a row stops at 2 MB (§5), and a night's rows are read at night. */
const PAGE = 200;
/** A table's file is cut once it holds this much, at the end of a page: what is in memory is one part, never a table. */
const PART_BYTES = 4 * 1024 * 1024;
/** An original above this is listed as kept « in the bucket and in the folder, not in the commit » (v2.39 c): the
 * developer's figure, set under what the backup's host refuses for one file — a limit `research/` does not hold yet. */
const COMMIT_LIMIT = 45_000_000;
const NIGHT = /^\d{4}-\d{2}-\d{2}$/;
const FILE = /^(manifest\.json|tables\/[a-z][a-z0-9_]*\.\d{4}\.jsonl|recettes\/[a-z0-9-]+\.md)$/;

export type Manifest = {
  night: string;
  files: { path: string; bytes: number; sha256: string }[];
  tables: Record<string, number>;
  /** `not_in_commit`: in the bucket and in the pull's folder, never in the backup repository's commit. */
  photos: { id: string; key: string; sha256: string; bytes: number; not_in_commit?: true }[];
};

/** The door's counts, by name: prints of whoever comes to the site, and nothing of hers. They never enter her backup. */
const NOT_HERS = ["adresse", "comptage", "passe"];

/** Every table of ours, as the database names them — so a later migration's table is exported with no change here.
 * Left out: those three, SQLite's and D1's own, and Wrangler's record of migrations, which a restore's step 2 writes itself. */
async function tables(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all<{ name: string }>();
  return results.map((r) => r.name).filter((n) => /^[a-z][a-z0-9_]*$/.test(n) && !n.startsWith("sqlite_") && n !== "d1_migrations" && !NOT_HERS.includes(n));
}

/**
 * The night's export (§13, « The run »); `at` is the cron's own time, and the night is its UTC date. Returns the
 * manifest, or null when that night was already begun — by an earlier run, whole or failed, or by one still going: a
 * night is one run's, so two can never write over each other. The day it fails no manifest is written and an alerte
 * row is; the next night's export is whole again.
 */
export async function nightlyExport(env: Env, at: Date): Promise<Manifest | null> {
  const night = at.toISOString().slice(0, 10);
  const prefix = `exports/${night}/`;
  const started = Date.now();
  const alerte = (data: object) => addEvent(env, "alerte", { cause: "export", night, ...data });
  const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
  try {
    const mine = await env.FILES.put(`${prefix}started.json`, JSON.stringify({ at: at.toISOString() }), { onlyIf: new Headers({ "If-None-Match": "*" }) });
    if (!mine) return null;
    // §6, « A stuck or cut turn »: the night's export is the latest reader to freeze one. Its failure is said, and
    // never costs the night.
    await freezeStuckTurns(env).catch((e) => alerte({ step: "freeze", message: said(e) }));
    const manifest: Manifest = { night, files: [], tables: {}, photos: [] };
    const put = async (path: string, bytes: Uint8Array, type: string) => {
      await env.FILES.put(prefix + path, bytes, { httpMetadata: { contentType: type } });
      manifest.files.push({ path, bytes: bytes.byteLength, sha256: await sha256Hex(bytes) });
    };
    const encoder = new TextEncoder();
    const out = await photosOut(env); // read once, before the first table: the night has one answer for each photo
    const keys = new Map<string, string | null>();
    const listed = new Set<string>();
    for (const table of await tables(env)) {
      let part: Uint8Array[] = [];
      let held = 0;
      let parts = 0;
      manifest.tables[table] = 0;
      const cut = async () => {
        const whole = new Uint8Array(held);
        part.reduce((at, bytes) => (whole.set(bytes, at), at + bytes.byteLength), 0);
        await put(`tables/${table}.${String(++parts).padStart(4, "0")}.jsonl`, whole, "application/x-ndjson; charset=utf-8");
        part = [];
        held = 0;
      };
      for (let after = 0, more = true; more;) {
        const { results } = await env.DB.prepare(`SELECT rowid AS _rowid, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT ${PAGE}`)
          .bind(after).all<Record<string, unknown>>();
        let lines = "";
        for (const { _rowid, ...row } of results) {
          lines += `${JSON.stringify(row)}\n`;
          after = _rowid as number;
          if (table === "photo") {
            const p = row as { id: string; sha256: string; bytes: number; original: number };
            const key = p.original ? `originals/${p.id}` : `photos/${p.sha256}.jpg`;
            keys.set(p.id, out.has(p.id) ? null : key);
            // The same picture sent twice is one file: it stays listed while one of its two sendings is in the thread.
            if (!out.has(p.id) && !listed.has(key)) {
              listed.add(key);
              manifest.photos.push({ id: p.id, key, sha256: p.sha256, bytes: p.bytes, ...(p.original && p.bytes > COMMIT_LIMIT ? { not_in_commit: true as const } : {}) });
            }
          }
        }
        manifest.tables[table]! += results.length;
        const bytes = encoder.encode(lines);
        part.push(bytes);
        held += bytes.byteLength;
        more = results.length === PAGE;
        if (held >= PART_BYTES) await cut();
      }
      if (held > 0 || parts === 0) await cut(); // an empty table is one empty file
    }
    const named = new Set<string>();
    for (let after = 0, more = true; more;) {
      const { results } = await env.DB.prepare(`SELECT r.rowid AS _rowid, r.id, r.slug, r.state, r.latest_version, r.published_version,
          l.body AS latest, p.body AS published FROM recipe r LEFT JOIN recipe_version l ON l.recipe_id = r.id AND l.n = r.latest_version
          LEFT JOIN recipe_version p ON p.recipe_id = r.id AND p.n = r.published_version
        WHERE r.rowid > ? ORDER BY r.rowid LIMIT ${PAGE}`).bind(after).all<RecipeFile & { _rowid: number }>();
      for (const r of results) {
        after = r._rowid;
        // Its slug, unless that is no file's name or another recipe's file already has it.
        const name = r.slug && /^[a-z0-9-]+$/.test(r.slug) && !named.has(r.slug) ? r.slug : r.id;
        named.add(name);
        let text: string;
        try {
          text = recipeMarkdown(r, keys);
        } catch (e) {
          // One recipe that cannot be read never costs the night: its body goes as stored, and he is told which.
          text = `# ${r.id}\n\nÉtat : ${r.state}\n\n\`\`\`\n${r.latest}\n\`\`\`\n`;
          await alerte({ step: "recette", recipe: r.id, message: said(e) });
        }
        await put(`recettes/${name}.md`, encoder.encode(text), "text/markdown; charset=utf-8");
      }
      more = results.length === PAGE;
    }
    // Written last (§13): a night with no manifest is a night that failed, and the pull fetches nothing of it.
    await env.FILES.put(`${prefix}manifest.json`, JSON.stringify(manifest), { httpMetadata: { contentType: "application/json" } });
    const rows = Object.values(manifest.tables).reduce((a, b) => a + b, 0);
    await addEvent(env, "export", { night, files: manifest.files.length, rows, photos: manifest.photos.length, ms: Date.now() - started });
    return manifest;
  } catch (e) {
    console.error("export", said(e));
    await alerte({ message: said(e) }).catch(() => {}); // the night's own error is the one thrown
    throw e;
  }
}

/** The `last_export` he reads under his key (health.ts): the night of the last manifest written, or null. */
export async function lastExport(env: Env): Promise<string | null> {
  const row = await env.DB.prepare("SELECT json_extract(data, '$.night') AS night FROM event WHERE kind = 'export' ORDER BY id DESC LIMIT 1")
    .first<{ night: string | null }>();
  return row?.night ?? null;
}

// --- somebody came for the copy, or nobody did (§13; design/decisions.md, v2.207)

/** His pull has read this night's manifest: one record a night, however often it is asked. A fault is said in the log, and never costs the pull. */
async function collected(env: Env, night: string, now: Date): Promise<void> {
  try {
    await env.DB.prepare(`INSERT INTO event (kind, who, data, at) SELECT 'copie reprise', 'lui', json_object('night', ?1), ?2
      WHERE NOT EXISTS (SELECT 1 FROM event e WHERE e.kind = 'copie reprise' AND json_extract(e.data, '$.night') = ?1)`).bind(night, now.toISOString()).run();
  } catch (e) {
    console.error("copy collected", e instanceof Error ? e.message : String(e));
  }
}

const UNCOLLECTED_MS = 48 * 3_600_000;
/**
 * At the cron: when the newest record is more than 48 hours old, one alerte — once a silence, since none is written
 * while one follows that record. With no record at all, nothing. True while a silence that was said lasts: a message
 * that could not leave is then tried again the next night.
 */
export async function uncollected(env: Env, at: Date): Promise<boolean> {
  const LAST = "(SELECT max(id) FROM event WHERE kind = 'copie reprise')";
  const SAID = `SELECT 1 FROM event a WHERE a.kind = 'alerte' AND json_extract(a.data, '$.cause') = 'copie non reprise' AND a.id > ${LAST}`;
  const [, said] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO event (kind, data, at) SELECT 'alerte', json_object('cause', 'copie non reprise', 'since', r.at), ?1
      FROM event r WHERE r.id = ${LAST} AND r.at < ?2 AND NOT EXISTS (${SAID})`).bind(at.toISOString(), new Date(at.getTime() - UNCOLLECTED_MS).toISOString()),
    env.DB.prepare(`${SAID} LIMIT 1`),
  ]);
  return said!.results.length > 0;
}

// --- recettes/<slug or id>.md: its title, state, the fields of its latest and published versions, its photos named

type RecipeFile = {
  id: string; slug: string | null; state: string; latest_version: number; published_version: number | null;
  latest: string | null; published: string | null;
};

/** `keys`: a photo's file, or null for one taken out of her thread, which no file made for a person names. */
function recipeMarkdown(r: RecipeFile, keys: Map<string, string | null>): string {
  const raw = JSON.parse(r.latest ?? "") as Record<string, unknown>;
  const latest = readBody(raw);
  const same = r.published_version === r.latest_version;
  // A copy keeps in every version the id of the example it was made from (examples/kept.ts): said to whoever opens the file.
  const example = typeof raw.example === "string" && raw.example ? raw.example : "";
  const from = exampleOf(example)?.title;
  const began = example ? ["", `Commencée à partir d’un exemple${from ? ` : « ${from} »` : ""}.`] : [];
  const out = [`# ${latest.title || r.id}`, "", `État : ${r.state}`, ...began, "", `## Dernière version (${r.latest_version})${same ? ", publiée" : ""}`, "", ...fields(latest, keys)];
  if (r.published !== null && !same) {
    out.push("", `## Version publiée (${r.published_version})`, "", ...fields(readBody(JSON.parse(r.published) as Record<string, unknown>), keys));
  }
  return `${out.join("\n")}\n`;
}

/** A version's fields in plain French Markdown; the section titles are the card's and the readers page's own (words.ts). */
function fields(b: Body, keys: Map<string, string | null>): string[] {
  const out: string[] = [];
  for (const [label, value] of [["Catégorie", b.category], ["Pour", b.serves], ["Temps", b.time]] as const) if (value) out.push(`${label} : ${value}`);
  const section = (title: string, lines: string[]) => {
    if (lines.length) out.push("", `### ${title}`, "", ...lines);
  };
  const unsure = WORDS["card.unsure"];
  section(WORDS["card.ingredients"], b.ingredients.map((i) => `- ${i.text}${i.unsure && !i.text.includes(unsure) ? ` ${unsure}` : ""}`));
  section(WORDS["card.steps"], b.steps.map((s, i) => `${i + 1}. ${s}`));
  section(WORDS["fam.tip"], b.tip ? [b.tip] : []);
  section(WORDS["card.story"], b.story ? [b.story] : []);
  section("Ses mots", b.words.map((w) => `> ${w.replace(/\n/g, "\n> ")}`));
  section("Photos", b.photos.filter((p) => keys.get(p.id) !== null).map((p) => `- ${p.kind ?? "photo"} : ${keys.get(p.id) ?? p.id}`));
  return out;
}

// --- /o/<key>/… (§3, §4): the owner's computer's pull, and his command on a photo (tools/photo_out.py). A wrong key, a wrong method or
// anything not there is a 404 and writes nothing; a night's manifest leaves its one record (`collected`).

async function isHisKey(env: Env, key: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) return false;
  const hash = await sha256Hex(key);
  const { results } = await env.DB.prepare("SELECT sha256 FROM access_key WHERE who = 'lui' AND revoked_at IS NULL").all<{ sha256: string }>();
  let found = false;
  for (const row of results) found = sameInConstantTime(row.sha256, hash) || found;
  return found;
}

/**
 * `GET /o/<key>/export/<night>/<file>` and `GET /o/<key>/photo/<id>` — any photo as stored, an original included, and one
 * taken out since: a night exported before it was still lists it, and that night's pull must end whole. From the next
 * night no manifest names it, so nothing asks. `GET /o/<key>/photos`: her last photos, by id, hour and size;
 * `POST /o/<key>/photo/<id>/out` or `/back`: his touch, the same event as hers with his name on it.
 */
export async function ownerSection(request: Request, env: Env, parts: string[], now = new Date()): Promise<Response> {
  const [key = "", what, ...rest] = parts;
  const [id = "", way] = rest;
  const moves = request.method === "POST" && what === "photo" && rest.length === 2 && isId(id) && (way === "out" || way === "back");
  if ((request.method !== "GET" && !moves) || !(await isHisKey(env, key))) return notFound();
  const fresh = { "cache-control": "private, no-store" };
  if (moves) {
    await freezeStuckTurns(env);
    const tapped = await movePhoto(env, id, way === "out", "lui");
    if (tapped === "none") return notFound();
    return tapped === "done" || tapped === "again" ? json({ tapped }, 200, fresh) : json({ [tapped]: true }, 409, fresh);
  }
  if (what === "photos" && rest.length === 0) return json({ photos: await lastPhotos(env) }, 200, fresh);
  let object: R2ObjectBody | null = null;
  if (what === "export" && NIGHT.test(rest[0] ?? "") && FILE.test(rest.slice(1).join("/"))) {
    object = await env.FILES.get(`exports/${rest.join("/")}`);
  } else if (what === "photo" && rest.length === 1 && isId(rest[0])) {
    const row = await env.DB.prepare("SELECT sha256, original FROM photo WHERE id = ?").bind(rest[0]).first<{ sha256: string; original: number }>();
    if (row) object = await env.FILES.get(row.original ? `originals/${rest[0]}` : `photos/${row.sha256}.jpg`);
  }
  if (!object) return notFound();
  if (what === "export" && rest[1] === "manifest.json") await collected(env, id, now);
  return new Response(object.body, {
    headers: { "content-type": object.httpMetadata?.contentType ?? "application/octet-stream", "content-length": String(object.size), "cache-control": "private, no-store" },
  });
}
