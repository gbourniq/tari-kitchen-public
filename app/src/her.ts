// Her section, under /cuisine/ (design/architecture.md §3, §4): the page and the routes her page calls. Every route asks
// for her sign-in first — the cookie a right code set at the door (door.ts): without it her page's address leads to
// the code screen and a call gets 401, never her thread, and nothing is written (§12, v2.17). A write must also come
// from the site's own pages (`Origin`). Each message and event carries the sign-in it came in on (§5, `session_id`).

import { cookedAsk, sayCooked } from "./cooked-line";
import { blank } from "./invisible";
import * as demo from "./demo/index";
import { agentPage } from "./agent-page";
import { AGENT_PATH } from "./agent-words";
import { counterFile, firstOpening, inClothes, onPlates, studio, wearable, withWindows } from "./comptoir";
import { dressed, groundOf } from "./dress";
import { exampleOf } from "./examples/index";
import * as examples from "./examples/kept";
import { missingPage, siteLook } from "./readers";
import { makeOffer, offerDue } from "./look/offer";
import { currentLook, declineLook, keepLook, lookReading } from "./look/kept";
import { showHerWishes, tellLookKept, herWishCount, herWishList, herWishTouch, wishCardsReading, wishCountReading, wishesToShow } from "./wishes";
import * as data from "./data";
import * as memories from "./memories";
import { memoriesPage, withMemories } from "./memories-page";
import { onHerSiteReading, pagesReading } from "./memory-held";
import { MAX_MESSAGE_CHARS, herPage, menuPage, pageFile, wishesPage } from "./her-page";
import { isId, onceId } from "./ids";
import { cleanJpeg } from "./jpeg";
import { sayEnds, withEnds } from "./mended";
import { html, json, notFound } from "./pages";
import * as recipes from "./recipes";
import { search, searchEvent } from "./search";
import { SMALL } from "./small";
import { TURN_OBJECT_NAME } from "./turn";
import { NEWS_PATH } from "./menu";
import { newsLines, served } from "./news";
import { newsPage } from "./news-page";
import { filmNamed, filmsOf, type Film } from "./videos";
import { PICTURE_MAX } from "./videos-list";
import { videosPage } from "./videos-page";
import * as wishCard from "./wish-card";
import { WORDS } from "./words";

/** Under the API's 10 MB once in base64 (§6, the failures' table); the page redraws to 5 MB at most. */
const MAX_PHOTO_BYTES = 7_500_000;
/** A request body may be 100 MB on a Free or Pro domain plan (§5, « Photos »). */
const MAX_ORIGINAL_BYTES = 100_000_000;
/** What her page may report (§12); `photo` is test T7's report. */
// (`micro`: what the phone's speech service really did at each listening — the steps and their milliseconds, never a word.)
const PAGE_EVENTS = new Set(["appareil", "retour", "durée", "erreur", "hors ligne", "photo", "photo retirée", "photo sans choix", "tap", "micro", "reprise", "recherche"]);
/** Her pages say nothing of where she came from to a link she follows, and nothing under her address is cached. */
const HERS = { "referrer-policy": "no-referrer", "cache-control": "no-store" };

/**
 * « Mes souhaits » alone holds a plain form of hers, and a form posted from a page that says « no
 * referrer » names no origin — the browser writes `Origin: null` — which the lock on writes refuses, as it must. So
 * that one page says « same-origin »: to her own site it names itself, and her touch is heard; to any other site it
 * still says nothing. The lock itself is unchanged: an origin that is not this site's, « null » included, is refused.
 */
const HERS_FORM = { ...HERS, "referrer-policy": "same-origin" };

/** A PAGE of hers that leads nowhere says so as the site does (index.ts); what is no page keeps the bare 404. */
const nowhere = () => html(missingPage(false), 404);

/** `session`: the sign-in the request carries, or null. `path`: what follows /cuisine. `films`: already asked for by the router, which draws their row. */
export async function herSection(request: Request, env: Env, path: string[], session: string | null, films: Promise<Film[]> | null = null): Promise<Response> {
  const api = path[0] === "api";
  // A film's address says nothing to a phone that is not signed in (design/product.md), not even that there is a door.
  if (!session && path[0] === "video") { const none = notFound(); for (const [name, value] of Object.entries(HERS)) none.headers.set(name, value); return none; }
  if (!session && examplePost(request, path) && asksForPage(request)) return new Response(null, { status: 303, headers: { location: "/porte", ...HERS } }); // her button on a page left open
  if (!session) return api ? json({ error: "signin" }, 401, HERS) : new Response(null, { status: 303, headers: { location: "/porte", ...HERS } });
  // A cross-site page cannot ride her cookie: `SameSite=Lax` keeps it off such a write, and so does this (§3, §4, « The lock on writes »).
  const write = request.method !== "GET" && request.method !== "HEAD";
  // A write naming another site is refused; one naming none comes from no page of a browser — the project's
  // own test script, signed in as she is — and is heard.
  const from = request.headers.get("origin");
  // 403, not 401: a 401 means « sign in again », and her page shows the code screen for it; a write from
  // another site is not a lapsed sign-in. Her own page never meets this answer.
  if (write && from !== null && from !== new URL(request.url).origin) return json({ error: "origin" }, 403, HERS);
  const response = await route(request, env, session, path, films);
  const out = new Response(response.body, response);
  if (!out.headers.has("referrer-policy")) out.headers.set("referrer-policy", HERS["referrer-policy"]);
  if (!out.headers.has("cache-control")) out.headers.set("cache-control", HERS["cache-control"]);
  return out;
}

