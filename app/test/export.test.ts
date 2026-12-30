// The nightly export and his key's routes (design/architecture.md §3, §4, §13, §17): every table as JSON lines, a recipe as
// a file a person can open, the manifest written last and matching what it lists; the night it fails; the state's
// `last_export`; his key and a wrong key on `/o/`; and « from the backup alone » — the export fetched as the owner's computer's
// pull fetches it, replayed into an empty database and bucket of the tests' own, gives back every row and rebuilds a
// photo turn's calls to the letter. Every word, key, photo and reply here is made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as data from "../src/data";
import { nightlyExport, type Manifest } from "../src/export";
import { newId, sha256Hex } from "../src/ids";
import { buildRequest } from "../src/request";
import { windowOf } from "../src/window-kept";
import { JFIF, TOKEN, addHerKey, call, fakeJpeg, putPhoto, rows, send } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";
import { runner } from "./wish-helpers";

// Every test here exports the whole database; measured on a 16-busy-loop computer they take 0.3 to 2.1 s (0.01 to 0.8 s
// quiet) against vitest's 5 s default, which a loaded gate run has crossed — so a file-wide 30 s, no behaviour changed.
vi.setConfig({ testTimeout: 30_000 });

/** A made-up key of his key's shape: 43 URL-safe characters. */
const HIS_KEY = "madeUpOwnerKeyForTheGate_not_his_0000000000";
const O = `/o/${HIS_KEY}/`;
const night = (day: number) => new Date(`2026-12-${day}T02:00:00.000Z`);
/** The site's state, read under this file's own key. */
const state = async () => (await runner("sante", env, { method: "GET" }, HIS_KEY)).json<{ last_export: string }>();
const count = async (sql: string) => (await rows<{ n: number }>(sql))[0]!.n;
const stored = async (key: string) => new Uint8Array(await (await env.FILES.get(key))!.arrayBuffer());

/** The bucket, recording each key written; `failAt` makes one write fail, as a night that goes wrong. */
function watched(failAt = "") {
  const puts: string[] = [];
  const sizes: number[] = [];
  const files = new Proxy(env.FILES, {
    get(target, prop) {
      if (prop === "put") {
        return (key: string, value: Uint8Array | string, ...rest: [R2PutOptions]) => {
          if (failAt && key.includes(failAt)) throw new Error("a made-up failure of the bucket");
          puts.push(key);
          sizes.push(typeof value === "string" ? value.length : value.byteLength);
          return target.put(key, value, ...rest);
        };
      }
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { puts, sizes, env: { ...env, FILES: files } as Env };
}

const RECIPE = newId();
const DRAFT = newId();
const DISH = newId();
const ORIGINAL = newId();
/** The same picture as DISH, stored under a second id · a made-up row for an original of 60 MB · a recipe whose body is JSON null. */
const TWIN = newId();
const HUGE = newId();
const BROKEN = newId();
const dish = fakeJpeg(640, 480, [JFIF]);
const original = new TextEncoder().encode("made-up bytes of a photo her page could not redraw");

beforeAll(async () => {
  await addHerKey();
  await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who) VALUES (?, 'lui')").bind(await sha256Hex(HIS_KEY)).run();
  expect((await putPhoto(DISH, newId(), dish)).status).toBe(200);
  expect((await putPhoto(ORIGINAL, newId(), original, "original", "image/heic")).status).toBe(200);
  expect((await putPhoto(TWIN, newId(), dish)).status).toBe(200);
  await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, original) VALUES (?, ?, 60000000, 'image/heic', 1)").bind(HUGE, "0".repeat(64)).run();
  const body = {
    title: "Tarte inventée", category: "Desserts", serves: "6", time: "45 min",
    ingredients: [{ text: "200 g de farine", unsure: false }, { text: "3 pommes", unsure: true }],
    steps: ["Étaler la pâte.", "Cuire 30 minutes."], tip: "Un peu de cannelle.", story: "Une histoire inventée.",
    photos: [{ id: DISH, kind: "plat" }], words: ["des mots inventés\nsur deux lignes"],
  };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?, 'tarte-inventee', 'publiée', 1, 2, 1)").bind(RECIPE),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(RECIPE, JSON.stringify(body)),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 2, ?, 'tool')").bind(RECIPE, JSON.stringify({ ...body, time: "50 min" })),
    env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(DRAFT),
    // Where the dish stands in that photo: worked out, then put right on the owner's word. The backup test below gives both back.
    env.DB.prepare(`INSERT INTO photo_window (sha256, method, sure, x, y, w, h, r, crop_x, crop_y, crop_w, crop_h, tone, made_by)
      VALUES (?, 1, 1, 0.1204, 0.2, 0.7, 0.6001, 0.5, 0.05, 0.14, 0.84, 0.72, '#aa461e', 'méthode')`).bind(await sha256Hex(dish)),
    env.DB.prepare("INSERT INTO photo_window (sha256, sure, made_by) VALUES (?, 0, 'lui')").bind(await sha256Hex(dish)),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(DRAFT, JSON.stringify({ title: "Brouillon inventé" })),
  ]);
});

