// When another home may be offered (app/src/look/offer.ts; design/decisions.md). A file of its own: its database begins empty.

import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { newId } from "../src/ids";
import { offerForTests } from "../src/look/offer";
import { ME, addHerKey, call, rows } from "./helpers";

offerForTests("accueil");
beforeAll(addHerKey);

const cards = async () => (await (await call(`${ME}api/thread?micro=0`)).json<{ looks: { offer?: true }[] }>()).looks.length;
const said = (daysAgo: number) => env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', 'Made-up words.', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?))").bind(newId(), `-${daysAgo} days`).run();
async function dish(state: string, kind: string) {
  const [id, photo] = [newId(), newId()];
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "Made-up dish", photos: [{ id: photo, kind }, "not a photo"] })),
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, ?2, 1, 1, 1)").bind(id, state),
  ]);
}

it("four dishes on her site, but she wrote nothing yet, or only days ago: no offer; eight days after her first message: one", async () => {
  await dish("publiée", "recette papier");
  await dish("retirée", "plat");
  for (let n = 0; n < 3; n++) await dish("publiée", "plat");
  expect(await cards()).toBe(0);
  await said(6);
  expect(await cards()).toBe(0);
  await said(8);
  expect(await cards()).toBe(0); // three dishes on her site: a paper page and a recipe taken off do not count
  await dish("publiée", "plat");
  expect(await cards()).toBe(1);
  expect(await rows("SELECT home FROM look")).toEqual([{ home: "accueil" }]);
});
