// Her thread read by its end (design/decisions.md): the last forty messages, then forty more above, or
// whatever leads to something older — what is given always runs, without a hole, from one message to the end. One
// thread of a thousand messages, grown in this order; nothing is ever deleted, so the order of the tests counts.
// Every word here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as data from "../src/data";
import { newId } from "../src/ids";
import * as recipes from "../src/recipes";
import { ME, addHerKey, anon, call, post, rows } from "./helpers";
import { withBot } from "./stub-telegram";
import { HIS_KEY, addHisKey } from "./wish-helpers";

beforeAll(() => addHerKey());

type Answer = {
  messages: data.ThreadMessage[]; older: boolean; cards: { id: string }[]; looks: { look: string }[]; turn: string | null;
  todo: recipes.TodoLine[]; wishes: number; avis: { message: string } | null; corrects: Record<string, unknown>; recalls: Record<string, unknown>;
};
/** A read with exactly these words after the address: as any page may ask. */
const plainRead = async (query: string, withEnv: Env = env): Promise<Answer> => {
  const res = await call(`${ME}api/thread${query}`, undefined, withEnv);
  expect(res.status, query).toBe(200);
  return res.json<Answer>();
};
/** A read of today's page, which says that it can hold a part of her thread. */
const read = (asked = "", withEnv: Env = env) => plainRead(`?part=1${asked && `&${asked}`}`, withEnv);
const ids = (a: Answer) => a.messages.map((m) => m.id);
const cardsOf = (a: Answer) => a.cards.map((c) => c.id);
const looksOf = (a: Answer) => a.looks.map((l) => l.look);

/** Message `k` of the made-up thread: 0 to 996, one a second, long before today — so the three lines of the welcome, written by the first read, are its last three. */
const idOf = (k: number) => k.toString(16).padStart(32, "0");
const at = (k: number, ms = 0) => new Date(Date.UTC(2020, 0, 1) + k * 1000 + ms).toISOString();
/** The two lines of one turn with a message of hers between them, a turn of one line, a look's turn, and the line of a wish. */
const [TWO, ONE, LOOK] = [newId(), newId(), newId()];
const TURN = new Map([[101, TWO], [103, TWO], [301, ONE], [501, LOOK]]);
const WISH_LINE = 701;
const PHOTO = newId();
/** 958 to 962 are of the same instant, and the last forty of a thousand begin at 960: the cut falls among them. */
const atOf = (k: number) => at(k >= 958 && k <= 962 ? 958 : k);

