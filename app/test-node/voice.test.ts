// And the
// length split. Every word is made up.

import assert from "node:assert/strict";
import { test } from "node:test";
import { INVISIBLE as SERVERS } from "../src/invisible.ts";
import { INVISIBLE, REFILL_MS, afterRefill, blank, dictationStart, dictationText, NO_MIC_FROM_VERSION, dictationTyped, drawsMicrophone, holds, partsOf } from "../src/page/voice.mjs";

test("dictation: what the recogniser heard is added to what the field held, with one space", () => {
  const d = dictationStart("made-up typed words");
  assert.equal(dictationText(d, "then spoken"), "made-up typed words then spoken");
  assert.equal(dictationText(d, "then spoken ones"), "made-up typed words then spoken ones"); // a result carries all heard so far
  assert.equal(dictationText(dictationStart(""), " spoken alone "), "spoken alone");
  assert.equal(dictationText(dictationStart("typed  "), ""), "typed");
});

test("dictation: words she types while it listens are kept, and the words already heard are not written twice", () => {
  const d = dictationStart("");
  assert.equal(dictationText(d, "first words"), "first words");
  // She edits the field while it still listens: her text is the new start, what was heard is already in it.
  dictationTyped(d, "first words, corrected by hand");
  assert.equal(dictationText(d, "first words and more"), "first words, corrected by hand and more");
  // She empties the field: only what comes after is written.
  dictationTyped(d, "");
  assert.equal(dictationText(d, "first words and more then this"), "then this");
});

test("a late refill after a send takes the sent words off, and what she said since stays", () => {
  assert.equal(REFILL_MS, 30_000);
  assert.equal(afterRefill("made-up sent words", "", "made-up sent words", false), "");
  assert.equal(afterRefill("made-up sent words and a few more", "", "made-up sent words", false), "and a few more");
  assert.equal(afterRefill("  made-up sent words next", "", "made-up sent words", false), "next");
});

test("typing is never taken for a refill: one typed character, other words, or a field that already held the sent words", () => {
  assert.equal(afterRefill("m", "", "made-up sent words", true), null);
  assert.equal(afterRefill("something else", "", "made-up sent words", false), null);
  assert.equal(afterRefill("made-up sent words, edited", "made-up sent words", "made-up sent words", false), null); // a refused message put back
  assert.equal(afterRefill("anything", "", "", false), null);
  // The same words said again, growing a word at a time, are a new message of hers (the review of 5a–5c).
  assert.equal(afterRefill("made-up sent words", "made-up sent", "made-up sent words", false), null);
  assert.equal(afterRefill("made-up sent words and more", "made-up", "made-up sent words", false), null);
});

test("a long text is cut at a space, in order, each part within the limit; a short one is one part", () => {
  assert.deepEqual(partsOf("made-up short", 20), ["made-up short"]);
  const long = Array.from({ length: 50 }, (_, i) => `mot${i}`).join(" ");
  const parts = partsOf(long, 40);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 40 && p === p.trim()));
  assert.equal(parts.join(" "), long);
  assert.deepEqual(partsOf("x".repeat(25), 10), ["x".repeat(10), "x".repeat(10), "x".repeat(5)]); // no space to cut at
});

test("blank: spaces, line ends and characters that show nothing are nothing to send", () => {
  for (const nothing of ["", "  \n\t", "​﻿", "­⠀ㅤ️"]) assert.equal(blank(nothing), true);
  assert.equal(blank(" a "), false);
});

test("the page's list of the characters that show nothing is the server's, to the letter — every character as its escape (v2.63)", () => {
  assert.equal(INVISIBLE, SERVERS);
  assert.match(INVISIBLE, /^[\x20-\x7e]+$/); // nothing invisible is written as itself
  // The range the page's list once lacked: a variation selector of the second block.
  assert.equal(blank("\u{E0100}\u{E01EF}\uFE0F\u200B \n"), true);
  assert.equal(blank("\u{E0100}a"), false);
  assert.equal(blank("made-up", SERVERS), false);
});

test("« Parler » is drawn where the speech service exists and the device is not an iPhone or an iPad (v2.98): four devices, and no service", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1";
  const ipad = "Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Safari/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
  // An iPhone, and an iPad that says it is an iPad: never drawn.
  assert.equal(drawsMicrophone({ service: true, userAgent: iphone, maxTouchPoints: 5 }), false);
  assert.equal(drawsMicrophone({ service: true, userAgent: ipad, maxTouchPoints: 5 }), false);
  // An iPad that presents itself as a Mac is known by its touch screen; a real Mac has none.
  assert.equal(drawsMicrophone({ service: true, userAgent: mac, maxTouchPoints: 5 }), false);
  assert.equal(drawsMicrophone({ service: true, userAgent: mac, maxTouchPoints: 0 }), true);
  // Everything else is as before: an Android phone draws it; no service, nothing drawn anywhere.
  assert.equal(drawsMicrophone({ service: true, userAgent: android, maxTouchPoints: 5 }), true);
  for (const userAgent of [iphone, ipad, mac, android]) assert.equal(drawsMicrophone({ service: false, userAgent, maxTouchPoints: 0 }), false);  // The rule as ruled: every iPhone and iPad, whatever its version.
  assert.equal(NO_MIC_FROM_VERSION, 0);
  for (const version of ["16.6", "18.7", "26.6", "27.2", "31.0"]) assert.equal(drawsMicrophone({ service: true, userAgent: iphone.replace("Version/18.7", `Version/${version}`), maxTouchPoints: 5 }), false, version);
});

