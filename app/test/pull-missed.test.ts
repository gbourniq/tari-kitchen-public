// Nobody came for the night's copy (design/architecture.md §13; design/decisions.md, v2.207): a night's manifest read under his key
// leaves one record; the cron, more than 48 hours after the newest, writes one alerte and tells him, once a silence.
// The rows stay from one case to the next, so the cases follow one made-up calendar. Every key and date is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ownerSection } from "../src/export";
import { MESSAGES } from "../src/him";
import { sha256Hex } from "../src/ids";
import worker from "../src/index";
import { esc } from "../src/telegram";
import { rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";

const HIS_KEY = "madeUpOwnerKeyForTheGate_not_his_0000000000";
const live = (more: Partial<Env> = {}) => withBot({ TARI_ENV: "live", TELL_HIM: "oui", ...more });
const cron = (at: string, e: Env = live()) => worker.scheduled({ scheduledTime: Date.parse(at), cron: "0 2 * * *", noRetry() {} } as unknown as ScheduledController, e);
const ask = (night: string, at: string, key = HIS_KEY, file = "manifest.json", e: Env = env) =>
  ownerSection(new Request(`https://made-up.test/o/x/export/${night}/${file}`), e, [key, "export", night, file], new Date(at));
const records = () => rows<{ who: string; data: string; at: string }>("SELECT who, data, at FROM event WHERE kind = 'copie reprise' ORDER BY id");
const alertes = async () => (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'copie non reprise' ORDER BY id")).map((r) => JSON.parse(r.data) as unknown);
const exported = async (night: string) => (await env.FILES.head(`exports/${night}/manifest.json`)) !== null;
const texts = (tg: ReturnType<typeof stubTelegram>) => tg.calls.map((c) => c.json!.text as string);
/** The database, refusing each statement that holds `word`. */
const refusing = (word: string) => new Proxy(env.DB, {
  get(target, prop) {
    if (prop === "prepare") return (sql: string) => { if (sql.includes(word)) throw new Error("a made-up failure of the database"); return target.prepare(sql); };
    const value = Reflect.get(target, prop) as unknown;
    return typeof value === "function" ? value.bind(target) : value;
  },
});

beforeAll(async () => {
  await env.DB.prepare("INSERT OR IGNORE INTO access_key (sha256, who) VALUES (?, 'lui')").bind(await sha256Hex(HIS_KEY)).run();
});
afterEach(() => unstubTelegram());

it("nobody has ever come: nothing is said, however many nights", async () => {
  const tg = stubTelegram();
  for (const day of ["01", "02", "03", "04"]) await cron(`2032-03-${day}T02:00:00.000Z`);
  expect([await alertes(), tg.calls]).toEqual([[], []]);
});

it("a wrong key, a night that is not there and another file of the night leave no record; the manifest leaves one, with the night alone, however often it is asked", async () => {
  expect((await ask("2032-03-04", "2032-03-04T08:00:00.000Z", "x".repeat(43))).status).toBe(404);
  expect((await ask("2032-03-09", "2032-03-04T08:00:00.000Z")).status).toBe(404);
  expect((await ownerSection(new Request("https://made-up.test/"), env, [HIS_KEY, "export", "2032-03-04", "tables", "recipe.0001.jsonl"])).status).toBe(200);
  expect(await records()).toEqual([]);
  // Two at once, then once more in the afternoon.
  const both = await Promise.all([ask("2032-03-04", "2032-03-04T08:00:00.000Z"), ask("2032-03-04", "2032-03-04T08:00:00.000Z")]);
  expect([...both, await ask("2032-03-04", "2032-03-04T15:00:00.000Z")].map((r) => r.status)).toEqual([200, 200, 200]);
  expect(await records()).toEqual([{ who: "lui", data: '{"night":"2032-03-04"}', at: "2032-03-04T08:00:00.000Z" }]);
});

it("a record that cannot be written costs the pull nothing", async () => {
  const got = await ask("2032-03-03", "2032-03-04T16:00:00.000Z", HIS_KEY, "manifest.json", { ...env, DB: refusing("copie reprise") } as Env);
  expect([got.status, (await got.json<{ night: string }>()).night]).toEqual([200, "2032-03-03"]);
  expect(await records()).toHaveLength(1);
});

it("he came yesterday, or 48 hours ago to the second: nothing", async () => {
  const tg = stubTelegram();
  await cron("2032-03-05T02:00:00.000Z");
  await cron("2032-03-06T08:00:00.000Z");
  expect([await alertes(), tg.calls]).toEqual([[], []]);
});

it("a check that fails costs the night nothing", async () => {
  await cron("2032-03-06T09:30:00.000Z", live({ DB: refusing("copie non reprise") })); // this day's night is already begun
  await cron("2032-03-07T02:00:00.000Z", live({ DB: refusing("copie non reprise") }));
  expect([await exported("2032-03-07"), await alertes()]).toEqual([true, []]);
});

it("49 hours: one alerte, and one message — what stopped, since which day, and what to check; the nights after, nothing more", async () => {
  await ask("2032-03-07", "2032-03-07T01:00:00.000Z");
  const tg = stubTelegram();
  await cron("2032-03-09T02:00:00.000Z");
  expect(await alertes()).toEqual([{ cause: "copie non reprise", since: "2032-03-07T01:00:00.000Z" }]);
  const [what, then] = MESSAGES.copy!;
  expect(texts(tg)).toEqual([`<b>Chef Tari (live): ${esc(what)}</b>\nIt was last collected on 7 March. ${esc(then)}\n03:00 in Paris`]);
  expect(then).toContain("computer that collects it is on");
  expect(tg.calls.map((c) => c.json!.disable_notification as unknown)).toEqual([true]); // it is the night
  for (const day of ["10", "11", "12"]) await cron(`2032-03-${day}T02:00:00.000Z`);
  expect([(await alertes()).length, tg.calls.length, await exported("2032-03-09")]).toEqual([1, 1, true]);
});

it("it comes back, and stops once more: told once more — and a send that failed is made again the next night, with no second alerte", async () => {
  await ask("2032-03-12", "2032-03-12T08:00:00.000Z");
  const tg = stubTelegram({ sendMessage: ["network"] });
  await cron("2032-03-13T02:00:00.000Z");
  await cron("2032-03-14T02:00:00.000Z");
  expect([(await alertes()).length, tg.calls.length]).toEqual([1, 0]);
  await cron("2032-03-15T02:00:00.000Z");
  expect([(await alertes()).length, tg.calls.length]).toEqual([2, 1]);
  await cron("2032-03-16T02:00:00.000Z");
  await cron("2032-03-17T02:00:00.000Z");
  expect([(await alertes()).length, tg.calls.length]).toEqual([2, 2]);
  expect(texts(tg).at(-1)).toContain("collected on 12 March.");
});

it("the demo sends nothing", async () => {
  await ask("2032-03-17", "2032-03-17T08:00:00.000Z");
  const tg = stubTelegram();
  await cron("2032-03-20T02:00:00.000Z", withBot({ TARI_ENV: "test", TELL_HIM: "problème" }));
  expect([(await alertes()).length, tg.calls.length]).toEqual([3, 0]);
});
