// The day's spending limit, read in one place (design/decisions.md, v2.87, v2.91 (4)). The amount is
// a setting of each copy, `DAILY_CAP_MICRO`. A copy may also name a raised amount and the first and last UTC day it
// holds — the UTC day, as the cap itself counts — so that it goes back by itself and nobody has to remember to lower
// it: before the first day and after the last, the amount is the ordinary one. A copy that names none is never raised.

/** A copy's four settings of the limit; the three of a raise may be absent, or not a raise at all. */
export type CapSettings = { DAILY_CAP_MICRO: number | string; DAILY_CAP_RAISED_MICRO?: number | string; DAILY_CAP_RAISED_FROM?: string; DAILY_CAP_RAISED_TO?: string };

/** The limit of the UTC day `now` falls in, in millionths of a dollar. */
export function capMicro(env: CapSettings, now: Date = new Date()): number {
  const ordinary = Number(env.DAILY_CAP_MICRO);
  const raised = Number(env.DAILY_CAP_RAISED_MICRO);
  const [from, to] = [env.DAILY_CAP_RAISED_FROM, env.DAILY_CAP_RAISED_TO];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!Number.isFinite(raised) || raised <= ordinary || typeof from !== "string" || typeof to !== "string" || !day.test(from) || !day.test(to)) return ordinary;
  const today = now.toISOString().slice(0, 10);
  return today >= from && today <= to ? raised : ordinary;
}
