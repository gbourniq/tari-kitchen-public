// webkit-check.swift <code file> <address> <fixtures folder> — layer B's runner (design/architecture.md §17), run by
// webkit-check.sh only: the real site, driven in this computer WebKit (a WKWebView with no stored data), so the
// photos are redrawn by Apple's encoder — the engine an iPhone has and Playwright cannot run on this computer. It is not
// an iPhone. It comes in as she does, through the door: the copy's code is read here, from
// the file named (its line HER_CODE=…), typed on the page's own keys, and no digit of it is ever printed.
// Prints `ok (n) …` a case; red, `webkit: red (n) <what>` and exit 1. The three photos are made up: four flat
// quadrants written by ImageIO, the one that must show top left red (webkit-fixtures/, app/README.md).

import WebKit

func red(_ what: String) -> Never {
  print("webkit: red \(what)")
  exit(1)
}

let args = CommandLine.arguments
guard args.count == 4 else { red("usage: webkit-check.swift <code file> <address> <fixtures folder>") }
guard let file = try? String(contentsOfFile: args[1], encoding: .utf8) else { red("the code file could not be read") }
guard let found = file.range(of: "(?m)^HER_CODE=[0-9]{6}\\s*$", options: .regularExpression) else { red("the code file holds no line HER_CODE=<six digits>") }
let code = String(file[found]).trimmingCharacters(in: .whitespacesAndNewlines).suffix(6).description
let home = args[2] + "/"
let link = args[2] + "/cuisine/"
func scrub(_ text: String) -> String { text.replacingOccurrences(of: code, with: "<code>") }

/// The photos as picked, and the size each must be shown at: upright, long edge 2,048 px at most (§6).
let photos: [[String: Any]] = [("upright.jpg", 1600, 1200), ("orientation-6.jpg", 1200, 1600), ("twelve-mp.jpg", 2048, 1536)].map { name, width, height in
  guard let bytes = FileManager.default.contents(atPath: args[3] + "/" + name) else { red("no fixture \(name)") }
  return ["name": name, "b64": bytes.base64EncodedString(), "width": width, "height": height]
}

