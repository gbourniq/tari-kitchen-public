// One chat turn, end to end (design/architecture.md §6, §8; design/decisions.md): her photo and words stored before any call,
// the turn object's first call with the photo and save_draft, its second call on the tool's output, the reply read
// back; then each model failure of §6's table → its line and its alerte. The model is the strict stub; every reply
// below is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { costMicro, reservationMicro } from "../src/model";
import { MODEL, SYSTEM_PROMPT } from "../src/prompt";
import { WORDS } from "../src/words";
import { ME, addHerKey, alertes, call, chatLines, ended, fakeJpeg, JFIF, post, rows, send, turns } from "./helpers";
import { apiError, message, saveDraft, stubModel, text, thinking, usage, type Step } from "./stub-model";

beforeAll(() => addHerKey());

type Schema = { type?: unknown; anyOf?: unknown; properties?: Record<string, Schema>; items?: Schema; required?: string[] };
/** Every parameter of a schema, nested ones included: whether its type is a union, and whether it is optional. */
function parameters(schema: Schema): { union: boolean; optional: boolean }[] {
  return Object.entries(schema.properties ?? {}).flatMap(([name, p]) => [
    { union: Array.isArray(p.type) || Array.isArray(p.anyOf), optional: !(schema.required ?? []).includes(name) },
    ...parameters(p), ...(p.items ? parameters(p.items) : []),
  ]);
}

