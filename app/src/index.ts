// The Worker's entry (design/architecture.md §2, §3, §4): the readers' pages, the door, her section, the health address,
// robots.txt and the www redirect; the turn object's class; the nightly cron. Every response asks search engines to
// stay out (§3, §4, « Search engines »).

import { drawingFile } from "./drawing";
import { livingFile } from "./living";
import { AWAKE_PATH, awakeScript } from "./awake";
import { doorInClothes, wearable } from "./comptoir";
import { COOKED_PATH, cookedOn, cookedScript, cookedTouch } from "./cooked";
import * as data from "./data";
import * as door from "./door";
import { forgetPast, learnAddress } from "./door-count";
import { doorRoute, pressedForLink, tellDoor } from "./door-link";
import { nightlyExport, ownerSection, uncollected } from "./export";
import * as readers from "./readers";
import { health, healthUnderHisKey } from "./health";
import { herSection } from "./her";
import * as install from "./install";
import { sitePictureFile, sitePicturePath, withPreview } from "./link-preview";
import { tellHim, tellProblems } from "./him";
import { problemRoutes } from "./mended";
import { previewUnderHisKey } from "./apercu";
import * as demo from "./demo/index";
import { EMPTY_HOME, EXAMPLES_CSS, examplesSheet, switched } from "./examples/draw";
import { shelf } from "./examples/kept";
import { exampleSite } from "./examples/site";
import { NEWS_MARK, NEWS_PATH, VIDEOS_MARK, withNewsDot, withVideosRow } from "./menu";
import { newsLines, unread } from "./news";
import { html, json } from "./pages";
import * as recipes from "./recipes";
import { TOUCH_PATH, touchScript } from "./touch";
import { type Film, filmsOf, toTry } from "./videos";
import { visitor } from "./visitor";
import { oneDraftWindow, windowsOfCard } from "./window-kept";
import { runnerRoutes, telegramWebhook, tellOfWaitingWishes } from "./wishes";

const notFound = (status = 404) => new Response(readers.missingPage(false), { status, headers: { "content-type": "text/html; charset=utf-8" } });

/** Where a page of hers may be: her site's pages, an example's among them, the demo's empty home, and her section but for what is no page. */
const DRAWS_MENU = /^\/(?:$|accueil-vide$|recette\/|exemple\/(?!.*\.jpg$)|cuisine\/(?!(?:api|page|photo|video)\/|.*\.jpg$))/;