describe("the night's export", () => {
  it("writes every table as JSON lines in creation order, then the manifest, last — each file as the manifest says", async () => {
    const w = watched();
    const manifest = (await nightlyExport(w.env, night(23)))!;
    expect(w.puts.at(-1)).toBe("exports/2026-12-23/manifest.json");
    expect(w.puts.filter((k) => k.endsWith("manifest.json"))).toHaveLength(1);
    expect(w.puts.every((k) => k.startsWith("exports/2026-12-23/"))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(await stored("exports/2026-12-23/manifest.json")))).toEqual(manifest);
    expect(manifest.night).toBe("2026-12-23");

    const ours = (await rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT IN ('d1_migrations', 'adresse', 'comptage', 'passe') ORDER BY name")).map((r) => r.name); // the door's three counts, by name: door-night.test.ts
    expect(Object.keys(manifest.tables)).toEqual(ours);
    for (const name of ["access_key", "message", "photo", "turn", "model_call", "event", "recipe", "recipe_version", "card", "wish", "schema_version"]) expect(ours).toContain(name);
    expect(w.puts[0]).toBe("exports/2026-12-23/started.json");
    expect(manifest.files.map((f) => f.path)).toEqual([...ours.map((t) => `tables/${t}.0001.jsonl`), "recettes/tarte-inventee.md", `recettes/${DRAFT}.md`]);
    for (const file of manifest.files) {
      const bytes = await stored(`exports/2026-12-23/${file.path}`);
      expect([file.path, bytes.byteLength, await sha256Hex(bytes)]).toEqual([file.path, file.bytes, file.sha256]);
    }
    for (const table of ours) {
      const lines = new TextDecoder().decode(await stored(`exports/2026-12-23/tables/${table}.0001.jsonl`)).split("\n").filter(Boolean);
      expect(lines.length, table).toBe(manifest.tables[table]);
      // The `export` event is written after the tables are read, so `event` holds one row more by now.
      if (table !== "event") expect(lines.map((l) => JSON.parse(l)), table).toEqual(await rows(`SELECT * FROM ${table} ORDER BY rowid`));
    }
    // The same picture stored under two ids is one object, listed once; an original past the size kept out of a
    // commit says so (its row is made up: no object of that size is stored here).
    expect(manifest.tables.photo).toBe(4);
    expect(manifest.tables.photo_window).toBe(2);
    expect(manifest.photos).toEqual([
      { id: DISH, key: `photos/${await sha256Hex(dish)}.jpg`, sha256: await sha256Hex(dish), bytes: dish.byteLength },
      { id: ORIGINAL, key: `originals/${ORIGINAL}`, sha256: await sha256Hex(original), bytes: original.byteLength },
      { id: HUGE, key: `originals/${HUGE}`, sha256: "0".repeat(64), bytes: 60_000_000, not_in_commit: true },
    ]);
    const [event] = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'export' ORDER BY id DESC LIMIT 1");
    expect(JSON.parse(event!.data)).toMatchObject({ night: "2026-12-23", files: manifest.files.length, photos: 3 });
    expect((await state()).last_export).toBe("2026-12-23");
  });

  it("writes a recipe as a file a person can open: its title, state, latest and published versions, its photos named", async () => {
    await nightlyExport(env, night(23));
    const md = new TextDecoder().decode(await stored("exports/2026-12-23/recettes/tarte-inventee.md"));
    expect(md.startsWith("# Tarte inventée\n\nÉtat : publiée\n\n## Dernière version (2)\n\nCatégorie : Desserts\nPour : 6\nTemps : 50 min\n\n"
      + "### Ingrédients\n\n- 200 g de farine\n- 3 pommes (à vérifier)\n\n### Étapes\n\n1. Étaler la pâte.\n2. Cuire 30 minutes.\n\n"
      + "### Son astuce\n\nUn peu de cannelle.\n\n### Son histoire\n\nUne histoire inventée.\n\n### Ses mots\n\n> des mots inventés\n> sur deux lignes\n\n"
      + `### Photos\n\n- plat : photos/${await sha256Hex(dish)}.jpg\n\n## Version publiée (1)\n\nCatégorie : Desserts\nPour : 6\nTemps : 45 min\n`)).toBe(true);
    const draft = new TextDecoder().decode(await stored(`exports/2026-12-23/recettes/${DRAFT}.md`));
    expect(draft).toBe("# Brouillon inventé\n\nÉtat : brouillon\n\n## Dernière version (1)\n\n");
  });

  it("a night is one run's: a second run that night — after it, or while it still goes — writes no file and no row", async () => {
    // Two at once: one of them takes the night, the other returns at once.
    const both = await Promise.all([nightlyExport(env, night(21)), nightlyExport(env, night(21))]);
    expect(both.filter((m) => m !== null)).toHaveLength(1);
    const w = watched();
    const events = await count("SELECT count(*) AS n FROM event");
    const objects = (await env.FILES.list({ prefix: "exports/2026-12-21/" })).objects.map((o) => `${o.key} ${o.etag}`);
    expect(await nightlyExport(w.env, night(21))).toBeNull();
    expect(w.puts).toEqual(["exports/2026-12-21/started.json"]); // asked for, and refused by the bucket: it is there
    expect((await env.FILES.list({ prefix: "exports/2026-12-21/" })).objects.map((o) => `${o.key} ${o.etag}`)).toEqual(objects);
    expect(await count("SELECT count(*) AS n FROM event")).toBe(events);
  });

  it("the night it fails: no manifest, an alerte row, his read of the state still shows the last good night, and the next night is whole", async () => {
    await nightlyExport(env, night(17));
    const w = watched("tables/message.0001.jsonl");
    await expect(nightlyExport(w.env, night(24))).rejects.toThrow("a made-up failure of the bucket");
    expect(await env.FILES.head("exports/2026-12-24/manifest.json")).toBeNull();
    const [alerte] = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' ORDER BY id DESC LIMIT 1");
    expect(JSON.parse(alerte!.data)).toEqual({ cause: "export", night: "2026-12-24", message: "a made-up failure of the bucket" });
    expect((await state()).last_export).toBe("2026-12-17");
    expect(await nightlyExport(env, night(24))).toBeNull(); // a failed night is not begun again
    expect((await nightlyExport(env, night(25)))!.night).toBe("2026-12-25");
  });

  it("freezes a turn left running, as every reader does — and a freeze that fails is said, the night still whole", async () => {
    const stuck = newId();
    await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', '2026-12-01T00:00:00.000Z')").bind(stuck).run();
    // The freeze reads the stuck turns first: that one query fails here, and every other goes through.
    const db = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === "prepare") {
          return (sql: string) => {
            if (sql.startsWith("SELECT id FROM turn WHERE status = 'en cours'")) throw new Error("a made-up failure of the database");
            return target.prepare(sql);
          };
        }
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    expect((await nightlyExport({ ...env, DB: db } as Env, night(19)))!.night).toBe("2026-12-19");
    const alertes = (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte'")).map((a) => JSON.parse(a.data));
    expect(alertes).toContainEqual({ cause: "export", night: "2026-12-19", step: "freeze", message: "a made-up failure of the database" });
    expect(await rows("SELECT status FROM turn WHERE id = ?", stuck)).toEqual([{ status: "en cours" }]);
    await nightlyExport(env, night(20));
    expect(await rows("SELECT status FROM turn WHERE id = ?", stuck)).toEqual([{ status: "coupé" }]);
  });
});