describe("the photo turn", () => {
  it("calls with the photo and save_draft, writes a brouillon, calls again on its output, and stores the reply", async () => {
    const stub = stubModel([
      { body: message([saveDraft("toolu_made_up_1", { title: "Made-up recipe", ingredients: [{ text: "1 made-up thing", unsure: false }] })], "tool_use") },
      { body: message([text("A made-up reply.")]) },
    ]);
    const photo = fakeJpeg(2048, 1536, [JFIF]);
    const { messageId, photoIds, turn } = await send("made-up words", photo);
    expect(turn).toMatch(/^[0-9a-f]{32}$/);

    const [first, second] = stub.sent;
    expect(first!.url).toBe("https://api.anthropic.com/v1/messages");
    // The SDK carries the key (1.1.0 sends it as a bearer token) and does no retry of its own.
    expect(first!.headers).toMatchObject({ authorization: `Bearer ${env.ANTHROPIC_API_KEY}`, "x-stainless-retry-count": "0" });
    expect(first!.body).toMatchObject({
      model: "claude-opus-5-6", max_tokens: 8000, output_config: { effort: "low" }, // the one id written out in a test
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
    });
    // The eight tools, each strict — the sixth the example recipes' (it spends no union), the seventh the five settings', the eighth her memories' (no union either); search_history waits for its script (§8).
    const tools = first!.body.tools as { name: string; strict: boolean; input_schema: Schema }[];
    expect(tools.map((t) => [t.name, t.strict])).toEqual(
      [["save_draft", true], ["find_recipe", true], ["prepare_withdrawal", true], ["prepare_restore", true], ["note_wish", true], ["example_recipes", true], ["propose_look", true], ["her_memories", true]]);
    // The request's budget (Anthropic's rules for strict tools, « Schema complexity limits »): counted on
    // the request AS SENT — every tool in it, and any schema its output is held to — since the model's stand-in
    // accepts anything and the real model refused every turn at 19 union-typed parameters. At most 16 parameters of a
    // union type (14 spent), 20 strict tools (8 used), and no optional parameter at all.
    const schemas = [...tools.filter((t) => t.strict).map((t) => t.input_schema), ...(first!.body.output_config?.format?.schema ? [first!.body.output_config.format.schema as Schema] : [])];
    const all = schemas.flatMap(parameters);
    const budget = { strict: tools.filter((t) => t.strict).length, unions: all.filter((p) => p.union).length, optional: all.filter((p) => p.optional).length };
    expect(budget.unions).toBeLessThanOrEqual(16);
    expect(budget.strict).toBeLessThanOrEqual(20);
    expect(tools.find((t) => t.name === "save_draft")!.input_schema.properties?.remove?.type).toBe("array"); // v2.74: always a list, never null — no union spent
    expect(budget).toEqual({ strict: 8, unions: 14, optional: 0 }); // as spent today: a change is seen here, and ruled first
    expect(tools.every((t) => t.strict)).toBe(true); // a tool that is not strict would escape the count: none is
    // The system prompt in two blocks: the fixed part, cached, then the live context (§8).
    expect(first!.body.system).toHaveLength(2);
    expect(first!.body.system[0]).toMatchObject({ text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } });
    expect(first!.body.system[1].text).toContain("Her notebook holds no recipe yet.");
    expect(first!.body.system[1].cache_control).toBeUndefined();
    expect(first!.body.stream).toBeUndefined();
    const image = first!.body.messages[0].content.find((b: { type: string }) => b.type === "image");
    expect(image.source).toEqual({ type: "base64", media_type: "image/jpeg", data: btoa(String.fromCharCode(...photo)) });
    expect(JSON.stringify(first!.body.messages)).toContain("made-up words");

    // The second call carries call 1's answer unchanged, then the tool's result first in the next user message (§8).
    expect(second!.body.messages).toHaveLength(3);
    expect(second!.body.messages[1]).toMatchObject({ role: "assistant", content: [{ type: "tool_use", id: "toolu_made_up_1" }] });
    const result = second!.body.messages[2].content[0];
    expect(result).toMatchObject({ type: "tool_result", tool_use_id: "toolu_made_up_1" });
    const saved = JSON.parse(result.content);
    expect(saved).toMatchObject({ version: 1, state: "brouillon" });
    expect(saved.missing.map((m: { field: string }) => m.field)).toEqual(["steps", "serves", "time", "tip", "story"]);
    // One cache breakpoint in the messages, on the last block of the run's FIRST message, in every
    // call: what the first call sent is in the second byte for byte, its marker included, and nothing after is marked.
    for (const sent of [first!, second!]) {
      expect(sent.body.messages[0].content.at(-1).cache_control).toEqual({ type: "ephemeral" });
      expect(JSON.stringify(sent.body.messages).split("cache_control").length - 1).toBe(1);
    }
    expect(JSON.stringify(second!.body.messages[0])).toBe(JSON.stringify(first!.body.messages[0]));
    // No thinking field, no sampling parameter, no prefill: the request's keys are these and no other.
    for (const sent of [first!, second!]) {
      expect(Object.keys(sent.body).sort()).toEqual(["max_tokens", "messages", "model", "output_config", "system", "tool_choice", "tools"]);
      expect(sent.body.messages.at(-1).role).toBe("user");
    }
    expect(JSON.stringify(first!.body)).not.toContain("nullable");

    const [recipe] = await rows("SELECT * FROM recipe WHERE id = ?", saved.id);
    expect(recipe).toMatchObject({ state: "brouillon", latest_version: 1, published_version: null, ever_published: 0, slug: null });
    const [version] = await rows<{ body: string }>("SELECT * FROM recipe_version WHERE recipe_id = ?", saved.id);
    expect(version).toMatchObject({ n: 1, made_by: "tool", turn_id: turn });
    expect(JSON.parse(version!.body)).toMatchObject({
      title: "Made-up recipe", ingredients: [{ text: "1 made-up thing", unsure: false }], steps: [], photos: [],
    });
    expect(JSON.parse(version!.body)).not.toHaveProperty("words"); // her messages are kept beside, never in a version
    expect(JSON.parse(version!.body)).not.toHaveProperty("later"); // the counts are events, never in a body
    // The card « Voici la recette », open, on that version; and the turn's tie to the recipe (§5, §8).
    expect(await rows("SELECT kind, version, state, turn_id FROM card WHERE recipe_id = ?", saved.id))
      .toEqual([{ kind: "recette", version: 1, state: "ouverte", turn_id: turn }]);
    expect(await rows("SELECT recipe_id, how FROM turn_recipe WHERE turn_id = ?", turn)).toEqual([{ recipe_id: saved.id, how: "save_draft" }]);

    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await chatLines(turn)).toEqual([{ text: "A made-up reply.", fixed_id: null }]);
    const calls = await rows<Record<string, any>>("SELECT * FROM model_call WHERE turn_id = ? ORDER BY n", turn);
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c).toMatchObject({ model: MODEL, cost_micro: costMicro(usage as never), status: 200, error_kind: null });
      expect(c.closed_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      expect(c.reserved_micro).toBeGreaterThan(8000 * 20);
      expect(JSON.parse(c.message_ids)).toEqual([messageId]);
      expect(JSON.parse(c.photo_ids)).toEqual(photoIds);
      expect(c).toMatchObject({ run: 1, commit_sha: "0000000000000000000000000000000000000000" });
      expect(c.request_sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.parse(c.reply).length).toBeGreaterThan(0);
    }
    expect(JSON.parse(calls[1]!.tool_results)).toEqual([expect.objectContaining({ tool_use_id: "toolu_made_up_1" })]);
    expect(await rows("SELECT sha256 FROM system_prompt WHERE sha256 = ?", calls[0]!.system_sha256)).toHaveLength(1);

    // Read back on her return (§6): the turn's status and what the chat wrote for it.
    expect(await (await call(`${ME}api/turn/${turn}`)).json()).toEqual({ status: "fait" });
    const read = await (await call(`${ME}api/thread`)).json<{ messages: { text: string }[] }>();
    expect(read.messages.at(-1)).toMatchObject({ who: "chat", text: "A made-up reply." });
    // One clock (§8): the attempt's timeout is the turn's time left less 10 s — close to 290 s on a fresh turn.
    const seconds = Number(first!.headers["x-stainless-timeout"]);
    expect(seconds).toBeGreaterThan(280);
    expect(seconds).toBeLessThanOrEqual(290);
  });

  it("sends the earlier thread as text — an older photo as « [photo <id>] » — and no image of it, once her next three turns have shown it again (v2.24)", async () => {
    const stub = stubModel(["one", "two", "three", "four", "five"].map((n) => ({ body: message([text(`Made-up reply ${n}.`)]) })));
    const earlier = await send("an earlier made-up message", fakeJpeg(800, 600, [JFIF]));
    await send("a later made-up message");
    // No recipe holds it yet: it goes again with her next three turns, and then no further.
    const again = `Photo ${earlier.photoIds[0]}, sent before and not yet in a recipe, shown to you once more:`;
    expect(JSON.stringify(stub.sent[1]!.body.messages[0].content)).toContain(again);
    for (let i = 0; i < 3; i++) await send("a made-up message after that");
    const content = stub.sent[4]!.body.messages[0].content as { type: string }[];
    expect(JSON.stringify(content)).not.toContain(again);
    const said = JSON.stringify(content);
    expect(said).toContain("an earlier made-up message");
    expect(said).toContain(`[photo ${earlier.photoIds[0]}]`);
    expect(said).toContain("Made-up reply one.");
  });

  it("her message sent again under the same id writes nothing and makes no second paid answer", async () => {
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    const { messageId } = await send("made-up words");
    const again = await post(`${ME}api/message`, { id: messageId, text: "made-up words", photo_ids: [] });
    expect(await again.json()).toEqual({ stored: true, turn: null });
    await turns().idle();
    expect(await rows("SELECT 1 FROM message WHERE id = ?", messageId)).toHaveLength(1);
    expect(await rows("SELECT 1 FROM turn_input WHERE message_id = ?", messageId)).toHaveLength(1);
  });

  it("a tool call that fails returns is_error and the loop goes on", async () => {
    const stub = stubModel([
      { body: message([saveDraft("toolu_bad", { title: "" })], "tool_use") },
      { body: message([text("A made-up reply.")]) },
    ]);
    const { turn } = await send("made-up words");
    expect(stub.sent[1]!.body.messages[2].content[0]).toMatchObject({ type: "tool_result", is_error: true });
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(0);
  });
});

