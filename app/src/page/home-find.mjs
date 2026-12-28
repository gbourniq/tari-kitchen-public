// @ts-check
// The search on the readers' home (design/decisions.md, which amends v2.158 A and v2.160 B): the published
// recipes' titles and ingredients, which the home already carries, searched in the phone. Nothing typed is sent or
// kept by the site: no request, no storage, no event; the word stands in the tab's own history entry, for the way back. Written into the page by src/home-find.ts, its `export`s taken off, so a
// page whose script does not run draws no box. Nothing here looks behind in a regular expression.
//
// How a word is found is her search's (src/search.ts, src/recipes.ts `fold`), written again because those reach the
// Worker alone: test-node/home-find.test.ts holds the two together. Plurals and little words are the same in both; slips are
// forgiven here alone (her messages are read there too), and each has its own order.

/** Capitals, accents, « œ » and « æ » never matter. */
export function unaccented(/** @type {string} */ text) {
  return text.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "");
}
export function fold(/** @type {string} */ text) {
  return unaccented(text).replace(/[^a-z0-9]+/g, " ").trim();
}
/** What was typed, folded, without its elided little words (« l'ortie » asks for « ortie »); nothing else left, as typed. */
export function askedFor(/** @type {string} */ typed) {
  // Again until nothing changes: in « d'l'ail » the first pass takes the apostrophe that stands before « l' ».
  let without = typed, was;
  do without = (was = without).replace(/(^|[^\p{L}\p{M}\p{N}])(?:[ldjnscmt]|(?:lors|jus|puis)?qu)['’]/giu, "$1 ");
  while (without !== was);
  return fold(without) || fold(typed);
}
/** Each text is read once: the recipes do not change while she types. @type {Map<string, { text: string, at: number[], to: number[] }[]>} */
const read = new Map();
/** The words of a text, folded, each letter with where it stands in the text as written. */
export function wordsOf(/** @type {string} */ text) {
  const was = read.get(text);
  if (was) return was;
  /** @type {{ text: string, at: number[], to: number[] }[]} */
  const words = [];
  read.set(text, words);
  /** @type {{ text: string, at: number[], to: number[] } | null} */
  let word = null;
  let at = 0;
  for (const char of text) {
    const to = at + char.length, plain = unaccented(char);
    if (plain === "" && word) word.to[word.to.length - 1] = to;
    for (const letter of plain) {
      if (!/[a-z0-9]/.test(letter)) { word = null; continue; }
      if (!word) words.push((word = { text: "", at: [], to: [] }));
      word.text += letter;
      word.at.push(at);
      word.to.push(to);
    }
    at = to;
  }
  return words;
}

/** One letter wrong, missing, too many, or two neighbours swapped — no more than one of these. */
export function oneSlip(/** @type {string} */ a, /** @type {string} */ b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return i === a.length || a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  if (a.length === b.length + 1) return a.slice(i + 1) === b.slice(i);
  return b.length === a.length + 1 && b.slice(i + 1) === a.slice(i);
}

/** Little words are neither asked for beside another word nor found: « tarte au poireau » finds « Tarte de poireaux ». */
const LITTLE = new Set("a au aux avec d de des du en et l la le les un une".split(" "));
/** « recette de crêpes » asks for « crêpes »; the word is still found in a name when it is asked for alone. */
const ASIDE = new Set([...LITTLE, "recette", "recettes"]);
/** The words looked for. Little words alone: the last is kept, as the beginning of another (« la » of « lait »). « recette de », half typed, is still « recette », never « de », which begins « Desserts ». */
export function askedWords(/** @type {string} */ typed) {
  const all = askedFor(typed).split(" ").filter(Boolean), own = all.filter((a) => !ASIDE.has(a));
  if (own.length) return own;
  const said = all.filter((a) => !LITTLE.has(a));
  return (said.length ? said : all).slice(-1);
}
/** A plural of four letters or more finds its singular, whole: « poireaux », « 1 poireau ». */
const single = (/** @type {string} */ word, /** @type {string} */ asked) => asked.length > 3 && /[sx]$/.test(asked) && word === asked.slice(0, -1);
/** How many letters apart two words are, neighbours swapped counting for one; 3 is « too far ». */
export function apart(/** @type {string} */ a, /** @type {string} */ b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i || j));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return Math.min(3, d[a.length][b.length]);
}
/**
 * A word as it is heard: a doubled letter once, a silent « h » not at all (that of « ch », « ph », « sh » is heard);
 * `to`: for each letter kept, how many of the written ones it reaches.
 */
