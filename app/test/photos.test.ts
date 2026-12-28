// Her photos (design/architecture.md §5, « Photos »; §6): a redrawn JPEG stored once under its hash with its row; a
// JPEG still carrying Exif, or anything else, refused before it is stored; a photo her phone could not redraw kept as
// sent under originals/, never served, one alerte, and `err.photo.kind` once. Every byte here is made up.

import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import { WORDS } from "../src/words";
import { JFIF, ME, addHerKey, call, fakeJpeg, post, putPhoto, rows, turns } from "./helpers";
import { appleJpeg } from "./apple-jpeg";
import { message, stubModel, text } from "./stub-model";

beforeAll(() => addHerKey());

/** Made-up bytes that begin as a HEIC file does; no image. */
const HEIC_LIKE = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);

describe("« Photo » touched, and nothing chosen (design/decisions.md, v2.189)", () => {
  it.each(["cancel", "empty"])("is kept as an event of hers, « %s », and is no alerte", async (how) => {
    const alertes = async () => (await rows("SELECT 1 FROM event WHERE kind = 'alerte'")).length, had = await alertes();
    const res = await post(`${ME}api/event`, { kind: "photo sans choix", data: { how } });
    expect([res.status, await res.json()]).toEqual([200, { stored: true }]);
    expect(await rows("SELECT who, data FROM event WHERE kind = 'photo sans choix' ORDER BY id DESC LIMIT 1")).toEqual([{ who: "elle", data: JSON.stringify({ how }) }]);
    expect(await alertes()).toBe(had);
  });
});