/** Her two buttons on an example's page (the calls are written out in examples/kept.ts). */
const examplePost = (request: Request, path: string[]) => request.method === "POST" && path.length === 4 && path[0] === "api" && path[1] === "exemples";
/** A form, or a link: what comes back is a page, never JSON on her screen. */
const asksForPage = (request: Request) => (request.headers.get("accept") ?? "").includes("text/html");
async function exampleTap(request: Request, env: Env, id: string, action: string, session: string): Promise<Response> {
  const example = exampleOf(id), page = asksForPage(request);
  const seeOther = (location: string) => new Response(null, { status: 303, headers: { location, ...HERS } });
  if (!example || !["copie", "enlever", "remettre"].includes(action)) return page ? notFound() : json({ error: "not_found" }, 404);
  if (action === "copie") {
    const { card, made } = await examples.copy(env, example, { session }), to = `/cuisine/?carte=${card}`;
    return page ? seeOther(to) : json({ to, made });
  }
  if (action === "enlever") await examples.hide(env, id, { session });
  else await examples.bringBack(env, { session }, id);
  return page ? seeOther(`/exemple/${id}`) : json({ state: examples.stateOf(await examples.shelf(env), id) });
}

async function route(request: Request, env: Env, session: string, path: string[], asked: Promise<Film[]> | null): Promise<Response> {
  const method = request.method;
  const [first = "", second = "", third = ""] = path;
  if (path.length === 0) return new Response(null, { status: 302, headers: { location: "/cuisine/" } });
  // (design/product.md) Every page of hers with « Menu » has its number from the server, read beside the look and never after it.
  const dress = () => Promise.all([siteLook(env), recipes.waiting(env)]);
  type Dressing = Awaited<ReturnType<typeof dress>>;
  /** Each of her pages, in the living dress where this copy wears it: else the page as it is built. */
  const drawn = ([look, waiting]: Dressing, page: (look: Dressing[0], waiting: number) => string) => inClothes(page(look, waiting), env, look);
  // An example's page and its pictures are public since v2.179: their old addresses, and the old button's, lead there.
  const toExample = (name: string) => new Response(null, { status: 303, headers: { location: `/exemple/${name}`, ...HERS } });
  if (method === "GET" && path.length === 1 && first === "") {
    const wanted = exampleOf(new URL(request.url).searchParams.get("exemple"));
    if (wanted) return toExample(wanted.id);
    const [[look, waiting], opening] = await Promise.all([dress(), firstOpening(env)]);
    return html(inClothes(herPage(look, waiting), env, look, opening));
  }
  if (method === "GET" && first === "exemples" && path.length === 2) {
    const [, id = "", small = "", picture = ""] = /^([a-z0-9-]+?)(\.petite)?(\.jpg)?$/.exec(second) ?? [];
    return exampleOf(id) && (!small || picture) ? toExample(`${id}${small ? "-720" : ""}${picture}`) : picture ? notFound() : nowhere();
  }
  // « Mes souhaits »: her session only, never cached, a read and nothing more.
  if (method === "GET" && path.length === 1 && first === "souhaits") {
    const [wishes, dressing] = await Promise.all([herWishList(env), dress()]);
    return html(drawn(dressing, (look, waiting) => wishesPage(wishes, look, waiting, new URL(request.url).searchParams.get("ouvert"))), 200, HERS_FORM);
  }
  // Her touch on « Je n'en veux plus » or « Finalement, je le veux »: one event while it is true to
  // write it, then her wishes again — whatever was written, the page she reads says where the wish stands, that wish
  // open and in view.
  if (method === "POST" && path.length === 3 && first === "souhaits" && (third === "retirer" || third === "reprendre")) {
    if (isId(second)) await herWishTouch(env, second, third === "reprendre", session);
    const location = isId(second) ? `/cuisine/souhaits?ouvert=${second}#w-${second}` : "/cuisine/souhaits";
    return new Response(null, { status: 303, headers: { location, ...HERS } });
  }
  // « Mes souvenirs »: her session only, never cached, a read and nothing more; then her two touches, one
  // row while it is true to write it, and the page again, that memory in view.
  if (method === "GET" && path.length === 1 && first === "souvenirs") {
    const [{ list, onSite }, dressing] = await Promise.all([data.together(env, { list: memories.listReading(env), onSite: onHerSiteReading(env) }), dress()]);
    return html(drawn(dressing, (look, waiting) => memoriesPage(list, onSite, look, waiting, new URL(request.url).searchParams.get("ouvert"))), 200, HERS_FORM);
  }
  if (method === "POST" && path.length === 3 && first === "souvenirs" && (third === "retirer" || third === "reprendre")) {
    if (isId(second)) await memories.take(env, second, third === "retirer", { session });
    const location = isId(second) ? `/cuisine/souvenirs?ouvert=${second}#s-${second}` : "/cuisine/souvenirs";
    return new Response(null, { status: 303, headers: { location, ...HERS } });
  }
  // The photo page: fixed words and a way out, her session only; nothing is read of hers, and nothing written.
  if (method === "GET" && path.length === 1 && first === "belle-photo") return html(drawn(await dress(), (look, waiting) => studio(env, look, waiting)));
  // « Menu » (design/product.md): the page of the rows its panel shows; a read of how many wishes she has, and nothing more.
  if (method === "GET" && path.length === 1 && first === "menu") {
    const [wishes, dressing] = await Promise.all([herWishCount(env), dress()]);
    return html(drawn(dressing, (look, waiting) => menuPage(wishes, look, waiting)));
  }
  // Her page about her agent (design/product.md): fixed words, her session only; nothing read of hers, nothing written.
  if (method === "GET" && path.length === 1 && first === AGENT_PATH) return html(drawn(await dress(), (look, waiting) => agentPage(look, undefined, waiting, env.PUBLIC_SOURCE === "oui")));
  // « Quoi de neuf ? ». Served to this phone, its lines are read: one event when one of them was not.
  if (method === "GET" && path.length === 1 && first === NEWS_PATH) {
    const [films, dressing] = await Promise.all([asked ?? filmsOf(env), dress()]);
    const lines = newsLines(films), page = drawn(dressing, (look, waiting) => newsPage(lines, look, waiting));
    await served(env, session, lines);
    return html(page);
  }
  // « Mes vidéos » (design/product.md): the page, and a film's address. With no film in the list, neither is there.
  if (method === "GET" && path.length === 1 && first === "videos") {
    const [films, dressing] = await Promise.all([asked ?? filmsOf(env), dress()]);
    return films.length ? html(drawn(dressing, (look, waiting) => videosPage(films, look, waiting))) : nowhere();
  }
  if (method === "GET" && first === "video" && path.length === 2) return video(request, env, second);
  if (method === "GET" && first === "photo" && path.length === 2) return photo(request, env, second);
  if (method === "GET" && first === "photo" && path.length === 3 && third === String(SMALL)) return photo(request, env, second, true);
  if (method === "GET" && first === "page" && path.length === 2) return pageFile(second) ?? counterFile(env, second) ?? notFound();
  if (first !== "api") return method === "GET" && !["photo", "video", "page"].includes(first) ? nowhere() : notFound();
  if (method === "GET" && second === "thread" && path.length === 2) {
    // THREE ROUND TRIPS, not sixteen. The first: what may have to be
    // written before her thread is read — in one batch, the welcome among it, and a turn past its limit, a wish of hers
    // and a look put back only looked for; each is written, in this order, on the rare read that finds one.
    // Her page says whether it draws the microphone: where it does, the welcome's third line names it; where it says
    // it does not, that line is not written at all; nor where her side may wear the living dress.
    const asked = new URL(request.url).searchParams;
    const welcome = await data.welcome(env, asked.get("micro") === "1", asked.get("micro") !== "0", wearable(env));
    // How far back she reads: the last forty messages, or what her page holds already, or what leads to
    // something older. Worked out here, after the welcome is written, so no trip is added. An id badly written is no id.
    const idOf = (name: string) => { const id = asked.get(name); return id !== null && isId(id) ? id : null; };
    const beginning = data.beginning(env, { from: idOf("from"), older: asked.get("older") === "1", around: idOf("around") });
    // Whether a home is still to be offered to her: no question at all while the release offers none.
    const offer = offerDue(env);
    // What he has ended of what did not work for her is looked for in the same trip, and can never stop it (mended.ts).
    // (« Je l'ai faite ») Who cooked her dishes is asked in the same trip (cooked-line.ts).
    const cooked = await cookedAsk(env);
    const { first, ended, also } = await withEnds(env, [data.stuckTurns(env), ...offer, ...welcome, beginning, wishesToShow(env), putBack(env)], cooked ? [cooked.ask] : []);
    const [begun, wishes, undone] = first.slice(-3); // the last three of this list, in its order; the ends come apart
    // Only a page that says it can hold a part of her thread (`part=1`) is given one. A page opened before this release
    // puts each answer in place of all it holds, and would lose the rest of her thread at its next read: it is given everything.
    const begin = asked.get("part") === "1" ? ((begun as data.Begin[])[0] ?? data.WHOLE) : data.WHOLE;
    await data.freezeStuckTurns(env, first[0] as { id: string }[]);
    // A wish of hers that is on live gets its line and its card, once (A.2 `wish.ready`; wishes.ts).
    await showHerWishes(env, WORDS["wish.ready"], wishes as { id: string; look: string | null }[]);
    if (offer.length && first[1]?.length) await makeOffer(env, WORDS["offer.ready"]);
    await sayPutBack(env, undone as { id: number; at: string }[]);
    await sayEnds(env, ended);
    if (cooked && also[0]) await sayCooked(env, cooked, also[0]);
    // The running turn is read FIRST, before her messages and everything else of this answer. Read
    // after them, a turn that ended in between left an answer with neither its reply nor a running turn: her page
    // stopped asking, and the reply — stored — did not show until she sent again or came back. Read first, the worst
    // an answer can do is name a turn that has just ended: her page asks about it, finds it ended, and reads again.
    const turn = await data.runningTurn(env);
    // Everything else in one batch: one moment of the database, so a reply is never here without its card.
    const all = await withWindows(env, (windows) => data.together(env, {
      windows,
      messages: data.threadReading(env, begin), older: data.olderReading(env, begin), cards: recipes.cardsReading(env, begin),
      // The cards of the looks proposed in these turns: each with what became of it; buttons while `ouverte`.
      looks: lookReading(env, data.THREAD_TURNS, begin), wishCards: wishCardsReading(env),
      corrects: recipes.correctLines(env, begin), wishLines: wishCard.wishLines(env, begin), wishAsks: wishCard.wishAsksReading(env, data.THREAD_TURNS, begin), asked: wishCard.askedReading(env, asked.get("souhaits") === "1"), recalls: recipes.recallLines(env, begin),
      // Always of the whole thread, whatever was asked.
      recipes: recipes.recipesReading(env), leads: recipes.leadsReading(env), avis: data.avisReading(env), wishes: wishCountReading(env),
      // Her memories, for the cards alone: how many, every text ever kept, and what her site shows, while a card waits.
      counts: memories.countsReading(env), texts: memories.textsReading(env), pages: pagesReading(env, true),
    }));
    // A wish's card comes with the line it is drawn under: of a part of her thread, those of its lines alone.
    const lines = new Set(all.messages.map((m) => m.id));
    const wishCards = begin === data.WHOLE ? all.wishCards : all.wishCards.filter((c) => lines.has(c.after));
    const cards = withMemories(all.cards, all.counts, all.texts, all.pages);
    return json({
      // The site's own clock: her page reads how old her last message is against it, never against her phone's.
      now: new Date().toISOString(),
      messages: wishCard.withQuestion(wearable(env) ? data.openingLines(all.messages) : all.messages, all.asked), older: all.older, cards: wearable(env) ? onPlates(cards, all.windows) : cards, looks: [...all.looks, ...wishCards], turn, todo: recipes.todoOf(all.recipes, all.leads),
      avis: all.avis, corrects: { ...all.corrects, ...all.wishLines }, wishAsks: all.wishAsks, recalls: all.recalls, wishes: all.wishes,
    });
  }
  if (method === "GET" && second === "turn" && path.length === 3) return turnState(env, third);
  if (method === "POST" && second === "turn" && path.length === 4 && path[3] === "retry") return retry(env, third, session);
  if (method === "POST" && second === "message" && path.length === 2) return message(request, env, session);
  if (method === "POST" && second === "card" && path.length === 4) return cardTap(env, third, path[3]!, session);
  // « Corriger cette recette », reached from a recipe's public page: the card's own « Corriger », the
  // card found from the recipe's public slug. A slug that names nothing, or a recipe withdrawn: not found, nothing written.
  // « Poser une question », beside it: the same card, the same road, its own line.
  if (method === "POST" && second === "recette" && path.length === 4 && (path[3] === "corriger" || path[3] === "question")) {
    let slug: string | null = null;
    try { slug = decodeURIComponent(third); } catch { slug = null; }
    const card = slug ? await recipes.cardToCorrect(env, slug) : null;
    if (card && path[3] === "corriger") return cardTap(env, card, "correct", session);
    const tapped = card ? await recipes.question(env, card, session) : "none";
    return tapped === "none" ? json({ error: "not_found" }, 404) : json({ tapped });
  }
  if (method === "POST" && second === "todo" && path.length === 3) return todoTap(request, env, third, session);
  if (examplePost(request, path)) return exampleTap(request, env, third, path[3]!, session);
  if (method === "POST" && second === "look" && path.length === 4) return lookTap(env, third, path[3]!, session);
  if (method === "POST" && second === "avis" && path.length === 2) return avis(request, env, session);
  if (method === "POST" && second === "photo" && path.length === 4) return photoTap(request, env, third, path[3]!, session);
  if (method === "PUT" && second === "photo" && path.length === 3) return putPhoto(request, env, third);
  if (method === "PUT" && second === "original" && path.length === 3) return putOriginal(request, env, third);
  if (method === "POST" && second === "event" && path.length === 2) return pageEvent(request, env, session);
  if (method === "POST" && second === "search" && path.length === 2) return search(request, env);
  // The demo only: which replies its second fixed line is drawn under — asked by the demo's own script.
  if (demo.isDemo(env) && method === "GET" && second === "demo" && path.length === 2) return json({ stays: await demo.staysUnder(env) });
  return json({ error: "not_found" }, 404);
}


