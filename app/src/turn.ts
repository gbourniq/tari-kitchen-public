// The turn object (design/architecture.md §6, §8): the Worker opens the turn row, hands its id here and answers at
// once; the object runs the loop whether her page is open or not. The guard, one turn at a time, a test hook; dropped: per-person
// binding, consent, summaries, the card registry, streaming — and the watchdog alarm: every read of a turn
// already freezes one past its limit (data.freezeStuckTurns).
// One object for every turn, under one fixed name; it keeps no word of hers (§2).
// A turn is one run: it answers the messages it took. What she sent while it ran is answered by a turn of its own,
// opened as this one ends (§6, « One turn at a time »). Every call's request is built from
// the rows just written, by the one builder a replay uses (request.ts).

import { DurableObject } from "cloudflare:workers";
import type Anthropic from "@anthropic-ai/sdk";
import { capMicro } from "./cap";
import * as data from "./data";
import { tellHim, tellProblems } from "./him";
import { newId, sha256Hex } from "./ids";
import { SIX_KEPT, isPassing } from "./kinds";
import { forContext } from "./memory-held";
import { RETRY_WAITS_MS, callModel, costMicro, failureOf, reservationMicro, type Failure } from "./model";
import { MAX_TOKENS, MODEL, SYSTEM_PROMPT, contextText, settings } from "./prompt";
import * as recipes from "./recipes";
import { buildRequest } from "./request";
import { runTool, type RunFacts } from "./tools";
import { wishFacts } from "./wish-card";
import { WORDS } from "./words";

export const TURN_OBJECT_NAME = "turns";
/** At most six calls a run (§8): every answer of the model counts, a discarded one too; a retried attempt does not. */
const MAX_CALLS = 6;
/** The last 30 messages go as text (§8, « What is sent each turn »). */
const CONTEXT_MESSAGES = 30;
/** Images in one request, at most (§8, v2.21): her new photos, and before them those carried from the turn before. */
const MAX_IMAGES = 10;
/**
 * One clock (§8, « One clock, not two »): an attempt's timeout is the turn's time left less this margin, so it ends
 * before the turn's limit does; and no call starts with less than MIN_LEFT_MS left — the turn fails in passing instead.
 */
const CLOCK_MARGIN_MS = 10_000;
const MIN_LEFT_MS = 20_000;

class TurnFailure extends Error {
  constructor(readonly failure: Failure) {
    super(failure.kind);
  }
}

const refused = (kind: string): TurnFailure =>
  new TurnFailure({ kind, passing: isPassing(kind), retry: false, status: null, waitMs: 0, detail: kind });

/** What every call of one run shares. */
type Run = {
  turnId: string; run: number; deadline: number; systemSha: string; contextSha: string; settingsSha: string;
  messageIds: string[]; photoIds: string[]; sizes: { width: number; height: number }[]; images: Map<string, string>;
  /** The turn's count of `model_call` rows, attempts included: each row's `n`. */
  rows: { n: number };
};

export class TurnObject extends DurableObject<Env> {
  /** The turns handed here, answered one after the other: a turn handed while the last one writes its end waits. */
  private queue: Promise<void> = Promise.resolve();

  /** Takes a turn the Worker opened and returns at once; the loop runs on. */
  async run(turnId: string): Promise<void> {
    this.queue = this.queue.then(() => this.answer(turnId)).catch((e) => {
      console.error("turn queue", e instanceof Error ? e.message : String(e));
    });
    this.ctx.waitUntil(this.queue.then(() => this.alarm()));
    // A message for him waits for the end of the turn that noted it: told here too, her page open or not.
    this.ctx.waitUntil(this.queue.then(() => tellHim(this.env)).catch((e) => console.error("tell him", e instanceof Error ? e.message : String(e))));
  }

