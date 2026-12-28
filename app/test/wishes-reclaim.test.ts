// A wish taken and never answered for (app/src/wishes.ts, CLAIM's « UNLESS »): if the answer to a CLAIM is lost, the
// wish would stay « souhait pris » for ever with nobody told. After 26 hours with no result it is handed out once
// more, before any waiting wish, and counts in the day's three. A file of its own: the day's three are counted once.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, addHisKey, claim, result, seedWish, states } from "./wish-helpers";

afterEach(() => unstubTelegram());

/** A wish taken `hours` ago by a CLAIM whose answer never arrived: its « souhait pris » row, and nothing after it. */
async function takenAgo(text: string, at: string, hours: number): Promise<string> {
  const id = await seedWish(text, "souhait", at);
  await env.DB.prepare(`INSERT INTO event (kind, who, data, at) VALUES ('souhait pris', 'lui', json_object('wish', ?1, 'claim', 'made-up-lost-claim'),
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?2))`).bind(id, `-${hours} hours`).run();
  return id;
}
const takings = async (id: string) => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'souhait pris' AND json_extract(data, '$.wish') = ? ORDER BY id", id))
  .map((r) => { const d = JSON.parse(r.data); return { again: d.again ?? null }; });

const told = async (id: string) => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'souhait repris' AND json_extract(data, '$.wish') = ?", id))
  .map((r) => JSON.parse(r.data));

describe("a wish taken and never answered for", () => {
  it("is handed out again after 26 hours — to one ask only, before any waiting wish, counted in the day's three — and he is told once (v2.67); one still within the limit is left to the runner that holds it", async () => {
    await addHisKey();
    stubTelegram();
    const e = withBot();
    const held = await takenAgo("Un souhait inventé, pris il y a 25 heures.", "1980-01-01T00:00:00.000Z", 25);
    const lost = await takenAgo("Un souhait inventé, pris il y a 27 heures.", "1981-01-01T00:00:00.000Z", 27);
    const first = await seedWish("Un souhait inventé qui attend.", "souhait", "1982-01-01T00:00:00.000Z");

    // Two asks at once: the lost one is handed out to one of them only; the other gets nothing — wishes are in flight.
    const [a, b] = await Promise.all([claim(e), claim(e)]);
    const handed = [a, b].filter((w) => w !== null);
    expect(handed).toHaveLength(1);
    expect(handed[0]).toMatchObject({ do: "write", wish: { id: lost, text: "Un souhait inventé, pris il y a 27 heures." } });
    expect(await takings(lost)).toEqual([{ again: null }, { again: 1 }]);
    expect(await states(lost)).toEqual(["souhait pris", "souhait pris"]);
    // He is told at that moment: ONE alerte, with the wish's line and how long it waited.
    expect(await told(lost)).toEqual([{ cause: "souhait repris", wish: lost, summary: "a made-up summary", waited_hours: 27 }]);
    // The one taken 25 hours ago is the runner's still: never handed out a second time, and nothing said of it.
    expect(await takings(held)).toEqual([{ again: null }]);
    expect(await told(held)).toEqual([]);

    // Fresh again: not handed out at each ask; and the wish that waits is not taken while these are in flight.
    expect(await claim(e)).toBeNull();
    expect(await takings(lost)).toEqual([{ again: null }, { again: 1 }]);
    expect(await states(first)).toEqual([]);

    // Its result is taken as any taken wish's is — and a result sent again is a repeat, nothing written twice.
    expect(await result(lost, FAILED, e)).toEqual([200, { ok: true, again: false }]);
    expect(await result(lost, FAILED, e)).toEqual([200, { ok: true, again: true }]);
    expect(await states(lost)).toEqual(["souhait pris", "souhait pris", "souhait abandonné"]);
    // The other ends too: the queue is free, and the re-handed wish counted as one of today's three.
    expect((await result(held, FAILED, e))[0]).toBe(200);
    expect((await claim(e))!.wish.id).toBe(first);
    expect(await rows("SELECT 1 FROM event WHERE kind = 'souhait pris' AND json_extract(data, '$.back') IS NULL AND at >= strftime('%Y-%m-%dT00:00:00.000Z', 'now')")).toHaveLength(2);
    expect((await result(first, FAILED, e))[0]).toBe(200);
  });

  it("handed out a third time, he is not told a second time for that wish (v2.67)", async () => {
    await addHisKey();
    stubTelegram();
    const e = withBot();
    // A wish taken 60 hours ago, handed out again 30 hours ago — he was told then — and still with no result.
    const id = await takenAgo("Un souhait inventé, repris une fois déjà.", "1979-01-01T00:00:00.000Z", 60);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO event (kind, who, data, at) VALUES ('souhait pris', 'lui', json_object('wish', ?1, 'claim', 'made-up-second-claim', 'again', 1),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 hours'))`).bind(id),
      env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', json_object('cause', 'souhait repris', 'wish', ?1, 'summary', 'a made-up summary', 'waited_hours', 30), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 hours'))").bind(id),
    ]);
    expect((await claim(e))!.wish.id).toBe(id);
    expect(await takings(id)).toEqual([{ again: null }, { again: 1 }, { again: 1 }]);
    expect(await told(id)).toHaveLength(1);
    expect((await result(id, FAILED, e))[0]).toBe(200);
  });
});