/** Her message, kept before anything else; then a turn if none runs and the key is there (§3, §4, §6). */
async function message(request: Request, env: Env, session: string): Promise<Response> {
  const body = await request.json<{ id?: unknown; text?: unknown; photo_ids?: unknown; more?: unknown }>().catch(() => null);
  const photoIds = Array.isArray(body?.photo_ids) ? body.photo_ids : null;
  // A refusal is the site's own fault, not hers: he is told, with the status and the text's length — never the text.
  const refuse = async () => {
    await data.addEvent(env, "alerte", { cause: "message refusé", status: 400, length: typeof body?.text === "string" ? body.text.length : null });
    return json({ error: "bad_message" }, 400);
  };
  if (!body || !isId(body.id) || typeof body.text !== "string" || body.text.length > MAX_MESSAGE_CHARS
    || !photoIds || photoIds.length > recipes.MAX_PHOTOS || !photoIds.every(isId)) return refuse();
  // Nothing in it — no words one can read, and no photo of hers that exists: never stored as an empty bubble (§6).
  const photos = await data.photoRows(env, photoIds);
  if (blank(body.text) && photos.length === 0) return refuse();
  await data.freezeStuckTurns(env);
  // That id already holds other words of hers: refused, so her page puts these back in her box, and they leave under a new id.
  if (!(await data.storeMessage(env, body.id, body.text, photoIds, session))) return json({ error: "other_words" }, 409);
  // A part of a long text that is not its last: stored like any message, and it opens no turn — the last
  // part's turn takes every waiting message; if it never comes, her next message's turn does. Nothing is stored about it.
  if (body.more === true) return json({ stored: true, turn: null });
  const forModel = !blank(body.text) || photos.some((p) => p.original === 0);
  if (!forModel) {
    // Nothing to answer (§6): the chat's one line, on every post of it — a resend repairs a line a failure left out.
    // It counts what her message holds, and nothing her page asserts: a photo the server refused is not in it.
    await data.answerUnreadable(env, body.id, photos.filter((p) => p.original === 1).length, session);
    return json({ stored: true, turn: null });
  }
  if (!env.ANTHROPIC_API_KEY) {
    await data.answerWithoutKey(env, body.id);
    return json({ stored: true, turn: null });
  }
  const turnId = await start(env, { why: "message" });
  return json({ stored: true, turn: turnId ?? (await data.runningTurn(env)) });
}

