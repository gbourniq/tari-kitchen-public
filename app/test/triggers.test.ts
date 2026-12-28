// The database holds what moves (design/architecture.md §5): every table refuses DELETE, the append-only ones refuse
// UPDATE too, and what is updated moves forward only — held by triggers, so a code path that forgets is refused.

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { newId } from "../src/ids";

const TABLES = ["access_key", "approval", "call_settings", "card", "event", "look", "message", "model_call", "photo", "photo_window", "recipe", "recipe_version", "schema_version",
  "session", "souvenir", "system_prompt", "turn", "turn_context", "turn_input", "turn_recipe", "wish"];
const APPEND_ONLY = ["call_settings", "event", "look", "message", "photo", "photo_window", "recipe_version", "schema_version", "souvenir", "system_prompt", "turn_context",
  "turn_input", "turn_recipe", "wish"];
/** The only three with no trigger, on purpose: counts and prints of whoever comes to the site, deleted each night; nothing she said or sent. A fourth is a decision, never an oversight. */
const NOT_GUARDED = ["adresse", "comptage", "passe"];
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

const run = (sql: string, ...params: unknown[]) => env.DB.prepare(sql).bind(...params).run();
const one = (sql: string, ...params: unknown[]) => env.DB.prepare(sql).bind(...params).first();

/** One made-up row in every table. */
async function seed() {
  const ids = { key: newId(), message: newId(), photo: newId(), turn: newId(), call: newId(), recipe: newId(), card: newId() };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO access_key (sha256, who) VALUES (?, 'elle')").bind(ids.key),
    env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?, 'elle', 'made up')").bind(ids.message),
    env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type) VALUES (?, 'made-up', 1, 'image/jpeg')").bind(ids.photo),
    env.DB.prepare(`INSERT INTO turn (id, status, started_at) VALUES (?, 'fait', ${NOW})`).bind(ids.turn),
    env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(ids.turn, ids.message),
    env.DB.prepare("INSERT INTO system_prompt (sha256, text) VALUES (?, 'made up')").bind(ids.call),
    env.DB.prepare(`INSERT INTO model_call (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro)
      VALUES (?, ?, 1, 'made-up', 'made-up', '[]', '[]', 1)`).bind(ids.call, ids.turn),
    env.DB.prepare("INSERT INTO event (kind, data) VALUES ('tap', '{}')"),
    env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(ids.recipe),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, '{}', 'tool')").bind(ids.recipe),
    env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").bind(ids.card, ids.recipe),
    env.DB.prepare("INSERT INTO wish (id, kind, text, summary) VALUES (?, 'souhait', 'made up', 'made up')").bind(newId()),
    env.DB.prepare("INSERT INTO turn_recipe (turn_id, recipe_id, how) VALUES (?, ?, 'save_draft')").bind(ids.turn, ids.recipe),
    env.DB.prepare("INSERT INTO call_settings (sha256, json) VALUES (?, '{}')").bind(ids.call),
    env.DB.prepare("INSERT INTO turn_context (sha256, text) VALUES (?, 'made up')").bind(ids.call),
    env.DB.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, 'made up')").bind(ids.key, ids.key),
    env.DB.prepare("INSERT INTO look (id, proposed_by) VALUES (?, 'agent')").bind(newId()),
    env.DB.prepare("INSERT INTO photo_window (sha256, sure, made_by) VALUES ('made-up', 0, 'lui')"),
    env.DB.prepare("INSERT INTO souvenir (souvenir, recipe_id, text, how) VALUES (?, ?, 'made up', 'dit')").bind(newId(), ids.recipe),
    env.DB.prepare(`INSERT INTO approval (id, token_sha256, kind, expires_at) VALUES (?, ?, 'retour', ${NOW})`).bind(newId(), newId()),
  ]);
  return ids;
}

