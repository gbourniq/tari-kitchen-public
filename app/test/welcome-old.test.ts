// A kitchen opened early on holds the welcome in words since withdrawn (« Ici, c'est ton
// carnet de recettes. »): she is shown today's, the rows stay as they were written, and the model is sent what they hold.

import { env } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { thread } from "../src/data";
import { onceId } from "../src/ids";
import { WELCOME_BEFORE, WORDS } from "../src/words";
import { ME, addHerKey, call, rows, send } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

const OLD = { "welcome.1": "Bonjour Chef Tari ! Ici, c'est ton carnet de recettes.", "welcome.2": "Il est à toi : sur le site, on ne voit que les recettes que tu publies." } as const;
const stored = () => rows("SELECT id, text, fixed_id, at FROM message WHERE fixed_id LIKE 'welcome.%' ORDER BY at, id");

it("a welcome stored in the old words is shown in today's, on her page and in his preview; no line is written twice, its rows are unchanged, and the model is sent the stored words", async () => {
  await env.DB.batch(await Promise.all(Object.entries(OLD).map(async ([id, words], i) =>
    env.DB.prepare("INSERT INTO message (id, who, text, fixed_id, at) VALUES (?, 'chat', ?, ?, ?)").bind(await onceId("welcome", id), words, id, `2026-12-20T10:00:00.00${i}Z`))));
  const shown = (await (await call(`${ME}api/thread?micro=1`)).json<{ messages: { text: string; fixed_id: string | null }[] }>()).messages;
  expect(shown.map((m) => [m.fixed_id, m.text])).toEqual((["welcome.1", "welcome.4", "welcome.2"] as const).map((id) => [id, WORDS[id]]));
  const before = await stored();
  expect(before.slice(0, 2)).toMatchObject([{ text: OLD["welcome.1"] }, { text: OLD["welcome.2"] }]);
  expect((await thread(env)).slice(0, 2).map((m) => m.text)).toEqual([WELCOME_BEFORE["welcome.1"], WORDS["welcome.2"]]); // without the living dress: the words of the welcome of four, whose order it has
  const stub = stubModel([{ body: message([text("A made-up reply.")]) }]);
  await send("made-up first words");
  const sent = JSON.stringify(stub.sent[0]!.body.messages);
  expect([sent.includes(OLD["welcome.1"]), sent.includes(WELCOME_BEFORE["welcome.1"])]).toEqual([true, false]);
  expect(await stored()).toEqual(before);
});
