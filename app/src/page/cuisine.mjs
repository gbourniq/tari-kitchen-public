// @ts-check
// Her section's page (design/architecture.md §6; design/look.md, « Grand, as chosen »; design/conversation.md §6,
// S15): the thread, the box with its tray and its microphone, and what waits unsent. A file of its own, type-checked
// (tsconfig.page.json), served as it is. Its own: the tiles that are the photo
// itself, the ring, ids made once at the pick, the arrow that waits for the photos.

/*comptoir*/ import { clothe, opening, overBox, rise } from "./comptoir.mjs"; // a line that begins with this mark is in the file only where her chat wears the living dress (her-page.ts)
import { finding, inParagraphs, markIn, unmark } from "./find.mjs";
import { REFILL_MS, afterRefill, blank as blankBy, dictationStart, dictationText, dictationTyped, drawsMicrophone, firstDay, hiddenInItsTurn, holds, lastCardsOfTurn, partsOf, sameDay, tie, untie, welcomeFor } from "./voice.mjs";

/** @typedef {{ id: string, who: string, text: string, fixed_id: string | null, photos: string[], shapes: [number, number][], unreadable: number, out?: string[], held?: string[], resend?: string[], retry: string | null, turn: string | null, at: string }} Message */
/** @typedef {{ id: string, kind: string, state: string, recipe: string, version: number, turn: string | null, at: string, line: string, done_at: string | null, version_at: string, slug: string | null, doubt?: { at: number, of: string | null } | null, doubtStep?: number | null, memories?: number, exposes?: true, gap: string | null, title: string, category: string, serves: string, time: string, ingredients: { text: string, unsure: boolean }[], steps: string[], tip: string, story: string, photos: { id: string, kind: string | null, width: number, height: number }[] }} Card */
/** @typedef {{ recipe_id: string, title: string, missing: string[], unpublished: boolean, changed?: boolean, figure?: string, ask: { fixed_id: string, text: string }, card?: string | null }} Todo */
/** @typedef {{ look: string, preview: string, turnId: string, after?: string, offer?: true, state: 'ouverte' | 'gardée' | 'annulée' | 'refusée' | 'remplacée' }} Look */
/** @typedef {{ card: string, summary: string, state: "ouverte" | "notée" | "refusée" | "remplacée", turnId: string, said?: true }} WishAsk */
/** @typedef {{ message: string, value: 'up' | 'down' | null }} Avis */
/** @typedef {{ id: string, file: File | null, state: 'going' | 'stored' | 'original' | 'refused', url: string, tile: HTMLLIElement, tries: number, outages?: number, unread?: number, unreadAt?: number }} Picked */
/** @typedef {{ parts: { id: string, text: string, stored: boolean }[], photos: string[], unreadable: string[], since?: number, waited?: boolean, saving?: Saving, label?: { fixed_id: string, text: string, about: { title: string, card: string }, before?: string[] }, failing?: { n: number, since: number }, renamed?: boolean }} Unsent */
/** What her touch asks of the site, in order: done again before her message when it has not been done. @typedef {{ posts: { path: string, body?: object }[], saved?: boolean }} Saving */

const W = /** @type {Record<string, string> & { limit: number, find: Record<string, string> }} */ (/** @type {any} */ (window).W);
// The site's own strings are drawn with their French spaces tied: once, here, for every one of them.
for (const k of Object.keys(W)) {
  const v = /** @type {any} */ (W)[k];
  if (typeof v === "string") /** @type {any} */ (W)[k] = tie(v);
  else if (v && typeof v === "object") for (const g of Object.keys(v)) if (typeof v[g] === "string") v[g] = tie(v[g]);
}
const MAX_PHOTOS = 5;
/** A photo whose file the phone itself could not read this many times running will never leave: it is let go as one that does not pass. */
const MAX_UNREAD = 3;
/** …each time at least this long after the last that counted: several signals of one return are one try, not three. */
const UNREAD_APART = 10_000;
/** How long a photo fails before her words are said to wait for it, and how long the site fails on her touch before her words come back. */
const TOO_LONG = 60_000;
/** A text with nothing one can read — by the server's own list of the characters that show nothing. */
const blank = (/** @type {string} */ words) => blankBy(words, /** @type {any} */ (W).invisible);
/** What she has said or chosen and not yet sent, kept across a reload: her words, and the tray's photos by their ids. */
const DRAFT_KEY = "cuisine.draft";
const UNSENT_KEY = "cuisine.unsent";
const base = location.pathname.replace(/[^/]*$/, "");
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const thread = $("thread"), scroller = $("scroller"), note = $("note"), tray = $("tray");
const form = /** @type {HTMLFormElement} */ ($("box")), text = /** @type {HTMLTextAreaElement} */ ($("text"));
const photoInput = /** @type {HTMLInputElement} */ ($("photo")), photoButton = $("photo-btn");
const send = /** @type {HTMLButtonElement} */ ($("send")), mic = /** @type {HTMLButtonElement} */ ($("mic"));

/** The running turn, when her last message was sent, whether the page is hidden, the last thread read. */
let current = /** @type {string | null} */ (null), sentAt = 0, hiddenAt = 0;
let opened = false, reading = false;
let messages = /** @type {Message[]} */ ([]);
let cards = /** @type {Card[]} */ ([]);
/** @type {Look[]} */
let looks = [];
/** The wishes her agent has offered to note, each on its card. @type {WishAsk[]} */
let wishAsks = [];
/** What she thinks of the chat's latest reply, the line beside the thumbs, and whether the reasons are open. */
let avis = /** @type {Avis | null} */ (null), avisLine = "", reasonsOpen = false;
/** Her touches on the thumbs: how many writes are on their way, and a mark that moves when one leaves or lands. */
let avisGoing = 0, avisMark = 0;
/** A card whose used button she tapped again: it shows `state.done` until the thread is next drawn from the server. */
let tappedAgain = "";
/** The card whose « Publier » she touched in this opening: the mascot stands beside its line, and at a later opening does not. And the last card of her thread at that touch: hers, or one under it. */
let publishedNow = "", publishedOver = "";
/** Just published, wherever it stands in her thread (until then the last card alone) — until a newer card comes, which is then what she looks at. */
const justPublished = (/** @type {Card} */ c) => c.line === "published" && c.id === publishedNow && cards[cards.length - 1].id === publishedOver;
/** Which recipe each of « Corriger »'s lines is about: the line's id → her title, the card touched and the recipe; `past`, when a message of hers follows it, held by the page or not. */
let corrects = /** @type {Record<string, { title: string, card: string, recipe: string, past?: boolean }>} */ ({});
/** Which recipe each recall line is about: the line's id → the recipe. */
let recalls = /** @type {Record<string, string>} */ ({});
/** What she has chosen and not yet sent: the id of her next message, made at the first pick, and its photos. */
let nextId = /** @type {string | null} */ (null);
let picked = /** @type {Picked[]} */ ([]);
/** The messages that left the box and are not yet on the server, in her order: sent one after the other. */
let queue = /** @type {Unsent[]} */ ([]);
/** Messages of hers the site has stored and no read of her thread has shown yet: each stays drawn —
 * her words never leave the screen between her touch on « Envoyer » and the read that holds them — and goes in the
 * very drawing that shows the stored one, never before.
 */
let landed = /** @type {Unsent[]} */ ([]);
let sending = false, sendFailed = false;
/** The words of the last send, and when: a late dictation refill is taken off again for 30 s. */
let lastSent = "", lastSentAt = 0, lastValue = "";

const hex = (/** @type {Uint8Array} */ bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const newId = () => hex(crypto.getRandomValues(new Uint8Array(16)));

/** Every request has a time limit: one that hangs ends as a failed sending, shown and tried again. */
function api(/** @type {string} */ path, /** @type {RequestInit} */ init = {}, ms = 30000) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), ms);
  init.signal?.addEventListener("abort", () => stop.abort(), { once: true }); // a search dropped for the next one
  return fetch(base + "api/" + path, { ...init, signal: stop.signal }).then((r) => {
    clearTimeout(timer);
    // 401 is her sign-in: this phone is no longer remembered — the code screen, as everywhere (§3, §4 and design/decisions.md).
    if (r.status === 401) location.href = "/porte";
    return r;
  }, (e) => { clearTimeout(timer); throw e; });
}
function report(/** @type {string} */ kind, /** @type {object} */ data) {
  fetch(base + "api/event", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true, body: JSON.stringify({ kind, data }) }).catch(() => {});
}
/*comptoir*/ const undrawn = new Set(); // THE DRESS NEVER COSTS HER A CARD: what throws is caught and told once an opening, by the fault's kind alone, and her thread is drawn all the same
/*comptoir*/ const dress = (/** @type {string} */ what, /** @type {() => void} */ put, /** @type {object} */ on = {}) => { try { put(); } catch (e) { if (!undrawn.has(what)) { undrawn.add(what); report("erreur", { message: "comptoir " + what + ": " + (e instanceof Error ? e.name : "?"), ...on }); } } };
/** The one place that sorts an answer that is not a yes: an outage is tried again, a refusal never. */
function answered(/** @type {string} */ what, /** @type {number} */ status) {
  const e = /** @type {Error & { refused?: boolean, status?: number }} */ (new Error(what + " " + status));
  e.status = status;
  e.refused = status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
  return e;
}

// --- the line above the box: one at a time

let noteKind = "";
/** A photo was on its way when this page was last closed, and is not in the tray: said at this opening alone, whenever no other line stands, until she adds one or sends — or leaves the page once she has had the time to read it, and comes back. */
let photoLost = false, lostSeen = false;
/** It counts as read once it has stood READ_MS before her, on a page that opened: a phone locked or a page closed sooner, and it is said again. */
const READ_MS = 4000;
let lostRead = false, lostTimer = 0;
function lostStands() {
  clearTimeout(lostTimer);
  if (opened && noteKind === "lost" && document.visibilityState === "visible") lostTimer = setTimeout(() => { lostRead = true; keepDraft(); }, READ_MS);
}
/** What stands above her box: a line, what she is answering under it, or the words on speaking alone; set where the last of the three is made, at the foot of this file. */
let oneAtATime = () => {}, speaks = oneAtATime, givesWay = () => false; // `speaks`: that alone; the first works her words' room out again too; `givesWay`: whether anything changed
function say(/** @type {string} */ kind, /** @type {string} */ words = "") {
  if (!words && photoLost) { kind = "lost"; words = W.photoLost; }
  const was = noteKind;
  noteKind = words ? kind : "";
  note.textContent = words;
  note.hidden = !words;
  if (noteKind !== was) lostStands();
  oneAtATime();
  if (!noteKind) showQuiet();
}
const unsay = (/** @type {string} */ kind) => { if (noteKind === kind) say("", ""); };
const photoGoing = () => picked.some((p) => p.state === "going");
/** One of them met an outage: « reste sur cette page » stands until it arrives, is refused or is taken away — not until any other call works. */
const photoStuck = () => picked.some((p) => p.state === "going" && p.outages);
/** Since when no photo has arrived though one was tried; 0: none has failed since the last that arrived. The page never lets one go by itself: it may be nowhere else. */
let photoFailsSince = 0;
/** What is said of a photo that has not left: after a minute, and only if words wait with it, the way out — its cross, and they go. */
const photoWaits = () => (photoFailsSince && Date.now() - photoFailsSince >= TOO_LONG && !blank(text.value) ? W.photoStuck : W.offlinePhoto);
/** No connection, by what waits: a photo still on its way lives in this page alone; her words wait on this phone and go by themselves; nothing of hers, and it is the page that is tried again. */
const sayOffline = () => say("offline", photoGoing() ? photoWaits() : queue.length ? W.offline : siteFault ? W.siteFault : W.offlineOpen);
/** Her page did not open because the site answered with a fault of its own: the connection is not to blame. */
let siteFault = false;

/** Two quiet lines, for the two moments when « Envoyer » alone does not say enough: a photo still on its
 * way after a second (« Envoyer » is grey), and something ready to send — at once when a photo has just arrived, six
 * seconds after her last letter for words, and not while the page listens. A long dictation is full of the phone's
 * mistakes: from twenty words the line says they are not hers to mend. Neither takes the place of another line, nor
 * stands with the recipe and the question she is answering.
 */
let quiet = /** @type {"" | "coming" | "ready"} */ (""), quietDue = false, quietTimer = 0;
/** Whether how to speak stands above her box on this device (`speaks`, at the foot of this file): no « Parler », a phone or a tablet. */
let keysMic = false;
const QUIET = ["coming", "ready"], LONG = 20;
/** What stands in their place: what she is answering; and, over a photo with no word yet, how to speak — « Envoyer » is lit, and a dish is better told than sent alone. */
const hushed = () => !!askDrawn || (keysMic && quiet === "ready" && blank(text.value));
function showQuiet() {
  if (QUIET.includes(noteKind) && (noteKind !== quiet || !quietDue || hushed())) { say("", ""); return; } // …which asks here again
  if (!quiet || !quietDue || hushed() || (noteKind && noteKind !== quiet)) return;
  const words = quiet === "coming" ? (picked.length > 1 ? W.photosComing : W.photoComing) : text.value.trim().split(/\s+/).length >= LONG ? W.readyLong : W.ready;
  if (note.textContent !== words) say(quiet, words);
}
/** Which of the two is true now: asked whenever the box changes (`refresh`), at each letter (`typed`), and when the listening starts or ends. */
function quietLine(typed = false) {
  const now = photoGoing() ? "coming" : send.disabled || listening ? "" : "ready", was = quiet;
  if (now !== was || (typed && now === "ready")) {
    quiet = now;
    clearTimeout(quietTimer);
    const wait = now === "coming" ? 1000 : was === "coming" ? 0 : 6000;
    quietDue = !wait;
    if (now && wait) quietTimer = setTimeout(() => { quietDue = true; showQuiet(); }, wait);
  }
  showQuiet();
}

// --- the thread

const el = (/** @type {string} */ tag, /** @type {string} */ cls = "", /** @type {string} */ words = "") => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (words) node.textContent = words;
  return node;
};

/** Her photos, never inside the dark bubble: one alone at its own shape, several as a grid of squares; a photo that did not pass is a grey frame in its place. */
/**
 * A photo of hers opens large on a touch, and closes without losing her place (design/look.md, v2.53): drawn over the
 * page — whole, as large as the screen allows, on a near-black ground — with « Fermer » at the top right; closed by
 * that word, by a touch on the ground around the photo, or by Escape. Her thread is not moved by a pixel, and the
 * focus goes back to the photo.
 */
/**
 * `large`: the address of the large photo when `img` draws its small copy: it is what the viewer shows.
 * `id`: a photo she may take out of her thread — « Retirer cette photo » is under it, in a row of its own.
 */
function opens(/** @type {HTMLImageElement} */ img, /** @type {string} */ label, large = "", /** @type {string | null} */ id = null) {
  img.tabIndex = 0;
  img.setAttribute("role", "button");
  img.setAttribute("aria-label", label);
  img.classList.add("opens");
  const open = () => {
    if (document.getElementById("viewer")) return;
    const over = el("div", "viewer"), big = /** @type {HTMLImageElement} */ (el("img")), close = /** @type {HTMLButtonElement} */ (el("button", "viewer-close", W.todoClose));
    over.id = "viewer";
    over.setAttribute("role", "dialog");
    over.setAttribute("aria-modal", "true");
    over.setAttribute("aria-label", label);
    big.alt = label;
    // Never a broken picture: a large one that does not come leaves the small one, and with neither, the dark ground.
    big.onerror = () => { if (big.src === img.src) big.hidden = true; else big.src = img.src; };
    // While the large one arrives: the small one where it already fills the screen, so that nothing grows when it is
    // replaced (an iPhone); else the dark ground (a tablet).
    if (large && (img.naturalWidth >= innerWidth || img.naturalHeight >= innerHeight)) {
      const whole = new Image();
      whole.onload = () => { big.src = large; };
      whole.src = large;
      big.src = img.src;
    } else big.src = large || img.src;
    close.type = "button";
    over.append(big, close);
    const stops = [close];
    // Once: « Fermer » may be touched before the site has answered « Retirer cette photo », whose answer closes it too.
    const shut = () => { if (!over.isConnected) return; over.remove(); document.removeEventListener("keydown", onKey); img.focus({ preventScroll: true }); };
    if (id && !leaving.has(id)) {
      const out = /** @type {HTMLButtonElement} */ (el("button", "viewer-out", W.photoOut));
      out.type = "button";
      // Her touch closes nothing by itself: the photo stays open, its words at work, until the site has answered.
      out.addEventListener("click", (e) => {
        e.stopPropagation();
        if (out.getAttribute("aria-disabled")) return;
        out.setAttribute("aria-disabled", "true"); // not `disabled`: the focus would be lost, and a second touch would reach the ground
        going()?.hold?.(out);
        takeOut(id, "", () => { going()?.release?.(out); shut(); });
      });
      const row = el("div", "viewer-in");
      row.appendChild(big);
      over.classList.add("may-go");
      over.prepend(row);
      over.appendChild(out);
      stops.push(out);
    }
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === "Escape") shut();
      else if (e.key === "Tab") {
        e.preventDefault();
        const at = stops.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
        stops[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
      }
    };
    over.addEventListener("click", (e) => { if (e.target !== big) shut(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(over);
    close.focus({ preventScroll: true });
    report("tap", { tap: "photo.open" });
  };
  img.addEventListener("click", open);
  img.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
}

// --- a photo taken out of her thread, and put back: hidden everywhere, never deleted

/** Her photos on their way out, each with the hour of her touch: pale until a read of her thread shows the quiet line in their place. */
const leaving = /** @type {Map<string, string>} */ (new Map());
const TURN_ENDS_MS = 2000, SITE_BACK_MS = 20000, PAGE_GOES_MS = 500;
/** How far the site's clock is ahead of this phone's, by the last read of her thread: a touch carries the site's hour. */
let clockAhead = 0;
/** Kept on this phone until the site has answered: a page closed while a turn runs does not lose her touch. */
const LEAVING_KEY = "cuisine.leaving";
function keepLeaving() {
  try {
    if (leaving.size) localStorage.setItem(LEAVING_KEY, JSON.stringify([...leaving]));
    else localStorage.removeItem(LEAVING_KEY);
  } catch (_) { /* the page's memory still holds it */ }
}
/**
 * At the first read of a page: what the page before it had not finished. Every one is asked for, drawn here or not —
 * the page holds the last of her messages alone — and the site, which has the hour of each touch, leaves where it is
 * a photo already out, put back since, or in a recipe now.
 */
function takeOutAgain() {
  let left = /** @type {unknown} */ (null);
  try { left = JSON.parse(localStorage.getItem(LEAVING_KEY) || "[]"); } catch (_) { return; }
  if (Array.isArray(left)) for (const one of left) if (Array.isArray(one) && /^[0-9a-f]{32}$/.test(one[0]) && !Number.isNaN(Date.parse(one[1]))) takeOut(one[0], one[1]);
}
/** Photos the site has said, in this page's life, can only be sent again. */
const sendAgain = /** @type {Set<string>} */ (new Set());
function pale(/** @type {string} */ id, /** @type {boolean} */ on) {
  for (const n of thread.querySelectorAll('img[data-photo="' + id + '"]')) n.classList.toggle("leaving", on);
}
/** A drawing that replaced what she had touched leaves the focus nowhere: it goes to what stands in its place, and nothing scrolls. */
function focusOn(/** @type {string} */ find) {
  const there = document.activeElement === document.body ? thread.querySelector(find) : null;
  if (there instanceof HTMLElement) there.focus({ preventScroll: true });
}
/** The site did not do it: she is told, and he is; refused, her thread is read again in its true state. `status` 0: nothing answered. */
function notMoved(/** @type {string} */ tap, /** @type {string} */ id, /** @type {number} */ status) {
  say("tap", status ? W.tapFailed : W.noNetwork);
  if (!status) return;
  report("erreur", { message: "tap " + tap + ": " + status, tap, photo: id, status });
  if (answered(tap, status).refused) load().catch(() => {});
}
/**
 * « Retirer cette photo ». While a turn is running the site says so, and nothing is asked of her: the photo stays pale
 * and her touch is carried out by itself when the turn has ended. Once out, this phone lets go of the copies it was told
 * to keep for a year, the large and the small: each address is asked once more, past the cache, and answers « not found ». A touch that waits — `kept`, its hour, when a page before this one left it — lasts until it is carried out;
 * the photo put back since that hour, or in a recipe now, it is forgotten without a word. `heard`: the site has
 * answered, or cannot be reached — the large photo her touch was made on closes then.
 */
function takeOut(/** @type {string} */ id, kept = "", heard = () => {}) {
  if (leaving.has(id)) { heard(); return; }
  const since = kept || new Date(Date.now() + clockAhead).toISOString();
  let waited = kept !== "";
  leaving.set(id, since);
  keepLeaving();
  pale(id, true);
  const letGo = () => { if (leaving.delete(id)) { keepLeaving(); pale(id, false); } };
  /** Not done: said to her only when she has just touched it. */
  const stay = (/** @type {number} */ status) => { letGo(); if (waited) load().catch(() => {}); else notMoved("photo.out", id, status); };
  const ask = () => {
    if (leaving.get(id) !== since) return; // a read has shown it out meanwhile: nothing more to ask
    api("photo/" + id + "/out", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ since }) }).then((r) => {
      if (r.status === 401) return undefined; // to the code screen (`api`): her touch is kept, and asked again after it
      if (r.ok) {
        heard();
        unsay("tap");
        for (const copy of ["", "/720"]) fetch(base + "photo/" + id + copy, { cache: "reload" }).catch(() => {});
        return load().then(() => { letGo(); focusOn('.gone button[data-photo="' + id + '"]'); }, () => readAgain(0));
      }
      if (waited && !answered("photo.out", r.status).refused) throw new Error("later");
      if (r.status !== 409) { heard(); return stay(r.status); }
      return r.json().then((j) => {
        heard();
        if (j.busy) { waited = true; setTimeout(ask, TURN_ENDS_MS); } else stay(409);
      });
      // Unanswered: no network — or this page being closed, which cuts the request first. A page that goes never reaches
      // the end of this wait, and her touch, still kept, is asked again at the next opening.
    }).catch(() => { heard(); if (waited) setTimeout(ask, SITE_BACK_MS); else setTimeout(() => stay(0), PAGE_GOES_MS); });
  };
  ask();
}
/** The quiet line in the photo's place, and « Remettre » — or, where the site refuses the return, what to do instead. */
function goneLine(/** @type {string} */ id, /** @type {boolean} */ resend) {
  if (leaving.delete(id)) keepLeaving(); // this read shows it out: it is no longer on its way
  const line = el("div", "gone");
  if (resend || sendAgain.has(id)) { line.append(el("span", "", W.photoGone), el("span", "", W.photoAgain)); return line; }
  const back = /** @type {HTMLButtonElement} */ (el("button", "", W.photoBack));
  back.type = "button";
  back.dataset.photo = id;
  back.addEventListener("click", () => {
    back.disabled = true;
    going()?.hold?.(back);
    api("photo/" + id + "/back", { method: "POST" }).then((r) => {
      if (r.status === 409) { 
        sendAgain.add(id); unsay("tap");
        // Her thread may have been drawn again meanwhile: the line that stands now, not the one she touched.
        thread.querySelector('.gone button[data-photo="' + id + '"]')?.parentElement?.replaceWith(goneLine(id, true));
        return undefined;
      }
      if (!r.ok) { back.disabled = false; return notMoved("photo.back", id, r.status); }
      unsay("tap");
      return load().then(() => focusOn('img[data-photo="' + id + '"]'), () => readAgain(0));
    }).catch(() => { back.disabled = false; notMoved("photo.back", id, 0); }).then(() => going()?.release?.(back));
  });
  line.append(el("span", "", W.photoGone), back);
  return line;
}

