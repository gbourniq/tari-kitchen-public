// Her box above the keyboard (design/decisions.md): what e2e/box-fits.spec.ts runs in Chrome, written as
// functions that need nothing round them, so that another engine is asked the very same (this computer's WebKit, by hand).
// Everything here is made up; no server's data, no model.

/** Before the page's own script: her thread and every answer are ours; the screen is as high as the phone's. */
export function pretend(/** @type {number} */ screenHeight) {
  const at = "2026-12-20T10:00:00.000Z", id = (/** @type {number} */ n) => String(n).padStart(32, "0");
  const message = (/** @type {number} */ n, /** @type {string} */ who, /** @type {string} */ text) => ({ id: id(n), who, text, fixed_id: null, turn: id(900), at, photos: [] });
  const card = {
    id: id(10), kind: "recette", state: "ouverte", recipe: id(510), version: 1, turn: id(902), at, line: "draft", done_at: null, version_at: at, slug: null, gap: null, doubt: null, title: "Tarte inventée", category: "Desserts",
    serves: "4", time: "45 min", ingredients: [{ text: "200 g de farine inventée", unsure: false }], steps: ["Mélanger."], tip: "", story: "", photos: [], ground: "rose",
  };
  const thread = () => ({ now: new Date().toISOString(), messages: [message(1, "elle", "Des mots inventés."), message(2, "chat", "Voici ce que j'ai noté.")], older: false, cards: [card], looks: [], turn: null, todo: [], avis: null, corrects: {}, recalls: {}, wishes: 0 });
  const real = window.fetch;
  window.fetch = (what, how) => {
    const path = new URL(typeof what === "string" ? what : /** @type {any} */ (what).url ?? String(what), location.href).pathname;
    if (!path.startsWith("/cuisine/api/")) return real(what, how);
    if (path.endsWith("/correct")) return new Promise(() => {}); // her touch's own label stands meanwhile
    return Promise.resolve(new Response(JSON.stringify(path.endsWith("/thread") ? thread() : {}), { headers: { "content-type": "application/json" } }));
  };
  /** @type {any} */ (window).__faults = []; // a page that measures itself in a loop is told so by the browser, as a fault
  window.addEventListener("error", (e) => /** @type {any} */ (window).__faults.push(e.message));
  try { localStorage.clear(); } catch (_) { /* none kept */ }
  Object.defineProperty(window.screen, "height", { configurable: true, get: () => screenHeight });
}

/**
 * Every case of the table at one visible height: the letters, the question or none, the photos, the lines of her words.
 * A row says where the lower of the two buttons ends against the visible edge (`past`, over zero: hidden) and what is wrong.
 * @param {{ visible: number, sizes?: string[], photos?: number[], lines?: number[] }} o
 */
