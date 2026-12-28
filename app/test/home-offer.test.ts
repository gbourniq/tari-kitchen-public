// Another home, offered once by a release (app/src/look/offer.ts; design/decisions.md and B): when it
// is due, once with two reads at once, its line and its card, « Non merci » for good, « Je garde » beside a colour in
// both orders, and his button back. HOME_OFFER is empty in the code: here alone it is filled, by `offerForTests`.
// Every recipe, photo and word is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/ids";
import { currentLook, declineLook, keepLook, lookById } from "../src/look/kept";
import { HOME_OFFER } from "../src/look/home-offer";
import { offerForTests } from "../src/look/offer";
import { proposeLook } from "../src/look/propose";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, post, rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { press } from "./wish-helpers";

const offer = { set name(name: string) { offerForTests(name); } };

beforeAll(addHerKey);
beforeEach(() => { offer.name = ""; });
afterEach(() => unstubTelegram());

type Look = { look: string; preview: string; after?: string; offer?: true; state: string; turnId: string };
const thread = async (e: Env = env) => (await call(`${ME}api/thread?micro=0`, {}, e)).json<{ messages: { id: string; fixed_id: string | null; text: string }[]; looks: Look[] }>();
const offers = async () => (await thread()).looks.filter((l) => l.offer);
const count = async (sql: string) => (await rows<{ n: number }>(`SELECT count(*) AS n FROM ${sql}`))[0]!.n;
const proposed = () => rows<{ data: string; who: string; turn_id: string | null }>("SELECT data, who, turn_id FROM event WHERE kind = 'look proposé' AND json_extract(data, '$.offer') IS NOT NULL");
async function dish(kind = "plat") {
  const [id, photo] = [newId(), newId()];
  await env.DB.batch([
    env.DB.prepare("INSERT INTO photo (id, sha256, bytes, width, height, type) VALUES (?, ?, 10, 40, 30, 'image/jpeg')").bind(photo, photo + photo),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "Made-up dish", category: "Plats", photos: [{ id: photo, kind }] })),
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, 'publiée', 1, 1, 1)").bind(id),
  ]);
  return id;
}
const herWords = (daysAgo: number) => env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', 'Made-up words.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?))").bind(newId(), `-${daysAgo} days`).run();
/** Her book as the offer asks for it, whatever the tests before this one left. */
async function ready() { await herWords(8); for (let n = 0; n < 4; n++) await dish(); }

// The tests of a file share one database, in order: an offer is made once for a NAME, so each test names its own.

describe("the offer of another home", () => {
  it("is empty in the code: nothing is asked for it, and nothing is made", async () => {
    expect(HOME_OFFER).toBe("");
    await ready();
    const asked: string[] = [];
    const DB = new Proxy(env.DB, { get: (t, p) => (p === "prepare" ? (sql: string) => { asked.push(sql); return t.prepare(sql); } : typeof Reflect.get(t, p) === "function" ? (Reflect.get(t, p) as Function).bind(t) : Reflect.get(t, p)) });
    await thread({ ...env, DB } as Env);
    expect(asked.length).toBeGreaterThan(5);
    expect(asked.filter((sql) => sql.includes("AS due"))).toEqual([]);
    expect([await count("look WHERE home IS NOT NULL"), await proposed()]).toEqual([0, []]);
  });

  it("filled: two reads at once make one look, one event, one line and one card, with no turn; read again, nothing more", async () => {
    offer.name = "accueil1";
    const turns = await count("turn");
    await Promise.all([thread(), thread(), thread()]);
    const { messages, looks } = await thread(), mine = looks.filter((l) => l.offer);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ state: "ouverte", preview: `/?apercu=${mine[0]!.look}`, turnId: "" });
    const line = messages.filter((m) => m.fixed_id === "offer.ready");
    expect(line.map((m) => [m.id, m.text])).toEqual([[mine[0]!.after, WORDS["offer.ready"]]]);
    expect(await lookById(env, mine[0]!.look)).toMatchObject({ home: "accueil1", theme: null, title: null, proposed_by: "lui", wish_id: null });
    const events = await proposed();
    expect(events.map((e) => [e.who, e.turn_id])).toEqual([["lui", null]]);
    expect(await count("look WHERE home = 'accueil1'")).toBe(1);
    expect([await count("turn"), await count("wish")]).toEqual([turns, 0]);
    expect((await currentLook(env))?.home ?? null).toBeNull(); // her site has not moved
  });

  it("« Non merci » is final: ten openings later there is still that one card, declined, and a late « Je garde » does nothing", async () => {
    offer.name = "accueil1";
    const [card] = await offers();
    expect((await post(`${ME}api/look/${card!.look}/decline`, {})).status).toBe(200);
    for (let n = 0; n < 10; n++) expect((await offers()).map((l) => [l.look, l.state])).toEqual([[card!.look, "refusée"]]);
    expect(await count("message WHERE fixed_id = 'offer.ready'")).toBe(1);
    expect(await keepLook(env, card!.look)).toBe("closed");
    expect((await currentLook(env))?.home ?? null).toBeNull();
  });

  it("a card the chat proposes meanwhile does not fold it, and it folds none; kept in both orders, her colour and her home are both there", async () => {
    for (const [name, homeFirst, theme] of [["accueil2", true, "gris"], ["accueil3", false, "sauge"]] as const) {
      offer.name = name;
      const older = await proposeLook(env, { theme: "brique" }, newId());
      await thread();
      const turn = newId(), colour = await proposeLook(env, { theme }, turn);
      if ("refused" in colour || "refused" in older) throw new Error("refused");
      const home = (await offers()).find((l) => l.state === "ouverte")!;
      expect((await lookById(env, home.look))?.home).toBe(name);
      const order = homeFirst ? [home.look, colour.card.look] : [colour.card.look, home.look];
      for (const id of order) expect(await keepLook(env, id)).toBe("done");
      expect(await currentLook(env), name).toMatchObject({ home: name, theme });
      expect((await offers()).find((l) => l.look === home.look)!.state).toBe("gardée");
      // …and a later card — a title, then the chat's own reading of the kept look — never brings the old home back.
      const title = await proposeLook(env, { title: `Made-up ${name}` }, newId());
      if ("refused" in title) throw new Error("refused");
      expect(await lookById(env, title.card.look)).toMatchObject({ home: name, theme });
      expect(await keepLook(env, title.card.look)).toBe("done");
      expect(await currentLook(env)).toMatchObject({ home: name, theme, title: `Made-up ${name}` });
    }
  });

  it("put back by his button: the home before it, and her card says so", async () => {
    offer.name = "accueil4";
    const tg = stubTelegram(), bot = withBot();
    await thread();
    const card = (await offers()).find((l) => l.state === "ouverte")!, before = await currentLook(env);
    expect((await post(`${ME}api/look/${card.look}/keep`, {}, bot)).status).toBe(200);
    expect((await currentLook(env))?.home).toBe("accueil4");
    const button = JSON.stringify(tg.calls.at(-1)!.json).match(/retour:[0-9a-f]{32}/)![0];
    await press(button, bot);
    expect((await currentLook(env))?.id).toBe(before!.id);
    expect((await offers()).find((l) => l.look === card.look)!.state).toBe("annulée");
    expect(await declineLook(env, card.look)).not.toBe("done");
  });
});
