// The one script behind every touch, of the site and of her kitchen (src/page/touch.mjs; design/decisions.md), run as it is served against a stand-in for the page: which touches hold their ground, for how long, and when
// the line shows. What a browser draws of it is e2e/touch.spec.ts's.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import vm from "node:vm";

const SCRIPT = readFileSync(new URL("../src/page/touch.mjs", import.meta.url), "utf8");

class Thing {
  names = new Set<string>();
  classList = { add: (n: string) => this.names.add(n), remove: (n: string) => this.names.delete(n) };
  isConnected = true;
  target = ""; className = ""; hidden = "";
  href: string | null; download: boolean;
  constructor(href: string | null = null, target = "", download = false) { this.href = href; this.target = target; this.download = download; }
  closest(sel: string) { assert.equal(sel, "a[href]"); return this.href === null ? null : this; }
  hasAttribute(n: string) { return n === "download" && this.download; }
  setAttribute(n: string, v: string) { if (n === "aria-hidden") this.hidden = v; }
  remove() { this.isConnected = false; }
  get going() { return this.names.has("going"); }
}

/** A photo of the page: whole, or not there yet; asked again when its address is written. */
class Photo extends Thing {
  tagName = "IMG"; naturalWidth: number; complete: boolean; asked = 0;
  style = { cssText: "" };
  heard: (() => void)[] = [];
  address = "https://made-up.test/photo/1.jpg";
  constructor(whole: boolean) { super(); this.complete = whole; this.naturalWidth = whole ? 1200 : 0; }
  get src() { return this.address; }
  set src(to: string) { this.address = to; this.asked++; }
  /** What was truly asked: the address, unless `srcset` chose another; empty while nothing was. */
  chosen: string | null = null;
  get currentSrc() { return this.chosen ?? this.address; }
  dropped: string[] = [];
  removeAttribute(n: string) { this.dropped.push(n); if (n === "srcset") this.chosen = null; }
  getBoundingClientRect() { return { width: 96, height: 72 }; }
  addEventListener(kind: string, f: () => void) { assert.equal(kind, "load"); this.heard.push(f); }
  arrive() { this.complete = true; this.naturalWidth = 1200; for (const f of this.heard.splice(0)) f(); }
  get quiet() { return this.style.cssText.includes("padding: 36px 48px"); }
}

function page(images: Photo[] = []) {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
  const heard = new Map<string, ((e: object) => void)[]>(), lines: Thing[] = [], onDocument: [string, object][] = [];
  const hear = (kind: string, f: (e: object) => void) => { heard.set(kind, [...(heard.get(kind) ?? []), f]); };
  const window: Record<string, any> = { addEventListener: hear }, root = new Thing();
  vm.runInNewContext(SCRIPT, { window, addEventListener: hear, URL, setTimeout, clearTimeout, Element: Thing, HTMLImageElement: Photo,
    location: { href: "https://made-up.test/recette/a?x=1", origin: "https://made-up.test", pathname: "/recette/a", search: "?x=1" },
    document: { images, documentElement: root, addEventListener: (kind: string, _f: unknown, how: object) => onDocument.push([kind, how]), createElement: () => new Thing(), body: { append: (n: Thing) => lines.push(n) } } });
  const tell = (kind: string, e: object = {}) => { for (const f of heard.get(kind) ?? []) f(e); };
  return { window, tell, onDocument, hands: () => root.names.has("hands"), click: (target: Thing, more: object = {}) => tell("click", { target, button: 0, defaultPrevented: false, ...more }),
    line: () => lines.filter((l) => l.isConnected).length, lines, wait: (ms: number) => mock.timers.tick(ms) };
}