/** `mayGo`: those of `ids` she may take out — of a message the site holds, and in no recipe. */
function shots(/** @type {string[]} */ ids, /** @type {[number, number][]} */ shapes, /** @type {number} */ unreadable, /** @type {string[]} */ mayGo = []) {
  const count = ids.length + unreadable;
  const box = el("div", count === 1 ? "me shot1" : "me shots");
  ids.forEach((id, i) => {
    const img = /** @type {HTMLImageElement} */ (el("img"));
    const [w, h] = shapes[i] || [4, 3];
    img.alt = W.photo; img.width = w; img.height = h;
    // Asked for only when she comes near it, and decoded off the page's own thread: opening her page
    // asked for every photo of her thread at once (87 of them, 41.5 MB, on the demo). Its place is already kept — the
    // width and height above — so nothing moves when it arrives. The last screen of her thread is asked at once (`draw`).
    img.loading = "lazy"; img.decoding = "async";
    // Its place is kept at its real shape before it loads, held between 4:3 lying and 4:5 standing when it is alone.
    if (count === 1) img.style.aspectRatio = String(Math.min(4 / 3, Math.max(4 / 5, w / h)));
    img.src = base + "photo/" + id + "/720"; // its small copy
    img.dataset.photo = id;
    if (leaving.has(id)) img.classList.add("leaving");
    opens(img, W.photo, base + "photo/" + id, mayGo.includes(id) ? id : null);
    box.appendChild(img);
  });
  for (let i = 0; i < unreadable; i++) box.appendChild(el("span", "frame", W.photo));
  return box;
}

/** The mascot's picture for a place of her page, or nothing: a guest, never read aloud — no picture, no space kept. */
function mascotAt(/** @type {"welcome" | "published"} */ place, /** @type {number} */ size) {
  const src = /** @type {any} */ (W).mascots && /** @type {any} */ (W).mascots[place];
  if (!src) return null;
  const img = /** @type {HTMLImageElement} */ (el("img", "mascot mascot-" + place));
  img.src = src; img.alt = ""; img.width = size; img.height = size;
  img.setAttribute("aria-hidden", "true");
  return img;
}

function bubble(/** @type {Message} */ m) {
  const li = el("li", m.who === "elle" ? "elle" : "chat");
  li.dataset.id = m.id;
  if (m.who === "elle") {
    // Those no recipe holds may be taken out; a site gone back to a version that says nothing of it (`held`) offers none.
    const { held: inRecipe } = m, mayGo = inRecipe ? m.photos.filter((id) => !inRecipe.includes(id)) : [];
    if (m.photos.length + m.unreadable) li.appendChild(shots(m.photos, m.shapes, m.unreadable, mayGo));
    for (const id of m.out || []) li.appendChild(goneLine(id, (m.resend || []).includes(id)));
    if (m.text) li.appendChild(el("p", "me said", m.text));
  } else {
    // A reply is plain text; a blank line in it parts two paragraphs, 18 px apart.
    const said = el("p", "them");
    // A compound word is not broken at its own hyphen: it is kept on
    // one line by a wrapper of its own. The words themselves are untouched — what she reads, copies or hears is the text.
    const lines = m.fixed_id === "welcome.3" ? welcomeFor(tie(m.text), !!Speech, W.welcomeMic, W.welcomeKeys) : m.text;
    for (const para of lines.split(/\n\s*\n/)) {
      const span = el("span", "para"), words = tie(para.trim()); // a line of the chat's: its French spaces tied when drawn
      let at = 0;
      for (const found of words.matchAll(/\p{L}+(?:-\p{L}+)+/gu)) {
        span.append(words.slice(at, found.index), el("span", "nb", found[0]));
        at = /** @type {number} */ (found.index) + found[0].length;
      }
      span.append(words.slice(at));
      said.appendChild(span);
    }
    // « Corriger »'s line says which recipe with no word of ours: her own title, in a small quiet tag above it.
    if (ASKS[m.fixed_id || ""] && corrects[m.id]) said.prepend(aboutChip(corrects[m.id]));
    // The recall is one line, touchable: her touch brings that recipe's latest card to the end.
    if (m.fixed_id === "todo.remind" && recalls[m.id]) recallLine(said, recalls[m.id]);
    /*comptoir*/ if (m.fixed_id === "welcome.1") li.classList.add("bonjour");
    if (m.fixed_id === "welcome.1") { const guest = mascotAt("welcome", 64); if (guest) li.appendChild(guest); }
    li.appendChild(said);
    if (m.retry) {
      const again = /** @type {HTMLButtonElement} */ (el("button", "btn retry", W.retry));
      again.type = "button";
      again.addEventListener("click", () => {
        again.disabled = true;
        going()?.hold?.(again); // the same sign of work as « Publier »
        api("turn/" + m.retry + "/retry", { method: "POST" }).then((r) => { if (!r.ok) throw answered("retry", r.status); return r.json(); })
          // (m7) « Réessayer » that could not leave says so, with the line of any tap that did not work.
          .then((j) => { unsay("tap"); if (j.turn) { current = j.turn; sentAt = Date.now(); } return load(); })
          // …a fault of the site's too; refused, her thread is read again in its true state.
          .catch((e) => { again.disabled = false; say("tap", e && "refused" in e ? W.tapFailed : W.noNetwork); return e && e.refused ? load().catch(() => {}) : undefined; })
          .then(() => going()?.release?.(again));
      });
      li.appendChild(again);
    }
  }
  if (found && found.id === m.id) markFound(li, m, found.marks);
  return li;
}
/** The words a search found, marked in a message as it is drawn: in the chat's, paragraph by paragraph (`bubble`, above). */
function markFound(/** @type {Element} */ li, /** @type {Message} */ m, /** @type {[number, number][]} */ marks) {
  const said = li.querySelector(".me.said");
  if (said) markIn(said, marks);
  else inParagraphs(m.text, marks).forEach((of, i) => { const para = li.querySelectorAll(".them > .para")[i]; if (para) markIn(para, of); });
}

// --- the cards (design/conversation.md §10; design/look.md): a card sits under the reply of the turn that made it

const day = (/** @type {string} */ iso) => firstDay(new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(new Date(iso)));
/** « Pour {n} personnes » wraps a figure or a range; « 1 » alone has its own line. As on the site. */
const servesLine = (/** @type {string} */ t) => (t.trim() === "1" ? W.servesOne : /^[0-9]+(?:\s*(?:à|-|–)\s*[0-9]+)?$/.test(t.trim()) ? W.serves.replace("{n}", t.trim()) : t);
/** A fixed line whose first words, up to its colon, are set in ink: « Brouillon : pas encore publiée. » */
function stateLine(/** @type {string} */ words) {
  const p = el("p", "rc-state"), at = words.indexOf(" : ");
  if (at < 0) { p.textContent = words; return p; }
  p.append(el("b", "", words.slice(0, at + 2)), words.slice(at + 2));
  return p;
}
const part = (/** @type {string} */ cls = "rc") => el("div", cls);
/** Words kept in the page — for a screen reader, or a copy — and not drawn: the layout says them another way. */
const unseen = (/** @type {string} */ words) => el("span", "unseen", words);
/**
 * On the site or not, said at the top of its card too, beside « Voici la recette »: the first words of the card's own
 * state line (« Brouillon », « Sur ton site »), since a long card's state line is a screen lower. A screen reader
 * hears the full line only, once.
 */
function stateTag(/** @type {Card} */ c) {
  if (c.line === "aside") {
    // Set aside before it was ever on her site: neither « Ancienne » nor « Retirée de ton site » is true of it.
    const aside = el("span", "rc-tag old", W.cardAside);
    aside.setAttribute("aria-hidden", "true"); // heard: the line under it
    return aside;
  }
  // A card a newer one has replaced: « Ancienne » — wherever its recipe stands, this card is neither.
  if (c.state === "remplacée" || c.line === "replaced") {
    const old = el("span", "rc-tag old", W.cardOld);
    old.setAttribute("aria-hidden", "true"); // heard: the line under it, « Remplacée par une fiche plus récente. »
    return old;
  }
  if (c.line === "withdrawn") {
    // Its recipe withdrawn since: not a « Brouillon » — the words of its own line, less the full stop a tag never has.
    const gone = el("span", "rc-tag old", W.withdrawn.replace(/\.$/, ""));
    gone.setAttribute("aria-hidden", "true"); // heard: the line under it
    return gone;
  }
  const live = c.line === "published", changed = c.line === "pending";
  // Short strings of their own (A.2 `card.live`, `card.draft`, v2.68) — never a sentence cut at its colon.
  // A third: a recipe that IS on her site with a change waiting is not a « Brouillon » — it says what to do with the card.
  const tag = el("span", live ? "rc-tag live" : changed ? "rc-tag changed" : "rc-tag", live ? W.cardLive : changed ? W.cardChanged : W.cardDraft);
  tag.setAttribute("aria-hidden", "true");
  return tag;
}
/** The categories the look gives a colour of their own, as on the site. */
const TINTED = /** @type {Record<string, string>} */ ({ plats: " plats", desserts: " desserts", soupes: " soupes", "entrées": " entrees" });
/** A line above the buttons begins with the recipe's title, in ink: on a long card the title is a screen
 * higher. The words are cut at their « {titre} », never at a colon — a title may hold one.
 */
function titled(/** @type {HTMLElement} */ line, /** @type {string} */ words, /** @type {string} */ title) {
  const [before, after = ""] = words.split("{titre}");
  line.append(before, el("b", "", typo(title)), after);
  return line;
}
/** The foot of a draft — « {titre} : pas encore publiée. » */
function draftLine(/** @type {string} */ title) {
  // Drawn: A.2 `state.draft.foot`; heard: `state.draft`, the card itself being named by its title.
  const p = el("p", "rc-state draft"), rest = titled(el("span", "rest"), W.draftFoot, title);
  rest.setAttribute("aria-hidden", "true");
  p.append(unseen(W.draft), rest);
  return p;
}

/** An ingredient as the site sets it (readers.ts, `ingredientLine`): its figure, and its unit when it is a measure, in semibold. */
const FIGURE = "(?:[0-9]+(?:[.,/][0-9]+)?(?:\\s?[½¼¾])?|[½¼¾])";
const QUANTITY = new RegExp("^(" + FIGURE + "(?:\\s*(?:à|-|–)\\s*" + FIGURE + ")?(?:\\s?(?:kg|g|mg|l|dl|cl|ml)(?![\\p{L}]))?)(?=\\s|$)", "u");
function ingredientRow(/** @type {string} */ words) {
  const row = el("li"), found = QUANTITY.exec(words);
  if (found) row.append(el("b", "", found[1]), words.slice(found[1].length));
  else row.textContent = words;
  return row;
}

/**
 * A recipe's photos on her card: the site's own frame — one alone, or swiped with their dots. Under it,
 * the tag of a photographed page only, where it says how the photo was read; a dish needs no word. Among several, the
 * tag's line keeps its place when a dish is in view, so that a swipe moves nothing under it.
 */
function cardPhotos(/** @type {Card} */ c) {
  const page = (/** @type {Card['photos'][number]} */ ph) => ph.kind === "recette papier";
  const frame = el("div", "photos"), strip = el("div", "strip"), tag = c.photos.some(page) ? el("div", "rc-paper") : null;
  if (tag) tag.appendChild(el("p", "rc-note", W.photoPaper));
  // Whatever else is written on that page goes on her site with it: said before « Publier », not after.
  if (tag && c.line !== "published") tag.appendChild(el("p", "rc-public", W.photoPublic));
  const [first] = c.photos;
  frame.style.setProperty("--shape", String(Math.min(4 / 3, Math.max(4 / 5, first.width / first.height))));
  const inView = (/** @type {Card['photos'][number]} */ ph) => { if (tag) tag.style.visibility = page(ph) ? "" : "hidden"; };
  for (const ph of c.photos) {
    const img = /** @type {HTMLImageElement} */ (el("img", page(ph) ? "paper" : ""));
    img.alt = ""; img.width = ph.width; img.height = ph.height;
    img.loading = "lazy"; img.decoding = "async"; // as her thread's photos: asked for when she comes near, its place kept
    img.src = base + "photo/" + ph.id;
    opens(img, page(ph) ? W.photoPaper : W.photoDish); // what a screen reader hears
    strip.appendChild(img);
  }
  frame.appendChild(strip);
  inView(first);
  if (c.photos.length > 1) {
    const dots = el("div", "dots");
    dots.setAttribute("aria-hidden", "true");
    c.photos.forEach((_, i) => dots.appendChild(el("i", i === 0 ? "on" : "")));
    frame.appendChild(dots);
    strip.addEventListener("scroll", () => {
      const n = Math.round(strip.scrollLeft / strip.clientWidth);
      Array.from(dots.children).forEach((d, i) => { d.className = i === n ? "on" : ""; });
      if (c.photos[n]) inView(c.photos[n]);
    }, { passive: true });
  }
  return { frame, tag };
}

/** One button of a card: her tap is one request; a button already used answers « again », and `state.done` shows. */
/**
 * A line above the box never covers the button it speaks of: once the line has grown the box, the thread moves
 * just as far as it takes for that button to stand whole 40 px above the box — and no further.
 */
function clearOf(/** @type {HTMLElement} */ button) {
  window.requestAnimationFrame(() => {
    // The one inset of every landing: the fade's 32 px and 12 more.
    const over = () => button.getBoundingClientRect().bottom - (scroller.getBoundingClientRect().bottom - 44);
    if (over() <= 0) return;
    // Twice, as `landByFoot`: « Aller en bas » may leave as she comes nearer the end, or come, and its strip changes the
    // view's height — measured once, the button stood 98 px above the foot. The second move never brings the strip back.
    for (let pass = 0; pass < 2; pass++) { scroller.scrollTop += over(); nearEnd(); }
  });
}

/** A recipe's words as they are drawn: the typographic apostrophe between two letters; the stored text is untouched. */
const typo = (/** @type {string} */ words) => words.replace(/(\p{L})'(?=\p{L})/gu, "$1’");

/**
 * A card's quiet line is touchable, and a touch does what « Parler » does: it starts listening — or puts
 * her in the box where there is no microphone — with the microphone's small glyph at its left so that it says so. Not
 * a second way to speak: the same one, started from the question.
 */
function gapLine(/** @type {string} */ words, /** @type {Card | null} */ doubt = null) {
  const b = /** @type {HTMLButtonElement} */ (el("button", "rc-gap"));
  b.type = "button";
  // The mark is drawn by the same test as « Parler »: where no microphone is drawn — every iPhone and
  // iPad — the line carries none, and its touch still takes her to her box.
  const glyph = Speech ? mic.querySelector("svg") : null;
  if (glyph) { const small = /** @type {SVGElement} */ (glyph.cloneNode(true)); small.setAttribute("aria-hidden", "true"); small.classList.add("rc-gap-mic"); b.appendChild(small); }
  b.appendChild(el("span", "", words));
  b.addEventListener("click", () => {
    report("tap", { tap: "gap" });
    if (doubt) { askFigure(doubt); return; } // the same question, and the ingredient marked
    if (Speech && !mic.hidden) { if (!listening) startListening(); }
    else text.focus();
  });
  return b;
}

/** Which recipe a line is about: her own title in a small chip — and, while the line still waits for
 * her, held above her box, a cross at its right end that takes the touch back. Its spoken label
 * is the word that already closes her list. Her view, her typed words and the keyboard stay as they are. `see`: the name is a recipe's, and touched it brings that recipe's card back; a wish's is plain text.
 */
function aboutChip(/** @type {{ title: string, card: string }} */ about, open = false, see = false) {
  const chip = el("span", "about", open ? "" : typo(about.title));
  if (!open) return chip;
  const name = el("span", "", typo(about.title)); // its own element: cut to one line where the box has no more room, whole in the page
  chip.appendChild(see ? seeCard(name, about.card) : name);
  const cross = /** @type {HTMLButtonElement} */ (el("button", "about-x"));
  cross.type = "button";
  cross.setAttribute("aria-label", W.todoClose);
  cross.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  cross.addEventListener("pointerdown", (e) => e.preventDefault()); // the box keeps its focus: the keyboard is left as it is
  cross.addEventListener("click", () => {
    cross.disabled = true;
    arrivalOver();
    // Its touch is not saved, or not yet: it goes at once, and what the site may still hold is taken back — now, or before her next message.
    if (early && unsaved(early)) {
      unasked(waitingCards());
      unsay("tap");
      return;
    }
    // After the touch that wrote the line, if the site has not answered it yet: a line not written cannot be taken back.
    touching.then(() => api("card/" + about.card + "/uncorrect", { method: "POST" })).then((r) => {
      if (!r.ok) { cross.disabled = false; say("tap", W.tapFailed); report("erreur", { message: "tap uncorrect: " + r.status, tap: "uncorrect", card: about.card, status: r.status }); return null; }
      unsay("tap");
      // What is held above her box goes; her view stays where it is.
      early = nothingAsked(true);
      return load();
    }).catch(() => { cross.disabled = false; say("tap", W.tapFailed); });
  });
  chip.classList.add("open");
  chip.appendChild(cross);
  return chip;
}
/** The recipe's name above her box, touched: its card by its top, wherever she is in her thread. What she typed, her photos, the cursor and the keyboard stay. */
function seeCard(/** @type {Element} */ name, /** @type {string} */ card) {
  const b = /** @type {HTMLButtonElement} */ (el("button", "about-see"));
  b.type = "button";
  // Heard « <name> : Voir la recette »: the words she sees first (WCAG 2.5.3), the rest unseen, no spoken label over them.
  b.append(name, el("span", "unseen", " : " + W.recipeSee));
  b.addEventListener("pointerdown", (e) => e.preventDefault()); // as the cross: the box keeps its focus
  let failed = false;
  b.addEventListener("click", () => {
    const mark = touches; // read, never counted: this touch asks nothing of the site, and what waits for an answer still has its own
    if (!cardRow(card)) going()?.hold?.(b); // older than the page holds: her thread is read from there first
    report("tap", { tap: "recipe.see", card });
    bring(card, (row) => { if (mark !== touches) return; todoBox.open = false; showEnd = false; landByTop(row); })
      .then(() => { if (failed) { failed = false; unsay("tap"); } }, () => { failed = true; say("tap", W.tapFailed); })
      .then(() => going()?.release?.(b));
  });
  return b;
}

/** The lines of the chat's that wait for her about one recipe — « Corriger »'s, « Poser une question »'s, and the labels of a touch on
 * « À compléter » — and the part of the card each is about. While one waits it is held above her box with that recipe's
 * name, never in the thread, wherever she is and after a reload; at her next message it takes its place in the thread.
 */
const ASKS = /** @type {Record<string, string[] | undefined>} */ ({ "correct.ask": [], "wish.fix": [], "question.ask": [], "ask.ready": [], "ask.changed": [], "ask.figure": ["unsure"], "ask.step": ["unsure"], "gap.unsure": ["unsure"], "ask.both": ["ingredients", "steps"], "gap.ingredients": ["ingredients"], "gap.steps": ["steps"] });
/** @typedef {{ fixed_id: string, text: string, about: { title: string, card: string }, answered?: boolean, saving?: Saving, before?: string[] }} Asked */
/**
 * The label of her last touch, drawn in the touch itself: it stands for whatever waited before it until a read of
 * her thread BEGUN AFTER the site's answer says the same — so no read in between brings an older one back.
 */
let early = /** @type {Asked | null} */ (null);
/** …and nothing at all, held the same way: her touch took back what waited. */
const nothingAsked = (answered = false) => /** @type {Asked} */ ({ fixed_id: "", text: "", about: { title: "", card: "" }, answered });
/** Not known to the site yet: on its way, or its touch failed. */
const unsaved = (/** @type {Asked | null} */ a) => !!a && !!a.saving && !a.saving.saved;
/**
 * The label of a touch the site does not have yet, as her draft keeps it: a page closed on her words brings
 * them back under what they answer, never under the question before it. Its touch is done again before they leave.
 */
const unsavedLabel = () => (early && unsaved(early) ? JSON.stringify({ fixed_id: early.fixed_id, text: early.text, about: early.about, before: early.before, saving: early.saving }) : "");
/** The label as the draft in the page's store holds it. */
let draftLabel = "";
/** The cards whose line may still wait on the site when her next touch is drawn: what a cross on that touch has to take back too. */
function waitingCards() {
  const a = asking();
  return unsaved(early) ? [...(early?.before || []), ...(early?.about.card ? [early.about.card] : [])] : a && a.about.card ? [a.about.card] : [];
}
const takeBacks = (/** @type {string[]} */ on) => on.map((card) => ({ path: "card/" + card + "/uncorrect" }));
/** Nothing is asked of her any more: what waits on these cards is taken back — now, or before her next message. */
function unasked(/** @type {string[]} */ on) {
  const none = nothingAsked(), saving = /** @type {Saving} */ ({ posts: takeBacks(on) });
  none.before = on;
  none.saving = saving;
  touches += 1;
  askNow(none);
  touching = inTurn().then(() => save(saving)).then(() => { none.answered = true; return load(); }).catch(() => {});
}
/** A touch the site refuses does what its cross does when words of hers stand in the box: they are about what
 * she touched, never about the question before it. With the box empty, that question stands again.
 */
function touchRefused(/** @type {Asked | null} */ label) {
  if (!label || early !== label) return;
  if (blank(text.value) && !picked.length) early = null;
  else { unasked((label.before || []).filter(Boolean)); say("tap", W.tapFailed); }
}
/** What she touched, done on the site; a refusal is said to be one. */
function save(/** @type {Saving} */ saving) {
  return saving.posts.reduce((done, p) => done.then(() => api(p.path, p.body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p.body) } : { method: "POST" })).then((r) => {
    if (!r.ok) throw Object.assign(answered("touch", r.status), { touch: true });
    return r.json().then((j) => { if (j.tapped === "again" && p.path.endsWith("/correct")) throw Object.assign(answered("touch", 409), { touch: true }); });
  }), Promise.resolve()).then(() => { saving.saved = true; });
}
/** A touch never passes a message she sent before it: that one is about what waited then. One that cannot leave holds the touch back too. @returns {Promise<void>} */
function afterHers(/** @type {Unsent[]} */ ahead) {
  if (!ahead.some((u) => queue.includes(u))) return Promise.resolve();
  if (sendFailed) return Promise.reject(new Error("a message of hers waits"));
  return new Promise((r) => { setTimeout(r, 60); }).then(() => afterHers(ahead));
}
/** Her touch's turn: after the touches and the messages before it. */
const inTurn = () => { const ahead = [...queue]; return touching.then(() => afterHers(ahead)); };
/** Where her own last message stands in the thread: a line after it still waits for her. */
const lastHers = () => messages.map((m) => m.who).lastIndexOf("elle");
/** What waits for her now, or null. Nothing stored: read from her thread, so a reload holds it still. @returns {Asked | null} */
function asking() {
  if (early) return early.fixed_id ? early : null;
  if (queue.length || landed.length) return null;
  for (let i = messages.length - 1, hers = lastHers(); i > hers; i--) {
    const m = messages[i], id = m.fixed_id || "";
    if (ASKS[id] && corrects[m.id] && !corrects[m.id].past) return { fixed_id: id, text: m.text, about: { title: corrects[m.id].title, card: corrects[m.id].card } }; // as her touch's own label has it: the same one is not drawn again
  }
  return null;
}
/** Which recipe the card a question names is of: told with the question's line where that card stands above what the page holds. */
const recipeOf = (/** @type {string} */ card) => (cards.find((c) => c.id === card) || Object.values(corrects).find((c) => c.card === card))?.recipe;
/** What the waiting question marks on this card. */
const askedOn = (/** @type {Card} */ c) => { const a = asking(); return a && a.about.card === c.id ? ASKS[a.fixed_id] || [] : []; };
/** « Elle est prête » is held above her box for this card: its own quiet question is not drawn beside it — one question, in one place. */
const readyOn = (/** @type {Card} */ c) => { const a = asking(); return !!a && a.fixed_id === "ask.ready" && a.about.card === c.id; };
const askBox = el("div", "asking"), askChip = el("div", "asking-about"), askWords = el("p", "asking-words");
askBox.hidden = true;
askWords.setAttribute("role", "status");
askBox.append(askChip, askWords);
note.after(askBox); // under a notice of the box, above everything else of it
let askDrawn = "";
function drawAsking() {
  if (unsavedLabel() !== draftLabel) keepDraft();
  const a = asking(), now = a ? JSON.stringify([a.about, a.text]) : "";
  if (now === askDrawn) return; // the same label confirmed: nothing under her finger is drawn again
  askDrawn = now;
  askBox.hidden = !a;
  askChip.replaceChildren(...(a ? [aboutChip(a.about, !!a.about.card, a.fixed_id !== "wish.fix")] : [])); // no card yet, nothing to take back
  askWords.textContent = a ? tie(a.text) : "";
  showQuiet();
  oneAtATime();
}
/** Her touch's own label, at once: above her box, and marked on its card; the marks of the one before go. */
function askNow(/** @type {Asked | null} */ next) {
  const was = asking(), place = readingAt();
  arrivalOver();
  early = next;
  drawAsking();
  hint();
  // (« Elle est prête » redraws its card when it comes, never when it goes: it goes in the touch on « Publier », under her finger. The next read draws the rest.)
  for (const id of new Set([was, next].map((a) => (a && ((ASKS[a.fixed_id] || []).length || (a === next && a.fixed_id === "ask.ready")) ? a.about.card : "")))) {
    const c = id && cards.find((x) => x.id === id), row = id ? cardRow(id) : null;
    if (c && row) row.replaceWith(cardOf(c));
  }
  const again = place ? heldAfter(place) : null; // a card above her view that changes height moves nothing in her view
  if (again) scroller.scrollTop += again.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - again.offset;
}
/** « À compléter », on the highlighter's yellow, where a part that is asked for is empty. */
function lackLine() {
  const line = el("p", "rc-lack");
  line.appendChild(el("mark", "doubt", W.todo.split(" · ")[0]));
  return line;
}

