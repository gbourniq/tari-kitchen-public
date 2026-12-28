// @ts-check
// « Menu »'s own script (design/product.md; menu.ts, `menuPanel`), on every page of hers that has it at its top
// left: it shows the rows in a panel over the page instead of on their own page. It records nothing and holds no word.
// Its one question, on every page but her chat and once, after the page is shown: the page of the rows, for how many
// wishes she has made. « Menu » is a real link to that page: a phone with no `showModal`, or a page where this script
// did not run, follows it.

(function () {
  const menu = /** @type {HTMLElement} */ (document.getElementById("menu"));
  const panel = /** @type {HTMLDialogElement} */ (document.getElementById("panel"));

  // Not the panel's, and kept if the panel goes. In her chat, a touch anywhere on her box closes « À compléter », as
  // « Fermer » does. The open list lies over the thread, and over the top of her box once the keyboard is up: she never
  // types under it. The click, not the focus: her box may hold it already. It stops nothing: the touch goes on to what
  // she touched.
  const todo = /** @type {HTMLDetailsElement | null} */ (document.getElementById("todo")), box = document.getElementById("box");
  if (todo && box) box.addEventListener("click", () => { todo.open = false; });

  // A recipe opened from her search: its first way back leads to the results. The tab alone knows of the
  // search, by the key page/find.mjs writes; where it is not there, or is another recipe's, the way back is as served.
  const KEY = "cuisine.find", back = /** @type {HTMLAnchorElement | null} */ (document.querySelector("a.back[data-find]"));
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
  try {
    const search = back && JSON.parse(sessionStorage.getItem(KEY) || "null");
    // …unless it was opened from the home's search: that mark wins (page/found-back.mjs).
    if (back && search && search.path === location.pathname && location.hash !== "#trouve") {
      back.href = "/cuisine/#recherche";
      /** @type {ChildNode} */ (back.lastChild).textContent = back.dataset.find || "";
    }
  } catch { /* the phone refuses the store: « Toutes les recettes » */ }
  // Going elsewhere is the end of it: a row of the menu, or « Toutes les recettes » at the foot of the page.
  document.addEventListener("click", (e) => { if (/** @type {Element} */ (e.target).closest(".rows-menu a, .backrow")) forget(); });
  // The dot goes as its row is touched, there and on « Menu »: a phone that brings this page back as it was
  // would show it still. If « Quoi de neuf ? » was not served, the next load puts it back.
  document.addEventListener("click", (e) => { if (/** @type {Element} */ (e.target).closest('.rows-menu a[href$="/nouveautes"]')) for (const dot of document.querySelectorAll(".neuf")) dot.remove(); });

  // (design/product.md) How many recipes are on « À compléter »: the server wrote it on « Menu » and on the panel's first row; in her
  // chat the chat's script says it again at each read of her thread, `menuWaiting(n)`. A row that comes or goes moves
  // the one under her finger: while the panel is open, it waits for the closing.
  const row = document.getElementById("todo-row");
  const disc = (/** @type {number} */ n) => { const d = document.createElement("span"); d.className = "wait-n"; d.textContent = String(n); return d; };
  const said = (/** @type {string} */ words) => { const s = document.createElement("span"); s.className = "unseen"; s.textContent = words; return s; };
  let waiting = 0;
  const draw = () => {
    if (!row) return;
    row.hidden = !waiting;
    /** @type {Element} */ (row.lastElementChild).textContent = waiting ? String(waiting) : "";
    menu.querySelector(".waits")?.remove();
    // « Menu » never carries two marks: the dot of « Quoi de neuf ? », which its row holds, only with nothing waiting.
    menu.querySelector(".neuf")?.remove();
    if (!waiting) { const dot = panel.querySelector(".neuf"); if (dot) menu.append(dot.cloneNode(true)); return; }
    const all = document.createElement("span");
    all.className = "waits";
    all.append(said(` · ${/** @type {Element} */ (row.firstElementChild).textContent} · `), disc(waiting));
    menu.append(all);
  };
  /** @type {any} */ (window).menuWaiting = (/** @type {number} */ n) => { waiting = n > 0 ? n : 0; if (!panel.open) draw(); else panel.addEventListener("close", draw, { once: true }); };

  if (typeof panel.showModal !== "function") return;

  menu.addEventListener("click", (e) => {
    // The focus first. An iPhone does not focus what is touched, so her box would still hold it; the browser gives the
    // focus back at the closing to what held it at the opening, and the keyboard would come up by itself.
    menu.focus({ preventScroll: true });
    panel.showModal();
    e.preventDefault(); // last: a panel that did not open leaves the link its page
  });
  // « Fermer », a row — so that she comes back to her page, not to an open panel — or the shaded part, whose touches
  // arrive on the dialog itself. The row of the page she is on closes it and nothing else: her chat is not loaded again.
  // Escape and the return of the focus are the browser's own.
  panel.addEventListener("click", (e) => {
    const at = /** @type {Element} */ (e.target);
    if (at.closest("a[aria-current]")) e.preventDefault();
    // « À compléter », in her chat: the mark alone, whatever its address carries (« ?recette= »), so that nothing is
    // loaded again; the chat's script opens the list at it. From any other page the link is followed.
    if (at.closest("#todo-row") && document.getElementById("thread")) { e.preventDefault(); location.hash = "a-completer"; }
    if (at === panel || at.closest("a, #panel-close")) panel.close();
  });

  // The wishes' row: her chat's script writes it in her chat, and her wishes' own page is served with it. Elsewhere it
  // is taken from the page of the rows, as it stands there. Never while the panel is open: a row that comes in moves
  // the one under her finger. Whatever fails, the row stays absent.
  const wishes = document.getElementById("wishes");
  if (!wishes || !wishes.hidden || document.getElementById("thread")) return;
  const read = async () => {
    try {
      const answer = await fetch(/** @type {HTMLAnchorElement} */ (menu).href, { credentials: "same-origin" });
      if (!answer.ok) return;
      const there = new DOMParser().parseFromString(await answer.text(), "text/html").getElementById("wishes");
      if (!there || there.hidden) return;
      const show = () => { wishes.replaceChildren(...there.childNodes); wishes.hidden = false; };
      if (panel.open) panel.addEventListener("close", show, { once: true });
      else show();
    } catch { /* no network: the panel without that row */ }
  };
  if (document.readyState === "complete") read();
  else window.addEventListener("load", read, { once: true });
})();
