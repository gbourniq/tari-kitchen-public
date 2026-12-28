// @ts-check
// « Mes vidéos »'s own script (design/product.md; videos-page.ts): one film at a time, one line under a film that
// does not start, and the pictures far down the page asked for as they come near. It starts nothing, calls nobody,
// records nothing, and holds no word: the line's words are in the page. Without it every film still plays.

(function () {
  /** How long a film may take to begin, or to go on, before the line is said. */
  const WAIT = 15_000;
  const films = /** @type {HTMLVideoElement[]} */ ([...document.querySelectorAll(".v-film video")]);

  for (const film of films) {
    const line = /** @type {HTMLElement} */ (/** @type {Element} */ (film.parentElement).querySelector(".v-fail"));
    let timer = 0;
    const calm = () => { clearTimeout(timer); timer = 0; };
    const say = () => { calm(); line.textContent = line.dataset.words || ""; };
    // Said only of a film that is really held up: asked to play, and with nothing more to show.
    const wait = () => { if (!timer) timer = window.setTimeout(() => { timer = 0; if (!film.paused && film.readyState < 3) say(); }, WAIT); };
    film.addEventListener("play", () => { for (const other of films) if (other !== film) other.pause(); wait(); });
    film.addEventListener("waiting", wait);
    film.addEventListener("playing", () => { calm(); line.textContent = ""; });
    for (const over of ["pause", "ended"]) film.addEventListener(over, calm);
    // A film that failed is put back as the page opened, so that « Réessaie » is a touch on the same button. Nothing is
    // asked for by this (`preload="none"`).
    film.addEventListener("error", () => { say(); film.load(); });
  }

  const near = (/** @type {HTMLVideoElement} */ film) => { film.poster = film.dataset.poster || ""; };
  const later = films.filter((film) => film.dataset.poster);
  if (typeof IntersectionObserver !== "function") return later.forEach(near);
  const watch = new IntersectionObserver((seen) => {
    for (const { isIntersecting, target } of seen) if (isIntersecting) { watch.unobserve(target); near(/** @type {HTMLVideoElement} */ (target)); }
  }, { rootMargin: "100% 0px" });
  for (const film of later) watch.observe(film);
})();
