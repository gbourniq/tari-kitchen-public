// @ts-check
// « Belle photo »'s own script (design/decisions.md; her-page.ts, `photoPage`): one button that copies
// the page's text, and nothing else. It calls nobody, records nothing, and holds no word: the words are in the page,
// put there by the server. The page is served with the text in view and the button hidden; this swaps the two.
// « Copié » is said only once the phone has said yes. Where the phone refuses, the older way is tried; where that is
// refused too, the text is shown and selected for her, one line says how to copy it by hand, and the button goes.

(function () {
  const get = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const button = get("copier"), text = get("demande"), said = get("copie-dit"), byHand = get("a-la-main");
  const words = text.textContent || "", done = button.getAttribute("data-copied") || "";

  /*comptoir*/ const light = (/** @type {string} */ id) => { for (const n of document.querySelectorAll(".lit")) n.classList.remove("lit"); get(id).classList.add("lit"); }; // one button is lit; a line that begins with this mark is in the file only where the living dress is worn (src/her-page.ts)
  /*comptoir*/ const show = (/** @type {string} */ id, /** @type {boolean} */ yes) => { get(id).hidden = !yes; };
  /*comptoir*/ const again = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".b-again")]); // « Recommencer », under each card
  /*comptoir*/ const card = () => { show("maintenant", true); for (const one of again) one.hidden = false; light("chatgpt"); }; // the card: « Ouvrir ChatGPT » lit
  /*comptoir*/ const after = () => { show("avant", false); show("maintenant", false); show("apres", true); light("retour"); scrollTo(0, 0); get("puis").focus({ preventScroll: true }); }; // the one she finds on coming back
  function copied() {
    /*comptoir*/ card();
    /*comptoir*/ show("fait", true); // « C'est copié. », now that the phone has said yes
    /*comptoir*/ show("avant", false); // the card takes the steps' place, at the top of the page
    /*comptoir*/ scrollTo(0, 0);
    /*comptoir*/ get("dit").focus({ preventScroll: true }); // its sentence, for a voice
    text.hidden = byHand.hidden = true;
    button.textContent = said.textContent = done; // it stays so until she leaves the page
  }
  /** The way before the clipboard's own: true when the browser says it copied. */
  function olderWay() {
    const field = document.createElement("textarea");
    field.value = words;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(field);
    try {
      field.select();
      field.setSelectionRange(0, words.length);
      return document.execCommand("copy");
    } catch (_) {
      return false;
    } finally {
      field.remove();
    }
  }
  function refused() {
    if (olderWay()) return copied();
    /*comptoir*/ card(); // under the steps, without « C'est copié. »: nothing tells us whether she has copied by hand
    text.hidden = byHand.hidden = false;
    button.hidden = true; // the line names the phone's own « Copier »: never beside the one that has just failed
    const range = document.createRange(), selection = window.getSelection();
    range.selectNodeContents(text);
    if (selection) { selection.removeAllRanges(); selection.addRange(range); }
    said.textContent = byHand.textContent;
  }
  button.addEventListener("click", () => {
    // First thing in the touch, nothing awaited before it: WebKit forgets the touch otherwise (its bug 222262).
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(words).then(copied, refused);
    else refused();
  });
  text.hidden = true;
  button.hidden = false;
  /*comptoir*/ const begin = () => { for (const id of ["fait", "maintenant", "apres"]) show(id, false); for (const one of again) one.hidden = true; show("avant", true); text.hidden = true; byHand.hidden = true; button.hidden = false; button.textContent = button.dataset.copy || ""; said.textContent = ""; getSelection()?.removeAllRanges(); light("copier"); };
  /*comptoir*/ button.dataset.copy = button.textContent || "";
  /*comptoir*/ for (const one of again) one.addEventListener("click", () => { begin(); scrollTo(0, 0); button.focus({ preventScroll: true }); }); // the page as she arrived
  /*comptoir*/ get("chatgpt").addEventListener("click", () => setTimeout(after)); // the link opens first, untouched; the card changes behind it
  /*comptoir*/ begin();
})();
