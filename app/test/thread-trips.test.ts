// How long her thread makes her page wait for the database: the
// read waits for four round trips, the sign-in's included, whatever the thread holds — it was seventeen — in the order
// the route's comments ask for; and what is written before the thread is read is still in that very answer. In the living
// dress the windows of the dishes are asked in the fourth, with everything else. All made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { ME, addHerKey, call, rows, undressed } from "./helpers";

beforeAll(async () => { await addHerKey(); });

type Answer = { turn: string | null; messages: { id: string; who: string; text: string; fixed_id: string | null; photos: string[] }[]; cards: { id: string; photos: { id: string }[] }[]; todo: unknown[] };
/** The same env; `trips`: what each round trip asked, in the order they left. */
function counted() {
  const trips: string[] = [], real = new Map<object, { stmt: D1PreparedStatement; sql: string }>();
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const go = <T>(f: () => Promise<T>) => { trips.push(sql); return f(); };
    const w = { bind: (...v: unknown[]) => wrap(stmt.bind(...v), sql), first: (...a: []) => go(() => stmt.first(...a)), all: () => go(() => stmt.all()), run: () => go(() => stmt.run()) } as unknown as D1PreparedStatement;
    real.set(w, { stmt, sql });
    return w;
  };
  // The draft whose window is made (window-kept.ts, `oneDraftWindow`) is looked for behind the answer: her page waits for none of it.
  const behind = (sql: string) => sql.startsWith("SELECT min(p.id) AS id, p.sha256 FROM card c");
  const DB = { prepare: (sql: string) => (behind(sql) ? env.DB.prepare(sql) : wrap(env.DB.prepare(sql), sql)), batch: (l: D1PreparedStatement[]) => { trips.push(l.map((s) => real.get(s)!.sql).join(";\n")); return env.DB.batch(l.map((s) => real.get(s)!.stmt)); } } as unknown as D1Database;
  return { env: { ...env, DB } as Env, trips };
}
const read = async (withEnv: Env = env) => (await call(`${ME}api/thread`, undefined, withEnv)).json<Answer>();

describe("her thread's read", () => {
  it("empty, then with messages, a photo, a card and a recipe: four round trips — the sign-in, what may be written first, the running turn, then everything else together, the windows of the dishes with it in the living dress and there alone", async () => {
    const steps = (trips: string[]) => trips.map((t) => (t.startsWith("SELECT id FROM session") ? "sign-in" : t.includes("INSERT OR IGNORE INTO message") ? "first" : t === "SELECT id FROM turn WHERE status = 'en cours'" ? "running turn" : t.includes("SELECT m.id, m.who, m.text") ? "the rest" : t));
    const empty = counted(), welcome = await read(empty.env);
    expect(steps(empty.trips)).toEqual(["sign-in", "first", "running turn", "the rest"]);
    expect(welcome.messages.map((m) => m.fixed_id)).toEqual(["welcome.1", "welcome.4", "welcome.2"]); // written by this read, and in it

    const [photo, unsized, recipe, card, said] = [newId(), newId(), newId(), newId(), newId()];
    await env.DB.batch([
      env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height) VALUES (?1, ?1, 1, 'image/jpeg', 640, 480), (?2, ?2, 1, 'image/jpeg', NULL, NULL)").bind(photo, unsized),
      env.DB.prepare("INSERT INTO message (id, who, text, photo_ids) VALUES (?, 'elle', 'made-up words', ?)").bind(said, JSON.stringify([photo])),
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(recipe),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(recipe, JSON.stringify({ title: "Made-up tart", photos: [{ id: photo }, { id: unsized }, { id: newId() }] })),
      env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state) VALUES (?, 'recette', ?, 1, 'ouverte')").bind(card, recipe),
    ]);
    const full = counted(), answer = await read(full.env);
    expect(steps(full.trips)).toEqual(["sign-in", "first", "running turn", "the rest"]);
    expect(full.trips[3]).toContain("photo_window");
    const before = counted();
    await read(undressed(before.env));
    expect(steps(before.trips)).toEqual(["sign-in", "first", "running turn", "the rest"]);
    expect(before.trips.join()).not.toContain("photo_window");
    expect(answer.messages.at(-1)).toMatchObject({ id: said, photos: [photo] });
    expect(answer.cards).toMatchObject([{ id: card, photos: [{ id: photo, width: 640, height: 480 }] }]); // neither the photo with no size, nor the one that is not there
    expect(answer.todo).toHaveLength(1);
  });

  it("a turn past its limit is frozen by the read that finds it, and its line is in that very answer", async () => {
    const turn = newId();
    await env.DB.prepare("INSERT INTO turn (id, status, started_at) VALUES (?, 'en cours', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-400 seconds'))").bind(turn).run();
    const answer = await read();
    expect([answer.turn, answer.messages.at(-1)?.fixed_id]).toEqual([null, "err.chat"]);
    expect(await rows("SELECT status FROM turn WHERE id = ?", turn)).toEqual([{ status: "coupé" }]);
  });

  it("a line she took back is not drawn, and a tap that names no line hides nothing", async () => {
    const [kept, back] = [newId(), newId()];
    await env.DB.batch([
      env.DB.prepare("INSERT INTO message (id, who, text) VALUES (?1, 'chat', 'made-up, kept'), (?2, 'chat', 'made-up, taken back')").bind(kept, back),
      env.DB.prepare(`INSERT INTO event (kind, who, data) VALUES ('tap', 'elle', json_object('tap', 'correct-back', 'line', ?)), ('tap', 'elle', '{"tap":"correct-back"}')`).bind(back),
    ]);
    const ids = (await read()).messages.map((m) => m.id);
    expect([ids.includes(kept), ids.includes(back)]).toEqual([true, false]);
  });
});