export function heard(/** @type {string} */ word) {
  let text = "";
  /** @type {number[]} */
  const to = [];
  for (let i = 0; i < word.length; i++) {
    if (word[i] === word[i - 1] || (word[i] === "h" && !"cps".includes(word[i - 1] || " "))) { if (to.length) to[to.length - 1] = i + 1; continue; }
    text += word[i];
    to.push(i + 1);
  }
  return { text, to };
}
/** The beginning compared as it is heard, from three letters heard; an « h » typed at the head is asked for. */
function soundsLike(/** @type {string} */ word, /** @type {string} */ asked) {
  const a = heard(asked).text, w = heard(word);
  return a.length > 2 && w.text.startsWith(a) && (asked[0] !== "h" || word[0] === "h") ? w.to[a.length - 1] : 0;
}
/** Two letters are forgiven from this length of the word asked: the dish itself is shown. */
const TWO = 8;
/**
 * How many letters of `word` what was asked covers: its beginning, as typed or as heard; 0, not this one. `slips`, only
 * when nothing was found: 1, one letter (a whole word from four letters, a beginning from six); 2, two letters, a whole word.
 */
function covers(/** @type {string} */ word, /** @type {string} */ asked, /** @type {number} */ slips) {
  if (LITTLE.has(word)) return 0;
  if (word.startsWith(asked)) return asked.length;
  if (single(word, asked)) return word.length;
  const ear = soundsLike(word, asked);
  if (ear) return ear;
  if (!slips || asked.length < 4) return 0;
  if (oneSlip(word, asked)) return word.length;
  if (asked.length > 5) for (const k of [asked.length, asked.length - 1, asked.length + 1]) if (k < word.length && oneSlip(word.slice(0, k), asked)) return k;
  return slips > 1 && asked.length >= TWO && apart(word, asked) < 3 ? word.length : 0;
}
/** @typedef {[number, number]} Span */
/** Where the words asked for stand in a text, and which of them it holds. */
function hits(/** @type {string} */ text, /** @type {string[]} */ asked, /** @type {number} */ slips) {
  /** @type {Span[]} */
  const marks = [];
  const held = new Set();
  for (const word of wordsOf(text)) {
    let longest = 0;
    for (const a of asked) {
      const n = covers(word.text, a, slips);
      if (!n) continue;
      held.add(a);
      // A letter alone marks nothing, unless it is all that was asked (a figure alone counts).
      if (a.length > 1 || /\d/.test(a) || asked.every((x) => x.length < 2)) longest = Math.max(longest, n);
    }
    if (longest) marks.push([word.at[0], word.to[longest - 1]]);
  }
  return { marks, held };
}

// `head`: the heading its row stands under on the home. `after`: an example, which comes after all that is hers.
/** @typedef {{ title: string, ingredients: string[], head?: string, after?: boolean }} Recipe */
/** @typedef {{ i: number, marks: Span[], line: { text: string, marks: Span[] } | null }} Row */
/**
 * The recipes that hold every word: first those whose NAME holds them all; then what holds them as typed before their
 * singular alone; then, among names, the nearer its beginning the sooner (« Tarte au citron » before « Poulet …
 * au citron »); equal ones in the home's own order. What only its heading holds comes last (« dessert »), never by a
 * slip. `line`: the first ingredient that holds a word the title does not, or that heading. A slip is forgiven only when nothing was found. One letter
 * asks for the names that begin with it. Null: nothing to look for yet, the home stays.
 * @param {Recipe[]} recipes @param {string} typed @returns {Row[] | null}
 */
