// The one button that puts the old look back (app/src/wishes.ts, `tellLookKept` and `undo`; design/decisions.md). Putting a look back is one more
// event: no row changes, no deploy. Every look here is made up; Telegram is a stand-in.

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import { tellLookKept } from "../src/wishes";
import { rows } from "./helpers";
import { methods, stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { NOTHING, answers, buttonsOf, press, written } from "./wish-helpers";

afterEach(() => unstubTelegram());

/** A made-up look she keeps: its row, and the event that makes it the site's look. */
async function keep(): Promise<string> {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO look (id, theme, proposed_by) VALUES (?, 'made-up theme', 'agent')").bind(id),
    env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'elle', ?)").bind(JSON.stringify({ look: id })),
  ]);
  return id;
}
const siteLook = async () => JSON.parse((await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'look gardé' ORDER BY id DESC LIMIT 1"))[0]!.data);
/** He is told she kept `look`: the button's data. */
async function told(look: string): Promise<string> {
  const tg = stubTelegram();
  expect(await tellLookKept(withBot(), look)).toBe(true);
  expect(methods(tg)).toEqual(["sendMessage"]);
  const [button = "", ...others] = buttonsOf(tg.calls);
  expect(button).toMatch(/^retour:[0-9a-f]{32}$/);
  expect(others).toEqual([]);
  return button;
}

describe("the button that puts the old look back", () => {
  it("is one approval of seven days naming the look kept and the one before it; pressed by him it works once", async () => {
    const before = await keep();
    const kept = await keep();
    const button = await told(kept);
    const token = button.slice(7);
    expect(await rows("SELECT kind, look_id, back_to, used_as, round(julianday(expires_at) - julianday(at)) AS days FROM approval WHERE token_sha256 = ?", await sha256Hex(token)))
      .toEqual([{ kind: "retour", look_id: kept, back_to: before, used_as: null, days: 7 }]);
    expect(await written()).not.toContain(token);

    // Answered, and nothing changes.
    const unchanged = await written();
    const dead = stubTelegram();
    await press(button, withBot(), { from: 424243 });
    await press(`retour:${newId()}`, withBot());
    await press(`ok:${token}`, withBot());
    expect(answers(dead.calls)).toEqual([undefined, NOTHING, NOTHING]);
    expect(await written()).toBe(unchanged);

    // His press: one more event names the look before; no look row changes. A second press, or two at once, does nothing.
    const looks = await rows("SELECT * FROM look ORDER BY id");
    const tg = stubTelegram();
    await press(button, withBot());
    await Promise.all([press(button, withBot(), { id: "q2" }), press(button, withBot(), { id: "q3" })]);
    expect(answers(tg.calls)).toEqual(["Done: the old look is back.", NOTHING, NOTHING]);
    expect(await siteLook()).toEqual({ look: before, undoes: kept });
    expect(await rows("SELECT count(*) AS n FROM event WHERE kind = 'look gardé' AND json_extract(data, '$.undoes') = ?", kept)).toEqual([{ n: 1 }]);
    expect(await rows("SELECT * FROM look ORDER BY id")).toEqual(looks);
  });

  it("the first look she ever keeps is undone to the look as built", async () => {
    // No look kept before this one in its own story: the newest event before it names none.
    await env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', ?)").bind(JSON.stringify({ look: null })).run();
    const kept = await keep();
    const button = await told(kept);
    stubTelegram();
    await press(button, withBot());
    expect(await siteLook()).toEqual({ look: null, undoes: kept });
  });

  it("an older button does not come back to life when a later undo puts its look back", async () => {
    const first = await keep();
    const olderButton = await told(first);
    const second = await keep();
    const newerButton = await told(second);
    const tg = stubTelegram();
    await press(newerButton, withBot());
    expect(await siteLook()).toEqual({ look: first, undoes: second });
    // The site's look is `first` again — by an undo, not by her keeping it: its own button stays dead.
    await press(olderButton, withBot());
    expect(answers(tg.calls)).toEqual(["Done: the old look is back.", NOTHING]);
    expect(await siteLook()).toEqual({ look: first, undoes: second });
  });

  it("after its seven days, or once she has kept another look since, it does nothing", async () => {
    const kept = await keep();
    const late = newId();
    await env.DB.prepare(`INSERT INTO approval (id, token_sha256, kind, look_id, back_to, expires_at)
      VALUES (?, ?, 'retour', ?, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 minute'))`).bind(newId(), await sha256Hex(late), kept).run();
    const button = await told(kept);
    const tg = stubTelegram();
    await press(`retour:${late}`, withBot());
    const another = await keep();
    await press(button, withBot());
    expect(answers(tg.calls)).toEqual([NOTHING, NOTHING]);
    expect(await siteLook()).toEqual({ look: another });
  });

  it("telling him never holds her tap back: no bot, a look that is not the site's, Telegram refusing — false, and her look stays kept", async () => {
    const kept = await keep();
    const before = await written();
    expect(await tellLookKept(env, kept)).toBe(false);
    expect(await tellLookKept(withBot(), newId())).toBe(false);
    expect(await written()).toBe(before);
    stubTelegram({ sendMessage: ["network"] });
    expect(await tellLookKept(withBot(), kept)).toBe(false);
    expect(await tellLookKept(withBot({ DB: undefined as unknown as D1Database }), kept)).toBe(false);
    expect(await siteLook()).toEqual({ look: kept });
  });
});
