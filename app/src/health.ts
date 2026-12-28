// The health address (design/architecture.md §3, §4; design/decisions.md, v2.204), in two halves: `/health`, for whoever asks, says which copy
// this is, the commit it serves, its schema and whether its database can be read — four fields, and it writes nothing;
// `GET /o/<his key>/sante` says the rest of its state, to him alone.

import * as data from "./data";
import { lastExport } from "./export";
import { json } from "./pages";
import { botOf } from "./telegram";
import { isHisKey } from "./wishes";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const served = (env: Env) => ({ env: env.TARI_ENV, commit: env.DEPLOY_COMMIT ?? null });

/** One level of JSON, these four fields and no other; 503 when the database cannot be read. */
export async function health(env: Env): Promise<Response> {
  try {
    return json({ ...served(env), schema: await data.schemaOf(env), db: "ok" });
  } catch (e) {
    console.error("health", said(e));
    return json({ ...served(env), schema: null, db: "erreur" }, 503);
  }
}

/** Under his key: a turn past its five minutes is frozen first, as every reader of a turn does (§6). `rest` is what follows /o/. */
export async function healthUnderHisKey(request: Request, env: Env, rest: string[]): Promise<Response> {
  const [key = ""] = rest;
  if (rest.length !== 2 || request.method !== "GET" || !(await isHisKey(env, key))) return gone();
  const there = (secret: unknown) => (secret ? "present" : "absent");
  const c = await data.healthCounts(env);
  return json({ ...served(env), schema: c.schema, last_export: await lastExport(env), key: there(env.ANTHROPIC_API_KEY), door: there(env.HER_CODE), channel: there(botOf(env)),
    turns_running: c.turnsRunning, alertes_unseen: c.alertesUnseen, db: "ok" }, 200, { "cache-control": "private, no-store" });
}
const gone = () => json({ error: "not_found" }, 404);