export { TurnObject } from "./turn";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    // (v2.86 M4) He is told of what stops her — after this request's own writes, never awaited by them, and only
    // where the setting is; its value says what may go from this copy (him.ts). A fault here is swallowed: her turn cannot be slowed or broken by it.
    if (env.TELL_HIM && (url.pathname.startsWith("/cuisine") || url.pathname.startsWith("/porte"))) {
      ctx?.waitUntil(new Promise((resolve) => setTimeout(resolve, 0)).then(() => Promise.all([tellHim(env), tellProblems(env)])).catch((e) => console.error("tell him", e instanceof Error ? e.message : String(e))));
    }
    // The films (videos.ts) are asked for beside the page's own reads, only where a page may draw « Menu » and only for a
    // phone that brings her cookie, as the menu's number is; never for a visitor. They cannot fail: at worst, none.
    const films = request.method === "GET" && DRAWS_MENU.test(url.pathname) && door.bringsCookie(request) ? filmsOf(env) : null;
    // So is the dot of « Quoi de neuf ? »: that phone's last page of it, beside the page's own reads, so
    // that no page waits for one read more. Not on that page itself, which is what reads it. At fault, no dot.
    const news = films && url.pathname !== `/cuisine/${NEWS_PATH}`
      ? door.tokenPrint(request).then(async (print) => {
          const [seen, list] = await Promise.all([print === null ? null : data.newsSeen(env, print), films]);
          return seen !== null && unread(seen, newsLines(list));
        }).catch((e) => { console.error("nouveautés", e instanceof Error ? e.message : String(e)); return false; })
      : null;
    let response: Response;
    try {
      response = url.hostname === "www.your-domain.example" ? toApex(url) : await route(request, env, url, ctx, films);
    } catch (e) {
      console.error("request", e instanceof Error ? e.message : String(e));
      response = url.pathname.startsWith("/cuisine/api/") ? json({ error: "server" }, 500) : html(readers.faultPage(), 500, { "cache-control": "no-store" });
    }
    // He is told of a day whose tries at the door are spent once this answer's own writes are done: the try that
    // spends the last one is told of at once. While Telegram does not answer, the next request asks again.
    if (env.TELL_HIM && (url.pathname.startsWith("/cuisine") || url.pathname === "/porte")) ctx?.waitUntil(tellDoor(env).catch((e) => console.error("tell door", e instanceof Error ? e.message : String(e))));
    const page = (response.headers.get("content-type") ?? "").startsWith("text/html") && response.body !== null;
    // On the demo alone, every page takes the demo's marks — added to the finished page, after
    // the look. Where the setting is absent nothing here runs, and a page is what it was. Two kinds of page are left
    // as they are even there, so that a look is still judged true: the pages under his key, which a
    // release's pictures are taken of, and her site drawn small in a look's card — the home asked with a look to
    // preview, by her signed-in phone.
    const marked = page && demo.isDemo(env)
      && !(url.pathname.startsWith("/o/") || (url.pathname === "/" && url.searchParams.has("apercu") && (await door.signedIn(request, env)) !== null));
    // A page's head takes its icon lines here: the name under her icon is this copy's own (install.ts). And the rows of
    // « Menu » take « Mes vidéos », where this copy has a film (menu.ts); a visitor's page has no such place for it. While
    // the demo's film to try is the only one, its row is one of the demo's marks, in a block of its own.
    let body: string | ReadableStream | null = response.body;
    if (page) {
      const text = withPreview(await response.text()).replace(install.HEAD_MARK, install.headLinks(env, demo.nameOf(env)));
      const all = text.includes(VIDEOS_MARK) && films ? await films : [], hers = all.filter((film) => !toTry(film));
      body = withVideosRow(text, (marked ? all : hers).length > 0, url.pathname, hers.length ? undefined : demo.block);
      // Never on her very first opening, where one thing alone is lit.
      body = withNewsDot(body, text.includes(NEWS_MARK) && !/<body class="[^"]*\bpremiere\b/.test(text) && (await news) === true);
    }
    if (marked) body = demo.dressed(body as string, url.pathname);
    const out = new Response(body, response);
    out.headers.set("x-robots-tag", "noindex, nofollow");
    // No answer is read as another type than its own, and no page of the
    // site is drawn inside another site's — her own card draws her home small, which is the site's own.
    out.headers.set("x-content-type-options", "nosniff");
    if (page) out.headers.set("content-security-policy", "frame-ancestors 'self'");
    return out;
  },

  /** The nightly export (§13), at the cron's 02:00 UTC. */
  async scheduled(controller, env): Promise<void> {
    // First, a wish of hers that has waited three days untaken is told to him — the site's own job, never
    // the runner's call; written before the export, so that night's export holds it. A fault here never costs the night.
    await tellOfWaitingWishes(env).catch((e) => console.error("waiting wishes", e instanceof Error ? e.message : String(e)));
    const at = new Date(controller.scheduledTime);
    // The door's counts of the days before, forgotten. A fault is said, and never costs the night either.
    await forgetPast(env, at).catch((e) => data.addEvent(env, "alerte", { cause: "export", night: at.toISOString().slice(0, 10), step: "comptage", message: e instanceof Error ? e.message : String(e) }))
      .catch((e) => console.error("counts", e instanceof Error ? e.message : String(e)));
    // Nobody has come for the copy in two days: said, and told to him from here, since nobody may open her
    // section for days. It is the night: his phone does not ring. Before the export, so that this night holds it; a fault never costs the night.
    await uncollected(env, at).then((late) => (late ? tellHim(env, at, true) : null)).catch((e) => console.error("copy not collected", e instanceof Error ? e.message : String(e)));
    await nightlyExport(env, at);
  },
} satisfies ExportedHandler<Env>;

