// « Tari Studio » (design/decisions.md): a fixed text for her own ChatGPT, the way there, how to take
// the photo. Her session only, never cached; a read that writes nothing; nothing of hers on it; no call to anyone.

import { describe, expect, it } from "vitest";
import SCRIPT from "../src/page/photo.mjs";
import { before, herPage, photoPage, photoText } from "../src/her-page";
import { esc } from "../src/pages";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, rows } from "./helpers";

const HERE = `${ME}belle-photo`;
const everything = async () => JSON.stringify(await Promise.all(["event", "message", "photo", "look", "wish"].map((table) => rows(`SELECT * FROM ${table}`))));

describe("« Tari Studio »", () => {
  it("signed out: the door, and none of its words; any other method, or anything after its address, is not found", async () => {
    const out = await anon("/cuisine/belle-photo");
    expect([out.status, out.headers.get("location")]).toEqual([303, "/porte"]);
    expect(await out.text()).not.toContain(WORDS["belle.title"]);
    await addHerKey();
    expect((await call(HERE, { method: "POST" })).status).toBe(404);
    expect((await call(`${HERE}/more`)).status).toBe(404);
  });

  it("signed in: never cached, says nothing of where she came from, writes nothing", async () => {
    await addHerKey();
    const before = await everything(), res = await call(HERE);
    expect([res.status, res.headers.get("cache-control"), res.headers.get("referrer-policy"), res.headers.get("content-type")]).toEqual([200, "no-store", "no-referrer", "text/html; charset=utf-8"]);
    expect(await res.text()).toContain(`</a><h1>${WORDS["belle.title"]}</h1></div></header>`); // after « Menu »
    expect(await everything()).toBe(before);
  });

  it("the way in is a row of « Menu », what it does under its name (v2.136)", () => {
    expect(herPage()).toContain(`<a id="belle-photo" href="/cuisine/belle-photo">${WORDS["belle.title"]}<small>${WORDS["belle.what"]}</small></a>`);
  });

  it("the text is drawn letter for letter as it is copied: its line breaks real, no « ¶ », no space tied; served in view, the button hidden", () => {
    const page = photoPage();
    expect(page).toContain(`<p class="b-ask" id="demande">${esc(photoText())}</p>`);
    expect(photoText()).not.toMatch(/¶| /);
    expect(photoText().replace(/\n/g, "¶")).toBe(WORDS["belle.ask"]);
    for (const id of ["belle.ask", "belle.notes", "belle.tips"] as const) expect(WORDS[id], id).not.toMatch(/ ¶|¶ |^¶|¶$/);
    expect(page).not.toContain("¶");
    expect(page).toMatch(/<button [^>]*id="copier"[^>]* hidden>/);
    expect([page.match(/<p class="b-note">/g)!.length, page.match(/<details class="b-tips">.*<\/details>/)![0].match(/<li>/g)!.length]).toEqual([2, 6]);
  });

  it("the way out opens outside and carries nothing of hers; it is the page's only address elsewhere, and no photo or form is on the page", () => {
    const page = photoPage();
    expect(page).toContain(`href="https://chatgpt.com/#native" target="_blank" rel="noopener noreferrer"`);
    expect(page.match(/https?:\/\/[^"]+/g)).toEqual(["https://chatgpt.com/#native"]);
    expect(page).not.toMatch(/<img|<form|<input/);
  });

  it("its script is the button's alone: it asks nothing of anyone, keeps nothing, writes first in the touch, and is served to her under a name that changes with it", async () => {
    await addHerKey();
    expect(SCRIPT).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|import\s|await |async /);
    const touch = SCRIPT.split(`addEventListener("click", () => {`)[1]!.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("//"));
    expect(touch[0]).toBe("if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(words).then(copied, refused);");
    const name = /src="(page\/photo-[0-9a-f]+\.mjs)"/.exec(photoPage())![1]!;
    const file = await call(`${ME}${name}`);
    expect([file.status, file.headers.get("content-type"), await file.text()]).toEqual([200, "text/javascript; charset=utf-8", before(SCRIPT)]);
    expect((await anon(`/cuisine/${name}`)).status).toBe(303);
  });
});