/// Case (1), on the home: nobody is signed in; two taps open nothing; the third, within a second and a half, does.
let TAPS = #"""
if (document.querySelector('a.mine')) return 'this browser is signed in before the door was tried';
const title = document.querySelector('#titre .large');
if (!title) return 'the home has no title to tap';
if (document.querySelector('a[href*="porte"]')) return 'the home has a link to the code screen';
title.click(); title.click();
await new Promise((done) => setTimeout(done, 400));
if (location.pathname !== '/') return 'two taps on the title opened something';
setTimeout(() => title.click(), 50);
return 'ok';
"""#

/// Case (1), on the code screen: no field; the keys live; each digit on the page's own key — the sixth sends.
let KEYS = #"""
if (document.querySelector('input, textarea, form')) return 'the code screen has a field';
const keys = Array.from(document.querySelectorAll('.key'));
if (keys.length !== 11) return 'the code screen has ' + keys.length + ' keys, not 11';
if (keys.some((k) => k.disabled)) return 'the door is paused or has no code: « ' + document.querySelector('.door-msg').textContent + ' »';
// The last digit is tapped once this has answered: a right code moves the page on, and would take the answer with it.
for (const digit of code.slice(0, 5)) {
  keys.find((k) => k.textContent === digit).click();
  await new Promise((done) => setTimeout(done, 80));
}
setTimeout(() => keys.find((k) => k.textContent === code[5]).click(), 80);
return 'ok';
"""#

/// Before the page's own script: what it reports of each photo (the `photo` event, §12) is kept for the checks.
let HOOK = #"""
window.__seen = [];
window.__errors = [];
window.addEventListener('error', function (e) { window.__errors.push(String(e.message || (e.target && e.target.src) || 'error')); }, true);
window.addEventListener('unhandledrejection', function (e) { window.__errors.push('rejected: ' + String(e.reason && e.reason.message || e.reason)); });
(function () {
  var real = window.fetch;
  window.fetch = function (url, init) {
    try {
      if (/\/api\/event$/.test(String(url)) && init && init.body) { var e = JSON.parse(init.body); if (e.kind === 'photo') window.__seen.push(e.data); }
    } catch (_) {}
    return real.apply(this, arguments);
  };
})();
"""#

let WAIT = #"""
const wait = (what, ms, test) => new Promise((done, fail) => {
  const end = Date.now() + ms;
  (function again() {
    let value;
    try { value = test(); } catch (e) { return fail(e); }
    if (value) return done(value);
    if (Date.now() > end) return fail(new Error(what));
    setTimeout(again, 200);
  })();
});
const mine = () => { const img = document.querySelector('#thread li.elle img[src*="photo/' + __seen[0].photo + '"]'); return img && img.closest('li'); };
"""#

/// Picks the photos as her file input would hand them and taps the arrow, with no words. `broken`: every way of
/// writing the redraw gives nothing. Then cases (2) and (3), by what the page reported and what it shows.
let PICK = WAIT + #"""
try {
  const input = document.getElementById('photo'), send = document.getElementById('send'), note = document.getElementById('note');
  if (!input || !send || !note || typeof W !== 'object') return 'her page is not what answered';
  if (document.visibilityState !== 'visible') return 'the page is hidden in the runner: it would never read the reply';
  // Her page's script is a module: WebKit may call the navigation finished before it has run. The page says when it has.
  await wait('her page\'s script never ran', 20000, () => document.documentElement.dataset.ready === '1');
  if (broken) {
    HTMLCanvasElement.prototype.toBlob = function (done) { done(null); };
    HTMLCanvasElement.prototype.toDataURL = function () { return 'data:,'; };
  }
  const pick = new DataTransfer();
  for (const p of photos) {
    const bin = atob(p.b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    pick.items.add(new File([bytes], p.name, { type: 'image/jpeg' }));
  }
  input.files = pick.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  // A photo starts its way when it is chosen; the arrow waits until every one has arrived, then it is tapped.
  await wait('the page reported fewer than ' + photos.length + ' photo(s) within 2 minutes', 120000, () => __seen.length >= photos.length);
  await wait('the arrow never woke once the photos had arrived', 20000, () => !send.disabled);
  send.click();
  if (broken) {
    const s = __seen[0];
    if (s.redrawn || s.stored !== 'original') return 'stored: ' + s.stored + ', redrawn: ' + s.redrawn;
    const where = await wait("the photo's own line is shown neither above the box nor in the thread", 20000, () => {
      if (!note.hidden && note.textContent === W.photoKind) return 'above the box';
      const last = document.querySelector('#thread > li:last-child');
      return last && last.classList.contains('chat') && last.textContent === W.photoKind ? 'in the thread' : null;
    });
    // In the thread, the line never stands alone: the photo's grey frame is in her message, right above it.
    if (where === 'in the thread') {
      const line = document.querySelector('#thread > li:last-child'), hers = line.previousElementSibling;
      if (!(hers && hers.classList.contains('elle') && hers.querySelector('.frame'))) return "the photo's line stands in the thread with no frame of the photo above it";
    }
    return 'ok an original, its line ' + where + (where === 'in the thread' ? ', its frame above it' : '');
  }
  const how = [];
  for (let i = 0; i < photos.length; i++) {
    const s = __seen[i], p = photos[i];
    if (s.stored !== 'photo') return p.name + ' stored: ' + s.stored + (s.refused ? ' (' + s.refused + ')' : '') + ' — ' + (s.why || []).join(' · ');
    const img = await wait(p.name + ' is not shown in her message', 30000, () => {
      const el = document.querySelector('#thread li.elle img[src*="photo/' + s.photo + '"]');
      return el && el.complete && el.naturalWidth ? el : null;
    });
    // Her thread draws the small copy (design/decisions.md), 720 px on the long side. The large one in its
    // place is what the site serves when it cannot make one: she loses nothing, so it is no red — a repair must not wait
    // for it — but the line below says it, and the event « petite photo » says why. The large one keeps its own size.
    const by = Math.min(1, 720 / Math.max(p.width, p.height)), w = p.width * by, h = p.height * by;
    const small = Math.abs(img.naturalWidth - w) <= 1 && Math.abs(img.naturalHeight - h) <= 1;
    if (!small && (img.naturalWidth !== p.width || img.naturalHeight !== p.height)) return p.name + ' is shown ' + img.naturalWidth + ' × ' + img.naturalHeight + ', neither its small copy of ' + Math.round(w) + ' × ' + Math.round(h) + ' nor its own size';
    const large = new Image();
    large.src = img.src.replace(/\/720$/, '');
    await wait(p.name + ' never came at the address the viewer opens', 30000, () => large.complete && large.naturalWidth);
    if (large.naturalWidth !== p.width || large.naturalHeight !== p.height) return p.name + ' is stored ' + large.naturalWidth + ' × ' + large.naturalHeight + ', not ' + p.width + ' × ' + p.height;
    // Its top left corner, read once the image is decoded: WebKit decodes a large image after `complete` is true,
    // and drawn before that it gives an empty pixel — which read as « not the right way up » once (run on an earlier commit).
    const px = await wait(p.name + ' was shown but never decoded', 20000, () => {
      const el = document.querySelector('#thread li.elle img[src*="photo/' + s.photo + '"]') || img;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 4;
      const g = canvas.getContext('2d');
      g.drawImage(el, 0, 0, 4, 4);
      const d = g.getImageData(0, 0, 1, 1).data;
      return d[3] === 255 ? d : null;
    });
    if (!(px[0] > 200 && px[1] < 80 && px[2] < 80)) return p.name + ' is not shown the right way up: its top left is rgb(' + px[0] + ', ' + px[1] + ', ' + px[2] + '), redrawn by ' + s.how;
    how.push(s.how + (small ? '' : ' (NO SMALL COPY: the large one is shown)'));
  }
  return 'ok stored: photo, upright — ' + how.join(', ');
} catch (e) {
  // What the page shows when a wait runs out: its tiles, its line, and any error it met — so a red names its cause.
  const tiles = Array.from(document.querySelectorAll('#tray .tile')).map((t) => t.className).join(' | ');
  return String(e && e.message) + ' — tiles: [' + tiles + '], the line: « ' + ((document.getElementById('note') || {}).textContent || '') + ' », page errors: [' + __errors.join(' ; ') + ']';
}
"""#

/// Case (4), on the message case (2) just sent — photos and no words: it is not an empty bubble, and a reply comes.
let REPLY = WAIT + #"""
try {
  await wait('no reply within 4 minutes', 240000, () => {
    const li = mine();
    if (!li) return null;
    // Her photos, and no bubble with nothing in it: photos sent with no words have no bubble around them.
    if (!li.querySelector('img') || Array.prototype.some.call(li.querySelectorAll('p'), (c) => !c.textContent.trim())) throw new Error('her message shows an empty bubble');
    let reply = false;
    for (let n = li.nextElementSibling; n; n = n.nextElementSibling) {
      if (n.querySelector('button.retry')) throw new Error('the turn failed: « ' + W.retry + ' » is shown');
      if (n.classList.contains('chat') && n.id !== 'wait' && n.textContent.trim()) reply = true;
    }
    return reply && !document.getElementById('wait'); // the waiting row is gone once the reply is drawn
  });
  // A reply of the model's — not the chat's fixed line of a turn that failed or met the day's cap, which the page
  // shows as a chat message too, with no button the same day. The thread as the server holds it says which.
  const base = location.pathname.replace(/[^\/]*$/, '');
  const thread = await (await fetch(base + 'api/thread')).json();
  const at = thread.messages.findIndex((m) => m.photos.indexOf(__seen[0].photo) >= 0);
  const after = at < 0 ? [] : thread.messages.slice(at + 1).filter((m) => m.who === 'chat');
  if (!after.length) return 'her message is not in the thread the server holds';
  if (after.some((m) => m.fixed_id)) return 'no reply of the model: the chat answered with its fixed line « ' + after.find((m) => m.fixed_id).fixed_id + ' » (a failed turn, or the day\'s cap)';
  return 'ok a message that is not empty, a reply';
} catch (e) { return String(e && e.message); }
"""#

final class Loads: NSObject, WKNavigationDelegate {
  var done: ((String?) -> Void)?
  func end(_ error: String?) { done?(error); done = nil }
  func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { end(nil) }
  func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { end(error.localizedDescription) }
  func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { end(error.localizedDescription) }
}

// A window of a phone's size, in front: a page in no window is « hidden », and her page reads a reply only while shown.
NSApplication.shared.setActivationPolicy(.accessory)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
configuration.userContentController.addUserScript(WKUserScript(source: HOOK, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: configuration)
let loads = Loads()
view.navigationDelegate = loads
let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
window.title = "webkit-check"
window.contentView = view
window.orderFrontRegardless()

@MainActor func open(_ address: String = link) async -> String? {
  await withCheckedContinuation { c in
    loads.done = { c.resume(returning: $0) }
    view.load(URLRequest(url: URL(string: address)!))
  }
}
/// Waits until the page is at this path — a tap or a right code moves it there by itself — ten seconds at most.
@MainActor func arrived(at path: String) async -> Bool {
  for _ in 0..<50 {
    if await run("return location.pathname + ' ' + document.readyState;", [:]) == path + " complete" { return true }
    try? await Task.sleep(nanoseconds: 200_000_000)
  }
  return false
}
@MainActor func run(_ script: String, _ arguments: [String: Any]) async -> String {
  await withCheckedContinuation { c in
    view.callAsyncJavaScript(script, arguments: arguments, in: nil, in: .page) { result in
      switch result {
      case .success(let value): c.resume(returning: value as? String ?? "the page gave no answer")
      case .failure(let error): c.resume(returning: "\(error)")
      }
    }
  }
}
func check(_ n: Int, _ result: String) {
  guard result.hasPrefix("ok ") else { red("(\(n)) \(scrub(result))") }
  print("ok (\(n)) \(scrub(result.dropFirst(3).description))")
}

// (1) the door: a phone that is not signed in; two taps on the home's title open nothing, the third the code screen;
// the copy's code on the page's own keys; her section; the cookie kept across a reload; « Menu » on the home (design/product.md: it replaces the old link to her section).
if let error = await open(home) { red("(1) the home did not load: \(scrub(error))") }
let taps = await run(TAPS, [:])
if taps != "ok" { red("(1) \(scrub(taps))") }
if !(await arrived(at: "/porte")) { red("(1) three taps on the title did not open the code screen") }
let typed = await run(KEYS, ["code": code])
if typed != "ok" { red("(1) \(scrub(typed))") }
if !(await arrived(at: "/cuisine/")) { red("(1) the code did not open her section: " + scrub(await run("return 'the code screen says « ' + ((document.querySelector('.door-msg') || {}).textContent || '') + ' »';", [:]))) }
if let error = await open() { red("(1) her section did not load again: \(scrub(error))") }
if !(await arrived(at: "/cuisine/")) { red("(1) the sign-in was not kept across a reload") }
if let error = await open(home) { red("(1) the home did not load: \(scrub(error))") }
check(1, await run("return document.querySelector('a#menu[href=\"/cuisine/menu\"]') ? 'ok the door, the code, the cookie kept, her way back on the home' : 'the home shows no way back to her section for a signed-in phone';", [:]))
// (2) then (4): the three photos in one message with no words — one real photo turn. (3) last: an original sent alone
// opens no turn, and waits for her next message's.
if let error = await open() { red("(2) the page did not load: \(scrub(error))") }
check(2, await run(PICK, ["photos": photos, "broken": false]))
check(4, await run(REPLY, [:]))
if let error = await open() { red("(3) the page did not load: \(scrub(error))") }
check(3, await run(PICK, ["photos": [photos[0]], "broken": true]))
exit(0)