/** Opens a turn if its condition holds and hands it to the turn object, which answers at once and runs on (§6). */
async function start(env: Env, opening: data.Opening): Promise<string | null> {
  if (!env.ANTHROPIC_API_KEY) return null;
  const turnId = await data.openTurn(env, opening);
  if (!turnId) return null;
  try {
    await env.TURNS.get(env.TURNS.idFromName(TURN_OBJECT_NAME)).run(turnId);
  } catch (e) {
    console.error("turn object", e instanceof Error ? e.message : String(e));
    await data.endTurn(env, turnId, "échoué", "turn object", true);
  }
  return turnId;
}

/**
 * Her tap on « Réessayer » (§6, « Each tap »): one new turn on the failed turn's messages, only while the thread shows
 * the button for it. A second tap is an event only, and answers with the turn the first one made.
 */
/**
 * « Je garde » and « Non merci » on a look's card (v2.29 (a), v2.47): her tap alone keeps a look — one event —
 * and he is told, with his button that puts the old one back (wishes.ts). A second tap, or a tap on a card folded or
 * answered, writes nothing and says what the card already says.
 */
async function lookTap(env: Env, lookId: string, action: string, session: string): Promise<Response> {
  if (action !== "keep" && action !== "decline") return notFound();
  const tapped = action === "keep" ? await keepLook(env, lookId) : await declineLook(env, lookId);
  if (tapped === "unknown") return notFound();
  if (action === "keep") await data.addEvent(env, "tap", { tap: "keep", look: lookId, tapped }, "elle", null, null, session);
  // He is told of the look the site now has — the card's own row, or the look its change was put onto.
  if (action === "keep" && tapped === "done") await tellLookKept(env, (await currentLook(env))?.id ?? lookId);
  // After « Je garde » her kitchen wears the look at once: the answer carries what her page sets
  // where it stands — the body's classes, the ground's colour, the variant's sheet — with no reload.
  if (action === "keep") {
    const look = await siteLook(env);
    return json({ tapped, look: { dress: dressed("", look).trim(), ground: groundOf(look), css: look.css ?? "", kept: look.themeKept === true } });
  }
  return json({ tapped });
}

