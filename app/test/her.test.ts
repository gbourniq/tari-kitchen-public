// Her section's page and her long messages (design/architecture.md §3, §4 and design/decisions.md); the door is test/door.test.ts. The home's empty line,
// robots.txt, the www redirect, and the headers every response carries.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import { WORDS } from "../src/words";
import { ME, addHerKey, call, post, rows, send, turns } from "./helpers";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

const eventCount = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event"))[0]!.n;

describe("a long message", () => {
  it("in parts: a part posted with « more » is stored and opens no turn; the last part's turn takes them all, in one run", async () => {
    await addHerKey();
    const part = (text: string, more?: boolean) => {
      const id = newId();
      return post(`${ME}api/message`, { id, text, photo_ids: [], more }).then((r) => r.json<{ stored: boolean; turn: string | null }>()).then((j) => ({ ...j, id }));
    };
    stubModel([]);
    const [one, two] = [await part("made-up part one", true), await part("made-up part two", true)];
    await turns().idle();
    expect([one.turn, two.turn]).toEqual([null, null]);
    expect(await rows("SELECT 1 FROM turn")).toHaveLength(0);
    expect(await rows("SELECT 1 FROM message WHERE id IN (?, ?)", one.id, two.id)).toHaveLength(2);

    const stub = stubModel([{ body: message([text("A made-up reply to all three.")]) }]);
    const three = await part("made-up part three");
    await turns().idle();
    expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", three.turn)).map((r) => r.message_id).sort())
      .toEqual([one.id, two.id, three.id].sort());
    expect(await rows("SELECT run FROM model_call WHERE turn_id = ?", three.turn)).toEqual([{ run: 1 }]);
    expect(await rows("SELECT 1 FROM turn")).toHaveLength(1);
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toMatch(/Her new messages, to answer now:.*made-up part one.*made-up part two.*made-up part three/s);

    // The last part never arrives: the stored parts wait, and her next message's turn takes them.
    stubModel([]);
    const [left, also] = [await part("made-up part left waiting", true), await part("made-up part also waiting", true)];
    await turns().idle();
    expect(await rows("SELECT 1 FROM turn")).toHaveLength(1);
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    const next = await send("made-up next message");
    expect((await rows<{ message_id: string }>("SELECT message_id FROM turn_input WHERE turn_id = ?", next.turn)).map((r) => r.message_id).sort())
      .toEqual([left.id, also.id, next.messageId].sort());
  });

  it("is stored whole up to 20,000 characters; beyond, refused before anything is written, with one alerte: the status and the length, never the text", async () => {
    await addHerKey();
    stubModel([{ body: message([text("A made-up reply.")]) }]);
    const long = "made-up ".repeat(2_500);
    const { messageId } = await send(long);
    expect(await rows("SELECT length(text) AS n FROM message WHERE id = ?", messageId)).toEqual([{ n: 20_000 }]);
    const id = newId();
    expect((await post(`${ME}api/message`, { id, text: `${long}x`, photo_ids: [] })).status).toBe(400);
    expect(await rows("SELECT 1 FROM message WHERE id = ?", id)).toHaveLength(0);
    const raised = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'message refusé'");
    expect(raised.map((r) => JSON.parse(r.data))).toEqual([{ cause: "message refusé", status: 400, length: 20_001 }]);
  });
});

describe("one id, two messages", () => {
  it("two pages on one draft: the second one's words, or its photos, are refused (409) and never said stored; nothing stored changes, no turn, and the same message sent again is still « stored »", async () => {
    await addHerKey();
    stubModel([{ body: message([text("A made-up reply.")]) }, { body: message([text("A second made-up reply.")]) }]);
    const id = newId(), photo = newId();
    const say = (words: string, photos: string[] = [], as = id) => post(`${ME}api/message`, { id: as, text: words, photo_ids: photos });
    expect((await say("made-up words of the first page")).status).toBe(200);
    await turns().idle();
    const held = await rows("SELECT * FROM message"), begun = await rows("SELECT id FROM turn");
    for (const refused of [await say("made-up words of the second page"), await say("made-up words of the first page", [photo])]) {
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({ error: "other_words" });
    }
    const again = await say("made-up words of the first page");
    expect([again.status, (await again.json<{ stored: boolean }>()).stored]).toEqual([200, true]);
    await turns().idle();
    expect(await rows("SELECT * FROM message")).toEqual(held);
    expect(await rows("SELECT id FROM turn")).toEqual(begun);
    // The id of a line of the chat's is no message of hers either.
    const line = (await rows<{ id: string; text: string }>("SELECT id, text FROM message WHERE who = 'chat' LIMIT 1"))[0]!;
    expect((await say(line.text, [], line.id)).status).toBe(409);
    // Under a new id, as her page sends them next, they are stored.
    expect((await say("made-up words of the second page", [], newId())).status).toBe(200);
    await turns().idle();
    expect(await rows("SELECT 1 FROM message WHERE text = 'made-up words of the second page'")).toHaveLength(1);
  });
});

describe("her section's page", () => {
  it("opens for her signed-in phone: the page, never cached, saying nothing of where she came from", async () => {
    const res = await call(ME);
    expect(res.status).toBe(200);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const page = await res.text();
    expect(page).toContain(`<title>${WORDS["head.title"]}</title>`);
    expect(page).toContain('<meta name="robots" content="noindex, nofollow">');
    expect((await call("/cuisine")).headers.get("location")).toBe("/cuisine/");
  });
});

describe("the readers' placeholder pages, robots and www", () => {
  it("serves the home with the readers' title and its empty line", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain(`<h1 class="large">${WORDS["fam.title"]}</h1>`);
    expect(page).toContain(WORDS["ex.why"]); // no recipe yet: the examples
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("robots.txt lets in the two that draw a sent link, by name, on the public pages alone, and refuses every other (v2.183 A)", async () => {
    const text = await (await call("/robots.txt")).text(), groups = new Map(text.trim().split("\n\n").map((g) => { const [who, ...rules] = g.split("\n"); return [who!.replace("User-agent: ", ""), rules] as const; }));
    expect([...groups.keys()]).toEqual(["facebookexternalhit", "WhatsApp", "*"]);
    expect(groups.get("facebookexternalhit")).toEqual(["Disallow: /cuisine", "Disallow: /porte"]);
    expect(groups.get("WhatsApp")).toEqual(["Disallow: /cuisine", "Disallow: /porte"]);
    expect(groups.get("*")).toEqual(["Disallow: /"]); // Meta's reader that trains models among them
  });

  it("sends www on to the same path on your-domain.example, before any other route, writing nothing", async () => {
    const before = await rows("SELECT id FROM event");
    const www = await call("https://www.your-domain.example/recette/anything?y=1");
    expect(www.status).toBe(301);
    expect(www.headers.get("location")).toBe("https://your-domain.example/recette/anything?y=1");
    expect(www.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await rows("SELECT id FROM event")).toEqual(before);
  });

  it("answers anything else 404 with the way back home", async () => {
    const res = await call("/nothing-here");
    expect(res.status).toBe(404);
    const page = await res.text();
    expect(page).toContain(`href="/"`);
    expect(page).toContain(WORDS["fam.back"]);
  });
});