/**
 * A touch on « Je l'ai faite »: heard only from the site's own pages — here an `Origin` missing is refused too, unlike
 * her section's writes — and never from her signed-in phone. Of the visitor, a print that nobody can read back is kept
 * until the next night (visitor.ts), and the page
 * sends nothing: a question in the address, or anything in the request, is not that touch.
 */
async function cooked(request: Request, env: Env, url: URL, part: string): Promise<Response> {
  if (request.headers.get("origin") !== url.origin) return json({ error: "origin" }, 403);
  if (url.search || (request.body && !(await request.body.getReader().read()).done)) return json({ error: "bad_request" }, 400);
  if ((await door.signedIn(request, env)) !== null) return json({ error: "hers" }, 403);
  let slug: string | null = null;
  try { slug = decodeURIComponent(part); } catch { slug = null; }
  const now = new Date(), promised = slug === null ? null : await cookedTouch(env, slug, await visitor(request, env, "faite", now), now);
  return promised === null ? json({ error: "not_found" }, 404) : json({ promised });
}

/** www.your-domain.example is sent on, before any other route; nothing read, nothing written (§3, §4). */
function toApex(url: URL): Response {
  return new Response(null, { status: 301, headers: { location: `https://your-domain.example${url.pathname}${url.search}` } });
}