/** A card shown by its foot, its buttons clear of the fade: the one inset of every landing, by measure. */
function landByFoot(/** @type {Element} */ shown) {
  shown.scrollIntoView({ block: "end" });
  // Twice: « Aller en bas » shows once she is far from the end, and its strip takes its height from the view —
  // measured before it, the buttons' lower half was left in the fade.
  for (let pass = 0; pass < 2; pass++) {
    nearEnd();
    scroller.scrollTop += shown.getBoundingClientRect().bottom - (scroller.getBoundingClientRect().bottom - 44);
  }
  /*comptoir*/ const main = shown.querySelector(".rc-acts .btn.main"), over = main ? scroller.getBoundingClientRect().top + 8 - main.getBoundingClientRect().top : 0;
  /*comptoir*/ if (over > 0) scroller.scrollTop -= over; // 95 px of thread at 320 px, in the largest letters: « touche « Publier » », and its top was behind the bar
  nearEnd();
  held = scroller.scrollTop; // a reply about something else that lands meanwhile does not carry her away
}
/** A wish's card, by its foot: her three touches, clear of the fade like any card's. Where its top is then
 * under the bar — her keyboard up, a small phone — it comes down as far as those touches stay whole above her box, to the
 * first of its lines that fits whole; the line before that one is fully under the bar, never half of it.
 */
function landWish(/** @type {HTMLElement} */ li) {
  const acts = /** @type {HTMLElement} */ (li.querySelector(".rc-acts"));
  landByFoot(acts);
  const view = scroller.getBoundingClientRect(), room = Math.max(0, view.bottom - 6 - acts.getBoundingClientRect().bottom);
  let over = -Infinity; // the foot of the line before
  for (const n of li.querySelectorAll(".rc-kicker, .w-wish, .rc-acts > .btn.main")) {
    const words = document.createRange();
    words.selectNodeContents(n);
    for (const r of n.matches(".btn") ? [n.getBoundingClientRect()] : words.getClientRects()) {
      if (r.top < over - r.height / 2) continue; // the same line, in two pieces
      const lacks = view.top + Math.max(0, Math.min(4, r.top - over)) - r.top;
      if (lacks <= room) {
        if (lacks > 0 || over > view.top) scroller.scrollTop -= lacks;
        held = scroller.scrollTop;
        return;
      }
      over = r.bottom;
    }
  }
}
/** A card shown by its top, 12 px under the bar — then down only as far as needed to show the marked part
 * whole, or its first rows when it is taller than the view. The view stays there while she does not move it.
 */
function landByTop(/** @type {Element} */ shown) {
  for (let pass = 0; pass < 2; pass++) {
    const view = scroller.getBoundingClientRect();
    scroller.scrollTop += shown.getBoundingClientRect().top - view.top - 12;
    const marked = shown.querySelectorAll(".asked");
    if (marked.length) {
      const top = marked[0].getBoundingClientRect().top - view.top - 12, over = marked[marked.length - 1].getBoundingClientRect().bottom - (view.bottom - 44);
      if (over > 0) scroller.scrollTop += Math.max(0, Math.min(over, top));
    }
    held = null;
    nearEnd();
  }
  held = scroller.scrollTop;
}
/** The pressed ground kept while a control waits for the site, and the one sign of waiting after it: the touches' script, where it is there. */
const going = () => /** @type {{ hold?: (n: Element) => void, release?: (n: Element) => void } | undefined} */ (/** @type {any} */ (window).going);
const cardRow = (/** @type {string} */ id) => thread.querySelector('li[data-card="' + id + '"]');
/** THE ONE WAY to anything of her thread that may be older than what the page holds — a message, a card or
 * a look: its row is there and `land` places her on it; or her thread is read from a little before it, and then it is.
 * Still not there, nothing moves. `anew`: read in any case — the site has just written something.
 */
function bring(/** @type {string | null} */ id, /** @type {(row: Element) => void} */ land, anew = false) {
  if (found && land !== landFound) search.end(); // something else takes her there: what she had found is let go
  const row = () => (id ? thread.querySelector(["id", "card", "look"].map((of) => "li[data-" + of + '="' + id + '"]').join(", ")) : null);
  const here = anew ? null : row();
  if (here) { land(here); return Promise.resolve(); }
  return load(id ? { around: id } : {}).then(() => { const now = row(); if (now) land(now); });
}

// --- a message or a card that a search has found (part D; the screen is ./find.mjs)

/** What is shown of a search, until it ends: a new message never pulls her away from it. A card has no marks. */
let found = /** @type {{ id: string, marks: [number, number][] } | null} */ (null);
/** The landing of the last row she touched: an older one places nothing. */
let landFound = /** @type {((row: Element) => void) | null} */ (null);
/** `here`: called once it is in the page, before the view is placed — the cover leaves, the bar changes. Answers whether it is there. */
function showFound(/** @type {string} */ id, /** @type {[number, number][]} */ marks, /** @type {() => void} */ here) {
  const land = landFound = (/** @type {Element} */ row) => {
    if (land !== landFound) return;
    unfound();
    found = { id, marks };
    const m = messages.find((x) => x.id === id);
    if (m) markFound(row, m, marks);
    here();
    endWords(W.find["find.end"]);
    nearEnd();
    if (!row.querySelector("mark.found")) { landByTop(row); return; }
    // The first word found a third of the way down her view, even in a very long message.
    const place = () => {
      const first = thread.querySelector("mark.found");
      if (!first) return;
      held = null;
      scroller.scrollTop += first.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientHeight / 3;
      nearEnd();
      held = scroller.scrollTop;
    };
    place();
    asViewGrows(() => { if (land === landFound && holding()) place(); }); // her own scroll is never undone
  };
  return bring(id, land).then(() => land !== landFound || found?.id === id);
}
/** Nothing found is shown any more: the marks go, the button takes its word and its look back. The view stays. */
function unfound() {
  if (!found) return;
  found = null;
  unmark(thread);
  endWords(W.end);
  nearEnd();
}
function endWords(/** @type {string} */ words) {
  toEnd.classList.toggle("found", !!found);
  toEnd.setAttribute("aria-label", words);
  /** @type {Element} */ (toEnd.querySelector("span")).textContent = words;
}
/**
 * The keyboard slides away after the touch that places her, in one step or in several, told of or not: for a moment, each
 * new height of her view is answered. (In the next frame: what changes a height inside the observer is an error of the page's.)
 */
function asViewGrows(/** @type {() => void} */ then) {
  if (!window.ResizeObserver) return;
  const watch = new ResizeObserver(() => { window.requestAnimationFrame(then); });
  watch.observe(scroller);
  setTimeout(() => watch.disconnect(), 1500);
}
/** Where she was reading before the search, put back: the line she read, where it stood — brought again when the page has been loaded since. */
function backWhereSheRead(/** @type {import("./find.mjs").Place} */ from) {
  const onto = (/** @type {Element} */ row, /** @type {number} */ offset) => {
    scroller.scrollTop += row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset;
    held = from.held ? scroller.scrollTop : null;
    nearEnd();
    asViewGrows(nearEnd); // whether she is at the end is known once her view has its height back
  };
  const again = heldAfter(from.anchors), first = from.anchors[0], mark = touches;
  if (again) onto(again.el, again.offset);
  else if (!first || from.end) toTheEnd();
  // It may come late: a message she has sent meanwhile, a touch of hers or a line she has found since keeps her.
  else bring((/[0-9a-f]{32}/.exec(first.find) || [null])[0], (row) => { if (mark === touches && !found) onto(row, first.offset); }).catch(() => {});
}
function toTheEnd() { scroller.scrollTop = scroller.scrollHeight; nearEnd(); }

/** The recall's sentence as a touch: it shows that recipe's latest card at the thread's end, buttons live — what a line of « À compléter » does. */
function recallLine(/** @type {HTMLElement} */ said, /** @type {string} */ recipe) {
  said.classList.add("recall");
  said.setAttribute("role", "button");
  said.tabIndex = 0;
  let busy = false;
  const show = () => {
    if (busy) return;
    busy = true;
    const posted = inTurn().then(() => api("todo/" + recipe, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ field: null }) }));
    touching = posted.catch(() => {});
    posted.then((r) => {
      busy = false;
      // Nothing to show — the recipe was published or withdrawn since this page drew the line: her
      // thread is read again, where the line is plain words; nothing failed, nothing is said.
      if (r.status === 404) return load();
      if (!r.ok) { say("tap", W.tapFailed); report("erreur", { message: "tap recall: " + r.status, tap: "recall", recipe, status: r.status }); return null; }
      unsay("tap");
      return r.json().then((j) => { early = null; showEnd = true; return bring(j.card, landByFoot, true); });
    }).catch(() => { busy = false; say("tap", W.tapFailed); });
  };
  said.addEventListener("click", show);
  said.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
}

/** `c`: a recipe's card, or a wish's, which has no recipe; `ask`: what its « Corriger » says above her box. */
function tapButton(/** @type {{ id: string, title: string, recipe: string }} */ c, /** @type {string} */ action, /** @type {string} */ words, strong = false, ask = { fixed_id: "correct.ask", text: W.correctAsk }) {
  const b = /** @type {HTMLButtonElement} */ (el("button", strong ? "btn main" : "btn", words));
  b.type = "button";
  b.addEventListener("click", () => {
    b.disabled = true;
    arrivalOver();
    // « Corriger », in the touch itself — a phone refuses a keyboard asked for later: the box takes
    // the focus, and the recipe's name and the line stand above it at once; the card she corrects stays where it is.
    // « Publier »: whatever label of THAT recipe is above her box goes in the touch too, « Corriger »'s included; another recipe's stays.
    // A wish's yes and no do so for the label of that wish.
    const waits = asking(), done = !!waits && (action === "publish" ? recipeOf(waits.about.card) === c.recipe : (action === "note" || action === "nothanks") && waits.about.card === c.id);
    const mine = /** @type {Asked | null} */ (action === "correct" ? { ...ask, about: { title: c.title, card: c.id } } : done ? nothingAsked() : null);
    if (action === "correct") text.focus({ preventScroll: true });
    if (mine && action === "correct") { mine.before = waitingCards(); mine.saving = { posts: [{ path: "card/" + c.id + "/correct" }] }; }
    const label = early;
    if (mine) {
      touches += 1;
      askNow(mine);
      held = scroller.scrollTop;
    }
    // « Corriger » not saved: its label stays, and its save is done again before her message; « Publier » refused, its own comes back —
    // from her thread, or, never saved there, the one she had: her next words are still about that recipe.
    const lost = (/** @type {boolean} */ gone) => { if (mine && early === mine && (gone || !mine.saving)) { early = !gone && !mine.saving && unsaved(label) ? label : null; draw(); } };
    const told = (words = W.tapFailed) => { if (!mine || !mine.saving || early === mine) say("tap", words); }; // …and once she has written, there is nothing to touch again
    going()?.hold?.(b);
    const posted = (mine ? inTurn() : Promise.resolve()).then(() => api("card/" + c.id + "/" + action, { method: "POST" })).then((r) => (!r.ok || !mine || !mine.saving ? r
      : r.clone().json().then((j) => { if (mine.saving && j.tapped !== "again") mine.saving.saved = true; return r; }))); // known to be saved before her message is let go
    if (mine) touching = posted.catch(() => {});
    posted.then((r) => {
      going()?.release?.(b);
      // A tap the site could not carry out (a fault of the site's own): the button is hers to touch again, and the
      // fault is recorded — never a button left dead, never a tap taken for done. She is told in one line above the box — true, asking one thing, blaming nothing; the card stays as it was.
      if (!r.ok) {
        told(); if (r.status === 404 && mine && mine.saving) { touchRefused(mine); draw(); } else lost(r.status === 404); b.disabled = false; clearOf(b); report("erreur", { message: "tap " + action + ": " + r.status, tap: action, card: c.id, status: r.status });
        // A tap the site refuses: the card is drawn again in its true state — never a button of a card that is no longer that.
        if (r.status === 404) return load().catch(() => {});
        return null;
      }
      unsay("tap");
      return r.json().then((j) => {
        tappedAgain = j.tapped === "again" ? c.id : "";
        if (action === "publish" && j.tapped === "done") { publishedNow = c.id; publishedOver = (cards[cards.length - 1] || c).id; }
        if (action === "restore" && j.tapped === "done") publishedNow = c.id; // her site is what to look at now
        if (mine) { mine.answered = true; b.disabled = false; }
        return load();
      });
    // (m7) No connection at a tap: nothing is kept to send later, so nothing is promised — the same line as for any tap that did not work.
    // For a touch whose whole effect is on the site, the line says why.
    }).catch(() => { going()?.release?.(b); told(action === "correct" ? W.tapFailed : W.noNetwork); if (mine && !mine.answered) lost(false); b.disabled = false; });
  });
  return b;
}

/** A doubtful figure answered from the card: what a touch on this recipe's line of « À compléter » does —
 * the same label, the same road — but she is already there, so nothing moves, and the keyboard comes in the touch.
 * Touched again, it only puts her back in the box.
 */
function askFigure(/** @type {Card} */ c) {
  text.focus({ preventScroll: true });
  const line = onList.find((t) => t.recipe_id === c.recipe && t.missing.includes("unsure")), waits = asking();
  if (!line || (waits && waits.fixed_id === line.ask.fixed_id && waits.about.card === c.id)) return;
  const label = /** @type {Asked} */ ({ ...line.ask, about: { title: line.title, card: c.id }, before: waitingCards(), saving: { posts: [{ path: "todo/" + c.recipe, body: { field: "unsure" } }] } });
  touches += 1;
  askNow(label);
  held = scroller.scrollTop;
  const posted = inTurn().then(() => api("todo/" + c.recipe, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ field: "unsure" }) }));
  touching = posted.catch(() => {});
  posted.then((r) => {
    // Off her list since this page drew it: her thread is read again, in its true state.
    if (r.status === 404) { touchRefused(label); return load(); }
    if (!r.ok) { report("erreur", { message: "tap doubt: " + r.status, tap: "todo", recipe: c.recipe, status: r.status }); if (early === label) say("tap", W.tapFailed); return undefined; }
    unsay("tap");
    if (label.saving) label.saving.saved = true;
    label.answered = true;
    return load();
  }).catch(() => { if (early === label && !label.answered) say("tap", W.tapFailed); }); // the label stays: her words leave once it is saved
}
/** `words`: a step's, where it may be minutes or degrees. */
function doubtButton(/** @type {Card} */ c, words = c.doubt && c.doubt.of ? W.doubtSay.replace("{de nom}", () => /** @type {any} */ (c.doubt).of) : W.doubtAny) {
  const b = /** @type {HTMLButtonElement} */ (el("button", "btn doubt-say", typo(tie(words))));
  b.type = "button";
  b.addEventListener("click", () => askFigure(c));
  return b;
}
/** Above the button that publishes: a memory of hers is in this recipe, and her site does not show it yet. */
const exposed = (/** @type {Card} */ c) => (c.exposes ? [el("p", "m-public", typo(tie(W.memoryPublic)))] : []);
/** How many memories this dish has: a quiet link at the card's foot, to its heading on her page. */
function memoriesLink(/** @type {Card} */ c) {
  const line = el("p", "m-of"), a = /** @type {HTMLAnchorElement} */ (el("a", "", c.memories === 1 ? W.memory : W.memories.replace("{n}", String(c.memories))));
  a.href = "souvenirs#r-" + c.recipe;
  line.appendChild(a);
  return line;
}
/** « La retirer de ton site », set apart under her published card: its touch takes nothing off, it brings the card that asks. */
function takeOff(/** @type {Card} */ c) {
  const line = el("div", "takeoff"), b = /** @type {HTMLButtonElement} */ (el("button", "", W.takeoff));
  b.type = "button";
  b.addEventListener("click", () => {
    b.disabled = true;
    going()?.hold?.(b);
    const mark = ++touches, rest = () => { b.disabled = false; going()?.release?.(b); };
    api("card/" + c.id + "/takeoff", { method: "POST" }).then((r) => {
      rest();
      if (!r.ok) {
        // Withdrawn since this page drew it: her thread is read again, and nothing failed.
        if (r.status !== 404) { say("tap", W.tapFailed); report("erreur", { message: "tap takeoff: " + r.status, tap: "takeoff", card: c.id, status: r.status }); return undefined; }
        return load();
      }
      unsay("tap");
      return r.json().then((j) => bring(j.card, (row) => { if (mark === touches) landByFoot(row); }, true));
    }).catch(() => { rest(); say("tap", W.noNetwork); });
  });
  line.appendChild(b);
  return line;
}
/** « Voir sur ton site », on a card just published or put back: the one dark button is what to touch now; outlined at a later opening. */
function seeLink(/** @type {Card} */ c) {
  const see = /** @type {HTMLAnchorElement} */ (el("a", c.id === publishedNow ? "btn main" : "btn", W.see));
  see.href = "/recette/" + encodeURIComponent(c.slug || "");
  see.addEventListener("click", () => report("tap", { tap: "see", card: c.id, recipe: c.recipe, version: c.version }));
  return see;
}

