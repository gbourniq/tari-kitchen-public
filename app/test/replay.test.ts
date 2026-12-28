// The replay proof (design/architecture.md §17, « Added to the gate »): for every `model_call` row a turn of each
// kind writes — a text turn, a photo turn, a follow-up run, a retried attempt, a retry turn, a tap turn; a correction
// of three calls for the tool-result chain (the review, finding 9) — the request rebuilt by the one builder from the database and the bucket alone is, as JSON.stringify
// writes it, the very text the stub received, and its SHA-256 is the row's `request_sha256`. Then the builder's rule:
// fixed rows give the request kept below for today's RENDER. Every word, photo and reply here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import * as data from "../src/data";
import { newId, sha256Hex } from "../src/ids";
import { RENDER, buildRequest, parisTime, type Parts } from "../src/request";
import { MODEL } from "../src/prompt";
import { WELCOME_WITH_MIC, WORDS } from "../src/words";
import { JFIF, ME, addHerKey, call, ended, fakeJpeg, post, rows, send, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, tool, type Sent } from "./stub-model";

beforeAll(() => addHerKey());

const say = (t: string) => ({ body: message([text(t)]) });

/** A stored call's own spec, read from its row alone: all a replay needs to rebuild its request. */
async function specOf(callId: string): Promise<data.CallSpec> {
  const [r] = await rows<Record<string, any>>("SELECT * FROM model_call WHERE id = ?", callId);
  return {
    turnId: r!.turn_id, run: r!.run, n: r!.n, systemSha: r!.system_sha256, settingsSha: r!.settings_sha256, contextSha: r!.context_sha256,
    messageIds: JSON.parse(r!.message_ids), photoIds: JSON.parse(r!.photo_ids), toolResults: JSON.parse(r!.tool_results),
  };
}

/** Every call of a turn, rebuilt from its row: the stub's text, to the letter, and the row's hash. Returns the rows. */
async function proves(turn: string | null, sent: Sent[]) {
  const calls = await rows<{ id: string; n: number; request_sha256: string }>("SELECT id, n, request_sha256 FROM model_call WHERE turn_id = ? ORDER BY n", turn);
  expect(calls).toHaveLength(sent.length);
  for (const [i, row] of calls.entries()) {
    const rebuilt = JSON.stringify(buildRequest(await data.requestParts(env, await specOf(row.id))));
    expect(rebuilt).toBe(sent[i]!.text);
    expect(await sha256Hex(rebuilt)).toBe(row.request_sha256);
  }
  return calls;
}

describe("the welcome's « Parler » line is sent in the keyboard's wording (v2.108)", () => {
  it("the one function: that line alone, from the chat alone, under today's rule alone — every other line as stored", () => {
    expect(data.sentAs("chat", WELCOME_WITH_MIC, RENDER)).toBe(WORDS["welcome.3"]);
    expect(data.sentAs("chat", WELCOME_WITH_MIC, 3)).toBe(WELCOME_WITH_MIC); // a call kept before the rule is rebuilt as it was sent
    expect(data.sentAs("elle", WELCOME_WITH_MIC, RENDER)).toBe(WELCOME_WITH_MIC); // her own words, were they the very same
    for (const text of [WORDS["welcome.3"], WORDS["welcome.4"], `${WELCOME_WITH_MIC} `, "made-up words about « Parler »", ""]) expect(data.sentAs("chat", text, RENDER)).toBe(text);
  });

  it("a kitchen first opened where « Parler » is drawn: the model reads the keyboard's wording, her thread's other lines as stored, the stored row untouched — and the call is rebuilt from its rows, to the letter", async () => {
    await env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id, at) VALUES ('made-up-welcome-3', 'chat', ?, 'welcome.3', '2020-01-01T00:00:00.000Z')").bind(WELCOME_WITH_MIC).run();
    const stub = stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words after the welcome");
    const read = JSON.stringify(stub.sent[0]!.body.messages[0].content);
    expect(read).toContain(`chat: ${JSON.stringify(WORDS["welcome.3"]).slice(1, -1)}`);
    expect(read).not.toContain("touche « Parler » en bas");
    expect(read).toContain("made-up words after the welcome");
    expect(await rows("SELECT text FROM message WHERE id = 'made-up-welcome-3'")).toEqual([{ text: WELCOME_WITH_MIC }]);
    await proves(turn, stub.sent);
  });
});

