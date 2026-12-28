// A wish that waits unseen (design/decisions.md): three days after a wish no runner has taken, one alerte
// « souhait en attente », once a wish, written by the site's own nightly job — never on the runner's call. Everything
// here is made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { tellOfWaitingWishes } from "../src/wishes";
import { rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, addHisKey, claim, result, seedShown, seedTaken, seedWish } from "./wish-helpers";

afterEach(() => unstubTelegram());

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const told = () => rows<{ wish: string; summary: string; days: number }>(`SELECT json_extract(data, '$.wish') AS wish, json_extract(data, '$.summary') AS summary,
  json_extract(data, '$.waited_days') AS days FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'souhait en attente' ORDER BY id`);

describe("a wish that waits unseen", () => {
  it("three days untaken: one alerte, with the wish's line and how long it waited — once a wish, however many nights; two days is not yet; her words are not in it", async () => {
    const old = await seedWish("Un souhait inventé qui attend depuis cinq jours.", "souhait", daysAgo(5));
    const recent = await seedWish("Un souhait inventé d'avant-hier.", "souhait", daysAgo(2));
    const forHim = await seedWish("Un mot inventé pour lui, vieux de dix jours.", "pour Guillaume", daysAgo(10));
    expect(await tellOfWaitingWishes(env)).toBe(1);
    expect(await told()).toEqual([{ wish: old, summary: "a made-up summary", days: 5 }]);
    expect(JSON.stringify(await rows("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'souhait en attente'"))).not.toContain("attend depuis cinq jours");
    // The nights after: nothing more for it.
    expect(await tellOfWaitingWishes(env)).toBe(0);
    expect(await tellOfWaitingWishes(env)).toBe(0);
    expect((await told()).map((t) => t.wish)).toEqual([old]);
    void recent; void forHim;
  });

  it("a wish a runner has taken, shown, had refused or dropped is not this alerte's — only one nobody took", async () => {
    await addHisKey();
    const e = withBot({ TARI_ENV: "test" });
    const before = (await told()).length;
    const taken = await seedTaken("Un souhait inventé, pris et resté là.", daysAgo(6)); // « souhait repris »'s, at a claim
    const shown = await seedShown("Un souhait inventé, montré.", e);
    await env.DB.prepare("UPDATE wish SET at = ? WHERE id = ?").bind(daysAgo(6), shown.id).run().catch(() => undefined);
    const dropped = await seedTaken("Un souhait inventé, abandonné.", daysAgo(6));
    stubTelegram();
    expect((await result(dropped, FAILED, e))[0]).toBe(200);
    expect(await tellOfWaitingWishes(env)).toBe(0);
    expect(await told()).toHaveLength(before);
    stubTelegram();
    expect((await result(shown.id, FAILED, e))[0]).toBe(200);
    expect((await result(taken, FAILED, e))[0]).toBe(200); // ended: nothing left in flight for the file's other tests
  });

  it("it is the nightly job's — written when the cron runs, before that night's export, with no runner asking; and never written by a claim", async () => {
    const before = (await told()).length;
    const waiting = await seedWish("Un souhait inventé que personne ne prend.", "souhait", daysAgo(4));
    // A claim on a copy with no bot takes nothing and tells nothing of it.
    await addHisKey();
    expect(await claim(env)).toBeNull();
    expect(await told()).toHaveLength(before);
    // The cron's own run.
    await worker.scheduled({ scheduledTime: Date.now(), cron: "0 2 * * *", noRetry() {} } as unknown as ScheduledController, env);
    expect((await told()).slice(before).map((t) => t.wish)).toEqual([waiting]);
  });
});
