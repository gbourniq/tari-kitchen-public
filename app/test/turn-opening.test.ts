// After a cap, a limit or a missing key (design/architecture.md §6; v2.3, gap 17): an opening never opens a turn; her
// kept message is answered at her next message, or at her tap on « Réessayer », which the thread shows under that
// `err.chat` once the UTC day has turned or — the daily cap apart (turn-opening-cap.test.ts) — an hour has passed. A
// file of its own: its turn is written two hours old, which no other file's turns may be. Every word is made up.

import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { newId, onceId } from "../src/ids";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, chatLines, post, rows, turns } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

it("a message kept after the workspace's limit: no turn at her opening; « Réessayer » an hour on, and its tap answers it", async () => {
  const [messageId, capped] = [newId(), newId()];
  await env.DB.batch([
    env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', 'made-up words kept at the limit', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours'))").bind(messageId),
    env.DB.prepare("INSERT INTO turn (id, status, started_at, error_kind) VALUES (?, 'échoué', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours'), 'workspace_limit')").bind(capped),
    env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(capped, messageId),
    env.DB.prepare("INSERT INTO message (id, who, text, fixed_id, turn_id) VALUES (?, 'chat', ?, 'err.chat', ?)").bind(await onceId(capped, "err.chat"), WORDS["err.chat"], capped),
  ]);
  stubModel([]);
  expect(await (await post(`${ME}api/event`, { kind: "appareil", data: { ua: "made up" } })).json()).toEqual({ stored: true });
  await turns().idle();
  expect(await rows("SELECT 1 FROM turn WHERE id <> ?", capped)).toHaveLength(0);
  const read = await (await call(`${ME}api/thread`)).json<{ messages: { fixed_id: string | null; retry: string | null }[] }>();
  expect(read.messages.at(-1)).toMatchObject({ fixed_id: "err.chat", retry: capped });

  const stub = stubModel([{ body: message([text("A made-up reply, an hour on.")]) }]);
  const { turn } = await (await call(`${ME}api/turn/${capped}/retry`, { method: "POST" })).json<{ turn: string }>();
  await turns().idle();
  expect(await rows("SELECT retry_of, status FROM turn WHERE id = ?", turn)).toEqual([{ retry_of: capped, status: "fait" }]);
  expect(await rows("SELECT message_id FROM turn_input WHERE turn_id = ?", turn)).toEqual([{ message_id: messageId }]);
  expect((await chatLines(turn)).map((l) => l.text)).toEqual(["A made-up reply, an hour on."]);
  expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain("made-up words kept at the limit");
});
