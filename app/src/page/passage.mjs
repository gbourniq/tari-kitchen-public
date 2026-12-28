// @ts-check
// The photo that travels to its recipe, and back (design/decisions.md): the browser's own passage
// between two real pages, on the home and a recipe's page alone. Written into their head by src/readers.ts, its
// comments and its `export` taken off: it must listen before the first drawing. Only the photo has a name, `plat`,
// given at the last moment and taken off at once after; no photo named, no passage. A browser without it hears nothing.
//
// The two pages agree by one note in the tab: the recipe's address, which of its links was touched, that photo, and
// where the home was read. An iPhone before the newest does not tell a page where it comes from. Nothing is sent.

/** False: no passage on the phone's own way back, nor where a phone does not tell it from a link. To be settled on a real iPhone (the swipe from the edge). */
const PHONES_WAY_BACK = true;
const KEY = "passage", NAME = "viewTransitionName";
/** @typedef {{ to: string, n: number, photo: string, y: number, r: string, from: string }} Note */

export function passage() {
  /** @type {any} */
  let named = null;
  /** @type {HTMLAnchorElement | null} */
  let touched = null;
  const page = /** @type {any} */ (window);
  /** @returns {Note | null} */
  const note = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; } };
  const keep = (/** @type {Note} */ v) => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } };
  const off = () => { if (named) named.style[NAME] = ""; named = null; };
  const links = (/** @type {string} */ path) => [...document.links].filter((a) => a.pathname === path);
  /** The photo of a dish in a row, a tile, the big picture, a plate of the living home: its frame, which has the corners. Never a letter nor a paper page. */
  const frame = (/** @type {Element | undefined} */ a) => a?.querySelector(".thumb.dish, .ph, .cover .pz, .plat") ?? null;
  /** The recipe's own: the plate itself under the living home, unless it is opened whole (its photo is then under no name; a paper page is never the photo the home noted). */
  const hero = () => document.querySelector(".hero:not(.entiere) .plat, .hero > img:not(.paper), .strip > img:not(.paper)");
  const idOf = (/** @type {Element | null} */ n) => {
    const p = /** @type {HTMLImageElement | null} */ (n && (n.matches("img") ? n : n.querySelector("img")));
    return (/\/photo\/(\w{32})/.exec((p && (p.dataset.p || p.currentSrc || p.src)) || "") || [])[1] || "";
  };
  const whole = (/** @type {Element} */ n) => { const p = /** @type {HTMLImageElement} */ (n.matches("img") ? n : n.querySelector("img")); return p.complete && p.naturalWidth > 1; };
  /** At least half of it on the screen, across and down; in the living home's row, only the plate in front, and still. */
  const seen = (/** @type {Element} */ n) => {
    const b = n.getBoundingClientRect(), part = (/** @type {number} */ a, /** @type {number} */ z, /** @type {number} */ size) => Math.min(z, size) - Math.max(a, 0) >= (z - a) / 2;
    if (n.closest(".tour") && Math.abs(b.left + b.right - document.body.clientWidth) > 3) return false;
    return b.width > 0 && part(b.top, b.bottom, innerHeight) && part(b.left, b.right, innerWidth);
  };
  const corners = (/** @type {Element} */ n) => getComputedStyle(n.closest(".hero") || n).borderTopLeftRadius;
  /** The name for this passage alone; `r`: the corners it leaves with, when it arrives. */
  const name = (/** @type {any} */ n, /** @type {any} */ way, r = "") => {
    off();
    named = n;
    n.style[NAME] = "plat";
    if (r) { const s = document.documentElement.style; s.setProperty("--de", r); s.setProperty("--vers", corners(n)); }
    way.finished.then(off, off);
  };

  addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
    touched = e.target.closest("a[href]") || touched;
  }, true);
  addEventListener("pageshow", (e) => { if (e.persisted) touched = null; });

  page.addEventListener("pageswap", (/** @type {any} */ e) => {
    const way = e.viewTransition;
    if (!way) return;
    const home = document.body.classList.contains("home"), was = note(), to = e.activation?.entry?.url;
    if (home) {
      const a = touched, n = frame(a || undefined);
      if (a && n && whole(n) && seen(n) && (!to || new URL(to).pathname === a.pathname)
        && keep({ to: a.pathname, n: links(a.pathname).indexOf(a), photo: idOf(n), y: scrollY, r: corners(n), from: "home" })) return name(n, way);
    } else {
      const n = hero(), path = to ? new URL(to).pathname : touched ? touched.pathname : "/";
      if (n && was && was.to === location.pathname && was.photo === idOf(n) && path === "/" && whole(n) && seen(n)
        && keep({ ...was, r: corners(n), from: "recipe" })) return name(n, way);
    }
    way.skipTransition();
  });

  page.addEventListener("pagereveal", (/** @type {any} */ e) => {
    const way = e.viewTransition, was = note();
    if (!way) return;
    const home = document.body.classList.contains("home");
    if (was && was.from === (home ? "recipe" : "home")) {
      keep({ ...was, from: "" });
      if (!home) {
        const n = hero();
        if (n && was.to === location.pathname && was.photo === idOf(n) && seen(n)) return name(n, way, was.r);
      } else {
        // By the phone's way back the home is where it was read, before its photo is looked for; by a link, at its top.
        // An iPhone that does not say which: only where it was read.
        const nav = page.navigation?.activation?.navigationType, back = nav === "traverse";
        const a = links(was.to)[was.n], n = frame(a), track = a?.closest(".piste");
        if (back && Math.abs(scrollY - was.y) > 1) scrollTo(0, was.y);
        if (back && track && a) track.scrollLeft = a.offsetLeft - /** @type {HTMLElement} */ (track.firstElementChild).offsetLeft;
        if ((PHONES_WAY_BACK || (nav && !back)) && n && idOf(n) === was.photo && seen(n) && ((nav && !back) || Math.abs(scrollY - was.y) < 2)) return name(n, way, was.r);
      }
    }
    way.skipTransition();
  });
}
