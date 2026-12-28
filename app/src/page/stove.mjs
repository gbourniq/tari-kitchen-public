// @ts-check
// A recipe's page as a tool for the stove (design/decisions.md): what is ready is ticked, the step in hand
// is lit, and the bar holds « Ingrédients · Étapes » once the photo has gone up. The ticks are real boxes and work without
// this. Kept in this tab alone, six hours after the last touch. Nothing is sent. Written into the page by src/readers.ts, its `export` taken off.

export function stove(/** @type {string} */ short) {
  const all = (/** @type {string} */ sel) => /** @type {HTMLInputElement[]} */ ([...document.querySelectorAll(sel)]);
  const ticks = all(".lines input"), steps = all(".steps input"), boxes = [...ticks, ...steps];
  if (!boxes.length) return;
  const KEY = "recette:" + location.pathname, SIX_HOURS = 21600000;
  const words = boxes.map((b) => /** @type {HTMLElement} */ (b.parentElement).textContent).join("\n");

  const keep = () => {
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), words, on: boxes.flatMap((b, i) => (b.checked ? [i] : [])) })); } catch { /* refused: the page works, and forgets */ }
  };
  const back = () => {
    /** @type {number[]} */
    let on = [];
    try {
      const was = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (was && was.words === words && Date.now() - was.at < SIX_HOURS) on = was.on;
      else sessionStorage.removeItem(KEY);
    } catch { return; }
    boxes.forEach((b, i) => { b.checked = on.includes(i); });
    lit = steps.find((b) => b.checked) || null;
  };
  let lit = /** @type {HTMLInputElement | null} */ (null);
  for (const b of ticks) b.addEventListener("change", keep);
  // One step at a time is the browser's own doing; the second touch, which puts it out, is this.
  for (const b of steps) b.addEventListener("click", () => {
    if (lit === b) { b.checked = false; lit = null; } else lit = b;
    keep();
  });
  back();
  addEventListener("pageshow", (e) => { if (e.persisted) back(); });

  // The bar.
  const bar = /** @type {HTMLElement} */ (document.querySelector("header.bar")), line = /** @type {HTMLElement} */ (bar.firstElementChild);
  const parts = /** @type {HTMLButtonElement[]} */ ([...bar.querySelectorAll(".parts > button")]);
  const mark = document.querySelector(".page .hero") || document.querySelector(".page .large");
  if (parts.length !== 2 || !mark) return;
  const heads = [".lines", ".steps"].map((sel) => {
    let n = /** @type {Element} */ (document.querySelector(sel));
    while (n.previousElementSibling && !n.matches(".ghead, .awake-row, .head-in")) n = n.previousElementSibling;
    return /** @type {HTMLElement} */ (n.matches(".ghead") ? n : n.querySelector(".ghead") || n);
  });
  const link = /** @type {HTMLElement} */ (line.querySelector(".back")), menu = line.querySelector(".menu");
  const name = /** @type {ChildNode} */ (link.lastChild);
  const long = (document.querySelector(".page .backrow") || link).textContent; // the way back's whole words, as the foot has them
  let up = false, was = "", asked = -1;

  /** On one line: where the three do not fit, « ‹ Recettes » is its chevron alone, its name still spoken; « Menu » leaves its number, and the two parts some of their room. */
  const fit = () => {
    const wide = () => line.scrollWidth > line.clientWidth;
    bar.classList.remove("tight");
    if (!menu) {
      name.textContent = was === long ? short : was;
      link.setAttribute("aria-label", was);
      if (wide()) name.textContent = "";
    }
    bar.classList.toggle("tight", wide());
  };
  const look = () => {
    const now = innerWidth < 1100 && mark.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom;
    if (now !== up) {
      up = now;
      line.style.minHeight = up ? `${line.offsetHeight}px` : ""; // one height, whatever stands in it
      if (up) was = name.textContent || "";
      bar.classList.toggle("up", up);
      if (up) fit();
      else if (!menu) { name.textContent = was; link.removeAttribute("aria-label"); }
    }
    if (!up) return;
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const at = asked >= 0 ? asked : end || heads[1].getBoundingClientRect().top < innerHeight * .45 ? 1 : 0;
    parts.forEach((b, i) => { if (i === at) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  };
  // A jump writes nothing in the address: the phone's way back leaves the recipe, and « #trouve » stays.
  parts.forEach((b, i) => b.addEventListener("click", () => {
    asked = i;
    const to = i && lit ? /** @type {HTMLElement} */ (lit.closest("li")) : heads[i];
    heads[i].tabIndex = -1;
    heads[i].focus({ preventScroll: true });
    scrollTo({ top: to.getBoundingClientRect().top + scrollY - bar.offsetHeight - 10, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    look();
  }));
  // What was asked for stays the part shown until she moves the page herself.
  for (const kind of ["touchmove", "wheel", "keydown"]) addEventListener(kind, () => { asked = -1; }, { passive: true });
  addEventListener("scroll", look, { passive: true });
  addEventListener("resize", () => { look(); if (up) fit(); });
  look();
}