describe("when the model fails (§6, the failures' table)", () => {
  it("an overloaded answer is retried after 0.5 s, before any answer: one model_call row per attempt", async () => {
    stubModel([apiError(529, "overloaded_error", "made up"), { body: message([text("A made-up reply.")]) }]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await rows("SELECT error_kind, status FROM model_call WHERE turn_id = ? ORDER BY n", turn))
      .toEqual([{ error_kind: "overloaded", status: 529 }, { error_kind: null, status: 200 }]);
  });

  it("after two retries a passing failure ends the turn: err.chat, her message kept, one alerte", async () => {
    stubModel([apiError(529, "overloaded_error", "made up"), apiError(500, "api_error", "made up"), apiError(529, "overloaded_error", "made up")]);
    const { turn, messageId } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "overloaded" });
    expect(await chatLines(turn)).toEqual([{ text: WORDS["err.chat"], fixed_id: "err.chat" }]);
    expect(await alertes(turn)).toEqual([{ cause: "overloaded", passing: true }]);
    expect(await rows("SELECT 1 FROM message WHERE id = ? AND who = 'elle'", messageId)).toHaveLength(1);
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", turn)).toHaveLength(3);
  });

  it("the reservation of a photo call is what it was: the body's bytes less its images' characters — counted now without a second copy of the body (v2.86, M2)", async () => {
    const stub = stubModel([{ body: message([text("A made-up reply — with a dash, « quotes » and an é.")]) }]);
    const { turn } = await send("made-up words — é", fakeJpeg(1024, 768, [JFIF]));
    const sent = stub.sent[0]!;
    const imageChars = (sent.body.messages[0].content as { type: string; source?: { data: string } }[]).reduce((sum, b) => sum + (b.type === "image" ? b.source!.data.length : 0), 0);
    expect(imageChars).toBeGreaterThan(0);
    const [row] = await rows<{ reserved_micro: number }>("SELECT reserved_micro FROM model_call WHERE turn_id = ?", turn);
    expect(row!.reserved_micro).toBe(reservationMicro(new TextEncoder().encode(sent.text).byteLength - imageChars, [{ width: 1024, height: 768 }], 8000));
  });

  it("a reply that opens with thinking: the text after it is the reply; before a tool call, the block goes back unchanged and in its place (v2.75)", async () => {
    const thought = thinking("Made-up thinking before the save.");
    const stub = stubModel([
      { body: message([thought, saveDraft("toolu_think", { title: "Made-up recipe after a thought" })], "tool_use") },
      { body: message([thinking(), text("A made-up reply after thinking.")]) },
    ]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await chatLines(turn)).toEqual([{ text: "A made-up reply after thinking.", fixed_id: null }]);
    expect(stub.sent[1]!.body.messages[1]).toEqual({ role: "assistant", content: [thought, expect.objectContaining({ type: "tool_use", id: "toolu_think" })] });
    expect(JSON.stringify(stub.sent[1]!.body.messages[1].content[0])).toBe(JSON.stringify(thought)); // byte for byte, signature included
    expect(JSON.stringify(stub.sent[1]!.body.messages[0])).toBe(JSON.stringify(stub.sent[0]!.body.messages[0]));
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(1);
  });

  it("thinking alone after a tool's result, no text: « empty reply » as before, the saved card kept (v2.75 (4))", async () => {
    stubModel([{ body: message([saveDraft("toolu_kept", { title: "Made-up recipe, kept" })], "tool_use") }, { body: message([thinking()]) }]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "empty reply" });
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(1);
  });

  it("schema_enforcement_failed: the output discarded whole — no tool run, no word shown — a passing failure, one call, one alerte (v2.75 (4))", async () => {
    stubModel([{ body: message([text("Made-up words never shown."), saveDraft("toolu_bad", { title: "Made-up recipe never saved" })], "schema_enforcement_failed") }]);
    const { messageId, turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "schema_enforcement_failed" });
    expect(await chatLines(turn)).toEqual([{ text: WORDS["err.chat"], fixed_id: "err.chat" }]);
    expect(await alertes(turn)).toEqual([{ cause: "schema_enforcement_failed", passing: true }]);
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(0);
    expect(await rows("SELECT 1 FROM model_call WHERE turn_id = ?", turn)).toHaveLength(1);
    expect(await rows("SELECT 1 FROM message WHERE id = ? AND who = 'elle'", messageId)).toHaveLength(1);
    const drawn = await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null; retry: string | null }[] }>();
    expect(drawn.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: turn }); // « Réessayer »
  });

  it("a tool block in a reply that did not stop at tool_use is never run; a reply is shown only at end_turn", async () => {
    stubModel([{ body: message([text("A made-up reply."), saveDraft("toolu_stray", { title: "Made-up recipe never saved" })]) }]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "fait", error_kind: null });
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(0);
  });

  const neverRetried: [string, Step, string][] = [
    ["a model refusal", { body: message([], "refusal") }, "refusal"],
    ["the context window exceeded", { body: message([text("Made-up words never shown.")], "model_context_window_exceeded") }, "stop model_context_window_exceeded"],
    ["a stop sequence nobody sent", { body: message([text("Made-up words never shown.")], "stop_sequence") }, "stop stop_sequence"],
    ["a stop the loop does not know", { body: message([text("Made-up words never shown.")], "made_up_stop") }, "stop made_up_stop"],
    ["the workspace's limit", apiError(400, "invalid_request_error", "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01."), "workspace_limit"],
    ["the tier's cap", { status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "made up", details: { error_code: "enforced_spend_limit_reached" } } } }, "tier_cap"],
    ["a used-up credit", apiError(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."), "credit_out"],
    ["a refused key", apiError(401, "authentication_error", "made up"), "auth"],
  ];
  it.each(neverRetried)("%s: one call, never retried; err.chat, and an alerte naming it, not passing", async (_, step, kind) => {
    stubModel([step]);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: kind });
    expect((await chatLines(turn)).map((l) => l.fixed_id)).toEqual(["err.chat"]);
    expect(await alertes(turn)).toEqual([{ cause: kind, passing: false }]);
  });

  it("the six-call cap with no reply: what was saved stays, err.chat, one alerte", async () => {
    const asks = Array.from({ length: 6 }, (_, i): Step => ({
      body: message([saveDraft(`toolu_${i}`, { title: `Made-up recipe ${i}` })], "tool_use"),
    }));
    stubModel(asks);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "six appels, message gardé" });
    expect(await rows("SELECT 1 FROM recipe_version WHERE turn_id = ?", turn)).toHaveLength(5);
    expect(await alertes(turn)).toEqual([{ cause: "six appels, message gardé", passing: true }]);
  });

  it("the six-call cap with words beside the tools: they are not shown as a reply, what the sixth asked for was never done (v2.206; what comes next: six-calls.test.ts)", async () => {
    const asks = Array.from({ length: 6 }, (_, i): Step => ({
      body: message([text(`Made-up text ${i}.`), saveDraft(`toolu_${i}`, { title: `Made-up ${i}` })], "tool_use"),
    }));
    stubModel(asks);
    const { turn } = await send("made-up words");
    expect(await ended(turn)).toEqual({ status: "échoué", error_kind: "six appels, message gardé" });
    expect((await chatLines(turn)).map((l) => l.fixed_id)).toEqual(["err.chat"]);
    expect(await alertes(turn)).toEqual([{ cause: "six appels, message gardé", passing: true }]);
  });
});