describe("no row is ever deleted", () => {
  it("every table of the schema has its DELETE trigger, and is in this file's list; the three named above have none at all", async () => {
    const tables = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name`).all<{ name: string }>();
    expect(tables.results.map((t) => t.name)).toEqual([...TABLES, ...NOT_GUARDED].sort());
    const free = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name IN (?, ?, ?)").bind(...NOT_GUARDED).all();
    expect(free.results).toEqual([]);
    const guarded = await env.DB.prepare(`SELECT tbl_name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%BEFORE DELETE%'
      ORDER BY tbl_name`).all<{ tbl_name: string }>();
    expect(guarded.results.map((t) => t.tbl_name)).toEqual(TABLES);
  });

  it.each(TABLES)("%s refuses DELETE", async (table) => {
    await seed();
    await expect(run(`DELETE FROM ${table}`)).rejects.toThrow(/no_delete/);
  });
});

describe("the append-only tables refuse UPDATE", () => {
  it.each(APPEND_ONLY)("%s", async (table) => {
    await seed();
    await expect(run(`UPDATE ${table} SET at = 'made up'`)).rejects.toThrow(/append_only/);
  });
});

describe("what moves moves forward", () => {
  it("a turn: from « en cours » to one end, never out of an end, its start never changed", async () => {
    const id = newId();
    await run(`INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', ${NOW})`, id);
    await expect(run("UPDATE turn SET started_at = 'made up' WHERE id = ?", id)).rejects.toThrow(/forward_only/);
    await run("UPDATE turn SET status = 'échoué', error_kind = 'a test' WHERE id = ?", id);
    for (const status of ["en cours", "fait", "coupé"]) {
      await expect(run("UPDATE turn SET status = ? WHERE id = ?", status, id)).rejects.toThrow(/forward_only/);
    }
  });

  it("a model call is closed once, and what it was opened with never changes", async () => {
    const { call } = await seed();
    await expect(run("UPDATE model_call SET reserved_micro = 0 WHERE id = ?", call)).rejects.toThrow(/closed_once/);
    await run(`UPDATE model_call SET cost_micro = 5, closed_at = ${NOW} WHERE id = ?`, call);
    await expect(run(`UPDATE model_call SET cost_micro = 6, closed_at = ${NOW} WHERE id = ?`, call)).rejects.toThrow(/closed_once/);
    expect(await one("SELECT cost_micro FROM model_call WHERE id = ?", call)).toEqual({ cost_micro: 5 });
  });

  it("the five columns a call is replayed from are set when the row is opened and never after", async () => {
    const { call } = await seed();
    for (const column of ["run", "settings_sha256", "context_sha256", "photo_ids", "request_sha256"]) {
      await expect(run(`UPDATE model_call SET ${column} = 1, closed_at = ${NOW} WHERE id = ?`, call)).rejects.toThrow(/replay_fixed/);
    }
  });

  it("a card: from « ouverte » to faite or remplacée, never out of an end, nothing else about it changed", async () => {
    const { card } = await seed();
    await expect(run("UPDATE card SET version = 2 WHERE id = ?", card)).rejects.toThrow(/forward_only/);
    await run("UPDATE card SET state = 'faite' WHERE id = ?", card);
    for (const state of ["ouverte", "remplacée", "faite"]) {
      await expect(run("UPDATE card SET state = ? WHERE id = ?", state, card)).rejects.toThrow(/forward_only/);
    }
  });

  it("a key is revoked once, and nothing else about it changes", async () => {
    const { key } = await seed();
    await expect(run("UPDATE access_key SET who = 'lui' WHERE sha256 = ?", key)).rejects.toThrow(/revoked_once/);
    await run(`UPDATE access_key SET revoked_at = ${NOW} WHERE sha256 = ?`, key);
    await expect(run(`UPDATE access_key SET revoked_at = ${NOW} WHERE sha256 = ?`, key)).rejects.toThrow(/revoked_once/);
  });

  it("a sign-in is revoked once, and nothing else about it changes", async () => {
    const { key } = await seed();
    await expect(run("UPDATE session SET device = 'another' WHERE id = ?", key)).rejects.toThrow(/revoked_once/);
    await expect(run("UPDATE session SET sha256 = 'another' WHERE id = ?", key)).rejects.toThrow(/revoked_once/);
    await run(`UPDATE session SET revoked_at = ${NOW} WHERE id = ?`, key);
    await expect(run(`UPDATE session SET revoked_at = ${NOW} WHERE id = ?`, key)).rejects.toThrow(/revoked_once/);
  });

  it("a recipe: its versions never decrease, its slug never changes once set, ever_published never goes back", async () => {
    const { recipe } = await seed();
    await run("UPDATE recipe SET latest_version = 2, published_version = 2, slug = 'made-up', ever_published = 1, state = 'publiée' WHERE id = ?", recipe);
    for (const change of ["latest_version = 1", "published_version = 1", "published_version = NULL", "slug = 'another'", "slug = NULL", "ever_published = 0"]) {
      await expect(run(`UPDATE recipe SET ${change} WHERE id = ?`, recipe)).rejects.toThrow(/forward_only/);
    }
    await run("UPDATE recipe SET state = 'retirée' WHERE id = ?", recipe);
    expect(await one("SELECT state, latest_version, published_version, slug, ever_published FROM recipe WHERE id = ?", recipe))
      .toEqual({ state: "retirée", latest_version: 2, published_version: 2, slug: "made-up", ever_published: 1 });
  });
});
