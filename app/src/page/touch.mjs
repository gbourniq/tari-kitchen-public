// @ts-check
// Every touch is seen, and a wait has one sign (design/decisions.md): ONE script for the readers' pages
// and for her kitchen's (src/touch.ts serves it; its styles are src/touch.css). It calls nobody and holds no word.
//
// A touch on a link that leaves the page puts `going` on it, so its pressed ground holds once the finger has gone; if
// nothing has come after 0.3 s, one line shows at the top of the screen. Both go when the page is shown again by the
// way back. A control that stays on the page is never held from here: the page's own script, which alone knows when the
// answer is there, says so — `going.hold(control)` as it asks, `going.release(control)` at the answer AND at a failure.

(function () {
  // (design/product.md, v2.152) The ring round a control is a keyboard's. A browser draws it too on what a script gives
  // the focus to — « Menu » once its panel has closed — though she only ever touched. So the page says how it is used:
  // by `hands`, from the start and from each touch, until the key Tab, the one key a phone's own keyboard has not. The
  // styles draw no ring under it (src/touch.css). Without this script the rings are the browser's.
  const root = document.documentElement.classList;
  root.add("hands");
  addEventListener("keydown", (e) => { if (e.key === "Tab") root.remove("hands"); }, true);
  addEventListener("pointerdown", () => root.add("hands"), true);

  const LINE_AFTER = 300;
  /** No browser says that a page it was asked for will never come: past this, the link lets go by itself. */
  const GIVEN_UP = 20_000;

  /** @type {Set<Element>} */
  const held = new Set();
  /** @type {Element | null} */
  let leaving = null;
  /** @type {HTMLElement | null} */
  let line = null;
  let soon = 0, never = 0;

  function show() {
    soon = 0;
    for (const n of held) if (!n.isConnected) held.delete(n); // the page has drawn that part again: nothing there waits
    if (!held.size) return;
    line = document.createElement("div");
    line.className = "going-line";
    line.setAttribute("aria-hidden", "true");
    document.body.append(line);
  }

  /** @param {Element} control */
  function hold(control) {
    control.classList.add("going");
    held.add(control);
    if (!line && !soon) soon = setTimeout(show, LINE_AFTER);
  }

  /** @param {Element} control */
  function release(control) {
    control.classList.remove("going");
    held.delete(control);
    if (held.size) return;
    clearTimeout(soon);
    soon = 0;
    line?.remove();
    line = null;
  }

  // --- a small copy the site does not give is asked for large, once

  // A page left open while the site goes back to an older version (review of the second release, finding 5): that one
  // does not know a small photo's address, `/photo/<id>-720.jpg` or `-1200.jpg` on the site and `/photo/<id>/720` in her kitchen.
  const SMALL_ADDRESS = /(\/photo\/[0-9a-f]{32})(?:-(?:720|1200)(\.jpg)|\/720)$/;
  /** Once for a photo, whatever is written in it afterwards: never a loop. @type {WeakSet<HTMLImageElement>} */
  const enlarged = new WeakSet();
  /** True: the large one is on its way. `currentSrc` is what was truly asked, and is empty while nothing was. @param {HTMLImageElement} p */
  function askLarge(p) {
    const asked = p.currentSrc;
    if (enlarged.has(p) || !SMALL_ADDRESS.test(asked)) return false;
    enlarged.add(p);
    p.removeAttribute("srcset");
    p.removeAttribute("sizes");
    p.src = asked.replace(SMALL_ADDRESS, "$1$2");
    return true;
  }

  // --- a photo that is not there shows its quiet ground and nothing else

  /** Each photo held in its place with nothing drawn in it, and its own style as it was. @type {Map<HTMLImageElement, string>} */
  const quiet = new Map();

  /**
   * When a page is left, WebKit gives up the photos still on their way and draws its broken picture's sign, a blue « ? »,
   * in each. It draws it in the room a photo has inside its padding: so each keeps
   * its size, all of it padding, and only its ground is left. One that arrives all the same takes its own style back.
   * @param {HTMLImageElement[]} photos
   */
  function hush(photos) {
    const places = photos.filter((p) => !quiet.has(p)).map((p) => ({ p, at: p.getBoundingClientRect() })); // all read, then all written
    for (const { p, at } of places) {
      if (!at.width || !at.height) continue;
      const own = p.style.cssText;
      quiet.set(p, own);
      p.style.cssText = `${own}; box-sizing: border-box; width: ${at.width}px; height: ${at.height}px; padding: ${at.height / 2}px ${at.width / 2}px`;
      p.addEventListener("load", () => { p.style.cssText = own; quiet.delete(p); }, { once: true });
    }
  }
  const missing = () => Array.from(document.images).filter((p) => !p.complete || !p.naturalWidth);
  // One the site could not give, before this script ran or after.
  hush(missing().filter((p) => p.complete && !askLarge(p)));
  addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement && !askLarge(e.target)) hush([e.target]); }, true);

  function stay() {
    clearTimeout(never);
    if (leaving) release(leaving);
    leaving = null;
  }
  /** Still here, or here again: what the browser gave up is asked again, and shown once it is whole. */
  function askAgain() {
    for (const p of quiet.keys()) if (p.isConnected) p.src = p.src;
  }

  // On the window, so after the page's own scripts: a touch one of them has answered (`preventDefault`) is not a leaving.
  addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
    const link = /** @type {HTMLAnchorElement | null} */ (e.target.closest("a[href]"));
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    // Another site opens over the page from her Home Screen icon: this page would stay, and stay pressed.
    const to = new URL(link.href, location.href);
    if (to.origin !== location.origin || (to.hash && to.pathname + to.search === location.pathname + location.search)) return;
    stay();
    leaving = link;
    hold(link);
    hush(missing());
    never = setTimeout(() => { stay(); askAgain(); }, GIVEN_UP);
  });
  // Left, or shown again by the phone's own way back, which brings a page back as it was left: nothing stays pressed.
  for (const at of /** @type {const} */ (["pagehide", "pageshow"])) addEventListener(at, (e) => {
    for (const n of [...held]) release(n);
    stay();
    if (at === "pageshow" && e.persisted) askAgain();
  });

  // An iPhone draws `:active` only where the page hears touches.
  document.addEventListener("touchstart", () => {}, { passive: true });

  /** @type {any} */ (window).going = { hold, release };
})();
