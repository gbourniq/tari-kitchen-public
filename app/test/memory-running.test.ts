// A memory told in the same message as something that leaves (design/decisions.md): what she wrote is told
// to him only once the answer that may keep the memory has ended, and never in her words when it ended badly; and a memory
// told beside a message for him is kept, and she reads both. Every memory, name and dish is made up.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { tellHim, tellProblems } from "../src/him";
import { newId } from "../src/ids";
import { herMemories } from "../src/memory-tool";
import type { TurnObject } from "../src/turn";
import { WORDS } from "../src/words";
import { ME, addHerKey, chatLines, ended, post, rows, send, toolResult, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, tool, type Step } from "./stub-model";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, addHisKey, claim, result, seedWish, states } from "./wish-helpers";

const NOT_QUOTED = "Her words are not quoted here: part of them is a memory she keeps for herself.";
const NOT_CHECKED = "Her words are not quoted here: the site could not check them.";
const live = () => withBot({ TARI_ENV: "live", TELL_HIM: "oui" });
const heard = (tg: ReturnType<typeof stubTelegram>) => tg.calls.filter((c) => c.method === "sendMessage").map((c) => c.json!.text as string);
const ask = (...blocks: object[]): Step => ({ body: message(blocks, "tool_use") });
const say = (words: string): Step => ({ body: message([text(words)]) });
const keep = (id: string, recipe: string, words: string, clear = true) => tool("her_memories", id, { action: "keep", recipe_id: recipe, memory_id: "", words, clear });
const note = (id: string, kind: string, words: string) => tool("note_wish", id, { words, summary: "Un résumé inventé", kind, step: "offer", card: "" });
const souvenirs = (words: string) => rows("SELECT 1 FROM souvenir WHERE text = ?", words);

beforeAll(async () => {
  await addHerKey();
  await addHisKey();
});
afterEach(() => unstubTelegram());

/** Nothing is owed from the cases before. */
const forget = () => env.DB.prepare("INSERT INTO event (kind, data, at) SELECT 'problème dit', json_object('upto', coalesce(max(id), 0)), '2000-01-01T00:00:00.000Z' FROM event").run();
/** Later than the case before by more than what holds his messages apart. */
let hours = 0;
const later = () => new Date(Date.now() + (hours += 3) * 3_600_000);
let n = 0;
async function dish(more: object = {}): Promise<string> {
  const stub = stubModel([ask(saveDraft("toolu_dish", { title: `Plat inventé en cours ${++n}`, ...more })), say("Une réponse inventée.")]);
  await send("Un plat inventé.");
  return toolResult(stub.sent[1]!).value.id as string;
}

// First in this file: nothing else is owed to him yet by the real clock, and one message an hour goes.
describe("the turn's own end tells him", () => {
  it("her message for him goes as its turn ends, with live's settings on the turn object and none on the site: no page asks for it; one message, her words in it", async () => {
    const object = turns() as unknown as DurableObjectStub<TurnObject>, tg = stubTelegram();
    let was: Env | undefined;
    await runInDurableObject(object, async (o) => { const own = o as unknown as { env: Env }; was = own.env; own.env = live(); });
    try {
      stubModel([ask(note("toolu_him", "pour Guillaume", "dis-lui bonsoir, message inventé"))]);
      const { turn } = await send("Dis-lui bonsoir, message inventé.");
      expect(await ended(turn)).toMatchObject({ status: "fait" });
      await vi.waitFor(() => expect(heard(tg)).toHaveLength(1), { timeout: 10_000 });
      expect(heard(tg)[0]).toContain("She said: « dis-lui bonsoir, message inventé »");
    } finally {
      await runInDurableObject(object, async (o, state) => { (o as unknown as { env: Env }).env = was!; await state.storage.deleteAlarm(); });
    }
    expect(heard(tg)).toHaveLength(1);
  });
});

