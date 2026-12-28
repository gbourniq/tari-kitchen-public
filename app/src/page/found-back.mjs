// @ts-check
// « Résultats » on a recipe opened from the home's search (design/decisions.md): the row's link ends in
// `#trouve`, never the word (page/home-find.mjs). With that mark, and the home as the page before, the first way back
// says so and goes back as the phone does, to the word and its results. Opened alone, a link passed on for instance, it
// stays « Toutes les recettes ». Written into a recipe's page by src/readers.ts, its `export` taken off.

export function foundBack(/** @type {string} */ word) {
  const link = /** @type {HTMLAnchorElement | null} */ (document.querySelector("header .back"));
  if (!link || location.hash !== "#trouve" || history.length < 2 || !document.referrer) return;
  const before = new URL(document.referrer);
  if (before.origin !== location.origin || before.pathname !== "/") return;
  /** @type {ChildNode} */ (link.lastChild).textContent = word;
  link.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.back();
  });
}
