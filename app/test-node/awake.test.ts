// « Garder l'écran allumé » (src/page/awake.mjs), run as it is served against a stand-in for the page and the phone:
// when the switch is made, when the screen is asked to stay on, and when it is let go. What a browser draws of it is the
// last test of e2e/site.spec.ts; what a real iPhone does with it, neither shows.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SCRIPT = readFileSync(new URL("../src/page/awake.mjs", import.meta.url), "utf8");

class Thing {
  attributes: Record<string, string> = {};
  children: Thing[] = [];
  heard: Record<string, (() => void)[]> = {};
  className = ""; textContent = ""; type = ""; id = "";
  setAttribute(n: string, v: string) { this.attributes[n] = v; }
  append(...more: Thing[]) { this.children.push(...more); }
  addEventListener(kind: string, f: () => void) { (this.heard[kind] ??= []).push(f); }
  tell(kind: string) { for (const f of this.heard[kind] ?? []) f(); }
}
class Lock extends Thing {
  released = false;
  release() { if (!this.released) { this.released = true; this.tell("release"); } return Promise.resolve(); }
}

/** `how`: the phone has no wake lock, gives one at once, refuses, or answers only when `answer()` is called. */
function page(how: "none" | "gives" | "refuses" | "waits" = "gives", { steps = true, word = "Made-up word", phone = {} as { userAgent?: string; maxTouchPoints?: number; standalone?: boolean }, display = false } = {}) {
  const no = "Made-up refusal.", hour = "Made-up hour.";
  // The clock, moved by hand, and the timers that ring as it passes — or stand still, as on a phone that is locked.
  let now = 1_000_000, last = 0;
  const timers = new Map<number, { at: number; ring: () => void }>();
  const clock = { Date: { now: () => now }, setTimeout: (ring: () => void, ms: number) => { timers.set(++last, { at: now + ms, ring }); return last; }, clearTimeout: (id: number) => { timers.delete(id); } };
  const locks: Lock[] = [], made: Thing[] = [], waiting: (() => void)[] = [];
  const request = (type: string) => {
    assert.equal(type, "screen");
    if (how === "refuses") return Promise.reject(new Error("made-up"));
    const lock = new Lock();
    locks.push(lock);
    return how === "waits" ? new Promise<Lock>((done) => waiting.push(() => done(lock))) : Promise.resolve(lock);
  };
  const head = Object.assign(new Thing(), { className: "ghead", before: (n: Thing) => made.push(n) });
  const document = Object.assign(new Thing(), { visibilityState: "visible", currentScript: { dataset: { word, no, hour } },
    querySelector: (sel: string) => { assert.equal(sel, ".steps"); return steps ? { previousElementSibling: head } : null; }, createElement: () => new Thing() });
  const window = new Thing();
  vm.runInNewContext(SCRIPT, { ...clock, document, navigator: how === "none" ? {} : { userAgent: "made-up", maxTouchPoints: 0, ...phone, wakeLock: { request } },
    matchMedia: (q: string) => ({ matches: display && q === "(display-mode: standalone)" }), addEventListener: (k: string, f: () => void) => window.addEventListener(k, f) });
  const settle = () => new Promise((done) => setImmediate(done));
  return {
    made, locks, window, settle,
    held: () => locks.filter((l) => !l.released).length,
    on: () => made[0]!.children[1]!.attributes["aria-checked"],
    note: () => made[0]!.children[2]!.textContent,
    tap: async () => { made[0]!.children[1]!.tell("click"); await settle(); },
    /** Behind, as a phone does it: the lock is dropped, then the page is told — or the other way round (`late`). */
    view: async (next: "visible" | "hidden", late = false) => {
      document.visibilityState = next;
      if (next === "hidden" && !late) for (const l of locks) await l.release();
      document.tell("visibilitychange");
      if (next === "hidden" && late) for (const l of locks) await l.release();
      await settle();
    },
    answer: async () => { waiting.shift()!(); await settle(); },
    /** So many minutes go by; `locked`: the clock goes on and no timer rings. */
    pass: async (minutes: number, locked = false) => {
      const until = now + minutes * 60_000;
      for (;;) {
        const next = locked ? undefined : [...timers].filter(([, t]) => t.at <= until).sort(([, a], [, b]) => a.at - b.at)[0];
        if (!next) break;
        now = Math.max(now, next[1].at);
        timers.delete(next[0]);
        next[1].ring();
      }
      now = until;
      await settle();
    },
    /** A touch, a scroll, a key or the wheel, anywhere on the page but the switch. */
    elsewhere: async (kind = "pointerdown") => { document.tell(kind); await settle(); },
  };
}