describe("a problem told with a memory, while the answer that notes it still runs", () => {
  /** Her message holds the memory; the first answer saves a title and notes the problem in other words; the second call is held back until `finish`, then answers `then`. */
  async function between(memory: string, then: (recipe: string) => Step, fails = false): Promise<{ turn: string; finish: () => Promise<void> }> {
    await forget();
    let go = () => {};
    const wait = new Promise<void>((resolve) => { go = resolve; });
    const held: Step = { wait, get body() { return then(JSON.parse(stub.sent[1]!.body.messages.at(-1).content[0].content).id as string).body; } };
    if (fails) held.status = 400;
    const stub: ReturnType<typeof stubModel> = stubModel([
      ask(saveDraft("toolu_save", { title: `Plat inventé en cours ${++n}` }), note("toolu_note", "problème", "Une page ne s'affiche pas, dit autrement.")),
      held, ...(fails ? [] : [say("Une réponse inventée.")]),
    ]);
    const res = await post(`${ME}api/message`, { id: newId(), text: `${memory} Et puis la page inventée reste blanche.`, photo_ids: [] });
    const { turn } = await res.json<{ turn: string }>();
    await vi.waitFor(() => expect(stub.sent).toHaveLength(2), { timeout: 10_000 });
    return { turn, finish: async () => { go(); await turns().idle(); } };
  }

  it("he is told nothing before it has ended, and is asked for again; then that something does not work, and not her words", async () => {
    const memory = "Sidonie Vertecolline apprenait l'accordéon dans la buanderie de Malaucourt.";
    const { turn, finish } = await between(memory, (id) => ask(keep("toolu_keep", id, memory))), tg = stubTelegram();
    const early = await tellProblems(live());
    await finish();
    expect(early.did).toBe("nothing");
    expect(early.again).toBeGreaterThan(0);
    expect(early.again).toBeLessThanOrEqual(5 * 60_000);
    expect(heard(tg)).toEqual([]);
    expect(await ended(turn)).toMatchObject({ status: "fait" });
    expect(await souvenirs(memory)).toHaveLength(1);
    expect(await tellProblems(live(), later())).toEqual({ did: "sent", again: null });
    expect(heard(tg)).toHaveLength(1);
    expect(heard(tg)[0]).toContain(NOT_QUOTED);
    expect(heard(tg)[0]).not.toMatch(/Vertecolline|Malaucourt|page inventée|autrement/i);
  });
  it("it fails before the memory is kept: he is told, with the sentence that says it could not be checked", async () => {
    const memory = "Le cousin Philibert Grandcoquelicot réparait des horloges dans la cave de Vaucresson.";
    const { turn, finish } = await between(memory, () => ({ body: { type: "error", error: { type: "invalid_request_error", message: "made up" } } }), true), tg = stubTelegram();
    expect((await tellProblems(live())).did).toBe("nothing");
    await finish();
    expect(await ended(turn)).toMatchObject({ status: "échoué" });
    expect(await souvenirs(memory)).toEqual([]);
    expect(await tellProblems(live(), later())).toEqual({ did: "sent", again: null });
    expect(heard(tg)[0]).toContain(NOT_CHECKED);
    expect(heard(tg)[0]).not.toMatch(/Philibert|Vaucresson|page inventée|autrement/i);
  });
  it("the tool refused to keep it, and the answer ended well: held back all the same", async () => {
    const memory = "Bonne-maman Églantille cachait ses lettres dans la soupière bleue du vestibule.";
    const { turn, finish } = await between(memory, () => ask(keep("toolu_keep", "0".repeat(32), memory)));
    await finish();
    expect(await ended(turn)).toMatchObject({ status: "fait" });
    expect(await souvenirs(memory)).toEqual([]);
    const tg = stubTelegram();
    await tellProblems(live(), later());
    expect(heard(tg)[0]).toContain(NOT_QUOTED);
    expect(heard(tg)[0]).not.toMatch(/Églantille|soupière|page inventée/i);
  });
});

