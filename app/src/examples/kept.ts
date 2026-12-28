// What she chose about the examples: events of one kind, `exemple`, and nothing else — no table, no column,
// no migration. `data.act`: `tous` · `aucun` (on the site or none of them, for everyone) · `hide` (one, by its id, for
// everyone) · `back` (one with its id, every hidden one without) · `copy` (one, into the recipe the row names). The old
// `on` and `off` only meant « folded on her own home »: they stay in the record and are READ NO MORE. The present state
// is read from the events, newest word last, so every phone agrees and nothing can disagree with the record. Each is
// written only when it changes something: a second touch writes nothing. What one phone switched off for itself is its
// own cookie, and is not here. No other reader of `event` asks for this kind.
//
// HER TWO BUTTONS ON AN EXAMPLE'S PAGE — the calls (her.ts), for whoever draws that page:
//   POST /cuisine/api/exemples/<id>/copie       « En faire ma recette »
//   POST /cuisine/api/exemples/<id>/enlever     « Enlever cet exemple »
//   POST /cuisine/api/exemples/<id>/remettre    « Le remettre »
// A PLAIN FORM works, with no script and no field: `<form method="post" action="…"><button>`. A request that accepts
// `text/html`, as a form's does, is answered by 303: `copie` → `/cuisine/?carte=<card>`, her chat open on her copy's card;
// `enlever` and `remettre` → `/exemple/<id>`, which draws the state it finds. The page that holds the form must not say
// « no-referrer » (« same-origin » is right): the browser would then send `Origin: null`, which every write of hers refuses.
// Any other request (`fetch`) is answered in JSON, 200: `copie` → `{ to, made }`, `made` false when the copy already stood;
// `enlever` and `remettre` → `{ state }`, one of `stateOf`'s four, below.
// Refused with nothing written: not signed in, 401 `{ error: "signin" }` (a form: 303 to `/porte`); from another site's
// page, 403; an id the code does not hold, 404. Asked twice, or twice at once: one draft, one card, one line of chat.

import { wearable } from "../comptoir";
import { welcome } from "../data";
import { newId } from "../ids";
import { newCard } from "../recipes";
import { WORDS } from "../words";
import { EXAMPLES, exampleOf, type Example } from "./index";

export type Shelf = {
  /** Those the site has to show, in the order they are offered: neither removed, nor copied into a recipe that stands; none when all are removed. */
  shown: Example[];
  /** Those she removed one by one, and has not made hers. */
  removed: Example[];
  /** An example's id → her recipe made from it, while that recipe stands: a brouillon or on her site, never set aside or withdrawn. */
  copied: Map<string, string>;
  /** She asked for none of them, for everyone. */
  allRemoved: boolean;
};

type Row = { act: string; example: string | null; recipe_id: string | null; state: string | null };
/** `asIfNew`: with no recipe of hers, so no copy — the demo's look at an empty home (index.ts). */
export async function shelf(env: Env, asIfNew = false): Promise<Shelf> {
  const { results } = await env.DB.prepare(`SELECT json_extract(e.data, '$.act') AS act, json_extract(e.data, '$.example') AS example, e.recipe_id, r.state
    FROM event e LEFT JOIN recipe r ON r.id = e.recipe_id WHERE e.kind = 'exemple' ORDER BY e.id`).all<Row>();
  let allRemoved = false;
  const hidden = new Set<string>(), copied = new Map<string, string>();
  for (const { act, example, recipe_id, state } of results) {
    if (act === "tous" || act === "aucun") allRemoved = act === "aucun";
    else if (act === "back" && !example) hidden.clear();
    else if (!exampleOf(example)) continue; // one the code no longer holds
    else if (act === "back") hidden.delete(example!);
    else if (act === "hide") hidden.add(example!);
    else if (act === "copy" && !asIfNew && recipe_id && state !== null && state !== "retirée") copied.set(example!, recipe_id);
  }
  const free = EXAMPLES.filter((e) => !copied.has(e.id));
  return { copied, allRemoved, shown: allRemoved ? [] : free.filter((e) => !hidden.has(e.id)), removed: free.filter((e) => hidden.has(e.id)) };
}

/** Where one example stands: on the site · removed by her, alone · made hers · gone with all the others. */
export type State = "shown" | "removed" | "copied" | "none";
export const stateOf = (s: Shelf, id: string): State =>
  (s.copied.has(id) ? "copied" : s.removed.some((e) => e.id === id) ? "removed" : s.allRemoved ? "none" : "shown");

/** Whose word it was: her touch, under its sign-in, or the turn in which she asked her agent. */
export type By = { session?: string; turn?: string };
/** ?3 the act, ?4 the example or null. */
const write = (env: Env, by: By, act: string, example: string | null, when: string) =>
  env.DB.prepare(`INSERT INTO event (kind, who, turn_id, session_id, data) SELECT 'exemple', 'elle', ?1, ?2, json_patch(json_object('act', ?3), json_object('example', ?4)) WHERE ${when}`)
    .bind(by.turn ?? null, by.session ?? null, act, example);
const NONE_OF_THEM = `coalesce((SELECT json_extract(data, '$.act') FROM event WHERE kind = 'exemple' AND json_extract(data, '$.act') IN ('tous', 'aucun') ORDER BY id DESC LIMIT 1), 'tous') = 'aucun'`;
/** Whether an example is hidden — the one named, or, with none named, any of them. */
const HIDDEN = `EXISTS (SELECT 1 FROM event h WHERE h.kind = 'exemple' AND json_extract(h.data, '$.act') = 'hide' AND json_extract(h.data, '$.example') = coalesce(?4, json_extract(h.data, '$.example'))
  AND NOT EXISTS (SELECT 1 FROM event b WHERE b.kind = 'exemple' AND b.id > h.id AND json_extract(b.data, '$.act') = 'back'
    AND coalesce(json_extract(b.data, '$.example'), json_extract(h.data, '$.example')) = json_extract(h.data, '$.example')))`;

