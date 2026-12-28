// The preview under his key (design/decisions.md): how the wish runner sees a variant
// that is not switched on — the true pages, as the site draws them today and as a look that nobody has kept would
// draw them — so that its « before » and « after » pictures differ by the variant and nothing else. The contract is
// in wishes.ts's header, « PREVIEW ». Three limits, each held here:
//   · THE TEST COPY ONLY: on live every address below is the 404 — nothing on live needs his key to see a page;
//   · READS ONLY: any other method is refused, and a read writes nothing — no event, no welcome, no turn frozen;
//   · NO WORD OF A MESSAGE IS LOGGED: this file logs nothing at all.
// Her section is shown and takes no write: its page asks its files, her thread and her photos here, GET only.

import * as data from "./data";
import { offered } from "./examples/draw";
import { shelf } from "./examples/kept";
import { homeOf, homePage, lookAsked, missingPage, recipePage } from "./readers";
import { herPage, pageFile } from "./her-page";
import { isId } from "./ids";
import { lookCards } from "./look/kept";
import { html, json } from "./pages";
import * as recipes from "./recipes";
import { SMALL } from "./small";
import { herWishCards, isHisKey } from "./wishes";

const gone = () => json({ error: "not_found" }, 404);
const NEVER_KEPT = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

/** `rest` is what follows /o/: <key>, `apercu`, then the page's own path. */
export async function previewUnderHisKey(request: Request, env: Env, rest: string[]): Promise<Response> {
  const [key = "", , ...path] = rest;
  if (env.TARI_ENV !== "test" || !(await isHisKey(env, key))) return gone();
  if (request.method !== "GET") return json({ error: "method" }, 405, NEVER_KEPT);
  const look = await lookAsked(env, new URL(request.url).searchParams.get("apercu"));
  const reader = { signedIn: false };
  const [first = "", second = "", third = ""] = path;
  if (path.length === 1 && first === "") {
    const [all, firsts, examples] = await Promise.all([recipes.published(env), look.home ? recipes.publishedFirst(env) : [], shelf(env)]), small = { ...reader, small: true as const };
    return html(await homeOf(env, null, { all, firsts, reader: small, look, examples: offered(env, examples, all.length, null) }, () => homePage(all, small, look)), 200, NEVER_KEPT); // null: a read writes nothing
  }
  if (first === "recette" && path.length === 2 && second) {
    let slug: string | null = null;
    try { slug = decodeURIComponent(second); } catch { slug = null; }
    const found = slug === null ? null : await recipes.publishedBySlug(env, slug);
    return found ? html(recipePage(found, reader, look), 200, NEVER_KEPT) : html(missingPage(false, look), 404, NEVER_KEPT);
  }
  if (first !== "cuisine") return gone();
  if (path.length === 2 && second === "") return html(herPage(look), 200, NEVER_KEPT);
  if (path.length === 3 && second === "page") return pageFile(third) ?? gone();
  if (path.length === 3 && second === "photo" && isId(third)) {
    const object = await data.herPhoto(env, third, new Request(request.url));
    return object && "body" in object ? new Response(object.body, { headers: { "content-type": "image/jpeg", ...NEVER_KEPT } }) : gone();
  }
  // The small size her thread asks for: the copy already made, else the large one. None is made here: a read writes nothing.
  if (path.length === 4 && second === "photo" && isId(third) && path[3] === String(SMALL)) {
    const copy = await data.herSmallPhoto(env, third, new Request(request.url), false);
    return copy && "body" in copy.object ? new Response(copy.object.body, { headers: { "content-type": "image/jpeg", ...NEVER_KEPT } }) : gone();
  }
  if (path.length === 3 && second === "api" && third === "thread") {
    // Her thread as it stands — read, and nothing more: the welcome is not written here, no turn is frozen, no event.
    const messages = await data.thread(env);
    const turns = [...new Set(messages.flatMap((m) => (m.turn ? [m.turn] : [])))];
    return json({
      messages, cards: await recipes.cards(env), looks: [...(await lookCards(env, turns)), ...(await herWishCards(env))],
      turn: await data.runningTurn(env), todo: recipes.todoOf(await recipes.recipes(env), await data.alone(env, recipes.leadsReading(env))), avis: await data.latestAvis(env),
    }, 200, NEVER_KEPT);
  }
  return gone();
}
