// The door (design/architecture.md §3, §4 and design/decisions.md v2.204; design/conversation.md): the code screen at /porte, one try of six
// digits, and the sign-in a right code makes — a cookie on her phone, its hash in `session`. The code is a secret of the
// Worker, HER_CODE, compared in constant time and written nowhere; a try is reserved before its code is looked at, so a
// burst cannot pass a limit. How many tries, and whose, is door-count.ts: none of it touches a phone already
// signed in. With data.ts and recipes.ts, this file holds the D1 binding: the readers' pages ask it who is signed in,
// and may not import data.ts (test-node/shape.test.ts).

import { dayEnds, givenBack, look as stateOfDoor, reserve, type Doorway } from "./door-count";
import { newId, sameInConstantTime, sha256Hex } from "./ids";
import { esc, html, json } from "./pages";
import { BACK_ARROW, siteLook, sitePage, type Dressed } from "./readers";
import type { Drawn } from "./look/settings";
import { addBounded } from "./recipes";
import { WORDS } from "./words";

const COOKIE = "cuisine";
/** 400 days: the longest a browser keeps a cookie; sent again, fresh, each time her section opens (§3, §4, « The sign-in »). */
const COOKIE_SECONDS = 400 * 24 * 3600;
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

const agent = (request: Request) => (request.headers.get("user-agent") ?? "").slice(0, 300);

/**
 * The cookie's header: `Secure` always — but on the browser tests' local server, plain http on this machine, where
 * WebKit would refuse to keep it. That server says so by a variable of its own (e2e/serve.mjs); no configuration
 * names it (test-node/shape.test.ts).
 */
function cookieFor(env: Env, token: string): string {
  return `${COOKIE}=${token}; Path=/; Max-Age=${COOKIE_SECONDS}; HttpOnly; SameSite=Lax${env.LOCAL_PLAIN_HTTP ? "" : "; Secure"}`;
}

function tokenOf(request: Request): string | null {
  const found = /(?:^|;\s*)cuisine=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  return found ? found[1]! : null;
}

/** Whether a request brings a cookie of hers at all, true or not: nothing is read to know it. A visitor's brings none. */
export const bringsCookie = (request: Request): boolean => tokenOf(request) !== null;

/** The print of the token a request carries, as `session` holds it; null with no cookie. For a read that joins the sign-in to what it wants in one trip. */
export const tokenPrint = async (request: Request): Promise<string | null> => {
  const token = tokenOf(request);
  return token ? sha256Hex(token) : null;
};

/** The sign-in a request carries: its `session` row's id when the cookie's token, hashed, matches one not revoked. */
export async function signedIn(request: Request, env: Env): Promise<string | null> {
  const token = tokenOf(request);
  if (!token) return null;
  const row = await env.DB.prepare("SELECT id FROM session WHERE sha256 = ? AND revoked_at IS NULL").bind(await sha256Hex(token)).first<{ id: string }>();
  return row?.id ?? null;
}

/** Her section's response, with her cookie sent again for a fresh 400 days. */
export function remembered(request: Request, env: Env, response: Response, session: string | null = null): Response {
  const token = tokenOf(request);
  // Only for a live sign-in, and only when her section itself opens (§3, §4: « each time her section opens ») — never on
  // a refusal, a photo or a file (the review's n2).
  const opens = request.method === "GET" && new URL(request.url).pathname === "/cuisine/";
  if (!token || !session || !opens) return response;
  const out = new Response(response.body, response);
  out.headers.append("set-cookie", cookieFor(env, token));
  return out;
}

// --- GET /porte: the code screen, with the look's own markup (app/looks/grand/porte.html)

