// The Home Screen icon's plumbing and the mascot's places (design/look.md, « The one look pass — ruled whole », row 8):
// each icon address answers with an opaque image of its size; the test copy's manifest and title say « Tari Test »,
// live's « Tari Kitchen »; each mascot place with its picture present, then absent → the same page but for the picture.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { missingPage } from "../src/readers";
import { herPage } from "../src/her-page";
import { ICONS, MASCOTS, MASCOT_PLACES, mascotPath, type MascotPlace } from "../src/install";
import { newId } from "../src/ids";
import { ME, addHerKey, classicHome, anon, post, publish, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";

const as = (copy: "live" | "test") => ({ ...env, TARI_ENV: copy }) as Env;
/** A made-up picture: the bytes are never looked at by the page, only named. */
const MADE_UP = btoa("made-up picture bytes");

describe("the icons", () => {
  it("each address answers with a PNG of its own size, opaque but for the tab's — no alpha in its format — and the .ico holds one of that size among its own", async () => {
    for (const [path, size] of Object.entries(ICONS)) {
      const res = await anon(path);
      expect(res.status, path).toBe(200);
      const all = new Uint8Array(await res.arrayBuffer());
      const ico = path.endsWith(".ico");
      expect(res.headers.get("content-type")).toBe(ico ? "image/x-icon" : "image/png");
      const list = new DataView(all.buffer);
      if (ico) expect([...all.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
      // An .ico's list: sixteen bytes a picture, its size first, where it starts last.
      const entry = ico ? Array.from({ length: list.getUint16(4, true) }, (_, i) => 6 + i * 16).find((at) => all[at] === size)! : 0;
      const png = ico ? all.subarray(list.getUint32(entry + 12, true)) : all;
      expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const head = new DataView(png.buffer, png.byteOffset + 16, 10);
      expect([head.getUint32(0), head.getUint32(4), head.getUint8(8)], path).toEqual([size, size, 8]);
      expect(path.includes("favicon") ? [2, 6] : [2], path).toContain(head.getUint8(9)); // RGB: opaque; a tab's may be RGBA (test-node/kit-icons.test.ts says which)
    }
  });
});

describe("the name under the icon", () => {
  it("the test copy says « Tari Test », live « Tari Kitchen »: in the manifest and in each page's head", async () => {
    for (const [copy, name] of [["test", "Tari Test"], ["live", "Tari Kitchen"]] as const) {
      const res = await anon("/manifest.webmanifest", {}, as(copy));
      expect(res.headers.get("content-type")).toContain("application/manifest+json");
      expect(await res.json()).toEqual({
        name, short_name: name, lang: "fr", start_url: "/", scope: "/", display: "standalone", background_color: "#f9ae3d", theme_color: "#f9ae3d",
        icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
      });
      for (const path of ["/", "/porte", "/recette/nothing-there"]) {
        const page = await (await anon(path, {}, as(copy))).text();
        expect(page, path).toContain(`<meta name="apple-mobile-web-app-title" content="${name}">`);
        expect(page).toContain(`<link rel="apple-touch-icon" href="/apple-touch-icon.png">`);
        expect(page).toContain(`<link rel="manifest" href="/manifest.webmanifest">`);
        expect(page).not.toContain("<!--icons-->");
      }
    }
    expect(herPage()).toContain("<!--icons-->"); // her section's head takes the same lines, filled by the router
  });

  it("no service worker is served", async () => {
    expect((await anon("/sw.js")).status).toBe(404);
  });
});

describe("a mascot is a guest", () => {
  const kit = { ...MASCOTS };
  const none = () => { for (const place of Object.keys(MASCOTS)) delete MASCOTS[place as MascotPlace]; };
  afterEach(() => { none(); Object.assign(MASCOTS, kit); });

  it("each of the four places has its picture: a transparent PNG at three times the size it is drawn at there, an iPhone's own; the empty plate serves two (v2.110)", async () => {
    const seen: Record<string, string> = {};
    for (const [place, size] of Object.entries(MASCOT_PLACES)) {
      const file = await anon(mascotPath(place as MascotPlace));
      expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")], place).toEqual([200, "image/png", "public, max-age=31536000, immutable"]);
      const png = new Uint8Array(await file.arrayBuffer()), head = new DataView(png.buffer, 16, 10);
      expect([head.getUint32(0), head.getUint32(4), head.getUint8(8), head.getUint8(9)], place).toEqual([size * 3, size * 3, 8, 6]); // RGBA
      seen[place] = MASCOTS[place as MascotPlace]!;
    }
    expect(seen.gone).toBe(seen["home-empty"]);
    expect(new Set(Object.values(seen)).size).toBe(3);
  });

  it("with no picture nothing is drawn and no address answers; with one, the same page but for the picture", async () => {
    const addresses = Object.keys(MASCOT_PLACES).map((place) => mascotPath(place as MascotPlace));
    none();
    for (const address of addresses) expect((await anon(address)).status, address).toBe(404);
    const gone = async () => missingPage(true); // a recipe that was once there (readers.test.ts asks it by its address)
    const without = await gone();
    expect(without).not.toMatch(/<img|\/mascot\//);
    MASCOTS.gone = MADE_UP;
    const withIt = await gone();
    const picture = /<img class="mascot mascot-gone" src="\/mascot\/gone-[0-9a-f]+\.png" alt="" aria-hidden="true" width="120" height="120">/;
    expect(withIt).toMatch(picture);
    expect(withIt.replace(picture, "")).toBe(without);
    // Right above the line; an address that never was has its title, its line and the way back, and no mascot.
    expect(withIt).toMatch(/<main class="page nothing"><img class="mascot mascot-gone"[^>]*><p class="group emptyline">/);
    expect(await (await anon("/recette/nothing-there")).text()).not.toContain("class=\"mascot");
    const address = mascotPath("gone"), file = await anon(address);
    expect(withIt).toContain(`src="${address}"`);
    expect([file.status, file.headers.get("content-type"), await file.text()]).toEqual([200, "image/png", "made-up picture bytes"]);
    // Kept for good by a phone, so another picture has another address, and the first is then nowhere; no other place is ever served.
    expect(addresses).not.toContain(address);
    for (const other of [...addresses, "/mascot/gone.png", address.replace("gone", "elsewhere"), "/mascot/constructor.png"]) expect((await anon(other)).status, other).toBe(404);
  });

  it("no more than one on a page of the readers', in the home before this one, and none on a recipe's page, an address that never was, the code screen or a home with recipes", async () => {
    await classicHome();
    const count = async (path: string) => ((await (await anon(path)).text()).match(/class="mascot/g) ?? []).length;
    expect([await count("/recette/nothing-there"), await count("/"), await count("/porte")]).toEqual([0, 1, 0]); // here the home has no recipe yet
    await addHerKey();
    const stub = stubModel([
      { body: message([saveDraft("toolu_m", { title: "Made-up soup", category: "Soupes", ingredients: [{ text: "1 made-up leek", unsure: false }], steps: ["Made-up step."] })], "tool_use") },
      { body: message([text("Made up.")]) },
    ]);
    await post(`${ME}api/message`, { id: newId(), text: "made-up words", photo_ids: [] });
    await turns().idle();
    const id = toolResult(stub.sent[1]!).value.id as string;
    await publish(id);
    expect((await anon(`/recette/${id}`)).status).toBe(200);
    expect([await count("/"), await count(`/recette/${id}`)]).toEqual([0, 0]);
  });

  it("her page is told which of its two places have a picture", () => {
    expect(herPage()).toMatch(/"mascots":\{"welcome":"\/mascot\/welcome-[0-9a-f]+\.png","published":"\/mascot\/published-[0-9a-f]+\.png"\}/);
    none();
    expect(herPage()).toContain(`"mascots":{"welcome":"","published":""}`);
    MASCOTS.welcome = MADE_UP;
    expect(herPage()).toContain(`"mascots":{"welcome":"${mascotPath("welcome")}","published":""}`);
  });
});