describe("a redrawn photo", () => {
  it("is stored once under its hash, each id with its row: size read from the JPEG, tied to her message", async () => {
    const bytes = fakeJpeg(2048, 1536, [JFIF]);
    const messageId = newId();
    const ids = [newId(), newId()].sort();
    for (const id of [...ids, ids[0]!]) expect((await putPhoto(id, messageId, bytes)).status).toBe(200);
    const sha = await sha256Hex(bytes);
    expect(await rows("SELECT id, sha256, bytes, width, height, type, message_id, original FROM photo WHERE sha256 = ? ORDER BY id", sha))
      .toEqual(ids.map((id) => ({ id, sha256: sha, bytes: bytes.byteLength, width: 2048, height: 1536, type: "image/jpeg", message_id: messageId, original: 0 })));
    expect((await env.FILES.list({ prefix: "photos/" })).objects.map((o) => o.key)).toEqual([`photos/${sha}.jpg`]);
  });

  it("a redraw as Safari writes it is stored without its Exif block: what is hashed, stored and served is the cleaned bytes", async () => {
    const [id, apple] = [newId(), appleJpeg()];
    expect((await putPhoto(id, newId(), apple)).status).toBe(200);
    const [row] = await rows<{ sha256: string; bytes: number; width: number; height: number; original: number }>("SELECT sha256, bytes, width, height, original FROM photo WHERE id = ?", id);
    expect(row).toMatchObject({ bytes: apple.length - 136, width: 64, height: 48, original: 0 });
    const served = new Uint8Array(await (await call(`${ME}photo/${id}`)).arrayBuffer());
    expect(await sha256Hex(served)).toBe(row!.sha256);
    expect(String.fromCharCode(...served)).not.toMatch(/Exif|Photoshop/);
    expect(served.length).toBe(row!.bytes);
  });

  it("is refused when it is not a JPEG", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(await (await putPhoto(newId(), newId(), png)).json()).toEqual({ refused: "not_jpeg" });
  });

  it("is refused over 7.5 MB before its bytes are read, and with an id of any other shape", async () => {
    const big = await call(`${ME}api/photo/${newId()}`, {
      method: "PUT", body: fakeJpeg(10, 10), headers: { "x-message-id": newId(), "content-length": "7500001" },
    });
    expect(big.status).toBe(413);
    // A refusal of the photo itself: one alerte with the status, the type and the size; nothing stored (§6, v2.11).
    const raised = await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND json_extract(data, '$.cause') = 'photo refusée'");
    expect(raised.map((r) => JSON.parse(r.data))).toEqual([{ cause: "photo refusée", status: 413, type: "", bytes: 7_500_001 }]);
    expect((await env.FILES.list({ prefix: "originals/" })).objects).toHaveLength(0);
    expect((await putPhoto("not-an-id", newId(), fakeJpeg(10, 10))).status).toBe(400);
    // And by the bytes actually read, when they are more than the length it declared.
    const lying = await call(`${ME}api/photo/${newId()}`, {
      method: "PUT", body: new Uint8Array(7_500_001), headers: { "x-message-id": newId(), "content-length": "1000" },
    });
    expect(lying.status).toBe(413);
  });

  it("is served to her page with its etag, and 304 when she has it already", async () => {
    const id = newId();
    const bytes = fakeJpeg(640, 480, [JFIF]);
    await putPhoto(id, newId(), bytes);
    const res = await call(`${ME}photo/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    const again = await call(`${ME}photo/${id}`, { headers: { "if-none-match": res.headers.get("etag")! } });
    expect(again.status).toBe(304);
  });
});

describe("a photo her phone could not redraw", () => {
  it("is kept as sent under originals/<id>, never served; one alerte with its type and size; sent again, nothing more", async () => {
    const id = newId();
    const messageId = newId();
    for (let i = 0; i < 2; i++) expect((await putPhoto(id, messageId, HEIC_LIKE, "original", "image/heic")).status).toBe(200);
    const object = await env.FILES.get(`originals/${id}`);
    expect(new Uint8Array(await object!.arrayBuffer())).toEqual(HEIC_LIKE);
    expect(object!.httpMetadata?.contentType).toBe("image/heic");
    expect(await rows("SELECT original, type, bytes, sha256, width FROM photo WHERE id = ?", id))
      .toEqual([{ original: 1, type: "image/heic", bytes: HEIC_LIKE.byteLength, sha256: await sha256Hex(HEIC_LIKE), width: null }]);
    const raised = (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte'")).map((r) => JSON.parse(r.data));
    expect(raised.filter((d) => d.photo === id)).toEqual([{ cause: "photo originale", photo: id, type: "image/heic", bytes: HEIC_LIKE.byteLength }]);
    expect((await call(`${ME}photo/${id}`)).status).toBe(404);
  });

  it("is answered once with err.photo.kind, after her message; with no words, no turn is opened", async () => {
    stubModel([]);
    const id = newId();
    const messageId = newId();
    await putPhoto(id, messageId, HEIC_LIKE, "original", "image/heic");
    const body = { id: messageId, text: "", photo_ids: [id] };
    expect(await (await post(`${ME}api/message`, body)).json()).toEqual({ stored: true, turn: null });
    await post(`${ME}api/message`, body);
    const thread = await (await call(`${ME}api/thread`)).json<{ messages: { id: string; fixed_id: string | null; text: string; photos: string[] }[] }>();
    const mine = thread.messages.findIndex((m) => m.id === messageId);
    expect(thread.messages[mine]!.photos).toEqual([]);
    expect(thread.messages.slice(mine + 1)).toEqual([expect.objectContaining({ fixed_id: "err.photo.kind", text: WORDS["err.photo.kind"] })]);
    expect(await rows("SELECT 1 FROM turn")).toHaveLength(0);
  });
});

describe("photos that do not pass: one line a message, never one a photo (§6, v2.9)", () => {
  const original = async (messageId: string) => {
    const id = newId();
    await putPhoto(id, messageId, HEIC_LIKE, "original", "image/heic");
    return id;
  };
  const linesAfter = async (messageId: string) => {
    const thread = await (await call(`${ME}api/thread`)).json<{ messages: { id: string; fixed_id: string | null; text: string }[] }>();
    return thread.messages.slice(thread.messages.findIndex((m) => m.id === messageId) + 1).map((m) => ({ fixed_id: m.fixed_id, text: m.text }));
  };

  it("several sent alone: err.photo.kinds, once, however many times it is posted", async () => {
    stubModel([]);
    const messageId = newId();
    const body = { id: messageId, text: "", photo_ids: [await original(messageId), await original(messageId)] };
    for (let i = 0; i < 2; i++) expect(await (await post(`${ME}api/message`, body)).json()).toEqual({ stored: true, turn: null });
    expect(await linesAfter(messageId)).toEqual([{ fixed_id: "err.photo.kinds", text: WORDS["err.photo.kinds"] }]);
  });

  it("counts what her message holds, never a number her page gives: one original is one photo (v2.20)", async () => {
    stubModel([]);
    const messageId = newId();
    await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [await original(messageId)], refused: 1 });
    expect(await linesAfter(messageId)).toEqual([{ fixed_id: "err.photo.kind", text: WORDS["err.photo.kind"] }]);
  });

  it("sent with words: no line of the chat's in the thread — her page says it above the box — and the turn runs on her words", async () => {
    const stub = stubModel([{ body: message([text("A made-up reply.")]) }]);
    const messageId = newId();
    const res = await post(`${ME}api/message`, { id: messageId, text: "made-up words with a photo that does not pass", photo_ids: [await original(messageId)] });
    expect((await res.json<{ turn: string | null }>()).turn).not.toBeNull();
    await turns().idle();
    expect(await linesAfter(messageId)).toEqual([{ fixed_id: null, text: "A made-up reply." }]);
    expect(JSON.stringify(stub.sent[0]!.body.messages)).toContain("[photo not readable]");
  });

  it("an original whose row was lost is given it by the resend, and its message is then answered", async () => {
    stubModel([]);
    const [messageId, id] = [newId(), newId()];
    await env.FILES.put(`originals/${id}`, HEIC_LIKE); // as a failure between the bucket and the database leaves it
    expect((await putPhoto(id, messageId, HEIC_LIKE, "original", "image/heic")).status).toBe(200);
    expect(await rows("SELECT original FROM photo WHERE id = ?", id)).toEqual([{ original: 1 }]);
    await post(`${ME}api/message`, { id: messageId, text: "", photo_ids: [id] });
    expect(await linesAfter(messageId)).toEqual([{ fixed_id: "err.photo.kind", text: WORDS["err.photo.kind"] }]);
  });
});

describe("her message", () => {
  it.each([
    ["an id of another shape", { id: "123", text: "made up", photo_ids: [] }],
    ["no text", { id: "0".repeat(32), photo_ids: [] }],
    ["six photos", { id: "1".repeat(32), text: "made up", photo_ids: Array.from({ length: 6 }, () => newId()) }],
    ["no words and no photo", { id: "2".repeat(32), text: "", photo_ids: [] }],
    ["blank words and no photo, whatever else it carries", { id: "3".repeat(32), text: " \n ", photo_ids: [], refused: 5 }],
    ["words that show nothing — a zero-width space — and no photo", { id: "4".repeat(32), text: " \u200b\ufeff", photo_ids: [] }],
    ["no words and a photo id that is no photo of hers", { id: "5".repeat(32), text: "", photo_ids: ["a".repeat(32)] }],
    ["words made of characters that show nothing: marks of direction, the soft hyphen, blank fillers, a variation selector",
      { id: "6".repeat(32), text: "\u200e\u00ad\u2800\u3164\ufe0f\u2063\u202e\u061c\u{e0101}", photo_ids: [] }],
  ])("is refused with %s, and nothing is stored", async (_, body) => {
    expect((await post(`${ME}api/message`, body)).status).toBe(400);
    expect(await rows("SELECT 1 FROM message WHERE id = ?", (body as { id: string }).id)).toHaveLength(0);
  });
});