function screen(state: Doorway | "closed", look?: Drawn): string {
  const line = state === "open" ? "" : WORDS[`door.${state}`];
  const off = state === "open" ? "" : " disabled";
  const key = (label: string, word = false) => `<button type="button" class="key${word ? " word" : ""}"${off}>${esc(label)}</button>`;
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => key(d)).join("") + `<span aria-hidden="true"></span>${key("0")}${key(WORDS["door.erase"], true)}`;
  const words = JSON.stringify({ wrong: WORDS["door.wrong"], pause: WORDS["door.pause"], day: WORDS["door.day"], closed: WORDS["door.closed"], erase: WORDS["door.erase"], offline: WORDS["door.offline"], wait: WORDS["door.wait"] }).replace(/</g, "\\u003c");
  return sitePage(WORDS["head.title"], "porte",
    `<header class="bar"><div class="bar-in"><a class="back" href="/">${BACK_ARROW}${esc(WORDS["fam.back"])}</a></div></header>`
    + `<main class="door"><h1 class="large">${esc(WORDS["head.title"])}</h1><p class="door-ask" id="ask">${esc(WORDS["door.ask"])}</p>`
    + `<div class="pins" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>`
    + `<p class="door-msg" aria-live="polite">${esc(line)}</p>`
    + `<div class="keys" role="group" aria-labelledby="ask">${keys}</div>`
    + `<p class="door-help">${esc(WORDS["door.help"])}</p></main><script>var W=${words};${SCRIPT}</script>`, look);
}

/**
 * The page's own keys: no field, so no keyboard opens and nothing is offered to remember or fill in. Her taps fill
 * the circles; the sixth sends the try by itself. A wrong code empties them and says so; the pause pales the keys, and
 * so does a day whose tries are spent. When the owner's link brought her here, what it carries goes with each try, in
 * its body and never in an address.
 */
const SCRIPT = String.raw`(function () {
  'use strict';
  var pins = document.querySelectorAll('.pins > i'), box = document.querySelector('.pins'), msg = document.querySelector('.door-msg');
  var keys = document.querySelectorAll('.key'), typed = '', busy = false;
  function draw() { for (var i = 0; i < pins.length; i++) pins[i].className = i < typed.length ? 'on' : ''; }
  function lock(on) { for (var i = 0; i < keys.length; i++) keys[i].disabled = on; }
  function say(words) { msg.textContent = words || ''; }
  var carried = /[?&]passe=([0-9a-f]{64})(?:&|$)/.exec(location.search);
  // A paused screen comes back by itself (her icon has no reload): asked again each minute and when she returns to it.
  var paused = !!document.querySelector('.key[disabled]') && (msg.textContent === W.pause || msg.textContent === W.day);
  function again() { if (paused && document.visibilityState === 'visible') location.reload(); }
  setInterval(again, 60000);
  document.addEventListener('visibilitychange', again);
  function send() {
    busy = true; say(W.wait);
    // (design/decisions.md, v2.168) A word while the site is asked, and fifteen seconds at most: past them, « Pas de connexion… » as below.
    var limit = new AbortController(), clock = setTimeout(function () { limit.abort(); }, 15000);
    fetch('/porte', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(carried ? { code: typed, passe: carried[1] } : { code: typed }), signal: limit.signal })
      // Refused before any code is looked at (403): no try mends that, so « Demande à Guillaume », and the keys pale.
      .then(function (r) { if (r.status === 403) return { state: 'closed' }; if (!r.ok) throw new Error('door'); return r.json(); })
      .then(function (j) {
        clearTimeout(clock); typed = ''; draw(); busy = false;
        if (j.state === 'open') { location.replace(j.to || '/cuisine/'); return; }
        if (j.state === 'pause' || j.state === 'day') { say(W[j.state]); lock(true); paused = true; return; }
        if (j.state === 'closed') { say(W.closed); lock(true); return; }
        say(W.wrong); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      })
      // A try that never reached the site, or that the site could not hear (v2.63): the circles empty, one line where
      // « door.wrong » would show. One cut by the limit may have reached the site: it is then counted there, as any try.
      .catch(function () { clearTimeout(clock); typed = ''; draw(); busy = false; say(W.offline); });
  }
  for (var i = 0; i < keys.length; i++) keys[i].addEventListener('click', function () {
    if (busy) return;
    if (this.textContent === W.erase) { typed = typed.slice(0, -1); draw(); return; }
    if (typed.length >= 6) return;
    if (typed.length === 0) say('');
    typed += this.textContent; draw();
    if (typed.length === 6) send();
  });
})();`;