async function route(request: Request, env: Env, url: URL, ctx: ExecutionContext, films: Promise<Film[]> | null): Promise<Response> {
  const parts = url.pathname.split("/").slice(1);
  if (parts[0] === "cuisine") {
    const session = await door.signedIn(request, env);
    const answer = await herSection(request, env, parts.slice(1), session, films);
    // Once her « Publier » is answered, the windows of that recipe's dishes: her tap waits for none of it.
    if (answer.ok && parts[2] === "card" && parts[4] === "publish") ctx.waitUntil(windowsOfCard(env, parts[3]!));
    // Once her thread is answered, one window of a card still open, where her chat draws with it.
    if (answer.ok && request.method === "GET" && parts[1] === "api" && parts[2] === "thread" && wearable(env)) ctx.waitUntil(oneDraftWindow(env));
    // Her kitchen is open on this phone: where it is opened from is hers, for the door. Behind the answer, which waits for none of it.
    if (session !== null && answer.status === 200 && request.method === "GET" && url.pathname === "/cuisine/") ctx.waitUntil(learnAddress(request, env, session));
    return door.remembered(request, env, answer, session);
  }
  // The wish loop (v2.29 (c)): the runner's two routes under his key, and the address Telegram calls; then the
  // rest of his section (the night's export and its files, §13).
  if (parts[0] === "o" && parts[2] === "souhaits") return runnerRoutes(request, env, parts.slice(1));
  // The preview under his key, for the runner's pictures (v2.65 (a), v2.66): the test copy only, reads only.
  if (parts[0] === "o" && parts[2] === "apercu") return previewUnderHisKey(request, env, parts.slice(1));
  // What did not work for her, and its end on the owner's word.
  if (parts[0] === "o" && parts[2] === "problemes") return problemRoutes(request, env, parts.slice(1));
  // A link for her door, under his key; the same one by a button in his Telegram chat, below.
  if (parts[0] === "o" && parts[2] === "porte") return doorRoute(request, env, parts.slice(1));
  // The state of this copy, under his key; what anyone may read of it is `/health`, at the end.
  if (parts[0] === "o" && parts[2] === "sante") return healthUnderHisKey(request, env, parts.slice(1));
  if (parts[0] === "tg") return telegramWebhook(request, env, parts.slice(1), (tokenSha) => pressedForLink(env, url.origin, tokenSha));
  if (parts[0] === "o") return ownerSection(request, env, parts.slice(1));
  if (url.pathname === "/porte" && request.method === "POST") return door.oneTry(request, env);
  // The switch of the examples, on the home itself: that phone's own cookie, and nothing read or written.
  if (request.method === "POST" && (url.pathname === "/" || (url.pathname === EMPTY_HOME && demo.isDemo(env)))) return switched(request);
  // « Je l'ai faite » (cooked.ts): a visitor's one write; where the setting turns it off, this address is not there.
  if (cookedOn(env) && request.method === "POST" && parts[0] === "recette" && parts.length === 3 && parts[2] === "faite") return cooked(request, env, url, parts[1]!);
  if (request.method !== "GET" && request.method !== "HEAD") return notFound(405);
  if (url.pathname === "/porte") return door.codeScreen(request, env, doorInClothes);
  // A phone signed in with her code is shown « Ma cuisine » on the site's pages; everyone else gets the page as it was.
  // Asked beside the page's own reads, not before them: a page's reader waits once (readers.ts).
  // The number on her « Menu » (design/product.md) leaves with them, only for a phone that brings her cookie, and is
  // thrown away when that cookie signs nobody in.
  const reader = async (): Promise<readers.Reader> => {
    const [session, waiting] = await Promise.all([door.signedIn(request, env), door.bringsCookie(request) ? recipes.waiting(env) : 0]);
    return session === null ? { signedIn: false } : { signedIn: true, waiting };
  };
  // The examples are read beside the rest; were that read to fail, the home stands without them.
  if (url.pathname === "/") return readers.home(request, env, reader(), ctx, shelf(env).catch((e) => { console.error("examples", e instanceof Error ? e.message : String(e)); return null; }));
  // The demo alone, for a phone signed in there: the home with no recipe of hers, what live will be on its first day. It
  // writes nothing; on live, and for a visitor, it is an address that leads nowhere.
  if (url.pathname === EMPTY_HOME && demo.isDemo(env) && (await door.signedIn(request, env)) !== null) return readers.emptyHome(request, env, { signedIn: true, waiting: 0 }, await shelf(env, true));
  if (parts[0] === "exemple" && parts.length === 2) return exampleSite(request, env, parts[1]!, reader(), ctx);
  if (parts[0] === "recette" && parts.length === 2 && parts[1]) {
    // An address that cannot be read (« /recette/% ») is an address that leads nowhere, not a fault of the site.
    let slug: string | null = null;
    try { slug = decodeURIComponent(parts[1]); } catch { slug = null; }
    return slug === null ? notFound() : readers.recipe(request, env, slug, reader(), ctx);
  }
  if (url.pathname === sitePicturePath()) return sitePictureFile();
  if (parts[0] === "photo" && parts.length === 2) return readers.photo(request, env, parts[1]!);
  if (url.pathname === readers.LOOK_PATH) return readers.look();
  if (url.pathname === EXAMPLES_CSS) return examplesSheet();
  if (url.pathname.startsWith("/vivante-")) return livingFile(url.pathname) ?? notFound(); // asked for by that home alone
  if (url.pathname.startsWith("/dessin-")) return drawingFile(url.pathname) ?? notFound(); // a row without a photo asks for it
  if (url.pathname === readers.SHARE_PATH) return readers.shareScript();
  if (url.pathname === TOUCH_PATH) return touchScript();
  if (url.pathname === AWAKE_PATH) return awakeScript();
  if (cookedOn(env) && url.pathname === COOKED_PATH) return cookedScript();
  // The demo's icons are its own, live's cat on the site's grey; its manifest is live's but for its name; its credits have a page.
  if (Object.hasOwn(install.ICONS, url.pathname)) return (demo.isDemo(env) ? demo.icon(url.pathname) : null) ?? install.icon(url.pathname as install.IconPath);
  if (url.pathname === install.MANIFEST_PATH) {
    return new Response(JSON.stringify(install.manifest(env, demo.nameOf(env))), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  if (demo.isDemo(env) && demo.owesCredits() && url.pathname === demo.CREDITS_PATH) return html(demo.creditsPage(await readers.siteLook(env)));
  if (parts[0] === "mascot" && parts.length === 2) return install.mascotFile(parts[1]!) ?? notFound();
  if (url.pathname === "/robots.txt") return new Response(readers.ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } });
  if (url.pathname === "/health") return health(env);
  return notFound();
}