test("one switch, off, with its word, in one row after the heading of the steps — and none without the thing, the steps or the word", () => {
  const p = page();
  assert.equal(p.made.length, 1);
  assert.deepEqual(p.made[0]!.children.map((c) => c.className), ["ghead", "awake", "awake-no"]);
  const button = p.made[0]!.children[1]!;
  assert.deepEqual([button.type, button.className, button.attributes.role, p.on(), p.note()], ["button", "awake", "switch", "false", "Made-up hour."]);
  // Its line is there from the start, and is what a screen reader says of the switch.
  assert.ok(button.attributes["aria-describedby"]);
  assert.equal(button.attributes["aria-describedby"], p.made[0]!.children[2]!.id);
  assert.deepEqual(button.children.map((c) => [c.className, c.textContent, c.attributes["aria-hidden"]]), [["awake-word", "Made-up word", undefined], ["awake-track", "", "true"]]);
  assert.equal(p.locks.length, 0);
  for (const none of [page("none"), page("gives", { steps: false }), page("gives", { word: "" })]) assert.equal(none.made.length, 0);
});

test("on holds the screen, off lets it go", async () => {
  const p = page();
  await p.tap();
  assert.deepEqual([p.on(), p.held()], ["true", 1]);
  await p.tap();
  assert.deepEqual([p.on(), p.held(), p.locks.length], ["false", 0, 1]);
});

test("behind and back: the switch stays on and the screen is asked again, whichever of the two the phone tells first; off is never asked again", async () => {
  for (const late of [false, true]) {
    const p = page();
    await p.tap();
    await p.view("hidden", late);
    assert.deepEqual([p.on(), p.held()], ["true", 0], String(late));
    await p.view("visible");
    assert.deepEqual([p.on(), p.held(), p.locks.length], ["true", 1, 2], String(late));
    await p.tap();
    await p.view("hidden");
    await p.view("visible");
    assert.equal(p.locks.length, 2);
  }
});

test("left for another page: let go, and off", async () => {
  const p = page();
  await p.tap();
  p.window.tell("pagehide");
  assert.deepEqual([p.on(), p.held()], ["false", 0]);
});

test("an hour without a touch: 59 minutes, still on; the hour, off and let go, and its line does not move", async () => {
  const p = page();
  await p.tap();
  await p.pass(59);
  assert.deepEqual([p.on(), p.held()], ["true", 1]);
  await p.pass(1);
  assert.deepEqual([p.on(), p.held(), p.locks.length, p.note()], ["false", 0, 1, "Made-up hour."]);
  // Nothing but the switch puts it back, for an hour of its own.
  await p.elsewhere();
  await p.view("hidden");
  await p.view("visible");
  assert.deepEqual([p.on(), p.locks.length], ["false", 1]);
  await p.tap();
  await p.pass(59);
  assert.deepEqual([p.on(), p.held()], ["true", 1]);
});

test("a touch anywhere, a scroll, a key or the wheel begins the hour again", async () => {
  for (const kind of ["pointerdown", "scroll", "keydown", "wheel"]) {
    const p = page();
    await p.tap();
    await p.pass(59);
    await p.elsewhere(kind);
    await p.pass(59);
    assert.deepEqual([p.on(), p.held(), p.locks.length], ["true", 1, 1], kind);
    await p.pass(1);
    assert.deepEqual([p.on(), p.held()], ["false", 0], kind);
  }
});