/**
 * He put a look of hers back (A.2 `look.undone`): she is told by one fixed line of the chat, where she
 * will see it — at the end of her thread, at the minute he did it. The put-back's own event is what makes it, at a
 * read of her thread, as a wish's « Voilà ce que tu avais demandé. » is made: the address Telegram calls writes nothing
 * in her thread (test-node/wish-site.test.ts). Once, however many reads arrive; no turn starts. And only while it is
 * true: for the put-back the site stands on now, the newest of all that changed its look — never one that came before.
 */
const putBack = (env: Env) => env.DB.prepare(`SELECT u.id, u.at FROM event u WHERE u.id = (SELECT max(g.id) FROM event g WHERE g.kind = 'look gardé')
  AND u.who = 'lui' AND json_extract(u.data, '$.undoes') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM message m WHERE m.fixed_id = 'look.undone' AND m.at = u.at)`);
async function sayPutBack(env: Env, [u]: { id: number; at: string }[]): Promise<void> {
  if (!u) return;
  await env.DB.prepare("INSERT OR IGNORE INTO message (id, who, text, fixed_id, at) VALUES (?, 'chat', ?, 'look.undone', ?)")
    .bind(await onceId(`look.undone:${u.id}`, u.at), WORDS["look.undone"], u.at).run();
}

