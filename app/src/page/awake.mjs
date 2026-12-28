// @ts-check
// « Garder l'écran allumé » (design/decisions.md; src/awake.ts serves this file): one
// switch on a recipe's page, at the right of « Étapes » or under it when the width lacks, that keeps the screen awake by the Screen Wake Lock API. The switch
// is MADE here and is in no page's markup: where this file does not run, or the phone has no such thing, the recipe is
// the page it always was. Off at first; nothing is stored, nothing sounds, nothing is sent. Its words come on its own
// tag (`data-word`, `data-hour`, `data-no`), its look is site-carnet.css's. A phone that refuses: the switch goes back to
// off and `data-no` stands in the place of its line, until the switch is touched again.
// It lets go after ONE HOUR without a touch: a phone forgotten on the counter must not run its battery down. Its
// line under it says so from the start. The hour is read on the clock: a timer may stand still while the phone is locked.

(function () {
  const tag = /** @type {HTMLScriptElement | null} */ (document.currentScript);
  const word = tag && tag.dataset.word;
  const hour = (tag && tag.dataset.hour) || "";
  const refused = (tag && tag.dataset.no) || "";
  const steps = document.querySelector(".steps");
  let head = steps && steps.previousElementSibling;
  if (head && head.className === "how") head = head.previousElementSibling; // the short line stays next to the list
  const api = /** @type {WakeLock | undefined} */ (navigator.wakeLock);
  if (!word || !head || !api || typeof api.request !== "function") return;
  const icon = /** @type {any} */ (navigator).standalone === true || (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches);
  if (icon && beforeTheFix(navigator.userAgent, navigator.maxTouchPoints)) return;

  /**
   * An iPhone or an iPad whose iOS is below 18.4: run from a Home Screen icon it has the function and lets the screen go
   * dark all the same (WebKit bug 254545, fixed in 18.4; review of the second release, finding 4), so no switch is drawn.
   * An iPad that calls itself a Macintosh is known by its touches, and its version by `Version/` (its « Mac OS X » is
   * frozen). WHERE NO VERSION CAN BE READ WITH CERTAINTY — such an iPad's icon with no `Version/`, any other address
   * line — the answer is no, and the switch is drawn as before.
   * @param {string} ua @param {number} touches
   */
  function beforeTheFix(ua, touches) {
    const at = /\((?:iPhone|iPad|iPod)[^)]*? OS (\d+)_(\d+)/.exec(ua) || (touches > 1 && /\(Macintosh;/.test(ua) ? /\bVersion\/(\d+)\.(\d+)/.exec(ua) : null);
    return !!at && (Number(at[1]) < 18 || (Number(at[1]) === 18 && Number(at[2]) < 4));
  }

  /** What the switch says she asked for, and what the phone holds. */
  let wanted = false;
  /** @type {WakeLockSentinel | null} */
  let lock = null;
  let asking = false;
  /** When the page was last touched, by the clock, and the next look at it. */
  let touched = 0;
  let timer = 0;
  const HOUR_MS = 3600000;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "awake";
  button.setAttribute("role", "switch");
  const label = document.createElement("span");
  label.className = "awake-word";
  label.textContent = word;
  const track = document.createElement("span");
  track.className = "awake-track";
  track.setAttribute("aria-hidden", "true");
  button.append(label, track);
  // « Étapes », the switch at its right or under it, and under both its line: the hour, or that the phone refuses.
  const row = document.createElement("div");
  row.className = "awake-row";
  const note = document.createElement("p");
  note.className = "awake-no";
  note.id = "awake-line";
  note.setAttribute("role", "status");
  note.textContent = hour;
  button.setAttribute("aria-describedby", note.id);

  function set(/** @type {boolean} */ on) {
    wanted = on;
    button.setAttribute("aria-checked", String(on));
  }

  function letGo() {
    const held = lock;
    lock = null;
    if (held) held.release().catch(() => {});
  }

  /** An hour or more since the last touch: off, and let go. Less: looked at again when the hour would be up. */
  function look() {
    clearTimeout(timer);
    if (!wanted) return;
    const left = HOUR_MS - (Date.now() - touched);
    if (left > 0) { timer = setTimeout(look, Math.min(left, HOUR_MS)); return; }
    set(false);
    letGo();
  }

  async function ask() {
    if (!wanted || asking || (lock && !lock.released) || document.visibilityState !== "visible") return;
    asking = true;
    try {
      const got = await /** @type {WakeLock} */ (api).request("screen");
      if (!wanted) { got.release().catch(() => {}); return; } // switched off while the phone was answering
      lock = got;
      // Taken back by the phone while the page is in view (a low battery): the switch does not go on saying « on ».
      got.addEventListener("release", () => {
        if (lock !== got) return;
        lock = null;
        if (document.visibilityState === "visible") set(false);
      });
    } catch (_) {
      // Refused in view: off again. Refused because the page left the front meanwhile: asked again when it is back.
      if (document.visibilityState === "visible") { set(false); note.textContent = refused; }
    } finally {
      asking = false;
    }
  }

  set(false);
  button.addEventListener("click", () => {
    note.textContent = hour;
    touched = Date.now();
    set(!wanted);
    look();
    if (wanted) ask();
    else letGo();
  });
  // A touch anywhere, a scroll, a key or the wheel: the hour begins again. The timer is left as it is, and reads the clock when it rings.
  for (const kind of ["pointerdown", "scroll", "keydown", "wheel"]) document.addEventListener(kind, () => { touched = Date.now(); }, { passive: true, capture: true });
  // Behind: the phone drops the lock itself; it is forgotten here at once, so
  // that its late `release` is never taken for one in view. Back in front: the hour is
  // read first — once up, it is off and nothing is asked — then the screen is asked for again.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { look(); ask(); }
    else letGo();
  });
  // Left for another page: off, and so it is found by the phone's way back.
  addEventListener("pagehide", () => {
    set(false);
    look();
    letGo();
  });
  head.before(row);
  row.append(head, button, note);
})();
