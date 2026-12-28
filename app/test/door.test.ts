// The door (design/architecture.md §3, §4, §12, §17; design/conversation.md): her section without a sign-in, the code
// screen, a try reserved before its code is looked at, the pause after five wrong ones, the sign-in a right code makes
// and what it gives back, who wrote what, and « Ma cuisine » on the site for a signed-in phone only. One
// file, in this order: the tries of one test are still young in the next. The burst is test/door-burst.test.ts; each
// limit, whose try it is and the links are test/door-limits.test.ts. The code is the made-up one of vitest.config.ts;
// every wrong one is made up too.

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import { dayOf, visitor } from "../src/visitor";
import { WORDS } from "../src/words";
import { ORIGIN, anon, publish, rows, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";
import { state } from "./wish-helpers";

const CODE = env.HER_CODE!;
const WRONG = "135790";
const shown = (id: "door.pause" | "door.closed") => `<p class="door-msg" aria-live="polite">${WORDS[id].replace(/'/g, "&#39;")}</p>`;
const count = async (where: string) => (await rows<{ n: number }>(`SELECT count(*) AS n FROM event WHERE ${where}`))[0]!.n;
/** The tries counted so far (door-count.ts). */
const tried = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM comptage"))[0]!.n;
const attempt = async (code: string, withEnv: Env = env) => {
  const res = await anon("/porte", { method: "POST", headers: { "content-type": "application/json", "user-agent": "made-up phone", origin: ORIGIN }, body: JSON.stringify({ code }) }, withEnv);
  return { res, state: (await res.json<{ state: string; to?: string }>()) };
};
const cookieOf = (res: Response) => /^(cuisine=[0-9a-f]{64});/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";
const asHer = (cookie: string, path: string, init: RequestInit = {}) =>
  anon(path, { ...init, headers: { ...(init.headers as Record<string, string>), cookie, origin: ORIGIN } });

describe("with no sign-in", () => {
  it("her section's address leads to the code screen and each of its routes answers 401 — never her thread, and nothing is written", async () => {
    const before = await count("1 = 1");
    for (const path of ["/cuisine/", "/cuisine", "/cuisine/photo/" + newId()]) {
      const res = await anon(path);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("/porte");
    }
    const calls: [string, string][] = [["GET", "thread"], ["GET", `turn/${newId()}`], ["POST", "message"], ["POST", "event"], ["PUT", `photo/${newId()}`], ["PUT", `original/${newId()}`], ["POST", `photo/${newId()}/out`], ["POST", `photo/${newId()}/back`], ["POST", `turn/${newId()}/retry`],
      ...["publish", "correct", "withdraw", "restore"].map((a): [string, string] => ["POST", `card/${newId()}/${a}`]), ["POST", `todo/${newId()}`], ["GET", "page/cuisine.css"]];
    for (const [method, route] of calls) {
      const res = await anon(`/cuisine/api/${route}`, { method, headers: { origin: ORIGIN, cookie: `cuisine=${"0".repeat(64)}` }, ...(method === "GET" ? {} : { body: "{}" }) });
      expect(res.status, route).toBe(401);
      expect(await res.text()).not.toContain("messages");
    }
    expect(await count("1 = 1")).toBe(before);
    expect(await rows("SELECT 1 FROM message")).toHaveLength(0);
  });

  it("the code screen: the look's page with the page's own keys and no field; one `porte` a minute however often it is opened", async () => {
    let page = "";
    for (let i = 0; i < 50; i++) page = await (await anon("/porte", { headers: { "user-agent": "made-up phone" } })).text();
    expect(await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'porte'")).toEqual([{ data: JSON.stringify({ ua: "made-up phone" }) }]);
    for (const id of ["head.title", "door.ask", "door.erase", "fam.back"] as const) expect(page).toContain(`>${WORDS[id]}<`);
    expect(page).toContain(WORDS["door.help"]);
    expect(page.match(/<button type="button" class="key/g)).toHaveLength(11);
    expect(page).toContain(`<p class="door-msg" aria-live="polite"></p>`);
    expect(page).toContain(`<div class="pins" aria-hidden="true">`);
    // A word while the site is asked, and a time limit on the asking.
    for (const waits of [JSON.stringify(WORDS["door.wait"]), "say(W.wait)", "limit.abort()", "signal: limit.signal"]) expect(page).toContain(waits);
    for (const never of ["<input", "<form", `" disabled>`, CODE]) expect(page).not.toContain(never);
  });
});

describe("a version with no code set", () => {
  it("answers `door.closed`, shows it with the keys pale, says so in the state he reads, and raises one alerte a day", async () => {
    const closed: Env = { ...env };
    delete (closed as Partial<Env>).HER_CODE;
    expect((await attempt(CODE, closed)).state).toEqual({ state: "closed" });
    expect((await attempt(CODE, closed)).state).toEqual({ state: "closed" });
    const page = await (await anon("/porte", {}, closed)).text();
    expect(page).toContain(shown("door.closed"));
    expect(page.match(/class="key[^"]*" disabled/g)).toHaveLength(11);
    expect(await count("kind = 'alerte' AND json_extract(data, '$.cause') = 'porte sans code'")).toBe(1);
    expect(await tried()).toBe(0);
    expect([(await state(closed)).door, (await state()).door]).toEqual(["absent", "present"]);
  });
});

describe("the tries", () => {
  let hers = "";

  it("sixteen minutes after five tries, the right code opens and spends nothing: one `code accepté`, a `session` row holding a hash, the cookie, an alerte", async () => {
    const now = new Date(), who = await visitor(new Request(ORIGIN), env, "porte", now);
    await env.DB.batch(Array.from({ length: 5 }, () => env.DB.prepare("INSERT INTO comptage (id, kind, who, day, at) VALUES (?, 'porte', ?, ?, ?)")
      .bind(newId(), who, dayOf(now), new Date(now.getTime() - 16 * 60_000).toISOString())));
    const { res, state } = await attempt(CODE);
    expect(state).toEqual({ state: "open", to: "/cuisine/" });
    const set = res.headers.get("set-cookie")!;
    expect(set).toMatch(/^cuisine=[0-9a-f]{64}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Lax; Secure$/);
    hers = cookieOf(res);
    const [session] = await rows<{ id: string; sha256: string; device: string; revoked_at: string | null }>("SELECT id, sha256, device, revoked_at FROM session");
    expect(session).toEqual({ id: session!.id, sha256: await sha256Hex(hers.slice("cuisine=".length)), device: "made-up phone", revoked_at: null });
    expect(await tried()).toBe(5); // its own reservation was given back
    await env.DB.prepare("DELETE FROM comptage").run(); // the tests below begin a day of their own
    expect((await rows<{ data: string; session_id: string }>("SELECT data, session_id FROM event WHERE kind = 'code accepté'")).map((e) => ({ ...JSON.parse(e.data), session_id: e.session_id })))
      .toEqual([{ session: session!.id, ua: "made-up phone", session_id: session!.id }]);
    expect((await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'nouvelle connexion'")).map((e) => JSON.parse(e.data)))
      .toEqual([{ cause: "nouvelle connexion", session: session!.id, ua: "made-up phone" }]);
    // Her section opens, and sends her cookie again for a fresh 400 days; /porte sends her straight on.
    const page = await asHer(hers, "/cuisine/");
    expect(page.status).toBe(200);
    expect(page.headers.get("set-cookie")).toBe(set);
    const door = await asHer(hers, "/porte");
    expect([door.status, door.headers.get("location")]).toEqual([303, "/cuisine/"]);
  });

  it("a try another site's page makes a visitor's browser send is no try, nor one that names no page: refused, no row in any table", async () => {
    const before = await count("1 = 1");
    for (const code of ["000000", CODE]) for (const origin of ["https://example.invalid", "null", `${ORIGIN}.example.invalid`, null]) {
      const res = await anon("/porte", { method: "POST", headers: { "content-type": "application/json", ...(origin === null ? {} : { origin }) }, body: JSON.stringify({ code }) });
      expect([res.status, res.headers.get("set-cookie")], String(origin)).toEqual([403, null]);
    }
    expect([await count("1 = 1"), await tried(), (await rows("SELECT 1 FROM session")).length]).toEqual([before, 0, 1]);
    // (The site's own page names itself at each try: the browser test of the door goes through it.)
  });

  it("a wrong code: `door.wrong`, one try counted and one `code refusé`, with no digit of it in any column", async () => {
    expect((await attempt(WRONG)).state).toEqual({ state: "wrong" });
    expect([await count("kind = 'code refusé'"), await tried(), await count("kind = 'essai'")]).toEqual([1, 1, 0]);
    const all = [...(await rows<Record<string, unknown>>("SELECT * FROM event")), ...(await rows<Record<string, unknown>>("SELECT kind, what, day, at FROM comptage"))];
    expect(JSON.stringify(all)).not.toContain(WRONG);
    expect(JSON.stringify(all)).not.toContain(CODE);
    expect(JSON.stringify(await rows("SELECT * FROM session"))).not.toContain(CODE);
  });

  it("four wrong tries then the right one: it opens and spends nothing; the fifth wrong one says the door is shut, and the next is paused, the right code included, writing no row", async () => {
    // One wrong so far, in this quarter of an hour; three more, then the right one.
    for (const code of [WRONG, "24680x", ""]) expect((await attempt(code)).state.state).toBe("wrong");
    expect((await attempt(CODE)).state.state).toBe("open");
    expect(await tried()).toBe(4);
    expect((await attempt(WRONG)).state).toEqual({ state: "pause" });
    // A visitor's pause tells him nothing: only one at an address of hers does (test/door-limits.test.ts).
    expect(await count("kind = 'alerte' AND json_extract(data, '$.cause') IN ('porte fermée', 'porte du jour')")).toBe(0);
    const before = await count("1 = 1");
    for (const code of [WRONG, CODE, CODE]) expect((await attempt(code)).state).toEqual({ state: "pause" });
    expect([await count("1 = 1"), await tried()]).toEqual([before, 5]);
    expect(await rows("SELECT 1 FROM session")).toHaveLength(2);
  });

  it("the code screen opened during the pause shows it at once, the keys pale, with no try", async () => {
    const page = await (await anon("/porte")).text();
    expect(page).toContain(shown("door.pause"));
    expect(page.match(/class="key[^"]*" disabled/g)).toHaveLength(11);
    expect(await tried()).toBe(5);
  });

  it("a phone already signed in is untouched by the pause; what it writes carries its sign-in", async () => {
    const [session] = await rows<{ id: string }>("SELECT id FROM session ORDER BY at LIMIT 1");
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    const id = newId();
    const sent = await asHer(hers, "/cuisine/api/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, text: "made-up words", photo_ids: [] }) });
    expect(sent.status).toBe(200);
    await turns().idle();
    expect(await rows("SELECT session_id FROM message WHERE id = ?", id)).toEqual([{ session_id: session!.id }]);
    await asHer(hers, "/cuisine/api/event", { method: "POST", headers: { "content-type": "application/json", "user-agent": "made-up phone" }, body: JSON.stringify({ kind: "appareil", data: { ua: "made up" } }) });
    expect(await rows("SELECT session_id FROM event WHERE kind = 'appareil'")).toEqual([{ session_id: session!.id }]);
  });

  it("her cookie is sent again only when her section itself opens with a live sign-in — never on a call, a file or a sign-in that is not one (the review's n2)", async () => {
    const opened = await asHer(hers, "/cuisine/");
    expect(opened.status).toBe(200);
    expect(opened.headers.get("set-cookie")).toMatch(/^cuisine=[0-9a-f]{64}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Lax/);
    for (const path of ["/cuisine/api/thread", `/cuisine/photo/${newId()}`, "/cuisine/page/nothing.css"]) expect((await asHer(hers, path)).headers.get("set-cookie"), path).toBeNull();
    const stranger = await anon("/cuisine/", { headers: { cookie: `cuisine=${"0".repeat(64)}` } });
    expect([stranger.status, stranger.headers.get("set-cookie")]).toEqual([303, null]);
    // Depth (n6): every answer says its own type is its type; a page says it is never drawn inside another site's.
    expect([opened.headers.get("x-content-type-options"), opened.headers.get("content-security-policy")]).toEqual(["nosniff", "frame-ancestors 'self'"]);
    const thread = await asHer(hers, "/cuisine/api/thread");
    expect([thread.headers.get("x-content-type-options"), thread.headers.get("content-security-policy")]).toEqual(["nosniff", null]);
  });

  it("a write naming another site is refused and writes nothing; one naming none is heard; her own is heard (v2.49)", async () => {
    const write = (id: string, origin: string | null) => anon("/cuisine/api/message", {
      method: "POST", headers: { "content-type": "application/json", cookie: hers, ...(origin ? { origin } : {}) }, body: JSON.stringify({ id, text: "made-up words", photo_ids: [], more: true }),
    });
    const [foreign, none, own] = [newId(), newId(), newId()];
    expect((await write(foreign, "https://example.invalid")).status).toBe(403); // a refusal like any other — never the answer that means « sign in again »
    expect((await write(none, null)).status).toBe(200);
    expect((await write(own, ORIGIN)).status).toBe(200);
    expect((await rows<{ id: string }>("SELECT id FROM message WHERE id IN (?, ?, ?)", foreign, none, own)).map((r) => r.id).sort()).toEqual([none, own].sort());
    // (The door itself refuses a try that names none too, above; the page's own is the browser test of the door.)
  });

  it("« Ma cuisine » is in the home's and a recipe's markup only with a live sign-in, and that page is marked private", async () => {
    stubModel([{ body: message([saveDraft("toolu_d", { title: "Made-up shown to all" })], "tool_use") }, { body: message([text("Made up.")]) }]);
    const sent = await asHer(hers, "/cuisine/api/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: newId(), text: "made-up recipe", photo_ids: [] }) });
    expect(sent.status).toBe(200);
    await turns().idle();
    const [made] = await rows<{ id: string }>("SELECT id FROM recipe");
    // Her tap on « Publier », on this phone's own sign-in; the address named by hand so that the test can ask for it.
    await env.DB.prepare("UPDATE recipe SET slug = id WHERE id = ?").bind(made!.id).run();
    const [card] = await rows<{ id: string }>("SELECT id FROM card WHERE recipe_id = ? AND state = 'ouverte'", made!.id);
    const tapped = await asHer(hers, `/cuisine/api/card/${card!.id}/publish`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(await tapped.json()).toEqual({ tapped: "done" });
    const link = `<a href="/cuisine/">${WORDS["fam.mine"]}</a>`; // the first row of « Menu »
    for (const path of ["/", `/recette/${made!.id}`]) {
      const signed = await asHer(hers, path);
      expect(await signed.text()).toContain(link);
      expect(signed.headers.get("cache-control")).toBe("private, no-store");
      const other = await anon(path);
      const page = await other.text();
      expect(page).not.toContain(WORDS["fam.mine"]);
      expect(page).not.toContain("/cuisine");
      expect(other.headers.get("cache-control")).toBe("private, no-cache"); // a home is not the same on two phones, nor a recipe
    }
  });

  it("a revoked sign-in meets the door again: her section's address leads to the code screen, the site shows no « Ma cuisine »", async () => {
    await env.DB.prepare("UPDATE session SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE sha256 = ?").bind(await sha256Hex(hers.slice("cuisine=".length))).run();
    const res = await asHer(hers, "/cuisine/");
    expect([res.status, res.headers.get("location")]).toEqual([303, "/porte"]);
    expect((await asHer(hers, "/cuisine/api/thread")).status).toBe(401);
    expect(await (await asHer(hers, "/")).text()).not.toContain(WORDS["fam.mine"]);
  });
});

describe("the home's title is the door", () => {
  it("carries the three taps and no link: nothing in the markup leads to the code screen", async () => {
    const page = await (await anon("/")).text();
    expect(page).toContain(`<div class="titleline" id="titre"><h1 class="large">${WORDS["fam.title"]}</h1>`);
    expect(page).toContain("location.href='/porte'");
    expect(page).not.toMatch(/<a [^>]*porte/);
    expect(toolResult).toBeDefined();
  });
});