test("a touch that leaves the page keeps its ground, the line comes after 0.3 s and not before, and both are gone when the page is shown again", () => {
  for (const back of ["pageshow", "pagehide"]) {
    const p = page(), row = new Thing("https://made-up.test/recette/b");
    p.click(row);
    assert.equal(row.going, true);
    p.wait(299);
    assert.equal(p.line(), 0);
    p.wait(1);
    assert.deepEqual([p.line(), row.going, p.lines[0]!.className, p.lines[0]!.hidden], [1, true, "going-line", "true"]);
    p.tell(back);
    assert.deepEqual([p.line(), row.going], [0, false], back);
    p.wait(60_000);
    assert.equal(p.line(), 0);
  }
});

test("back before 0.3 s: the line never comes", () => {
  const p = page(), row = new Thing("https://made-up.test/");
  p.click(row);
  p.wait(200);
  p.tell("pageshow");
  p.wait(60_000);
  assert.deepEqual([p.lines.length, row.going], [0, false]);
});

test("what stays on the page is never held: a button, a touch its page has answered, another window, a file, a place in the same page, another site, a click with a key", () => {
  const p = page(), there = "https://made-up.test/recette/b";
  const cases: [string, Thing, object?][] = [
    ["a button", new Thing()], ["answered by the page", new Thing(there), { defaultPrevented: true }], ["another window", new Thing(there, "_blank")], ["a file", new Thing(there, "", true)],
    ["a place in this page", new Thing("https://made-up.test/recette/a?x=1#b")], ["another site", new Thing("https://elsewhere.test/")], ["a mail", new Thing("mailto:made@up.test")],
    ["with a key", new Thing(there), { metaKey: true }], ["with Ctrl", new Thing(there), { ctrlKey: true }], ["the middle button", new Thing(there), { button: 1 }],
  ];
  for (const [what, n, more] of cases) { p.click(n, more); assert.equal(n.going, false, what); }
  p.wait(60_000);
  assert.equal(p.lines.length, 0);
});

test("a second link touched while the first is on its way: one ground at a time; a page that never comes lets go after twenty seconds", () => {
  const p = page(), one = new Thing("https://made-up.test/recette/b"), two = new Thing("https://made-up.test/recette/c");
  p.click(one);
  p.wait(400);
  p.click(two);
  assert.deepEqual([one.going, two.going], [false, true]);
  p.wait(300);
  assert.equal(p.line(), 1);
  p.wait(19_699);
  assert.equal(two.going, true);
  p.wait(1);
  assert.deepEqual([two.going, p.line()], [false, 0]);
});

test("a page's own script holds a control while the site answers, and lets it go: no line at 0.2 s, the line at 1 s, nothing after; two at once are two; one taken out of the page is forgotten", () => {
  const p = page(), { going } = p.window, one = new Thing(), two = new Thing();
  going.hold(one);
  p.wait(200);
  going.release(one);
  p.wait(1000);
  assert.deepEqual([one.going, p.lines.length], [false, 0]);
  going.hold(one);
  going.hold(two);
  p.wait(1000);
  assert.deepEqual([one.going, two.going, p.line()], [true, true, 1]);
  going.release(one);
  assert.deepEqual([one.going, two.going, p.line()], [false, true, 1]);
  going.release(two);
  assert.deepEqual([two.going, p.line()], [false, 0]);
  going.release(two); // a second time: nothing
  going.hold(one);
  one.isConnected = false; // her thread was drawn again under it
  p.wait(1000);
  assert.equal(p.line(), 0);
  p.wait(60_000);
  assert.equal(two.going, false);
});