describe("his key's routes, /o/<key>/…", () => {
  it("his key reads the night's files and any photo, an original included; nothing is written but that he came for the night (pull-missed.test.ts)", async () => {
    const manifest = (await nightlyExport(env, night(27)))!;
    const events = await count("SELECT count(*) AS n FROM event");
    const got = await call(`${O}export/2026-12-27/manifest.json`);
    expect([got.status, got.headers.get("content-type"), got.headers.get("cache-control")]).toEqual([200, "application/json", "private, no-store"]);
    expect(await got.json()).toEqual(manifest);
    const table = await call(`${O}export/2026-12-27/tables/recipe.0001.jsonl`);
    expect(await sha256Hex(await table.arrayBuffer())).toBe(manifest.files.find((f) => f.path === "tables/recipe.0001.jsonl")!.sha256);
    expect((await call(`${O}export/2026-12-27/recettes/tarte-inventee.md`)).status).toBe(200);
    expect(new Uint8Array(await (await call(`${O}photo/${DISH}`)).arrayBuffer())).toEqual(dish);
    const kept = await call(`${O}photo/${ORIGINAL}`);
    expect([kept.headers.get("content-type"), new Uint8Array(await kept.arrayBuffer())]).toEqual(["image/heic", original]);
    expect(await count("SELECT count(*) AS n FROM event")).toBe(events + 1);
  });

  it("a wrong key, a key of hers, her sign-in's token, a revoked key, another method or a path that is not a night's file: 404, and no event or key row", async () => {
    await nightlyExport(env, night(27));
    const revoked = "madeUpRevokedKeyForTheGate_not_his_00000000";
    await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who, revoked_at) VALUES (?, 'lui', '2026-12-22T00:00:00.000Z')").bind(await sha256Hex(revoked)).run();
    // A key row that is not his: it opens nothing of his.
    const hers = "h".repeat(43);
    await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who) VALUES (?, 'elle')").bind(await sha256Hex(hers)).run();
    const before = await count("SELECT (SELECT count(*) FROM event) + (SELECT count(*) FROM access_key) AS n");
    const file = "export/2026-12-27/manifest.json";
    for (const path of [
      `/o/${"x".repeat(43)}/${file}`, `/o/${hers}/${file}`, `/o/${TOKEN}/${file}`, `/o/${revoked}/${file}`, `/o/short/${file}`, `/o//${file}`, "/o/",
      `${O}export/2026-12-28/manifest.json`, `${O}export/2026-12-27/tables/nothing.0001.jsonl`, `${O}export/2026-12-27/other.txt`,
      `${O}export/2026-12-27/started.json`, `${O}export/2026-12-27/tables/recipe.jsonl`, `${O}export/2026-12-27/tables/recipe.0001.jsonl/more`, `${O}export/latest/manifest.json`, `${O}export/2026-12-27/%2e%2e/%2e%2e/photos/x.jpg`,
      `${O}photo/${newId()}`, `${O}photo/not-an-id`, `${O}photos/${DISH}`, `${O}`,
    ]) expect((await call(path)).status, path).toBe(404);
    expect((await call(`${O}${file}`, { method: "POST" })).status).toBe(404);
    expect((await call(`${O}${file}`, { method: "DELETE" })).status).toBe(404);
    expect(await count("SELECT (SELECT count(*) FROM event) + (SELECT count(*) FROM access_key) AS n")).toBe(before);
    expect((await call(`${O}${file}`)).status).toBe(200);
  });
});