function cardOf(/** @type {Card} */ c) {
  const li = el("li", "card"), card = el("article", "rcard");
  li.dataset.card = c.id;
  const head = part();
  const title = el("h2", "rc-title", typo(c.title));
  title.id = "c-" + c.id;
  card.setAttribute("aria-labelledby", title.id);
  const foot = part();
  if (c.kind !== "recette") {
    // A withdrawal or a restore: its question, the recipe's name, one line, one button — and « Sinon, laisse comme ça ».
    const withdraw = c.kind === "retrait";
    head.append(el("p", "rc-kicker", withdraw ? W.cardWithdraw : W.cardRestore), title);
    if (c.state === "ouverte") {
      foot.append(el("p", "rc-state", withdraw ? W.withdrawLine : sameDay(c.version_at, new Date()) ? W.restoreToday : W.restoreLine.replace("{date}", day(c.version_at))));
      foot.append(...exposed(c));
      const acts = el("div", "rc-acts one");
      acts.appendChild(tapButton(c, withdraw ? "withdraw" : "restore", withdraw ? W.withdraw : W.restore, true));
      foot.append(acts, el("p", "rc-else", W.cardElse));
    } else {
      foot.appendChild(stateLine(c.state === "remplacée" ? W.replaced : withdraw ? W.withdrawn : W.restored));
      if (c.line === "restored" && c.slug) { // on her site, as after « Publier »; nothing to correct from here
        const acts = el("div", "rc-acts one");
        acts.appendChild(seeLink(c));
        foot.appendChild(acts);
        /*comptoir*/ if (c.id === publishedNow) li.classList.add("remis"); // its sheet lights that button
      }
      // Once done, where it is and how to have it back stays said — until it is on her site again (it has an address then).
      if (withdraw && c.state === "faite" && !c.slug) foot.appendChild(el("p", "rc-else", W.withdrawLine));
    }
    if (tappedAgain === c.id) foot.appendChild(el("p", "rc-done", W.done));
    card.append(head, foot);
    li.appendChild(card);
    return li;
  }
  const top = el("div", "rc-top");
  top.appendChild(el("p", "rc-kicker", W.cardRecipe));
  top.appendChild(stateTag(c));
  head.append(top, title);
  card.appendChild(head);
  if (c.state === "remplacée" || c.line === "replaced" || c.line === "withdrawn") {
    // An older card, folded: its name and its line, no button — replaced by a newer one, or its recipe withdrawn since.
    card.classList.add("folded");
    // A recipe set aside before it was ever published: nothing newer replaced it, and it says it is set aside.
    foot.appendChild(stateLine(c.line === "aside" ? W.cardAside : c.line === "withdrawn" ? W.withdrawn : W.replaced));
    card.appendChild(foot);
    li.appendChild(card);
    /*comptoir*/ dress("card", () => clothe(li, c), { card: c.id });
    return li;
  }
  const marks = askedOn(c), figure = (/** @type {string} */ words) => marks.includes("unsure") && words.includes("(à vérifier)");
  const under = part("rc rc-under");
  if (c.photos.length) {
    const photos = cardPhotos(c);
    card.appendChild(photos.frame);
    if (photos.tag) under.appendChild(photos.tag);
  }
  if (c.category) {
    const cat = el("p", "rc-cat"), [before, after] = W.category.split("{catégorie}");
    const tag = el("span", "tag" + (TINTED[c.category.toLowerCase()] || ""), c.category);
    cat.append(before, tag, after || "");
    under.appendChild(cat);
  }
  const facts = [c.serves ? servesLine(c.serves) : "", c.time].filter(Boolean).join(" · ");
  if (facts) under.appendChild(el("p", "rc-facts", facts));
  if (under.children.length) card.appendChild(under);
  if (!c.ingredients.length && marks.includes("ingredients")) {
    const sec = el("section", "rc asked");
    sec.append(el("h3", "", W.ingredients), lackLine());
    card.appendChild(sec);
  }
  if (c.ingredients.length) {
    const sec = el("section", "rc"), list = el("ul", "rc-list");
    for (const i of c.ingredients) {
      const row = ingredientRow(typo(i.text));
      if (i.unsure) { row.append(" "); row.appendChild(el("mark", "doubt", W.unsure)); }
      if ((i.unsure && marks.includes("unsure")) || figure(i.text)) row.classList.add("asked", "rc-figure");
      if (c.doubt && c.ingredients[c.doubt.at] === i) row.appendChild(doubtButton(c));
      list.appendChild(row);
    }
    sec.append(el("h3", "", W.ingredients), list);
    card.appendChild(sec);
  }
  if (!c.steps.length && marks.includes("steps")) {
    const sec = el("section", "rc asked");
    sec.append(el("h3", "", W.steps), lackLine());
    card.appendChild(sec);
  }
  if (c.steps.length) {
    const sec = el("section", "rc"), list = el("ol", "steps");
    c.steps.forEach((st, i) => { const row = el("li"); row.appendChild(el("span", "", typo(st))); if (figure(st)) row.classList.add("asked", "rc-figure"); if (c.doubtStep === i) row.appendChild(doubtButton(c, W.doubtStep)); list.appendChild(row); });
    sec.append(el("h3", "", W.steps), list);
    card.appendChild(sec);
  }
  for (const [words, value] of [[W.tip, c.tip], [W.story, c.story]]) {
    if (!value) continue;
    const sec = el("section", "rc");
    sec.append(el("h3", "", words), el("p", figure(value) ? "say asked rc-figure" : "say", typo(value)));
    card.appendChild(sec);
  }
  const acts = el("div", "rc-acts");
  if (c.line === "published") {
    const since = stateLine(W.published.replace("{date}", day(c.done_at || c.at)));
    // Beside the line of the card just published, in the opening of her touch.
    const guest = justPublished(c) ? mascotAt("published", 40) : null;
    if (guest) since.prepend(guest);
    foot.appendChild(since);
    if (c.slug) {
      // « Partager » has left her card for the recipe's own page, where any visitor has it: two buttons here, one row.
      acts.appendChild(seeLink(c));
      acts.classList.add("one");
      // « Corriger » here too, writing the chat's same line as on a draft; under the other, outlined.
      acts.appendChild(tapButton(c, "correct", W.correct));
    }
  } else {
    // The quiet line for one missing thing, when the reply asked nothing (design/conversation.md §3.7).
    // The line of a doubtful figure stays while its question is up: her finger is on it.
    const doubtful = c.gap === "gap.unsure", gap = c.gap && !readyOn(c) && (!marks.length || (doubtful && marks.includes("unsure"))) && /** @type {any} */ (W).gaps ? /** @type {any} */ (W).gaps[c.gap] : "";
    if (gap) foot.appendChild(gapLine(gap, doubtful ? c : null));
    foot.append(c.line === "pending" ? titled(el("p", "rc-state"), W.pending, c.title) : draftLine(c.title), ...exposed(c));
    acts.append(tapButton(c, "publish", W.publish, true), tapButton(c, "correct", W.correct));
  }
  if (acts.children.length) foot.appendChild(acts);
  if (c.memories) foot.appendChild(memoriesLink(c));
  if (c.line === "published" && c.slug) foot.appendChild(takeOff(c));
  if (tappedAgain === c.id) foot.appendChild(el("p", "rc-done", W.done));
  card.appendChild(foot);
  li.appendChild(card);
  /*comptoir*/ dress("card", () => clothe(li, c, justPublished(c)), { card: c.id });
  return li;
}

const THUMB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1H7Zm0 0 3.6-6.6a1.9 1.9 0 0 1 3.5 1.2L13.5 9h4.9a2 2 0 0 1 2 2.4l-1.2 6.9A2 2 0 0 1 17.2 20H7"/></svg>';

/**
 * The thumbs under the chat's latest reply (design/decisions.md; design/look.md, v2.50): two quiet
 * outlines at the left, 24 px glyphs in 48 px of touch, 8 px apart. A given thumb is filled, a pale disc behind it;
 * its answer in words stays beside them until her next message. A thumb down opens five rows in the page itself,
 * under the thumbs — nothing covered, the reply above not moved; a row touched becomes her message, « Autre chose… »
 * has the chat ask. A touch on a given thumb takes it back; a write that fails puts the glyph back as it was.
 */
function thumbsRow(/** @type {Avis} */ a) {
  const li = el("li", "avis"), row = el("div", "avis-row"), line = el("span", "avis-line", avisLine);
  li.dataset.avis = a.message;
  line.setAttribute("role", "status");
  const send = (/** @type {'up' | 'down' | 'retiré'} */ value, /** @type {string | null} */ reason = null) => {
    avisGoing += 1; avisMark += 1;
    return api("avis", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: a.message, value, reason }) })
      .then((r) => { if (!r.ok) throw answered("avis", r.status); }).finally(() => { avisGoing -= 1; avisMark += 1; });
  };
  const thumb = (/** @type {'up' | 'down'} */ which) => {
    const b = /** @type {HTMLButtonElement} */ (el("button", "thumb " + which + (a.value === which ? " given" : "")));
    b.type = "button";
    b.innerHTML = THUMB;
    b.setAttribute("aria-label", which === "up" ? W.avisUp : W.avisDown);
    b.setAttribute("aria-pressed", String(a.value === which));
    if (which === "down") b.setAttribute("aria-expanded", String(reasonsOpen && a.value === "down"));
    b.addEventListener("click", () => {
      const was = a.value, wasOpen = reasonsOpen, next = was === which ? null : which;
      // Shown at once; put back as it was if the write fails.
      a.value = next; avisLine = next ? W.avisThanks : W.avisRemoved; reasonsOpen = next === "down";
      redrawThumbs(a, next === "down" ? "reasons" : which);
      send(next || "retiré").catch(() => { a.value = was; reasonsOpen = wasOpen; avisLine = W.avisFailed; redrawThumbs(a, which); });
    });
    return b;
  };
  row.append(thumb("up"), thumb("down"), line);
  li.appendChild(row);
  if (reasonsOpen && a.value === "down") {
    const box = el("div", "avis-why"), head = el("div", "avis-head"), close = /** @type {HTMLButtonElement} */ (el("button", "avis-close", W.todoClose));
    const title = el("h2", "avis-ask", W.avisAsk);
    title.id = "avis-ask";
    box.setAttribute("role", "group");
    box.setAttribute("aria-labelledby", title.id);
    close.type = "button";
    // Closed without a choice — by its word, a touch outside or Escape — the thumb stays given.
    close.addEventListener("click", () => { reasonsOpen = false; redrawThumbs(a, "down"); });
    head.append(title, close);
    box.appendChild(head);
    const rows = /** @type {Record<string, string>} */ (/** @type {any} */ (W).avisRows);
    for (const id of Object.keys(rows)) {
      const choice = /** @type {HTMLButtonElement} */ (el("button", "avis-choice", rows[id]));
      choice.type = "button";
      choice.addEventListener("click", () => {
        reasonsOpen = false;
        send("down", id).then(() => {
          // « Autre chose… » sends nothing of hers: the chat asks, and what she then says is her message. Any other
          // row becomes her message, in her bubble, by the same road as anything she says.
          if (id === "other") return load();
          queue.push({ parts: [{ id: newId(), text: untie(rows[id]), stored: false }], photos: [], unreadable: [], since: Date.now() });
          keep(); avisLine = ""; showEnd = true;
          search.end(); // a message of hers, as in `submit`
          draw(); refresh(); push();
        }).catch(() => { reasonsOpen = true; avisLine = W.avisFailed; redrawThumbs(a, "reasons"); });
      });
      box.appendChild(choice);
    }
    li.appendChild(box);
  }
  return li;
}
/** Draws the thumbs' row again in its place — nothing else of the thread moves — and puts the focus where it belongs. */
function redrawThumbs(/** @type {Avis} */ a, /** @type {string} */ focus) {
  const old = thread.querySelector("li.avis");
  if (!old) return;
  const now = thumbsRow(a);
  old.replaceWith(now);
  const target = focus === "reasons" ? now.querySelector(".avis-choice") : now.querySelector(".thumb." + focus);
  if (target) /** @type {HTMLElement} */ (target).focus({ preventScroll: true });
  // The thread scrolls only as far as needed to show the rows.
  if (focus === "reasons") { const over = now.getBoundingClientRect().bottom - (form.getBoundingClientRect().top - 12); if (over > 0) scroller.scrollTop += over; }
  nearEnd();
}
// Anything that opens closes by a touch outside or the Escape key, and the focus returns to what opened it.
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && reasonsOpen && avis) { reasonsOpen = false; redrawThumbs(avis, "down"); } });
document.addEventListener("click", (e) => {
  if (reasonsOpen && avis && !(/** @type {Element} */ (e.target)).closest("li.avis")) { reasonsOpen = false; redrawThumbs(avis, "none"); }
});

/**
 * The card that shows her a new look (design/decisions.md): the heading where « Voici la recette »
 * stands; her own home drawn at half size in a frame the card's width and 320 px tall — its top, inert: it cannot be
 * touched, scrolled or focused, and a screen reader hears the heading and the buttons only; then « Je garde » and
 * « Non merci ». After her tap, or once a newer proposal has folded it, one line stands in the buttons' place.
 */
/** The preview shows her the site as the device in her hand will show it: its inner page is laid out
 * at her own screen's width — never the wide layout on a phone — to 1,280 at most, and scaled down to the card.
 */
function fitPreview(/** @type {Element} */ frame) {
  const site = /** @type {HTMLIFrameElement | null} */ (frame.querySelector("iframe"));
  if (!site || !frame.clientWidth) return;
  const width = Math.min(Math.max(window.innerWidth, 320), 1280), scale = frame.clientWidth / width;
  site.style.width = width + "px";
  site.style.height = Math.ceil(frame.clientHeight / scale) + "px";
  site.style.transform = "scale(" + scale + ")";
}
const previews = new ResizeObserver((entries) => { for (const entry of entries) fitPreview(entry.target); });

/** Her kitchen takes the look she has just kept where it stands: classes, ground, the variant's sheet. Any fault leaves the old ones until the next opening, silently. */
function wear(/** @type {{ dress: string, ground: string, css: string } | undefined} */ look) {
  try {
    if (!look || typeof look.dress !== "string") return;
    const kept = document.body.className.split(/\s+/).filter((c) => c && !/^(theme|size|cards)-/.test(c));
    /*comptoir*/ kept.splice(0, kept.length, ...kept.filter((c) => c !== "a-elle"), ...(/** @type {any} */ (look).kept ? ["a-elle"] : [])); // a colour of hers: its grounds at once, though it be the very one she had by default
    document.body.className = [...kept, ...look.dress.split(/\s+/).filter(Boolean)].join(" ");
    const ground = document.querySelector('meta[name="theme-color"]');
    if (ground && look.ground) ground.setAttribute("content", look.ground);
    /*comptoir*/ if (ground) ground.setAttribute("content", getComputedStyle(document.body).getPropertyValue("--bg").trim()); // the phone's frame as the page: with no colour of hers, the dress's own
    let sheet = document.getElementById("variante");
    if (look.css) {
      if (!sheet) { sheet = document.createElement("style"); sheet.id = "variante"; document.head.appendChild(sheet); }
      sheet.textContent = look.css;
    } else if (sheet) sheet.remove();
    grow(); // the box's five lines follow the text's size
  } catch (_) { /* the old look stays until the next opening */ }
}

function lookCardOf(/** @type {Look} */ l) {
  // A card she declined is one line, quiet on the ground where the card stood: no heading that
  // announces her site with her wish over nothing, no picture, no button, no frame.
  if (l.state === "refusée") {
    const gone = el("li", "card declined");
    gone.dataset.look = l.look;
    gone.appendChild(stateLine(W.lookDeclined));
    return gone;
  }
  const li = el("li", "card"), card = el("article", "rcard lcard"), head = part(), foot = part();
  li.dataset.look = l.look;
  const title = el("h2", "rc-kicker", l.offer ? W.offerCard : W.lookCard);
  title.id = "l-" + l.look;
  card.setAttribute("aria-labelledby", title.id);
  head.appendChild(title);
  card.appendChild(head);
  if (l.state !== "remplacée") {
    const frame = el("div", "lframe"), site = /** @type {HTMLIFrameElement} */ (el("iframe"));
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("inert", "");
    // A look she kept, or one he put back since, is her site as it is; one still open is her site with the change.
    // Either way the server leaves out the photo at the top unless it is what was proposed. If the small
    // drawing cannot be made, the frame's own ground shows — never a broken picture.
    site.src = l.state === "ouverte" ? l.preview : l.preview + "&site=1";
    site.tabIndex = -1;
    site.setAttribute("scrolling", "no");
    site.title = "";
    frame.appendChild(site);
    card.appendChild(frame);
    previews.observe(frame);
  }
  if (l.state === "ouverte") {
    const acts = el("div", "rc-acts");
    const tap = (/** @type {string} */ action, /** @type {string} */ words, /** @type {boolean} */ strong) => {
      const b = /** @type {HTMLButtonElement} */ (el("button", strong ? "btn main" : "btn", words));
      b.type = "button";
      b.addEventListener("click", () => {
        for (const other of acts.querySelectorAll("button")) other.disabled = true;
        going()?.hold?.(b); // the same sign of work as « Publier »
        api("look/" + l.look + "/" + action, { method: "POST" }).then((r) => {
          going()?.release?.(b);
          if (!r.ok) { for (const other of acts.querySelectorAll("button")) other.disabled = false; say("tap", W.tapFailed); clearOf(b); report("erreur", { message: "tap " + action + ": " + r.status, tap: action, status: r.status }); return null; }
          unsay("tap");
          return r.json().then((j) => { if (action === "keep") wear(j.look); return load(); });
        }).catch(() => { going()?.release?.(b); for (const other of acts.querySelectorAll("button")) other.disabled = false; say("tap", W.noNetwork); });
      });
      return b;
    };
    acts.append(tap("keep", W.keep, true), tap("decline", W.noThanks, false));
    foot.appendChild(acts);
  } else foot.appendChild(stateLine(l.state === "gardée" ? W.lookKept : l.state === "annulée" ? W.lookPutBack : W.replaced));
  if (l.state === "gardée") foot.appendChild(el("p", "rc-else", W.lookUndo)); // no button goes back: the way is said
  card.appendChild(foot);
  li.appendChild(card);
  return li;
}

/** A wish her agent offers to note: the question, the wish in one line, and her three answers — or, once
 * she has answered, what became of it in their place. `over`: answered, it no longer counts as the thread's last card.
 */
function wishCardOf(/** @type {WishAsk} */ w) {
  const open = w.state === "ouverte", li = el("li", open ? "card w-ask" : "card w-ask over"), card = el("article", "rcard lcard"), all = part(), title = el("h2", "rc-kicker", W.wishAsk);
  li.dataset.wish = w.card;
  li.dataset.state = w.state; // read by the demo's own script, as the next
  if (w.said) li.dataset.said = "";
  title.id = "w-" + w.card;
  card.setAttribute("aria-labelledby", title.id);
  all.append(title, el("p", "w-wish", typo(w.summary)));
  if (open) {
    const acts = el("div", "rc-acts"), c = { id: w.card, title: w.summary, recipe: "" };
    acts.append(tapButton(c, "note", W.wishYes, true), tapButton(c, "nothanks", W.noThanks), tapButton(c, "correct", W.correct, false, { fixed_id: "wish.fix", text: W.wishFix }));
    all.appendChild(acts);
  } else if (!w.said) all.appendChild(stateLine(w.state === "notée" ? W.wishNoted : w.state === "refusée" ? W.wishNo : W.wishReplaced));
  card.appendChild(all);
  li.appendChild(card);
  return li;
}

/** The open wish that asks her for a touch: her keyboard is up, and its card is among those of the last reply,
 * the last things in her thread (the thumbs are no part of it); of two, the first she has not answered. How to speak gives way to it (`speaks`) and the box's hint is on one line (`hintNow`);
 * the view keeps it by its foot (`resize`).
 */
function wishLast() {
  if (!document.documentElement.classList.contains("kb")) return null;
  let first = null;
  for (const li of [...thread.children].reverse()) {
    if (li.classList.contains("avis")) continue;
    if (!li.classList.contains("card")) break;
    if (li.matches(".w-ask:not(.over)")) first = /** @type {HTMLElement} */ (li);
  }
  return first;
}

/** The thread in order: her messages and the chat's by their time, each card under the last line of the turn that made it — or, made by a tap, where its time puts it. */
function placed() {
  // A line about a photo never stands alone (design/look.md, v2.45, row 5): it is drawn only directly under her
  // message that shows the grey frame it speaks of — the two are one unit, both there or neither.
  const alone = (/** @type {Message} */ m, /** @type {number} */ i) => (m.fixed_id === "err.photo.kind" || m.fixed_id === "err.photo.kinds")
    && !(i > 0 && messages[i - 1].who === "elle" && messages[i - 1].unreadable > 0);
  // A line that waits is held above her box, or let go: never in the thread before her answer.
  const hers = queue.length || landed.length ? messages.length : lastHers(), waits = (/** @type {Message} */ m, /** @type {number} */ i) => i > hers && !!ASKS[m.fixed_id || ""] && !!corrects[m.id];
  /** @type {{ at: string, node: HTMLElement | null }[]} */
  const rows = messages.map((m, i) => ({ at: m.at, node: alone(m, i) || waits(m, i) ? null : bubble(m) }));
  /** @type {Map<number, HTMLElement[]>} */
  const under = new Map();
  // A look's card stands under the reply of the turn that proposed it, as a recipe's does.
  for (const l of looks) {
    let at = -1;
    // …or, for a change he had built for her, under the chat's own line that announces it (`wish.ready`).
    if (l.after) at = messages.findIndex((m) => m.id === l.after);
    else for (let i = 0; i < messages.length; i++) if (messages[i].who === "chat" && messages[i].turn === l.turnId) at = i;
    if (at >= 0) under.set(at, [...(under.get(at) || []), lookCardOf(l)]);
  }
  // (v2.109 (b)) One turn shows one card for a recipe: a card REPLACED within its own turn — the turn saved the
  // recipe more than once — is not drawn, not even folded; she never saw it open. Its row and its version stay. A
  // card replaced by a later turn folds as before.
  // By KIND too: a recipe's card followed, in the same turn, by a withdrawal card
  // for it are two different things she is shown — neither hides the other.
  const lastOfTurn = lastCardsOfTurn(cards);
  for (const c of cards) {
    if (hiddenInItsTurn(c, lastOfTurn)) continue;
    let at = -1;
    if (c.turn) for (let i = 0; i < messages.length; i++) if (messages[i].who === "chat" && messages[i].turn === c.turn) at = i;
    if (at < 0) for (let i = 0; i < messages.length; i++) if (messages[i].at <= c.at) at = i;
    under.set(at, [...(under.get(at) || []), cardOf(c)]);
  }
  // A wish's card comes last under its reply: a recipe of the same message is saved first.
  for (const w of wishAsks) {
    let at = -1;
    for (let i = 0; i < messages.length; i++) if (messages[i].who === "chat" && messages[i].turn === w.turnId) at = i;
    if (at >= 0) under.set(at, [...(under.get(at) || []), wishCardOf(w)]);
  }
  // The thumbs: under the chat's latest reply only, under its card when it has one
  const judged = avis && !current ? messages.findIndex((m) => m.id === /** @type {Avis} */ (avis).message) : -1;
  if (judged >= 0 && rows[judged].node) under.set(judged, [...(under.get(judged) || []), thumbsRow(/** @type {Avis} */ (avis))]);
  return [...(under.get(-1) || []), ...rows.flatMap((row, i) => [...(row.node ? [row.node] : []), ...(under.get(i) || [])])];
}

// --- « À compléter »: a row under the bar, hidden at nothing; a line tapped hands its recipe to the chat, or shows its card again

