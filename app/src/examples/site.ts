// The examples' own addresses (design/decisions.md): `/exemple/<id>`, its two pictures `<id>.jpg` and
// `<id>-720.jpg`. Open to everyone, whatever that phone's switch says, while the site shows them. One she removed, made
// hers, or gone with the others leads to the home and its pictures are not found; to her alone, one she removed still
// answers, with the way to put it back. On the demo a signed-in phone has every one: its /accueil-vide draws them all. The pictures are in the code: no bucket is read.

import { isDemo } from "../demo/setting";
import { type Reader, factsLine, missingPage, seen, siteLook } from "../readers";
import { withPreview } from "../link-preview";
import { examplePage, isLiving } from "../living";
import { html } from "../pages";
import { WORDS } from "../words";
import { stillHere } from "./draw";
import { exampleOf } from "./index";
import { shelf, stateOf } from "./kept";
import { PICTURES } from "./pictures";

const NEVER_KEPT = { "cache-control": "private, no-store" };
/** As recipes.ts counts what is published: an address, and on the site. */
const PUBLISHED = "SELECT count(*) AS n FROM recipe WHERE state = 'publiée' AND slug IS NOT NULL";

export async function exampleSite(request: Request, env: Env, name: string, signedIn: Promise<Reader>, ctx: ExecutionContext): Promise<Response> {
  const [, id, small, picture] = /^([a-z0-9-]+?)(-720)?(\.jpg)?$/.exec(name) ?? [], example = exampleOf(id);
  if (!example || (small && !picture)) return html(missingPage(false), 404, { "cache-control": "no-store" });
  const [reader, all, count, look] = await Promise.all([signedIn, shelf(env), env.DB.prepare(PUBLISHED).first<{ n: number }>(), picture ? null : siteLook(env)]);
  const state = stateOf(all, example.id), here = (stillHere(env, count?.n ?? 0) && !all.allRemoved && (state === "shown" || (state === "removed" && reader.signedIn))) || (isDemo(env) && reader.signedIn);
  if (picture) {
    const bytes = Object.hasOwn(PICTURES, example.id) ? PICTURES[example.id] : undefined;
    if (!here || !bytes) return html(missingPage(false), 404, { "cache-control": "no-store" });
    // A day in the browser that has seen it and nowhere between, as a photo of hers (readers.ts).
    return new Response(small ? bytes.row : bytes.page, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
  }
  if (!here || !look || !isLiving(look)) return new Response(null, { status: 303, headers: { location: "/", ...NEVER_KEPT } });
  seen(ctx, env, request, `/exemple/${example.id}`);
  const path = `/exemple/${example.id}`, { width, height, made_by } = example.picture;
  const page = withPreview(examplePage(example, look, reader, state === "removed"), look.title ?? undefined, { origin: new URL(request.url).origin, path, title: WORDS["share.example"].replace("{titre}", () => example.title), says: factsLine(example),
    picture: { path: `${path}.jpg`, width, height, alt: WORDS[made_by === "IA" ? "ex.photo.ai" : "ex.photo"] } });
  return html(page, 200, reader.signedIn ? NEVER_KEPT : { "cache-control": "private, no-cache" });
}
