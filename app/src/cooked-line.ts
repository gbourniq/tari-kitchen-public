// « Je l'ai faite », her half (design/decisions.md): one line a Paris day at most in her chat, all dishes
// together, written at a read of her thread and only while it is at rest (mended.ts, `AT_REST`). Its id is made from
// the day, so two reads at once write one line. An event `cuisiné dit` — the last `cuisiné` row covered — goes in the
// same batch and only with the line: a line refused leaves the touches waiting for a later read. A recipe off the site
// is not named; with none left, no line. No model call, no word of the prompt's.

import { cookedDay, cookedOn } from "./cooked";
import { onceId } from "./ids";
import { AT_REST } from "./mended";
import { WORDS } from "./words";

export const COOKED_LINE = "cooked.line";

type Untold = { id: number; recipe: string; title: string | null };
export type CookedAsk = { line: string; day: string; ask: D1PreparedStatement };

const failed = (e: unknown) => console.error("cooked", e instanceof Error ? e.message : String(e));

/** The one question her thread's first trip takes with it; `null` where the setting turns it off, not a statement more, or where it cannot be made. */
export async function cookedAsk(env: Env, now = new Date()): Promise<CookedAsk | null> {
  if (!cookedOn(env)) return null;
  try {
    const day = cookedDay(now), line = await onceId(day, COOKED_LINE);
    const ask = env.DB.prepare(`SELECT e.id, e.recipe_id AS recipe, CASE WHEN json_valid(v.body) THEN json_extract(v.body, '$.title') END AS title
      FROM event e LEFT JOIN recipe r ON r.id = e.recipe_id AND r.state = 'publiée'
        LEFT JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version
      WHERE e.kind = 'cuisiné'
        AND e.id > coalesce((SELECT json_extract(d.data, '$.upto') FROM event d WHERE d.kind = 'cuisiné dit' ORDER BY d.id DESC LIMIT 1), 0)
        AND NOT EXISTS (SELECT 1 FROM message m WHERE m.id = ?1) AND ${AT_REST}
      ORDER BY e.id`).bind(line);
    return { line, day, ask };
  } catch (e) {
    failed(e);
    return null;
  }
}

/** The line as she reads it; the titles are in the order they were first touched, two at most by name past three. A function fills: a `$` in a title is a `$`. */
export function cookedWords(titles: string[]): string {
  if (titles.length === 1) return WORDS["cooked.one"].replace("{titre}", () => titles[0]!);
  const q = titles.map((t) => `« ${t} »`), named = q.length > 3 ? 2 : q.length - 1;
  const last = q.length > 3 ? WORDS["cooked.others"].replace("{n}", String(q.length - named)) : q.at(-1)!;
  const list = WORDS["cooked.and"].replace(/\{(avant|dernier)\}/g, (_, place) => (place === "avant" ? q.slice(0, named).join(", ") : last));
  return WORDS["cooked.many"].replace("{recettes}", () => list);
}

/** Writes the day's line for what the question found, if the thread is still at rest; after its last line, one that mended.ts has just put a few thousandths ahead of the clock included. HER CHAT OPENS WHATEVER HAPPENS. */
export async function sayCooked(env: Env, { line, day }: CookedAsk, rows: Record<string, unknown>[]): Promise<void> {
  const untold = rows as unknown as Untold[];
  const titles = new Map<string, string>();
  for (const { recipe, title } of untold) if (typeof title === "string" && title !== "") titles.set(recipe, title);
  if (!titles.size) return;
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO message (id, who, text, fixed_id, at)
        SELECT ?1, 'chat', ?2, ?3, max(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), (SELECT strftime('%Y-%m-%dT%H:%M:%f', max(at), '+0.001 seconds') || 'Z' FROM message)) WHERE ${AT_REST}`)
        .bind(line, cookedWords([...titles.values()]), COOKED_LINE),
      env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'cuisiné dit', json_object('upto', ?2, 'day', ?3, 'line', ?1)
        WHERE EXISTS (SELECT 1 FROM message WHERE id = ?1)
          AND NOT EXISTS (SELECT 1 FROM event WHERE kind = 'cuisiné dit' AND json_extract(data, '$.line') = ?1)`)
        .bind(line, untold.at(-1)!.id, day),
    ]);
  } catch (e) {
    failed(e);
  }
}