/** A turn, what it noted and its alerte, written as rows at a moment of their own. */
async function noted(kind: string, words: string, status: string, at: Date, reply: string | null = null): Promise<{ turn: string; wish: string }> {
  const turn = newId(), wish = newId(), when = at.toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO turn (id, status, started_at, at) VALUES (?1, ?2, ?3, ?3)").bind(turn, status, when),
    env.DB.prepare("INSERT INTO wish (id, kind, text, summary, turn_id, at) VALUES (?, ?, ?, 'Un résumé inventé', ?, ?)").bind(wish, kind, words, turn, when),
    env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify({ cause: kind, wish, summary: "Un résumé inventé" }), when),
    ...(reply === null ? [] : [env.DB.prepare("INSERT INTO message (id, who, text, turn_id, at) VALUES (?, 'chat', ?, ?, ?)").bind(newId(), reply, turn, when)]),
  ]);
  return { turn, wish };
}
const close = (turn: string, status: string) => env.DB.prepare("UPDATE turn SET status = ? WHERE id = ?").bind(status, turn).run();
const plus = (d: Date, minutes: number) => new Date(d.getTime() + minutes * 60_000);

describe("what waits, and for how long", () => {
  it("one whose answer runs holds back the later ones, never those before it; at its end they go together, in order, none lost", async () => {
    await forget();
    const t = new Date("2037-01-10T09:00:00Z"), tg = stubTelegram();
    await noted("problème", "le tout premier, inventé", "fait", t);
    const { turn } = await noted("problème", "le deuxième, inventé", "en cours", plus(t, 1));
    await noted("problème", "le troisième, inventé", "fait", plus(t, 2));
    expect(await tellProblems(live(), plus(t, 3))).toEqual({ did: "sent", again: 5 * 60_000 });
    expect(heard(tg)[0]).toContain("le tout premier");
    expect(heard(tg)[0]).not.toMatch(/deuxième|troisième/);
    await close(turn, "fait");
    expect(await tellProblems(live(), plus(t, 9))).toEqual({ did: "sent", again: null });
    expect(heard(tg)[1]!.split("\n").filter((l) => l.includes("she said"))).toEqual([expect.stringContaining("le deuxième"), expect.stringContaining("le troisième")]);
  });
  it("one that nobody ever closed holds nothing back past the five minutes of a turn: told then, without her words, and the later ones with it", async () => {
    await forget();
    const t = new Date("2037-01-20T09:00:00Z"), tg = stubTelegram(), { turn } = await noted("problème", "le perdu, inventé", "en cours", t);
    await noted("problème", "le suivant, inventé", "fait", plus(t, 1));
    expect(await tellProblems(live(), plus(t, 4))).toEqual({ did: "nothing", again: 60_000 });
    expect(await tellProblems(live(), plus(t, 5))).toEqual({ did: "sent", again: null });
    expect(heard(tg)[0]).toContain(NOT_CHECKED);
    expect(heard(tg)[0]).not.toContain("le perdu");
    expect(heard(tg)[0]).toContain("le suivant, inventé");
    await close(turn, "coupé");
  });
  it("an answer stopped while it still asked for tools, at its sixth call or at a save refused twice, ended well only in name: her words are not quoted", async () => {
    for (const [cause, day] of [["six appels", "2037-01-30"], ["sauvegarde refusée", "2037-02-10"]] as const) {
      await forget();
      const t = new Date(`${day}T09:00:00Z`), tg = stubTelegram(), { turn } = await noted("problème", "le mot arrêté, inventé", "fait", t);
      await env.DB.prepare("INSERT INTO event (kind, turn_id, data, at) VALUES ('alerte', ?, ?, ?)").bind(turn, JSON.stringify({ cause }), t.toISOString()).run();
      expect((await tellProblems(live(), plus(t, 1))).did, cause).toBe("sent");
      expect(heard(tg)[0], cause).toContain(NOT_CHECKED);
      expect(heard(tg)[0], cause).not.toContain("le mot arrêté");
    }
  });
});

