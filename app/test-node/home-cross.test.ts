// The home and the results changing places (src/page/home-find.mjs `places`; design/decisions.md), against
// made-up elements: never one seen through the other, and a change of mind in the middle leaves one of the two whole.

import assert from "node:assert/strict";
import { test } from "node:test";
import { places } from "../src/page/home-find.mjs";

/** An element that remembers its animations; `end` finishes the one running. */
function element(name: string) {
  const runs: { name: string; from: number; to: number; ms: number; done: () => void; cancelled: boolean }[] = [];
  const el = {
    name, hidden: false, opacity: 1, runs,
    matches: (q: string) => q.split(", ").includes(name),
    animate(frames: { opacity: number[] }, how: { duration: number }) {
      let done = () => {};
      const finished = new Promise<void>((yes) => { done = yes; });
      const run = { name, from: frames.opacity[0]!, to: frames.opacity[1]!, ms: how.duration, done, cancelled: false };
      runs.push(run);
      return { finished, cancel: () => { run.cancelled = true; } };
    },
    getClientRects: () => (el.hidden ? [] : [1]),
  };
  return el;
}
function page(reduced = false, left: () => void = () => {}) {
  const title = element(".titleline"), box = element(".hfind"), cat = element(".cat"), out = element(".hfind-out");
  const classes = new Set<string>();
  const main = { children: [title, box, cat, out], classList: { contains: (c: string) => classes.has(c), toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c); } } };
  out.hidden = true;
  Object.assign(globalThis, { getComputedStyle: (e: { opacity: number }) => ({ opacity: String(e.opacity) }) });
  const go = places(main as never, out as never, { matches: reduced }, left);
  const last = (e: ReturnType<typeof element>) => e.runs.at(-1)!;
  const end = async (e: ReturnType<typeof element>) => { last(e).done(); await new Promise((r) => setImmediate(r)); };
  const what = () => [classes.has("finding"), out.hidden];
  return { go, title, box, cat, out, last, end, what };
}
const said = (r: { from: number; to: number; ms: number }) => [r.from, r.to, r.ms];

test("what leaves goes in 80 ms, then what comes takes 150; the title and the box never move", async () => {
  const p = page();
  p.go(true);
  assert.deepEqual([said(p.last(p.cat)), p.what(), p.out.runs.length], [[1, 0, 80], [false, true], 0]);
  p.go(true); // another letter in the middle: on its way already
  assert.equal(p.cat.runs.length, 1);
  await p.end(p.cat);
  assert.deepEqual([p.what(), said(p.last(p.out))], [[true, false], [0, 1, 150]]);
  await p.end(p.out);
  p.go(false);
  assert.deepEqual([said(p.last(p.out)), p.what()], [[1, 0, 80], [true, false]]);
  await p.end(p.out);
  assert.deepEqual([p.what(), said(p.last(p.cat))], [[false, true], [0, 1, 150]]);
  assert.deepEqual([p.title.runs.length, p.box.runs.length], [0, 0]);
});

test("a change of mind in the middle: what was leaving comes back whole, and the late end changes nothing", async () => {
  const p = page();
  p.go(true);
  p.cat.opacity = 0.4;
  p.go(false);
  assert.deepEqual([said(p.last(p.cat)), p.what()], [[0.4, 1, 150], [false, true]]);
  p.cat.runs[0]!.done();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([p.what(), p.out.runs.length], [[false, true], 0]);
  // And while the results come in: they leave from where they stand, then the home comes.
  p.go(true);
  await p.end(p.cat);
  p.out.opacity = 0.6;
  p.go(false);
  assert.deepEqual([said(p.last(p.out)), p.what()], [[0.6, 0, 80], [true, false]]);
  await p.end(p.out);
  assert.deepEqual(p.what(), [false, true]);
});

test("motion reduced, or a page just drawn: the places are changed at once, nothing animated", () => {
  for (const [reduced, at_once] of [[true, false], [false, true]] as const) {
    const p = page(reduced);
    p.go(true, at_once);
    assert.deepEqual([p.what(), p.cat.runs.length + p.out.runs.length], [[true, false], 0]);
    p.go(false, at_once);
    assert.deepEqual(p.what(), [false, true]);
  }
});

// The page goes back to its top only when results really give way to the home: a reader back from a recipe, or one who
// slides while the page still loads, stays where she is, and « Toutes les recettes » of an example's page lands on it.
test("a home that was there all along is never left for its top, at once or not", async () => {
  for (const reduced of [false, true]) {
    let lefts = 0;
    const p = page(reduced, () => { lefts++; });
    p.go(false, true); // the page just drawn, nothing typed
    p.go(false, true); // and shown again by the way back
    assert.equal(lefts, 0);
    if (!reduced) {
      p.go(true);
      p.go(false); // a change of mind before the results came: the home never left
      await new Promise((r) => setImmediate(r));
      assert.equal(lefts, 0);
    }
    p.go(true, true);
    p.go(false, true);
    assert.equal(lefts, 1);
    p.go(false, true);
    assert.equal(lefts, 1);
  }
});