const todoBox = /** @type {HTMLDetailsElement} */ ($("todo")), todoList = $("todo-list");
/** « Mes souhaits »: the second quiet card, drawn only once she has made one wish — its words, its count, an arrow. */
function drawWishes(/** @type {number} */ n) {
  const card = $("wishes");
  card.hidden = !(n > 0);
  card.replaceChildren(el("span", "", W.wishes), unseen(" · "), el("span", "todo-n", String(n || 0)));
}
/** From « Mes souhaits », a wish « À regarder » lands her on its card, once. */
let landOnLook = (/^#regarder-([0-9a-f]{32})$/.exec(location.hash) || [])[1] || null;
/** Her touches on the list reach the site in her order, one after the other: the last one decides which question waits. */
let touching = /** @type {Promise<unknown>} */ (Promise.resolve());
/** Her touches on the list and on « Corriger », and her sends, counted: an answer to an older one places nothing — the last has her. */
let touches = 0;
/** Her list as last read, for the line after her answer. */
let onList = /** @type {Todo[]} */ ([]);
/** The way on after her answer: one quiet line under the card her answer made, with how many OTHER recipes
 * are on the list — once that recipe lacks nothing more; a touch opens the list. Nothing stored: read from the thread.
 */
function leftLine() {
  if (current || alone || queue.length || landed.length) return null;
  let i = messages.length - 1;
  while (i >= 0 && messages[i].who !== "elle") i--;
  const reply = messages.slice(i + 1).find((m) => m.turn);
  while (i >= 0 && messages[i].who === "elle") i--;
  let asked = null;
  for (; i >= 0 && messages[i].who !== "elle" && !asked; i--) if ((ASKS[messages[i].fixed_id || ""] || []).length && corrects[messages[i].id]) asked = corrects[messages[i].id]; // after what was missing, never after « Corriger »
  const about = asked && asked.recipe; // told with the line: its card may stand above what the page holds
  const made = reply && about ? cards.filter((c) => c.turn === reply.turn && c.recipe === about && c.kind === "recette").pop() : null;
  if (!made || onList.some((t) => t.recipe_id === made.recipe && t.missing.length)) return null;
  const n = onList.filter((t) => t.recipe_id !== made.recipe).length;
  if (!n) return null;
  const li = el("li", "chat"), b = /** @type {HTMLButtonElement} */ (el("button", "left", tie(n === 1 ? W.todoLeft : W.todoLeftMany.replace("{n}", String(n)))));
  b.type = "button";
  b.addEventListener("click", openTodo);
  li.appendChild(b);
  return { li, card: made.id };
}
/** The list opened: from the menu's first row, whose link ends in `#a-completer` — on this page or from another — and from « Encore n autres… ». */
function openTodo() {
  if (!onList.length) return;
  search.leave();
  todoBox.open = true;
  $("todo-title").focus({ preventScroll: true });
}
function todoAsked() {
  if (location.hash !== "#a-completer") return;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (_) { /* the address stays: the row's next touch changes nothing, « Fermer » and a reload still do */ }
  openTodo();
}
window.addEventListener("hashchange", () => { if (opened) todoAsked(); });
function drawTodo(/** @type {Todo[]} */ lines) {
  onList = lines;
  todoBox.hidden = lines.length === 0;
  if (!lines.length) todoBox.open = false;
  // The menu's first row and the number on « Menu » are its own script's (design/product.md): told how many, at each read.
  /** @type {any} */ (window).menuWaiting?.(lines.length);
  todoList.replaceChildren(...lines.map((line) => {
    const li = el("li"), b = /** @type {HTMLButtonElement} */ (el("button", "todo-item")), span = el("span");
    b.type = "button";
    const lacks = line.missing;
    // What is missing, the first that applies — or both, for the ingredients and the steps; with nothing missing: « pas encore publiée ».
    const field = lacks.length ? lacks[0] : null;
    const what = lacks.includes("unsure") ? (line.figure ? W.missFigure.replace("{ingrédient}", () => line.figure || "") : W.missUnsure) : lacks.includes("ingredients") && lacks.includes("steps") ? W.missBoth
      : lacks.includes("ingredients") ? W.missIngredients : W.missSteps;
    // A recipe that IS on her site with a change waiting is not « pas encore publiée »: its own line.
    const [, tail] = (field ? W.todoItem.replace("{ce qui manque}", () => what) : line.changed ? W.todoChanged : W.todoUnpublished).split("{titre}");
    // The recipe, then what it lacks on a line of its own: the dash between them is kept in the words, not drawn.
    const [, dash, lack] = /^(\s*—\s*)?(.*)$/s.exec(tail) || ["", "", tail];
    span.append(el("b", "", line.title), unseen(dash || " "), el("span", field ? "todo-lack" : "todo-lack ready", tie(lack))); // the two that only wait for « Publier » in ink
    b.appendChild(span);
    b.addEventListener("click", () => {
      // The touch itself takes her there: the line names the card it leads to. In the page, nothing is
      // waited for; older than it, the read that brings it leaves now, beside the touch. Until she is there — or, for a
      // card still to be made, until the answer — the list stays open and the line keeps its pressed ground.
      const id = line.card || "", land = field ? landByTop : landByFoot;
      // The label is in the row, ready made: drawn now, before the view is placed, with the part it marks on the card.
      const label = /** @type {Asked} */ ({ ...line.ask, about: { title: line.title, card: id }, before: waitingCards(), saving: { posts: [{ path: "todo/" + line.recipe_id, body: { field } }] } });
      askNow(label);
      if (!id || !cardRow(id)) { b.disabled = true; b.classList.add("going"); going()?.hold?.(b); } // …and only then is it hers no more: with her card there, the same line touched again brings her back to it
      const rest = () => { b.disabled = false; b.classList.remove("going"); going()?.release?.(b); };
      // Where she was put (nowhere yet: -1), unless she has moved since: her own scroll is never undone.
      let put = -1;
      const mark = ++touches, still = () => mark === touches && (holding() || Math.abs(scroller.scrollTop - put) < 2);
      if (id) bring(id, (row) => { if (mark !== touches) return; todoBox.open = false; showEnd = false; land(row); put = scroller.scrollTop; rest(); }).catch(() => {});
      const posted = inTurn().then(() => api("todo/" + line.recipe_id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ field }) }));
      touching = posted.catch(() => {});
      // Not saved: the label stays, with the one sentence; her words are hers, and leave only once it is saved.
      const failed = () => { if (early === label) say("tap", W.tapFailed); return load().catch(() => {}); };
      posted.then((r) => {
          // A line of her list is a tap too: failed by the site, it says so and is hers to touch again.
          rest();
          // Off her list since this page drew it: her thread is read again, nothing failed.
          if (r.status === 404) { touchRefused(label); return load(); }
          if (!r.ok) { report("erreur", { message: "tap todo: " + r.status, tap: "todo", recipe: line.recipe_id, status: r.status }); return failed(); }
          unsay("tap");
          if (label.saving) label.saving.saved = true;
          return r.json().then((/** @type {{ card: string, ask: { fixed_id: string, text: string, title: string } | null }} */ j) => {
            // The site's own word on it, the same but where her page was older; the read that follows only confirms it.
            if (early === label) askNow(j.ask ? { fixed_id: j.ask.fixed_id, text: j.ask.text, about: { title: j.ask.title, card: j.card }, answered: true } : null);
            if (mark !== touches) return undefined; // the later touch has her, and reads her thread when it is answered
            const stay = put < 0 || still();
            return bring(j.card, (row) => {
              if (mark !== touches) return;
              todoBox.open = false;
              if (stay && (put < 0 || still())) (j.ask && (ASKS[j.ask.fixed_id] || []).length ? landByTop : landByFoot)(row);
            }, true).then(() => { if (mark === touches) todoBox.open = false; });
          });
        })
        .catch(() => { rest(); failed(); });
    });
    li.appendChild(b);
    return li;
  }));
}
/** A list longer than its place is cut through the middle of a row, whatever its rows' heights: half a line shows that it goes on. */
function cutTodo() {
  todoList.style.maxHeight = "";
  /*comptoir*/ dress("list", () => overBox(todoList, todoBox.open ? form : null)); // it ends where her box begins, whatever the screen, the text and the box's height
  const most = parseFloat(getComputedStyle(todoList).maxHeight), top = todoList.getBoundingClientRect().top - todoList.scrollTop;
  if (!todoBox.open || !(todoList.scrollHeight > most + 1)) return;
  let cut = 0;
  for (const li of todoList.children) { const r = li.getBoundingClientRect(), half = r.top - top + r.height / 2; if (half <= most) cut = half; }
  if (cut) todoList.style.maxHeight = Math.round(cut) + "px";
}
todoBox.addEventListener("toggle", cutTodo);
window.addEventListener("resize", cutTodo);
/*comptoir*/ // HER LIST AND HER WRITING ARE NEVER THERE TOGETHER: with the keyboard up, 367 px of a small iPhone hold the bar and her box, and no list with « Fermer » between them. Opening the list takes her cursor out of the box, and the keyboard goes; were the cursor still there, or back, the list closes, as at a touch on her box.
/*comptoir*/ const yields = () => { if (todoBox.open && document.activeElement === text && document.documentElement.classList.contains("kb")) todoBox.open = false; };
/*comptoir*/ todoBox.addEventListener("toggle", yields);
$("todo-close").addEventListener("click", () => { todoBox.open = false; $("menu").focus({ preventScroll: true }); });
// Her list opened or closed is a tap of hers too (§12): how many lines it held says what she saw.
todoBox.addEventListener("toggle", () => report("tap", { tap: todoBox.open ? "todo.open" : "todo.close", lines: todoList.children.length }));

/** Whether her thread shows this part of a message, its photos with it: they go with the first (`push`). */
const inThread = (/** @type {Unsent} */ u, /** @type {{ id: string, text: string }} */ part) => { const first = part === u.parts[0]; return holds(messages, part, first ? u.photos : [], first ? u.unreadable : []); };
/** What she sent that the server has not stored yet: her own message, « pas encore envoyé » under it (S12). */
function unsentBubble(/** @type {Unsent} */ u, sent = false) {
  const li = el("li", "elle waiting-out");
  li.dataset.out = idOf(u);
  // What her thread does not show yet — not « what has not been stored »: a part stored a moment ago is still hers to see.
  const words = u.parts.filter((p) => !inThread(u, p)).map((p) => p.text).join(" ");
  const seen = u.photos.filter((id) => !u.unreadable.includes(id));
  if (u.photos.length) li.appendChild(shots(seen, [], u.unreadable.length));
  if (words) li.appendChild(el("p", "me said", words));
  // Said only once it has lasted a second: at each message it would flash.
  if (!sent) {
    const line = el("p", "unsent", W.unsent), left = 1000 - (Date.now() - (u.since || 0));
    if (left > 0) { line.hidden = true; setTimeout(() => { line.hidden = false; }, left); }
    li.appendChild(line);
  }
  return li;
}

/** Draws the thread. `landOn`: the id of the first new reply — it is brought to the top of the view, and the thread's own end stops it (design/look.md, v2.16). */
/**
 * What stands in her view — the first few things of her thread, from its top, that can be found again after a drawing —
 * each with how far its top is from the view's and how tall it is. Several, because the first may be the very thing
 * the drawing changes: a card whose last pixels are at the top of her view when it folds — held on, it took the line she read 550 px away.
 */
function readingAt() {
  const view = scroller.getBoundingClientRect(), found = [];
  for (const li of thread.children) {
    if (!(li instanceof HTMLElement)) continue;
    const box = li.getBoundingClientRect();
    if (box.bottom <= view.top + 1) continue;
    if (box.top >= view.bottom || found.length >= 4) break;
    const find = li.dataset.id ? 'li[data-id="' + li.dataset.id + '"]' : li.dataset.card ? 'li[data-card="' + li.dataset.card + '"]' : li.dataset.look ? 'li[data-look="' + li.dataset.look + '"]' : li.dataset.wish ? 'li[data-wish="' + li.dataset.wish + '"]' : "";
    if (find) found.push({ find, offset: box.top - view.top, height: box.height });
  }
  return found;
}
/** After the drawing: the first of them that is still there AND as tall as it was — else the first still there. */
function heldAfter(/** @type {{ find: string, offset: number, height: number }[]} */ anchors) {
  /** @type {{ el: Element, offset: number } | null} */
  let first = null;
  for (const a of anchors) {
    const el = thread.querySelector(a.find);
    if (!el) continue;
    if (Math.abs(el.getBoundingClientRect().height - a.height) < 1) return { el, offset: a.offset };
    if (!first) first = { el, offset: a.offset };
  }
  return first;
}
/** Where the view was put at the top of a reply, while she has not moved from it; null otherwise. */
let held = /** @type {number | null} */ (null);
const holding = () => held !== null && Math.abs(scroller.scrollTop - held) < 2;
/** Her thread holds the welcome and nothing else: her very first opening, or any before her first word. */
const onlyWelcome = () => messages.length > 0 && messages.every((m) => (m.fixed_id || "").startsWith("welcome.")) && !cards.length && !looks.length && !queue.length && !landed.length;
/** A MASCOT IS DRAWN ONLY WHERE IT MOVES NOTHING AND HIDES NOTHING — measured here, in the pass that draws it
 * and before the view is placed; where it does not fit it is taken out of the page.
 *   · The welcome's: only if the whole welcome, with it, is inside the thread's view. One answer an opening, whatever
 *     the keyboard, her box or the messages after it do to that view: it never comes or goes in her view. Asked
 *     again only when the screen's width (a turned phone) or the text's size has changed.
 *   · The one beside « Sur ton site depuis le … »: only if that line takes no more lines with it than without.
 */
let welcomeFits = { on: "", yes: false };
const layout = () => window.innerWidth + " " + (/\bsize-\S+/.exec(document.body.className) || [""])[0];
function guests() {
  const cat = thread.querySelector(".mascot-welcome");
  if (cat && welcomeFits.on !== layout()) {
    const last = messages.filter((m) => (m.fixed_id || "").startsWith("welcome.")).pop();
    const row = last ? thread.querySelector('li[data-id="' + last.id + '"]') : null;
    const end = row ? row.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top + scroller.scrollTop + parseFloat(getComputedStyle(thread).paddingBottom) : Infinity;
    welcomeFits = { on: layout(), yes: end <= scroller.clientHeight };
  }
  if (cat && !welcomeFits.yes) cat.remove();
  const pie = thread.querySelector(".mascot-published"), line = pie && pie.parentElement;
  if (pie && line) {
    const withIt = line.getBoundingClientRect().height;
    pie.remove();
    if (withIt - line.getBoundingClientRect().height < 1) line.prepend(pie);
  }
}
/** A phone turned: the pictures are asked for again. */
let drawnOn = layout();
window.addEventListener("resize", () => { if (opened && drawnOn !== layout() && (onlyWelcome() || publishedNow)) draw(); });
/*comptoir*/ let risen = { card: "", at: -1 }; // the card whose « Bravo ! » has had its one chance to be brought in view, and where the view was put for it: held there like the top of a reply, but a new reply or card is shown as from the thread's end
/** `up`: older messages were put above her — whatever stands in her view stays there, wherever she is. */
function draw(/** @type {string | null} */ landOn = null, /** @type {string | null} */ landOnCard = null, up = false) {
  catchUp();
  const drawnWait = document.getElementById("wait"), wait = keptRow(drawnWait, waitingRow());
  /*comptoir*/ const atBravo = risen.at >= 0 && holding() && Math.abs(scroller.scrollTop - risen.at) < 2;
  /*comptoir*/ if (atBravo && (landOn || landOnCard) && !asking()) { held = null; near = true; }
  // While she has scrolled up to read, what arrives moves nothing in her view: the line she reads stays
  // where it is. A send of hers shows her message and the waiting at once, wherever she was reading. …and once the view has been put at the top of a reply, it STAYS there while she has not moved:
  // replies that land after it wait below for her scroll, « Aller en bas » showing — the first she has not seen is
  // read from its first line, never the next one's last. The welcome alone is read from its first line: shown from its top at the opening, and left where she has it after that.
  const first = onlyWelcome() && !opened;
  const reading = up || (!near || holding() || !!found || (onlyWelcome() && opened)) && !showEnd, was = scroller.scrollTop, stayed = holding();
  if (showEnd) held = null;
  showEnd = false;
  // « Nothing moves » is THE LINE SHE READS, not the scroll's figure: a
  // card above her view that folds when an answer replaces it changes every height above her. What stands at the top
  // of her view, and where, is noted before the drawing and put back after it.
  const anchor = reading ? readingAt() : null;
  // What a read now shows is let go here, in the pass that draws it; the rest of what was sent stays drawn.
  const drawn = new Set(messages.map((m) => m.id));
  landed = landed.filter((u) => !u.parts.every((p) => drawn.has(p.id)));
  drawAsking();
  const placedNow = placed(), left = leftLine();
  if (left) { const at = placedNow.findIndex((li) => li.dataset.card === left.card); if (at >= 0) placedNow.splice(at + 1, 0, left.li); }
  // The last screen of her thread is there at once: its photos are asked for without waiting to be scrolled to.
  for (const li of placedNow.slice(-4)) for (const img of li.querySelectorAll("img")) /** @type {HTMLImageElement} */ (img).loading = "eager";
  // Going up draws her thread again with no touch of hers: a card's photos stay on the one she had swiped to.
  const swiped = [...thread.querySelectorAll(".strip")].filter((s) => s.scrollLeft > 0).map((s) => ({ card: /** @type {HTMLElement} */ (s.closest("li")).dataset.card || "", left: s.scrollLeft }));
  const rows = [...(older ? [olderRow] : []), ...placedNow, ...landed.filter((u) => !u.parts.some((p) => drawn.has(p.id))).map((u) => unsentBubble(u, true)), ...queue.map((u) => unsentBubble(u))];
  // (db37) The waiting already on her screen never leaves the page: the other rows are changed around it.
  if (wait && wait === drawnWait) {
    for (const row of [...thread.children]) if (row !== wait) row.remove();
    wait.before(...rows);
  } else thread.replaceChildren(...rows, ...(wait ? [wait] : []));
  for (const { card, left } of swiped) { const strip = cardRow(card)?.querySelector(".strip"); if (strip) strip.scrollLeft = left; }
  drawnOn = layout();
  if (givesWay()) resize(false); // before the view is placed: a wish's card has the room the box gives up
  guests();
  /*comptoir*/ dress("opening", () => opening(onlyWelcome()));
  const asked = landOnLook ? thread.querySelector('li[data-look="' + landOnLook + '"]') : null;
  if (asked) landOnLook = null;
  const target = landOn ? thread.querySelector('li[data-id="' + landOn + '"]') : landOnCard ? thread.querySelector('li[data-card="' + landOnCard + '"]') : asked;
  if (target && landOn) target.classList.add("new"); // the reply takes the waiting's place with a short fade
  // A look's card lands by its foot, not its head: its two buttons just above her box.
  const offered = target && landOn ? target.nextElementSibling : null;
  const foot = offered instanceof HTMLElement && (offered.dataset.look || offered.dataset.wish) && offered.querySelector(".rc-acts") ? offered : null;
  if (reading) {
    scroller.scrollTop = was;
    const again = anchor ? heldAfter(anchor) : null;
    if (again) scroller.scrollTop += again.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - again.offset;
    if (stayed) held = scroller.scrollTop; // the view was put there and she has not moved: it is still held
  }
  else if (foot && foot.dataset.wish) landWish(foot);
  else if (foot && !foot.nextElementSibling) scroller.scrollTop = scroller.scrollHeight;
  else if (foot) foot.scrollIntoView({ block: "end" });
  // From « Mes souhaits », a wish « À regarder »: its card, by its foot like any look's card — both buttons in view.
  else if (asked && target === asked) asked.scrollIntoView({ block: "end" });
  else if (target) {
    target.scrollIntoView({ block: "start" });
    // A reply is shown from its first line, 12 px clear of the top bar — measured, whatever stands around it.
    if (landOn) { scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12; held = scroller.scrollTop; }
  }
  else if (first) { scroller.scrollTop = 0; held = 0; }
  else scroller.scrollTop = scroller.scrollHeight;
  nearEnd(); // where this drawing has put her is what a later change of height keeps
  /*comptoir*/ if (atBravo) risen.at = held !== null && !target ? held : -1;
  /*comptoir*/ if (publishedNow && risen.card !== publishedNow) dress("bravo", () => { const at = target ? -1 : rise(nearEnd); if (at === undefined) return; risen = { card: publishedNow, at }; if (at >= 0) held = at; });
  hint();
}
/** Her box's hint says what is awaited: while « Corriger »'s line waits, with its recipe's name above the
 * box, it is the correction's; otherwise the usual one. One rule, nothing stored: read from what waits, at every
 * drawing — after a reload and on arriving by « Corriger cette recette » too. Its spoken label goes with it. With
 * words of hers in the box no hint shows, and her words are not touched.
 */
const hintNow = () => (["correct.ask", "wish.fix"].includes(asking()?.fixed_id || "") ? W.hintFix : wishLast() ? W.hintOne : W.hint);
function hint() {
  const words = hintNow();
  if (text.placeholder !== W.listening) text.placeholder = words;
  text.setAttribute("aria-label", words);
}
/** Set by a send of hers: the next drawing shows the thread's end, wherever she was reading. */
let showEnd = false;

/**
 * The waiting line (S13): a row of the thread right under her message, where the reply will come — three dots that
 * breathe, and beside them the kind words: for a photo the chat will see, at once; with no photo, « Encore un
 * instant… » once ten seconds have passed. It is drawn while a turn runs, and is the thread's last row, so her message and it
 * read together. Nothing of hers is read before it has reached the site: while her message is on its
 * way the dots are alone — or, an earlier answer being written, say « Encore un instant… », true of both. On a photo,
 * after ten seconds, a second line says that it is kept: a reading takes some thirty.
 */
function waitingRow() {
  if (!current && !(sending && queue.length) && !alone) return null;
  const mine = [...messages].reverse().find((m) => m.who === "elle");
  // Stored, and not in her thread's last read: what she has just sent is what is being read.
  const last = landed[landed.length - 1], seen = last ? last.photos.length - last.unreadable.length : mine ? mine.photos.length : 0;
  // The wait says what it does, at once: for a photo, its own words; for words alone « Je lis ton message… »,
  // then « Encore un instant… » once ten seconds have passed. The dots are never by themselves.
  const words = queue.length ? (current ? W.waitLong : "") : seen > 1 ? W.waitPhotos : seen === 1 ? W.waitPhoto : sentAt && Date.now() - sentAt > 10000 ? W.waitLong : W.waitWords;
  const li = el("li", "chat"), line = el("p", "them waiting"), dots = el("span", "pill"); // its own class: `.dots` is the photo strip's
  li.id = "wait";
  /*comptoir*/ if (seen && !queue.length) li.classList.add("assiette"); // a photo is being read: an empty plate holds the dots
  line.setAttribute("role", "status");
  line.setAttribute("aria-label", words || W.wait);
  dots.setAttribute("aria-hidden", "true");
  dots.append(el("i"), el("i"), el("i"));
  line.appendChild(dots);
  if (words) line.appendChild(el("span", "wait-words", words));
  li.appendChild(line);
  const since = sentAt || (mine && mine.at ? Date.parse(mine.at) : 0);
  if (seen && !queue.length && since && Date.now() - since > 10000) li.appendChild(el("p", "wait-kept", seen > 1 ? W.waitKepts : W.waitKept));
  return li;
}
/**
 * (db37) A row already drawn is kept, its words changed in place: an element made again, or taken out and put back,
 * starts the dots' breathing again, and a turn is asked about every 1.5 s. Gives the row to stand in the thread.
 */
function keptRow(/** @type {Element | null} */ old, /** @type {Element | null} */ now) {
  if (!old || !now) return now;
  /*comptoir*/ old.classList.toggle("assiette", now.classList.contains("assiette"));
  const line = /** @type {Element} */ (old.firstElementChild), next = /** @type {Element} */ (now.firstElementChild);
  const spoken = next.getAttribute("aria-label") || "";
  if (line.getAttribute("aria-label") !== spoken) line.setAttribute("aria-label", spoken);
  for (const [at, from, mine] of /** @type {const} */ ([[line, next, ".wait-words"], [old, now, ".wait-kept"]])) {
    const said = at.querySelector(mine), says = from.querySelector(mine);
    if (said && says) { if (said.textContent !== says.textContent) said.textContent = says.textContent; }
    else if (says) at.appendChild(says);
    else said?.remove();
  }
  return old;
}
function waiting() {
  const old = document.getElementById("wait"), now = waitingRow();
  if (old && now) keptRow(old, now);
  else if (old) old.remove();
  else if (now) {
    // The dots bring her to the end only from the end: never from a card she has just touched, nor from what she reads.
    catchUp();
    const end = near && !holding() && !found;
    thread.appendChild(now);
    if (end) scroller.scrollTop = scroller.scrollHeight;
    nearEnd();
  }
}

