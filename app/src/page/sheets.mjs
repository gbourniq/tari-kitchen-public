// @ts-check
// The pages of paper of a recipe, over the whole screen (design/decisions.md; src/paper.ts, which writes this into
// the page of a recipe that has one, its `export` taken off). A touch on one opens them all, one under another, at the
// one touched, each as large as the screen allows; a touch on it there brings it nearer, to read the writing, and a
// second one back. « Fermer », a touch on the dark ground or Escape closes. The page under it does not move. A browser
// too old for a dialog keeps the page as it is served: the photos whole.

export function sheets(/** @type {string} */ close) {
  const papers = /** @type {HTMLImageElement[]} */ ([...document.querySelectorAll(".page img.paper")]);
  if (!papers.length || typeof HTMLDialogElement === "undefined") return;

  const open = (/** @type {number} */ at) => {
    if (document.querySelector(".feuilles")) return;
    const over = document.createElement("dialog"), out = document.createElement("button");
    over.className = "feuilles";
    over.setAttribute("aria-label", papers[at].alt);
    out.type = "button";
    out.textContent = close;
    over.append(out);
    const large = papers.map((small, i) => {
      const big = document.createElement("img");
      big.alt = small.alt;
      big.style.setProperty("--p", String(Number(small.getAttribute("width")) / Number(small.getAttribute("height"))));
      // Under the large one, until it is there, the copy the page already holds: never an empty frame.
      if (small.complete && small.naturalWidth) big.style.backgroundImage = `url("${small.currentSrc || small.src}")`;
      if (i !== at) big.loading = "lazy";
      big.src = small.getAttribute("src") || "";
      big.addEventListener("click", (e) => {
        // The word under her finger stays under it.
        const was = big.getBoundingClientRect(), x = (e.clientX - was.left) / was.width, y = (e.clientY - was.top) / was.height;
        over.classList.toggle("pres");
        const now = big.getBoundingClientRect();
        over.scrollLeft += now.left + x * now.width - e.clientX;
        over.scrollTop += now.top + y * now.height - e.clientY;
      });
      over.append(big);
      return big;
    });
    over.addEventListener("click", (e) => { if (e.target === over || e.target === out) over.close(); });
    over.addEventListener("close", () => over.remove()); // the browser gives the focus back to what had it
    document.body.append(over);
    over.showModal();
    if (at) large[at].scrollIntoView({ block: "center" });
  };

  papers.forEach((small, i) => {
    small.tabIndex = 0;
    small.setAttribute("role", "button");
    small.setAttribute("aria-haspopup", "dialog");
    small.addEventListener("click", () => open(i));
    small.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(i); } });
  });
}
