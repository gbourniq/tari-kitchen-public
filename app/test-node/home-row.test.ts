// The row's script (src/page/home-row.mjs, design/decisions.md) against made-up elements: which
// photos wait and when they are asked, where the words stand, the two buttons, and the same card found again after the
// row was out of sight. How it looks and slides is e2e/home-top.spec.ts's.

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { start } from "../src/page/home-row.mjs";

type Listener = () => void;
function page(state: { rang?: number; mot?: string } | null = null) {
  const classes = () => { const all = new Set<string>(); return { all, add: (c: string) => all.add(c), toggle: (c: string, on: boolean) => { if (on) all.add(c); else all.delete(c); } }; };
  const cards = [0, 1, 2].map((i) => {
    const img = { src: `/photo/made-up-${i}.jpg`, loading: i ? "lazy" : "auto", dataset: {} as Record<string, string>, getAttribute: () => `/photo/made-up-${i}.jpg` };
    return { offsetLeft: i * 300, classList: classes(), img, querySelector: () => img };
  });
  const events: Record<string, Listener> = {}, moved: { left: number; behavior: string }[] = [];
  const track = { children: cards, scrollLeft: 0, scrollWidth: 990, clientWidth: 390, addEventListener: (name: string, f: Listener) => { events[name] = f; }, scrollTo: (to: { left: number; behavior: string }) => moved.push(to) };
  const doc = { querySelector: () => fig as object, activeElement: null as object | null };
  const button = () => ({ hidden: true, click: (() => {}) as Listener, addEventListener(_: string, f: Listener) { this.click = f; }, focus() { doc.activeElement = this; } });
  const writes: unknown[][] = [], history = { state, replaceState: (...all: unknown[]) => { writes.push(all); history.state = all[0] as typeof state; } };
  const [prev, next] = [button(), button()], fig = { classList: classes(), querySelector: () => track, querySelectorAll: () => [prev, next] };
  let shows: (all: object[]) => void = () => {}, resized: Listener = () => {}, options: object = {};
  const seen = new Set<object>();
  Object.assign(globalThis, {
    document: doc, history, window: globalThis, matchMedia: () => ({ matches: false }),
    IntersectionObserver: class { constructor(f: typeof shows, o: object) { shows = f; options = o; } observe(c: object) { seen.add(c); } unobserve(c: object) { seen.delete(c); } },
    ResizeObserver: class { constructor(f: Listener) { resized = f; } observe() { resized(); } },
  });
  start();
  const on = () => cards.map((c) => c.classList.all.has("on"));
  return { doc, writes, cards, track, fig, prev, next, moved, events, seen, on, show: (i: number) => shows([{ isIntersecting: true, target: cards[i] }]), resize: () => resized(), options: () => options };
}

test("every photo but the first waits, in the place of one clear dot, and is asked when it is about to show", () => {
  const p = page();
  assert.equal(p.cards[0]!.img.src, "/photo/made-up-0.jpg");
  for (const c of p.cards.slice(1)) assert.match(c.img.src, /^data:image\/gif/);
  assert.deepEqual([p.seen.size, (p.options() as { root: unknown }).root], [2, p.track]);
  p.show(1);
  assert.deepEqual([p.cards[1]!.img.src, p.cards[1]!.img.loading, p.seen.size], ["/photo/made-up-1.jpg", "eager", 1]);
  assert.match(p.cards[2]!.img.src, /^data:/);
});

test("the words go when their photo leaves and come when one has settled; the buttons only where there is further to go", async () => {
  const p = page();
  assert.ok(p.fig.classList.all.has("vit"));
  assert.deepEqual([p.prev.hidden, p.next.hidden], [true, false]);
  p.track.scrollLeft = 150;
  p.events.scroll!();
  assert.deepEqual(p.on(), [false, false, false]);
  p.track.scrollLeft = 300;
  p.events.scroll!();
  await new Promise((r) => setTimeout(r, 130));
  assert.deepEqual([p.on(), p.prev.hidden, p.next.hidden], [[false, true, false], false, false]);
  p.next.click();
  p.prev.click();
  assert.deepEqual(p.moved, [{ left: 600, behavior: "smooth" }, { left: 0, behavior: "smooth" }]);
  p.track.scrollLeft = 600;
  p.events.scroll!();
  await new Promise((r) => setTimeout(r, 130));
  assert.deepEqual([p.on(), p.next.hidden], [[false, false, true], true]);
});

test("out of sight (a search) and back: the same card in its place", () => {
  const p = page();
  p.track.scrollLeft = 300;
  p.events.scroll!();
  for (const c of p.cards) c.offsetLeft = 0; // display: none
  p.resize();
  p.track.scrollLeft = 0;
  p.cards.forEach((c, i) => { c.offsetLeft = i * 300; });
  p.resize();
  assert.equal(p.track.scrollLeft, 300);
});

test("the card she was on stands in the history entry, beside the search's word, the address as it was; a page loaded afresh begins there", async () => {
  const p = page({ mot: "made-up" });
  assert.deepEqual(p.writes, []);
  p.track.scrollLeft = 300;
  p.events.scroll!();
  await new Promise((r) => setTimeout(r, 130));
  assert.deepEqual(p.writes, [[{ mot: "made-up", rang: 1 }, ""]]);
  const again = page({ rang: 2, mot: "made-up" });
  assert.deepEqual([again.track.scrollLeft, again.on()], [600, [false, false, true]]);
  const script = readFileSync(new URL("../src/page/home-row.mjs", import.meta.url), "utf8");
  assert.deepEqual(script.match(/history\.replaceState\([^;]*;/g), [`history.replaceState({ ...history.state, rang: at() }, "");`]);
  assert.doesNotMatch(script, /\bfetch\(|localStorage|sessionStorage|indexedDB|cookie|pushState/);
});

test("a button that goes while it has the keyboard's focus gives it to the other", () => {
  const p = page();
  p.doc.activeElement = p.next;
  p.track.scrollLeft = 600;
  p.events.scroll!();
  assert.deepEqual([p.doc.activeElement === p.prev, p.next.hidden, p.prev.hidden], [true, true, false]);
  p.track.scrollLeft = 0;
  p.events.scroll!();
  assert.deepEqual([p.doc.activeElement === p.next, p.prev.hidden], [true, true]);
});