export async function table({ visible, sizes = ["normal", "grand", "tres-grand"], photos = [0, 1, 5], lines = [0, 1, 3, 5, 6] }) {
  const $ = (/** @type {string} */ i) => /** @type {any} */ (document.getElementById(i)), text = $("text"), vv = /** @type {any} */ (window.visualViewport);
  const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const rect = (/** @type {Element} */ n) => n.getBoundingClientRect(), shown = (/** @type {any} */ n) => !!n && n.getClientRects().length > 0;
  const keyboard = async (/** @type {number} */ seen) => { Object.defineProperty(vv, "height", { value: seen, configurable: true }); vv.dispatchEvent(new Event("resize")); await drawn(); };
  const type = async (/** @type {string} */ words, caret = words.length) => { text.value = words; text.setSelectionRange(caret, caret); text.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" })); await drawn(); };
  const written = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => "Ligne inventée " + (i + 1)).join("\n");
  const wait = async (/** @type {() => boolean} */ f, /** @type {string} */ what) => { const from = Date.now(); while (!f()) { if (Date.now() - from > 8000) throw new Error("never: " + what); await new Promise((r) => setTimeout(r, 15)); } };
  const tiles = () => [...document.querySelectorAll("#tray .tile")];
  const take = async (/** @type {number} */ n) => {
    while (tiles().length > n) { /** @type {HTMLElement} */ (tiles()[0].querySelector("button")).click(); await drawn(); }
    if (tiles().length < n) {
      const all = new DataTransfer();
      for (let i = tiles().length; i < n; i++) {
        const c = document.createElement("canvas"); c.width = 60; c.height = 45;
        const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d")); g.fillStyle = ["#b5651d", "#7d4f00", "#a13543", "#9c3c10", "#74203f"][i]; g.fillRect(0, 0, 60, 45);
        all.items.add(new File([/** @type {Blob} */ (await new Promise((r) => c.toBlob(r, "image/png")))], "made-up-" + i + ".png", { type: "image/png" }));
      }
      $("photo").files = all.files;
      $("photo").dispatchEvent(new Event("change", { bubbles: true }));
    }
    await wait(() => tiles().length === n && !document.querySelector("#tray .tile.going"), n + " photos");
    await drawn();
  };
  /** Where her caret's line stands in the box: a copy of the field, its words cut at the caret. */
  const caretLine = () => {
    const cs = getComputedStyle(text), line = parseFloat(cs.lineHeight), before = text.value.slice(0, text.selectionEnd).split("\n").length - 1; // (short lines: none is broken)
    const top = rect(text).top + parseFloat(cs.paddingTop) + before * line - text.scrollTop;
    return { top, bottom: top + line };
  };
  const rows = [], screenWidth = innerWidth; // read before a photo is there: what is too wide makes the window itself wider
  await wait(() => document.documentElement.dataset.ready === "1" && !!document.querySelector("#thread li.card"), "her thread");
  for (const question of [false, true]) {
    if (question) { // touched once: it stands for the three sizes
      text.blur(); await keyboard(innerHeight);
      /** @type {HTMLElement} */ ([...document.querySelectorAll("#thread li.card button")].find((b) => b.textContent === "Corriger")).click();
      await wait(() => shown(document.querySelector(".asking")), "the question");
    }
    for (const size of sizes) {
      document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + size;
      text.focus(); await keyboard(visible);
      for (const n of photos) {
        await type(""); await take(n);
        for (const count of lines) {
          await type(written(count));
          const look = (/** @type {string} */ when) => {
            const cs = getComputedStyle(text), field = rect(text), caret = caretLine(), head = rect(/** @type {Element} */ (document.querySelector(".ehead"))), wrong = [];
            const past = Math.round((Math.max(rect($("send")).bottom, rect($("photo-btn")).bottom) - visible) * 10) / 10, high = (field.height - 20) / parseFloat(cs.lineHeight);
            if (past > 0) wrong.push("the buttons");
            if (rect($("menu")).top < 0 || rect($("menu")).bottom > visible) wrong.push("« Menu »");
            if (caret.top < Math.max(field.top, head.bottom) - 1 || caret.bottom > Math.min(field.bottom, visible) + 1) wrong.push("her caret's line");
            if (tiles().some((t) => { const x = rect(/** @type {Element} */ (t.querySelector("button svg") || t.querySelector("button"))); return x.top < head.bottom - 1 || x.bottom > visible || x.right > screenWidth; })) wrong.push("a photo's cross");
            const ask = document.querySelector(".asking");
            if (question && (!shown(ask) || rect(/** @type {Element} */ (ask)).top < head.bottom - 1)) wrong.push("the question");
            if (shown($("speak")) !== (!question && count === 0 && tiles().length < 5)) wrong.push("how to speak " + (shown($("speak")) ? "is there" : "is not there")); // (at five photos a line of the box has its place)
            if (count > 1 && Math.abs(high - Math.round(high)) > 0.06 && Math.abs(field.height - 48) > 0.1) /* one line is 48 px at least, to touch */ wrong.push("a line cut: " + high);
            // Nothing given up for nothing: with fewer than five lines shown of what she wrote, one more would not have fitted.
            const shows = Math.round(high);
            if (shows < Math.min(count, 5) && rect($("box")).bottom + parseFloat(cs.lineHeight) < visible - 0.5) wrong.push("room for a line more");
            rows.push({ visible, size, question, photos: tiles().length, lines: count, when, past, high: Math.round(high * 10) / 10, wrong });
          };
          look("typed");
          if (count === 6) {
            if (visible < innerHeight) { await keyboard(innerHeight); text.setSelectionRange(20, 20); document.execCommand("insertText", false, "x"); await drawn(); await keyboard(visible); look("her caret on the second line, the keyboard opened"); }
            await type(written(6)); await keyboard(innerHeight); await keyboard(visible); look("the keyboard closed, then open");
            if (n === 0) { await take(1); look("a photo added to her words"); await take(0); look("…and removed"); }
          }
        }
      }
      await type(""); await take(0);
    }
  }
  text.blur(); await keyboard(innerHeight);
  return rows;
}

