// @ts-check
// « Je l'ai faite » (src/cooked.ts serves this file): a button at a recipe's foot, beside « Partager »; a touch puts
// one question in its place; « Oui, lui dire » sends the touch and nothing else — no name, no word, no photo — and a
// thanks takes the question's place; so does one line, when the recipe has left the site meanwhile. The button is MADE here and is in no page's markup, so a reader without script
// (a robot) has none. Its words come on its own tag.

(function () {
  const tag = /** @type {HTMLScriptElement | null} */ (document.currentScript);
  const words = tag && tag.dataset;
  const acts = document.querySelector(".acts");
  if (!words || !words.button || !acts) return;
  const going = /** @type {any} */ (window).going;

  /** @param {string} name @param {string} [cls] @param {string} [text] */
  function made(name, cls, text) {
    const n = document.createElement(name);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  /** @param {string | undefined} text */
  function act(text) {
    const b = /** @type {HTMLButtonElement} */ (made("button", "act", text));
    b.type = "button";
    return b;
  }
  /** A line of the foot, a row of its own. @param {string} [text] */
  function line(text) {
    const p = made("p", "", text);
    p.style.cssText = "flex: 1 1 100%; margin: 0";
    p.tabIndex = -1;
    return p;
  }

  const button = act(words.button), yes = act(words.yes), no = act(words.no);
  const asked = line(words.ask), failed = line();
  failed.setAttribute("role", "status");
  const box = made("div", "cooked");
  // Under « Bon appétit ! » (living.css, `.bout`) everything is in the middle; on the page of before, at the left.
  box.style.cssText = `flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: 10px${acts.closest(".bout") ? "; justify-content: center" : ""}`;
  box.append(asked, yes, no, failed);

  button.addEventListener("click", () => {
    button.replaceWith(box);
    asked.focus();
  });
  no.addEventListener("click", () => {
    failed.textContent = "";
    box.replaceWith(button);
    button.focus();
  });
  yes.addEventListener("click", () => {
    if (yes.disabled) return;
    yes.disabled = no.disabled = true;
    failed.textContent = "";
    if (going) going.hold(yes);
    fetch(location.pathname + "/faite", { method: "POST" })
      .then((r) => (r.ok || r.status === 404 ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((said) => {
        // Gone only by the site's own word for it: any other failure may work at a second touch.
        const gone = said.error === "not_found";
        if (!gone && typeof said.promised !== "boolean") throw new Error("another answer");
        const thanks = line(gone ? words.gone : said.promised ? words.thanks : words.only);
        thanks.setAttribute("role", "status");
        box.replaceWith(thanks);
        thanks.focus();
      })
      .catch(() => {
        yes.disabled = no.disabled = false;
        failed.textContent = words.failed || "";
      })
      .finally(() => { if (going) going.release(yes); });
  });

  const share = document.getElementById("partager");
  if (share) share.after(button);
  else acts.append(button);
})();
