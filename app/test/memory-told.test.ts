// A memory of hers in what leaves for him or for the wish runner (design/decisions.md, point 2, and « Four
// more » 1 and 2): the cases beside those of test/memories-leak.test.ts, which has one line for each text. The memory is
// planted as a row of its own. Every memory, name and dish is made up.

import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { tellHim, tellProblems } from "../src/him";
import { newId } from "../src/ids";
import * as memories from "../src/memories";
import { rows } from "./helpers";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { COMMIT, FAILED, FILE_SHA, addHisKey, claim, ready, result, seedShown, seedTaken, seedWish, states, written } from "./wish-helpers";

const NOT_QUOTED = "Her words are not quoted here: part of them is a memory she keeps for herself.";
const NOT_CHECKED = "Her words are not quoted here: the site could not check them.";
const MEMORY = "Le vélo rouge de Zéphirine grinçait dans la cour de l'école.";
const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
const heard = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);

beforeAll(async () => {
  await addHisKey();
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, state, ever_published, latest_version) VALUES (?, 'brouillon', 0, 1)").bind(id),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify({ title: "Plat inventé" })),
  ]);
  for (const words of [MEMORY, "Mirabelle de Trouquefou"]) await memories.keep(env, id, words);
});
afterEach(() => unstubTelegram());

let clock = Date.parse("2036-03-01T09:00:00Z");
/** What he is told of a problem: `noted`, what her agent noted; `wrote`, her message. */
async function problem(noted: string, wrote: string): Promise<string> {
  const id = newId(), said = newId(), at = new Date(clock += 4 * 86_400_000);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO event (kind, data, at) SELECT 'problème dit', json_object('upto', coalesce(max(id), 0)), '2000-01-01T00:00:00.000Z' FROM event"),
    env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', ?, ?)").bind(said, wrote, at.toISOString()),
    env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, at) VALUES (?, 'problème', ?, 'made up', ?, ?)").bind(id, noted, said, at.toISOString()),
    env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('tap', 'elle', ?, ?)").bind(JSON.stringify({ tap: "publish" }), at.toISOString()),
    env.DB.prepare("INSERT INTO event (kind, data, at) VALUES ('alerte', ?, ?)").bind(JSON.stringify({ cause: "problème", wish: id, summary: "made up" }), at.toISOString()),
  ]);
  const tg = stubTelegram();
  expect((await tellProblems(live(), new Date(at.getTime() + 60_000), true)).did).toBe("sent");
  return heard(tg)[0]!;
}

describe("Telegram", () => {
  it("a problem told with a memory in one message: nothing of that message is quoted, though her agent noted the problem alone; the time and her last button are still said", async () => {
    const told = await problem("La page ne répond pas.", `${MEMORY} La page ne répond pas.`);
    expect(told).toContain(NOT_QUOTED);
    expect(told).not.toMatch(/ne répond pas|vélo|she said/i);
    expect(told).toMatch(/^At .* in Paris\. .*\nLast button before that: « Publier », at \d\d:\d\d$/m);
    expect(await problem("La page ne répond pas.", "Bonjour. La page ne répond pas.")).toContain("she said: « La page ne répond pas. »");
  });
  it("a memory of three words, whole, holds a text back; two of its words do not", async () => {
    expect(await problem("La mirabelle de TROUQUEFOU ne s'affiche pas", "")).toContain(NOT_QUOTED);
    expect(await problem("La mirabelle de Nancy ne s'affiche pas", "")).toContain("mirabelle de Nancy");
  });
  it("words that a save lets through — common ones, a dish's own title, what a page of her site shows — are still not quoted to him, nor handed to the runner", async () => {
    const [{ id }] = await rows<{ id: string }>("SELECT recipe_id AS id FROM souvenir LIMIT 1") as [{ id: string }], shown = "Le meunier Aristide Farinelle dormait sur ses sacs.";
    for (const words of ["C'est la recette de ma grand-mère, elle la faisait en été.", "Plat inventé de maman", shown]) await memories.keep(env, id, words);
    const page = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, 'publiée', 1, 1, 1)").bind(page),
      env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(page, JSON.stringify({ title: "Plat inventé de maman", story: shown })),
    ]);
    for (const words of ["C'est la recette de ma grand-mère.", "Le plat inventé de maman ne s'ouvre pas.", shown]) {
      expect(await problem(words, ""), words).toContain(NOT_QUOTED);
      const wish = await seedWish(words, "souhait", "1998-01-01T00:00:00.000Z");
      expect(await claim(withBot()), words).toBeNull();
      expect(await states(wish), words).toEqual([]);
    }
  });
  it("a message for him with a memory is held back, and the one before it still counted", async () => {
    const at = new Date(clock += 4 * 86_400_000).toISOString();
    for (const [i, words] of ["Un premier mot inventé.", MEMORY].entries()) {
      const id = newId(), when = new Date(Date.parse(at) + i * 1000).toISOString();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO wish (id, kind, text, summary, at) VALUES (?, 'pour Guillaume', ?, 'made up', ?)").bind(id, words, when),
        env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('alerte', 'elle', ?, ?)").bind(JSON.stringify({ cause: "pour Guillaume", wish: id, summary: "made up" }), when),
      ]);
    }
    const tg = stubTelegram();
    expect(await tellHim(live(), new Date(Date.parse(at) + 60_000))).toBe("sent");
    expect(heard(tg)[0]!.split("\n").slice(1, 3)).toEqual([NOT_QUOTED, "And 1 earlier since you were last told: ask Claude to read it to you."]);
  });
  it("only what holds one is held back: her words quoted and the agent's note not, or the other way round", async () => {
    const drawn = async (words: string, note: string) => { const id = await seedTaken(words), tg = stubTelegram(); expect(await result(id, ready({ note }), withBot())).toEqual([200, { ok: true, again: false }]); await result(id, FAILED, withBot()); return heard(tg)[0]!; };
    const hers = await drawn("Un bouton rond, inventé.", `J'ai lu ceci. ${MEMORY}`);
    expect(hers).toContain("She said:\n<blockquote>Un bouton rond, inventé.</blockquote>");
    expect(hers).toContain(`The agent's note:\n${NOT_QUOTED}`);
    const its = await drawn(`Un bouton rond. ${MEMORY}`, "Un bouton rond, dessiné.");
    expect(its).toContain(`${NOT_QUOTED}\n\nThe agent's note:\n<blockquote>Un bouton rond, dessiné.</blockquote>`);
  });
});