/**
 * What she has added, a box with nothing written: a photo that has arrived (`photo`), or a file that cannot be read, whose
 * sentence is a fault told above her box (`fault`). `said`: what stands above the box once the last is in.
 */
export async function add(/** @type {"photo" | "fault"} */ what) {
  const $ = (/** @type {string} */ i) => /** @type {any} */ (document.getElementById(i)), tiles = () => document.querySelectorAll("#tray .tile").length, had = tiles();
  const wait = async (/** @type {() => boolean} */ f, /** @type {string} */ of) => { const from = Date.now(); while (!f()) { if (Date.now() - from > 8000) throw new Error("never: " + of); await new Promise((r) => setTimeout(r, 15)); } };
  await wait(() => document.documentElement.dataset.ready === "1" && !!document.querySelector("#thread li"), "her thread");
  const c = document.createElement("canvas"); c.width = 60; c.height = 45;
  const all = new DataTransfer(), type = what === "photo" ? "image/png" : "image/jpeg";
  all.items.add(new File([what === "photo" ? /** @type {Blob} */ (await new Promise((r) => c.toBlob(r, type))) : "made-up"], "made-up", { type }));
  $("photo").files = all.files;
  $("photo").dispatchEvent(new Event("change", { bubbles: true }));
  await wait(() => tiles() === had + 1 && !document.querySelector("#tray .tile.going"), "the photo");
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { speak: $("speak").getClientRects().length > 0, said: $("note").hidden ? "" : $("note").textContent };
}

/**
 * A question, a photo and a fault's sentence at once, the keyboard up: what is drawn of the question, at three
 * sizes of letters, the box empty then written in; then with the keyboard gone. `wrong`: what is never hidden, and is.
 */
export async function crowded(/** @type {number} */ visible) {
  const $ = (/** @type {string} */ i) => /** @type {any} */ (document.getElementById(i)), text = $("text"), vv = /** @type {any} */ (window.visualViewport), out = [];
  const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), there = (/** @type {string} */ s) => (document.querySelector(s)?.getClientRects().length || 0) > 0;
  const keyboard = async (/** @type {number} */ seen) => { Object.defineProperty(vv, "height", { value: seen, configurable: true }); vv.dispatchEvent(new Event("resize")); await drawn(); };
  const type = async (/** @type {string} */ words) => { text.value = words; text.setSelectionRange(words.length, words.length); text.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" })); await drawn(); };
  /** @type {HTMLElement} */ ([...document.querySelectorAll("#thread li.card button")].find((b) => b.textContent === "Corriger")).click();
  for (const size of ["normal", "grand", "tres-grand"]) {
    document.body.className = document.body.className.replace(/\bsize-\S+/g, "").trim() + " size-" + size;
    for (const seen of [visible, innerHeight]) {
      if (seen === visible) text.focus(); else text.blur();
      await keyboard(seen);
      for (const words of ["", "M", "Des mots\ninventés"]) {
        await type(words);
        const rect = (/** @type {string} */ s) => /** @type {Element} */ (document.querySelector(s)).getBoundingClientRect(), wrong = [], head = rect(".ehead").bottom, cross = rect("#tray .tile button");
        for (const s of ["#photo-btn", "#send"]) if (rect(s).bottom > seen + 0.5) wrong.push(s + " by " + Math.round(rect(s).bottom - seen));
        if (rect("#note").height === 0 || rect("#note").top < head - 1) wrong.push("the fault");
        if (rect("#menu").top < 0 || rect("#menu").bottom > seen) wrong.push("« Menu »");
        if (cross.top < head - 1 || cross.bottom > seen) wrong.push("the photo's cross");
        if (rect("#text").height < 47.5 || rect("#text").bottom > seen) wrong.push("her line");
        out.push({ size, up: seen === visible, words, label: there(".asking .about"), question: there(".asking-words"), blanks: !$("box").classList.contains("closer"), still: /** @type {any} */ (document.querySelector(".asking")).hidden === false, hint: text.placeholder, wrong });
      }
      await type("");
    }
  }
  return out;
}