/** A thumb under the chat's latest reply: `{ message, value, reason }` → one `avis` event; anything else is refused. */
async function avis(request: Request, env: Env, session: string): Promise<Response> {
  let body: { message?: unknown; value?: unknown; reason?: unknown } | null = null;
  try { body = JSON.parse(await request.text()); } catch { body = null; }
  const value = body?.value, reason = body?.reason ?? null;
  if (!body || typeof body.message !== "string" || (value !== "up" && value !== "down" && value !== "retiré")) return json({ error: "bad_avis" }, 400, HERS);
  if (reason !== null && !(value === "down" && (data.AVIS_REASONS as readonly unknown[]).includes(reason))) return json({ error: "bad_avis" }, 400, HERS);
  return (await data.addAvis(env, session, body.message, value, reason as string | null)) ? json({ stored: true }) : notFound();
}

async function retry(env: Env, id: string, session: string): Promise<Response> {
  if (!isId(id)) return json({ error: "not_found" }, 404);
  await data.freezeStuckTurns(env);
  if (!(await data.turnRow(env, id))) return json({ error: "not_found" }, 404);
  const turnId = await start(env, { why: "retry", of: id });
  if (turnId) return json({ turn: turnId });
  await data.addEvent(env, "tap", { tap: "retry", turn: id, again: true }, "elle", null, null, session);
  const made = await data.retryOf(env, id);
  return json({ turn: made }, made ? 200 : 409);
}

/**
 * Her tap on a card's button (§6, « Each tap »): `done` when its writes are in; a second tap on a used button is an
 * event only and says so (`state.done` on her page); an unknown card or action is a 404.
 */
async function cardTap(env: Env, id: string, action: string, session: string): Promise<Response> {
  if (!isId(id)) return json({ error: "not_found" }, 404);
  if (action === "takeoff") {
    const card = await recipes.takeOff(env, id, session);
    return card ? json({ card }) : json({ error: "not_found" }, 404);
  }
  // The card of a wish: its yes and its no; its « Corriger » is any card's, told by whose card it is.
  if (action === "note" || action === "nothanks") {
    const answered = await wishCard.answer(env, id, action === "note", { session });
    return answered === "none" ? json({ error: "not_found" }, 404) : json({ tapped: answered });
  }
  const tapped = action === "publish" ? await recipes.publish(env, id, session)
    : action === "correct" ? (await wishCard.stateOf(env, id) ? await wishCard.correctWish(env, id, session) : await recipes.correct(env, id, session, await onceId(id, "correct.ask"), WORDS["correct.ask"]))
      : action === "withdraw" ? await recipes.withdraw(env, id, session)
        : action === "restore" ? await recipes.restore(env, id, session)
          : action === "uncorrect" ? await recipes.takeBack(env, id, session) : "none";
  return tapped === "none" ? json({ error: "not_found" }, 404) : json({ tapped });
}