describe("every call is rebuilt from its rows, to the letter", () => {
  it("a text turn", async () => {
    const stub = stubModel([say("A made-up reply.")]);
    const { turn } = await send("made-up words");
    await proves(turn, stub.sent);
    const [kept] = await rows<{ json: string }>("SELECT s.json FROM model_call c JOIN call_settings s ON s.sha256 = c.settings_sha256 WHERE c.turn_id = ?", turn);
    expect(JSON.parse(kept!.json)).toMatchObject({ request: { max_tokens: 8000, model: MODEL }, about: { provider: "anthropic", sdk: "1.1.0", render: RENDER } });
  });

  it("a photo turn of two calls: the image from the bucket, call 1's reply unchanged, the tool's result", async () => {
    const stub = stubModel([
      { body: message([{ type: "thinking", thinking: "made-up thinking", signature: "made-up-signature" }, saveDraft("toolu_r1", { title: "Made-up replayed" })], "tool_use") },
      say("A made-up reply."),
    ]);
    const { turn } = await send("made-up words", fakeJpeg(1024, 768, [JFIF]));
    await proves(turn, stub.sent);
    expect(stub.sent[1]!.body.messages[1].content[0]).toEqual({ type: "thinking", thinking: "made-up thinking", signature: "made-up-signature" });
  });

  it("the turn that follows: its own context, the first turn's reply in its thread (v2.86, M1: one run a turn)", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const stub = stubModel([{ ...say("A made-up first reply."), wait: gate }, say("A made-up second reply.")]);
    const first = await (await post(`${ME}api/message`, { id: newId(), text: "made-up first words", photo_ids: [] })).json<{ turn: string }>();
    await post(`${ME}api/message`, { id: newId(), text: "made-up second words", photo_ids: [] });
    release();
    await turns().idle();
    await proves(first.turn, [stub.sent[0]!]);
    const [next] = await rows<{ id: string }>("SELECT turn_id AS id FROM model_call WHERE turn_id <> ? ORDER BY rowid DESC LIMIT 1", first.turn);
    await proves(next!.id, [stub.sent[1]!]);
    const second = JSON.stringify(stub.sent[1]!.body.messages);
    expect(second).toMatch(/Her thread before this turn.*made-up first words.*A made-up first reply\..*Her new messages, to answer now:.*made-up second words/s);
    expect(second.split("made-up first words").length).toBe(2); // answered once, never again
  });

  it("a turn answered before she took « Corriger »'s line back keeps what it was sent: its replay is unchanged, though a new turn no longer sends that line (v2.85)", async () => {
    stubModel([{ body: message([saveDraft("toolu_back", { title: "Made-up recipe with a line taken back", ingredients: [{ text: "1 made-up thing", unsure: false }] })], "tool_use") }, say("Made up.")]);
    await send("made-up words for a recipe");
    type Thread = { cards: { id: string; recipe: string }[]; messages: { id: string; fixed_id: string | null }[] };
    const thread = async () => (await call(`${ME}api/thread`)).json<Thread>();
    const card = (await thread()).cards.at(-1)!;
    expect(await (await post(`${ME}api/card/${card.id}/correct`, {})).json()).toEqual({ tapped: "done" });
    const line = (await thread()).messages.at(-1)!;
    expect(line.fixed_id).toBe("correct.ask");
    // A turn with no new message of hers — a tap on « À compléter » opened one until v2.143, and those kept are replayed — is sent the line in its thread.
    const old = stubModel([say("A made-up reply to the tap.")]);
    const tapped = { turn: (await data.openTurn(env, { why: "tap", recipeId: card.recipe, field: "steps" }))! };
    await turns().run(tapped.turn);
    await turns().idle();
    expect(old.sent[0]!.text).toContain(WORDS["correct.ask"]);
    await proves(tapped.turn, old.sent);
    // She takes the line back (no message of hers since): one event, nothing deleted.
    expect(await (await post(`${ME}api/card/${card.id}/uncorrect`, {})).json()).toEqual({ tapped: "done" });
    expect((await thread()).messages.some((m) => m.id === line.id)).toBe(false);
    expect(await rows("SELECT 1 FROM message WHERE id = ?", line.id)).toHaveLength(1);
    // The older turn's request, rebuilt from its rows now, is still what it was sent — the line in it.
    await proves(tapped.turn, old.sent);
    // A new turn is not sent the line.
    const next = stubModel([say("A made-up later reply.")]);
    await send("made-up: enlève le sel");
    expect(next.sent[0]!.text).not.toContain(WORDS["correct.ask"]);
    expect(next.sent[0]!.body.system[1].text).not.toContain("She touched « Corriger »");
  });

  it("a retried attempt: the same request, a row each", async () => {
    const stub = stubModel([apiError(529, "overloaded_error", "made up"), say("A made-up reply.")]);
    const { turn } = await send("made-up words");
    const calls = await proves(turn, stub.sent);
    expect(calls[0]!.request_sha256).toBe(calls[1]!.request_sha256);
  });

  it("a retry turn, told what the cut one saved", async () => {
    stubModel([{ body: message([saveDraft("toolu_cut", { title: "Made-up cut recipe" })], "tool_use") }, apiError(500, "api_error", "made up"), apiError(500, "api_error", "made up"), apiError(500, "api_error", "made up")]);
    const failed = await send("made-up words before the cut");
    expect(await ended(failed.turn)).toMatchObject({ status: "échoué" });
    const stub = stubModel([say("A made-up reply after the retry.")]);
    const retry = await (await call(`${ME}api/turn/${failed.turn}/retry`, { method: "POST" })).json<{ turn: string }>();
    await turns().idle();
    await proves(retry.turn, stub.sent);
    expect(stub.sent[0]!.body.system[1].text).toMatch(/That turn already saved:\n- recipe \[[0-9a-f]{32}\] Made-up cut recipe, saved by save_draft\nDo not create or save these again/);
  });

  it("a turn opened from « À compléter »: no new message, the tapped line in its context", async () => {
    const one = stubModel([{ body: message([saveDraft("toolu_t", { title: "Made-up tapped recipe" })], "tool_use") }, say("Made up.")]);
    const { turn: made } = await send("made-up words");
    void one;
    const [{ recipe_id: recipeId }] = await rows<{ recipe_id: string }>("SELECT recipe_id FROM turn_recipe WHERE turn_id = ?", made) as [{ recipe_id: string }];
    const stub = stubModel([say("A made-up question.")]);
    const turn = await data.openTurn(env, { why: "tap", recipeId, field: "steps" });
    await turns().run(turn!);
    await turns().idle();
    await proves(turn, stub.sent);
    expect(stub.sent[0]!.body.system[1].text).toContain(`She tapped the line of « À compléter » for [${recipeId}] Made-up tapped recipe: étapes.`);
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain("She sent no new message");
    expect(await rows("SELECT how FROM turn_recipe WHERE turn_id = ?", turn)).toEqual([{ how: "tap" }]);
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
  });

  it("a correction of three calls: each tool call is paired with its own result, in order", async () => {
    const one = stubModel([{ body: message([saveDraft("toolu_c0", { title: "Made-up corrected tart" })], "tool_use") }, say("Made up.")]);
    await send("made-up words");
    const id = JSON.parse(one.sent[1]!.body.messages[2].content[0].content).id;
    const stub = stubModel([
      { body: message([tool("find_recipe", "toolu_c1", { words: "corrected tart" })], "tool_use") },
      { body: message([saveDraft("toolu_c2", { recipe_id: id, time: "1 h" })], "tool_use") },
      say("A made-up reply."),
    ]);
    const { turn } = await send("a made-up correction");
    await proves(turn, stub.sent);
    const third = stub.sent[2]!.body.messages as { role: string; content: { type: string; id?: string; tool_use_id?: string; content?: string }[] }[];
    expect(third.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect([third[1]!.content[0]!.id, third[2]!.content[0]!.tool_use_id, third[3]!.content[0]!.id, third[4]!.content[0]!.tool_use_id])
      .toEqual(["toolu_c1", "toolu_c1", "toolu_c2", "toolu_c2"]);
    expect(JSON.parse(third[2]!.content[0]!.content!).matches[0].id).toBe(id);
    expect(JSON.parse(third[4]!.content[0]!.content!)).toMatchObject({ id, version: 2 });
  });
});

