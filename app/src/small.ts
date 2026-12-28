// Small copies of the photos (design/decisions.md): 720 px on the long side, or 1,200 for a
// recipe's page on a phone, each made once from the large one by Cloudflare's Images binding the first time it is asked
// for, stored beside it, and served from there ever after. When it cannot be made, the large one stands in. WHO MAY SEE
// A PHOTO IS NOT DECIDED HERE: each caller has made the large one's own check, at this very read (readers.ts, data.ts).
// The readers' pages import this file: it imports neither data.ts nor the model.
//
// The call and its limits. `input`
// takes a stream of 20 MB at most, `fit: "scale-down"` never enlarges (…/images/optimization/features/, the same day).

import { cleanJpeg } from "./jpeg";

/** The long side of a small copy, in pixels: three dots of a phone's screen for one of the page, up to 240 px wide. */
export const SMALL = 720;
/** A recipe's photo on a phone: three dots of its screen for one of the page, up to 400 px wide. */
export const MIDDLE = 1200;
export type Size = typeof SMALL | typeof MIDDLE;
const QUALITY = 80;
/** How long a reader waits for a copy being made before the large one is served in its place. */
const MAKE_MS = 5_000;
/** A photo whose copy failed is not tried again by this instance for an hour: a file always refused costs no work at each read. */
const AGAIN_MS = 60 * 60_000;
const failed = new Map<string, number>();
/**
 * After one answer that never came, this instance makes no copy at all for ten minutes: a page asks for many photos, and
 * a service that hangs would cost her that wait again at each one she comes near. A refusal is quick, and rests nothing.
 */
const REST_MS = 10 * 60_000;
let restsUntil = 0;
export class Late extends Error {}

/** Found from the large one's hash alone, so whatever removes a photo one day can name its small copies. */
export const smallKey = (sha: string, size: Size = SMALL) => `small/${sha}-${size}.jpg`;

/** `standIn`: the large one, served because the small one could not be made — never to be kept by a browser. */
export type SmallPhoto = { object: R2ObjectBody | R2Object; standIn: boolean };

/**
 * The small copy of a photo the caller has just checked: from the bucket, else made and stored, else the large one; null
 * when not even that is there. `make` false: nothing is made and nothing written (the pages under his key, apercu.ts).
 */
export async function smallPhoto(env: Env, id: string, sha: string, request: Request, make = true, size: Size = SMALL): Promise<SmallPhoto | null> {
  const read = (key: string) => env.FILES.get(key, { range: request.headers, onlyIf: request.headers });
  const kept = await read(smallKey(sha, size));
  if (kept) return { object: kept, standIn: false };
  const made = make ? await makeSmall(env, id, sha, size) : "failed";
  const fresh = made === "made" ? await read(smallKey(sha, size)) : null;
  if (fresh) return { object: fresh, standIn: false };
  const large = await read(`photos/${sha}.jpg`);
  return large && { object: large, standIn: made !== "whole" };
}

/** `whole`: the photo is no larger than a small copy, so it is its own. */
async function makeSmall(env: Env, id: string, sha: string, size: Size): Promise<"made" | "whole" | "failed"> {
  const key = smallKey(sha, size);
  if (Date.now() < restsUntil || Date.now() - (failed.get(key) ?? -Infinity) < AGAIN_MS) return "failed";
  try {
    const row = await env.DB.prepare("SELECT width, height FROM photo WHERE id = ?").bind(id).first<{ width: number | null; height: number | null }>();
    if (row?.width && row.height && Math.max(row.width, row.height) <= size) return "whole";
    const large = await env.FILES.get(`photos/${sha}.jpg`);
    if (!large) throw new Error("the large photo is not in the bucket");
    const bytes = await within(MAKE_MS, shrink(env, large.body, size));
    if (bytes.byteLength === 0) throw new Error("an empty answer");
    // What comes back is read as an upload is (jpeg.ts): a JPEG, its tag blocks taken out, truly small, and whole to its
    // end mark — it is kept for good, and one cut short would be a half-grey picture for ever.
    const small = cleanJpeg(bytes);
    if (!small.ok || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9 || Math.max(small.width, small.height) > size) throw new Error("the answer is not a small JPEG");
    await store(env, key, small.bytes);
    return "made";
  } catch (e) {
    failed.set(key, Date.now());
    if (e instanceof Late) restsUntil = Date.now() + REST_MS;
    await tell(env, id, e instanceof Error ? e.message : String(e)).catch((lost) => console.error("petite photo", lost instanceof Error ? lost.message : String(lost)));
    return "failed";
  }
}

async function shrink(env: Env, large: ReadableStream<Uint8Array>, size: Size): Promise<Uint8Array> {
  const done = await env.IMAGES.input(large).transform({ width: size, height: size, fit: "scale-down" }).output({ format: "image/jpeg", quality: QUALITY });
  const answer = done.response();
  // The page does not say how a refusal arrives, thrown or as an answer (9422, past the month's 5,000): both are held.
  if (!answer.ok) throw new Error(`answered ${answer.status}: ${(await answer.text()).slice(0, 150)}`);
  return new Uint8Array(await answer.arrayBuffer());
}

/** Written once. Two first readers at the same instant may both make it: the second write, refused or in error, finds the first one's. */
async function store(env: Env, key: string, bytes: Uint8Array): Promise<void> {
  try {
    await env.FILES.put(key, bytes, { onlyIf: new Headers({ "If-None-Match": "*" }), httpMetadata: { contentType: "image/jpeg" } });
  } catch (e) {
    if (!(await env.FILES.head(key))) throw e;
  }
}

/**
 * One event, `petite photo`, with the cause and the photo's id: one an hour at most for the whole site, whatever the
 * traffic, since strangers read these pages. Not the kind `alerte`: nothing goes to his phone.
 */
async function tell(env: Env, id: string, cause: string): Promise<void> {
  await env.DB.prepare(`INSERT INTO event (kind, data) SELECT 'petite photo', ?1 WHERE NOT EXISTS (SELECT 1 FROM event
      WHERE kind = 'petite photo' AND at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour'))`)
    .bind(JSON.stringify({ cause: cause.slice(0, 200), photo: id })).run();
}

export function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Late(`no answer in ${ms / 1000} s`)), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
