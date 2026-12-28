// CLAIM, the runner asking for work (app/src/wishes.ts's header; design/decisions.md): his
// key and nothing else opens the routes; the oldest wish first; a wish is handed out once, however the asks arrive;
// three a day; none while there is no bot. The whole story of the claims is ONE test, so the day's three are counted once.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/ids";
import { TOKEN, rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, HIS_KEY, addHisKey, claim, count, ready, result, runner, seedWish, states, written } from "./wish-helpers";

afterEach(() => unstubTelegram());

describe("his key, and nothing else", () => {
  it.each([
    ["a wrong key", "aDifferentMadeUpKey_alsoNotHis_000000000000"],
    ["a sign-in's token of hers", TOKEN.slice(0, 43)],
    ["a key of the wrong shape", "short"],
    ["a revoked key of his", "aRevokedMadeUpOwnerKey_neverHis_00000000000"],
  ])("%s: 404 on both routes, and no row written", async (_, key) => {
    await addHisKey();
    await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who, revoked_at) VALUES (?, 'lui', '2026-12-21T00:00:00.000Z')")
      .bind(await sha256Hex("aRevokedMadeUpOwnerKey_neverHis_00000000000")).run();
    const id = await seedWish();
    const before = await written();
    for (const path of ["souhaits", `souhaits/${id}`]) {
      const res = await runner(path, withBot(), { method: "POST", body: JSON.stringify(FAILED) }, key);
      expect(res.status).toBe(404);
    }
    expect(await written()).toBe(before);
  });

  it("with his key: only POST, only the two addresses of the contract", async () => {
    await addHisKey();
    expect(HIS_KEY).toHaveLength(43);
    const get = await runner("souhaits", withBot(), { method: "GET" });
    expect([get.status, await get.json()]).toEqual([405, { error: "method" }]);
    for (const path of ["souhaits/not-an-id", "souhaits/00000000000000000000000000000000", "souhaits/00000000000000000000000000000000/more"]) {
      const res = await runner(path, withBot());
      expect([res.status, await res.json()], path).toEqual([404, { error: "not_found" }]);
    }
  });
});

describe("asking for work", () => {
  it("with no bot on this Worker no wish is handed out, and nothing is written", async () => {
    await addHisKey();
    const id = await seedWish("Un souhait qui attend le bot.", "souhait", "1990-01-01T00:00:00.000Z");
    const before = await count("event");
    expect(await claim(env)).toBeNull();
    expect(await claim(withBot({ TELEGRAM_OWNER_ID: undefined }))).toBeNull();
    expect(await states(id)).toEqual([]);
    expect(await count("event")).toBe(before);
  });

  it("hands out the oldest wish first, one in flight at a time, each wish once however the asks arrive, never a message for him, three a day", async () => {
    await addHisKey();
    stubTelegram();
    const e = withBot();
    // Five made-up wishes older than any other in this file, and a message for him older still.
    const forHim = await seedWish("Un mot inventé pour Guillaume.", "pour Guillaume", "1980-01-01T00:00:00.000Z");
    const wishes: string[] = [];
    for (let i = 1; i <= 5; i++) wishes.push(await seedWish(`Souhait inventé ${i} <b>&</b>`, "souhait", `1981-01-0${i}T00:00:00.000Z`));

    // A claim taken twice, at once: ONE wish, the oldest, for one caller — and nothing for the other, since one wish
    // is in flight at a time (v2.65 (c)).
    const [a, b] = await Promise.all([claim(e), claim(e)]);
    const taken = [a, b].filter((w) => w !== null);
    expect(taken).toHaveLength(1);
    // A JSON string, nothing added, nothing taken out.
    expect(taken[0]).toEqual({ do: "write", wish: { id: wishes[0], text: "Souhait inventé 1 <b>&</b>", summary: "a made-up summary", at: "1981-01-01T00:00:00.000Z" }, look: null }); // with the settings of the look kept here: none
    // While it is in flight every other wish waits, however often work is asked for.
    expect(await Promise.all([claim(e), claim(e)])).toEqual([null, null]);
    expect(await states(wishes[1]!)).toEqual([]);

    // It ends (here: it could not be done) — the next is handed out; and so the day's three, one after the other.
    expect((await result(wishes[0]!, FAILED, e))[0]).toBe(200);
    expect((await claim(e))!.wish.id).toBe(wishes[1]);
    expect((await result(wishes[1]!, FAILED, e))[0]).toBe(200);
    expect((await claim(e))!.wish.id).toBe(wishes[2]);

    for (const id of wishes.slice(0, 2)) expect(await states(id)).toEqual(["souhait pris", "souhait abandonné"]);
    expect(await states(wishes[2]!)).toEqual(["souhait pris"]);
    for (const id of [wishes[3]!, wishes[4]!, forHim]) expect(await states(id)).toEqual([]);
    expect(await rows("SELECT 1 FROM event WHERE kind = 'souhait pris' AND at >= strftime('%Y-%m-%dT00:00:00.000Z', 'now')")).toHaveLength(3);

    // A wish put back to « pris » after Telegram failed is not a fourth claim, and frees no place for a fourth either.
    stubTelegram({ sendMediaGroup: ["network"] });
    expect((await result(wishes[2]!, ready(), e))[0]).toBe(502);
    expect(await states(wishes[2]!)).toEqual(["souhait pris", "souhait montré", "souhait pris"]);
    expect(await claim(e)).toBeNull();
    // Ended too, the fourth still waits for tomorrow: three were taken today.
    stubTelegram();
    expect((await result(wishes[2]!, FAILED, e))[0]).toBe(200);
    expect(await claim(e)).toBeNull();
    expect(await states(wishes[3]!)).toEqual([]);
  });
});
