// Shared by the Workers-runtime tests: a made-up sign-in, a request to the Worker with any env, the turn object, and
// made-up JPEG bytes. Nothing here is hers.

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { newId, sha256Hex } from "../src/ids";
import worker from "../src/index";
import { TURN_OBJECT_NAME } from "../src/turn";

/** Her section's address, and a made-up sign-in: a token of the cookie's shape, built here, and its `session` row. */
export const ME = "/cuisine/";
export const TOKEN = "ab".repeat(32);
export const SESSION = "5e".repeat(16);
export const COOKIE = `cuisine=${TOKEN}`;
export const ORIGIN = "https://your-domain.example";

/** Signs the tests' phone in, as a right code at the door would (test/door.test.ts tries the door itself). */
export async function addHerKey() {
  await env.DB.prepare("INSERT OR IGNORE INTO session (id, sha256, device) VALUES (?, ?, 'made-up phone')").bind(SESSION, await sha256Hex(TOKEN)).run();
}

/** A page without what its link shows when it is sent (src/link-preview.ts; test/link-preview.test.ts): the router puts it there. */
export const unmarkedNews = (page: string) => page.replace(/<span class="neuf"><span class="unseen"> · [^<]*<\/span><\/span>/g, "");
export const unlinked = (page: string) => page.replace(/<meta property="og:site_name"[\s\S]*?<meta name="twitter:card"[^>]*>/, "");
/** This copy with her pages as they were before the living dress (src/comptoir.ts, `CHAT_LIVING` false): what every other test reads wears it, as live does. */
export const undressed = (e: Env = env): Env => ({ ...e, LOCAL_PLAIN_HTTP: "1", LOCAL_CHAT_LIVING: "non" }) as Env;

/** The site in the home before this one (`classique`, what it goes back to): for the tests of what that home draws. */
export const classicHome = () => homeKept("classique");
/** And back: a look that names none. */
export const siteHome = () => homeKept(null);
async function homeKept(home: string | null) {
  const id = newId();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO look (id, home, proposed_by) VALUES (?, ?, 'lui')").bind(id, home),
    env.DB.prepare("INSERT INTO event (kind, who, data) VALUES ('look gardé', 'lui', json_object('look', ?))").bind(id),
  ]);
}

/** A request to the Worker exactly as given, at a path on your-domain.example or at a whole address: no sign-in added. */
export async function anon(path: string, init?: RequestInit, withEnv: Env = env): Promise<Response> {
  const url = path.startsWith("https://") ? path : `https://your-domain.example${path}`;
  const handler: ExportedHandler<Env> = worker;
  const ctx = createExecutionContext();
  const res = await handler.fetch!(new Request(url, init) as Request<unknown, IncomingRequestCfProperties>, withEnv, ctx);
  await waitOnExecutionContext(ctx); // what the site writes behind its answer — a visit's row — is there when a test looks
  return res;
}

/** The same from the tests' signed-in phone when the path is her section's: its cookie, and the site's own `Origin`. */
export async function call(path: string, init?: RequestInit, withEnv: Env = env): Promise<Response> {
  if (!path.startsWith("/cuisine")) return anon(path, init, withEnv);
  const headers = new Headers(init?.headers);
  headers.set("cookie", COOKIE);
  headers.set("origin", ORIGIN);
  return anon(path, { ...init, headers }, withEnv);
}

export const post = (path: string, body: unknown, withEnv: Env = env) =>
  call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, withEnv);

/** This version's env with no key, as on a version older than the key's put (design/architecture.md §3, §4, « A Worker
 * with no key »): a secret not set is no property at all, whatever type the configuration gives it. */
export function noKey(): Env {
  const unset: Partial<Env> = { ...env };
  delete unset.ANTHROPIC_API_KEY;
  return unset as Env;
}

export const turns = () => env.TURNS.get(env.TURNS.idFromName(TURN_OBJECT_NAME));

export async function rows<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
  return (await env.DB.prepare(sql).bind(...params).all<T>()).results;
}

export async function putPhoto(id: string, messageId: string, bytes: Uint8Array, route = "photo", type = "image/jpeg") {
  return call(`${ME}api/${route}/${id}`, {
    method: "PUT", body: bytes, headers: { "content-type": type, "x-message-id": messageId, "content-length": String(bytes.byteLength) },
  });
}

/** As her page does: the photo stored first, then her message; then the turn waited for. */
export async function send(words: string, photo?: Uint8Array, withEnv: Env = env) {
  const messageId = newId();
  const photoIds: string[] = [];
  if (photo) {
    const id = newId();
    expect((await putPhoto(id, messageId, photo)).status).toBe(200);
    photoIds.push(id);
  }
  const res = await post(`${ME}api/message`, { id: messageId, text: words, photo_ids: photoIds }, withEnv);
  expect(res.status).toBe(200);
  const body = await res.json<{ stored: boolean; turn: string | null }>();
  await turns().idle();
  return { messageId, photoIds, turn: body.turn };
}

export async function ended(turn: string | null) {
  const [row] = await rows<{ status: string; error_kind: string | null }>("SELECT status, error_kind FROM turn WHERE id = ?", turn);
  return row!;
}

export const chatLines = (turn: string | null) =>
  rows<{ text: string; fixed_id: string | null }>("SELECT text, fixed_id FROM message WHERE turn_id = ? ORDER BY at", turn);

export const alertes = async (turn: string | null) =>
  (await rows<{ data: string }>("SELECT data FROM event WHERE kind = 'alerte' AND turn_id = ?", turn)).map((a) => JSON.parse(a.data));

/**
 * Made-up JPEG bytes the marker scan reads: SOI, then optional segments, a frame header with the size, a start of scan.
 * Not an image anyone could open — the scan never decodes.
 */
export function fakeJpeg(width: number, height: number, segments: number[][] = []): Uint8Array {
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const sos = [0xff, 0xda, 0x00, 0x0c, 0x03, 1, 0, 2, 0x11, 3, 0x11, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...segments.flat(), ...sof, ...sos]);
}

export const JFIF = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
export const EXIF = [0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08];

/**
 * Her tap on « Publier », through the route itself — on the recipe's open card — so that what a test starts from is
 * what her tap really writes (the review of 5a–5c: a hand-written event here once hid a tap that wrote no version).
 */
export async function publish(recipeId: string) {
  const card = await env.DB.prepare("SELECT id FROM card WHERE recipe_id = ? AND kind = 'recette' AND state = 'ouverte' ORDER BY at DESC, id DESC LIMIT 1")
    .bind(recipeId).first<{ id: string }>();
  if (!card) throw new Error(`no open card on recipe ${recipeId}: nothing for her to tap`);
  // The one thing written by hand: an address the test can name without knowing the title — the tap keeps an address already made.
  await env.DB.prepare("UPDATE recipe SET slug = coalesce(slug, id) WHERE id = ?").bind(recipeId).run();
  const res = await post(`${ME}api/card/${card.id}/publish`, {});
  if (res.status !== 200 || ((await res.json()) as { tapped: string }).tapped !== "done") throw new Error(`the tap on « Publier » did not publish ${recipeId}`);
}

/** The result a tool sent back to the model, from the request that carried it. */
export const toolResult = (sent: { body: Record<string, any> }) => {
  const block = sent.body.messages.at(-1).content[0];
  return { ...block, value: block.is_error ? block.content : JSON.parse(block.content) };
};