/** The keyboard come over long words whose line she writes is out of view, the box keeping its lines: is that line in view? Then scrolled away by her hand, and something else worked out again: is it where she put it? */
export async function caret() {
  const $ = (/** @type {string} */ i) => /** @type {any} */ (document.getElementById(i)), text = $("text"), vv = /** @type {any} */ (window.visualViewport);
  const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const keyboard = async (/** @type {number} */ seen) => { Object.defineProperty(vv, "height", { value: seen, configurable: true }); vv.dispatchEvent(new Event("resize")); await drawn(); };
  text.value = Array.from({ length: 12 }, (_, i) => "Ligne inventée " + (i + 1)).join("\n");
  text.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  await drawn();
  text.focus({ preventScroll: true });
  text.setSelectionRange(20, 20); // on her second line
  await drawn();
  text.scrollTop = text.scrollHeight;
  const tall = text.clientHeight, away = text.scrollTop;
  await keyboard(innerHeight - 200);
  const comes = { same: text.clientHeight === tall, away, at: text.scrollTop, line: parseFloat(getComputedStyle(text).lineHeight), pad: parseFloat(getComputedStyle(text).paddingTop) };
  text.scrollTop = text.scrollHeight;
  const put = text.scrollTop;
  await keyboard(innerHeight - 210);
  return { ...comes, put, after: text.scrollTop };
}

/** How to speak, with the keyboard up (`visible`) and down: there at first and with a photo alone, gone at the first word, back when the box is empty; and nothing under it moves. */
export async function speaking(/** @type {number} */ visible) {
  const $ = (/** @type {string} */ i) => /** @type {any} */ (document.getElementById(i)), text = $("text"), vv = /** @type {any} */ (window.visualViewport), out = [];
  const drawn = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const type = async (/** @type {string} */ words) => { text.value = words; text.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: words.slice(-1) || null })); await drawn(); };
  const places = () => [text, $("photo-btn"), $("send")].flatMap((n) => { const r = n.getBoundingClientRect(); return [r.top, r.bottom, r.left]; });
  // The empty box's own hint is a fixed 20 px: in the larger letters its line is up to 2 px taller than hers; nothing else may move.
  const still = (/** @type {number[]} */ was) => places().every((n, i) => Math.abs(n - was[i]) <= (i === 0 ? 2.5 : 0.5));
  const there = () => $("speak").getClientRects().length > 0;
  while (document.documentElement.dataset.ready !== "1" || !document.querySelector("#thread li")) await new Promise((r) => setTimeout(r, 15));
  for (const seen of [innerHeight, visible]) {
    if (seen !== innerHeight) text.focus(); else text.blur();
    Object.defineProperty(vv, "height", { value: seen, configurable: true }); vv.dispatchEvent(new Event("resize")); await drawn();
    const at = places(), first = there();
    await type(" "); const blank = there();
    await type("M"); const word = there(), stays = still(at);
    await type(""); out.push({ seen, first, blank, word, stays, back: there(), again: still(at) });
  }
  text.blur();
  return out;
}
