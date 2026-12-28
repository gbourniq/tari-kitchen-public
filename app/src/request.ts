// The one request builder (design/architecture.md §8, « One builder, and the replay »): a pure module — no clock, no
// binding, no secret, no import that runs — that takes row-shaped parts and returns the request handed to the SDK.
// The loop calls it on what it has just written; a replay calls it on the same rows, from the database or from
// backup/ alone, and gets the same object, whose JSON's SHA-256 is `model_call.request_sha256`.
// RENDER is the number of this file's rule: it goes up whenever the same rows would give another request
// (test/replay.test.ts holds it against a request kept beside the test).

import type Anthropic from "@anthropic-ai/sdk";

// 4: the same rows give another request where her thread holds the welcome's « Parler » line — the rows'
// reader (data.ts, `requestParts`) sends it in the keyboard's wording, for the calls whose settings say 4 or more; a
// call kept under 3 is rebuilt as it was sent.
// 5: a photo of the messages being answered that is not sent as an image was taken out of her thread before
// a retry; the model is told nothing of it: no mark, and a message left with no words and no photo is not sent.
// Read from the call's own `photo_ids`, so a replay never depends on today's state.
export const RENDER = 5;

/** A `call_settings` row's JSON: `request` enters the request as it is; `about` says who built and sent it. */
export type Settings = {
  request: {
    model: string;
    max_tokens: number;
    output_config: Anthropic.OutputConfig;
    tool_choice: Anthropic.ToolChoice;
    tools: Anthropic.Tool[];
  };
  about: { provider: string; sdk: string; render: number };
};

export type MessageRow = { id: string; who: string; text: string; at: string; photo_ids: string[] };

export type Parts = {
  settings: Settings;
  /** The fixed system text (`system_prompt`) and the run's live context (`turn_context`). */
  system: string;
  context: string;
  /** The message rows `model_call.message_ids` names, in that order: the thread, then what this run answers. */
  messages: MessageRow[];
  /** The `turn_input` rows of the call's turn: the trailing messages among them are the ones this run answers. */
  turnInputIds: string[];
  /** The `photo` rows of every photo those messages name. */
  photos: { id: string; original: number }[];
  /** The photos `model_call.photo_ids` names, in that order, with their bytes. */
  images: { id: string; base64: string }[];
  /** Each earlier call of the same turn and run that asked for a tool: its reply, and the tool results it was opened with. */
  earlier: { reply: Anthropic.ContentBlockParam[]; tool_results: Anthropic.ToolResultBlockParam[] }[];
  /** The tool results this call was opened with. */
  toolResults: Anthropic.ToolResultBlockParam[];
};

/** Paris time to the minute, by the EU's rule (summer time from the last Sunday of March to that of October, 01:00 UTC). */
export function parisTime(iso: string): string {
  const t = Date.parse(iso);
  const year = new Date(t).getUTCFullYear();
  const lastSunday = (month: number) => {
    const end = new Date(Date.UTC(year, month + 1, 0, 1));
    return end.getTime() - end.getUTCDay() * 86_400_000;
  };
  const hours = t >= lastSunday(2) && t < lastSunday(9) ? 2 : 1;
  return new Date(t + hours * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
}

export function buildRequest(p: Parts): Anthropic.MessageCreateParamsNonStreaming {
  const original = new Map(p.photos.map((photo) => [photo.id, photo.original !== 0]));
  // In the text a photo reads « [photo <id>] », one kept as an original `[photo not readable]` (§6, §8); only this
  // run's photos, and those carried once from the turn before, are sent as images.
  const sent = new Set(p.images.map((image) => image.id));
  const takenOut = (id: string) => p.settings.about.render >= 5 && original.get(id) === false && !sent.has(id);
  const line = (m: MessageRow) => {
    const marks = m.photo_ids.map((id) => (original.get(id) === false ? `[photo ${id}]` : "[photo not readable]"));
    return `[${parisTime(m.at)}] ${m.who}: ${[m.text, ...marks].filter(Boolean).join(" ")}`;
  };
  const taken = new Set(p.turnInputIds);
  let split = p.messages.length;
  while (split > 0 && taken.has(p.messages[split - 1]!.id)) split -= 1;
  const thread = p.messages.slice(0, split);
  const fresh = p.messages.slice(split).flatMap((m) => {
    const photo_ids = m.photo_ids.filter((id) => !takenOut(id));
    return photo_ids.length < m.photo_ids.length && !photo_ids.length && !m.text.trim() ? [] : [{ ...m, photo_ids }];
  });

  const first: Anthropic.ContentBlockParam[] = [];
  if (thread.length) first.push({ type: "text", text: `Her thread before this turn, oldest first:\n${thread.map(line).join("\n")}` });
  // A photo is labelled by whether its message is one this run answers: one of an earlier message is shown
  // once more because no recipe holds it yet.
  const own = new Set(fresh.flatMap((m) => m.photo_ids));
  for (const image of p.images) {
    first.push({ type: "text", text: own.has(image.id) ? `Photo ${image.id}, sent with her new messages:` : `Photo ${image.id}, sent before and not yet in a recipe, shown to you once more:` });
    first.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.base64 } });
  }
  first.push({
    type: "text",
    text: fresh.length ? `Her new messages, to answer now:\n${fresh.map(line).join("\n")}`
      : "She sent no new message: she tapped a line of her list (see the context).",
  });

  // The second cache breakpoint (§8, « Caching »; design/decisions.md, v2.75 (2)): on the last block of the run's FIRST message — her
  // thread, her photos, her new words — and there in every call of the run. Nothing sent in an earlier call ever
  // changes, its marker included; what follows — a tool's call and its result — is never marked.
  const firstEnd = first[first.length - 1]!;
  first[first.length - 1] = { ...firstEnd, cache_control: { type: "ephemeral" } } as Anthropic.ContentBlockParam;

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: first }];
  p.earlier.forEach((call, i) => {
    messages.push({ role: "assistant", content: call.reply });
    messages.push({ role: "user", content: [...(p.earlier[i + 1]?.tool_results ?? p.toolResults)] });
  });
  const r = p.settings.request;
  return {
    model: r.model,
    max_tokens: r.max_tokens,
    output_config: r.output_config,
    // The other breakpoint: after the tools and the fixed system part; the live context follows it, uncached.
    system: [
      { type: "text", text: p.system, cache_control: { type: "ephemeral" } },
      { type: "text", text: p.context },
    ],
    tools: r.tools,
    tool_choice: r.tool_choice,
    messages,
  };
}