describe("from the backup alone", () => {
  // The rows are replayed here with bound values; the restore's own literal SQL is proven on a local database by
  // test-node/export-scripts.test.ts, and on a remote one only by the restore proof.
  it("the export, fetched through /o/ and replayed with bound values into an empty database, gives back every row and rebuilds a photo turn's two calls", async () => {
    const stub = stubModel([
      { body: message([saveDraft("toolu_b1", { title: "Made-up backed-up recipe" })], "tool_use") },
      { body: message([text("A made-up reply.")]) },
    ]);
    const { turn } = await send("made-up words", fakeJpeg(1024, 768, [JFIF]));
    const manifest = (await nightlyExport(env, night(29))) as Manifest;

    // What the pull and restore.sh do, in the tests' own empty database and bucket: the schema first, then each row
    // as its own INSERT OR IGNORE, then each photo, its hash checked.
    await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS);
    for (const table of Object.keys(manifest.tables)) {
      const lines: string[] = [];
      for (const part of manifest.files.filter((f) => f.path.startsWith(`tables/${table}.`))) {
        const file = await (await call(`${O}export/2026-12-29/${part.path}`)).text();
        expect(await sha256Hex(file)).toBe(part.sha256);
        lines.push(...file.split("\n").filter(Boolean));
      }
      if (table !== "schema_version") {
        for (const line of lines) {
          const row = JSON.parse(line) as Record<string, unknown>;
          const columns = Object.keys(row);
          await env.BACKUP_DB.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
        }
        const back = (await env.BACKUP_DB.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results;
        expect(back.map((r) => JSON.stringify(r)), table).toEqual(lines);
      }
    }
    for (const photo of manifest.photos) {
      if (photo.id === HUGE) continue; // a made-up row: no object of 60 MB is stored here
      const bytes = new Uint8Array(await (await call(`${O}photo/${photo.id}`)).arrayBuffer());
      expect(await sha256Hex(bytes)).toBe(photo.sha256);
      await env.BACKUP_FILES.put(photo.key, bytes);
    }

    const backup = { ...env, DB: env.BACKUP_DB, FILES: env.BACKUP_FILES } as Env;
    expect(await windowOf(backup, await sha256Hex(dish))).toMatchObject({ made_by: "lui", sure: 0 });
    const calls = (await env.BACKUP_DB.prepare("SELECT * FROM model_call WHERE turn_id = ? ORDER BY n").bind(turn).all<Record<string, any>>()).results;
    expect(calls).toHaveLength(2);
    for (const [i, r] of calls.entries()) {
      const spec: data.CallSpec = {
        turnId: r.turn_id, run: r.run, n: r.n, systemSha: r.system_sha256, settingsSha: r.settings_sha256, contextSha: r.context_sha256,
        messageIds: JSON.parse(r.message_ids), photoIds: JSON.parse(r.photo_ids), toolResults: JSON.parse(r.tool_results),
      };
      const rebuilt = JSON.stringify(buildRequest(await data.requestParts(backup, spec)));
      expect(rebuilt).toBe(stub.sent[i]!.text);
      expect(await sha256Hex(rebuilt)).toBe(r.request_sha256);
    }
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain('"type":"image"');
  });
});