export function found(recipes, typed) {
  const asked = askedWords(typed), words = asked.join(" ");
  if (!words) return null;
  if (words.length === 1) {
    const got = recipes.flatMap((r, i) => { const [w] = wordsOf(r.title); return w && w.text[0] === words ? [{ i, marks: [/** @type {Span} */ ([w.at[0], w.to[0]])], line: null }] : []; });
    return got.length ? [...got.filter((x) => !recipes[x.i].after), ...got.filter((x) => recipes[x.i].after)] : null;
  }
  const pass = (/** @type {number} */ slips) => recipes.flatMap((r, i) => {
    const title = hits(r.title, asked, slips), lines = r.ingredients.map((text) => ({ text, ...hits(text, asked, slips) }));
    const head = { text: r.head || "", ...hits(r.head || "", asked, 0) }, plain = asked.every((a) => title.held.has(a) || lines.some((l) => l.held.has(a)));
    if (!plain && !asked.every((a) => title.held.has(a) || head.held.has(a) || lines.some((l) => l.held.has(a)))) return [];
    const named = asked.every((a) => title.held.has(a));
    const line = (plain ? lines : [...lines, head]).find((l) => asked.some((a) => !title.held.has(a) && (a.length > 1 || /\d/.test(a)) && l.held.has(a)));
    // In order: the name holds every word; then what holds each as typed, then by its singular, then by ear or a slip alone; then, among names, the nearer the beginning.
    const read = [r.title, ...(named ? [] : r.ingredients), ...(plain ? [] : [head.text])].flatMap(wordsOf);
    const how = Math.max(...asked.map((a) => (read.some((w) => w.text.startsWith(a)) ? 0 : read.some((w) => single(w.text, a)) ? 1 : 2)));
    const from = named ? wordsOf(r.title).findIndex((w) => w.at[0] === title.marks[0]?.[0]) : 0;
    return [{ by: [r.after ? 1 : 0, named ? 0 : plain ? 1 : 2, how, from, i], row: { i, marks: title.marks, line: line ? { text: line.text, marks: line.marks } : null } }];
  });
  let all = pass(0);
  for (let slips = 1; !all.length && slips < 3; slips++) all = pass(slips);
  if (!all.length && asked.every((a) => ASIDE.has(a))) return null;
  return all.sort((a, b) => a.by.map((x, k) => x - b.by[k]).find(Boolean) || 0).map((x) => x.row);
}
/** The words of a book, read once, each as first written, with how often it comes. @type {WeakMap<Recipe[], Map<string, { word: string, n: number }>>} */
const books = new WeakMap();
function vocabulary(/** @type {Recipe[]} */ recipes) {
  const had = books.get(recipes);
  if (had) return had;
  /** @type {Map<string, { word: string, n: number }>} */
  const all = new Map();
  for (const text of recipes.flatMap((r) => [r.title, ...r.ingredients, r.head || ""])) for (const w of wordsOf(text)) {
    if (LITTLE.has(w.text)) continue;
    const one = all.get(w.text);
    if (one) one.n++;
    else all.set(w.text, { word: text.slice(w.at[0], w.to[w.to.length - 1]).toLowerCase(), n: 1 });
  }
  books.set(recipes, all);
  return all;
}
/**
 * What was typed with each word her recipes do not hold put as they write the one that `rank` puts first (lower is
 * nearer, null is not one; equals: the most frequent). A word `kept` says is only begun stays as typed. "": nothing
 * changes, or a word has none.
 * @param {Recipe[]} recipes @param {string} typed @param {(word: string, asked: string) => number | null} rank
 * @param {(word: string, asked: string) => unknown} [kept]
 */
