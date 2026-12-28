// The site's own picture, served, and in the links that have no other (design/decisions.md:
// src/link-preview.ts), with a made-up one in its place, for the true one may not be there yet.

import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { SITE_PICTURE } from "../src/site-picture";
import { ORIGIN, anon } from "./helpers";

const image = (page: string) => /<meta property="og:image" content="([^"]+)">/.exec(page)?.[1];
const recipe = (slug: string, photos: object[]) => env.DB.batch([
  env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version, published_version, slug) VALUES (?1, 'publiée', 1, 1, 1, ?1)").bind(slug),
  env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'made up')").bind(slug, JSON.stringify({ title: "Made-up", category: "Plats", photos })),
]);
beforeAll(async () => {
  SITE_PICTURE.jpeg = btoa("made-up wide picture");
  await env.DB.prepare("INSERT INTO photo (id, sha256, bytes, type, width, height, original) VALUES (?, ?, 1, 'image/jpeg', 900, 1200, 0)").bind("a".repeat(32), "b".repeat(64)).run();
  await recipe("made-up-paper", [{ id: "a".repeat(32), kind: "recette papier" }]);
});

it("the home's link and that of a recipe with a page of paper alone show it, at a public address that is not hers, stamped, whole and kept for good", async () => {
  const home = await (await anon("/")).text(), address = image(home)!;
  expect(address).toMatch(new RegExp(`^${ORIGIN}/partage-[0-9a-f]+\\.jpg$`));
  expect(home).toContain('<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Tari Kitchen"><meta name="twitter:card" content="summary_large_image">');
  expect(image(await (await anon("/recette/made-up-paper")).text())).toBe(address);
  const file = await anon(new URL(address).pathname);
  expect([file.status, file.headers.get("content-type"), file.headers.get("cache-control")]).toEqual([200, "image/jpeg", "public, max-age=31536000, immutable"]);
  expect(await file.text()).toBe("made-up wide picture");
});

it("the two readers robots.txt names may ask for it; a page nobody is to share has none; another stamp is not found", async () => {
  const path = new URL(image(await (await anon("/")).text())!).pathname, robots = await (await anon("/robots.txt")).text();
  for (const name of ["facebookexternalhit", "WhatsApp"]) {
    const closed = robots.split("\n\n").find((g) => g.startsWith(`User-agent: ${name}\n`))!.split("\n").slice(1).map((l) => l.replace("Disallow: ", ""));
    expect(closed.some((start) => path.startsWith(start)), name).toBe(false);
  }
  for (const other of ["/made-up-nowhere", "/porte"]) expect(image(await (await anon(other)).text()), other).toBeUndefined();
  expect((await anon("/partage-0.jpg")).status).toBe(404);
});
