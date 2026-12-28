// « Réessayer » after the daily cap (design/conversation.md §6; design/architecture.md §6): shown once the UTC day
// has turned, never the same day — an hour on, the cap is still spent and the tap would fail again. A file of its
// own: its turns are written at made-up times. Every word is made up.

import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { newId, onceId } from "../src/ids";
import { WORDS } from "../src/words";
import { ME, addHerKey, call } from "./helpers";

beforeAll(() => addHerKey());

/** A turn refused by the day's cap at the time given, with her kept message and the chat's fixed line. */
async function capped(at: string): Promise<string> {
  const [messageId, turn] = [newId(), newId()];
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO message (id, who, text, at) VALUES (?, 'elle', 'made-up words kept at the cap', ${at})`).bind(messageId),
    env.DB.prepare(`INSERT INTO turn (id, status, started_at, error_kind) VALUES (?, 'échoué', ${at}, 'plafond du jour')`).bind(turn),
    env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(turn, messageId),
    env.DB.prepare(`INSERT INTO message (id, who, text, fixed_id, turn_id, at) VALUES (?, 'chat', ?, 'err.chat', ?, ${at})`).bind(await onceId(turn, "err.chat"), WORDS["err.chat"], turn),
  ]);
  return turn;
}
/** The chat's latest fixed line of a failed turn, as the thread shows it. */
const lastLine = async () =>
  (await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null; retry: string | null }[] }>()).messages.filter((m) => m.fixed_id === "err.chat").at(-1);

it("the button comes once the UTC day has turned, and not the same day, however long ago", async () => {
  const yesterday = await capped("strftime('%Y-%m-%dT23:00:00.000Z', 'now', '-1 day')");
  expect(await lastLine()).toMatchObject({ fixed_id: "err.chat", retry: yesterday });
  // Capped again at the very start of today: hours ago on most runs, and still no button, no retry.
  const today = await capped("strftime('%Y-%m-%dT00:00:00.000Z', 'now')");
  expect(await lastLine()).toMatchObject({ fixed_id: "err.chat", retry: null });
  expect((await call(`${ME}api/turn/${today}/retry`, { method: "POST" })).status).toBe(409);
});