  /**
   * He is told of what does not work for her as the turn that noted it ends, her page open or not; what
   * the five minutes hold back, or a send that failed, is tried again at its time by this object's alarm. Nothing of
   * her turn waits for it, and where he is not told — no setting, or no bot — no alarm is ever set.
   */
  async alarm(): Promise<void> {
    try {
      const { again } = await tellProblems(this.env);
      if (again !== null) await this.ctx.storage.setAlarm(Date.now() + again);
    } catch (e) {
      console.error("tell problems", e instanceof Error ? e.message : String(e));
    }
  }

  /** The tests' hook: resolves when every turn handed here has ended. */
  async idle(): Promise<void> {
    await this.queue;
  }

  /** One run a turn. A turn that ends while a message of hers waits is `fait`, and the turn opened for
   * what waits — in the same batch of writes — is answered next, here, on its own five minutes. Which messages a turn
   * answers is read from its rows, written at its opening: nothing of it is kept in this object's memory.
   */
  private async answer(first: string): Promise<void> {
    for (let turnId: string | null = first; turnId;) turnId = await this.oneTurn(turnId);
  }

  /** One turn, to its end; the turn opened for what waited meanwhile, if one was. */
  private async oneTurn(turnId: string): Promise<string | null> {
    try {
      const turn = await data.turnRow(this.env, turnId);
      if (!turn || turn.status !== "en cours") return null;
      if (!this.env.ANTHROPIC_API_KEY) throw refused("clé absente");
      const deadline = Date.parse(turn.started_at) + data.TURN_LIMIT_MS;
      const end = await this.oneRun(turnId, 1, deadline, await data.turnInputIds(this.env, turnId), { n: 0 });
      // The first turn after an opening: the app's own recall of one unpublished change (§6), after the reply — never the
      // model's to raise, and never a reason to fail the turn that answers her: what goes wrong with it leaves it unsaid. Asked at every turn that ends with its reply: the recall itself decides whether this is the
      // quiet moment for it — nothing waiting, no recipe changed, no « Corriger » answered — and says it once an opening. Written WITH the reply: a page that sees the turn ended reads both in one answer.
      const unsaid = (e: unknown) => { console.error("recall", e instanceof Error ? e.message : String(e)); return null; };
      const after = await recipes.recall(this.env, WORDS["todo.remind"], { id: turnId, corrected: end.corrected }).catch(unsaid);
      const ended = await data.endRun(this.env, turnId, end.text, end.fixedId, after).catch((e) => {
        if (!after) throw e;
        unsaid(e);
        return data.endRun(this.env, turnId, end.text, end.fixedId);
      });
      return ended.next;
    } catch (e) {
      const f = e instanceof TurnFailure ? e.failure : failureOf(e);
      if (!(e instanceof TurnFailure)) console.error("turn", f.kind, f.detail);
      await data.endTurn(this.env, turnId, f.kind === "cut" ? "coupé" : "échoué", f.kind, f.passing);
      return null;
    }
  }