test("the one line kept for later — « only from version N »: older iPhones draw it, N and later do not, and a user agent that names no version gets none", () => {
  const at = (version: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${version}Mobile/15E148 Safari/604.1`;
  assert.equal(drawsMicrophone({ service: true, userAgent: at("Version/26.6 "), maxTouchPoints: 5 }, 27), true);
  assert.equal(drawsMicrophone({ service: true, userAgent: at("Version/27.0 "), maxTouchPoints: 5 }, 27), false);
  assert.equal(drawsMicrophone({ service: true, userAgent: at("Version/27.2 "), maxTouchPoints: 5 }, 27), false); // a real phone, from the icon
  assert.equal(drawsMicrophone({ service: true, userAgent: at(""), maxTouchPoints: 5 }, 27), false); // no version named: no « Parler »
  assert.equal(drawsMicrophone({ service: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0.0.0 Mobile Safari/537.36", maxTouchPoints: 5 }, 27), true);
});

test("tie (v2.105, K17): the space after « , before » and before : ; ! ? becomes a no-break space; nothing else moves", async () => {
  const { tie } = await import("../src/page/voice.mjs");
  const NB = "\u00a0";
  assert.equal(tie("Touche « Publier » sur sa carte."), `Touche «${NB}Publier${NB}» sur sa carte.`);
  assert.equal(tie("C'est bon ? Oui : pour six ; bravo !"), `C'est bon${NB}? Oui${NB}: pour six${NB}; bravo${NB}!`);
  assert.equal(tie("Rien à lier ici, 12:30, a-t-il dit."), "Rien à lier ici, 12:30, a-t-il dit.");
  assert.equal(tie(tie("« Oui » ?")), tie("« Oui » ?")); // tied once or twice: the same
  assert.equal(tie("« Oui » ?").replace(/\u00a0/g, " "), "« Oui » ?"); // read with a plain space, it is the text as stored
});

test("welcomeFor (v2.106, row 13): the welcome's third line follows the device that reads, both ways; any other text is as stored", async () => {
  const { welcomeFor } = await import("../src/page/voice.mjs");
  const [mic, keys] = ["Made-up: touch « Parler ».", "Made-up: touch the keyboard's."];
  for (const stored of [mic, keys]) {
    assert.equal(welcomeFor(stored, true, mic, keys), mic);
    assert.equal(welcomeFor(stored, false, mic, keys), keys);
  }
  assert.equal(welcomeFor("Made-up older wording.", false, mic, keys), "Made-up older wording.");
});

test("a short message said again is hers (v2.106, row 10): the guard acts from three words on", () => {
  for (const [sent, value] of [["Oui", "Oui"], ["Non", "Non"], ["Pour six", "Pour six"], ["Oui", "Oui, et ajoute du sel"]] as const) {
    assert.equal(afterRefill(value, "", sent, false), null, `${sent} → ${value}`);
  }
  const twelve = "one two three four five six seven eight nine ten eleven twelve";
  assert.equal(afterRefill(twelve, "", twelve, false), "");
  assert.equal(afterRefill("made up words", "", "made up words", false), ""); // three words: the guard acts
  // What she has since typed or said differs before the copy ends: left whole.
  assert.equal(afterRefill("one two three four FIVE six", "", twelve, false), null);
});

test("tie on the server's side (v2.106) is the page's own, over every string of the site; the stored strings keep their plain spaces", async () => {
  const page = (await import("../src/page/voice.mjs")).tie, server = (await import("../src/tie.ts")).tie;
  const { WORDS, WELCOME_WITH_MIC } = await import("../src/words.ts");
  const all = [...Object.values(WORDS) as string[], WELCOME_WITH_MIC, "« Oui » ? Non ; si : voilà !", "12:30, a-t-il dit"];
  assert.ok(all.length > 100);
  for (const words of all) assert.equal(server(words), page(words), words);
  for (const id of ["wishes.empty", "wishes.undone"] as const) {
    assert.ok(!WORDS[id].includes("\u00a0") && server(WORDS[id]).includes("\u00a0:"), id);
  }
});

test("untie: what a touched row sends as her message holds no no-break space, and is the string as written — for every string of the site", async () => {
  const { tie, untie } = await import("../src/page/voice.mjs");
  const { WORDS } = await import("../src/words.ts");
  for (const words of [...Object.values(WORDS) as string[], "Made-up row : with « marks » ?"]) {
    assert.equal(untie(tie(words)), words);
    assert.ok(!untie(tie(words)).includes("\u00a0"));
  }
  assert.ok(tie("Made-up row : with « marks » ?").includes("\u00a0"));
});

test("one card a turn, by recipe and kind (v2.109 (b)): replaced in its own turn by the same kind, hidden; by another kind, or by a later turn, drawn", async () => {
  const { lastCardsOfTurn, hiddenInItsTurn } = await import("../src/page/voice.mjs");
  const card = (id: string, turn: string | null, kind: string, state: string, recipe = "r1") => ({ id, turn, kind, state, recipe });
  const cards = [
    card("a", "t1", "recette", "remplacée"), card("b", "t1", "recette", "remplacée"), card("c", "t1", "retrait", "ouverte"), // two saves, then a withdrawal card, one turn
    card("d", "t2", "recette", "remplacée"), card("e", "t3", "recette", "ouverte"), // replaced by a later turn
    card("f", "t3", "recette", "remplacée", "r2"), card("g", "t3", "recette", "ouverte", "r2"), // another recipe, the same turn
    card("h", null, "recette", "remplacée"), // made by a tap, no turn
  ];
  const last = lastCardsOfTurn(cards);
  assert.deepEqual(cards.filter((c) => hiddenInItsTurn(c, last)).map((c) => c.id), ["a", "f"]);
});

test("one day of one year in Paris: midnight is Paris's, and the same date a year before is another day", async () => {
  const { sameDay } = await import("../src/page/voice.mjs");
  assert.equal(sameDay("2026-12-25T09:35:00Z", "2026-12-25T09:38:00Z"), true);
  assert.equal(sameDay("2026-12-24T23:30:00Z", new Date("2026-12-25T21:00:00Z")), true); // half past midnight in Paris: already the 25th
  assert.equal(sameDay("2026-12-25T22:59:00Z", "2026-12-25T23:01:00Z"), false); // midnight in Paris stands between
  assert.equal(sameDay("2025-12-25T12:00:00Z", "2026-12-25T12:00:00Z"), false);
});

test("the first of a month is « 1er » (v2.159), long, short and with its year, on both sides; no other day is touched", async () => {
  const page = (await import("../src/page/voice.mjs")).firstDay, server = (await import("../src/tie.ts")).firstDay;
  const written = (iso: string, as: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", timeZone: "Europe/Paris", ...as }).format(new Date(iso));
  const long = { month: "long" } as const;
  for (const first of [server, page]) {
    assert.equal(first(written("2027-01-01T12:00:00Z", long)), "1er janvier");
    assert.equal(first(written("2027-02-01T12:00:00Z", long)), "1er février");
    assert.equal(first(written("2027-01-01T12:00:00Z", { month: "short" })), "1er janv.");
    assert.equal(first(written("2027-01-01T12:00:00Z", { month: "long", year: "numeric" })), "1er janvier 2027");
    for (const [iso, day] of [["2027-01-02", "2 janvier"], ["2027-01-11", "11 janvier"], ["2027-01-21", "21 janvier"], ["2027-01-31", "31 janvier"]] as const) {
      assert.equal(first(written(`${iso}T12:00:00Z`, long)), day);
    }
  }
});

test("what her page has still to send is in her thread only by its id, its words AND its photos: what another page sent under that id is not hers sent", () => {
  const thread = [{ id: "a", text: "made-up first words", photos: ["p"], unreadable: 1 }, { id: "b", text: "", photos: ["p", "q"], unreadable: 0 }];
  assert.equal(holds(thread, { id: "a", text: "made-up first words" }, ["p", "x"], ["x"]), true);
  assert.equal(holds(thread, { id: "a", text: "made-up second words" }, ["p", "x"], ["x"]), false);
  assert.equal(holds(thread, { id: "c", text: "made-up first words" }, ["p", "x"], ["x"]), false);
  assert.equal(holds(thread, { id: "a", text: "made-up first words" }, ["p"], []), false);
  assert.equal(holds(thread, { id: "a", text: "made-up first words" }, ["p", "x", "y"], ["x"]), false);
  assert.equal(holds(thread, { id: "b", text: "" }, ["p", "q"], []), true); // photos alone
  assert.equal(holds(thread, { id: "b", text: "" }, ["p", "q", "r"], []), false);
});

test("a photo taken out of her thread since (v2.201): the message that held it is still there, never sent a second time; one that never held it is not hers sent", () => {
  const thread = [{ id: "a", text: "made-up words", photos: ["q"], unreadable: 0, out: ["p", "x"] }];
  assert.equal(holds(thread, { id: "a", text: "made-up words" }, ["p", "q", "x"], ["x"]), true); // one redrawn and one original, both out
  assert.equal(holds(thread, { id: "a", text: "made-up words" }, ["q"], []), false); // the thread's holds photos this one does not
  assert.equal(holds(thread, { id: "a", text: "made-up words" }, ["p", "q", "x", "r"], ["x"]), false);
  assert.equal(holds([{ id: "b", text: "", photos: [], unreadable: 0, out: ["p"] }], { id: "b", text: "" }, ["p"], []), true); // its only photo
});
