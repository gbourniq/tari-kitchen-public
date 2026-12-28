// The pure pieces of her box and dictation, in plain JavaScript: her page has no build step. No DOM here, so they are tested in Node (test-node/voice.test.ts).

/**
 * One dictation run's words and where they go. A recogniser's results always carry everything heard since it
 * started, so writing `before + heard` on each result would drop whatever she typed while it listened. Instead her
 * text at her last keystroke becomes the new `before`, and the words heard so far are set aside.
 * @typedef {{ before: string, heard: string, skip: string }} Dictation
 */

/** @param {string} before @returns {Dictation} */
export const dictationStart = (before) => ({ before, heard: "", skip: "" });

/**
 * From which version of Safari an iPhone or an iPad gets no « Parler »: 0 — EVERY one (design/decisions.md). The one line to change, should the rule ever be « only from version N »: a version test fails in the worst
 * way — a phone updates itself one night, and « Parler » dies where it had worked.
 */
export const NO_MIC_FROM_VERSION = 0;

/**
 * Whether her page draws « Parler »: the phone's speech service exists AND the device is not an
 * iPhone or an iPad. On those the page's own recognition hears one dictation in an app's life and then nothing: her voice there is the keyboard's own microphone, and the page offers no
 * other. An iPad may say it is a Mac: it is known by its touch screen. Everything else — a computer, an Android
 * phone — is as before. With a version rule (`from` above 0), a user agent that names no version gets no « Parler ».
 * @param {{ service: boolean, userAgent: string, maxTouchPoints: number }} device
 * @param {number} [from]
 */
export function drawsMicrophone(device, from = NO_MIC_FROM_VERSION) {
  if (!device.service) return false;
  const ua = device.userAgent || "";
  const appleTouch = /\b(iPhone|iPad|iPod)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && device.maxTouchPoints > 1);
  if (!appleTouch) return true;
  if (from === 0) return false;
  const version = /\bVersion\/(\d+)/.exec(ua);
  return version ? Number(version[1]) < from : false;
}

/**
 * The field's text for what the recogniser has heard in all: what was there, then the new words.
 * @param {Dictation} d @param {string} heard
 */
export function dictationText(d, heard) {
  d.heard = heard;
  const fresh = (heard.startsWith(d.skip) ? heard.slice(d.skip.length) : heard).trim();
  const b = d.before.trimEnd();
  return b && fresh ? `${b} ${fresh}` : b || fresh;
}

/**
 * She typed (or edited) while it listened: that text stays, and the words heard so far are already in it.
 * @param {Dictation} d @param {string} value
 */
export function dictationTyped(d, value) {
  d.before = value;
  d.skip = d.heard;
}

/** How long after a send the field still refuses the sent words written back by the phone. */
export const REFILL_MS = 30_000;
export const REFILL_WORDS = 3;

/**
 * After a send, the field's new value with the sent words taken off when the phone writes them back: iOS dictation
 * can fire a late `input` that puts the dictated text — and any words said since — back into the cleared field. A
 * single typed character is never a refill, nor an edit of a field that already held those words (a refused message
 * put back), so typing is untouched. `null`: not a refill.
 * @param {string} value @param {string} prev @param {string} sent @param {boolean} typedOneChar
 * @returns {string | null}
 */
export function afterRefill(value, prev, sent, typedOneChar) {
  if (typedOneChar || !sent || prev.trimStart().startsWith(sent)) return null;
  // A short message is spared — « Oui », « Non », « Pour six »: said again it is hers, and losing
  // her words in silence is the worse fault. The guard acts only when the message just sent had three words or more.
  if (sent.trim().split(/\s+/).length < REFILL_WORDS) return null;
  // A refill writes the sent words back at once into a field that did not hold their beginning; a field that already
  // held the start of them is her saying the same words again, growing a word at a time.
  if (prev.trim() && sent.startsWith(prev.trim())) return null;
  const v = value.trimStart();
  return v.startsWith(sent) ? v.slice(sent.length).trimStart() : null;
}

/**
 * She is never refused for length: a text over the limit goes as several messages in a row, cut at a
 * space, in order.
 * @param {string} words @param {number} limit @returns {string[]}
 */
export function partsOf(words, limit) {
  const out = [];
  let rest = words;
  while (rest.length > limit) {
    let at = rest.lastIndexOf(" ", limit);
    if (at < 1) at = limit;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trim();
  }
  out.push(rest);
  return out;
}

