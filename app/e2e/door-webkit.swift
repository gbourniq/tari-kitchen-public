// door-webkit.swift <address> <the made-up code> <open|day> — the browser of e2e/door-webkit.mjs, compiled and run by it
// alone: this computer WebKit, with nothing kept from another run, in a window of a phone's size. It opens the
// code screen, and types the code on the page's own keys (`open`: her section must then be shown) or reads that the day
// is over (`day`). Silent when it is so; otherwise one line, and exit 1. Not an iPhone.

import WebKit

func red(_ what: String) -> Never {
  print(what)
  exit(1)
}
let args = CommandLine.arguments
guard args.count == 4, let address = URL(string: args[1]) else { red("usage: door-webkit <address> <code> <open|day>") }

/// The code screen: its keys, its line; and, to open, five digits now and the sixth once this has answered, since a right code moves the page on.
let SCREEN = #"""
const keys = Array.from(document.querySelectorAll('.key')), line = document.querySelector('.door-msg');
if (keys.length !== 11 || !line) return '';
const live = keys.filter((k) => !k.disabled).length;
if (expected === 'day') return live === 0 && /jusqu'à demain/.test(line.textContent) ? 'ok' : live + ' keys live, « ' + line.textContent + ' »';
if (live !== 11 || line.textContent) return live + ' keys live, « ' + line.textContent + ' »';
const tap = (digit) => keys.find((k) => k.textContent === digit).click();
for (const digit of code.slice(0, 5)) tap(digit);
setTimeout(() => tap(code[5]), 80);
return 'ok';
"""#
/// Her section, or what the door said instead: a try refused for its origin leaves the line of a lost connection.
let OPENED = #"""
if (location.pathname === '/cuisine/') return document.querySelector('#thread') ? 'ok' : '';
const line = document.querySelector('.door-msg');
return line && line.textContent && line.textContent !== W.wait ? 'the door said « ' + line.textContent + ' »' : '';
"""#

NSApplication.shared.setActivationPolicy(.accessory)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 393, height: 852), configuration: configuration)
let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
window.title = "door-webkit"
window.contentView = view
window.orderFrontRegardless()

@MainActor func run(_ script: String) async -> String {
  await withCheckedContinuation { c in
    view.callAsyncJavaScript(script, arguments: ["code": args[2], "expected": args[3]], in: nil, in: .page) { result in
      switch result {
      case .success(let value): c.resume(returning: value as? String ?? "")
      case .failure: c.resume(returning: "") // between two pages: asked again
      }
    }
  }
}
/// Asked ten times a second, for thirty seconds, until the page has something to say.
@MainActor func until(_ script: String, _ what: String) async {
  for _ in 0..<300 {
    let said = await run(script)
    if said == "ok" { return }
    if !said.isEmpty { red(said) }
    try? await Task.sleep(nanoseconds: 100_000_000)
  }
  red(what)
}

view.load(URLRequest(url: address))
await until(SCREEN, "the code screen never came")
if args[3] == "open" { await until(OPENED, "her section never came") }
exit(0)