  /** One run: its context and messages written and named, then the tool loop, to the reply that ends it. */
  private async oneRun(turnId: string, run: number, deadline: number, inputIds: string[], rows: { n: number }):
    Promise<{ text: string; fixedId: string | null; opening: boolean; corrected: boolean }> {
    const env = this.env;
    const now = new Date().toISOString();
    const { thread, inputs } = await data.runMessages(env, inputIds, CONTEXT_MESSAGES);
    const fresh = (await data.photoRows(env, inputs.flatMap((m) => m.photo_ids))).filter((p) => p.original === 0 && !p.taken_out && p.width && p.height);
    // Before them, the photos of the turn before that no recipe holds yet, shown once more (§8, v2.21): ten images at most. Every photo of a message being answered is an image — its turn was opened within the bound; the
    // photos carried from earlier turns take only the room left under ten, never less than none.
    const photos = [...(await data.carriedPhotos(env, turnId, inputIds, Math.max(0, MAX_IMAGES - fresh.length))), ...fresh];
    const hers = await forContext(env, turnId); // of her memories, how many: never a word
    const [all, facts, corrected, wishes] = await Promise.all([recipes.recipes(env), data.runFacts(env, turnId, inputIds, hers.unsaid), recipes.correcting(env), wishFacts(env, turnId, hers.unsaid)]);
    const tapped = facts.tapped ? all.find((r) => r.id === facts.tapped!.recipe_id) : undefined;
    // Not a recipe withdrawn since the touch: there is nothing of it to correct, nor to ask about.
    const about = all.find((r) => r.id === corrected?.recipe && r.state !== "retirée") ?? null;
    const question = corrected?.question ? about : null, shown = question?.published_version;
    const context = contextText({
      now, recipes: all, todo: recipes.todoOf(all).length, firstSinceOpening: facts.firstSinceOpening, saved: [...facts.saved, ...hers.saved], memories: hers.counts,
      tapped: tapped ? { recipe: tapped, field: facts.tapped!.field } : null,
      correcting: question ? null : about, question,
      online: question && shown && question.latest_version > shown ? (await recipes.versionBody(env, question.id, shown))?.body : null,
      wishes, fixing: corrected?.wish ?? null,
      // Her reason as the words of the row she touched; « Autre chose… » gives none — she says it herself.
      thumbDown: facts.thumbDown ? {
        reply: facts.thumbDown.reply,
        reason: facts.thumbDown.reason && facts.thumbDown.reason !== "other" ? (WORDS as Record<string, string>)[`avis.${facts.thumbDown.reason}`] ?? null : null,
      } : null,
    });
    const kept = { json: JSON.stringify(settings(MAX_TOKENS)), sha: "" };
    kept.sha = await sha256Hex(kept.json);
    const state: Run = {
      turnId, run, deadline, systemSha: await sha256Hex(SYSTEM_PROMPT), contextSha: await sha256Hex(context),
      settingsSha: kept.sha,
      messageIds: [...thread, ...inputs].map((m) => m.id), photoIds: photos.map((p) => p.id),
      sizes: photos.map((p) => ({ width: p.width!, height: p.height! })), images: new Map(), rows,
    };
    await data.keepCallTexts(env, { sha: state.systemSha, text: SYSTEM_PROMPT }, { sha: state.contextSha, text: context }, kept);
    const facts4tools: RunFacts = {
      turnId, photoIds: state.photoIds, messageId: inputs.at(-1)?.id ?? null, now, fixing: corrected?.wish ?? null,
    };

    let toolResults: Anthropic.ToolResultBlockParam[] = [];
    let lastText = "";
    // `relayed`: her message for him is noted, and the site says so FIRST in the reply that closes the turn,
    // once, so that a question about a memory ends it.
    // `noted`: a step on her memories left her agent something to say or to do beside its sentence.
    // `done`: a step of this turn, of this answer or an earlier one, did something she must be told of; reading a recipe or a list is not one.
    // `failed`: the last such step was refused, or could not be written.
    // `wrote`: a step of any answer did it, not only tried: a save refused is none.
    let relayed = false, noted = false, done = false, failed = false, wrote = false;
    // The reply this turn may already end on, its steps all made, while her agent is asked for a sentence more: a call that
    // fails then, or has nothing to say, never undoes it.
    let ready: { text: string; fixedId: string | null; opening: boolean; corrected: boolean } | null = null;
    const withRelay = (text: string) => (relayed ? [WORDS["wish.relay"], text.replace(WORDS["wish.relay"], "").trim()].filter(Boolean).join("\n\n") : text);
    let closing = false; // the same save refused twice: one more call, for her reply only
    for (let n = 1; n <= MAX_CALLS; n++) {
      const reply = await this.call(state, toolResults).catch((e) => { if (ready) return null; throw e; });
      if (!reply) return ready!;
      const stopped: string | null = reply.stop_reason;
      if (ready && stopped !== "tool_use" && (stopped !== "end_turn" || !textOf(reply.content))) return ready;
      // An output the provider could not hold to a tool's schema: discarded whole — no tool run, no
      // word shown — and the turn fails in passing: her message kept, « Réessayer », one alerte; no loop of ours.
      if (stopped === "schema_enforcement_failed") throw refused("schema_enforcement_failed");
      lastText = textOf(reply.content) || lastText;
      if (stopped === "tool_use") {
        if (n === MAX_CALLS || closing) break; // the sixth call asked for more, or a tool again after the same save refused twice: below
        ready = null; // what follows is a new step: its own end
        // Every step of the answer is run, a memory kept or corrected first, so that what the others write is compared
        // with it; the rest in the order asked — `to_recipe` after a save written ahead of it, or that save would undo
        // the copy. The results go back in the order they were asked for.
        const asked = reply.content.filter((block) => block.type === "tool_use"), results = new Map<string, Anthropic.ToolResultBlockParam>();
        const hers = (block: Anthropic.ToolUseBlock) => block.name === "her_memories" && ["keep", "change"].includes(String((block.input as { action?: unknown } | null)?.action));
        const reads = (block: Anthropic.ToolUseBlock) => block.name === "find_recipe" || (["her_memories", "example_recipes"].includes(block.name) && (block.input as { action?: unknown } | null)?.action === "list");
        let ends = false, asks = false;
        for (const block of [...asked.filter(hers), ...asked.filter((b) => !hers(b))]) {
          const outcome = await runTool(env, block, facts4tools);
          results.set(block.id, outcome.result);
          if (outcome.end) ends = relayed = true;
          else if (!outcome.closed) { asks = true; done ||= !reads(block); }
          wrote ||= !reads(block) && outcome.result.is_error !== true;
          if (!outcome.end && !reads(block)) failed = outcome.result.is_error === true;
          if (outcome.closed === "noted") noted = true;
          if (outcome.last) closing = true;
        }
        toolResults = asked.map((block) => results.get(block.id)!);
        // `wish.relay` ends the turn with no further call, before the sentence on a memory if there is one: only when every
        // other step of this answer is one on her memories that gave its sentence and nothing more to do. A search, a list,
        // a save, a step that failed, a memory still to leave its recipe, two sentences: her agent then speaks, and the
        // relay opens its reply. The same when a step of an earlier answer did something (`done`): a quantity put in a
        // recipe and then a word for him are both told. No step is lost without a word.
        const said = [...new Set(facts4tools.sentences?.values())];
        if (ends && !asks && !noted && !failed && said.length <= 1 && said[0] !== null) {
          ready = { text: said[0] ? withRelay(said[0]) : WORDS["wish.relay"], fixedId: said[0] ? null : "wish.relay", opening:facts.firstSinceOpening, corrected: corrected !== null };
          if (!done) return ready;
        }
        continue;
      }
      // Any other end is never a passing failure (§8, « Stops »): a reply cut at `max_tokens` is discarded whole.
      // A reply is shown only at `end_turn`: `model_context_window_exceeded` and any stop this loop does not
      // know end the turn failed, with no button.
      if (stopped === "refusal") throw refused("refusal");
      if (stopped !== "end_turn") throw refused(`stop ${stopped}`);
      if (!lastText) throw refused("empty reply");
      return { text: withRelay(lastText), fixedId: null, opening: facts.firstSinceOpening, corrected: corrected !== null };
    }
    if (ready) return ready;
    // The six-call cap (§6; v2.206): the tool the sixth asked for was never run, so what it wrote beside it may say as done
    // what is not. Her message is kept, with « Réessayer »; what was saved stays; an alerte.
    // The same end for a turn that would not stop asking for a save refused twice: it never runs on to the cap.
    const cause = closing ? "sauvegarde refusée" : "six appels";
    if (closing) await data.addEvent(env, "alerte", { cause }, null, turnId); // the other end is told by the turn's own alerte
    // Stopped there again with nothing done: no third try of the same, or this message would weigh on each later one.
    if (!closing) throw refused(wrote || !(await data.stoppedAtSix(env, turnId)) ? SIX_KEPT : cause);
    if (!lastText) throw refused(cause);
    return { text: withRelay(lastText), fixedId: null, opening: facts.firstSinceOpening, corrected: corrected !== null };
  }