/**
 * One read of her thread at a time. A read asked while one is in flight may be about something
 * newer than that read began with — her message just stored, its turn — so one more read follows it, and the caller
 * waits for that one.
 */
let inFlight = /** @type {Promise<void> | null} */ (null), overtaken = false;
/** What the reads asked meanwhile were each to bring: one read each, since a read is made around one thing — none takes another's place. */
const wanted = /** @type {string[]} */ ([]);
/** What a read asks. The page holds her thread from one message to its end, without a hole, and every
 * answer replaces all of it: so a read names the first message held, and only the beginning moves. `up`: forty messages
 * more above. `around`: from a little before that thing, if it stands higher. `end`: the last forty again.
 * @typedef {{ up?: boolean, around?: string, end?: boolean }} Ask
 */
function readThread(/** @type {Ask} */ ask) {
  const first = ask.end ? undefined : messages[0];
  // The page says whether it draws the microphone: on the first read of an empty thread the server writes the
  // welcome's third line in the matching wording. The page draws the stored words and no other.
  // `part`: this page can hold a part of her thread; without it the server gives everything (her.ts). `souhaits`: it draws the card of a wish.
  return api("thread?micro=" + (Speech ? "1" : "0") + "&part=1&souhaits=1" + (first ? "&from=" + first.id : "") + (ask.up ? "&older=1" : "") + (ask.around ? "&around=" + ask.around : ""))
    .then((r) => { if (!r.ok) throw answered("thread", r.status); return r.json(); });
}
/** @returns {Promise<void>} */
function load(/** @type {Ask} */ ask = {}) {
  if (inFlight) { overtaken = true; if (ask.around && !wanted.includes(ask.around)) wanted.push(ask.around); return inFlight; }
  const mark = avisMark, confirmed = early?.answered ? early : null; // begun after her last touch was answered: this read knows its line
  above = null; // older messages on their way, or waiting for her to rest: this answer replaces them, and they are asked for again
  const own = readThread(ask).then((j) => take(j, mark, confirmed));
  /** @returns {Promise<void> | null} */
  const next = () => {
    inFlight = null;
    if (overtaken) { const around = wanted.shift(); overtaken = wanted.length > 0; return load(around ? { around } : {}); }
    climb();
    return null;
  };
  // Who asked meanwhile is answered by the read that follows, whatever became of this one; who asked for this one, by both.
  inFlight = own.then(() => next() ?? undefined, (err) => { const then = next(); if (then) return then; throw err; });
  return inFlight.then(() => own);
}
/** One answer, in place of all the page held. `up`: it was asked for what stands above. */
function take(/** @type {any} */ j, /** @type {number} */ mark, /** @type {Asked | null} */ confirmed, up = false) {
    const known = new Set(messages.map((m) => m.id));
    // What is new stands after the last message the page held: what is older, brought from above, lands her nowhere.
    const last = /** @type {Message[]} */ (j.messages).reduce((at, m, i) => (known.has(m.id) ? i : at), -1);
    const fresh = /** @type {Message[]} */ (j.messages).find((m, i) => i > last && m.who === "chat" && !known.has(m.id));
    if (fresh && listening) micStep(listening, "a reply landed"); // (the microphone's record: her thread is drawn again while it listens)
    const shown = new Set(cards.map((c) => c.id));
    const card = /** @type {Card[]} */ (j.cards || []).find((c) => !shown.has(c.id) && (last < 0 || c.at >= j.messages[last].at));
    if (last < 0) held = null; // nothing of what she had before her is here any more: there is no place to keep, and the first new reply is shown
    messages = j.messages;
    clockAhead = Date.parse(j.now) - Date.now() || 0;
    older = !!j.older;
    olderFailed = false;
    if (!older && olderAsked) olderDone(); // another read brought all there was: her touch on the row waits for nothing
    cards = j.cards || [];
    looks = j.looks || [];
    wishAsks = j.wishAsks || [];
    corrects = j.corrects || {};
    recalls = j.recalls || {};
    if (confirmed && confirmed === early) early = null;
    // A message stored whose answer was lost is in the thread already: it is not shown a second time as « pas encore
    // envoyé » while its resend is on its way (the review's n8).
    for (const u of queue) for (const part of u.parts) if (inThread(u, part)) part.stored = true;
    if (!avis || !j.avis || avis.message !== j.avis.message) { avisLine = ""; reasonsOpen = false; } // the row has moved to a newer reply
    // One record for one reply, the one the row on her screen holds: a read never puts another in its
    // place, or closing the reasons drew the thumb from a record her touch had not reached — not given, though it was
    // stored. And a read begun before her touch was stored knows less than her page: its thumb is left aside.
    if (avis && j.avis && avis.message === j.avis.message) { if (!avisGoing && mark === avisMark) avis.value = j.avis.value; } else avis = j.avis || null;
    // THE LAST RESORT. A turn this page was told of — by her send, a tap, or an earlier read — is let go
    // only once this read shows something of it: a line of the chat's in that turn. Told of neither a running turn
    // nor any line of it, the page reads her thread again, a few times and spaced out, before it stops asking: the
    // answer may have been read as the turn ended. Tied to that one turn, never a timer for ever.
    const told = current || owed;
    current = j.turn;
    // A MESSAGE OF HERS WITH NOTHING AFTER IT IS A WAIT, whoever sent it and whatever this page was told:
    // when the last thing in her thread is a message of hers and no line of the chat's follows, the page draws the
    // waiting and keeps reading, on the last resort's rhythm, until a line arrives — or until the five minutes that
    // cut a turn have passed since that message, by the site's own clock. It covers a second device, a reload, and a
    // read that fell between her message being stored and its turn being opened.
    const lastOne = /** @type {Message | undefined} */ (j.messages[j.messages.length - 1]);
    alone = !current && !!lastOne && lastOne.who === "elle" && Date.parse(j.now) - Date.parse(lastOne.at) < ALONE_MS;
    clearTimeout(aloneTimer);
    if (alone && lastOne) {
      if (aloneFor !== lastOne.id) { aloneFor = lastOne.id; aloneReads = 0; }
      const wait = READ_AGAIN_MS[Math.min(aloneReads++, READ_AGAIN_MS.length - 1)];
      aloneTimer = setTimeout(() => { if (alone && !current && document.visibilityState === "visible") load().catch(() => { readAgain(0); }); }, wait);
      owed = null;
    } else if (told && !current && !(/** @type {Message[]} */ (j.messages)).some((m) => m.who === "chat" && m.turn === told)) {
      if (owed !== told) { owed = told; owedReads = 0; }
      if (owedReads < READ_AGAIN_MS.length) {
        const wait = READ_AGAIN_MS[owedReads++];
        setTimeout(() => { if (owed === told && !current && document.visibilityState === "visible") load().catch(() => {}); }, wait);
      } else owed = null;
    } else owed = null;
    // The read made a moment after a turn's end changes nothing she sees when the site wrote nothing more: with the
    // very same answer as the one drawn, her thread is not drawn again — her view and what she touched stay as they are.
    const answer = JSON.stringify({ ...j, now: undefined }), same = answer === drawnAnswer; // (all of it but the site's clock, which every answer changes)
    drawnAnswer = answer;
    if (afterEnd && same) { afterEnd = false; return; }
    afterEnd = false;
    drawTodo(j.todo || []);
    drawWishes(j.wishes || 0);
    // A new reply is brought to the top of the view; a card made by a tap alone, with no reply, is itself brought there.
    draw(opened && fresh ? fresh.id : null, opened && !fresh && card ? card.id : null, up && !fresh && !card);
    tappedAgain = "";
    // Any read that works clears the line of a read that failed, when nothing of hers is still waiting to leave.
    if (!sendFailed && !photoStuck()) unsay("offline");
}

// --- going up her thread: older messages come before she reaches them, and are drawn only while she rests

/** Whether something of her thread stands above what the page holds; whether she asked for it by a touch, and whether the last asking failed. */
let older = false, olderAsked = false, olderFailed = false;
/** The older messages on their way — then `draw`, once they are here and wait for her to rest. One at a time. */
let above = /** @type {{ draw: (() => void) | null } | null} */ (null);
/** Her fingers on the thread, when it last moved, and the next look at whether she rests. */
let fingers = 0, movedAt = 0, restTimer = 0;
const REST_MS = 150;
/** The first row of the thread while something stands above: one node for the page's life, so its pressed ground outlives a drawing. */
const olderRow = el("li", "chat"), olderButton = /** @type {HTMLButtonElement} */ (el("button", "older", W.older));
olderButton.type = "button";
olderButton.addEventListener("click", () => { olderAsked = true; going()?.hold?.(olderButton); climb(); drawAbove(); });
olderRow.appendChild(olderButton);

/** Asks for what stands above, once less than two views of it are left — or at her touch, at once. A read that fails by itself says nothing: the row stays. */
function climb() {
  if (!older || !opened || above || inFlight || (!olderAsked && (olderFailed || scroller.scrollTop >= 2 * scroller.clientHeight))) return;
  const mine = above = { draw: /** @type {(() => void) | null} */ (null) }, mark = avisMark, confirmed = early?.answered ? early : null;
  readThread({ up: true }).then((j) => {
    if (above !== mine) return;
    mine.draw = () => take(j, mark, confirmed, true);
    drawAbove();
  }).catch(() => {
    if (above !== mine) return;
    above = null;
    olderFailed = true;
    if (olderAsked) { olderDone(); say("tap", W.tapFailed); }
  });
}
function olderDone() { olderAsked = false; going()?.release?.(olderButton); }
/** Drawn when no finger is on her thread, nothing has moved for a moment, and no button there waits for its answer; at once when she touched the row. */
function drawAbove() {
  clearTimeout(restTimer);
  if (!above || !above.draw) return;
  if (!olderAsked && (fingers || Date.now() - movedAt < REST_MS || thread.querySelector(".going"))) { restTimer = setTimeout(drawAbove, REST_MS); return; }
  const now = above.draw, first = messages[0].id;
  above = null;
  if (olderAsked) { olderDone(); unsay("tap"); }
  now();
  if (messages[0]?.id === first) olderFailed = true; // nothing older came: not asked again by itself before another read
  placedAt = heights();
  climb();
}
/** The thread's height and its view's, as the drawing above her left them: nothing has grown since, so nothing is put back at the end. */
let placedAt = "";
const heights = () => scroller.scrollHeight + " " + scroller.clientHeight;
/** The finger is followed on what it touched: a drawing may take that away, and its end then reaches nothing else. */
const lifted = (/** @type {TouchEvent} */ e) => { fingers = e.touches.length; };
scroller.addEventListener("touchstart", (e) => {
  fingers = e.touches.length;
  for (const end of /** @type {const} */ (["touchend", "touchcancel"])) /** @type {HTMLElement} */ (e.target).addEventListener(end, lifted, { passive: true });
}, { passive: true });
scroller.addEventListener("scroll", () => { movedAt = Date.now(); climb(); }, { passive: true, capture: true }); // (captured: a card's photos still sliding are a movement too)
document.addEventListener("visibilitychange", () => { fingers = 0; });

const READ_AGAIN_MS = [2000, 5000, 10000, 20000];
const AFTER_END_MS = 2000;
/** The turn this page was told of and has seen nothing of yet, and how many times it has read again for it. */
let owed = /** @type {string | null} */ (null), owedReads = 0;
/** Her last message stands with no line of the chat's after it: which message, how many reads since, the next read's timer. */
let alone = false, aloneFor = /** @type {string | null} */ (null), aloneReads = 0, aloneTimer = 0;
/** The five minutes that cut a turn, and half a minute for the cut's own line to be written. */
const ALONE_MS = 5 * 60000 + 30000;
/** The last answer drawn, as text; and whether the read in flight is the one made a moment after a turn's end. */
let drawnAnswer = "", afterEnd = false;
function readAgain(/** @type {number} */ n, /** @type {Ask} */ ask = {}) {
  if (n >= READ_AGAIN_MS.length) return;
  setTimeout(() => { load(ask).catch(() => readAgain(n + 1, ask)); }, READ_AGAIN_MS[n]);
}
/** She comes from a recipe's public page, by « Corriger cette recette »: the address carries that
 * recipe's public slug. Her page, open and signed in, makes the card's own « Corriger » for it — the line and
 * its chip above her box, the card in her view — then takes the slug off its address, so a reload does not repeat it. A slug that
 * names nothing: her kitchen at its end, as on any opening. The cursor is NOT put in her box: she came by a link, the
 * phone would raise no keyboard, and a box in focus with no keyboard is worse than a box at rest.
 * By « Poser une question » (`?question=`) it is the same to the letter, but for the call, whose line asks for her question.
 */
const cameBy = new URLSearchParams(location.search), cameTo = cameBy.has("question") ? "question" : "corriger";
let arriving = cameBy.get(cameTo === "question" ? "question" : "recette");
/** She came by that link while messages of hers were still to leave: they go first, then the page asks for the recipe by itself, once. */
let arrival = /** @type {{ slug: string, ahead: Unsent[] } | null} */ (null);
const cleanAddress = () => { try { history.replaceState(null, "", location.pathname); } catch (_) { /* the address stays: the call is not repeated in this page's life */ } };
/** She has gone on — a message, a label, a card's button — or what waited has come back to her box: the recipe is not asked for any more, now or at a later opening. */
function arrivalOver() {
  if (!arrival) return;
  arrival = null;
  cleanAddress();
}
/** Asked each time a message has left, or has not. One that came back refused is in her box: it is not about this recipe, and no label goes above it. */
function arrivalDue() {
  if (!arrival || arrival.ahead.some((u) => queue.includes(u))) return;
  const { slug, ahead } = arrival;
  if (ahead.some((u) => u.parts.some((p) => !p.stored))) { arrivalOver(); return; }
  arrival = null;
  correctThis(slug, true).catch(() => { readAgain(0); });
}
function arrive() {
  const slug = arriving;
  arriving = null;
  if (!slug) return Promise.resolve();
  if (!queue.length) return correctThis(slug, false);
  // An older message of hers leaves first, as before any touch: it is not about this recipe. Until it has, its own line alone is above her box.
  arrival = { slug, ahead: [...queue] };
  sendFailed = false;
  push();
  return Promise.resolve();
}
/** `late`: she has been on her page meanwhile, and her view is moved only if she is at its end, her box empty and at rest. */
function correctThis(/** @type {string} */ slug, /** @type {boolean} */ late) {
  // A call that did not get through is said, and the address is kept: opened again, the page asks again.
  // What to touch again is on the page before: never « Touche encore une fois. ».
  const failed = (/** @type {string} */ words) => { say("tap", words); };
  return api("recette/" + encodeURIComponent(slug) + "/" + cameTo, { method: "POST" }).then((r) => {
    if (!r.ok && !answered(cameTo, r.status).refused) { failed(W.siteFault); return undefined; }
    cleanAddress();
    if (!r.ok) return undefined;
    const still = !late || (near && !holding() && blank(text.value) && !picked.length && document.activeElement !== text);
    // The card she comes about, by its top, its name above her box; her thread's end where it is not drawn.
    return load().then(() => { const a = asking(); return still && a && a.about.card ? bring(a.about.card, landByTop) : undefined; });
  }, () => failed(W.noNetwork));
}
/** She comes from an example's page, by « En faire ma recette »: the site has made her copy, and the address
 * carries its card. Her page shows it by its foot, « Publier » in view, wherever it stands in her thread; then the address
 * is cleaned, so that a reload lands her where any opening does. Nothing is written by this page.
 */
let madeHers = (/^[0-9a-f]{32}$/.exec(new URLSearchParams(location.search).get("carte") || "") || [null])[0];
function showCopy() {
  const card = madeHers;
  madeHers = null;
  if (!card) return Promise.resolve();
  cleanAddress();
  return bring(card, landByFoot);
}
/** The first read. When it fails the line above the box says so, and it is read again every 20 s and on her return (§6, v2.15). */
function open() {
  const begin = () => {
    opened = true; siteFault = false;
    lostStands(); // said on a page that opened well: once read, the next opening does not say it again
    takeOutAgain();
    // Her touch is stored and the read after it failed: read again, and what follows an opening — a message that waits to leave — is not held back.
    return arrive().then(showCopy).catch(() => { readAgain(0); }).finally(climb);
  };
  return load(landOnLook || madeHers ? { around: landOnLook || madeHers || "" } : {}).then(begin, (err) => {
    if (messages.length) return opened ? undefined : begin(); // a read asked meanwhile brought her thread: her page is open
    siteFault = / 5\d\d$/.test(String(err && err.message)); // `answered` writes the status last
    sayOffline();
    report("erreur", { message: String(err && err.message) });
    return undefined;
  });
}
function poll() {
  const id = current;
  if (!id || reading) return Promise.resolve();
  reading = true;
  return api("turn/" + id).then((r) => r.json()).then((j) => {
    if (j.status === "en cours") { waiting(); return; }
    // (The review of the hand-over, fix 4) `current` is NOT cleared here: the thread's read sets it — to nothing, or
    // to the turn opened with this one's end. Cleared here, one failed read of the thread left the dots drawn and
    // nothing asking any more; kept, the next poll finds the turn ended again and reads again.
    if (sentAt) { report("durée", { turn: id, ms: Date.now() - sentAt }); sentAt = 0; }
    // (m1) A read that fails here is made again: the turn is over, so nothing else would ask, and the dots would stay. One more read a moment after a turn's end: what the site writes right after it — the reminder's
    // line « … attend encore ton « Publier ». » — is otherwise shown only at her next read.
    return load().then(() => { setTimeout(() => { if (!current && !inFlight && document.visibilityState === "visible") { afterEnd = true; load().catch(() => {}); } }, AFTER_END_MS); }, () => { readAgain(0); });
  }).finally(() => { reading = false; });
}

// --- the photo's redraw (§6): JPEG, long edge 2,048 px, upright, no tags. One way is the whole of decode, draw and
// encode; when its result is nothing, at whichever step, the next way is tried. The `photo` event says which worked.