// After every test that reads her recipes through her chat: a body that is JSON null also stops recipes.ts's own
// reading, which is not this module's Before « a year of her chat », never after:
// that test leaves 24 MB of model_call rows, and a night exported over them here took about 1.2 s of the default 5 s
// test timeout on a quiet computer — red under a loaded gate run, green in the next.
describe("a recipe whose body cannot be read", () => {
  it("never costs the night: its body goes as stored, and an alerte names it", async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(BROKEN),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, 'null', 'tool')").bind(BROKEN),
    ]);
    const manifest = (await nightlyExport(env, night(31)))!;
    expect(manifest.files.map((f) => f.path)).toContain(`recettes/${BROKEN}.md`);
    expect(new TextDecoder().decode(await stored(`exports/2026-12-31/recettes/${BROKEN}.md`))).toBe(`# ${BROKEN}\n\nÉtat : brouillon\n\n\`\`\`\nnull\n\`\`\`\n`);
    expect(new TextDecoder().decode(await stored("exports/2026-12-31/recettes/tarte-inventee.md"))).toContain("# Tarte inventée");
    const alertes = (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte'")).map((a) => JSON.parse(a.data));
    expect(alertes).toContainEqual(expect.objectContaining({ cause: "export", night: "2026-12-31", step: "recette", recipe: BROKEN }));
    expect((await state()).last_export).toBe("2026-12-31");
  });
});

describe("a year of her chat", () => {
  // §13's estimate: a `model_call` row of about 3 KB, ten turns a day of two calls — about 2 MB a month, 24 MB a year.
  const YEAR_OF_CALLS = 7300;
  const MIB = 1024 * 1024;

  it("a model_call table of 24 MB is exported whole, and nothing larger than 6 MiB is ever handed to the bucket at once", async () => {
    const reply = JSON.stringify([{ type: "text", text: "une réponse inventée, ".repeat(140) }]);
    for (let done = 0; done < YEAR_OF_CALLS; done += 100) {
      await env.DB.batch(Array.from({ length: 100 }, (_, i) => env.DB.prepare(`INSERT INTO model_call
        (id, turn_id, n, model, system_sha256, message_ids, tool_results, reserved_micro, reply, cost_micro, closed_at)
        VALUES (?, ?, ?, 'made-up-model', ?, '[]', '[]', 100, ?, 42, '2026-12-22T19:40:00.000Z')`).bind(newId(), newId(), done + i, "0".repeat(64), reply)));
    }
    const w = watched();
    const manifest = (await nightlyExport(w.env, night(30)))!;
    expect(manifest.tables.model_call).toBeGreaterThanOrEqual(YEAR_OF_CALLS);
    const parts = manifest.files.filter((f) => f.path.startsWith("tables/model_call."));
    const total = parts.reduce((sum, f) => sum + f.bytes, 0);
    expect(total).toBeGreaterThan(23 * MIB);
    expect(Math.max(...w.sizes)).toBeLessThan(6 * MIB);
    let lines = 0;
    for (const part of parts) {
      const bytes = await stored(`exports/2026-12-30/${part.path}`);
      expect([part.path, bytes.byteLength, await sha256Hex(bytes)]).toEqual([part.path, part.bytes, part.sha256]);
      lines += new TextDecoder().decode(bytes).split("\n").length - 1;
    }
    expect(lines).toBe(manifest.tables.model_call);
    expect(w.puts.at(-1)).toBe("exports/2026-12-30/manifest.json");
  }, 120_000);
});
