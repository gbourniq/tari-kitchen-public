// @ts-check
// What the living dress of her chat draws that its sheet cannot (design/decisions.md; ../comptoir.css): a
// recipe's card with its plate at its top, her page of paper behind the dish, her other photos in a row, an older card's
// plate, « Bravo ! » on the one just published, the cook at her first opening. Asked for by cuisine.mjs through the lines marked « comptoir », which are in no
// page without this dress (her-page.ts). No word of its own; the parts of a card are the ones cuisine.mjs made, put in
// another box: each photo keeps its name, its touch and its large view.

/** @typedef {{ id: string, kind: string | null, width: number, height: number, frame?: string }} Photo `frame`: its window, as the sheet takes it (../comptoir.ts) */
/** @typedef {{ id: string, title: string, ground?: string, photos: Photo[] }} Card */

const base = location.pathname.replace(/[^/]*$/, "");
const paper = (/** @type {Photo} */ ph) => ph.kind === "recette papier";
const made = (/** @type {string} */ tag, /** @type {string} */ cls = "") => { const n = document.createElement(tag); n.className = cls; return n; };
/** A photo through its window, on its shade; a page of paper is whole. `leaf`: the page that leans behind it. */
function plate(/** @type {Photo} */ ph, /** @type {Element} */ img, /** @type {Element | null} */ leaf = null, leafFirst = false) {
  const plat = made("span", "plat"), vue = made("span", "vue");
  plat.setAttribute("style", ph.frame || "--x:0;--y:0;--w:1;--h:1;--a:" + (ph.width / ph.height).toFixed(4) + ";--r:6px");
  vue.appendChild(img);
  plat.append(made("i"), vue);
  if (leaf) { leaf.className = "feuille opens"; if (leafFirst) plat.prepend(leaf); else plat.appendChild(leaf); } // read in her photos' own order
  return plat;
}

/** Its small copy, on a plate of its own and never read: the card says her photos elsewhere, or not at all. */
function copied(/** @type {Photo} */ ph) {
  const img = /** @type {HTMLImageElement} */ (made("img"));
  img.alt = ""; img.width = ph.width; img.height = ph.height; img.loading = "lazy"; img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  img.src = base + "photo/" + ph.id + "/720";
  return plate(ph, img);
}
/** The card whose dish has been set down in « Bravo ! », and when: her thread is drawn again at each read, and the card made anew. */
let landed = { card: "", at: 0 };
/** It is set down once, in half a second, still where she has asked for stillness; a drawing meanwhile goes on from where it was, a later one finds it down. Its size to the eye alone: nothing round it moves. */
function setDown(/** @type {Element} */ plat, /** @type {string} */ card) {
  if (landed.card !== card) landed = { card, at: performance.now() };
  const since = performance.now() - landed.at;
  if (since < 500 && !matchMedia("(prefers-reduced-motion: reduce)").matches) plat.animate([{ transform: "scale(.8)" }, { transform: "none" }], { duration: 500, delay: -since, easing: "ease-out" });
}
/** Just published: the dish, if there is one, and the two sentences, where the line « Sur ton site depuis le … » was. */
function bravo(/** @type {Photo | undefined} */ dish, /** @type {string} */ card) {
  const block = made("div", "bravo"), words = made("div");
  for (const said of /** @type {string[]} */ (/** @type {any} */ (window).W.bravo)) { const p = made("p"); p.textContent = said; words.appendChild(p); }
  if (dish) setDown(block.appendChild(copied(dish)), card);
  block.appendChild(words);
  return block;
}

/** « À compléter » open over her thread: its rows take what is free between the bar and her box, its title and « Fermer » counted — never a pixel of the box. Closed (`foot` null), or were this to fail or come late, the sheet's own 104 px hold. */
export function overBox(/** @type {HTMLElement} */ list, /** @type {HTMLElement | null} */ foot) {
  const sheet = /** @type {HTMLElement} */ (list.parentElement);
  sheet.style.removeProperty("--room");
  if (!foot) return;
  const all = sheet.getBoundingClientRect(), room = Math.floor(foot.getBoundingClientRect().top - all.top - (all.height - list.getBoundingClientRect().height));
  sheet.style.setProperty("--room", Math.max(0, room) + "px");
}

/**
 * Once, when « Bravo ! » is drawn: where the bar hides its top, that top is put 8 px under the bar — unless « Voir sur ton
 * site » is then not whole over the curve, « Aller en bas » counted (`placed` shows or hides it): she is left where she was,
 * or, on a card higher up whose button is out of sight there, with it alone in view.
 * On a card higher up in her thread the block pushes that button down, under her box where it was near it: the view follows
 * by what the button lacks, never past the block's top, and is not held there.
 * Where the view was put and is held; -1, it is not; undefined, no such block yet.
 */