describe("CLAIM", () => {
  const today = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'souhait pris' AND at >= strftime('%Y-%m-%dT00:00:00.000Z', 'now')"))[0]!.n;
  it("a wish whose summary alone holds a memory is passed over too, and so are several in a row; with nothing else waiting, no work, and nothing written", async () => {
    const summed = newId();
    await env.DB.prepare("INSERT INTO wish (id, kind, text, summary, at) VALUES (?, 'souhait', 'Un souhait inventé.', 'Le vélo rouge de Zéphirine grinçait', '2000-01-02T00:00:00.000Z')").bind(summed).run();
    const held = [await seedWish(MEMORY, "souhait", "2000-01-01T00:00:00.000Z"), summed, await seedWish("La mirabelle de Trouquefou en grand", "souhait", "2000-01-03T00:00:00.000Z")];
    const before = await written();
    expect(await claim(withBot())).toBeNull();
    expect(await written()).toBe(before);
    const next = await seedWish("Un souhait inventé, le suivant.", "souhait", "2000-01-04T00:00:00.000Z"), n = await today();
    expect((await claim(withBot()))?.wish).toMatchObject({ id: next, text: "Un souhait inventé, le suivant.", summary: "a made-up summary" });
    expect(await today()).toBe(n + 1);
    for (const id of held) expect(await states(id)).toEqual([]);
    stubTelegram();
    await result(next, FAILED, withBot());
  });
  it("one taken long ago and handed out again, and one approved and to be deployed: the work as today, its text and its summary the sentence", async () => {
    const taken = await seedTaken(MEMORY, "1999-01-01T00:00:00.000Z");
    const again = await claim(withBot());
    expect(again).toMatchObject({ do: "write", wish: { id: taken, text: NOT_QUOTED, summary: NOT_QUOTED } });
    stubTelegram();
    await result(taken, FAILED, withBot());
    const { id } = await seedShown(MEMORY);
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('souhait approuvé', 'lui', ?)").bind(JSON.stringify({ wish: id })).run();
    expect(await claim(withBot({ WISH_TAP_IS_GO: "oui" }))).toMatchObject({ do: "deploy", commit: COMMIT, sha256: FILE_SHA, wish: { id, text: NOT_QUOTED, summary: NOT_QUOTED } });
    await result(id, FAILED, withBot());
  });
  it("her memories cannot be read: her words are held back by the sentence that says so, in what he is told", async () => {
    await env.DB.prepare("ALTER TABLE souvenir RENAME TO souvenir_away").run();
    try {
      const told = await problem("Un mot tout simple, inventé.", "");
      expect(told).toContain(NOT_CHECKED);
      expect(told).not.toContain("tout simple");
    } finally { await env.DB.prepare("ALTER TABLE souvenir_away RENAME TO souvenir").run(); }
  });
});