function mended(recipes, typed, rank, kept) {
  const all = vocabulary(recipes), held = [...all];
  let changed = false;
  const words = askedWords(typed).map((a) => {
    if (held.some(([w]) => w.startsWith(a) || single(w, a))) return a;
    const best = held.flatMap(([w, one]) => { const d = rank(w, a); return d === null ? [] : [{ d, ...one }]; }).sort((x, y) => x.d - y.d || y.n - x.n)[0];
    if (!best) return kept && held.some(([w]) => kept(w, a)) ? a : null;
    changed = true;
    return best.word;
  });
  return changed && !words.includes(null) ? words.join(" ") : "";
}
/** What a forgiven slip, or the ear, understood: « Avec « citron » ». Whole words alone: nothing is said of a word only begun. */
export function understood(/** @type {Recipe[]} */ recipes, /** @type {string} */ typed) {
  const all = [...vocabulary(recipes).keys()];
  /** A word found as typed or by ear is not read as a slip of another. @type {Map<string, boolean>} */
  const found_so = new Map();
  const heard_somewhere = (/** @type {string} */ a) => found_so.get(a) ?? found_so.set(a, all.some((w) => covers(w, a, 0))).get(a);
  return mended(recipes, typed, (w, a) => {
    const ear = heard(a).text;
    if (ear.length > 2 && heard(w).text === ear) return 0;
    if (heard_somewhere(a)) return null;
    if (a.length > 3 && oneSlip(w, a)) return 1;
    return a.length >= TWO && apart(w, a) < 3 ? 2 : null;
  }, (w, a) => covers(w, a, 1));
}
/** When nothing is found, a word two letters away from one of six or seven: « Plutôt « … » ? ». */
export const nearest = (/** @type {Recipe[]} */ recipes, /** @type {string} */ typed) => mended(recipes, typed, (w, a) => { const d = a.length < 6 || a.length >= TWO ? 3 : apart(w, a); return d < 3 ? d : null; });
/** Three words that do find something: how her recipes' names begin, the most frequent first. @param {Recipe[]} recipes */
export function ideas(recipes) {
  /** @type {Map<string, { word: string, n: number }>} */
  const firsts = new Map();
  for (const { title } of recipes) {
    const [w] = wordsOf(title);
    if (!w || w.text.length < 2 || !/[a-z]/.test(w.text) || LITTLE.has(w.text)) continue;
    const one = firsts.get(w.text) || { word: title.slice(w.at[0], w.to[w.to.length - 1]), n: 0 };
    one.n++;
    firsts.set(w.text, one);
  }
  return [...firsts.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((f) => f.word);
}

/**
 * The home and the results change places, never one through the other: what leaves goes in 80 ms, then what comes takes
 * 150. A change of mind in the middle begins from what is seen. `left`: called once the home is back in the place of
 * results that were in sight — never for a home that was there all along (she stays where she was reading).
 * @param {HTMLElement} main @param {HTMLElement} out @param {{ matches: boolean }} still @param {() => void} [left]
 */
export function places(main, out, still, left = () => {}) {
  let want = false, crossing = {};
  /** @type {Animation[]} */
  let fades = [];
  const clean = () => { for (const a of fades) a.cancel(); fades = []; };
  const home = () => /** @type {HTMLElement[]} */ ([...main.children].filter((e) => !e.matches(".titleline, .hfind, .hfind-out")));
  const fade = (/** @type {boolean} */ results, /** @type {number} */ to, /** @type {number} */ duration, from = -1) => Promise.all((results ? [out] : home()).filter((e) => e.getClientRects().length).map((e) => {
    const a = e.animate({ opacity: [from < 0 ? Number(getComputedStyle(e).opacity) : from, to] }, { duration, easing: "ease-out", fill: "forwards" });
    fades.push(a);
    return a.finished;
  }));
  return (/** @type {boolean} */ on, /** @type {boolean} */ at_once = false) => {
    if (!at_once && want === on) return;
    want = on;
    const mine = crossing = {};
    const set = () => { const results = main.classList.contains("finding"); main.classList.toggle("finding", on); out.hidden = !on; if (!on && results) left(); };
    if (at_once || still.matches) { set(); clean(); return; }
    (async () => {
      const there = main.classList.contains("finding") === on;
      if (!there) {
        await fade(!on, 0, 80);
        if (crossing !== mine) return;
        set();
        clean();
      }
      await fade(on, 1, 150, there ? -1 : 0);
      if (crossing === mine) clean();
    })().catch(() => {});
  };
}

/** The box on the page: it is drawn from here, and the rows it lists are copies of the home's own. */
export function start() {
  const box = /** @type {HTMLElement} */ (document.getElementById("hfind"));
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const field = /** @type {HTMLInputElement} */ ($("hfind-word")), clear = $("hfind-clear");
  const main = /** @type {HTMLElement} */ (box.closest("main")), W = box.dataset;
  const marked = (/** @type {HTMLElement} */ into, /** @type {string} */ before, /** @type {string} */ text, /** @type {Span[]} */ marks) => {
    let at = 0;
    into.replaceChildren(before);
    for (const [a, b] of marks) {
      const mark = document.createElement("mark");
      mark.textContent = text.slice(a, b);
      into.append(text.slice(at, a), mark);
      at = b;
    }
    into.append(text.slice(at));
  };
  /** The rows already drawn, kept from one letter to the next: a photo never blinks. @type {Map<number, HTMLElement>} */
  const drawn = new Map();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  /** The rows of the list as last drawn, in its order: only those near the screen are measured and moved. @type {[number, HTMLElement][]} */
  let listed = [];
  const top = () => { if (main.getBoundingClientRect().top < -40) scrollTo(0, 0); };
  /** @type {ReturnType<typeof places> | null} */
  let change = null;
  let results = false;
  const cross = (/** @type {HTMLElement} */ out, /** @type {boolean} */ on, /** @type {boolean} */ at_once) => (change ||= places(main, out, still, top))(on, at_once);
  const quoted = (/** @type {string | undefined} */ words, /** @type {string} */ word) => (words || "").replace("{mot}", () => word);
  /** @type {Recipe[] | null} */
  let book = null;
  let later = 0;
  /** `sure`: she has stopped typing, « nothing » may be said. */
  function show(/** @type {boolean} */ at_once = false, sure = at_once) {
    const out = $("hfind-out"), list = $("hfind-list"), none = $("hfind-none"), count = $("hfind-n");
    if (!out) return;
    clear.hidden = !field.value;
    const rows = /** @type {HTMLElement[]} */ ([...main.querySelectorAll(":scope > .cat .rows > li")]);
    const recipes = book?.length === rows.length ? book : book = rows.map((li) => ({ title: li.querySelector(".rtitle")?.textContent || "", ingredients: (li.querySelector("a")?.getAttribute("data-ing") || "").split("\n").filter(Boolean), head: li.closest(".cat")?.querySelector(".ghead")?.textContent || "", after: !!li.querySelector("a[href^='/exemple/']") }));
    const got = found(recipes, field.value), before = results, seen_now = main.classList.contains("finding");
    clearTimeout(later);
    // « Aucune recette » waits 300 ms after the last letter, and the whole page: what was in sight stays until then.
    if (got && !got.length && (!sure || document.readyState === "loading")) { later = window.setTimeout(() => show(false, true), 300); return; }
    if (!got) { results = false; if (before || at_once) cross(out, false, at_once); return; }
    results = true;
    // Where each row stands now, in mid-movement or not; then every movement ends, so that the new places are true.
    const moving = seen_now && !still.matches && !at_once, frame = out.getBoundingClientRect();
    const was = new Map(), near = () => innerHeight * 1.5;
    for (const [i, li] of moving ? listed : []) {
      const box = li.getBoundingClientRect();
      if (box.top > near()) break; // the list's order: all that follow are lower
      if (box.bottom > -innerHeight / 2) was.set(i, { li, box, seen: Number(getComputedStyle(li).opacity) });
    }
    for (const { li } of was.values()) for (const a of li.getAnimations()) a.cancel();
    // A row that leaves fades where it stood, first; only then do the others move.
    const stay = new Set(got.map((r) => r.i));
    let wait = 0;
    for (const [i, { li, box, seen }] of was) if (!stay.has(i) && box.top < innerHeight) {
      const gone = document.createElement("ul"), copy = li.cloneNode(true);
      gone.className = "group rows hfind-gone";
      gone.setAttribute("aria-hidden", "true");
      gone.style.cssText = `left:${box.left - frame.left}px;top:${box.top - frame.top}px;width:${box.width}px`;
      gone.append(copy);
      out.append(gone);
      wait = 85;
      gone.animate({ opacity: [seen, 0] }, { duration: 85, easing: "ease-out", fill: "forwards" }).finished.then(() => gone.remove(), () => gone.remove());
    }
    list.replaceChildren(...got.map((r) => {
      let li = drawn.get(r.i);
      if (!li) { li = /** @type {HTMLElement} */ (rows[r.i].cloneNode(true)); const to = li.querySelector("a"); to?.setAttribute("href", to.getAttribute("href") + "#trouve"); drawn.set(r.i, li); }
      li.querySelector(".hfind-line")?.remove();
      const title = /** @type {HTMLElement} */ (li.querySelector(".rtitle"));
      marked(title, "", recipes[r.i].title, r.marks);
      if (r.line) {
        const line = document.createElement("span");
        line.className = "hfind-line";
        // This line hides the one that says « Exemple »: the word comes with it.
        const label = li.querySelector(".ex")?.textContent;
        marked(line, label ? `${label} · ` : "", r.line.text, r.line.marks);
        title.after(line);
      }
      return li;
    }));
    listed = got.map((r) => [r.i, /** @type {HTMLElement} */ (drawn.get(r.i))]);
    // The first eight photos are asked at once, as on the home; the others as the page had them.
    for (const [, li] of listed.slice(0, 8)) for (const im of li.querySelectorAll("img")) im.loading = "eager";
    const meant = got.length ? understood(recipes, field.value) : "";
    // Hers, then the examples, counted apart, no zero: « 1 recette · 6 exemples ».
    const lent = got.filter((r) => recipes[r.i].after).length, counted = (/** @type {number} */ n, /** @type {string | undefined} */ one, /** @type {string | undefined} */ more) => !n ? "" : n === 1 ? one || "" : (more || "").replace("{n}", String(n));
    const many = [counted(got.length - lent, W.one, W.many), counted(lent, W.ex, W.exs)].filter(Boolean).join(" · ");
    count.textContent = !got.length ? "" : meant ? `${quoted(W.with, meant)} · ${many}` : many;
    none.hidden = !!got.length;
    if (!got.length) {
      $("hfind-said").textContent = quoted(W.none, field.value.trim());
      const near = nearest(recipes, field.value), better = near && found(recipes, near)?.length ? near : "", button = (/** @type {string} */ says, /** @type {string} */ word) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "hfind-word";
        b.dataset.word = word;
        b.textContent = says;
        return b;
      };
      $("hfind-how").hidden = !!better;
      $("hfind-words").replaceChildren(...(better ? [button(quoted(W.near, better), better)] : ideas(recipes).map((w) => button(w, w))));
    }
    if (!before) return cross(out, true, at_once);
    // Last, the rows that arrive: not before those that slide have all but reached their place, or one would pass over the other.
    if (moving) for (const r of got) {
      const li = /** @type {HTMLElement} */ (drawn.get(r.i)), old = was.get(r.i), box = li.getBoundingClientRect();
      if (box.top > near()) break;
      const timing = /** @type {KeyframeAnimationOptions} */ ({ duration: 180, delay: wait, easing: "ease-out", fill: "backwards" });
      if (!old) li.animate({ opacity: [0, 1] }, { ...timing, duration: 100, delay: wait + (was.size ? 130 : 0) });
      else {
        if (old.box.top !== box.top || old.box.left !== box.left) li.animate({ transform: [`translate(${old.box.left - box.left}px,${old.box.top - box.top}px)`, "none"] }, timing);
        if (old.seen < 1) li.animate({ opacity: [old.seen, 1] }, timing);
      }
    }
  }
  let speak = 0;
  /** For a screen reader, a second after the last letter: the count, or that there is none; nothing on the home as it is. */
  const tell = () => {
    clearTimeout(speak);
    speak = window.setTimeout(() => { $("hfind-aloud").textContent = !main.classList.contains("finding") ? "" : ($("hfind-none").hidden ? $("hfind-n") : $("hfind-said")).textContent; }, 1000);
  };
  const empty = () => { field.value = ""; show(); keep(); tell(); };
  const keep = () => history.replaceState({ ...history.state, mot: field.value }, "");
  // Typed or emptied while the page is scrolled: the answer begins at the top, never above what she sees.
  field.addEventListener("input", () => { show(); if (results) top(); keep(); tell(); });
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") field.blur(); if (e.key === "Escape") empty(); });
  // A finger that slides on the results wants to see them: the keyboard goes.
  document.addEventListener("DOMContentLoaded", () => $("hfind-out").addEventListener("touchmove", () => field.blur(), { passive: true }));
  // The keyboard stays as it was: open if she was typing, away if she had put it away.
  clear.addEventListener("mousedown", (e) => e.preventDefault());
  clear.addEventListener("click", () => { const keys = document.activeElement === clear; empty(); if (keys) field.focus(); });
  // These two go once used: a finger takes no focus from them, and a keyboard's goes to the box first.
  const GOING = "#hfind-all, .hfind-word";
  document.addEventListener("mousedown", (e) => { if (e.target instanceof Element && e.target.closest(GOING)) e.preventDefault(); });
  document.addEventListener("click", (e) => { if (!(e.target instanceof Element)) return;
    const held = document.activeElement?.closest(GOING);
    if (held) field.focus({ preventScroll: true });
    if (e.target.closest("#hfind-all")) empty();
    const word = /** @type {HTMLElement | null} */ (e.target.closest(".hfind-word"))?.dataset.word;
    if (word) { field.value = word; show(); top(); keep(); tell(); }
  });
  // The rows stand under the box, not yet read when this runs; and the phone's way back keeps what was typed.
  document.addEventListener("DOMContentLoaded", () => show(true));
  // Back from a recipe: the word waits in this tab's own way back (nowhere else; it goes when the tab closes).
  const back = () => { if (!field.value && history.state?.mot) field.value = history.state.mot; show(!results); };
  // Twice: an iPhone empties the field of a page it brings back, and may do it just after « pageshow ».
  addEventListener("pageshow", () => { back(); setTimeout(back, 60); });
  box.hidden = false;
}