describe("the other things that leave", () => {
  it("her message for him waits for the end of its answer; « She was told » also when the reply says more than that line; one that failed is told without her words", async () => {
    const t = new Date("2037-03-10T09:00:00Z"), { turn } = await noted("pour Guillaume", "un mot inventé pour lui", "en cours", t, `${WORDS["wish.relay"]}\n\nUne phrase inventée.`);
    const tg = stubTelegram();
    expect(await tellHim(live(), plus(t, 1))).toBe("nothing");
    await close(turn, "fait");
    expect(await tellHim(live(), plus(t, 1))).toBe("sent");
    expect(heard(tg)[0]).toContain("She said: « un mot inventé pour lui »\nShe was told it is noted");
    const u = new Date("2037-03-20T09:00:00Z");
    await noted("pour Guillaume", "un autre mot inventé pour lui", "échoué", u);
    expect(await tellHim(live(), plus(u, 1))).toBe("sent");
    expect(heard(tg)[1]).toContain(NOT_CHECKED);
    expect(heard(tg)[1]).not.toContain("un autre mot");
  });
  it("her message for him in an answer that nobody ever closed: held for the five minutes, told at the sixth, without her words", async () => {
    const t = new Date("2037-03-30T09:00:00Z"), tg = stubTelegram(), { turn } = await noted("pour Guillaume", "un mot perdu, inventé pour lui", "en cours", t);
    expect(await tellHim(live(), plus(t, 4))).toBe("nothing");
    expect(await tellHim(live(), plus(t, 6))).toBe("sent");
    expect(heard(tg)[0]).toContain(NOT_CHECKED);
    expect(heard(tg)[0]).not.toContain("un mot perdu");
    await close(turn, "coupé");
  });
  it("a wish offered in an answer that runs or failed is not handed to the runner, and nothing is written for it; nor is it quoted when she takes it back", async () => {
    const t = new Date("2001-01-01T00:00:00Z"), failed = await noted("souhait", "un souhait inventé, d'une réponse échouée", "échoué", t);
    const running = await noted("souhait", "un souhait inventé, d'une réponse en cours", "en cours", plus(t, 1));
    expect(await claim(withBot())).toBeNull();
    expect([await states(failed.wish), await states(running.wish)]).toEqual([[], []]);
    await close(running.turn, "fait");
    expect((await claim(withBot()))?.wish).toMatchObject({ id: running.wish });
    const back = new Date("2037-04-10T09:00:00Z"), tg = stubTelegram();
    await result(running.wish, FAILED, withBot());
    await env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('souhait retiré', 'elle', ?, ?)").bind(JSON.stringify({ wish: failed.wish }), back.toISOString()).run();
    expect(await tellHim(live(), plus(back, 1))).toBe("sent");
    expect(heard(tg).at(-1)).toContain(NOT_CHECKED);
    expect(heard(tg).at(-1)).not.toContain("échouée");
  });
  it("a wish that holds a memory the tool refused to keep, in an answer that ended well: not handed to the runner; another wish is, so nothing else held it", async () => {
    const memory = "La lingère Philomène Boutefeu repassait les nappes avec une bouillotte.";
    stubModel([ask(keep("toolu_keep", "0".repeat(32), memory)), say("Une réponse inventée.")]);
    const { turn } = await send(memory);
    expect(await ended(turn)).toMatchObject({ status: "fait" });
    expect(await souvenirs(memory)).toEqual([]);
    const held = newId();
    await env.DB.prepare("INSERT INTO wish (id, kind, text, summary, turn_id, at) VALUES (?, 'souhait', ?, 'Un résumé inventé', ?, '2001-02-01T00:00:00.000Z')").bind(held, memory, turn).run();
    expect(await claim(withBot())).toBeNull();
    expect(await states(held)).toEqual([]);
    const next = await seedWish("Un souhait inventé, sans rien d'elle.", "souhait", "2001-02-02T00:00:00.000Z");
    expect((await claim(withBot()))?.wish).toMatchObject({ id: next });
    stubTelegram();
    await result(next, FAILED, withBot());
  });
});

