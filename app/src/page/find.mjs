// @ts-check
// Search, its screen (design/decisions.md, part D): a cover over her thread and her box, in her chat's own
// page, under the bar. What it covers is never emptied nor redrawn. The site finds (src/search.ts); this file asks,
// draws the rows, and keeps the way back. Her thread belongs to cuisine.mjs, which hands over the few things needed
// (`Chat`). Every size, colour and space is in find.css; the frame is in her-page.ts. NO STRING IS EVER READ AS HTML:
// a mark is an element put around letters that are already text.

/** @typedef {[number, number]} Span */
/** @typedef {{ text: string, marks: Span[] }} Marked */
/** @typedef {{ id: string, title: string, marks: Span[], line: Marked | null, where: string, slug: string | null, card: string | null }} FoundRecipe */
/** @typedef {{ id: string, who: string, at: string, text: string, marks: Span[], inText: Span[] }} FoundMessage */
/** @typedef {{ recipes: FoundRecipe[], messages: FoundMessage[], found: { recipes: number, messages: number }, cut?: boolean }} Answer */
/** Where she was reading: the anchors of her thread, whether she was at its end, whether the page had put her there. @typedef {{ anchors: { find: string, offset: number, height: number }[], end: boolean, held: boolean }} Place */
/** `touched`: the row she opened, by its id, and the recipe's page it led to. @typedef {{ word: string, recipes: number, messages: number, top: number, touched: string, path: string, from: Place | null }} Kept */
/**
 * What her chat hands over. `show`: brings a message or a card, calls `here` in the moment it is in the page and before
 * the view is placed; says whether it is there.
 * @typedef {{
 *   api: (path: string, init?: RequestInit) => Promise<Response>, report: (kind: string, data: object) => void,
 *   place: () => Place, putBack: (from: Place) => void, end: () => void,
 *   show: (id: string, marks: Span[], here: () => void) => Promise<boolean>, unshow: () => void,
 * }} Chat
 */

/** One key, in the tab alone: her word is never in an address (page/menu.mjs reads the same key on a recipe's page). */
export const FIND_KEY = "cuisine.find";
export const FIND_MARK = "#recherche";
const WAIT_MS = 250, SLOW_MS = 400, SAID_MS = 1000, FIRST = 3, MORE = 10;

// --- the pure pieces, tested in Node (test-node/find.test.ts)

/**
 * As src/search.ts has it: a little word cut short before another is not counted. Written with what stands before it,
 * and several in a row taken together: an old Safari cannot read a look behind, and one in this file would stop her
 * whole chat from starting there (test-node/find.test.ts refuses it).
 */
const ELIDED = /(^|[^\p{L}\p{M}\p{N}])(?:(?:[ldjnscmt]|(?:lors|jus|puis)?qu)['’])+/giu;
/** As src/search.ts has it (`LITTLE`): little words are not asked for beside another word. */
const LITTLE = new Set("a au aux avec d de des du en et l la le les un une".split(" "));
/** …and « recette » with them, though it is found when it is asked for alone (`ASIDE` there). */
const ASIDE = new Set([...LITTLE, "recette", "recettes"]);
/**
 * How many letters and figures the site will look for in what she typed: under two, nothing is asked. Little words are
 * left out; when nothing else is there, the last one is what is looked for (`askedWords`, src/search.ts).
 */
export function lettersIn(/** @type {string} */ typed) {
  const split = (/** @type {string} */ words) => words.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) || [];
  const without = split(typed.replace(ELIDED, "$1 ")), all = without.length ? without : split(typed);
  const own = all.filter((word) => !ASIDE.has(word)), said = all.filter((word) => !LITTLE.has(word));
  return (own.length ? own : (said.length ? said : all).slice(-1)).join("").length;
}

/** Places of a message, by the paragraphs her chat draws it in (`bubble`, cuisine.mjs): cut at an empty line, each trimmed. @returns {Span[][]} */
export function inParagraphs(/** @type {string} */ text, /** @type {Span[]} */ spans) {
  const cuts = [...text.matchAll(/\n\s*\n/g)].map((m) => [m.index, m.index + m[0].length]);
  return [[0, 0], ...cuts].map(([, start], i) => {
    const para = text.slice(start, cuts[i] ? cuts[i][0] : text.length), from = start + para.length - para.trimStart().length, to = from + para.trim().length;
    return spans.filter(([a, b]) => a < to && b > from).map(([a, b]) => /** @type {Span} */ ([Math.max(a, from) - from, Math.min(b, to) - from]));
  });
}

/** Marks these places of an element's text, whatever elements the text runs through: a place across two is marked in both. */
export function markIn(/** @type {Element} */ root, /** @type {Span[]} */ spans) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = /** @type {Text[]} */ ([]);
  while (walk.nextNode()) nodes.push(/** @type {Text} */ (walk.currentNode));
  let at = 0;
  for (const node of nodes) {
    const from = at, to = at + node.data.length;
    at = to;
    // From the last to the first: the places before it in the same text do not move.
    for (const [a, b] of spans.filter(([x, y]) => x < to && y > from).sort((x, y) => y[0] - x[0])) {
      node.splitText(Math.min(b, to) - from);
      const letters = node.splitText(Math.max(a, from) - from), mark = document.createElement("mark");
      mark.className = "found";
      letters.replaceWith(mark);
      mark.append(letters);
    }
  }
}
/** The marks gone, the text as it was. */
export function unmark(/** @type {Element} */ root) {
  for (const mark of root.querySelectorAll("mark.found")) { const on = mark.parentNode; mark.replaceWith(...mark.childNodes); on?.normalize(); }
}