/**
 * Her tap on a line of « À compléter », or on the recall's: the recipe's card and its label, whatever
 * it lacks — with nothing missing, that it waits for « Publier », on its latest card, buttons live. Never a turn,
 * never a model call — so it does the same while a turn runs. Off the list since: 404, and her page reads again.
 */
async function todoTap(request: Request, env: Env, recipeId: string, session: string): Promise<Response> {
  const body = await request.json<{ field?: unknown }>().catch(() => null);
  const field = typeof body?.field === "string" ? body.field : null;
  if (!isId(recipeId) || (field !== null && !(recipes.GAP_FIELDS as readonly string[]).includes(field))) return json({ error: "not_found" }, 404);
  const shown = await recipes.todoAsk(env, recipeId, session);
  return shown ? json(shown) : json({ error: "not_found" }, 404);
}

/** A turn as her page reads it: its status; what the chat wrote for it is in the thread, which her page then reads. */
async function turnState(env: Env, id: string): Promise<Response> {
  if (!isId(id)) return json({ error: "not_found" }, 404);
  await data.freezeStuckTurns(env);
  const turn = await data.turnRow(env, id);
  if (!turn) return json({ error: "not_found" }, 404);
  return json({ status: turn.status });
}

/** A photo the server will not take (§6, v2.11): he is told, with the status, the type and the size; nothing is stored. */
async function refusePhoto(request: Request, env: Env, status: number, error: string): Promise<Response> {
  await data.addEvent(env, "alerte", {
    cause: "photo refusée", status, type: (request.headers.get("content-type") ?? "").slice(0, 100),
    bytes: Number(request.headers.get("content-length")) || null,
  });
  return json({ error }, status);
}

async function putPhoto(request: Request, env: Env, id: string): Promise<Response> {
  const messageId = request.headers.get("x-message-id");
  if (!isId(id) || !isId(messageId)) return refusePhoto(request, env, 400, "bad_photo");
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= MAX_PHOTO_BYTES)) return refusePhoto(request, env, 413, "size");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_PHOTO_BYTES) return refusePhoto(request, env, 413, "size");
  // The server strips, it does not refuse (§5, v2.4): the cleaned bytes are what is hashed, stored and served.
  const clean = cleanJpeg(bytes);
  if (!clean.ok) return json({ refused: clean.reason }, 415);
  await data.storePhoto(env, id, messageId, clean.bytes, clean);
  return json({ stored: true });
}

async function putOriginal(request: Request, env: Env, id: string): Promise<Response> {
  const messageId = request.headers.get("x-message-id");
  if (!isId(id) || !isId(messageId) || !request.body) return refusePhoto(request, env, 400, "bad_photo");
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= MAX_ORIGINAL_BYTES)) return refusePhoto(request, env, 413, "size");
  const type = (request.headers.get("content-type") ?? "").slice(0, 100) || "application/octet-stream";
  await data.storeOriginal(env, id, messageId, request.body, length, type);
  return json({ stored: true });
}

/**
 * « Retirer cette photo » and « Remettre »: one event, nothing deleted. A second touch says
 * `again`. 409 with `busy` while a turn is running — her page asks again when it has ended — and with `held` when a
 * recipe holds it; « Remettre » is refused with `resend` when the photo can only be sent again. `since`: the hour of her touch, by the site's clock; put back after it, the photo is left where it is: `again`.
 */
async function photoTap(request: Request, env: Env, id: string, way: string, session: string): Promise<Response> {
  if (!isId(id) || (way !== "out" && way !== "back")) return json({ error: "not_found" }, 404);
  const asked = await request.json<{ since?: unknown } | null>().catch(() => null);
  const hour = way === "out" && typeof asked?.since === "string" ? Date.parse(asked.since) : NaN;
  await data.freezeStuckTurns(env);
  const tapped = await data.movePhoto(env, id, way === "out", "elle", session, Number.isNaN(hour) ? null : new Date(hour).toISOString());
  if (tapped === "none") return json({ error: "not_found" }, 404);
  return tapped === "done" || tapped === "again" ? json({ tapped }) : json({ [tapped]: true }, 409, HERS);
}

/** `small`: its small copy, kept a year like the large one — but never the large one standing in for it. */
async function photo(request: Request, env: Env, id: string, small = false): Promise<Response> {
  if (!isId(id)) return notFound();
  const copy = small ? await data.herSmallPhoto(env, id, request) : null;
  const object = small ? copy?.object : await data.herPhoto(env, id, request);
  if (!object) return notFound();
  const headers = new Headers({ "content-type": "image/jpeg", etag: object.httpEtag, "cache-control": copy?.standIn ? "private, no-cache" : "private, max-age=31536000, immutable" });
  if (!("body" in object)) return new Response(null, { status: 304, headers });
  const { body } = object as R2ObjectBody;
  const range = object.range as { offset?: number; length?: number } | undefined;
  if (request.headers.has("range") && range && range.offset !== undefined) {
    const length = range.length ?? object.size - range.offset;
    headers.set("content-range", `bytes ${range.offset}-${range.offset + length - 1}/${object.size}`);
    return new Response(body, { status: 206, headers });
  }
  return new Response(body, { headers });
}