export function rise(/** @type {() => void} */ placed) {
  const block = document.querySelector("#thread .bravo"), view = /** @type {HTMLElement} */ (document.getElementById("scroller"));
  const see = block?.parentElement?.querySelector(".rc-acts .btn.main"), was = view.scrollTop;
  if (!block || !see) return undefined;
  const top = block.getBoundingClientRect().top - view.getBoundingClientRect().top;
  if (top >= 0) {
    const lacks = Math.min(see.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom + 28, top - 8);
    if (lacks > 0) { view.scrollTop += lacks; placed(); }
    return -1;
  }
  const down = document.getElementById("to-end"), hidden = !!down?.hidden;
  view.scrollTop += top - 8;
  placed();
  if (see.getBoundingClientRect().bottom <= view.getBoundingClientRect().bottom - 28) return view.scrollTop;
  if (down) down.hidden = hidden; // first: its strip is taken from the thread's height, and the end is measured by it
  view.scrollTop = was;
  placed();
  // On a card higher up, too low a screen for both: the button, left above the view, is brought back whole, with what fits of the block.
  if (document.querySelector("#thread li:has(.bravo) ~ li.card") && see.getBoundingClientRect().top < view.getBoundingClientRect().top) { view.scrollTop += see.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom + 28; placed(); }
  return -1;
}

/**
 * A recipe's card, drawn: its ground, its top in one box, and every photo of hers on it. ALL IT NEEDS IS FOUND BEFORE
 * ANYTHING IS MOVED: a part that is missing throws here, with the card as it was, and cuisine.mjs (`dress`) goes on with it.
 * `now`: she has just published it (`justPublished`, cuisine.mjs).
 */
export function clothe(/** @type {HTMLElement} */ li, /** @type {Card} */ c, now = false) {
  const card = /** @type {HTMLElement} */ (li.firstElementChild), dish = c.photos.find((ph) => !paper(ph)), first = dish || c.photos[0];
  const folded = card.classList.contains("folded"), head = card.firstElementChild, long = c.title.length > 28;
  const pictures = [...card.querySelectorAll(".strip > img")];
  const line = now ? card.querySelector(".rc-state") : null, well = line && bravo(dish, c.id);
  if (!head || (now && !line) || (!folded && pictures.length !== c.photos.length)) throw new Error("a part is missing");
  li.classList.add("fiche", c.ground || "jaune"); // all or nothing too: a name that is no class adds none
  if (folded) {
    if (!first) return;
    // An older card says no photo aloud, today or in this dress.
    const place = made("div", "petit");
    place.appendChild(copied(first));
    card.appendChild(place); // last, so that the card's own parts stay its first and its second
    return;
  }
  const photos = card.querySelector(".photos"), under = card.querySelector(".rc-under"), notes = card.querySelector(".rc-paper"), top = made("div", "rc-haut");
  card.querySelector(".rc-title")?.classList.toggle("lg", long);
  card.prepend(top);
  top.appendChild(head);
  if (first) {
    const sheet = dish ? c.photos.find(paper) : undefined, at = (/** @type {Photo} */ ph) => pictures[c.photos.indexOf(ph)];
    top.appendChild(plate(first, at(first), sheet ? at(sheet) : null, !!sheet && c.photos.indexOf(sheet) < c.photos.indexOf(first)));
    const others = c.photos.filter((ph) => ph !== first && ph !== sheet);
    if (others.length || notes) {
      const rest = made("section", "rc"), row = made("div", "rangee");
      row.append(...others.map(at));
      if (others.length) rest.appendChild(row);
      if (notes) rest.appendChild(notes);
      top.after(rest);
    }
  }
  photos?.remove();
  if (line && well) line.replaceWith(well);
  if (under) { if (under.childElementCount) top.appendChild(under); else under.remove(); }
}

const box = /** @type {HTMLElement | null} */ (document.querySelector("#box > .boxcard")); // without it, no cook: this file runs before her thread, and must not stop it
/** The cook leaves at her first touch on the box, and does not come back. */
let away = false, first = false;
let cook = /** @type {HTMLImageElement | null} */ (null);
const leave = () => { away = true; stand(); };
box?.addEventListener("pointerdown", leave);
box?.addEventListener("focusin", leave);
/** He stands on the box only where his 120 px are free over it, under the last line: measured, whole thread in view. */
function stand() {
  if (!box) return;
  const src = /** @type {any} */ (window).W.mascots?.cook, last = document.getElementById("thread")?.lastElementChild;
  let fits = false;
  if (first && !away && src && last) {
    const view = /** @type {HTMLElement} */ (document.getElementById("scroller"));
    fits = last.getBoundingClientRect().bottom + view.scrollTop + 120 <= box.getBoundingClientRect().top + 3; // his paws pass 3 px over the box's line
  }
  if (!fits) { cook?.remove(); cook = null; return; }
  if (cook) return;
  cook = /** @type {HTMLImageElement} */ (made("img", "cuisinier"));
  cook.src = src; cook.alt = ""; cook.width = 89; cook.height = 120;
  cook.setAttribute("aria-hidden", "true");
  box.appendChild(cook);
}
window.addEventListener("resize", stand);
document.fonts?.ready.then(stand);

/**
 * Her first opening — the welcome and nothing else. The server has said so on the body already (../comptoir.ts), so the page
 * was orange before this ran; here it stops being so, at her first « Envoyer », and the phone's own frame follows.
 */
export function opening(/** @type {boolean} */ yes) {
  const body = document.body;
  first = yes;
  if (body.classList.contains("premiere") !== yes) {
    body.classList.toggle("premiere", yes);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(body).getPropertyValue(yes ? "--band" : "--bg").trim());
  }
  stand();
}
