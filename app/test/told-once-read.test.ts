// What he is told by a message when two requests of her
// page land together (src/him.ts). Each request reads its own clock; the one insert that lets a message go counts only
// the tellings « at or before » that clock — so, of two requests a few milliseconds apart, when the one with the LATER
// clock wrote first, the other did not see its telling and sent the same message again. Written by an outside
// reader before the fix, which has landed since. All made up.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { tellHim } from "../src/him";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";

afterEach(() => unstubTelegram());

const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
const alerte = (data: object, at: Date, turn: string | null = null) =>
  env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify(data), at.toISOString()).run();
const sent = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").length;

describe("he is told once, whatever the order two requests' clocks and writes fall in", () => {
  it("two requests 5 ms apart, the later clock writing first: one message, not two", async () => {
    const now = new Date("2032-03-10T20:14:00.000Z");
    await alerte({ cause: "cut", passing: true }, new Date(now.getTime() - 1000), "made-up-turn");
    const tg = stubTelegram();
    // Her page's « durée » report and its read of her thread leave together at a turn's end; each is a request.
    const first = await tellHim(live(), new Date(now.getTime() + 5));
    const second = await tellHim(live(), now);
    expect([first, second]).toEqual(["sent", "nothing"]);
    expect(sent(tg)).toBe(1);
  });

  it("the same two in clock order send one", async () => {
    const now = new Date("2032-06-10T20:14:00.000Z");
    await alerte({ cause: "cut", passing: true }, new Date(now.getTime() - 1000), "made-up-turn");
    const tg = stubTelegram();
    expect([await tellHim(live(), now), await tellHim(live(), new Date(now.getTime() + 5))]).toEqual(["sent", "nothing"]);
    expect(sent(tg)).toBe(1);
  });

  it("the write itself refuses a second telling of the same thing, with no reading before it: one key, one row", async () => {
    const at = new Date("2032-09-10T20:14:00.000Z").toISOString();
    const write = (key: string | null) => env.DB.prepare("INSERT OR IGNORE INTO event (kind, data, at) VALUES ('prévenu', ?, ?)").bind(JSON.stringify(key ? { cause: "cut", day: "2032-09-10", key } : { cause: "cut", day: "2032-09-10" }), at).run();
    expect((await write("cut|2032-09-10|0")).meta.changes).toBe(1);
    expect((await write("cut|2032-09-10|0")).meta.changes).toBe(0);
    expect((await write("cut|2032-09-10|1")).meta.changes).toBe(1); // the next try, after a send that failed
    // The rows written before the key, and by the older code after a rollback: as many as there are.
    expect([(await write(null)).meta.changes, (await write(null)).meta.changes]).toEqual([1, 1]);
  });

  it("many requests at once, their clocks a few milliseconds apart either way: one message — for a cause of the day, and for one told again at something newer", async () => {
    for (const [day, data] of [["2033-05-10", { cause: "cut", passing: true }], ["2033-06-10", { cause: "souhait", wish: "made-up-wish-id" }]] as const) {
      const now = new Date(`${day}T20:14:00.000Z`);
      await alerte(data, new Date(now.getTime() - 1000), "made-up-turn");
      const tg = stubTelegram();
      const all = await Promise.all([5, 0, 3, -2, 8, 1].map((ms) => tellHim(live(), new Date(now.getTime() + ms))));
      expect([day, all.filter((a) => a === "sent").length, sent(tg)]).toEqual([day, 1, 1]);
      unstubTelegram();
    }
  });

  it("a send that failed spends nothing: the same thing is tried again after its hour, and again, then told once", async () => {
    for (const [day, data] of [["2033-07-10", { cause: "cut", passing: true }], ["2033-08-10", { cause: "souhait", wish: "made-up-wish-id" }]] as const) {
      const now = new Date(`${day}T08:00:00.000Z`), after = (min: number) => new Date(now.getTime() + min * 60_000);
      await alerte(data, now, "made-up-turn");
      for (const min of [1, 62]) { stubTelegram({ sendMessage: Array(6).fill("network") }); expect([day, await tellHim(live(), after(min))]).toEqual([day, "failed"]); unstubTelegram(); }
      stubTelegram();
      expect([day, await tellHim(live(), after(123))]).toEqual([day, "sent"]);
      expect([day, await tellHim(live(), after(190))]).toEqual([day, "nothing"]);
      unstubTelegram();
    }
  });
});