function toJpeg(/** @type {HTMLCanvasElement} */ canvas, /** @type {number} */ quality, /** @type {string[]} */ why) {
  return new Promise((/** @type {(b: Blob | null) => void} */ done) => {
    const viaUrl = () => {
      try {
        const url = canvas.toDataURL("image/jpeg", quality), head = "data:image/jpeg;base64,";
        if (url.indexOf(head) !== 0) { why.push("toDataURL: not a JPEG"); return done(null); }
        const bin = atob(url.slice(head.length)), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        done(new Blob([bytes], { type: "image/jpeg" }));
      } catch (e) { why.push("toDataURL: " + (e instanceof Error ? e.message : e)); done(null); }
    };
    try {
      canvas.toBlob((b) => {
        if (b && b.type === "image/jpeg") return done(b);
        why.push("toBlob: " + (b ? b.type : "nothing")); viaUrl();
      }, "image/jpeg", quality);
    } catch (e) { why.push("toBlob: " + (e instanceof Error ? e.message : e)); viaUrl(); }
  });
}
/** @typedef {{ how: string, source: CanvasImageSource, width: number, height: number, close: () => void }} Decoded */
function viaImg(/** @type {File} */ file) {
  return new Promise((/** @type {(d: Decoded) => void} */ done, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => done({ how: "img", source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error("no image")); };
    img.src = url;
  });
}
function viaBitmap(/** @type {File} */ file, /** @type {ImageBitmapOptions | null} */ options, /** @type {string} */ how) {
  if (!window.createImageBitmap) return Promise.reject(new Error("no createImageBitmap"));
  return (options ? createImageBitmap(file, options) : createImageBitmap(file)).then((bmp) =>
    /** @type {Decoded} */ ({ how, source: bmp, width: bmp.width, height: bmp.height, close: () => { if (bmp.close) bmp.close(); } }));
}
function oneWay(/** @type {Promise<Decoded>} */ decoded, /** @type {Record<string, any>} */ seen, /** @type {string[]} */ why) {
  return decoded.then((d) => {
    if (!(d && d.width > 0 && d.height > 0)) { why.push("empty"); return null; }
    seen.width = d.width; seen.height = d.height;
    const scale = Math.min(1, 2048 / Math.max(d.width, d.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(d.width * scale));
    canvas.height = Math.max(1, Math.round(d.height * scale));
    /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d")).drawImage(d.source, 0, 0, canvas.width, canvas.height);
    d.close();
    return toJpeg(canvas, 0.92, why).then((b) => (b && b.size > 5000000 ? toJpeg(canvas, 0.8, why) : b))
      .then((b) => { if (b) seen.how = d.how; return b; });
  }).catch((e) => { why.push(String(e && e.message)); return null; });
}
/** How long one way of the redraw may take before the next is tried. */
const WAY_MS = 20000;
function redraw(/** @type {File} */ file, /** @type {Record<string, any>} */ seen) {
  const why = seen.why = /** @type {string[]} */ ([]);
  const ways = [
    () => viaBitmap(file, { imageOrientation: "from-image" }, "bitmap-upright"),
    () => viaBitmap(file, null, "bitmap"),
    () => viaImg(file),
  ];
  /** @type {(i: number) => Promise<Blob | null>} */
  const next = (i) => {
    if (i >= ways.length) return Promise.resolve(null);
    // Each way has 20 s: one that never answers falls to the next, and at last to a dead tile — not to a
    // ring that turns for ever with every later photo waiting behind it. A way writes in a record of its own, copied
    // when it ends in time: what one says after its 20 s is written nowhere.
    const mine = /** @type {Record<string, any>} */ ({}), said = /** @type {string[]} */ ([]);
    let timer = 0;
    const late = new Promise((/** @type {(b: Blob | null) => void} */ done) => { timer = setTimeout(() => { said.push("no answer in 20 s"); done(null); }, WAY_MS); });
    return Promise.race([oneWay(new Promise((done) => done(ways[i]())), mine, said), late]).then((b) => {
      clearTimeout(timer);
      why.push("way " + i, ...said);
      Object.assign(seen, mine);
      return b || next(i + 1);
    });
  };
  return next(0);
}
const headOf = (/** @type {Blob} */ blob) => blob.slice(0, 16).arrayBuffer().then((b) => hex(new Uint8Array(b)));
const put = (/** @type {string} */ path, /** @type {Blob} */ body, /** @type {string} */ messageId, /** @type {string} */ type) =>
  api(path, { method: "PUT", headers: { "content-type": type || "application/octet-stream", "x-message-id": messageId }, body }, 120000);

// --- the tray: a photo starts its way the moment it is chosen, one at a time; its tile is the photo itself

/** A tile: the photo, a ring while it goes, and its « × ». */
function tileOf(/** @type {Picked} */ p) {
  const li = /** @type {HTMLLIElement} */ (el("li", "tile going"));
  const img = /** @type {HTMLImageElement} */ (el("img"));
  img.alt = ""; img.width = 60; img.height = 60; img.src = p.url;
  const ring = el("span", "ring");
  ring.setAttribute("role", "img"); ring.setAttribute("aria-label", W.photoSending);
  const out = /** @type {HTMLButtonElement} */ (el("button", "unpick"));
  out.type = "button"; out.setAttribute("aria-label", W.photoRemove);
  out.innerHTML = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1 1 9"/></svg>';
  out.addEventListener("click", () => unpick(p));
  li.append(img, ring, out);
  return li;
}
function settle(/** @type {Picked} */ p, /** @type {Picked['state']} */ state, /** @type {Blob | null} */ shown = null) {
  p.state = state;
  photoFailsSince = 0; // it has arrived, or never will: the next one has its own minute
  p.tile.classList.remove("going");
  const ring = p.tile.querySelector(".ring");
  if (ring) ring.remove();
  if (state === "original" || state === "refused") p.tile.classList.add("dead");
  if (shown) {
    // The tile is drawn from the redrawn photo as soon as there is one: what she sees is what was sent.
    URL.revokeObjectURL(p.url);
    p.url = URL.createObjectURL(shown);
    /** @type {HTMLImageElement} */ (p.tile.querySelector("img")).src = p.url;
  }
  if (p.file) keepDraft(); // a photo of this page's has settled: the tray as it now stands is what a reload brings back
  refresh();
}
/** The line for the photos of this pick that did not pass: one line, never one a photo (§6, v2.9, v2.20). */
function badLine() {
  const bad = picked.filter((p) => p.state === "original" || p.state === "refused").length;
  if (bad) say("photo", bad > 1 ? W.photoKinds : W.photoKind);
  else unsay("photo");
}
/** The arrow, « Photo » and the tray, from what the box holds. The arrow waits while a ring turns (§6, v2.6). */
function refresh() {
  const going = picked.some((p) => p.state === "going");
  const sendable = picked.some((p) => p.state === "stored" || p.state === "original");
  const ready = (!blank(text.value) || sendable) && !going;
  send.disabled = !ready;
  send.classList.toggle("ready", ready);
  if (noteKind === "offline" && going && note.textContent !== photoWaits()) sayOffline(); // a minute has passed, or the box has words now, or none
  quietLine();
  // « Cinq photos, c'est le maximum. » while five are chosen — so the grey of « Photo » has its reason; it
  // never takes the place of another line, and goes at four.
  if (picked.length >= MAX_PHOTOS) { if (!noteKind || noteKind === "full" || QUIET.includes(noteKind)) say("full", W.photoFull); }
  else unsay("full");
  tray.hidden = picked.length === 0;
  const full = picked.length >= MAX_PHOTOS;
  photoButton.classList.toggle("full", full);
  photoInput.disabled = full;
  fit();
}

/** The photo on its way. One she takes away meanwhile goes on alone, and the next does not wait for it. */
let putting = /** @type {Picked | null} */ (null);
/** Sends the next photo still going and not tried since the last round (`resend`) — one that fails never holds the others back: redrawn and stored, or kept as an original when no way redraws it or the server answers 415. */
function nextPhoto() {
  if (putting) return;
  const p = picked.find((x) => x.state === "going" && !x.tries);
  if (!p || !nextId) return;
  putting = p;
  const messageId = nextId, file = /** @type {File} */ (p.file); // a photo still on its way was chosen on this page: its file is here
  /** @type {Record<string, any>} */
  const seen = { photo: p.id, type: file.type, bytes: file.size };
  /** @type {Blob | null} */
  let drawn = null;
  headOf(file).then((h) => { p.unread = 0; return h; }, () => {
    if (Date.now() - (p.unreadAt || 0) >= UNREAD_APART) { p.unread = (p.unread || 0) + 1; p.unreadAt = Date.now(); }
    return "";
  }).then((h) => { seen.head = h; return redraw(file, seen); }).then((jpeg) => {
    seen.redrawn = !!jpeg;
    drawn = jpeg;
    if (!jpeg) return null;
    seen.redrawn_bytes = jpeg.size;
    return headOf(jpeg).then((h) => { seen.redrawn_head = h; return put("photo/" + p.id, jpeg, messageId, "image/jpeg"); });
  }).then((r) => {
    if (r && r.ok) { seen.stored = "photo"; return; }
    if (r) seen.refused = r.status;
    if (r && r.status !== 415) throw answered("photo", r.status);
    return put("original/" + p.id, file, messageId, file.type).then((o) => {
      if (!o.ok) throw answered("original", o.status);
      seen.stored = "original";
    });
  }).then(() => {
    if (!picked.includes(p)) return; // taken away while it went: stored all the same, never deleted
    settle(p, seen.stored === "photo" ? "stored" : "original", seen.stored === "photo" ? drawn : null);
    if (!photoStuck()) unsay("offline");
    report("photo", seen);
  }, (e) => {
    if (!picked.includes(p)) return;
    // The phone cannot read the file: no connection will carry it, and a ring turning for ever would keep « Envoyer » grey over her words.
    const unread = !seen.redrawn && (p.unread || 0) >= MAX_UNREAD;
    if (unread || (e && e.refused)) {
      // A refusal of the photo itself (§6, v2.11): never tried again, nothing sent to originals/; she takes another or sends the rest.
      seen.stored = "refused";
      if (unread) seen.unread = p.unread;
      settle(p, "refused");
      report("photo", seen);
      return;
    }
    // An outage: the ring keeps turning, the line says so, and the same id goes again — nothing has been sent, so nothing can be lost.
    p.tries += 1;
    if (!photoFailsSince) { photoFailsSince = Date.now(); setTimeout(refresh, TOO_LONG + 50); }
    sayOffline();
    // …and it is told, or nobody could read that a photo is going round and round. It goes again every
    // 20 s: the 1st, 2nd, 4th, 8th… failure is reported, each with its number — never a row every 20 s.
    const n = p.outages = (p.outages || 0) + 1;
    if ((n & (n - 1)) === 0) report("erreur", { message: "photo: " + String(e && e.message), photo: p.id, tries: n, redrawn: !!seen.redrawn, why: seen.why, bytes: seen.bytes });
  }).then(() => { if (putting === p) putting = null; badLine(); nextPhoto(); });
}

/** Her choice of photos: a second pick adds to the first, five in all; the sixth is not taken and `photo.max` says so. */
function pick() {
  const files = Array.from(photoInput.files || []);
  photoInput.value = ""; // emptied once its files are read, so the same photo can be chosen twice
  if (!files.length) { report("photo sans choix", { how: "empty" }); return; }
  const room = MAX_PHOTOS - picked.length;
  if (!nextId) nextId = newId();
  for (const file of files.slice(0, room)) {
    /** @type {Picked} */
    const p = { id: newId(), file, state: "going", url: URL.createObjectURL(file), tile: /** @type {any} */ (null), tries: 0 };
    p.tile = tileOf(p);
    picked.push(p);
    tray.appendChild(p.tile);
  }
  photoLost = false;
  unsay("lost");
  if (noteKind === "offline") sayOffline();
  keepDraft(); // that a photo is on its way is kept from now: the page may be closed before it arrives
  if (files.length > room) say("max", W.photoMax);
  else unsay("max");
  refresh();
  nextPhoto();
}
/** « × »: the tile goes; a photo already stored stays stored, and an event records it (§6). */
function unpick(/** @type {Picked} */ p) {
  picked = picked.filter((x) => x !== p);
  p.tile.remove();
  URL.revokeObjectURL(p.url);
  // Recorded whatever its state: a photo taken away while still on its way may yet be stored, and would otherwise
  // have no event of its own (the review's n4).
  report("photo retirée", { photo: p.id, state: p.state });
  if (!picked.length) nextId = null;
  if (putting === p) putting = null;
  keepDraft();
  // The photo that had not left is taken away: its line goes with it, or gives way to her words' if they still wait.
  if (p.outages) photoFailsSince = 0;
  if (noteKind === "offline") { if (photoStuck() || sendFailed || !opened) sayOffline(); else unsay("offline"); }
  unsay("max");
  badLine();
  refresh();
  nextPhoto();
}
function emptyTray() {
  for (const p of picked) { p.tile.remove(); URL.revokeObjectURL(p.url); }
  picked = [];
  nextId = null;
}

// --- sending: until « stored », her page keeps it (§6) — one small key, never a photo in it

/** The store of unsent messages is a small list by message id, not one slot: two pages of hers write and read
 * the same list without one erasing the other's message. `keep` writes this page's messages into the list, leaving
 * the others'; `forget` takes one out — only when the server has answered « stored » for that id, or refused it.
 */
const idOf = (/** @type {Unsent} */ u) => u.parts[0].id;
function keep() {
  try {
    const mine = new Set(queue.map(idOf));
    const all = [...kept().filter((u) => !mine.has(idOf(u))), ...queue];
    if (all.length) localStorage.setItem(UNSENT_KEY, JSON.stringify(all));
    else localStorage.removeItem(UNSENT_KEY);
    return true;
  } catch (_) { return false; }
}
function forget(/** @type {string} */ id) {
  try {
    const rest = kept().filter((u) => idOf(u) !== id);
    if (rest.length) localStorage.setItem(UNSENT_KEY, JSON.stringify(rest));
    else localStorage.removeItem(UNSENT_KEY);
  } catch (_) { /* the page's memory still holds what waits */ }
}
/** What another page of hers left waiting joins this page's own: each page sends what it finds. */
function adopt() {
  const mine = new Set(queue.map(idOf));
  for (const u of kept()) if (!mine.has(idOf(u))) { u.waited = true; queue.push(u); }
}

/** What she has said and not yet sent survives a reload: her words in the box are written to the page's store
 * as they change and put back when the page opens again, until she sends or empties them; the tray's photos come back
 * by their ids — each is on the server once its ring has stopped — with no ring. One still on its way cannot come back,
 * the file being this page's alone: `owed` notes it, and the next opening that works says so, once.
 */
function keepDraft() {
  // Words alone have their message's id from the draft on, as a photo has: two pages that send one draft send
  // one message. An emptied box gives it up: what she says next is another message, were it the same words.
  nextId = text.value || picked.length ? nextId || newId() : null;
  try {
    const photos = picked.filter((p) => p.state === "stored" || p.state === "original").map((p) => ({ id: p.id, state: p.state }));
    const owed = photoGoing() || (photoLost && !lostRead);
    draftLabel = unsavedLabel();
    const label = draftLabel && (text.value || photos.length) ? { label: JSON.parse(draftLabel) } : {};
    if (text.value || photos.length || owed) localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: text.value, message: nextId, photos, ...(owed ? { owed } : {}), ...label }));
    else localStorage.removeItem(DRAFT_KEY);
  } catch (_) { /* a store that cannot be written: her words are still in the box */ }
}
function restoreDraft() {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (_) { draft = null; }
  if (!draft || typeof draft !== "object") return;
  if (typeof draft.text === "string" && draft.text) { text.value = draft.text; lastValue = draft.text; }
  nextId = typeof draft.message === "string" && /^[0-9a-f]{32}$/.test(draft.message) ? draft.message : null;
  if (draft.owed === true) { photoLost = true; say(""); }
  const photos = Array.isArray(draft.photos) ? draft.photos.filter((/** @type {any} */ p) => p && /^[0-9a-f]{32}$/.test(p.id) && (p.state === "stored" || p.state === "original")).slice(0, MAX_PHOTOS) : [];
  if (nextId) putBack(photos, nextId);
  const label = draft.label;
  if (label && typeof label.fixed_id === "string" && typeof label.text === "string" && label.about && typeof label.about.card === "string" && typeof label.about.title === "string" && Array.isArray(label.saving?.posts)) askNow(label);
}
/** Photos already stored, in the tray again under their message's id. */
function putBack(/** @type {{ id: string, state: any }[]} */ photos, /** @type {string} */ message) {
  if (!photos.length) return;
  nextId = message;
  for (const kept of photos) {
    /** @type {Picked} */
    const p = { id: kept.id, file: null, state: "going", url: kept.state === "stored" ? base + "photo/" + kept.id + "/720" : "", tile: /** @type {any} */ (null), tries: 0 };
    p.tile = tileOf(p);
    picked.push(p);
    tray.appendChild(p.tile);
    settle(p, kept.state);
  }
  tray.hidden = false;
}
function kept() {
  try {
    const all = JSON.parse(localStorage.getItem(UNSENT_KEY) || "[]");
    return Array.isArray(all) ? /** @type {Unsent[]} */ (all.filter((u) => u && Array.isArray(u.parts) && Array.isArray(u.photos) && Array.isArray(u.unreadable))) : [];
  } catch (_) { return []; }
}

/** Her tap on the arrow: what the box holds becomes her message — shown at once, kept until the server says stored. */
function submit() {
  if (send.disabled) return;
  endListening();
  const words = text.value.trim();
  const photos = picked.filter((p) => p.state === "stored" || p.state === "original").map((p) => p.id);
  const unreadable = picked.filter((p) => p.state === "original").map((p) => p.id);
  if (blank(words) && !photos.length) return;
  // She is never refused for length: a long text goes as several messages in a row, each under its own id.
  const texts = partsOf(blank(words) ? "" : words, W.limit), what = JSON.stringify([texts, photos]);
  // Another page on the same draft may have left other words waiting under its id: these take their own, or `keep` would write over them.
  const taken = [...queue, ...kept()].some((u) => idOf(u) === nextId && JSON.stringify([u.parts.map((p) => p.text), u.photos]) !== what);
  const id = (!taken && nextId) || newId();
  queue.push({ parts: texts.map((t, i) => ({ id: i ? newId() : id, text: t, stored: false })), photos, unreadable, since: Date.now(), ...(early && unsaved(early) ? { saving: early.saving, label: { fixed_id: early.fixed_id, text: early.text, about: early.about, before: early.before } } : {}) }); // the label not saved yet goes with her words, kept as they are
  madeBefore.set(queue[queue.length - 1], touching);
  lastSent = words; lastSentAt = Date.now();
  keep(); // if the page's store cannot be written, the message still waits here, in the page's memory, shown as unsent
  text.value = ""; lastValue = ""; grow();
  emptyTray();
  photoLost = false; unsay("lost");
  keepDraft(); // sent: nothing of it is a draft any more
  unsay("photo"); unsay("max"); unsay("refused"); unsay("tap");
  avisLine = ""; reasonsOpen = false; // the line beside the thumbs stays until her next message
  showEnd = true;
  search.end(); // a message of hers is the end of what she had found
  early = null; touches += 1; // what waited is answered by these words
  arrivalOver();
  draw();
  refresh();
  going()?.hold?.(send); // her message is drawn already; the one sign of waiting shows if the site is slow to take it
  push();
  waiting(); // on its way: the dots, under what `draw` has just drawn
}

/** The touches she made before this message, as they stood when she sent it. */
const madeBefore = /** @type {WeakMap<Unsent, Promise<unknown>>} */ (new WeakMap());
function touchedFirst(/** @type {Unsent} */ u) {
  return Promise.resolve(madeBefore.get(u)).then(() => (u.saving && !u.saving.saved && !u.parts[0].stored ? save(u.saving).then(() => { keep(); }) : undefined));
}
/** Her words never leave without the touch they answer, and that wait has an end: the site itself failing
 * on it three times over at least a minute gives them back to her, the label with them. No connection is never counted —
 * nothing could leave then — nor is it done while she answers something else: her words would stand under that. What she
 * sent after them, under the same label, comes back with them: alone, it would leave first, and about nothing. A message
 * that waits under a label of its own, or photos the tray has no room for: all is held as it is, nothing is let go.
 */
function touchGivenUp(/** @type {any} */ err, /** @type {Unsent} */ u) {
  if (!err || !err.touch || !(err.status >= 500) || !u.label) return false;
  const f = u.failing = u.failing || { n: 0, since: Date.now() };
  f.n += 1;
  return f.n >= 3 && Date.now() - f.since >= TOO_LONG && !early?.fixed_id && !queue.some((q) => q !== u && q.label)
    && queue.reduce((n, q) => n + q.photos.length, picked.length) <= MAX_PHOTOS;
}
/** The site holds other words under this part's id: these are nowhere, and nothing is wrong with them. They
 * take a new id, written on the phone before they leave again; the old one goes from the store after, so a page closed
 * in between never finds the store empty. The id is made from the old one, the words and the photos: two pages that hold
 * the same message reach the same id, and it is stored once.
 */
async function renamed(/** @type {Unsent} */ u, /** @type {{ id: string, text: string }} */ part) {
  const was = part.id, first = part === u.parts[0];
  const made = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([was, part.text, first ? u.photos : []])));
  part.id = hex(new Uint8Array(made).slice(0, 16));
  u.renamed = true;
  keep();
  if (first) { forget(was); thread.querySelector('[data-out="' + was + '"]')?.setAttribute("data-out", part.id); }
  report("erreur", { message: "message 409: a new id", was, message_id: part.id });
}
/** What comes back to her box with a message whose touch the site refused: what she sent after it, up to the
 * first that has a label of its own or whose photos the tray has no room for. A refusal is final: from there on they leave.
 */
function withIt(/** @type {Unsent} */ u) {
  let photos = picked.length + u.photos.length, n = 1;
  while (n < queue.length && !queue[n].label && (photos += queue[n].photos.length) <= MAX_PHOTOS) n += 1;
  return queue.slice(0, n);
}
/** Posts what waits, oldest first, part by part; every part but a message's last with « more », which opens no turn. */
function push() {
  if (sending || !queue.length) return;
  sending = true;
  if (noteKind === "offline") sayOffline(); // a page that did not open said nothing of hers waited: now something does
  const u = queue[0];
  // Her touches first, then the label she wrote under if it is still not saved: her words never leave without it, nor for another recipe.
  const sent = touchedFirst(u).then(() => u.parts.reduce((done, part, i, all) => done.then((/** @type {any} */ first) => {
    if (part.stored) return first;
    const post = () => api("message", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: part.id, text: part.text, photo_ids: i ? [] : u.photos, more: i < all.length - 1 || undefined }),
    });
    return post().then((r) => { return r.status !== 409 || u.renamed ? r : renamed(u, part).then(post); }).then((r) => { if (!r.ok) throw answered("message", r.status); part.stored = true; keep(); return r.json(); })
      .then((j) => (j.turn ? j : first || j));
  }), Promise.resolve(null)));
  sent.then((j) => {
    landed.push(u); queue.shift(); forget(idOf(u)); keep();
    thread.querySelector('[data-out="' + idOf(u) + '"] .unsent')?.remove(); // it has arrived: said at once, not at the next read
    // What had to wait — a send that failed first, or a page closed before it left — says for how long (§12).
    if (u.waited) report("hors ligne", { message: u.parts[0].id, parts: u.parts.length, photos: u.photos.length, waited_ms: u.since ? Date.now() - u.since : null });
    sendFailed = false; sentAt = Date.now();
    if (!photoStuck()) unsay("offline");
    current = (j && j.turn) || current;
    // Her message is stored: a thread read that fails now never holds the queue — and is read again, a few times and
    // spaced out, until it shows. A photo sent alone opens no turn, so nothing else would poll: it kept saying « pas
    // encore envoyé » though the site had it. One that had waited may be stored since long, its answer lost: it is then looked for where it stands.
    const ask = u.waited ? { around: u.parts[0].id } : {};
    return load(ask).catch(() => { readAgain(0, ask); });
  }, (err) => {
    const label = touchGivenUp(err, u) ? u.label : undefined;
    let left = 0; // the photos given back that her box had no room for: told in the report alone
    if (label || (err && err.refused)) {
      // Refused: the message is let go; her words go back into the box — never kept as unsent — before what she
      // has typed since; the parts already stored are hers on the server and do not come back.
      const off = !label && err.touch, all = label ? [...queue] : off ? withIt(u) : [u];
      const back = all.map((q) => q.parts.filter((p) => !p.stored).map((p) => p.text).join(" ")).filter(Boolean).join("\n");
      queue = queue.filter((q) => !all.includes(q)); for (const q of all) forget(idOf(q)); keep(); sendFailed = false;
      text.value = (back + " " + text.value.trim()).trim(); lastValue = text.value; grow(); keepDraft();
      if (listening) dictationTyped(run, text.value); // what comes back while it listens stays, as what she types does
      // Her photos come back with her words, unless the message's first part — the one that holds them — is stored. As many as the
      // box has room for beside those she has chosen since; under a new id: the site may hold other words under this one.
      const photos = all.flatMap((q) => (q.parts[0].stored ? [] : q.photos.map((p) => ({ id: p, state: q.unreadable.includes(p) ? "original" : "stored" }))));
      left = Math.max(0, picked.length + photos.length - MAX_PHOTOS);
      putBack(photos.slice(0, MAX_PHOTOS - picked.length), nextId || newId());
      keepDraft();
      if (label) askNow({ ...label, saving: u.saving }); // still hers to answer, or to take off by its cross
      if (off) {
        // Every question that waited before the refused touch, or was touched since, is taken back before anything leaves: her box, or what waits behind.
        const on = [...new Set([...(u.label?.before || []), ...waitingCards()])].filter(Boolean), next = queue[0];
        if (next) { next.saving = { posts: [...takeBacks(on.filter((c) => c !== next.label?.about.card)), ...(next.saving && !next.saving.saved ? next.saving.posts : [])] }; keep(); }
        unasked(on);
        load().catch(() => { readAgain(0); });
      }
      say("refused", err.touch ? W.tapFailed : W.refused);
      draw();
    } else { sendFailed = true; u.waited = true; keep(); sayOffline(); }
    report("erreur", { message: String(err && err.message), message_id: u.parts[0].id, photos: u.photos, ...(left ? { left_out: left } : {}) });
  }).then(() => { going()?.release?.(send); sending = false; refresh(); if (queue.length && !sendFailed) push(); waiting(); arrivalDue(); });
}
/** What still waits goes again by itself: her message, then any photo whose put met an outage. */
function resend() {
  adopt();
  push();
  for (const p of picked) p.tries = 0;
  nextPhoto();
}

// --- the box: it grows with her words, five lines at most and never more than fit above the keyboard; Return never sends on a touch screen

/** How many lines of hers the box may show, how high one is, and how close the rest of it stands: five, or fewer where her screen has not the room. */
let shows = "";
/**
 * What gives way before the last lines of her words: the blanks of the box; then its buttons' spare height, the second row of her bar, and « Cinq photos, c'est le maximum. », which is no fault.
 * The last two are for a fault told over what she is answering, and for her one line alone: the question's words, then its label. Only what is drawn: her answer still goes to that recipe.
 */
const CLOSER = ["", "closer", "closer closest", "closer closest wordless", "closer closest wordless nameless"];
/** How close the box stood while it was empty, and among what: her first letter takes away how to speak, or « C'est prêt… », and the room it frees never moves her words in her view. */
let empty = { among: "", how: 0 };
/**
 * « Photo » and « Envoyer » are always whole: her words have what the visible height leaves once her bar and all the rest of
 * the box — a line, a question, her photos, the buttons — have theirs; whole lines, two at least, one where two do not fit.
 * Measured each time, never a table of phones. The thread between has given its place by then.
 */