test("locked, and its timers with it: opened before the hour, asked again, and off at the hour; opened after it, off before anything is asked, and only the switch asks", async () => {
  const early = page();
  await early.tap();
  await early.pass(10);
  await early.view("hidden");
  await early.pass(40, true);
  await early.view("visible");
  assert.deepEqual([early.on(), early.held(), early.locks.length], ["true", 1, 2]);
  await early.pass(9);
  assert.equal(early.on(), "true");
  await early.pass(1);
  assert.deepEqual([early.on(), early.held()], ["false", 0]);
  const late = page();
  await late.tap();
  await late.pass(10);
  await late.view("hidden");
  await late.pass(51, true);
  await late.view("visible");
  assert.deepEqual([late.on(), late.held(), late.locks.length], ["false", 0, 1]);
  await late.elsewhere();
  assert.deepEqual([late.on(), late.locks.length], ["false", 1]);
  await late.tap();
  assert.deepEqual([late.on(), late.held(), late.locks.length], ["true", 1, 2]);
});

test("refused: the switch says off, and why it is not possible stands in the place of its line until the switch is touched again; taken back while in view: off", async () => {
  const no = page("refuses");
  await no.tap();
  assert.deepEqual([no.on(), no.note()], ["false", "Made-up refusal."]);
  await no.elsewhere();
  assert.equal(no.note(), "Made-up refusal.");
  no.made[0]!.children[1]!.tell("click");
  assert.equal(no.note(), "Made-up hour.");
  const p = page();
  await p.tap();
  await p.locks[0]!.release();
  assert.equal(p.on(), "false");
});

test("switched off before the phone has answered: what comes is let go at once; off and on again holds one", async () => {
  const p = page("waits");
  await p.tap();
  await p.tap();
  await p.answer();
  assert.deepEqual([p.on(), p.held()], ["false", 0]);
  await p.tap();
  await p.tap();
  await p.tap();
  await p.answer();
  assert.deepEqual([p.on(), p.held()], ["true", 1]);
});

const iphone = (os: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
const ipad = (os: string) => `Mozilla/5.0 (iPad; CPU OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`;
const macintosh = (version = "") => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)${version ? ` Version/${version} Safari/605.1.15` : ""}`;
const drawn = (userAgent: string, { standalone = false, maxTouchPoints = 5, display = false } = {}) =>
  page("gives", { phone: { userAgent, maxTouchPoints, standalone }, display }).made.length === 1;

test("from a Home Screen icon below iOS 18.4 the switch is not made: an iPhone, an iPad, one that calls itself a Macintosh", () => {
  for (const ua of [iphone("18_3"), iphone("16_6"), iphone("17_7_2"), ipad("16_6"), macintosh("18.3")]) {
    assert.equal(drawn(ua, { standalone: true }), false, ua);
    assert.equal(drawn(ua, { display: true }), false, `by its display: ${ua}`);
  }
});

test("made as before: from 18.4 on, in Safari itself, on Android and a Mac, and where no version can be read", () => {
  for (const ua of [iphone("18_4"), iphone("18_10"), iphone("26_0"), ipad("18_4"), macintosh("26.0")]) assert.equal(drawn(ua, { standalone: true }), true, ua);
  assert.equal(drawn(iphone("18_3")), true, "in Safari");
  assert.equal(drawn(macintosh("18.3")), true, "in Safari, an iPad");
  assert.equal(drawn("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36", { display: true }), true);
  assert.equal(drawn(macintosh("17.0"), { display: true, maxTouchPoints: 0 }), true, "a Mac");
  assert.equal(drawn(macintosh(), { standalone: true }), true, "an iPad with no version to read");
});

