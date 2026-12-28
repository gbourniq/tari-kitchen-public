// @ts-check
// The living home's script (design/decisions.md and D; served by src/living.ts): the plates turn
// under the finger, the ground changes with them, the cook leans to look. The browser does the sliding; nothing here
// moves by itself, and what moves is `transform` and `opacity` alone. Sizes are read when the window changes, never
// while the finger turns. It may come late or never: what the page cannot do without is written into it (src/living.ts).
(function () {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (/** @type {string} */ s) => /** @type {HTMLElement | null} */ (document.querySelector(s));

  // --- under a long heading: opened, the first of the others takes the place of the button that goes. Which are open is
  // kept in the tab's own history entry; one the page opened again itself (src/living.ts) is there already: nothing to do.
  let printing = false;
  const folds = /** @type {NodeListOf<HTMLDetailsElement>} */ (document.querySelectorAll(".suite"));
  folds.forEach((fold, i) => fold.addEventListener("toggle", () => {
    if (printing || fold.open === (history.state?.plis || []).includes(i)) return;
    history.replaceState({ ...history.state, plis: [...folds].flatMap((f, k) => (f.open ? [k] : [])) }, "");
    if (fold.open) fold.querySelector("a")?.focus({ preventScroll: true });
  }));
  addEventListener("beforeprint", () => { printing = true; for (const f of folds) if (!f.open) { f.open = true; f.dataset.p = ""; } });
  addEventListener("afterprint", () => { for (const f of folds) if (f.dataset.p === "") { f.open = false; delete f.dataset.p; } setTimeout(() => { printing = false; }); });

  // --- a tile goes down to its heading and writes nothing in the address: the way back leaves the page at once
  for (const tile of /** @type {NodeListOf<HTMLAnchorElement>} */ (document.querySelectorAll(".tuile"))) tile.addEventListener("click", (e) => {
    const head = document.getElementById(tile.hash.slice(1));
    if (!head || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    head.tabIndex = -1;
    head.focus({ preventScroll: true });
    head.scrollIntoView();
  });

  // --- the box: typing never moves it, and emptied, the home is where it was read. The search's own script
  // (today's home's too) goes to the top: where the page stood is noted before it acts, and given back after.
  const box = $("#hfind"), main = $("main"), band = $(".titleline");
  if (box && main && band) {
    const field = /** @type {HTMLInputElement} */ ($("#hfind-word"));
    /** How far down the page is when the box begins to stay: during a search alone. */
    const held = () => { const s = getComputedStyle(box); return band.getBoundingClientRect().bottom + scrollY + parseFloat(s.marginTop) - (parseFloat(s.top) || 8); };
    const stuck = () => box.classList.toggle("colle", found && scrollY >= held());
    let was = 0, y = 0, going = false, found = main.classList.contains("finding");
    const before = (/** @type {Event} */ e) => {
      y = scrollY;
      if (!found && !going) was = y;
      // « Toutes les recettes » leads to the home's beginning.
      if (/** @type {Element} */ (e.target).closest?.("#hfind-all")) was = 0;
    };
    const after = () => {
      going = !!field.value;
      if (going && scrollY !== y) scrollTo(0, Math.min(y, held()));
    };
    for (const type of ["input", "click"]) { document.addEventListener(type, before, true); document.addEventListener(type, after); }
    new MutationObserver(() => {
      if (main.classList.contains("finding") === found) return;
      found = !found;
      if (!found) { going = false; scrollTo(0, was); }
      else if (scrollY > held()) scrollTo(0, held());
      stuck();
    }).observe(main, { attributeFilter: ["class"] });
    addEventListener("scroll", stuck, { passive: true });
    stuck();
  }

  // --- the end of the home: the way back up writes nothing in the address, and he comes up once
  $(".bout > a")?.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const title = $("#titre h1");
    e.preventDefault();
    scrollTo(0, 0);
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  });
  const cat = $(".bout > span");
  if (cat && !still.matches && cat.getBoundingClientRect().top > innerHeight) {
    cat.classList.add("bas");
    const eye = new IntersectionObserver(([seen]) => { if (!seen.isIntersecting) return; eye.disconnect(); cat.classList.remove("bas"); }, { threshold: .35 });
    eye.observe(cat);
  }

  // --- the plates
  const tour = /** @type {HTMLElement} */ ($(".tour"));
  if (!tour) return;
  const ground = /** @type {HTMLElement} */ ($(".fonds")), title = $(".titleline"), n = tour.children.length;
  // The page has put the row in its order, two plates before the newest from 700 px, and at the one she had left in
  // front (src/living.ts, PLACE_SCRIPT); she may have slid it since, while this was on its way.
  const lead = Number(tour.dataset.k) || 0;
  const grounds = /** @type {HTMLElement[]} */ ([...ground.children]);
  const all = (/** @type {string} */ s) => /** @type {HTMLElement[]} */ ([...tour.querySelectorAll(s)]);
  const photos = /** @type {HTMLImageElement[]} */ (all(".vue > img"));
  const plates = all(".plat"), shades = all(".plat > i"), views = all(".vue"), words = all(".mots"), turns = plates.map((p) => Number(p.dataset.t));

  let step = 0, view = 0, lean = 0, halves = /** @type {number[][]} */ ([]), asked = 0, rest = 0;
  const now = () => Math.max(0, Math.min(n - 1, Math.round(tour.scrollLeft / step)));
  /** Her place in the row, in the tab's own history entry, counted from the newest whatever the window's width. */
  let here = Math.max(0, Math.min(n - 1, Math.round(tour.scrollLeft / /** @type {HTMLElement} */ (tour.firstElementChild).offsetWidth) || 0));

  function draw() {
    asked = 0;
    if (!step) return;
    const p = tour.scrollLeft / step, calm = still.matches, phone = view < 700, far = phone ? 1.6 : 2.5; // past it, out of sight: nothing changes
    for (let i = 0; i < n; i++) {
      const d = Math.max(-far, Math.min(far, i - p)), a = Math.abs(d), side = Math.sign(d), [half, tall] = halves[i];
      // On a phone the next dish shows 40 px, whatever its shape, and never lies on the one in front.
      const tip = !calm && turns[i] === 22 ? .384 : 0, by = (halves[i - side] || halves[i])[0], mine = (calm ? 1 : .84) * Math.hypot(half * Math.cos(tip), tall * Math.sin(tip));
      const x = Math.max(-1, Math.min(1, d)) * (phone ? Math.max(view / 2 - 40, by + 8) + mine - step : Math.max(0, by + 26 + mine - step));
      // Motion reduced, that place is kept, or nothing would say there are others; nothing drops, shrinks or turns.
      if (calm) {
        plates[i].style.transform = `translate(${x.toFixed(1)}px)`;
        shades[i].style.transform = views[i].style.transform = "";
      } else {
        plates[i].style.transform = `translate(${x.toFixed(1)}px,${(Math.min(a * a, 2.2) * 40).toFixed(1)}px) scale(${(1 - Math.min(a, 1.4) * .16).toFixed(3)})`;
        const turn = turns[i] ? `rotate(${(d * turns[i]).toFixed(1)}deg)` : "";
        shades[i].style.transform = `translateY(12px) ${turn}`;
        views[i].style.transform = turn;
      }
      words[i].style.opacity = Math.max(0, 1 - a * 2.2).toFixed(2);
      if (grounds[i]) grounds[i].style.opacity = i ? Math.max(0, Math.min(1, p - i + 1)).toFixed(3) : "1";
    }
    // By steps of two degrees, which its sheet smooths: the whole top is styled again at each.
    const tilt = calm ? 0 : Math.round((p - Math.round(p)) * 8) * 2;
    if (tilt !== lean) title?.style.setProperty("--lean", `${lean = tilt}deg`);
  }

  // The two arrows, for a mouse and a keyboard. One that ends hands the focus to the other.
  const both = /** @type {HTMLButtonElement[]} */ ([...document.querySelectorAll(".scene-v > .go")]);
  const arrows = () => {
    const ends = [here === 0, here === n - 1];
    both.forEach((b, k) => { b.hidden = false; if (!ends[k]) b.disabled = false; });
    both.forEach((b, k) => { if (ends[k]) { if (document.activeElement === b) both[1 - k].focus({ preventScroll: true }); b.disabled = true; } });
  };
  both.forEach((b, k) => b.addEventListener("click", () => tour.scrollTo({ left: Math.max(0, Math.min(n - 1, now() + (k ? 1 : -1))) * step, behavior: still.matches ? "auto" : "smooth" })));

  // On a wide window a plate beside the one in front is already in sight, and the browser would leave it there without its words.
  tour.addEventListener("focusin", (e) => {
    const link = /** @type {HTMLElement} */ (e.target);
    if (step && link.matches(":focus-visible")) tour.scrollTo({ left: [...tour.children].indexOf(/** @type {HTMLElement} */ (link.closest("li"))) * step });
  });

  /** Once it is still: her place is kept, and on a phone with three dots for one the plate in front takes its sharper copy. */
  function settled() {
    if (!step) return;
    const place = (here - lead + n) % n;
    if (place !== (Number(history.state?.rang) || 0)) history.replaceState({ ...history.state, rang: place }, "");
    const im = photos[here];
    if (devicePixelRatio < 3 || innerWidth > 699 || im.dataset.p || !im.src.endsWith("-720.jpg")) return;
    const sharp = new Image();
    sharp.onload = () => { im.src = sharp.src; };
    sharp.src = im.src.replace("-720.jpg", im.src.includes("/exemple/") ? ".jpg" : "-1200.jpg");
  }
  const later = () => { clearTimeout(rest); rest = window.setTimeout(settled, 150); };
  tour.addEventListener("scroll", () => {
    if (!step) return;
    if (now() !== here) { here = now(); arrows(); }
    asked ||= requestAnimationFrame(draw);
    later();
  }, { passive: true });
  still.addEventListener("change", draw);
  // Also when it comes back after a search: the same dish in its place.
  new ResizeObserver(() => {
    step = /** @type {HTMLElement} */ (tour.firstElementChild).offsetWidth;
    if (!step) { title?.style.setProperty("--lean", `${lean = 0}deg`); return; } // hidden by a search: the cook stands straight
    view = tour.clientWidth;
    halves = plates.map((p) => [p.offsetWidth / 2, p.offsetHeight / 2]);
    tour.scrollLeft = here * step;
    draw();
    tour.parentElement?.classList.add("vit"); // the grounds are drawn: each plate gives up its own
    arrows();
    later();
  }).observe(tour);
})();
