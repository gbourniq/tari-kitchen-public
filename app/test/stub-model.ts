// It stands in for the
// network under the real SDK, answers each call with the next scripted response, records what was sent, and fails the
// test if a call came unscripted or a scripted one never came. Every reply here is made up.

import { useFetchForTests } from "../src/model";
import { MODEL } from "../src/prompt";

/** One scripted answer; `wait` holds it back until the test lets it go (a turn still running). */
export type Step = { status?: number; body: unknown; headers?: Record<string, string>; wait?: Promise<unknown> };
/** `text`: the request's body exactly as the SDK sent it — what the replay proof compares (§17). */
export type Sent = { url: string; headers: Record<string, string>; body: Record<string, any>; text: string };

let active: { steps: Step[]; sent: Sent[]; unscripted: number } | null = null;

export const refuseFetch = (async (input: RequestInfo | URL) => {
  throw new Error(`outbound fetch refused in tests: ${input instanceof Request ? input.url : String(input)}`);
}) as typeof fetch;

export function stubModel(steps: Step[]) {
  const state = { steps: [...steps], sent: [] as Sent[], unscripted: 0 };
  active = state;
  useFetchForTests((async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const sent = await request.text();
    state.sent.push({ url: request.url, headers: Object.fromEntries(request.headers), body: JSON.parse(sent), text: sent });
    const step = state.steps.shift();
    if (!step) {
      state.unscripted += 1;
      throw new Error("unscripted model call");
    }
    await step.wait;
    return new Response(JSON.stringify(step.body), {
      status: step.status ?? 200, headers: { "content-type": "application/json", ...step.headers },
    });
  }) as typeof fetch);
  return state;
}

export function drainStub() {
  const state = active;
  active = null;
  useFetchForTests(refuseFetch);
  if (state && state.unscripted > 0) throw new Error(`${state.unscripted} unscripted model call(s)`);
  if (state && state.steps.length > 0) throw new Error(`${state.steps.length} scripted model call(s) never made`);
}

export const usage = { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };

export function message(content: unknown[], stop_reason = "end_turn") {
  return { id: "msg_made_up", type: "message", role: "assistant", model: MODEL, content, stop_reason, stop_sequence: null, usage };
}

export const text = (t: string) => ({ type: "text", text: t });
/** A thinking block as 5.6 may open a reply with: made up, with a made-up signature — it goes back as it came. */
export const thinking = (t = "Made-up thinking.") => ({ type: "thinking", thinking: t, signature: "made-up-signature" });
export const tool = (name: string, id: string, input: object) => ({ type: "tool_use", id, name, input });
/** A save_draft call as the strict schema makes it: every field present, null when not given. */
export const saveDraft = (id: string, input: Record<string, unknown>) => tool("save_draft", id, {
  recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null,
  photos: null, photos_in_her_order: false, later: null, remove: [], ...input,
});
export const apiError = (status: number, type: string, msg: string, headers?: Record<string, string>): Step =>
  ({ status, body: { type: "error", error: { type, message: msg } }, headers });
