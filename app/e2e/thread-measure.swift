// swift-measure's neighbour: thread-measure.swift <address> <the made-up sign-in> <how many touches> <a picture's file>, compiled
// and run by e2e/thread-measure.mjs alone. This Mac's WebKit in a window of a phone's size opens her kitchen, then
// touches lines of « À compléter » with this computer's mouse, and says when each thing happened, in milliseconds since the
// touch: the page's own work in the touch, her card in the view, the question above her box, the calls, the drawings.
// Ends with one line of JSON: numbers alone, never a word of the thread. Not an iPhone.

import WebKit

func fail(_ what: String) -> Never { print(what); exit(1) }
setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
guard args.count == 5, let touches = Int(args[3]) else { fail("usage: thread-measure <address> <token> <touches> <the picture's file>") }

/// Before any script of the page: its calls, each reading of an answer, each drawing of the thread, each slow frame.
let WATCH = #"""
(() => {
  const m = window.__m = { log: [], from: 0 }, note = (what, start, more) => m.log.push({ what, at: Math.round(start - m.from), took: Math.round((performance.now() - start) * 10) / 10, ...more });
  const real = window.fetch;
  window.fetch = async (u, i) => { const s = performance.now(), path = String(u && u.url || u).replace(/[0-9a-f]{32}/g, "…").replace(/^.*api\//, "").replace(/\?.*/, ""); const r = await real(u, i); note("answer " + path, s); r.__path = path; return r; };
  const json = Response.prototype.json;
  Response.prototype.json = async function () { const text = await this.text(), s = performance.now(), j = JSON.parse(text); note("parse " + this.__path, s); const d = performance.now(); setTimeout(() => note("work after " + this.__path, d), 0); return j; };
  document.addEventListener("DOMContentLoaded", () => {
    const thread = document.getElementById("thread"), put = thread.replaceChildren;
    thread.replaceChildren = function (...n) { const s = performance.now(); put.apply(this, n); note("nodes put", s, { n: n.length }); };
  });
  let before = performance.now();
  (function frame(t) { const now = performance.now(); if (now - before > 40) m.log.push({ what: "slow frame", at: Math.round(before - m.from), took: Math.round(now - before) }); before = now; requestAnimationFrame(frame); })();
})();
"""#
let REST = "const t = document.getElementById('thread'); return t && t.children.length > 4 && document.getElementById('todo-list').children.length ? 'ok' : '';"
/// What the page is, at rest; and its whole layout made again, timed: the price of any drawing of the whole thread.
let WHAT = #"""
const t = document.getElementById("thread"), again = () => { const s = performance.now(); t.style.display = "none"; t.offsetHeight; t.style.display = ""; t.offsetHeight; return performance.now() - s; };
const all = [again(), again(), again(), again(), again()].sort((a, b) => a - b), s = document.getElementById("scroller"); s.scrollTop = s.scrollHeight;
const shots = performance.getEntriesByType("resource").filter((e) => /\/photo\//.test(e.name)), drawn = performance.getEntriesByType("resource").find((e) => /api\/thread/.test(e.name));
return JSON.stringify({ rows: t.children.length, nodes: t.querySelectorAll("*").length, height: s.scrollHeight, images: t.querySelectorAll("img").length, photos: shots.length, layout: Math.round(all[2]),
  threadAsked: Math.round(drawn.startTime), threadHere: Math.round(drawn.responseEnd), log: window.__m.log });
"""#
/// The next line of the list that lacks something and whose card is in the page, chosen as the page does.
let FIND = #"""
const j = await (await fetch("api/thread")).json(), done = window.__done = window.__done || [];
document.querySelector("#todo > summary")?.scrollIntoView();
let i = -1, card = null;
j.todo.forEach((t, n) => {
  if (i >= 0 || done.includes(t.recipe_id) || !t.missing.length) return;
  const mine = j.cards.filter((c) => c.recipe === t.recipe_id && c.kind === "recette"), c = mine.filter((x) => x.state === "ouverte").pop() || (!t.unpublished ? mine.filter((x) => x.line === "published").pop() : undefined);
  if (c && document.querySelector('li[data-card="' + c.id + '"]')) { i = n; card = c.id; }
});
if (i < 0) return "";
done.push(j.todo[i].recipe_id);
window.__card = card; window.__i = i;
const summary = document.querySelector("#todo > summary");
if (!summary || summary.hidden) { location.hash = "a-completer"; return "opened"; } // a copy whose list opens from the menu's first row
const s = summary.getBoundingClientRect();
return [s.left + 40, s.top + s.height / 2].join();
"""#
let AIM = #"""
const b = document.querySelectorAll("#todo-list button.todo-item")[window.__i];
b.scrollIntoView({ block: "nearest" });
const at = b.getBoundingClientRect(), m = window.__m, scroller = document.getElementById("scroller"), box = document.getElementById("todo"), seen = window.__seen = {};
const row = () => document.querySelector('li[data-card="' + window.__card + '"]'), view = () => scroller.getBoundingClientRect();
seen.away = Math.round((row().getBoundingClientRect().top - view().top) / view().height * 10) / 10;
const words = () => (document.querySelector(".asking") || {}).textContent || "", said = words(); // the question of the touch before may still be there
let last = "", start = 0;
const since = () => Math.round(performance.now() - m.from);
addEventListener("pointerdown", () => { m.log = []; m.from = performance.now(); (function frame() {
  const r = row(), v = view(), here = !!r && r.getBoundingClientRect().bottom > v.top + 40 && r.getBoundingClientRect().top < v.bottom - 40, ask = document.querySelector(".asking"), asked = !!ask && ask.getBoundingClientRect().height > 0 && words() !== said;
  if (!box.open && seen.closed === undefined) seen.closed = since();
  if (here && !box.open && seen.card === undefined) seen.card = since();
  if (asked && seen.up && seen.asked === undefined) seen.asked = since();
  const now = [box.open, asked, r && Math.round(r.getBoundingClientRect().top)].join();
  if (now !== last) { last = now; seen.settled = since(); }
  if (m.from && since() < 15000) requestAnimationFrame(frame);
})(); }, { capture: true, once: true });
addEventListener("click", () => { start = performance.now(); seen.up = since(); }, { capture: true, once: true });
addEventListener("click", () => { seen.handler = Math.round((performance.now() - start) * 10) / 10; const s = performance.now(); setTimeout(() => { seen.afterHandler = Math.round((performance.now() - s) * 10) / 10; }, 0); }, { once: true });
return [at.left + 60, at.top + at.height / 2].join();
"""#

final class Loads: NSObject, WKNavigationDelegate {
  var done: (() -> Void)?
  func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { done?(); done = nil }
}
NSApplication.shared.setActivationPolicy(.accessory)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
configuration.userContentController.addUserScript(WKUserScript(source: WATCH, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: configuration), loads = Loads()
view.navigationDelegate = loads
let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
window.contentView = view
window.orderFrontRegardless()

@MainActor func run(_ script: String) async -> String {
  await withCheckedContinuation { c in
    view.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
      switch result {
      case .success(let value): c.resume(returning: value as? String ?? "")
      case .failure(let e): print("script: \((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e.localizedDescription)"); c.resume(returning: "")
      }
    }
  }
}
@MainActor func wait(_ ms: UInt64) async { try? await Task.sleep(nanoseconds: ms * 1_000_000) }
@MainActor func press(_ said: String, _ what: String) async {
  let at = said.split(separator: ",").compactMap { Double($0) }
  if at.count != 2 { fail("\(what): \(said)") }
  for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
    let e = NSEvent.mouseEvent(with: kind, location: NSPoint(x: at[0], y: 852 - at[1]), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                               windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseDown ? 1 : 0)!
    if kind == .leftMouseDown { view.mouseDown(with: e); await wait(90) } else { view.mouseUp(with: e) }
  }
}

let home = URL(string: args[1] + "/cuisine/")!
let cookie = HTTPCookie(properties: [.name: "cuisine", .value: args[2], .domain: home.host!, .path: "/"])!
await configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
view.load(URLRequest(url: home))
for i in 0... { await wait(100); if await run(REST) == "ok" { break }; if i > 600 { fail("her thread never came") } }
await wait(3000)
let opening = await run(WHAT)
var said: [String] = []
for _ in 0..<touches {
  let summary = await run(FIND)
  if summary.isEmpty { break }
  if summary != "opened" { await press(summary, "the list") }
  await wait(700)
  await press(await run(AIM), "the line")
  await wait(6000)
  said.append(await run("window.__m.from = 0; return JSON.stringify({ ...window.__seen, log: window.__m.log });"))
}
if let image = try? await view.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
  try? png.write(to: URL(fileURLWithPath: args[4]))
}
print("{\"opening\":\(opening),\"touches\":[\(said.joined(separator: ","))]}")
exit(0)