test("a photo not there yet when the page is left keeps its place and its quiet ground, never a broken picture's sign; a whole one is not touched; one that arrives all the same is shown", () => {
  const [whole, late, never] = [new Photo(true), new Photo(false), new Photo(false)], p = page([whole, late, never]);
  assert.deepEqual([whole.quiet, late.quiet, never.quiet], [false, false, false]); // while they come, nothing is changed: the browser draws what it has
  p.click(new Thing("https://made-up.test/recette/b"));
  assert.deepEqual([whole.style.cssText, late.quiet, never.quiet], ["", true, true]);
  assert.match(late.style.cssText, /width: 96px.*height: 72px/);
  late.arrive();
  assert.equal(late.style.cssText, "");
  // Back on this page, or a page that never came: the photo the browser had given up is asked again, and shown when it is there.
  p.tell("pagehide");
  assert.equal(never.asked, 0); // leaving: nothing is asked for a page nobody sees
  p.tell("pageshow", { persisted: true });
  assert.deepEqual([whole.asked, late.asked, never.asked, never.quiet], [0, 0, 1, true]);
  never.arrive();
  assert.equal(never.style.cssText, "");
  p.tell("pageshow", { persisted: true });
  assert.equal(never.asked, 1);
  const alone = new Photo(false), q = page([alone]);
  q.click(new Thing("https://made-up.test/recette/b"));
  q.wait(20_000);
  assert.deepEqual([alone.asked, alone.quiet], [1, true]);
});

test("a photo the site could not give, before the script ran or after, is its quiet ground too", () => {
  const before = new Photo(false), after = new Photo(false);
  before.complete = true; // the browser is done with it, and has nothing
  const p = page([before, after]);
  assert.deepEqual([before.quiet, after.quiet], [true, false]);
  p.tell("error", { target: after });
  p.tell("error", { target: new Thing() });
  assert.equal(after.quiet, true);
});

test("the document hears `touchstart`, without holding a scroll back: what an iPhone asks before it draws `:active` (Apple's guide, read 2026-12-24)", () => {
  assert.deepEqual(page().onDocument.map(([kind, how]) => [kind, { ...how }]), [["touchstart", { passive: true }]]);
});

test("« hands »: there from the start, gone at Tab and at no other key, there again at the next touch — the ring is a real keyboard's (design/product.md)", () => {
  const p = page();
  assert.equal(p.hands(), true);
  for (const key of ["a", "Enter", "Escape", " ", "ArrowDown", "Backspace"]) { p.tell("keydown", { key }); assert.equal(p.hands(), true, key); }
  p.tell("keydown", { key: "Tab" });
  assert.equal(p.hands(), false);
  p.tell("keydown", { key: "Enter" });
  assert.equal(p.hands(), false);
  p.tell("pointerdown");
  assert.equal(p.hands(), true);
});

test("a small copy that does not come is asked for large, once: on the site and in her kitchen; a photo truly gone ends quiet, as before", () => {
  const id = "0123456789abcdef".repeat(2), at = "https://made-up.test";
  for (const [small, large] of [[`${at}/photo/${id}-720.jpg`, `${at}/photo/${id}.jpg`], [`${at}/photo/${id}-1200.jpg`, `${at}/photo/${id}.jpg`], [`${at}/cuisine/photo/${id}/720`, `${at}/cuisine/photo/${id}`]] as const) {
    for (const before of [false, true]) { // failed before the script ran, or after
      const photo = new Photo(false);
      photo.address = small;
      photo.complete = before;
      const p = page([photo]);
      if (!before) { photo.complete = true; p.tell("error", { target: photo }); }
      assert.deepEqual([photo.src, photo.asked, photo.quiet, photo.dropped], [large, 1, false, ["srcset", "sizes"]], small);
      p.tell("error", { target: photo });
      assert.deepEqual([photo.src, photo.asked, photo.quiet], [large, 1, true], "the large one did not come either");
      photo.address = small; // written again by somebody: not asked a second time
      p.tell("error", { target: photo });
      assert.equal(photo.src, small);
    }
  }
});

test("only what was truly asked and failed: the large one `srcset` chose, a lazy photo not asked yet, another address", () => {
  const id = "f".repeat(32), small = `https://made-up.test/photo/${id}-720.jpg`;
  for (const [chosen, complete] of [[`https://made-up.test/photo/${id}.jpg`, true], ["", true], ["https://made-up.test/mascot-720.jpg", true]] as const) {
    const photo = new Photo(false);
    photo.address = small;
    photo.chosen = chosen;
    photo.complete = complete;
    page([photo]).tell("error", { target: photo });
    assert.deepEqual([photo.asked, photo.quiet], [0, true], chosen);
  }
});
