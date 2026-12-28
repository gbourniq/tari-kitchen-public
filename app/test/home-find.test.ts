// The search on the readers' home, as the site serves it (design/decisions.md, v2.160 B): not a letter
// under four published recipes; from four, the box, and on each row the ingredients of the published version only.
// Every recipe and word here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { AS_BUILT } from "../src/dress";
import { homePage } from "../src/readers";
import { HOME_FIND_FROM } from "../src/home-find";
import { newId } from "../src/ids";
import { readBody, type Published } from "../src/recipes";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, post, publish, toolResult, turns } from "./helpers";
import { message, saveDraft, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

const made = (n: number) => ({ id: `made-up-${n}`, slug: `made-up-${n}`, photos: [],
  body: { ...readBody({}), title: `Made-up dish ${n}`, category: "Plats", ingredients: [{ text: `made-up <b>${n}</b>`, unsure: false }] } }) as unknown as Published;
const home = (n: number) => homePage(Array.from({ length: n }, (_, i) => made(i)), { signedIn: false }, AS_BUILT);

describe("from four published recipes", () => {
  it("three: no box, no script, no ingredient in the page", () => {
    const page = home(HOME_FIND_FROM - 1);
    expect(HOME_FIND_FROM).toBe(4);
    for (const absent of ["hfind", "data-ing", WORDS["fam.find.hint"], "function found"]) expect(page).not.toContain(absent);
  });

  it("four: the box under the title, hidden until its script runs; what is carried is drawn as text", () => {
    const page = home(HOME_FIND_FROM);
    expect(page.indexOf(`id="hfind"`)).toBeGreaterThan(page.indexOf(`id="titre"`));
    expect(page).toContain(`<div class="hfind" id="hfind" role="search" hidden`);
    expect(page).toContain(`placeholder="${WORDS["fam.find.hint"]}"`);
    expect(page).toContain(`data-ing="made-up &lt;b&gt;3&lt;/b&gt;"`);
    // The spaces inside « » never part; one line for a screen reader, in the box's own block, and no other.
    expect(page).toContain(`data-near="Plutôt «\u00a0{mot}\u00a0»\u00a0?"`);
    expect(page.slice(page.indexOf(`id="hfind"`), page.indexOf(`id="hfind-out"`))).toContain(`<p class="unseen" id="hfind-aloud" role="status"></p></div>`);
    expect(page.slice(page.indexOf(`id="hfind"`), page.indexOf("<script>(function"))).not.toMatch(/role="status"[^]*role="status"/);
    const script = page.slice(page.indexOf("function unaccented"), page.indexOf("start();"));
    expect(script).not.toMatch(/^export /m);
    expect(script).toContain("function found(");
  });
});

async function recipe(input: Record<string, unknown>) {
  const messageId = newId();
  const stub = stubModel([{ body: message([saveDraft("toolu_h", input)], "tool_use") }, { body: message([text("Made up.")]) }]);
  await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [] });
  await turns().idle();
  return toolResult(stub.sent[1]!).value.id as string;
}
const line = (t: string) => [{ text: t, unsure: false }];

describe("the published version only", () => {
  it("an ingredient changed in a draft, and a recipe never published, are not in the page's source", async () => {
    const ids: string[] = [];
    for (let i = 0; i < HOME_FIND_FROM; i++) {
      const id = await recipe({ title: `Made-up shelf ${i}`, category: "Plats", ingredients: line(`made-up published ${i}`) });
      await publish(id);
      ids.push(id);
    }
    await recipe({ recipe_id: ids[0], ingredients: line("made-up changed since") });
    await recipe({ title: "Made-up never published", category: "Plats", ingredients: line("made-up kept back") });
    const page = await (await call("/")).text();
    expect(page).toContain(`data-ing="made-up published 0"`);
    expect(page).not.toContain("made-up changed since");
    expect(page).not.toContain("made-up kept back");
    expect((await env.DB.prepare("SELECT count(*) AS n FROM recipe WHERE state = 'publiée'").first<{ n: number }>())!.n).toBe(HOME_FIND_FROM);
  });
});