function roomFor() {
  const shell = /** @type {HTMLElement} */ (form.parentElement), vv = window.visualViewport, cs = getComputedStyle(text), line = parseFloat(cs.lineHeight), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const top = shell.getBoundingClientRect().top + window.scrollY, seen = vv ? vv.height * (vv.scale || 1) - top : Infinity; // the window can be taller than what is seen, with no strip hidden
  const tall = Math.min(shell.clientHeight - parseFloat(getComputedStyle(shell).paddingBottom), seen) - toEnd.offsetHeight + 0.5, bar = /** @type {HTMLElement} */ (shell.querySelector(".ehead"));
  const close = (/** @type {number} */ how) => { form.classList.remove(...CLOSER[4].split(" ")); if (how) form.classList.add(...CLOSER[how].split(" ")); };
  const fault = !note.hidden && noteKind !== "full" && !QUIET.includes(noteKind), most = fault && askDrawn ? 5 : 3, none = blank(text.value);
  // What is round her words, but for how to speak and the two quiet lines, which go with a letter: while it is the same, the box stays as close as it stood empty.
  const among = [Math.round(tall + toEnd.offsetHeight), window.innerWidth, line, picked.length, askDrawn, fault ? note.textContent : noteKind === "full"].join(" ");
  let one = -1, lines = 1; // the least that lets two lines in, or one where nothing lets two in
  for (let how = !none && empty.among === among ? empty.how : 0; how < most && !(how > 2 && one >= 0); how++) {
    close(how);
    const left = tall - bar.offsetHeight - form.getBoundingClientRect().height + text.getBoundingClientRect().height, fits = Math.min(5, Math.floor((left - pad) / line));
    if (fits > 1) { one = how; lines = fits; break; }
    if (one < 0 && left >= Math.max(line + pad, parseFloat(cs.minHeight))) one = how;
  }
  if (one < 0) one = most - 1;
  close(one);
  if (none) empty = { among, how: one };
  return [lines, line, CLOSER[one]].join(" ");
}
/** The room worked out again: the keyboard, her photos, a line of the box, the phone turned. Her place in the thread and her line in the box are kept. */
function fit() {
  const top = scroller.scrollTop;
  if (roomFor() === shows) { if (scroller.scrollTop !== top) scroller.scrollTop = top; return; }
  resize(near && !found && !(onlyWelcome() && holding()));
  caretSeen();
}
/** The line she is writing, brought into the box when it has become shorter — the browser does it only as she types. */
function caretSeen() {
  if (text.selectionEnd === text.value.length || text.scrollHeight <= text.clientHeight + 1) return; // `melt` has her at the foot
  const cs = getComputedStyle(text), copy = el("div", ""), mark = el("span", "", "\u200b"), line = parseFloat(cs.lineHeight);
  copy.style.cssText = "position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;padding:" + cs.padding + ";font:" + cs.font + ";letter-spacing:" + cs.letterSpacing + ";line-height:" + cs.lineHeight + ";width:" + text.clientWidth + "px;box-sizing:border-box";
  copy.append(text.value.slice(0, text.selectionEnd), mark);
  document.body.append(copy);
  const top = mark.offsetTop;
  copy.remove();
  text.scrollTop = Math.max(top + line + parseFloat(cs.paddingBottom) - text.clientHeight, Math.min(text.scrollTop, top - parseFloat(cs.paddingTop)));
}

function grow() {
  // Measuring the field means making it one line tall for an instant: in WebKit that pulls the thread's place down
  // and fires a scroll, which read her as no longer at the end by the fourth line — her last message ended 78 px
  // under the box. Her place is taken before the measure and put back after it.
  // Read here, never remembered: `near` is only as fresh as the last scroll the browser has told the page of, and a
  // key can come before that — her place changed and the box typed into within one frame put her back at the end,
  // hundreds of pixels from what she was reading.
  nearEnd();
  resize(near && !found && !(onlyWelcome() && holding())); // (the welcome shown from its top stays there while she writes)
}
/** The box at the height of her words, the thread at its end or where she was. */
function resize(/** @type {boolean} */ end) {
  const top = scroller.scrollTop, wish = end || holding() ? wishLast() : null;
  speaks(); // how to speak leaves with her first word, before the room is measured
  shows = roomFor();
  const cs = getComputedStyle(text);
  text.style.maxHeight = parseInt(shows, 10) * parseFloat(cs.lineHeight) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + "px"; // then it scrolls inside
  text.style.height = "auto";
  const most = parseFloat(getComputedStyle(text).maxHeight);
  text.style.height = Math.min(text.scrollHeight, most) + "px";
  melt();
  scroller.scrollTop = end ? scroller.scrollHeight : top;
  if (wish) landWish(wish); // the keyboard has just come over it
  nearEnd();
}
/**
 * The line with her caret is whole. Writing at the end of more lines than
 * it shows, the box is scrolled to its very foot — the browser stops as soon as the caret shows, a few pixels short —
 * and the top of her words melts into the card. With her caret anywhere else nothing melts: the line she is on may be
 * the top one.
 */
function melt() {
  const most = parseFloat(getComputedStyle(text).maxHeight);
  const atEnd = text.selectionEnd === text.value.length;
  const more = text.scrollHeight > most + 1;
  if (more && atEnd) text.scrollTop = text.scrollHeight;
  text.classList.toggle("more", more && atEnd);
}
for (const moved of ["keyup", "pointerup", "select", "focus"]) text.addEventListener(moved, melt);
text.addEventListener("input", (e) => {
  const typedOne = e instanceof InputEvent && e.inputType === "insertText" && !!e.data && e.data.length === 1;
  // For 30 s after a send, words the iPhone's dictation writes back into the emptied box are taken off again.
  if (lastSent && Date.now() - lastSentAt < REFILL_MS) {
    const cut = afterRefill(text.value, lastValue, lastSent, typedOne);
    if (cut !== null) {
      // Once for that send: a second arrival of the same words is hers, and stays. Each removal is
      // recorded by its lengths alone, no word: the records say how often this acts, and on what size.
      report("reprise", { sent: lastSent.length, words: lastSent.trim().split(/\s+/).length, kept: cut.length, after_ms: Date.now() - lastSentAt });
      text.value = cut;
      lastSent = "";
    }
  }
  lastValue = text.value;
  if (listening) dictationTyped(run, text.value); // what she types while it listens stays
  grow();
  refresh();
  quietLine(true);
  keepDraft();
});
text.addEventListener("keydown", (e) => {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (e.key === "Enter" && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); submit(); }
});
form.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
photoInput.addEventListener("change", pick);
// « Photo » touched and nothing chosen: the phone's sheet closed — or a choice that came with no file (`pick`).
// Told to the site; nothing she sees. A touch followed by neither is « not known »: Safari sends `cancel` only since 16.4.
photoInput.addEventListener("cancel", () => report("photo sans choix", { how: "cancel" }));
// (on the input, not its label: a tap on the label reaches the label twice, the input once)
photoInput.addEventListener("click", () => report("tap", { tap: "photo", chosen: picked.length }));

// --- the microphone: the phone's own speech service, in French; nothing is ever
// sent by voice alone; where the iPhone offers no service the button is not drawn and the keyboard's key remains.

// THE ONE TEST that decides whether the microphone is drawn: the service exists AND this is not an iPhone
// or an iPad — there her voice is the keyboard's own microphone. `Speech` is the service only where « Parler » is
// drawn; every other place of this page reads it, so none offers a listening the button does not.
const SpeechService = /** @type {any} */ (window).webkitSpeechRecognition || /** @type {any} */ (window).SpeechRecognition;
const Speech = drawsMicrophone({ service: !!SpeechService, userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints || 0 }) ? SpeechService : null;
/** @type {any} */
let listening = null;
let run = dictationStart("");
// --- RECORDS ONLY.
// What the phone's speech service really does at each listening is told to the site: for every recogniser the page
// makes, its number in this page's life, what ended the one before and how long ago, whether her section runs from
// the home-screen icon and on which device, whether a turn was running — then every step the phone tells, each with
// its milliseconds since her touch. NEVER A WORD OF HERS: a result is its count, whether it is final, and a length.
// Nothing here changes what the page does: the handlers that act are the ones below, as they were.
let micMade = 0;
/** What ended the listening before, when it was asked, and when the phone said it had ended (0: not yet). */
let micBefore = { how: "none", asked: 0, ended: 0 };
/** The records still to send, by recogniser. */
/** @type {Map<any, { t0: number, sent: number, data: Record<string, any> }>} */
const micRecords = new Map();
const MIC_STEPS = ["start", "audiostart", "soundstart", "speechstart", "speechend", "soundend", "audioend", "nomatch"];
function micOpen(/** @type {any} */ r, /** @type {number} */ touched) {
  const ua = navigator.userAgent, now = Date.now();
  micRecords.set(r, { t0: touched, sent: 0, data: {
    n: ++micMade,
    standalone: !!(/** @type {any} */ (navigator).standalone || window.matchMedia("(display-mode: standalone)").matches),
    device: /iPhone/.test(ua) ? "iphone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ipad" : "other",
    turn: !!current, visible: document.visibilityState,
    before: { how: micBefore.how, asked_ms_ago: micBefore.asked ? now - micBefore.asked : null, ended_ms_ago: micBefore.ended ? now - micBefore.ended : null },
    steps: [], results: 0,
  } });
  for (const name of MIC_STEPS) r["on" + name] = () => micStep(r, name);
  // Should the phone never say `end`, what is known after ten seconds is sent all the same, marked as not the last.
  window.setTimeout(() => micSend(r, false), 10000);
}
function micStep(/** @type {any} */ r, /** @type {string} */ name, /** @type {Record<string, any>} */ more = {}) {
  const rec = micRecords.get(r);
  if (!rec) return;
  // Sixty steps at most a listening: a long dictation's results are counted, and its last ones kept.
  if (rec.data.steps.length < 60) rec.data.steps.push({ step: name, ms: Date.now() - rec.t0, ...more });
  else rec.data.dropped = (rec.data.dropped || 0) + 1;
}
function micSend(/** @type {any} */ r, /** @type {boolean} */ last) {
  const rec = micRecords.get(r);
  if (!rec) return;
  if (!last && rec.data.steps.length === rec.sent) return; // nothing new since the last sending
  rec.sent = rec.data.steps.length;
  report("micro", { ...rec.data, last });
  if (last) micRecords.delete(r);
}
/** The page lets a listening go, or she stops it: said in its record, and kept for the next one's. */
function micEnds(/** @type {any} */ r, /** @type {string} */ how) {
  micBefore = { how, asked: Date.now(), ended: 0 };
  micStep(r, how);
}

function showListening(/** @type {boolean} */ on) {
  mic.classList.toggle("on", on);
  mic.setAttribute("aria-label", on ? W.stop : W.mic);
  text.placeholder = on ? W.listening : hintNow();
  grow(); // the mark beside her words takes a little of their width
  quietLine();
}
/** Let go (sent, or the page leaving): stopped at once, and anything it still delivers is dropped. */
function endListening(/** @type {string} */ why = "send") {
  const r = listening;
  listening = null;
  showListening(false);
  if (r) { micEnds(r, "abort (" + why + ")"); r.abort(); }
}
function startListening() {
  const touched = Date.now();
  const r = new Speech();
  r.lang = "fr-FR"; r.interimResults = true; r.continuous = true;
  micOpen(r, touched);
  micStep(r, "created");
  run = dictationStart(text.value);
  r.onresult = (/** @type {any} */ e) => {
    // (The record: how many results, whether the last is final, how many characters in all — never the words.)
    try {
      let chars = 0;
      for (let i = 0; i < e.results.length; i++) chars += String(e.results[i][0].transcript).length;
      const rec = micRecords.get(r);
      if (rec) rec.data.results += 1;
      micStep(r, "result", { count: e.results.length, final: !!e.results[e.results.length - 1].isFinal, chars, kept: listening === r });
    } catch (_) { micStep(r, "result", { unread: true }); }
    if (listening !== r) return; // a recogniser let go is never heard again
    let heard = "";
    for (let i = 0; i < e.results.length; i++) heard += e.results[i][0].transcript;
    text.value = dictationText(run, heard); lastValue = text.value; keepDraft();
    grow(); refresh();
  };
  r.onend = () => {
    micStep(r, "end", { hers: listening === r });
    if (micBefore.how.startsWith("abort") || micBefore.how.startsWith("stop")) { if (!micBefore.ended) micBefore.ended = Date.now(); }
    else micBefore = { how: "its own end", asked: Date.now(), ended: Date.now() };
    micSend(r, true);
    if (listening === r) { listening = null; showListening(false); }
  };
  r.onerror = (/** @type {any} */ e) => {
    micStep(r, "error", { error: String((e && e.error) || "unnamed").slice(0, 60), message: String((e && e.message) || "").slice(0, 200), hers: listening === r });
    micSend(r, false); // told at once: an `end` may never follow
    // The phone says the service is not allowed here at all (not a refusal of hers): the microphone goes, so that she
    // is not left with a button that can only fail; the line is said once.
    if (e && e.error === "service-not-allowed") { mic.hidden = true; report("erreur", { message: "mic: service-not-allowed" }); }
    // A pause of hers (`no-speech`) or a stop (`aborted`) is no failure of the microphone: the listening ends, nothing is said.
    const quiet = e && (e.error === "no-speech" || e.error === "aborted");
    if (listening === r) { listening = null; showListening(false); if (!quiet) say("mic", W.micError); }
  };
  listening = r;
  unsay("mic");
  showListening(true);
  // `start` can refuse at once: the button must not stay « Arrêter » over a service that never began.
  try { r.start(); micStep(r, "start called"); } catch (thrown) {
    const t = /** @type {any} */ (thrown);
    micStep(r, "start threw", { name: String((t && t.name) || "").slice(0, 60), message: String((t && t.message) || "").slice(0, 200) });
    micSend(r, true);
    listening = null; showListening(false); say("mic", W.micError);
  }
}
if (Speech) {
  mic.hidden = false;
  mic.addEventListener("click", () => { report("tap", { tap: listening ? "mic.stop" : "mic.start" }); if (listening) { micEnds(listening, "stop (touch)"); listening.stop(); } else startListening(); }); // « Arrêter »: it ends after its last words
}

// --- how to speak: where « Parler » is not drawn, the words stand above her box, at rest and with the
// keyboard up, until the box holds a word of hers, and are back when it is empty; a photo alone leaves them. What she is answering is never hidden: its name, its question and its
// cross stay under every line, for her next words still go to that recipe. These words give their place to either. They are
// her box's description while they are drawn, and only then. A computer with no speech service has no keyboard's microphone to be
// told of: the words are for a phone or a tablet, held by the finger.

const speak = $("speak");
keysMic = !Speech && (!drawsMicrophone({ service: true, userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints || 0 }) || window.matchMedia("(pointer: coarse)").matches);
speaks = () => {
  askBox.hidden = !askDrawn;
  note.classList.toggle("quiet", noteKind === "full");
  const shown = keysMic && note.hidden && askBox.hidden && blank(text.value) && !(!picked.length && wishLast()); // what a wish's card asks for is a touch
  speak.hidden = !shown;
  if (shown) text.setAttribute("aria-describedby", "speak");
  else text.removeAttribute("aria-describedby");
};
speaks();
oneAtATime = () => { speaks(); fit(); };
/** Whether how to speak, or the box's hint, has just changed for a wish's card, or back: the box is then measured again. */
givesWay = () => { const was = [speak.hidden, text.placeholder].join(); speaks(); hint(); return was !== [speak.hidden, text.placeholder].join(); };

// --- the keyboard on an iPhone: the strip at the bottom that is not on screen —
// the keyboard, or what iOS 26 leaves once it closes — is `--kb`, and the frame ends above it.

/**
 * When the box grows — the tray, a second line of her words, the line above it — the thread loses that height: if she
 * was within 80 px of its end it is put back at its end; if she had scrolled up to read, it is left where she is.
 */
function keepTheEnd() {
  scroller.addEventListener("scroll", nearEnd, { passive: true });
  if (!window.ResizeObserver) return;
  // The frame losing height (the box growing) and the thread gaining some (a picture arriving late) are the same to
  // her: both are watched.
  const watch = new ResizeObserver(() => { if (near && !found && !holding() && heights() !== placedAt) scroller.scrollTop = scroller.scrollHeight; });
  watch.observe(scroller);
  watch.observe(thread);
  // What takes room from her words with no call of its own: a line broken in two, a letter arrived late. At the next
  // drawing, for a box that changes its own height while it is watched is a fault to the browser.
  const room = new ResizeObserver(() => window.requestAnimationFrame(fit));
  for (const n of [/** @type {HTMLElement} */ (form.parentElement), form]) room.observe(n);
}
/** Whether she is within 80 px of the thread's end — measured at each scroll, and by `draw` once it has placed her. */
let near = true;
/** Where the view stood when `nearEnd` last looked; and that look taken again when it stands elsewhere: the browser tells of a scroll only with its next frame, and an answer drawn before that put her back at the end, from what she had just gone up to read. */
let seenAt = 0;
function catchUp() { if (scroller.scrollTop !== seenAt) nearEnd(); }
const toEnd = /** @type {HTMLButtonElement} */ ($("to-end"));
function nearEnd() {
  seenAt = scroller.scrollTop;
  const below = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  near = below <= 80;
  if (held !== null && !holding()) held = null; // she has moved: the view is hers again
  // The way back to the end: shown when the end is more than half a screen away, in a strip of its own between
  // the thread and the box — it never lies over a word or a button. The strip takes its height from the thread: that
  // can only move her further from the end when it comes, and nearer when it goes, so it never flickers.
  toEnd.hidden = !found && below <= scroller.clientHeight / 2; // …and always, on what a search has found
}
toEnd.addEventListener("click", () => { search.end(); scroller.scrollTop = scroller.scrollHeight; nearEnd(); text.focus({ preventScroll: true }); text.blur(); });

/** The strip can read zero with the keyboard up: the phone slides the whole page up, or makes
 * the window itself shorter, and nothing is « hidden » — so the home bar's room stayed under her box, an empty band of
 * 34 px, while the keyboard covers that bar. So the keyboard is also taken to be up when her box has the focus AND
 * what is seen is shorter than the tallest seen at this width by more than KEYBOARD_PX: a keyboard that is not on the
 * glass, with its bar of shortcuts, leaves the room alone. No strip is added then: the phone has already made way.
 */
const KEYBOARD_PX = 120;
function trackVisibleArea() {
  const root = document.documentElement, vv = window.visualViewport;
  let tallest = 0, width = 0;
  const measure = () => {
    const hidden = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const seen = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
    if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; } // turned round: another screen
    tallest = Math.max(tallest, window.innerHeight, seen);
    root.style.setProperty("--kb", hidden + "px");
    const up = hidden > 0 || (document.activeElement === text && tallest - seen > KEYBOARD_PX);
    const comes = up && !root.classList.contains("kb");
    root.classList.toggle("kb", up);
    if (givesWay()) resize(near && !found && !(onlyWelcome() && holding()));
    else fit();
    if (comes) { melt(); caretSeen(); } // the line she is writing, in view as the keyboard comes, though the box kept its lines; scrolled away by her own hand after that, it stays where she put it
  };
  const later = () => window.requestAnimationFrame(measure); // the keyboard closing reports itself late on iOS
  if (vv) { vv.addEventListener("resize", measure); vv.addEventListener("scroll", measure); }
  window.addEventListener("resize", measure);
  window.addEventListener("orientationchange", later);
  document.addEventListener("focusout", later);
  document.addEventListener("focusin", measure);
  measure();
}

// --- coming back: a read, never a resend of what was answered

function onReturn(/** @type {Event} */ e) {
  if (document.visibilityState !== "visible") { hiddenAt = hiddenAt || Date.now(); lostSeen = lostRead && noteKind === "lost"; lostStands(); return; }
  if (lostSeen) { photoLost = lostSeen = false; unsay("lost"); } else if (hiddenAt) lostStands();
  // `pageshow` is acted on only when the page was restored from the back-forward cache or something is in flight.
  if (e.type === "pageshow" && !(/** @type {PageTransitionEvent} */ (e).persisted) && !current && !queue.length) return;
  const away = hiddenAt ? Date.now() - hiddenAt : 0, was = current;
  // A minute asleep is no minute of failures (`photoWaits`): only the time her page was before her counts.
  if (photoFailsSince && hiddenAt) { photoFailsSince += Date.now() - Math.max(hiddenAt, photoFailsSince); setTimeout(refresh, TOO_LONG + 50); refresh(); }
  hiddenAt = 0;
  resend();
  // At her thread's end the page starts again from its last part; anywhere else it keeps all it holds.
  (current ? poll() : opened ? load(near && !search.on() ? { end: true } : {}) : open()).then(() => {
    if (away) report("retour", { hidden_ms: away, turn: was, found: current ? "running" : was ? "answered" : "nothing" });
  }).catch(() => {});
}
document.addEventListener("visibilitychange", onReturn);
for (const ev of ["pageshow", "focus", "online"]) window.addEventListener(ev, onReturn);
window.addEventListener("error", (e) => report("erreur", { message: String(e.message) }));
window.addEventListener("pagehide", () => {
  endListening("pagehide");
  for (const r of [...micRecords.keys()]) micSend(r, true); // no record is lost when the page is closed
});
setInterval(() => { if (document.visibilityState === "visible") { if (sendFailed || picked.some((p) => p.tries > 0)) resend(); if (!opened) open(); } }, 20000);
setInterval(() => { if (current && document.visibilityState === "visible") poll().catch(() => {}); }, 1500);

$("site").addEventListener("click", () => report("tap", { tap: "site" }));
/** Search: its screen is ./find.mjs; her thread stays this file's. */
const search = finding({
  api, report, show: showFound, unshow: () => { landFound = null; unfound(); }, putBack: backWhereSheRead, end: toTheEnd,
  place: () => ({ anchors: readingAt(), end: near && !holding(), held: holding() }),
});
trackVisibleArea();
/*comptoir*/ document.addEventListener("focusin", yields); // after it: the page knows by then whether the keyboard is up, and where her box stands
/*comptoir*/ for (const on of [window.visualViewport, window]) on?.addEventListener("resize", () => { yields(); if (todoBox.open) cutTodo(); });
keepTheEnd();
grow();
refresh();
report("appareil", {
  ua: navigator.userAgent, screen: [screen.width, screen.height], address: location.pathname,
  standalone: !!(/** @type {any} */ (navigator).standalone || window.matchMedia("(display-mode: standalone)").matches), mic: !!Speech,
});
// What waited unsent when the page was last closed leaves first, under the same ids: nothing is written twice.
queue = kept();
for (const u of queue) u.waited = true;
restoreDraft();
grow();
refresh();
open().then(() => { todoAsked(); if (queue.length) { draw(); push(); } });
// Every listener above is in place: a test that drives the page waits for this mark before it touches anything.
document.documentElement.dataset.ready = "1";
