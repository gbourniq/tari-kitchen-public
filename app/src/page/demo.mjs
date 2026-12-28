// @ts-check
// Her demo kitchen's own script (design/decisions.md): put at the foot of a page by the
// router, inside the demo's marked block, only where the setting `DEMO` is — never served where it is not. It is a
// file of its own, type-checked (tsconfig.page.json) and inlined as it is; her page's script (./cuisine.mjs) is not
// touched for it and knows nothing of it. Two things, each for a mark the router has put in the page:
//   · the band's height, told to the stylesheet (`--demo-band`): it wraps at the largest text, so no figure is written;
//     and on a wide window a recipe's list of ingredients stays in view only while it fits under the band too;
//   · the second fixed line, drawn under each wish's card she has said yes to, which says so itself, and under each
//     reply whose turn noted a message for him, or a wish before those cards: the server says which replies (`api/demo`), asked once for each new reply; her thread is redrawn often, so the line is put on
//     the new rows at each drawing, before they go in.
// No word is written here: the line's words are in the page, put there by the router.

(function () {
  const band = document.getElementById("demo-band"), root = document.documentElement;
  if (!band) return;
  const list = /** @type {HTMLElement | null} */ (document.querySelector(".col-a > .lines"));
  const measure = () => {
    const height = band.offsetHeight;
    root.style.setProperty("--demo-band", height + "px");
    // 67 px: where the look holds that list under its own top bar (site-wide.css).
    if (list) list.style.position = list.offsetHeight + 67 + height <= window.innerHeight ? "" : "static";
  };
  measure();
  window.addEventListener("resize", measure);
  if (window.ResizeObserver) {
    const watch = new ResizeObserver(measure);
    watch.observe(band);
    if (list) watch.observe(list);
  }

  const thread = document.getElementById("thread");
  if (!thread || !window.MutationObserver) return;
  const stays = /** @type {HTMLTemplateElement | null} */ (document.getElementById("demo-stays"));
  const replies = () => /** @type {HTMLElement[]} */ (Array.from(thread.querySelectorAll("li.chat[data-id]")));
  /** The replies the server marked, those it was already asked about, and whether a question is on its way. */
  let marked = /** @type {Set<string>} */ (new Set()), asking = false;
  const asked = /** @type {Set<string>} */ (new Set());

  /** Puts the line under each marked reply, and each wish's card she has touched yes on, among these rows, that has none yet. */
  function lines(/** @type {Iterable<unknown>} */ rows) {
    const line = stays && stays.content.firstElementChild;
    if (!line) return;
    for (const li of rows) {
      if (li instanceof HTMLElement && (marked.has(li.dataset.id || "") || (li.dataset.wish && li.dataset.state === "notée" && li.dataset.said === undefined)) && !li.querySelector(".demo-stays")) li.appendChild(line.cloneNode(true));
    }
  }
  /** Under the replies already in her thread, once the server has said which: at its end, she stays at its end. */
  function draw() {
    const frame = thread && thread.parentElement;
    const atEnd = !!frame && frame.scrollHeight - frame.scrollTop - frame.clientHeight < 2;
    lines(replies());
    if (frame && atEnd) frame.scrollTop = frame.scrollHeight;
  }
  // Her page draws her thread again by replacing its rows, then at once places her view by what it measures. The lines
  // are on the rows BEFORE they go in: put back after, three or four of them made her thread longer than the page had
  // measured, it took her for scrolled away, and the next reply stayed below her view.
  thread.replaceChildren = (...rows) => {
    lines(rows);
    HTMLElement.prototype.replaceChildren.apply(thread, rows);
  };
  function ask() {
    lines(Array.from(thread ? thread.children : []));
    const ids = replies().map((li) => li.dataset.id || "");
    if (asking || ids.every((id) => asked.has(id))) return;
    asking = true;
    fetch(location.pathname.replace(/[^/]*$/, "") + "api/demo").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || !Array.isArray(j.stays)) return;
      marked = new Set(j.stays);
      for (const id of ids) asked.add(id);
      draw();
    }).catch(() => {}).then(() => { asking = false; ask(); });
  }
  new MutationObserver(ask).observe(thread, { childList: true });
})();