  /** One call, with its own retries before any answer (§6); each attempt a model_call row, reserved under the cap. */
  private async call(run: Run, toolResults: Anthropic.ToolResultBlockParam[]): Promise<Anthropic.Message> {
    const spec: data.CallSpec = {
      turnId: run.turnId, run: run.run, n: run.rows.n + 1, systemSha: run.systemSha, settingsSha: run.settingsSha,
      contextSha: run.contextSha, messageIds: run.messageIds, photoIds: run.photoIds, toolResults,
    };
    // Built from the rows, after they are written, and sent as it is: no field is added beside it (§8).
    const parts = await data.requestParts(this.env, spec, run.images);
    const request = buildRequest(parts);
    const body = JSON.stringify(request);
    const requestSha = await sha256Hex(body); // the one pass over the whole body, images included
    // The text's bytes, counted WITHOUT a second copy of the body: the request serialised with its images'
    // data left out — the same figure as the body's bytes less the images' characters, which are one byte each.
    const lean = JSON.stringify(request, function (this: unknown, key, value) {
      return key === "data" && (this as { type?: unknown } | null)?.type === "base64" ? "" : value;
    });
    const reservedMicro = reservationMicro(new TextEncoder().encode(lean).byteLength, run.sizes, MAX_TOKENS);
    for (let attempt = 0; ; attempt++) {
      const left = run.deadline - Date.now();
      if (left < MIN_LEFT_MS) throw refused("timeout");
      const id = newId();
      const opening = { ...spec, n: ++run.rows.n, id, commit: this.env.DEPLOY_COMMIT ?? null, model: MODEL, reservedMicro, requestSha };
      if (!(await data.openCall(this.env, opening, capMicro(this.env)))) throw refused("plafond du jour");
      const started = Date.now();
      let reply: Awaited<ReturnType<typeof callModel>>;
      try {
        reply = await callModel(this.env, request, left - CLOCK_MARGIN_MS);
      } catch (e) {
        const f = failureOf(e);
        // A cut connection may still be charged: it counts at its worst case (§8); a refused request at nothing.
        const charged = f.kind === "timeout" || f.kind === "network" ? reservedMicro : 0;
        await data.closeCall(this.env, id, {
          reply: null, inputTokens: null, outputTokens: null, cacheWriteTokens: null, cacheReadTokens: null,
          costMicro: charged, stopReason: null, errorKind: f.kind, status: f.status, ms: Date.now() - started,
        });
        const wait = Math.max(RETRY_WAITS_MS[attempt] ?? 0, f.waitMs);
        if (!f.retry || attempt >= RETRY_WAITS_MS.length || Date.now() + wait >= run.deadline) throw new TurnFailure(f);
        await new Promise((resolve) => setTimeout(resolve, wait));
        continue;
      }
      // Outside the try: if this write fails, the paid call is never closed as a free failure — its row stays open
      // and counts at its reservation (the review of an earlier commit, m3).
      await data.closeCall(this.env, id, {
        reply: reply.content, inputTokens: reply.usage.input_tokens, outputTokens: reply.usage.output_tokens,
        cacheWriteTokens: reply.usage.cache_creation_input_tokens, cacheReadTokens: reply.usage.cache_read_input_tokens,
        costMicro: costMicro(reply.usage), stopReason: reply.stop_reason, errorKind: null, status: 200, ms: Date.now() - started,
      });
      return reply;
    }
  }
}

function textOf(content: Anthropic.ContentBlock[]): string {
  return content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
}