/** A film's mark for a phone that keeps it: its own print, so that it is known before the bucket is asked. */
const markOf = (film: Film) => `"${film.sha256}"`;
/**
 * The piece of a film a request asks for: null for the whole of it — no range, one the standard lets a server pass over
 * (several at once, another unit, one that ends before it begins), or one asked under another file's mark — and "past"
 * for a piece that begins after the end.
 */
function pieceOf(request: Request, film: Film): { offset: number; length: number } | "past" | null {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range")?.trim() ?? "") ?? [], held = request.headers.get("if-range");
  if (from === undefined || to === undefined || (!from && !to) || (from && to && Number(to) < Number(from))) return null;
  if (held !== null && held.trim() !== markOf(film)) return null;
  const offset = from ? Number(from) : Math.max(0, film.bytes - Number(to)), end = from && to ? Math.min(Number(to), film.bytes - 1) : film.bytes - 1;
  return offset >= film.bytes ? "past" : { offset, length: end - offset + 1 };
}

/**
 * A film, whole or in pieces (design/product.md): an iPhone asks for pieces, and plays nothing without them. ONLY a
 * print that is in a list, to a signed-in phone (`herSection` has asked): no film is read for any other. The
 * piece is worked out on the list's own weight, so R2 is asked for bytes that are there; a file of another weight is
 * not the film the list names, and is not served. A film's name is its print: her phone may keep it for a year.
 */
async function video(request: Request, env: Env, name: string): Promise<Response> {
  const [, sha256, ext] = /^([0-9a-f]{64})\.(mp4|jpg)$/.exec(name) ?? [], film = sha256 && (await filmNamed(env, sha256));
  if (!film) return notFound();
  if (ext === "jpg") {
    const kept = film.picture ? null : await data.herFilmPicture(env, film.sha256), picture = film.picture ?? (kept && kept.size <= PICTURE_MAX ? kept.body : null);
    if (!picture) return notFound();
    return new Response(picture, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } });
  }
  const headers = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", etag: markOf(film), "cache-control": "private, max-age=31536000, immutable" });
  if (request.headers.get("if-none-match")?.includes(markOf(film))) return new Response(null, { status: 304, headers });
  const piece = pieceOf(request, film);
  if (piece === "past") return new Response(null, { status: 416, headers: { "content-range": `bytes */${film.bytes}` } });
  const object = await data.herFilm(env, film.sha256, piece ?? undefined);
  if (object && object.size !== film.bytes) console.error("video", `${film.sha256}: ${object.size} bytes in the bucket, ${film.bytes} in the list`);
  if (!object || object.size !== film.bytes) return notFound();
  headers.set("content-length", String(piece ? piece.length : film.bytes));
  if (piece) headers.set("content-range", `bytes ${piece.offset}-${piece.offset + piece.length - 1}/${film.bytes}`);
  return new Response(object.body, { status: piece ? 206 : 200, headers });
}

/** What her page reports (§12), under the sign-in it came in on. */
async function pageEvent(request: Request, env: Env, session: string): Promise<Response> {
  const raw = (await request.text()).slice(0, 8_000);
  let event: { kind?: unknown; data?: unknown } | null = null;
  try {
    event = JSON.parse(raw);
  } catch {
    event = null;
  }
  if (!event || typeof event.kind !== "string" || !PAGE_EVENTS.has(event.kind) || typeof event.data !== "object" || event.data === null) {
    return json({ error: "bad_event" }, 400);
  }
  // The « × » on a photo she has chosen has the name of the thread's own event, and `from` is what tells them
  // apart: her page can never write one that takes a photo out of the thread.
  if (event.kind === "photo retirée") delete (event.data as { from?: unknown }).from;
  await data.addEvent(env, event.kind, event.kind === "recherche" ? searchEvent(event.data) : event.data, "elle", null, (request.headers.get("user-agent") ?? "").slice(0, 300), session);
  // A tap the site could not carry out: he is told — once for a card and a kind of tap in an hour. A line of her list counts by its recipe; a tap that names neither, by its kind alone.
  const d = event.data as { tap?: unknown; card?: unknown; recipe?: unknown; status?: unknown };
  if (event.kind === "erreur" && typeof d.tap === "string") {
    const on = typeof d.card === "string" ? { card: d.card.slice(0, 64) } : typeof d.recipe === "string" ? { recipe: d.recipe.slice(0, 64) } : {};
    await data.tapFailed(env, d.tap.slice(0, 40), on, Number(d.status) || 0);
  }
  return json({ stored: true });
}
