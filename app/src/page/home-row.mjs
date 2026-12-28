// @ts-check
// The row of recipes a finger slides (design/decisions.md): the browser does all of it. Written into
// the page just after the row by src/home-row.ts, its `export`s taken off, so it runs before any photo but the first
// is asked for. It follows no finger and moves nothing by itself.

/** One clear dot, in the place of a photo not asked for yet: a photo with no address at all would read as one that did not come (touch.mjs). */
const WAITS = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export function start() {
  const fig = /** @type {HTMLElement | null} */ (document.querySelector(".rangee"));
  if (!fig) return;
  const track = /** @type {HTMLElement} */ (fig.querySelector(".piste"));
  const cards = /** @type {HTMLElement[]} */ ([...track.children]);
  const [prev, next] = /** @type {HTMLButtonElement[]} */ ([...fig.querySelectorAll(".go")]);
  const photo = (/** @type {Element} */ card) => /** @type {HTMLImageElement} */ (card.querySelector("img"));
  // The others wait until they are about to show.
  for (const card of cards.slice(1)) {
    const im = photo(card);
    im.dataset.p = im.getAttribute("src") || "";
    im.src = WAITS;
  }
  const eye = new IntersectionObserver((seen) => {
    for (const e of seen) {
      if (!e.isIntersecting) continue;
      const im = photo(e.target);
      if (im.dataset.p) { im.loading = "eager"; im.src = im.dataset.p; delete im.dataset.p; }
      eye.unobserve(e.target);
    }
  }, { root: track, rootMargin: "0px 100px" });
  for (const card of cards.slice(1)) eye.observe(card);

  // The words are under the card that has settled, and no other: never half a name at an edge.
  fig.classList.add("vit");
  // The card she was on, in the tab's own history entry beside the search's word, for a page loaded afresh on the way back.
  let here = Number(history.state?.rang) || 0, rest = 0;
  const step = () => cards[1].offsetLeft - cards[0].offsetLeft;
  const end = () => track.scrollLeft > track.scrollWidth - track.clientWidth - 4;
  const at = () => (end() ? cards.length - 1 : Math.round(track.scrollLeft / step()));
  const said = (/** @type {number} */ i) => cards.forEach((c, k) => c.classList.toggle("on", k === i));
  // A button that goes while it holds the keyboard's focus hands it to the other.
  const arrows = () => {
    const gone = [at() === 0, end()], both = [prev, next];
    both.forEach((b, k) => { if (!gone[k]) b.hidden = false; });
    both.forEach((b, k) => {
      if (!gone[k]) return;
      if (document.activeElement === b) both[1 - k].focus({ preventScroll: true });
      b.hidden = true;
    });
  };
  track.addEventListener("scroll", () => {
    if (!step()) return;
    here = at();
    arrows();
    if (!end() && Math.abs(track.scrollLeft / step() - here) > .04) said(-1);
    clearTimeout(rest);
    rest = window.setTimeout(() => {
      said(at());
      if (at() !== (Number(history.state?.rang) || 0)) history.replaceState({ ...history.state, rang: at() }, "");
    }, 90);
  }, { passive: true });
  // Also when it comes back after a search, or the window turns: the same dish in its place.
  new ResizeObserver(() => { if (step()) { track.scrollLeft = here * step(); said(here); arrows(); } }).observe(track);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const go = (/** @type {number} */ by) => track.scrollTo({ left: (at() + by) * step(), behavior: calm.matches ? "auto" : "smooth" });
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
}
