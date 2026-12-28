// « Menu » opened from the site, on her signed-in phone (design/decisions.md): the panel of her chat,
// by comptoir.css's own rules; and an address of hers that leads nowhere. Every recipe is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import RAW from "../src/comptoir.css";
import { newId } from "../src/ids";
import { COOKIE, ME, addHerKey, anon, call, classicHome, siteHome, undressed } from "./helpers";

beforeAll(addHerKey);

const dress = (page: string) => /<style id="menu-dress">(.*?)<\/style>/s.exec(page)?.[1] ?? null;
const home = async (e: Env = env) => (await anon("/", { headers: { cookie: COOKIE } }, e)).text();

describe("« Menu » opened from the site", () => {
  it("in the living home, the site's page holds every rule comptoir.css gives the panel, and none that reaches the bar", async () => {
    const css = dress(await home())!;
    const rules = [...RAW.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^\.comptoir (\.(?:panel|rows-menu)[^{]*)\{([^}]*)\}/gm)];
    expect(rules.length).toBeGreaterThanOrEqual(12);
    for (const [, selector, body] of rules) {
      const first = selector!.split(":is(")[0]!.trim();
      expect(css, selector).toContain(first);
      const told = body!.replace(/font-size: (\d+)px/g, "font-size: calc($1px * var(--type, 0.95))").trim();
      expect(css, selector).toContain(told);
    }
    for (const said of [".panel-top h2", "font-weight: 900", ".panel-top button", "border: 2px solid var(--encre)", ".wait-n", "#b5331f", "--bg: #fff5e3"]) expect(css).toContain(said);
    // The rows' height follows the screen's, on the site's pages as in her chat: the clamp arrives whole.
    for (const said of ["min-height: clamp(56px, 8dvh, 70px);", "top: calc(clamp(56px, 8dvh, 70px) / 2 - 13px);"]) expect(css).toContain(said);
    expect(css).not.toMatch(/\.hbar|\.find-acts|\.btn|\.comptoir|@media/);
    for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) expect(selector).toMatch(/^\s*:root \.(panel|rows-menu)/);
  });

  it("a colour she kept is the panel's too: none of the dress's own", async () => {
    const id = newId();
    await env.DB.prepare("INSERT INTO look (id, theme, proposed_by) VALUES (?, 'sauge', 'lui')").bind(id).run();
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', json_object('look', ?))").bind(id).run();
    const css = dress(await home())!;
    expect(css).not.toContain("--bg: #fff5e3");
    expect(css).toContain("--pres: var(--paper)");
    await siteHome();
  });

  it("not in the home before, not with the dress off; and a visitor receives not one byte of it", async () => {
    expect(dress(await home(undressed()))).toBeNull();
    const visitor = async (e: Env) => (await anon("/", {}, e)).text();
    expect(await visitor(env)).toBe(await visitor(undressed()));
    expect(await visitor(env)).not.toContain("menu-dress");
    await classicHome();
    expect(dress(await home())).toBeNull();
    await siteHome();
  });
});

describe("an address of hers that leads nowhere", () => {
  it("a page gets the site's own « not found » page; an api, a photo, a film and a file keep what they answered; a signed-out phone is as before", async () => {
    for (const path of [`${ME}made-up`, `${ME}made-up/deeper`, `${ME}videos`, `${ME}exemples/made-up`]) {
      const res = await call(path), page = await res.text();
      expect([res.status, res.headers.get("cache-control")], path).toEqual([404, "no-store"]);
      expect(page, path).toBe(await (await anon("/made-up-nowhere")).text());
    }
    const api = await call(`${ME}api/made-up`);
    expect([api.status, await api.text()]).toEqual([404, '{"error":"not_found"}']);
    for (const path of [`${ME}photo/made-up`, `${ME}video/made-up.mp4`, `${ME}page/made-up.css`]) {
      const res = await call(path);
      expect([res.status, (await res.text()).includes("<style>body{font:18px/1.5")], path).toEqual([404, true]);
    }
    expect((await anon(`${ME}made-up`)).status).toBe(303);
  });
});