describe("the builder's rule is held", () => {
  const parts: Parts = {
    settings: { request: { model: "made-up-model", max_tokens: 100, output_config: { effort: "low" }, tool_choice: { type: "auto" }, tools: [] }, about: { provider: "made-up", sdk: "0", render: 1 } },
    system: "Made-up fixed part.",
    context: "Made-up context.",
    messages: [
      { id: "m1", who: "elle", text: "made-up older words", at: "2026-07-01T10:05:00.000Z", photo_ids: ["p1", "p2"] },
      { id: "m2", who: "chat", text: "A made-up older reply.", at: "2026-07-01T10:05:09.000Z", photo_ids: [] },
      { id: "m3", who: "elle", text: "", at: "2026-12-21T19:40:00.000Z", photo_ids: ["p3"] },
    ],
    turnInputIds: ["m3"],
    photos: [{ id: "p1", original: 0 }, { id: "p2", original: 1 }, { id: "p3", original: 0 }],
    // p1 is a photo of an earlier message, carried once (RENDER 2); p3 is this run's own.
    images: [{ id: "p1", base64: "bWFkZS11cCBvbGRlcg==" }, { id: "p3", base64: "bWFkZS11cA==" }],
    earlier: [{ reply: [{ type: "tool_use", id: "toolu_k", name: "made_up", input: {} }], tool_results: [] }],
    toolResults: [{ type: "tool_result", tool_use_id: "toolu_k", content: "made up" }],
  };
  /** The request such rows gave under each RENDER — 1 had no carried photo, and its rows held p3 alone; 3 keeps the
   * messages' cache marker on the first message's last block. A builder
   * change that alters the request must raise RENDER, and keep the new one here beside the old. */
  const KEPT = {
    1: '{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:40] elle: [photo p3]"}]},{"role":"assistant","content":[{"type":"tool_use","id":"toolu_k","name":"made_up","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_k","content":"made up","cache_control":{"type":"ephemeral"}}]}]}',
    2: '{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p1, sent before and not yet in a recipe, shown to you once more:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cCBvbGRlcg=="}},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:40] elle: [photo p3]"}]},{"role":"assistant","content":[{"type":"tool_use","id":"toolu_k","name":"made_up","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_k","content":"made up","cache_control":{"type":"ephemeral"}}]}]}',
    3: '{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p1, sent before and not yet in a recipe, shown to you once more:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cCBvbGRlcg=="}},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:40] elle: [photo p3]","cache_control":{"type":"ephemeral"}}]},{"role":"assistant","content":[{"type":"tool_use","id":"toolu_k","name":"made_up","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_k","content":"made up"}]}]}',
    // 4: these rows hold no welcome line, so their request is the one kept under 3.
    4: '{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p1, sent before and not yet in a recipe, shown to you once more:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cCBvbGRlcg=="}},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:40] elle: [photo p3]","cache_control":{"type":"ephemeral"}}]},{"role":"assistant","content":[{"type":"tool_use","id":"toolu_k","name":"made_up","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_k","content":"made up"}]}]}',
    // 5: every photo of these new messages is sent as an image, so their request is the one kept under 4.
    5: '{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p1, sent before and not yet in a recipe, shown to you once more:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cCBvbGRlcg=="}},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:40] elle: [photo p3]","cache_control":{"type":"ephemeral"}}]},{"role":"assistant","content":[{"type":"tool_use","id":"toolu_k","name":"made_up","input":{}}]},{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_k","content":"made up"}]}]}',
  } as Record<number, string>;

  it("photos taken out (v2.133): under 5 the model is told nothing — words without a mark, a message of that photo alone left out, an older message as it was — in the request kept here; under 4, as it was sent", () => {
    const [m1, m2, m3] = parts.messages;
    const out = (render: number): Parts => ({
      ...parts, earlier: [], toolResults: [], images: [parts.images[1]!], turnInputIds: ["m4", "m5", "m3"], photos: [...parts.photos, { id: "p4", original: 0 }],
      settings: { ...parts.settings, about: { ...parts.settings.about, render } },
      messages: [m1!, m2!, { id: "m4", who: "elle", text: "made-up words with it", at: "2026-12-21T19:38:00.000Z", photo_ids: ["p4"] },
        { id: "m5", who: "elle", text: "", at: "2026-12-21T19:39:00.000Z", photo_ids: ["p4"] }, m3!],
    });
    expect(JSON.stringify(buildRequest(out(5)))).toBe('{"model":"made-up-model","max_tokens":100,"output_config":{"effort":"low"},"system":[{"type":"text","text":"Made-up fixed part.","cache_control":{"type":"ephemeral"}},{"type":"text","text":"Made-up context."}],"tools":[],"tool_choice":{"type":"auto"},"messages":[{"role":"user","content":[{"type":"text","text":"Her thread before this turn, oldest first:\\n[2026-07-01 12:05] elle: made-up older words [photo p1] [photo not readable]\\n[2026-07-01 12:05] chat: A made-up older reply."},{"type":"text","text":"Photo p3, sent with her new messages:"},{"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":"bWFkZS11cA=="}},{"type":"text","text":"Her new messages, to answer now:\\n[2026-12-21 20:38] elle: made-up words with it\\n[2026-12-21 20:40] elle: [photo p3]","cache_control":{"type":"ephemeral"}}]}]}');
    expect(JSON.stringify(buildRequest(out(4)))).toContain("made-up words with it [photo p4]\\n[2026-12-21 20:39] elle: [photo p4]\\n");
  });

  it("fixed rows give the request kept beside this test for today's render", () => {
    expect(KEPT[RENDER], "RENDER was raised: keep the new request here, beside the old").toBeDefined();
    expect(JSON.stringify(buildRequest(parts))).toBe(KEPT[RENDER]);
  });

  it("leaves the rows it was handed as they were", () => {
    const before = JSON.stringify(parts);
    buildRequest(parts);
    expect(JSON.stringify(parts)).toBe(before);
  });

  it("writes Paris time by the EU's rule, summer and winter", () => {
    expect(parisTime("2026-03-29T00:59:00.000Z")).toBe("2026-03-29 01:59");
    expect(parisTime("2026-03-29T01:00:00.000Z")).toBe("2026-03-29 03:00");
    expect(parisTime("2026-10-25T00:59:00.000Z")).toBe("2026-10-25 02:59");
    expect(parisTime("2026-10-25T01:00:00.000Z")).toBe("2026-10-25 02:00");
    expect(parisTime("2026-12-31T23:30:00.000Z")).toBe("2027-01-01 00:30");
  });
});