describe("a memory beside a message for him", () => {
  const RELAY = WORDS["wish.relay"], FOR_HIM = "dis-lui bonjour, message inventé";
  const forHim = (turn: string | null) => rows("SELECT text FROM wish WHERE kind = 'pour Guillaume' AND turn_id = ?", turn);
  it("in one answer, whichever comes first: both are written, and she reads both, that he is told and then the memory's own words, the same reply in either order; no further call", async () => {
    for (const [order, words] of [["him first", "La marraine Clorinde Passerose peignait des coqs sur les volets."], ["the memory first", "Le tonton Barnabé Chantepleure pêchait en costume du dimanche."]] as const) {
      const id = await dish(), him = note("toolu_him", "pour Guillaume", FOR_HIM), memory = keep("toolu_mem", id, words);
      stubModel([order === "him first" ? ask(him, memory) : ask(memory, him)]);
      const { turn } = await send(`${words} Et ${FOR_HIM}`);
      expect(await ended(turn), order).toMatchObject({ status: "fait" });
      expect(await chatLines(turn), order).toEqual([{ text: `${RELAY}\n\n${WORDS["memory.kept"]}`, fixed_id: null }]);
      expect(await souvenirs(words), order).toHaveLength(1);
      expect(await forHim(turn), order).toEqual([{ text: FOR_HIM }]);
    }
  });
  it("not said for whom: its question ends the reply, whichever comes first, in one answer or in two; and when her agent says his line itself, it is said once", async () => {
    const him = note("toolu_him", "pour Guillaume", FOR_HIM), ends = [{ text: `${RELAY}\n\n${WORDS["memory.ask"]}`, fixed_id: null }];
    for (const [i, steps] of [
      (m: object) => [ask(him, m)], (m: object) => [ask(m, him)], (m: object) => [ask(m), ask(him)],
      // Refused first: her agent then speaks, and says his line too, where it should not.
      (m: object) => [ask(him, keep("toolu_none", "0".repeat(32), "Un mot inventé.")), ask(m), say(`${WORDS["memory.ask"]} ${RELAY}`)],
    ].entries()) {
      const words = `La tante Hortensia Millepertuis dansait sur la table du presbytère numéro ${i}.`, id = await dish();
      stubModel(steps(keep("toolu_mem", id, words, false)));
      const { turn } = await send(`${words} Et ${FOR_HIM}`);
      expect(await chatLines(turn), String(i)).toEqual(ends);
    }
  });
  it("the memory is refused: her agent is told, in the order it asked, and speaks; the message for him is noted once, and the reply begins with it", async () => {
    const words = "Le parrain Théodule Sansonnet gardait un hérisson dans son képi.", id = await dish();
    const stub = stubModel([ask(note("toolu_him", "pour Guillaume", FOR_HIM), keep("toolu_mem", "0".repeat(32), words)), ask(keep("toolu_mem2", id, words)), say(`Une phrase inventée. ${WORDS["memory.kept"]}`)]);
    const { turn } = await send(`${words} Et ${FOR_HIM}`);
    const back = stub.sent[1]!.body.messages.at(-1).content as { tool_use_id: string; is_error?: boolean }[];
    expect(back.map((r) => [r.tool_use_id, r.is_error === true])).toEqual([["toolu_him", false], ["toolu_mem", true]]);
    expect(await chatLines(turn)).toEqual([{ text: `${RELAY}\n\nUne phrase inventée. ${WORDS["memory.kept"]}`, fixed_id: null }]);
    expect(await souvenirs(words)).toHaveLength(1);
    expect(await forHim(turn)).toHaveLength(1);
  });
  it("a memory still to leave its recipe: her agent finishes, and then she reads both", async () => {
    const words = "Le bedeau Anatole Ripaton sonnait les cloches avec une louche.", id = await dish({ story: words });
    stubModel([ask(note("toolu_him", "pour Guillaume", FOR_HIM), keep("toolu_mem", id, words)), ask(saveDraft("toolu_save", { recipe_id: id, story: "" })), say(WORDS["memory.moved"])]);
    const { turn } = await send(`${words} Et ${FOR_HIM}`);
    expect(await chatLines(turn)).toEqual([{ text: `${RELAY}\n\n${WORDS["memory.moved"]}`, fixed_id: null }]);
  });
});

