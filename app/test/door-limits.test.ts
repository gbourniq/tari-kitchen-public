// How many codes may be tried at the door, and by whom (design/decisions.md): a visitor's limits and the
// whole site's, the reserve of an address where her kitchen is opened, a link of his; and that none of it keeps an
// address, a link or a digit. Each test has a made-up day of its own, given to the door as its clock, and begins with
// nothing counted. Every address is one the standards keep for examples; every code and link is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codeScreen, oneTry } from "../src/door";
import { learnAddress } from "../src/door-count";
import { newId, sha256Hex } from "../src/ids";
import { NO_ADDRESS, NO_KEY, dayOf, home, plainAddress, visitor } from "../src/visitor";
import { WORDS } from "../src/words";
import { COOKIE, ORIGIN, SESSION, addHerKey, anon, call, noKey, post, rows } from "./helpers";

const CODE = env.HER_CODE!, WRONG = "135790";
/** Her address, and a stranger's by its number. */
const HOME = "198.51.100.20", stranger = (n: number) => `203.0.113.${n}`;
const LINK = "ab".repeat(32);

const minutes = (from: Date, n: number) => new Date(from.getTime() + n * 60_000);
const asked = (ip: string | null, init: RequestInit = {}, path = "/porte") =>
  new Request(`${ORIGIN}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), ...(ip === null ? {} : { "cf-connecting-ip": ip }) } });
/** One try, and what the door answers: `wrong`, `pause`, `day` or `open`. */
async function attempt(code: string, ip: string | null, now: Date, passe?: string, e: Env = env): Promise<string> {
  const res = await oneTry(asked(ip, { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify({ code, ...(passe ? { passe } : {}) }) }), e, now);
  return (await res.json<{ state: string }>()).state;
}
/** What the code screen says as it opens: `open` when it has no line. */
async function screen(ip: string | null, now: Date, passe?: string, e: Env = env): Promise<string> {
  const page = await (await codeScreen(asked(ip, {}, passe ? `/porte?passe=${passe}` : "/porte"), e, undefined, now)).text();
  const line = /<p class="door-msg" aria-live="polite">([^<]*)</.exec(page)![1]!.replace(/&#39;/g, "'");
  return (["pause", "day", "closed"] as const).find((s) => WORDS[`door.${s}`] === line) ?? (line === "" ? "open" : line);
}
/** `n` wrong tries from one address, one every four minutes: never five in a quarter of an hour. */
async function wrongs(n: number, ip: string, from: Date): Promise<string[]> {
  const said: string[] = [];
  for (let i = 0; i < n; i++) said.push(await attempt(WRONG, ip, minutes(from, 4 * i)));
  return said;
}
/** Four strangers, five wrong codes each: the whole site's twenty. */
const ceiling = async (now: Date) => { for (let n = 1; n <= 4; n++) for (let i = 0; i < 5; i++) await attempt(WRONG, stranger(n), now); };
const learned = (ip: string, now: Date, session = SESSION, e: Env = env) => learnAddress(asked(ip, {}, "/cuisine/"), e, session, now);
const link = (until: Date, token = LINK) => sha256Hex(token).then((sha) => env.DB.prepare("INSERT INTO passe (sha256, until, at) VALUES (?, ?, ?)").bind(sha, until.toISOString(), "made up").run());
const tried = async (where = "1 = 1") => (await rows<{ n: number }>(`SELECT count(*) AS n FROM comptage WHERE ${where}`))[0]!.n;
const alertes = async (cause: string) => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = ?", cause))[0]!.n;

const logged: string[] = [];
beforeEach(async () => {
  logged.length = 0;
  vi.spyOn(console, "error").mockImplementation((...said) => void logged.push(said.map((s) => (s instanceof Error ? `${s.message} ${s.stack}` : String(s))).join(" ")));
  await addHerKey();
  await env.DB.batch(["comptage", "adresse", "passe"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
afterEach(() => vi.restoreAllMocks());

describe("a visitor", () => {
  it("a try held open past midnight counts on the day its last byte arrives", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-06-01T21:59:00Z") }); // 23:59 in Paris
    try {
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(), writer = writable.getWriter();
      const held = oneTry(asked(stranger(1), { method: "POST", headers: { origin: ORIGIN }, body: readable }), env);
      vi.setSystemTime(new Date("2031-06-02T02:01:00Z")); // the night's job has passed
      await Promise.all([writer.write(new TextEncoder().encode(JSON.stringify({ code: WRONG }))).then(() => writer.close()), held]);
      expect(await rows("SELECT day FROM comptage")).toEqual([{ day: "2031-06-02" }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a body that says it is far longer than a try is not read, and counts as a wrong code", async () => {
    const body = JSON.stringify({ code: env.HER_CODE, more: "x".repeat(2_000) });
    const res = await oneTry(asked(stranger(1), { method: "POST", headers: { origin: ORIGIN, "content-length": String(body.length) }, body }), env);
    expect([await res.json(), (await rows("SELECT id FROM comptage")).length]).toEqual([{ state: "wrong" }, 1]);
  });

  it("the eleventh try in a Paris day from one address: closed until tomorrow, the right code included; open the day after in Paris", async () => {
    const morning = new Date("2031-01-10T08:00:00Z");
    expect(await wrongs(10, stranger(1), morning)).toEqual([...Array<string>(9).fill("wrong"), "day"]); // the tenth says so at once
    const later = minutes(morning, 120);
    expect([await attempt(CODE, stranger(1), later), await screen(stranger(1), later), await tried()]).toEqual(["day", "day", 10]);
    expect([await attempt(WRONG, stranger(2), later), await screen(stranger(2), later)]).toEqual(["wrong", "open"]); // another address is another visitor
    expect(await attempt(CODE, stranger(1), new Date("2031-01-10T22:59:00Z"))).toBe("day");
    expect(await attempt(CODE, stranger(1), new Date("2031-01-10T23:01:00Z"))).toBe("open"); // midnight in Paris has passed
  });

  it("twenty from four addresses, then a fifth: closed for the day, the right code refused, one alerte — then the right code opens from her address, and through a link", async () => {
    const now = new Date("2031-01-12T10:00:00Z"), before = await alertes("porte du jour");
    await learned(HOME, minutes(now, -60));
    await ceiling(now);
    expect([await attempt(CODE, stranger(5), now), await screen(stranger(5), now), await attempt(WRONG, stranger(6), now)]).toEqual(["day", "day", "day"]);
    expect([await tried(), await alertes("porte du jour") - before]).toEqual([20, 1]);
    expect([await screen(HOME, now), await attempt(CODE, HOME, now)]).toEqual(["open", "open"]);
    await link(minutes(now, 60));
    expect([await screen(stranger(5), now, LINK), await attempt(CODE, stranger(5), now, LINK)]).toEqual(["open", "open"]);
    expect([await tried(), await tried("kind <> 'porte'")]).toEqual([20, 0]);
  });

  it("a right code leaves no row, and deletes nobody else's", async () => {
    const now = new Date("2031-01-14T10:00:00Z");
    await attempt(WRONG, stranger(1), now);
    const kept = await rows("SELECT id FROM comptage");
    expect(await Promise.all([attempt(CODE, stranger(1), now), attempt(CODE, stranger(2), now), attempt(CODE, stranger(1), now)])).toEqual(["open", "open", "open"]);
    expect(await rows("SELECT id FROM comptage")).toEqual(kept);
    for (let i = 0; i < 25; i++) expect(await attempt(CODE, stranger(3), now)).toBe("open"); // a script of ours signs in all day
    expect(await rows("SELECT id FROM comptage")).toEqual(kept);
  });

  it("a Worker that dies after the reservation has spent one try and nothing else", async () => {
    const now = new Date("2031-01-15T10:00:00Z"), events = (await rows("SELECT id FROM event")).length;
    const dying = { ...env, DB: new Proxy(env.DB, { get: (db, p) => (p === "prepare" ? (sql: string) => { if (/code refusé/.test(sql)) throw new Error("made up"); return db.prepare(sql); } : (Reflect.get(db, p) as Function).bind(db)) }) } as Env;
    await expect(attempt(WRONG, stranger(1), now, undefined, dying)).rejects.toThrow("made up");
    expect([await tried(), (await rows("SELECT id FROM event")).length]).toEqual([1, events]);
  });

  it("two addresses of one /64 are one visitor, of two /64 two; every way of writing an address is one", async () => {
    const now = new Date("2031-01-16T10:00:00Z");
    for (let i = 1; i <= 5; i++) await attempt(WRONG, `2001:db8:0:7::${i}`, now);
    expect([await screen("2001:DB8:0:7:ffff::1", now), await screen("2001:db8:0:8::1", now)]).toEqual(["pause", "open"]);
    const written: [string | null, string][] = [
      ["192.0.2.1", "192.0.2.1"], [" 192.0.2.1 ", "192.0.2.1"], ["::ffff:192.0.2.1", "192.0.2.1"], ["::FFFF:c000:0201", "192.0.2.1"], ["0:0:0:0:0:ffff:192.0.2.1", "192.0.2.1"],
      ["2001:DB8::1", "2001:0db8:0000:0000"], ["2001:0db8:0:0:9:8:7:6", "2001:0db8:0000:0000"], ["2001:db8:1:2:3:4:192.0.2.1", "2001:0db8:0001:0002"], ["::1", "0000:0000:0000:0000"], ["::", "0000:0000:0000:0000"], ["1::", "0001:0000:0000:0000"],
      // none, or none that can be read: the one common visitor
      ...[null, "", "unknown", "192.0.2", "192.0.2.256", "192.0.2.1.5", "192.0.2.1, 192.0.2.9", "2001:db8", "2001:db8:::1", "1::2::3", "1:2:3:4:5:6:7:8:9", "1:2:3:4:5:6:7::8", "12345::", "g::1", "::ffff:192.0.2.999", "fe80::1%en0", "[::1]"].map((given): [string | null, string] => [given, NO_ADDRESS]),
    ];
    for (const [given, one] of written) expect([given, plainAddress(given)]).toEqual([given, one]);
    for (let i = 0; i < 5; i++) await attempt(WRONG, [null, "", "unknown", "::g", "1.2.3"][i]!, now);
    expect(await screen(null, now)).toBe("pause");
  });
});

describe("an address of hers", () => {
  it("is learned when her kitchen opens on a signed-in phone, once a day, behind an answer that waits for nothing; never for a visitor", async () => {
    const open = (cookie: string, path = "/cuisine/") => anon(path, { headers: { cookie, "cf-connecting-ip": HOME } });
    expect((await open("")).status).toBe(303);
    expect((await open(COOKIE, "/cuisine/api/thread")).status).toBe(200);
    expect(await rows("SELECT * FROM adresse")).toEqual([]);
    expect((await open(COOKIE)).status).toBe(200);
    const [row] = await rows<{ who: string }>("SELECT * FROM adresse");
    expect(row).toEqual({ who: expect.stringMatching(/^[0-9a-f]{64}$/), session_id: SESSION, day: dayOf(new Date()) });
    expect((await open(COOKIE)).status).toBe(200);
    expect(await rows("SELECT * FROM adresse")).toEqual([row]);
  });

  it("a fault while it is learned costs her nothing, and the log names no address", async () => {
    const broken = { ...env, DB: new Proxy(env.DB, { get: (db, p) => (p === "prepare" ? (sql: string) => { if (/adresse/.test(sql)) throw new Error(`made up: ${HOME}`); return db.prepare(sql); } : (Reflect.get(db, p) as Function).bind(db)) }) } as Env;
    const res = await anon("/cuisine/", { headers: { cookie: COOKIE, "cf-connecting-ip": HOME } }, broken);
    expect([res.status, logged.filter((l) => l.includes("address not kept")).length, logged.some((l) => l.includes(HOME))]).toEqual([200, 1, false]);
  });

  it("counts for thirty days, and only while the sign-in that taught it stands: revoked, it is a visitor's, and the phone she has takes it over", async () => {
    const day = new Date("2031-02-01T10:00:00Z"), after = (n: number) => minutes(day, n * 24 * 60), lost = newId();
    await env.DB.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, 'made up')").bind(lost, newId()).run();
    await learned(HOME, day, lost);
    await attempt(WRONG, HOME, after(30));
    await attempt(WRONG, HOME, after(31));
    expect(await rows("SELECT kind FROM comptage ORDER BY at")).toEqual([{ kind: "maison" }, { kind: "porte" }]);
    await learned(HOME, day); // the same day, by another phone: the first one's row stands
    expect(await rows("SELECT session_id FROM adresse")).toEqual([{ session_id: lost }]);
    await env.DB.prepare("UPDATE session SET revoked_at = 'made up' WHERE id = ?").bind(lost).run();
    await attempt(WRONG, HOME, day);
    expect(await tried("kind = 'maison'")).toBe(1); // the one of before
    await learned(HOME, day);
    expect(await rows("SELECT session_id FROM adresse")).toEqual([{ session_id: SESSION }]);
  });

  it("thirty from her addresses do not move the visitors' ceiling, nor twenty from visitors hers", async () => {
    const now = new Date("2031-02-05T08:00:00Z"), homes = [HOME, "198.51.100.21", "198.51.100.22", "198.51.100.23"];
    for (const ip of homes) await learned(ip, now);
    for (const ip of homes.slice(0, 3)) await wrongs(10, ip, now);
    const later = minutes(now, 60);
    expect([await tried("kind = 'maison'"), await tried("kind = 'porte'"), await screen(stranger(1), later)]).toEqual([30, 0, "open"]);
    // The thirty spent: each of her addresses has the visitor's part, and the right code opens there.
    for (const ip of [homes[0]!, homes[3]!]) expect([await screen(ip, later), await attempt(CODE, ip, later)]).toEqual(["open", "open"]);
    await ceiling(later);
    expect([await tried("kind = 'porte'"), await tried("kind = 'maison'")]).toEqual([20, 30]);
    // The site's ceiling reached too: the last part's answer.
    expect([await screen(homes[3]!, later), await attempt(CODE, homes[3]!, later)]).toEqual(["day", "day"]);
    await env.DB.prepare("DELETE FROM comptage WHERE kind = 'maison'").run();
    expect([await screen(homes[3]!, later), await screen(stranger(5), later)]).toEqual(["open", "day"]);
  });

  it("five wrong codes there are a pause that does not give way, told once; its ten of the day do give way to the visitor's part, and raise no alerte of the day: the site's ceiling alone does", async () => {
    const now = new Date("2031-02-07T08:00:00Z"), before = [await alertes("porte fermée"), await alertes("porte du jour")];
    const since = async () => [await alertes("porte fermée") - before[0]!, await alertes("porte du jour") - before[1]!];
    await learned(HOME, now);
    for (const said of ["wrong", "wrong", "wrong", "wrong", "pause", "pause"]) expect(await attempt(WRONG, HOME, now)).toBe(said);
    expect([await screen(HOME, now), await attempt(CODE, HOME, now), await tried("kind = 'porte'"), await since()]).toEqual(["pause", "pause", 0, [1, 0]]);
    const later = minutes(now, 20);
    for (let i = 0; i < 5; i++) expect(await attempt(WRONG, HOME, later)).toBe("wrong"); // the tenth says what the next part does
    expect([await tried("kind = 'maison'"), await tried("kind = 'porte'")]).toEqual([10, 0]);
    expect([await screen(HOME, later), await attempt(CODE, HOME, later), await attempt(WRONG, HOME, later), await tried("kind = 'porte'")]).toEqual(["open", "open", "wrong", 1]);
    expect(await since()).toEqual([1, 0]);
    await ceiling(later); // nineteen more
    expect([await screen(HOME, later), await attempt(CODE, HOME, later), await tried("kind = 'porte'"), await since()]).toEqual(["day", "day", 20, [1, 1]]);
  });
});

describe("a link of his", () => {
  it("opening it spends nothing; five tries in all, past midnight too, then it counts for nothing: the sixth is an ordinary one", async () => {
    const now = new Date("2031-03-01T10:00:00Z"), next = minutes(now, 20 * 60);
    await link(minutes(now, 24 * 60));
    for (let i = 0; i < 10; i++) expect(await screen(stranger(1), now, LINK)).toBe("open");
    expect(await tried()).toBe(0);
    for (let i = 0; i < 5; i++) expect(await attempt(WRONG, stranger(1), now, LINK)).toBe("wrong"); // the fifth too: the ordinary rules leave room
    expect([await tried("kind = 'passe'"), await tried("kind = 'porte'")]).toEqual([5, 0]);
    // Past midnight in Paris, the five are still spent: they are the link's, not the day's.
    for (const [t, n] of [[now, 1], [next, 2]] as const) {
      expect([await screen(stranger(1), t, LINK), await attempt(WRONG, stranger(1), t, LINK), await attempt(CODE, stranger(1), t, LINK)]).toEqual(["open", "wrong", "open"]);
      expect([await tried("kind = 'passe'"), await tried("kind = 'porte'")]).toEqual([5, n]);
    }
  });

  it("on a day whose tries are spent: its wrong fifth says the day is closed, and past it a stranger is refused; but from an address of hers with room, the right code opens after the sixth try, and at the 25th hour", async () => {
    const now = new Date("2031-03-03T10:00:00Z"), until = minutes(now, 24 * 60);
    await learned(HOME, now);
    await ceiling(now);
    await link(until);
    for (const said of ["wrong", "wrong", "wrong", "wrong", "day", "day"]) expect(await attempt(WRONG, stranger(9), now, LINK)).toBe(said);
    expect([await screen(stranger(9), now, LINK), await attempt(CODE, stranger(9), now, LINK)]).toEqual(["day", "day"]);
    expect([await screen(HOME, now, LINK), await attempt(CODE, HOME, now, LINK)]).toEqual(["open", "open"]);
    await env.DB.prepare("DELETE FROM comptage WHERE kind = 'passe'").run(); // a whole link, but for its hours
    await ceiling(until);
    expect([await screen(stranger(9), until, LINK), await attempt(CODE, stranger(9), until, LINK), await attempt(CODE, HOME, until, LINK)]).toEqual(["day", "day", "open"]);
    expect([await tried("kind = 'passe'"), (await rows("SELECT * FROM passe")).length]).toEqual([0, 1]);
  });

  it("spent, it gives way to the reserve of her address first, whose pause it then says", async () => {
    const now = new Date("2031-03-08T10:00:00Z");
    await learned(HOME, now);
    await link(minutes(now, 60));
    for (let i = 0; i < 4; i++) for (const passe of [undefined, LINK]) expect(await attempt(WRONG, HOME, now, passe)).toBe("wrong");
    expect(await attempt(WRONG, HOME, now)).toBe("pause");
    expect([await attempt(WRONG, HOME, now, LINK), await attempt(CODE, HOME, now, LINK), await screen(HOME, now, LINK)]).toEqual(["pause", "pause", "pause"]);
    expect([await tried("kind = 'passe'"), await tried("kind = 'maison'"), await tried("kind = 'porte'")]).toEqual([5, 5, 0]);
  });

  it("looked at again inside the reservation: gone between two steps, it carries no try, and the next part decides", async () => {
    const now = new Date("2031-03-09T10:00:00Z");
    /** The link goes just after the door has asked whether it lives. */
    const vanishing = (): Env => {
      let n = 0;
      return { ...env, DB: { prepare: (sql: string) => env.DB.prepare(sql), batch: async (all: D1PreparedStatement[]) => {
        const done = await env.DB.batch(all);
        if (++n === 1) await env.DB.prepare("DELETE FROM passe").run();
        return done;
      } } } as unknown as Env;
    };
    await link(minutes(now, 60));
    expect([await attempt(WRONG, stranger(1), now, LINK, vanishing()), await rows("SELECT kind FROM comptage")]).toEqual(["wrong", [{ kind: "porte" }]]);
    await env.DB.prepare("DELETE FROM comptage").run();
    await ceiling(now);
    await link(minutes(now, 60));
    expect([await attempt(CODE, stranger(9), now, LINK, vanishing()), await tried("kind = 'passe'")]).toEqual(["day", 0]);
  });

  it("a right code whose answer is lost: the same link opens again within ten minutes, not at the eleventh; a second right code moves nothing, and its five tries are the same five", async () => {
    const now = new Date("2031-03-05T10:00:00Z"), until = () => rows<{ until: string }>("SELECT until FROM passe").then((all) => all.map((r) => r.until));
    await ceiling(now);
    await link(minutes(now, 60));
    expect([await attempt(WRONG, stranger(9), now, LINK), await attempt(CODE, stranger(9), now, LINK)]).toEqual(["wrong", "open"]);
    expect(await until()).toEqual([minutes(now, 10).toISOString()]);
    const again = minutes(now, 9), after = minutes(now, 11);
    expect([await screen(stranger(9), again, LINK), await attempt(WRONG, stranger(9), again, LINK), await attempt(CODE, stranger(9), again, LINK)]).toEqual(["open", "wrong", "open"]);
    expect([await until(), await tried("kind = 'passe'")]).toEqual([[minutes(now, 10).toISOString()], 2]);
    expect([await screen(stranger(9), after, LINK), await attempt(CODE, stranger(9), after, LINK)]).toEqual(["day", "day"]);
  });

  it("a right code never gives it longer than it had", async () => {
    const now = new Date("2031-03-06T10:00:00Z"), until = minutes(now, 3);
    await link(until);
    expect([await attempt(CODE, stranger(1), now, LINK), await rows("SELECT until FROM passe")]).toEqual(["open", [{ until: until.toISOString() }]]);
  });

  it("one that is unknown, or no link at all, is ignored: the ordinary rules, no word of its own", async () => {
    const now = new Date("2031-03-07T10:00:00Z");
    for (const given of ["cd".repeat(32), "made-up", LINK.toUpperCase()]) expect([await screen(stranger(1), now, given), await attempt(WRONG, stranger(1), now, given)]).toEqual(["open", "wrong"]);
    for (const given of [12, null, [LINK], { made: "up" }]) {
      const res = await oneTry(asked(stranger(2), { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify({ code: CODE, passe: given }) }), env, now);
      expect(await res.json()).toEqual({ state: "open", to: "/cuisine/" });
    }
    expect(await tried("kind = 'porte'")).toBe(3);
  });

  it("the page carries it to the try in its body, says nothing of it, and tells no other site its address", async () => {
    await link(minutes(new Date(), 60));
    const res = await anon(`/porte?passe=${LINK}`), page = await res.text();
    expect([res.status, res.headers.get("referrer-policy"), res.headers.get("cache-control")]).toEqual([200, "same-origin", "no-store"]);
    expect(page).not.toContain(LINK);
    expect(page).toContain("passe: carried[1]");
  });
});

describe("forty tries at the same instant, from forty addresses", () => {
  const many = (n: number) => `192.0.2.${n + 1}`, forty = Array.from({ length: 40 }, (_, i) => many(i));
  const burst = async (now: Date, passe?: string) => {
    const said = await Promise.all(forty.map((ip) => attempt(WRONG, ip, now, passe)));
    return [said.filter((s) => s === "wrong").length, said.filter((s) => s === "day").length];
  };
  it("visitors: twenty reserved, one alerte", async () => {
    const now = new Date("2031-03-20T10:00:00Z"), before = await alertes("porte du jour");
    expect(await burst(now)).toEqual([19, 21]);
    expect([await tried("kind = 'porte'"), await tried(), await alertes("porte du jour") - before]).toEqual([20, 20, 1]);
  });
  it("addresses of hers: thirty reserved, the ten others by the visitors' part, no alerte; forty more: fifty in all, and one", async () => {
    const now = new Date("2031-03-22T10:00:00Z"), before = await alertes("porte du jour");
    for (const ip of forty) await learned(ip, now);
    expect(await burst(now)).toEqual([40, 0]);
    expect([await tried("kind = 'maison'"), await tried("kind = 'porte'"), await alertes("porte du jour") - before]).toEqual([30, 10, 0]);
    expect(await burst(now)).toEqual([9, 31]);
    expect([await tried("kind = 'maison'"), await tried("kind = 'porte'"), await alertes("porte du jour") - before]).toEqual([30, 20, 1]);
  });
  it("one link: five reserved for it, and for the others the visitors' twenty", async () => {
    const now = new Date("2031-03-24T10:00:00Z");
    await link(minutes(now, 60));
    await burst(now, LINK);
    expect([await tried("kind = 'passe'"), await tried("kind = 'porte'"), await tried()]).toEqual([5, 20, 25]);
  });
});

describe("a print", () => {
  it("is made with the API key: with another key, another print, and an address learned is no longer known", async () => {
    const now = new Date("2031-04-10T10:00:00Z"), other = { ...env, ANTHROPIC_API_KEY: "another-made-up-key" } as Env, from = asked(HOME);
    expect(await visitor(from, env, "porte", now)).toBe(await visitor(from, env, "porte", now));
    expect(await visitor(from, other, "porte", now)).not.toBe(await visitor(from, env, "porte", now));
    expect(await home(from, other)).not.toBe(await home(from, env));
    await learned(HOME, now);
    await attempt(WRONG, HOME, now);
    await attempt(WRONG, HOME, now, undefined, other);
    expect(await rows("SELECT kind FROM comptage ORDER BY kind")).toEqual([{ kind: "maison" }, { kind: "porte" }]);
  });
});

describe("whatever is spent", () => {
  it("a signed-in phone reads and writes at every ceiling", async () => {
    const now = new Date();
    await learned(HOME, now);
    await env.DB.batch(["porte", "maison"].flatMap((kind) => Array.from({ length: 30 }, () => env.DB.prepare("INSERT INTO comptage (id, kind, who, day, at) VALUES (?, ?, (SELECT who FROM adresse), ?, ?)").bind(newId(), kind, dayOf(now), now.toISOString()))));
    expect(await screen(HOME, now)).toBe("day");
    const headers = { "cf-connecting-ip": HOME };
    expect([(await call("/cuisine/", { headers })).status, (await call("/cuisine/api/thread", { headers })).status]).toEqual([200, 200]);
    expect((await call("/cuisine/api/event", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ kind: "tap", data: { tap: "made-up" } }) })).ok).toBe(true);
    expect((await post("/cuisine/api/message", { id: newId(), text: "made-up words", photo_ids: [], more: true })).status).toBe(200);
  });

  it("no table, event or log holds an address, a link or a digit of a code", async () => {
    const now = new Date("2031-04-01T10:00:00Z"), six = "2001:db8:0:9:aaaa:bbbb:cccc:dddd";
    await learned(HOME, now);
    await learned(six, now);
    await link(minutes(now, 60));
    for (const ip of [HOME, six, stranger(1), null]) for (let i = 0; i < 6; i++) await attempt(WRONG, ip, now);
    for (const code of [WRONG, CODE]) await attempt(code, stranger(2), now, LINK);
    await codeScreen(asked(HOME, {}, `/porte?passe=${LINK}`), env, undefined, now);
    const names = (await rows<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_cf%' ESCAPE '\\'")).map((r) => r.name);
    const all = `${JSON.stringify(await Promise.all(names.map((name) => rows(`SELECT * FROM "${name}"`))))}\n${logged.join("\n")}`;
    for (const never of [HOME, "2001:db8", "2001:0db8", "aaaa:bbbb", stranger(1), stranger(2), NO_ADDRESS, LINK]) expect(all, never).not.toContain(never);
    // (A print is 64 hexadecimal characters, among which six digits may fall by chance: they are taken out first.)
    const plain = all.replace(/[0-9a-f]{32,64}/g, "");
    for (const code of [WRONG, CODE]) expect(plain).not.toContain(code);
    for (const row of await rows<{ who: string }>("SELECT who FROM comptage UNION SELECT who FROM adresse")) expect(row.who).toMatch(/^[0-9a-f]{64}$/);
  });

  it("with no API key — a copy on this machine — everyone is one visitor under plain words, no address is hers, and she still signs in, by a link too", async () => {
    const now = new Date("2031-05-01T10:00:00Z"), bare = noKey();
    await learned(HOME, now, SESSION, bare);
    expect(await rows("SELECT * FROM adresse")).toEqual([]);
    expect(await attempt(CODE, HOME, now, undefined, bare)).toBe("open");
    for (let i = 1; i <= 5; i++) await attempt(WRONG, stranger(i), now, undefined, bare);
    expect(await rows("SELECT DISTINCT kind, who FROM comptage")).toEqual([{ kind: "porte", who: NO_KEY }]);
    expect(await attempt(CODE, HOME, now, undefined, bare)).toBe("pause");
    await link(minutes(now, 60));
    expect(await attempt(CODE, HOME, now, LINK, bare)).toBe("open");
  });
});