/** `dress`: what the router puts on the finished page (comptoir.ts, which this file may not import: the readers' pages ask it who is signed in). */
export async function codeScreen(request: Request, env: Env, dress: (page: string, env: Env, look: Dressed) => string = (page) => page, now = new Date()): Promise<Response> {
  if (await signedIn(request, env)) return new Response(null, { status: 303, headers: { location: "/cuisine/" } });
  // One `porte` a minute at most (§12): with no `code accepté` after it, it is how he sees she could not get in.
  await addBounded(env, "porte", { ua: agent(request) });
  // Counted for whoever asks, and nothing spent: a link opened by a messaging app for its preview is still whole.
  const state = !env.HER_CODE ? "closed" : await stateOfDoor(request, env, new URL(request.url).searchParams.get("passe"), now);
  const look = await siteLook(env);
  // « same-origin », as « Mes souhaits » says it (her.ts): the browser then names this page in the `Origin` of the try, which
  // the lock below asks for. No other site is told the address, the link's included.
  return html(dress(screen(state, look), env, look), 200, { "cache-control": "no-store", "referrer-policy": "same-origin" });
}

// --- POST /porte: one try

async function sameCode(typed: string, code: string): Promise<boolean> {
  // The hashes are compared, every character of them, whatever the first difference: never a digit-by-digit test.
  const [a, b] = await Promise.all([sha256Hex(typed), sha256Hex(code)]);
  return sameInConstantTime(a, b);
}

export async function oneTry(request: Request, env: Env, clock?: Date): Promise<Response> {
  const state = (s: string, extra: Record<string, string> = {}) => json({ state: s, ...extra });
  // A try a page of another site makes her visitor's browser send is no try: it writes nothing and reserves nothing,
  // so nobody's visitors can hold the door paused. Every browser names the page a POST comes from; a program that names
  // none is refused too.
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "origin" }, 403);
  const device = agent(request);
  if (!env.HER_CODE) {
    // The site has no code set — a state only a deploy can cause: he is told, once a day at most.
    await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'alerte', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'porte sans code' AND date(at) = date('now'))`)
      .bind(JSON.stringify({ cause: "porte sans code" })).run();
    return state("closed");
  }
  // The page sends about a hundred characters: a request that says it brings far more is not read, and counts as a wrong code.
  const body = Number(request.headers.get("content-length") ?? "0") > 1000 ? null : await request.json<{ code?: unknown; passe?: unknown }>().catch(() => null);
  // Read once the whole try has arrived: it counts at the instant it ends, however long it was held open.
  const now = clock ?? new Date();
  const typed = typeof body?.code === "string" ? body.code.slice(0, 32) : "";
  // The try is reserved before its code is looked at. Refused: no code is compared, the right one included, no row.
  const { part, id: reserved, left } = await reserve(request, env, body?.passe, now);
  if (reserved === null) {
    // The one row a refused try may write, once a day: the alerte of the day, when the wrong code that ended it could not leave its own.
    const owed = left === "day" ? dayEnds(env, part, now) : [];
    if (owed.length) await env.DB.batch(owed).catch((e) => console.error("door", e instanceof Error ? e.message : String(e)));
    return state(left);
  }
  if (!(await sameCode(typed, env.HER_CODE))) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO event (kind, data) VALUES ('code refusé', ?)").bind(JSON.stringify({ ua: device })),
      // The pause tells him only where it may be her: at an address of hers. One try alone is the one that fills the
      // quarter of an hour, so once a pause; the site's ceiling reached has an alerte of its own.
      ...(part.kind === "maison" && left === "pause" ? [env.DB.prepare("INSERT INTO event (kind, data) VALUES ('alerte', ?)").bind(JSON.stringify({ cause: "porte fermée" }))] : []),
      ...dayEnds(env, part, now),
    ]);
    // The try that shut the door says so at once: « Essaie encore » would be untrue.
    return state(left === "open" ? "wrong" : left);
  }
  // The sign-in: 32 random bytes to her phone, their hash to `session`; each one is news to him. A right code spends
  // nothing: its reservation goes; a link that carried it ends ten minutes from now (door-count.ts).
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO session (id, sha256, device) VALUES (?, ?, ?)").bind(id, await sha256Hex(token), device),
    env.DB.prepare(`INSERT INTO event (kind, who, session_id, data, at) VALUES ('code accepté', 'elle', ?1, ?2, ${NOW})`).bind(id, JSON.stringify({ session: id, ua: device })),
    env.DB.prepare("INSERT INTO event (kind, data) VALUES ('alerte', ?)").bind(JSON.stringify({ cause: "nouvelle connexion", session: id, ua: device })),
    ...givenBack(env, part, reserved, now),
  ]);
  return json({ state: "open", to: "/cuisine/" }, 200, { "set-cookie": cookieFor(env, token) });
}