/** All of them for everyone, or none: the state she asks for, never « the other one ». Those hidden one by one stay so. */
export const showAll = async (env: Env, by: By): Promise<void> => { await write(env, by, "tous", null, NONE_OF_THEM).run(); };
export const removeAll = async (env: Env, by: By): Promise<void> => { await write(env, by, "aucun", null, `NOT (${NONE_OF_THEM})`).run(); };
export const hide = async (env: Env, id: string, by: By): Promise<void> => { await write(env, by, "hide", id, `NOT ${HIDDEN}`).run(); };
/** One again, or every hidden one — and all of them on the site, if she had asked for none: she asks to see them. */
export async function bringBack(env: Env, by: By, id: string | null = null): Promise<void> {
  await env.DB.batch([write(env, by, "back", id, HIDDEN), write(env, by, "tous", null, NONE_OF_THEM)]);
}

/** Who asks for the copy: the turn in which she asked her agent, or her touch on the example's page. */
export type Asker = { turn: string } | { session: string | null };
/** A little after the welcome's own lines (data.ts), written in the same batch in a thread of nothing: the line, then its card. */
const SOON = (ms: number) => `strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+0.0${ms} seconds')`;

/**
 * Her copy: a new recipe at version 1 with its card — and the row that names what it came from — in one batch, all or
 * nothing. By her agent, tied to its turn as save_draft ties one; by her touch, with no turn and no model: the chat's one
 * fixed line `ex.done` comes with the card. Made only while no copy of that example stands: asked twice, or by a turn
 * that answers again what a cut one had begun, the recipe that stands is the answer and nothing is written. `card`: the
 * one she may act on now, else its newest.
 */
export async function copy(env: Env, example: Example, by: Asker): Promise<{ id: string; made: boolean; card: string }> {
  const id = newId(), card = newId(), turn = "turn" in by ? by.turn : null, session = "turn" in by ? null : by.session;
  // `example` stays in every later version (tools.ts keeps what it does not know): her agent and her card read there where the recipe came from.
  const body = {
    title: example.title, category: example.category, serves: example.serves, time: example.time, tip: "", story: "",
    ingredients: example.ingredients.map((text) => ({ text, unsure: false })), steps: [...example.steps], photos: [], example: example.id,
  };
  const made = "EXISTS (SELECT 1 FROM recipe WHERE id = ?1)";
  const standing = `SELECT r.id FROM event e JOIN recipe r ON r.id = e.recipe_id WHERE e.kind = 'exemple' AND json_extract(e.data, '$.act') = 'copy'
    AND json_extract(e.data, '$.example') = ?1 AND r.state <> 'retirée' ORDER BY e.id DESC LIMIT 1`;
  const done = await env.DB.batch<{ id: string; card: string }>([
    // Her chat, opened for the first time by this very touch, still begins by its welcome: nothing is written once it holds anything.
    ...(turn ? [] : await welcome(env, false, false, wearable(env))),
    env.DB.prepare(`INSERT INTO recipe (id, state, ever_published, latest_version) SELECT ?2, 'brouillon', 0, 1 WHERE NOT EXISTS (${standing})`).bind(example.id, id),
    env.DB.prepare(`INSERT INTO recipe_version (recipe_id, n, body, made_by, turn_id) SELECT ?1, 1, ?2, ?4, ?3 WHERE ${made}`).bind(id, JSON.stringify(body), turn, turn ? "tool" : "tap"),
    ...(turn ? newCard(env, card, "recette", id, null, turn) : [
      env.DB.prepare(`INSERT INTO message (id, who, text, fixed_id, at) SELECT ?2, 'chat', ?3, 'ex.done', ${SOON(20)} WHERE ${made}`).bind(id, newId(), WORDS["ex.done"].replace("{titre}", () => example.title)),
      env.DB.prepare(`INSERT INTO card (id, kind, recipe_id, version, state, at) SELECT ?2, 'recette', id, 1, 'ouverte', ${SOON(21)} FROM recipe WHERE id = ?1`).bind(id, card),
    ]),
    env.DB.prepare(`INSERT INTO event (kind, who, turn_id, session_id, recipe_id, data) SELECT 'exemple', 'elle', ?2, ?4, ?1, json_object('act', 'copy', 'example', ?3) WHERE ${made}`).bind(id, turn, example.id, session),
    // The turn is tied to the recipe that stands, whichever made it.
    ...(turn ? [env.DB.prepare(`INSERT OR IGNORE INTO turn_recipe (turn_id, recipe_id, how) SELECT ?2, (${standing}), 'example_recipes'`).bind(example.id, turn)] : []),
    env.DB.prepare(`SELECT s.id, (SELECT c.id FROM card c WHERE c.recipe_id = s.id ORDER BY (c.kind = 'recette' AND c.state = 'ouverte') DESC, c.at DESC, c.id DESC LIMIT 1) AS card FROM (${standing}) s`).bind(example.id),
  ]);
  const stands = done.at(-1)!.results[0]!;
  return { id: stands.id, made: stands.id === id, card: stands.card };
}