// --- the screen

export function finding(/** @type {Chat} */ chat) {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const W = /** @type {any} */ (window).W, words = /** @type {Record<string, string>} */ (W.find);
  const screen = $("find"), field = /** @type {HTMLInputElement} */ ($("find-word")), clear = $("find-clear"), slow = $("find-wait"), out = $("find-out"), said = $("find-said");
  const open = $("find-open"), close = $("find-close"), back = $("find-back");
  const header = /** @type {HTMLElement} */ (open.closest("header")), title = /** @type {HTMLElement} */ (header.querySelector("h1")), ownTitle = title.textContent || "";
  const covered = ["scroller", "to-end", "box"].map($);
  const going = () => /** @type {any} */ (window).going;

  /** `closed`; `screen`, over the thread; `shown`: the thread, on a message or a card she touched. */
  let state = /** @type {"closed" | "screen" | "shown"} */ ("closed");
  let from = /** @type {Place | null} */ (null);
  /** The answer drawn, the word it is for, how many rows of each group, and whether that search has been reported. */
  let answer = /** @type {Answer | null} */ (null), wordOf = "", shownRows = { recipes: FIRST, messages: FIRST }, told = true;
  /** The read on its way; the clocks: before asking, before « Recherche en cours… », before a screen reader is told. */
  let asked = /** @type {AbortController | null} */ (null), soon = 0, late = 0, saying = 0;
  /** A touch on a row not answered yet: only the last one takes her anywhere. */
  let opening = 0;
  /** Where the results were, and the row she touched. */
  let top = 0, touched = "";

  const el = (/** @type {string} */ tag, /** @type {string} */ cls = "", /** @type {string} */ text = "") => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const marked = (/** @type {string} */ cls, /** @type {string} */ text, /** @type {Span[]} */ marks) => { const n = el("span", cls, text); markIn(n, marks); return n; };

  // --- what is kept, in this tab, while she looks at what she found

  function keep(/** @type {string} */ path) {
    try { sessionStorage.setItem(FIND_KEY, JSON.stringify({ word: field.value, ...shownRows, top, touched, path, from })); } catch (_) { /* refused: the way back is « Toutes les recettes » */ }
  }
  function forget() { try { sessionStorage.removeItem(FIND_KEY); } catch (_) { /* nothing was kept */ } }
  /** @returns {Kept | null} */
  function kept() {
    try {
      const k = JSON.parse(sessionStorage.getItem(FIND_KEY) || "null");
      return k && typeof k.word === "string" && k.recipes >= 0 && k.messages >= 0 ? k : null;
    } catch (_) { return null; }
  }

  // --- the bar, and what is under

  function show(/** @type {typeof state} */ next) {
    state = next;
    const over = state === "screen";
    screen.hidden = !over;
    header.dataset.find = state;
    title.textContent = over ? words["find.name"] : ownTitle;
    open.hidden = state !== "closed";
    close.hidden = !over;
    back.hidden = state !== "shown";
    measure();
  }
  // Safari before 15.5 has no `inert`: there, what is covered is made unseen too, which keeps its place and its scroll
  // and takes it from touch, the keyboard's Tab and VoiceOver.
  const inertKnown = "inert" in HTMLElement.prototype;
  const cover = (/** @type {boolean} */ on) => { for (const n of covered) { n.inert = on; if (!inertKnown) n.style.visibility = on ? "hidden" : ""; } };
  /** The cover starts under the bar, whatever its height: two lines at the largest text. */
  const measure = () => screen.style.setProperty("--find-top", header.offsetTop + header.getBoundingClientRect().height + "px");
  if (window.ResizeObserver) new ResizeObserver(measure).observe(header);

  // --- asking

  function stop() {
    clearTimeout(soon); clearTimeout(late);
    slow.textContent = "";
    if (asked) asked.abort();
    asked = null;
  }
  /** One event a search (§12): the word, how many were found, what was opened. Said when she opens one, or leaves the word. */
  function tell(/** @type {string | null} */ opened) {
    if (!answer || (told && !opened)) return;
    told = true;
    chat.report("recherche", { words: wordOf, recipes: answer.found.recipes, messages: answer.found.messages, opened });
  }
  /** For a screen reader, once, when the results have settled: never at each letter. */
  function say(/** @type {string} */ what) {
    clearTimeout(saying);
    said.textContent = "";
    if (what) saying = window.setTimeout(() => { said.textContent = what; }, SAID_MS);
  }

  function typed() {
    stop();
    clear.hidden = !field.value;
    const letters = lettersIn(field.value);
    if (letters < 2) {
      tell(null);
      answer = null; wordOf = "";
      shownRows = { recipes: FIRST, messages: FIRST };
      if (letters) quiet(words["find.one"]); else quiet(words["find.ask"], words["find.where"]);
      say("");
      return;
    }
    if (!answer) out.replaceChildren(); // « Ajoute encore une lettre. » is no longer true
    if (answer && field.value === wordOf) return;
    soon = window.setTimeout(() => ask(), WAIT_MS);
  }
  /** `again`: she is back from a recipe's page — the rows that were open, and her place in them. */
  function ask(/** @type {Kept | null} */ again = null) {
    stop();
    const word = field.value, mine = asked = new AbortController();
    late = window.setTimeout(() => { slow.textContent = words["find.wait"]; }, SLOW_MS);
    chat.api("search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: word }), signal: mine.signal }).then((r) => {
      if (r.status === 401) return undefined; // the door is on its way (`api`)
      // Nothing the site may look for — signs alone: nothing is found, and « le début du mot » is the way.
      if (r.status === 400) return /** @type {Answer} */ ({ recipes: [], messages: [], found: { recipes: 0, messages: 0 } });
      if (!r.ok) throw new Error("search " + r.status);
      return /** @type {Promise<Answer>} */ (r.json());
    }).then((j) => {
      if (asked !== mine || !j) return;
      stop();
      if (field.value !== word) return; // an answer to an older word
      answer = j; wordOf = word; told = !!again;
      shownRows = again ? { recipes: Math.max(FIRST, again.recipes), messages: Math.max(FIRST, again.messages) } : { recipes: FIRST, messages: FIRST };
      results();
      out.scrollTop = again ? again.top : 0;
      const { recipes, messages } = j.found;
      say([recipes && words["find.recipes"] + " : " + recipes, messages && words["find.messages"] + " : " + messages].filter(Boolean).join(". ") || words["find.none"]);
    }).catch(() => {
      if (asked !== mine) return;
      stop();
      answer = null; wordOf = "";
      const retry = /** @type {HTMLButtonElement} */ (el("button", "btn", W.retry));
      retry.type = "button";
      retry.addEventListener("click", () => { retry.disabled = true; ask(again); });
      quiet(words["find.failed"]);
      out.append(retry);
      say(words["find.failed"]);
    });
  }

  // --- drawing

  /** A sentence, and one under it, where the results would be. */
  function quiet(/** @type {string} */ first, /** @type {string} */ second = "") {
    out.replaceChildren(el("p", "find-say", first), ...(second ? [el("p", "find-how", second)] : []));
    out.scrollTop = 0;
  }
  const year = (/** @type {Date} */ d) => new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: "Europe/Paris" }).format(d);
  function day(/** @type {string} */ iso) {
    const d = new Date(iso);
    /** @type {Intl.DateTimeFormatOptions} */
    const as = { day: "numeric", month: "long", timeZone: "Europe/Paris" };
    if (year(d) !== year(new Date())) as.year = "numeric";
    return new Intl.DateTimeFormat("fr-FR", as).format(d).replace(/^1(?=\s)/, "1er"); // « 1er »: this file imports nothing
  }

  function recipeRow(/** @type {FoundRecipe} */ r) {
    const path = r.slug ? "/recette/" + encodeURIComponent(r.slug) : "", row = el(path ? "a" : r.card ? "button" : "div", "find-row"), text = el("span", "find-text");
    if (r.title) text.append(marked("find-title", r.title, r.marks), " ");
    if (r.line) text.append(marked("find-line", r.line.text, r.line.marks), " ");
    // Where the site does not show what was found. « aside », a draft she set aside, never « Retirée de ton site. ».
    const where = r.where === "draft" ? W.cardDraft : r.where === "changed" ? W.cardChanged : r.where === "withdrawn" ? W.withdrawn : r.where === "aside" ? W.cardAside : "";
    if (where) text.append(el("span", "find-state", where));
    row.append(text);
    row.dataset.row = r.id;
    if (path) {
      /** @type {HTMLAnchorElement} */ (row).href = path;
      row.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        leaving(r.id, path);
        // The browser's own way back finds the results too, where it loads her chat again.
        try { history.replaceState(null, "", location.pathname + location.search + FIND_MARK); } catch (_) { /* the way back is then the page's own */ }
      });
    } else if (r.card) {
      /** @type {HTMLButtonElement} */ (row).type = "button";
      row.addEventListener("click", () => go(row, r.id, /** @type {string} */ (r.card), []));
    } else row.classList.add("still");
    return row;
  }
  function messageRow(/** @type {FoundMessage} */ m) {
    const row = /** @type {HTMLButtonElement} */ (el("button", "find-row")), text = el("span", "find-text"), when = el("span", "find-when");
    when.append(el("b", "", words[m.who === "elle" ? "find.you" : "find.agent"]), " ", el("span", "", day(m.at)));
    text.append(when, " ", marked("find-line", m.text, m.marks));
    row.append(text);
    row.type = "button";
    row.dataset.row = m.id;
    row.addEventListener("click", () => go(row, m.id, m.id, m.inText));
    return row;
  }
  function group(/** @type {"recipes" | "messages"} */ what, /** @type {HTMLElement[]} */ rows, /** @type {number} */ all) {
    if (!rows.length) return [];
    const part = el("section", "find-group"), head = el("h2", "", words["find." + what]), list = el("ul"), more = /** @type {HTMLButtonElement} */ (el("button", "find-more", words["find.more." + what])), many = el("p", "find-how", words["find.many"]);
    head.id = "find-" + what;
    part.setAttribute("aria-labelledby", head.id);
    more.type = "button";
    const draw = () => {
      list.replaceChildren(...rows.slice(0, shownRows[what]).map((row) => { const li = el("li"); li.append(row); return li; }));
      more.hidden = rows.length <= shownRows[what];
      many.hidden = !!answer?.cut || !more.hidden || all <= rows.length; // cut short: said once, under all the results
    };
    more.addEventListener("click", () => {
      const first = shownRows[what];
      shownRows[what] += MORE;
      draw();
      rows[first]?.focus({ preventScroll: true });
    });
    draw();
    part.append(head, list, more, many);
    return [part];
  }
  function results() {
    if (!answer) return;
    const { recipes, messages, found } = answer;
    if (!recipes.length && !messages.length) { quiet(words["find.none"], words["find.none.how"]); return; }
    out.replaceChildren(...group("recipes", recipes.map(recipeRow), found.recipes), ...group("messages", messages.map(messageRow), found.messages),
      // More than eight words: the first eight were looked for, and that is said under what they found.
      ...(answer.cut ? [el("p", "find-how", words["find.many"])] : []));
  }

  // --- a row touched

  function leaving(/** @type {string} */ id, /** @type {string} */ path) {
    // A row of the results before, touched while the next word is on its way: the field says again what they are for.
    if (field.value !== wordOf) { stop(); field.value = wordOf; }
    top = out.scrollTop; touched = id;
    keep(path);
    tell(id);
  }
  /** To her thread, on that message or that card: the cover leaves once it is there, never before. */
  function go(/** @type {HTMLElement} */ row, /** @type {string} */ id, /** @type {string} */ to, /** @type {Span[]} */ marks) {
    const mine = ++opening;
    field.blur();
    leaving(id, "");
    slow.textContent = "";
    going()?.hold?.(row);
    const rest = () => going()?.release?.(row);
    // The row she touched goes with the cover: a screen reader is given the touch now in the bar, or it starts the page again.
    chat.show(to, marks, () => { rest(); cover(false); show("shown"); back.focus({ preventScroll: true }); }).then((there) => {
      rest();
      if (there || mine !== opening || state !== "screen") return;
      // It has left her thread since: the thread at its end, the search ended, nothing said.
      end();
      chat.end();
      open.focus({ preventScroll: true });
    }, () => { rest(); if (mine === opening && state === "screen") { slow.textContent = W.tapFailed; say(W.tapFailed); } });
  }

  // --- the ways in and out

  /** The results again, the keyboard down. */
  function again() {
    chat.unshow();
    show("screen");
    cover(true);
    out.scrollTop = top;
    /** @type {HTMLElement} */ (out.querySelector('[data-row="' + touched + '"]') || close).focus({ preventScroll: true });
  }
  /** The search is over; the view stays where it is. */
  function end() {
    if (state === "closed") return;
    opening += 1;
    stop();
    tell(null);
    say("");
    chat.unshow();
    cover(false);
    show("closed");
    field.value = ""; clear.hidden = true;
    answer = null; wordOf = ""; from = null;
    forget();
  }
  /** « Fermer »: the line she was reading before the search. */
  function shut() {
    const place = from;
    field.blur();
    end();
    if (place) chat.putBack(place);
  }
  /** Something else takes her: from the results she is first put back where she was; from a message she stays there. */
  const leave = () => (state === "screen" ? shut() : end());

  open.addEventListener("click", () => {
    // An iPhone gives the keyboard only inside the touch itself: nothing is waited for before the focus.
    $("todo").removeAttribute("open"); // « À compléter », open over the thread, closes
    from = chat.place();
    show("screen");
    typed();
    field.focus({ preventScroll: true });
    cover(true);
  });
  close.addEventListener("click", () => { shut(); open.focus({ preventScroll: true }); });
  back.addEventListener("click", again);
  clear.addEventListener("click", () => { field.value = ""; typed(); field.focus({ preventScroll: true }); });
  field.addEventListener("input", typed);
  // The keyboard's own search key: the keyboard down, the results left.
  /** @type {HTMLFormElement} */ (field.form).addEventListener("submit", (e) => { e.preventDefault(); field.blur(); });
  // The menu's row of the page she is on closes the panel and loads nothing (page/menu.mjs): it is her chat she asks for.
  $("panel").addEventListener("click", (e) => { if (/** @type {Element} */ (e.target).closest("a[aria-current]")) leave(); });
  window.addEventListener("pagehide", () => tell(null));
  // Shown again as it was left: the mark put on the address for the way back has done its work.
  const clean = () => { if (location.hash === FIND_MARK) try { history.replaceState(null, "", location.pathname + location.search); } catch (_) { /* the address stays */ } };
  window.addEventListener("pageshow", (e) => { if (e.persisted) clean(); });

  // From a recipe's page, by « Résultats »: her chat opens on them. Opened any other way, no search is under way.
  const was = location.hash === FIND_MARK ? kept() : null;
  clean();
  if (was) {
    from = was.from && Array.isArray(was.from.anchors) ? was.from : null;
    top = was.top; touched = was.touched;
    field.value = was.word; clear.hidden = !was.word;
    show("screen");
    cover(true);
    ask(was);
  } else { forget(); show("closed"); }

  return { end, leave, /** Whether a search is under way: her thread is then not started again from its end. */ on: () => state !== "closed" };
}
