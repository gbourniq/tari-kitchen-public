// swift-measure.swift <address> <a recipe's path> <a picture's file> — the browser of e2e/swift-measure.mjs, compiled and run by it alone:
// this computer WebKit in a window of a phone's size. It opens the home, presses a recipe's row for 90 ms —
// this computer's mouse, not a finger: when an iPhone draws `:active` is not seen here — and reads when the first thing changed on the screen, when the recipe could be read (the page's first paint with its
// words) and when its photo was whole. Then the same visit a second time, for what is asked again.
// Prints « first visit over » and « second visit over », waits for a line after each, and ends with one line of JSON, in milliseconds since the touch.
// Not an iPhone.

import WebKit

func fail(_ what: String) -> Never {
  print(what)
  exit(1)
}
setvbuf(stdout, nil, _IOLBF, 0)
let args = CommandLine.arguments
guard args.count == 4 else { fail("usage: swift-measure <address> <a recipe's path> <the picture's file>") }

/// The touch: from the finger's landing, every frame is compared with the row as it was — its ground, its shade, its
/// size, its photo's, and what stands before and after it — until the page is left. The first frame that differs is kept.
let TOUCH = #"""
const row = document.querySelector('.rrow[href="' + path + '"]');
if (!row) return 'the home has no row for ' + path;
row.scrollIntoView({ block: 'center' });
await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const look = () => [[row, null], [row, '::before'], [row, '::after'], ...Array.from(row.children, (n) => [n, null])].map(([n, p]) => {
  const s = getComputedStyle(n, p);
  return [s.backgroundColor, s.backgroundImage, s.opacity, s.filter, s.boxShadow, s.transform, s.outlineStyle, s.outlineColor, s.content, s.color].join();
}).join('|') + '|' + (document.querySelector('[aria-busy], progress') ? 'busy' : '');
const was = look(), now = () => performance.timeOrigin + performance.now();
for (const k of ['from', 'change']) sessionStorage.removeItem(k);
addEventListener('pointerdown', () => sessionStorage.setItem('from', String(now())), { capture: true, once: true });
(function frame() {
  if (look() !== was) { // noted at once, in case the page goes; then with the frame that shows it
    sessionStorage.setItem('change', String(now()));
    requestAnimationFrame(() => sessionStorage.setItem('change', String(now())));
    return;
  }
  requestAnimationFrame(frame);
})();
const at = row.getBoundingClientRect();
return [at.left + 160, at.top + 20].join();
"""#

/// On the recipe's page: null until its words have been painted and its photo is whole.
let READ = #"""
if (location.pathname !== path) return '';
const paint = performance.getEntriesByName('first-contentful-paint')[0], img = document.querySelector('.hero img');
if (!paint || !document.querySelector('.lines li') || !img || !img.complete || !img.naturalWidth) return '';
const from = Number(sessionStorage.getItem('from')), change = Number(sessionStorage.getItem('change')) || 0, since = (t) => Math.round(performance.timeOrigin + t - from);
const file = performance.getEntriesByType('resource').find((e) => e.name === img.src), readable = since(paint.startTime);
return JSON.stringify({ change: change ? Math.round(change - from) : readable, lit: change > 0, readable, photo: Math.max(readable, file ? since(file.responseEnd) : since(performance.now())) });
"""#

/// The home at rest: every photo it has asked for is whole.
let REST = "return document.readyState === 'complete' && Array.from(document.images).filter((i) => i.loading !== 'lazy').every((i) => i.complete) ? 'ok' : '';"

final class Loads: NSObject, WKNavigationDelegate {
  var done: ((String?) -> Void)?
  func end(_ error: String?) { done?(error); done = nil }
  func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { end(nil) }
  func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { end(error.localizedDescription) }
  func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { end(error.localizedDescription) }
}

// A store on disk, as a phone's is — this small program's own, emptied before and after — or nothing could be kept.
NSApplication.shared.setActivationPolicy(.accessory)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .default()
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: configuration)
let loads = Loads()
view.navigationDelegate = loads
let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
window.title = "swift-measure"
window.contentView = view
window.orderFrontRegardless()

@MainActor func empty() async {
  await configuration.websiteDataStore.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
}
@MainActor func run(_ script: String) async -> String {
  await withCheckedContinuation { c in
    view.callAsyncJavaScript(script, arguments: ["path": args[2]], in: nil, in: .page) { result in
      switch result {
      case .success(let value): c.resume(returning: value as? String ?? "")
      case .failure: c.resume(returning: "") // between two pages: asked again
      }
    }
  }
}
@MainActor func until(_ script: String, _ what: String) async -> String {
  for _ in 0..<600 {
    let said = await run(script)
    if !said.isEmpty { return said }
    try? await Task.sleep(nanoseconds: 100_000_000)
  }
  fail(what)
}
/// The recipe's row pressed 90 ms and let go, by this computer mouse events handed to this window alone: the page's
/// `:active` answers to them, as it does not to events a script makes up.
@MainActor func touch() async {
  let said = await run(TOUCH), at = said.split(separator: ",").compactMap { Double($0) }
  if at.count != 2 { fail("the touch: \(said)") }
  for (kind, held) in [(NSEvent.EventType.leftMouseDown, 90), (.leftMouseUp, 0)] {
    let e = NSEvent.mouseEvent(with: kind, location: NSPoint(x: at[0], y: 852 - at[1]), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                               windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseDown ? 1 : 0)!
    if kind == .leftMouseDown { view.mouseDown(with: e) } else { view.mouseUp(with: e) }
    try? await Task.sleep(nanoseconds: UInt64(held) * 1_000_000)
  }
}
@MainActor func visit() async -> String {
  let error: String? = await withCheckedContinuation { c in
    loads.done = { c.resume(returning: $0) }
    view.load(URLRequest(url: URL(string: args[1] + "/")!))
  }
  if let error { fail("the home did not load: \(error)") }
  _ = await until(REST, "the home never came to rest within a minute")
  try? await Task.sleep(nanoseconds: 500_000_000)
  await touch()
  return await until(READ, "the recipe was never whole within a minute")
}

await empty()
let first = await visit()
print("first visit over")
_ = readLine()
_ = await visit()
print("second visit over")
_ = readLine()
// The home again, nothing kept: touched as soon as its rows are there, its photos on their way; and a picture.
await empty()
view.load(URLRequest(url: URL(string: args[1] + "/")!))
try? await Task.sleep(nanoseconds: 200_000_000)
_ = await until("return location.pathname === '/' && document.readyState !== 'loading' && document.querySelector('.rrow') ? 'ok' : '';", "the home never came")
try? await Task.sleep(nanoseconds: 300_000_000)
await touch()
try? await Task.sleep(nanoseconds: 160_000_000)
if let image = try? await view.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
  try? png.write(to: URL(fileURLWithPath: args[3]))
}
await empty()
print(first)
exit(0)