async function grow(from: number, to: number) {
  for (let start = from; start <= to; start += 90) {
    const some = Array.from({ length: Math.min(90, to - start + 1) }, (_, i) => start + i);
    await env.DB.batch(some.map((k) => env.DB.prepare("INSERT INTO message (id, who, text, photo_ids, turn_id, at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(idOf(k), k % 2 ? "chat" : "elle", `made-up message ${k}`, k === 970 ? JSON.stringify([PHOTO]) : "[]", TURN.get(k) ?? null, atOf(k))));
  }
}
const everyId = async () => (await rows<{ id: string }>("SELECT id FROM message ORDER BY at, id")).map((r) => r.id);

/** The same env, and how many round trips it made. */
function counted() {
  let trips = 0;
  const real = new Map<object, D1PreparedStatement>();
  const wrap = (stmt: D1PreparedStatement): D1PreparedStatement => {
    const go = <T>(f: () => Promise<T>) => { trips += 1; return f(); };
    const w = { bind: (...v: unknown[]) => wrap(stmt.bind(...v)), first: (...a: []) => go(() => stmt.first(...a)), all: () => go(() => stmt.all()), run: () => go(() => stmt.run()) } as unknown as D1PreparedStatement;
    real.set(w, stmt);
    return w;
  };
  // The draft whose window is made is looked for behind the answer (thread-trips.test.ts): not counted.
  const behind = (sql: string) => sql.startsWith("SELECT min(p.id) AS id, p.sha256 FROM card c");
  const DB = { prepare: (sql: string) => (behind(sql) ? env.DB.prepare(sql) : wrap(env.DB.prepare(sql))), batch: (l: D1PreparedStatement[]) => { trips += 1; return env.DB.batch(l.map((s) => real.get(s)!)); } } as unknown as D1Database;
  return { env: { ...env, DB } as Env, trips: () => trips };
}

describe("the last forty, as her thread grows", () => {
  it("nothing yet: the welcome is written, all its lines are given, and nothing is older", async () => {
    const a = await read();
    expect(a.messages.map((m) => m.fixed_id)).toEqual(["welcome.1", "welcome.4", "welcome.2"]);
    expect(a.older).toBe(false);
  });

  it("forty: all of them, nothing older; forty-one: the last forty, one older, and it comes when it is asked for", async () => {
    await grow(960, 996);
    const forty = await read();
    expect([forty.messages.length, forty.older]).toEqual([40, false]);
    await grow(959, 959);
    const last = await read();
    expect([last.messages.length, last.older, ids(last)[0]]).toEqual([40, true, idOf(960)]);
    const all = await read(`from=${idOf(960)}&older=1`);
    expect([ids(all), all.older]).toEqual([await everyId(), false]);
  });

  it("a thousand: up to the very first, forty at a time — each once, in order, five of the same instant across the cut, and never a hole", async () => {
    await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height) VALUES (?1, ?1, 1, 'image/jpeg', 640, 480)").bind(PHOTO).run();
    await grow(0, 958);
    const all = await everyId();
    expect(all).toHaveLength(1000);
    let a = await read();
    expect(ids(a)).toEqual(all.slice(-40));
    expect(a.messages.find((m) => m.id === idOf(970))).toMatchObject({ photos: [PHOTO], shapes: [[640, 480]] });
    for (let held = 80; a.older; held += 40) {
      expect(held).toBeLessThanOrEqual(1000);
      a = await read(`from=${ids(a)[0]}&older=1`);
      expect(ids(a)).toEqual(all.slice(-held));
    }
    expect(ids(a)).toEqual(all);
    // What she holds is given again as it was, by a read that asks for nothing more.
    expect(ids(await read(`from=${idOf(500)}`))).toEqual(all.slice(500));
  }, 60_000);

  it("his view of her page is still of the whole thread", async () => {
    expect(await data.thread(env)).toHaveLength(1000);
  });

  // Such a page puts each answer in place of all it holds: given the last forty, her thread would shrink in her view.
  it("a page left open since before this release does not say « part »: it is given her whole thread, each message once, in order, whatever else it asks", async () => {
    const all = await everyId();
    for (const query of ["", "?micro=1", "?micro=0", "?part=", "?part=0", `?micro=1&from=${idOf(960)}`, `?micro=1&from=${idOf(960)}&older=1`, `?micro=1&around=${idOf(600)}`]) {
      const a = await plainRead(query);
      expect(ids(a), query).toEqual(all);
      expect(a.older, query).toBe(false);
    }
    expect(ids(await plainRead("?micro=1&part=1"))).toEqual(all.slice(-40));
  }, 60_000);
});

describe("what leads to something older", () => {
  const [incomplete, complete, unshown] = [newId(), newId(), newId()], [CARD_TWO, CARD_ONE, CARD_TAP] = [newId(), newId(), newId()], [LOOK_CHAT, LOOK_WISH] = [newId(), newId()];
  beforeAll(async () => {
    const recipe = (id: string, body: object) => [
      env.DB.prepare("INSERT INTO recipe (id, state, latest_version) VALUES (?, 'brouillon', 1)").bind(id),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(id, JSON.stringify({ photos: [], ingredients: [], steps: [], ...body })),
    ];
    const card = (id: string, of: string, state: string, turn: string | null, when: string) =>
      env.DB.prepare("INSERT INTO card (id, kind, recipe_id, version, state, turn_id, at) VALUES (?, 'recette', ?, 1, ?, ?, ?)").bind(id, of, state, turn, when);
    const whole = { ingredients: [{ text: "3 made-up eggs", unsure: false }], steps: ["Made-up step."] };
    await env.DB.batch([
      ...recipe(incomplete, { title: "Made-up, nothing in it" }), ...recipe(complete, { title: "Made-up, ready", ...whole }), ...recipe(unshown, { title: "Made-up, with no card", ...whole }),
      card(CARD_TWO, incomplete, "ouverte", TWO, at(100, 500)), card(CARD_ONE, complete, "remplacée", ONE, at(300, 500)), card(CARD_TAP, complete, "ouverte", null, at(400, 500)),
      env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('look proposé', ?, ?, ?)").bind(LOOK, JSON.stringify({ look: LOOK_CHAT, given: {} }), at(500, 500)),
      env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('look proposé', 'lui', ?, ?)").bind(JSON.stringify({ look: LOOK_WISH, given: {}, wish: newId(), message: idOf(WISH_LINE) }), at(WISH_LINE)),
      env.DB.prepare("INSERT INTO wish (id, kind, text, summary) VALUES (?, 'souhait', 'made-up wish', 'made up')").bind(newId()),
    ]);
  });

  it.each([
    ["a message", idOf(600), 580], ["a card made in a turn", CARD_ONE, 281], ["a card whose turn has lines on both sides of a message of hers", CARD_TWO, 83],
    ["a card made by a tap", CARD_TAP, 380], ["a look the chat proposed", LOOK_CHAT, 481], ["a wish's card", LOOK_WISH, 681],
  ])("%s: from twenty messages before the line it stands under, to the end", async (_what, id, first) => {
    const a = await read(`around=${id}`);
    expect([ids(a)[0], a.messages.length, a.older]).toEqual([idOf(first), 1000 - first, true]);
    expect([...ids(a), ...cardsOf(a), ...looksOf(a)]).toContain(id);
  });

  it("near the very first message: from the first, and nothing older", async () => {
    const a = await read(`around=${idOf(5)}`);
    expect([ids(a)[0], a.older]).toEqual([idOf(0), false]);
  });

  it("of what the page holds and what it is led to, the earlier wins: nothing it held is lost", async () => {
    expect(ids(await read(`from=${idOf(200)}&around=${idOf(600)}`))[0]).toBe(idOf(200));
    expect(ids(await read(`from=${idOf(600)}&around=${idOf(200)}`))[0]).toBe(idOf(180));
    expect(ids(await read(`from=${idOf(600)}&older=1&around=${idOf(599)}`))[0]).toBe(idOf(560));
  });

  it("an id that names nothing, or is badly written, is as if it were not there: the last forty, and no error", async () => {
    for (const bad of [`around=${newId()}`, `from=${newId()}`, `from=${newId()}&older=1`, "around=zz", "from='%3B--", `from=${"A".repeat(32)}`, "from=&around=", "older=1", "older=yes"]) {
      const a = await read(bad);
      expect([ids(a)[0], a.messages.length, a.older], bad).toEqual([idOf(960), 40, true]);
    }
    expect(ids(await read(`from=${idOf(700)}&around=${newId()}`))[0]).toBe(idOf(700));
  });

  it("the cards and the looks are those of the turns of its messages, and those made since: a turn cut in two gives its card", async () => {
    const holds = async (from: number, id: string) => { const a = await read(`from=${idOf(from)}`); return [...cardsOf(a), ...looksOf(a)].includes(id); };
    // The turn's second line is in, though its first and the card itself are above: the card is there. Without that line, it is not.
    expect([await holds(102, CARD_TWO), await holds(103, CARD_TWO), await holds(104, CARD_TWO)]).toEqual([true, true, false]);
    expect([await holds(400, CARD_TAP), await holds(401, CARD_TAP)]).toEqual([true, false]);
    expect([await holds(501, LOOK_CHAT), await holds(502, LOOK_CHAT)]).toEqual([true, false]);
    expect([await holds(WISH_LINE, LOOK_WISH), await holds(WISH_LINE + 1, LOOK_WISH)]).toEqual([true, false]);
    const last = await read();
    expect([cardsOf(last), looksOf(last)]).toEqual([[], []]);
    // A page from before this release has them all, as it always had.
    const before = await plainRead("?micro=1");
    expect(cardsOf(before)).toEqual(expect.arrayContaining([CARD_TWO, CARD_ONE, CARD_TAP]));
    expect(looksOf(before)).toEqual(expect.arrayContaining([LOOK_CHAT, LOOK_WISH]));
  });

  it("her list, her wishes, the thumbs and the running turn are of the whole thread, whatever is asked; each line of the list names the card its touch leads to", async () => {
    const same = (a: Answer) => ({ todo: a.todo, wishes: a.wishes, avis: a.avis, turn: a.turn });
    const last = await read();
    for (const asked of [`from=${idOf(0)}`, `from=${idOf(600)}&older=1`, `around=${CARD_TWO}`]) expect(same(await read(asked)), asked).toEqual(same(last));
    expect([last.wishes, last.avis?.message, last.turn]).toEqual([1, idOf(995), null]);
    const card = (a: Answer, of: string) => a.todo.find((t) => t.recipe_id === of)!.card;
    expect([card(last, incomplete), card(last, complete), card(last, unshown)]).toEqual([CARD_TWO, CARD_TAP, null]);
    // The touch leads where the line said: to that card — and where it said none, to a new one, which the line names from then on.
    const touch = async (of: string) => (await (await post(`${ME}api/todo/${of}`, { field: null })).json<{ card: string }>()).card;
    expect(await touch(incomplete)).toBe(CARD_TWO);
    expect(await touch(complete)).toBe(CARD_TAP);
    const made = await touch(unshown);
    expect([CARD_TWO, CARD_ONE, CARD_TAP]).not.toContain(made);
    expect(card(await read(), unshown)).toBe(made);
    expect(await touch(unshown)).toBe(made);
  });

  it("a question that waits comes with its recipe though its card is far above", async () => {
    await post(`${ME}api/todo/${incomplete}`, { field: "ingredients" });
    const a = await read(), line = a.messages.at(-1)!;
    expect(a.corrects[line.id]).toEqual({ title: "Made-up, nothing in it", card: CARD_TWO, recipe: incomplete });
    expect(cardsOf(a)).not.toContain(CARD_TWO);
    expect(cardsOf(await read(`around=${CARD_TWO}`))).toContain(CARD_TWO);
  });

  it("his preview still has her whole thread, and its list names the same cards as hers", async () => {
    await addHisKey();
    const res = await anon(`/o/${HIS_KEY}/apercu/cuisine/api/thread`, {}, withBot({ TARI_ENV: "test" }));
    expect(res.status).toBe(200);
    const his = await res.json<Answer>(), hers = await read(`from=${(await everyId())[0]}`);
    expect(ids(his)).toEqual(ids(hers));
    expect(his.todo).toEqual(hers.todo);
  });

  it("four round trips to the database, the sign-in's included, whatever is asked: as many as before", async () => {
    for (const asked of ["", `from=${idOf(960)}&older=1`, `from=${idOf(600)}`, `around=${CARD_TWO}`, `around=${LOOK_WISH}`]) {
      const it = counted();
      await read(asked, it.env);
      expect(it.trips(), asked).toBe(4);
    }
    const old = counted();
    await plainRead("?micro=1", old.env);
    expect(old.trips()).toBe(4);
  });

  it("a line she took back is neither given nor counted, still marks its place, and alone above makes nothing older", async () => {
    const before = await read();
    const [first, gone] = [ids(before)[0]!, idOf(990)];
    const back = (id: string) => env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('tap', 'elle', ?)").bind(JSON.stringify({ tap: "correct-back", line: id })).run();
    await back(gone);
    const after = await read(), all = await everyId();
    expect(ids(after)).not.toContain(gone);
    expect([after.messages.length, ids(after)[0]]).toEqual([40, all[all.indexOf(first) - 1]]);
    // The very line the page began on: what followed it is given, and the next part up is forty others.
    expect(ids(await read(`from=${gone}`))[0]).toBe(idOf(991));
    expect(ids(await read(`from=${gone}&older=1`))[0]).toBe(idOf(950));
    await back(idOf(0));
    expect((await read(`from=${idOf(1)}`)).older).toBe(false);
    expect((await read(`from=${idOf(2)}`)).older).toBe(true);
  });
});

it("not signed in: refused, whatever is asked", async () => {
  for (const asked of ["", `?from=${idOf(1)}`, `?older=1&around=${idOf(1)}`]) expect((await anon(`${ME}api/thread${asked}`)).status).toBe(401);
});