describe("which step ends the turn, and which comes first", () => {
  const RELAY = WORDS["wish.relay"], him = () => note("toolu_him", "pour Guillaume", "dis-lui bonjour, message inventé");
  it("beside a message for him, a step whose answer her agent needs — a search, a list of her memories, a save — has its second call, and the reply opens on his line; the message alone ends the turn", async () => {
    const id = await dish();
    for (const [what, step] of [
      ["a search", tool("find_recipe", "toolu_find", { words: null, recipe_id: id })],
      ["a list", tool("her_memories", "toolu_list", { action: "list", recipe_id: id, memory_id: "", words: "", clear: false })],
      ["a save", saveDraft("toolu_save", { recipe_id: id, time: "1 h" })],
    ] as const) {
      const stub = stubModel([ask(step, him()), say("Une réponse inventée.")]), { turn } = await send("Un mot inventé.");
      expect(stub.sent, what).toHaveLength(2);
      expect((stub.sent[1]!.body.messages.at(-1).content as { is_error?: boolean }[]).some((r) => r.is_error), what).toBe(false);
      expect(await chatLines(turn), what).toEqual([{ text: `${RELAY}\n\nUne réponse inventée.`, fixed_id: null }]);
    }
    const alone = stubModel([ask(him())]), { turn } = await send("Un mot inventé.");
    expect(alone.sent).toHaveLength(1);
    expect(await chatLines(turn)).toEqual([{ text: RELAY, fixed_id: "wish.relay" }]);
  });
  it("a step made BEFORE the message for him is said too: a save, then his message alone; a search alone before it is not", async () => {
    const id = await dish(), search = () => tool("find_recipe", "toolu_find", { words: null, recipe_id: id }), save = () => saveDraft("toolu_save", { recipe_id: id, time: "2 h" });
    const stub = stubModel([ask(search()), ask(save()), ask(him()), say("La recette inventée a son temps.")]), { turn } = await send("Mets 2 h, et dis-lui bonjour.");
    expect(stub.sent).toHaveLength(4);
    expect(await chatLines(turn)).toEqual([{ text: `${RELAY}\n\nLa recette inventée a son temps.`, fixed_id: null }]);
    // Her agent finds nothing to add: his line is the reply, and never a turn that failed after what it did.
    const mute = stubModel([ask(saveDraft("toolu_again", { recipe_id: id, time: "3 h" })), ask(him()), say("")]), quiet = await send("Mets 3 h, et dis-lui bonjour.");
    expect(mute.sent).toHaveLength(3);
    expect(await ended(quiet.turn)).toEqual({ status: "fait", error_kind: null });
    expect(await chatLines(quiet.turn)).toEqual([{ text: RELAY, fixed_id: "wish.relay" }]);
    // The call for that sentence fails, or is cut: what was done stays said by his line, and the turn has not failed.
    for (const last of [apiError(400, "invalid_request_error", "made up"), { body: message([text("Une réponse inventée, cou")], "max_tokens") }]) {
      stubModel([ask(saveDraft("toolu_more", { recipe_id: id, time: "4 h" })), ask(him()), last]);
      const { turn: t } = await send("Mets 4 h, et dis-lui bonjour.");
      expect(await ended(t)).toEqual({ status: "fait", error_kind: null });
      expect(await chatLines(t)).toEqual([{ text: RELAY, fixed_id: "wish.relay" }]);
    }
    // A save that was refused, then his message, and no word: never closed as if all was done.
    stubModel([ask(saveDraft("toolu_no", { recipe_id: "0".repeat(32), time: "5 h" })), ask(him()), say("")]);
    expect((await ended((await send("Mets 5 h, et dis-lui bonjour.")).turn)).status).toBe("échoué");
    const only = stubModel([ask(search()), ask(him())]), asked = await send("Dis-lui bonjour, pour cette recette inventée.");
    expect(only.sent).toHaveLength(2);
    expect(await chatLines(asked.turn)).toEqual([{ text: RELAY, fixed_id: "wish.relay" }]);
  });
  it("two memories, one said for her and one not, with a message for him: two sentences, so her agent speaks", async () => {
    const id = await dish(), one = "La rebouteuse Eudoxie Tranchemontagne soignait les poules au tilleul.", two = "Le facteur Isidore Pampelune livrait le courrier sur des échasses.";
    const stub = stubModel([ask(keep("toolu_one", id, one), keep("toolu_two", id, two, false), him()), say("Une réponse inventée, qui dit les deux.")]), { turn } = await send(`${one} ${two}`);
    expect(stub.sent).toHaveLength(2);
    expect(await chatLines(turn)).toEqual([{ text: `${RELAY}\n\nUne réponse inventée, qui dit les deux.`, fixed_id: null }]);
    expect([(await souvenirs(one)).length, (await souvenirs(two)).length]).toEqual([1, 1]);
  });
  it("a save whose tip holds the words, written ahead of the « keep » of them: refused, the memory being kept first", async () => {
    const id = await dish(), words = "La cantinière Euphrasie Bellegarde comptait les haricots en latin.";
    const stub = stubModel([ask(saveDraft("toolu_save", { recipe_id: id, tip: words }), keep("toolu_keep", id, words)), say("Une réponse inventée.")]);
    await send(words);
    const back = stub.sent[1]!.body.messages.at(-1).content as { tool_use_id: string; is_error?: boolean; content: string }[];
    expect(back.map((r) => [r.tool_use_id, r.is_error === true])).toEqual([["toolu_save", true], ["toolu_keep", false]]);
    expect(back[0]!.content).toContain("These words are a memory she keeps for herself");
    expect(await rows("SELECT latest_version AS n FROM recipe WHERE id = ?", id)).toEqual([{ n: 1 }]);
  });
  it("a new story, then « to_recipe », in one answer: the copy comes after the save, and the newest version holds both", async () => {
    const id = await dish(), words = "Le luthier Anselme Vertbois accordait ses violons à la cuillère.";
    const first = stubModel([ask(keep("toolu_keep", id, words)), say("Une réponse inventée.")]);
    await send(words);
    const memory = toolResult(first.sent[1]!).value.memory_id as string;
    stubModel([ask(saveDraft("toolu_save", { recipe_id: id, story: "Une histoire toute neuve, inventée." }), tool("her_memories", "toolu_copy", { action: "to_recipe", recipe_id: "", memory_id: memory, words: "", clear: true })), say("Une réponse inventée.")]);
    await send("Un mot inventé.");
    expect(await rows("SELECT v.n, json_extract(v.body, '$.story') AS story FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.latest_version WHERE r.id = ?", id))
      .toEqual([{ n: 3, story: `Une histoire toute neuve, inventée.\n\n${words}` }]);
  });
});

describe("a fault after the memory is written", () => {
  it("whether a recipe was opened for it cannot be read: her agent is told that it is kept, never that it was not", async () => {
    const words = "La boulangère Rosalinde Tournemire sifflait en grec ancien.", id = await dish(), quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const DB = new Proxy(env.DB, {
      get(db, key) {
        if (key === "prepare") return (sql: string) => { if (sql.startsWith("SELECT 1 FROM recipe_version")) throw new Error("made up"); return db.prepare(sql); };
        return (Reflect.get(db, key) as (...a: unknown[]) => unknown).bind(db);
      },
    });
    try {
      const said = await herMemories({ ...env, DB } as Env, { action: "keep", recipe: id, memory: "", words, clear: true }, { turnId: newId(), messageId: null });
      expect(said).toMatchObject({ end_your_reply_with: WORDS["memory.kept"] });
      expect(quiet).toHaveBeenCalled(); // the fault was really met
      expect(await souvenirs(words)).toHaveLength(1);
    } finally {
      quiet.mockRestore();
    }
  });
});