/**
 * Whether her thread holds what this page has still to send: the same id, the same words AND the same photos. The id alone
 * is not enough: two pages opened on one draft send under one id, and what the second one added is not there. The thread
 * says how many of a message's photos could not be read, not which. One she has taken out since, on this
 * phone or another, is still one of those the message was sent with: `out` names it.
 * @param {{ id: string, text: string, photos: string[], unreadable: number, out?: string[] }[]} messages
 * @param {{ id: string, text: string }} part @param {string[]} photos the part's own @param {string[]} unreadable those of them that could not be read
 */
export const holds = (messages, part, photos, unreadable) => messages.some((m) => {
  const out = m.out ?? [], there = photos.filter((id) => !out.includes(id));
  return m.id === part.id && m.text === part.text && out.every((id) => photos.includes(id))
    && m.unreadable === there.filter((id) => unreadable.includes(id)).length && m.photos.join() === there.filter((id) => !unreadable.includes(id)).join();
});

/**
 * The characters that show nothing, as the source of a character class — the server's list (src/invisible.ts), which
 * her page is given and uses; this copy, every character as its escape, is held equal to it by test-node.
 */
export const INVISIBLE = String.raw`[\s\p{Cf}\u115F\u1160\u2800\u3164\uFFA0\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`;

/** A text with nothing one can read, by the list given (the server's own, on her page). */
export const blank = (/** @type {string} */ text, /** @type {string} */ list = INVISIBLE) => text.replace(new RegExp(list, "gu"), "") === "";

/** French punctuation never starts or ends a line by itself: when her kitchen DRAWS a line of the
 * chat's or one of the site's own strings, the space after « , the space before » and the space before : ; ! ? is a
 * no-break space (U+00A0). Drawn only — nothing stored changes, nothing sent to the model changes, and her own words
 * are drawn as she gave them. (Kept in this file because it is the page's one module of pure functions under test.)
 */
export function tie(/** @type {string} */ words) {
  return words.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»").replace(/ ([:;!?])/g, "\u00a0$1");
}

/** « 1er janvier », never « 1 janvier »: for a day as `Intl` writes it in French. The server's is src/tie.ts's. */
export function firstDay(/** @type {string} */ written) {
  return written.replace(/^1(?=\s)/, "1er");
}

/** Whether two instants fall on one day of one year in Paris: a card never says today's date as if it were another day. */
export function sameDay(/** @type {string | Date} */ a, /** @type {string | Date} */ b) {
  const [one, other] = [a, b].map((d) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Europe/Paris" }).format(new Date(d)));
  return one === other;
}

/** The welcome's third line follows the device that READS, not the one that opened her section
 * first: a stored line that is one of its two wordings is drawn in the wording for this device. Any other text is
 * drawn as it is stored; the stored row never changes.
 */
export function welcomeFor(/** @type {string} */ stored, /** @type {boolean} */ microphone, /** @type {string} */ withMic, /** @type {string} */ withKeys) {
  return stored === withMic || stored === withKeys ? (microphone ? withMic : withKeys) : stored;
}

/**
 * A string of the site's as it is WRITTEN, from the one her page draws: a row she
 * touches under a thumb down becomes her message, and what is sent and stored must hold no no-break space of `tie`'s.
 * `tie` only ever changes a space into U+00A0, so this is its exact way back.
 */
export function untie(/** @type {string} */ drawn) {
  return drawn.replace(/\u00a0/g, " ");
}

/**
 * (v2.109 (b)) One turn shows one card for a recipe AND A KIND: the last card each turn made, by turn, recipe and
 * kind. A card replaced within its own turn by a later card of the same kind is not drawn; one replaced by a card of
 * another kind — a recipe's card, then a withdrawal card for it — is drawn, folded, as before.
 * @param {{ id: string, kind: string, state: string, recipe: string, turn: string | null }[]} cards
 */
export function lastCardsOfTurn(cards) {
  const last = new Map();
  for (const c of cards) if (c.turn) last.set(c.turn + "|" + c.recipe + "|" + c.kind, c.id);
  return last;
}
/** @param {{ id: string, kind: string, state: string, recipe: string, turn: string | null }} c @param {Map<string, string>} last */
export function hiddenInItsTurn(c, last) {
  return !!c.turn && c.state === "remplacée" && last.get(c.turn + "|" + c.recipe + "|" + c.kind) !== c.id;
}
