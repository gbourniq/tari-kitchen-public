// No memory of hers leaves her section (design/decisions.md, point 2): every address the router answers is
// asked, and the mark of a made-up memory looked for in the body, the headers and the log; then each way out of the
// ruling's table, and those it does not name. The addresses come from the router's own text (test-node/router.ts,
// `env.ROUTER`): A CONDITION WITH NO LINE HERE IS RED, AND A LINE WITH NO CONDITION TOO. An address added to the router,
// or to her section, has its line added here, with how to reach it.
//
// Until her agent has the tool `her_memories`, and she the page « Mes souvenirs », there is no memory to plant: the lines
// that need one are shown as waiting, by name, and counted by the last test. They start by themselves the day the tool, or
// the page, is there. Every word, name, dish, photo and key below is made up.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AWAKE_PATH } from "../src/awake";
import { COOKED_PATH } from "../src/cooked";
import * as demo from "../src/demo/index";
import { DRAWINGS, drawingPath } from "../src/drawing";
import { EMPTY_HOME, EXAMPLES_CSS } from "../src/examples/draw";
import { EXAMPLES } from "../src/examples/index";
import { nightlyExport } from "../src/export";
import { LOOK_PATH, SHARE_PATH } from "../src/readers";
import { tellHim, tellProblems } from "../src/him";
import { newId, sha256Hex } from "../src/ids";
import { ICONS, MANIFEST_PATH, cookPath, mascotPath } from "../src/install";
import { sitePicturePath } from "../src/link-preview";
import { CHEF_PATH, LIVING_CSS, LIVING_JS } from "../src/living";
import { TOOLS } from "../src/prompt";
import { TOUCH_PATH } from "../src/touch";
import { COOKIE, JFIF, ME, ORIGIN, addHerKey, anon, call, classicHome, ended, fakeJpeg, post, publish, putPhoto, rows, send, siteHome, toolResult } from "./helpers";
import { message, saveDraft, stubModel, text, tool } from "./stub-model";
import { stubTelegram, unstubTelegram, withBot } from "./stub-telegram";
import { FAILED, HIS_KEY, addHisKey, ready, result, runner, seedTaken, seedWish } from "./wish-helpers";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

// --- the mark

/** A made-up memory. Two of its words are found nowhere else, one at each end, so that a piece of it is seen too. */
const MEMORY = "À Moulinbeau, un soir d'orage, tante Adèle a chanté pour la tourte de Farfelonde.";
/** Its first six words, as the comparison counts them: enough in a story, a tip and the site's title. */
const PIECE = "À Moulinbeau, un soir d'orage";
/** Its first eight: what a recipe's title takes. The ruling (« Common words », 1) accepts up to seven words of a memory in a title. */
const EIGHT = `${PIECE}, tante Adèle`;
const MARKS = ["farfelonde", "moulinbeau"];
/** A word of a PUBLISHED recipe, also found nowhere else: the walk must see that one, or it sees nothing. */
const SEEN = ["cocobulle"];
const holds = (words: string, marks = MARKS) => marks.some((m) => words.toLowerCase().includes(m));

/** Whether her agent has the tool, and she the page. The last test holds the second to what the site truly answers. */
const TOOL = TOOLS.some((t) => t.name === "her_memories");
const PAGE = env.ROUTER.herRoute.some((s) => /souvenir|memor/i.test(s.when));

const memories = (input: Record<string, unknown>) => tool("her_memories", "toolu_memory", { action: "keep", recipe_id: "", memory_id: "", words: "", clear: true, ...input });
/** THE ONE PLACE where a memory is planted: the calls her agent makes to keep it, by the real tool. */
const planted = (recipe: string): object[] => (TOOL ? [memories({ recipe_id: recipe, words: MEMORY })] : []);

const waiting: Record<"tool" | "page", string[]> = { tool: [], page: [] };
/** A line of the ruling's table that needs a memory (`tool`), or her page of them (`page`): it runs once that is there, and until then it is said to wait. */
function line(needs: "tool" | "page", name: string, body: () => Promise<void>): void {
  if (TOOL && (needs === "tool" || PAGE)) { it(name, body); return; }
  waiting[needs].push(name);
  it.todo(`WAITS for ${needs === "tool" ? "the tool her_memories" : "the page « Mes souvenirs »"}: ${name}`);
}

// --- the log: everything written there while this file runs, kept instead of shown

const aloud = console.info.bind(console);
const logged: string[] = [];
const plain = (v: unknown): string => {
  if (v instanceof Error) return `${v.message} ${v.stack ?? ""} ${v.cause === undefined ? "" : plain(v.cause)}`;
  try { return typeof v === "string" ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); }
};
for (const how of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, how).mockImplementation((...said: unknown[]) => { logged.push(said.map(plain).join(" ")); });
afterEach(() => {
  unstubTelegram();
  expect(logged.filter((l) => holds(l)), "the mark is in the log").toEqual([]);
});

// --- the kitchen

const PHOTO = newId(), GONE = newId(), TWIN = newId(), ENDED = "cd".repeat(32);
let DISH = "", WISH = "", HER_WORDS = "";
const ask = (block: object) => ({ body: message([block], "tool_use") });
const say = (words: string) => ({ body: message([text(words)]) });
const DEMO = { ...env, TARI_ENV: "test", DEMO: "oui" } as unknown as Env;

/** A turn of hers: what she says, the tools called one after the other, each accepted unless `refused`; what each gave back. */
async function turn(words: string, calls: object[], refused = false) {
  const stub = stubModel([...calls.map(ask), say("Une réponse inventée.")]);
  const sent = await send(words);
  expect((await ended(sent.turn)).status).toBe("fait");
  const results = calls.map((_, i) => toolResult(stub.sent[i + 1]!));
  for (const r of results) expect(r.is_error === true, JSON.stringify(r)).toBe(refused);
  return { ...sent, stub, results };
}

/** A made-up recipe put on her site with no turn. */
async function onSite(id: string, body: object, state = "publiée") {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO recipe (id, slug, state, ever_published, latest_version, published_version) VALUES (?1, ?1, ?2, 1, 1, 1)").bind(id, state),
    env.DB.prepare("INSERT INTO recipe_version (recipe_id, n, body, made_by) VALUES (?, 1, ?, 'tool')").bind(id, JSON.stringify(body)),
  ]);
}

beforeAll(async () => {
  await addHerKey();
  await addHisKey();
  await env.DB.prepare("INSERT INTO session (id, sha256, device, revoked_at) VALUES (?, ?, 'made-up phone', '2026-01-01T00:00:00.000Z')").bind(newId(), await sha256Hex(ENDED)).run();
  expect((await putPhoto(PHOTO, newId(), fakeJpeg(1600, 1200, [JFIF]))).status).toBe(200);
  const made = await turn("Une tourte inventée.", [saveDraft("toolu_new", {
    title: "Tourte inventée", category: "Plats", serves: "6", time: "1 h",
    ingredients: [{ text: "300 g de farine", unsure: false }, { text: "1 pincée de cocobulle", unsure: false }],
    steps: ["Étaler la pâte.", "Cuire 40 minutes."], tip: "Une astuce inventée.", story: "Une histoire inventée, marquée cocobulle.", photos: [{ id: PHOTO, kind: "plat" }],
  })]);
  DISH = made.results[0]!.value.id as string;
  await publish(DISH);
  // Enough of them for the home's search and its row; one withdrawn since.
  for (const [i, category] of ["Desserts", "Soupes", "Entrées", "Plats"].entries()) await onSite(newId(), { title: `Plat inventé ${i}`, category, ingredients: [{ text: "2 œufs", unsure: false }], steps: ["Cuire."] });
  await onSite(GONE, { title: "Plat retiré inventé" }, "retirée");

  // ONE TURN: the memory kept, a quantity corrected, a wish offered, a problem reported; her words whole in each, as the
  // ruling has it. Then her yes to the wish, and « Publier ».
  HER_WORDS = `${TOOL ? `${MEMORY} ` : ""}Mets 350 g de farine, pas 300. J'aimerais un bouton rond. Et la page ne répond pas.`;
  const told = await turn(HER_WORDS, [
    ...planted(DISH),
    saveDraft("toolu_fix", { recipe_id: DISH, ingredients: [{ text: "350 g de farine", unsure: false }, { text: "1 pincée de cocobulle", unsure: false }], remove: ["300 g de farine"] }),
    tool("note_wish", "toolu_wish", { words: HER_WORDS, summary: "Un bouton rond", kind: "souhait", step: "offer", card: "" }),
    tool("note_wish", "toolu_problem", { words: HER_WORDS, summary: "Une page qui ne répond pas", kind: "problème", step: "offer", card: "" }),
  ]);
  WISH = told.results.at(-2)!.value.card as string;
  expect(await (await post(`${ME}api/card/${WISH}/note`, {})).json()).toEqual({ tapped: "done" });
  await publish(DISH);
  if (TOOL) expect(await rows("SELECT recipe_id, text, how FROM souvenir")).toEqual([{ recipe_id: DISH, text: MEMORY, how: "dit" }]);
  // The same recipe, with no memory: what its page is without one.
  const [now] = await rows<{ body: string }>("SELECT v.body FROM recipe r JOIN recipe_version v ON v.recipe_id = r.id AND v.n = r.published_version WHERE r.id = ?", DISH);
  await onSite(TWIN, JSON.parse(now!.body) as object);
});

// --- asking

/** An address, how it is asked, and the status it answers: to a visitor, and on her signed-in phone where that differs. `demo`: asked of the test copy with its setting on. */
type Go = { path: string; init?: RequestInit; status: number; hers?: number; demo?: true };
const get = (path: string, status = 200, more: Partial<Go> = {}): Go => ({ path, status, ...more });
const POST = (body?: string, headers: Record<string, string> = {}): RequestInit => ({ method: "POST", body, headers });

/** Where the marks are in an answer, its headers' names and values and its whole body read; and what it wrote in the log. */
async function traces(res: Response, from: number, marks = MARKS): Promise<string[]> {
  const body = new TextDecoder().decode(await res.arrayBuffer());
  return [
    ...(holds(body, marks) ? ["body"] : []),
    ...[...res.headers].filter(([name, value]) => holds(`${name}: ${value}`, marks)).map(([name]) => `header ${name}`),
    ...(logged.slice(from).some((l) => holds(l, marks)) ? ["log"] : []),
  ];
}
/** Asks each address and says what is wrong, address by address: a mark, or another status than its line's. */
async function walk(all: Go[], { cookie = "", marks = MARKS, method, change = (e) => e }: { cookie?: string; marks?: string[]; method?: "HEAD"; change?: (e: Env) => Env } = {}): Promise<string[]> {
  const wrong: string[] = [];
  for (const go of all) {
    const headers = new Headers(go.init?.headers), from = logged.length;
    if (cookie) headers.set("cookie", cookie);
    const res = await anon(go.path, { ...go.init, headers, ...(method ? { method } : {}) }, change(go.demo ? DEMO : env));
    const expected = cookie === COOKIE ? go.hers ?? go.status : go.status;
    const name = `${method ?? go.init?.method ?? "GET"} ${go.path}${go.demo ? " (demo)" : ""}`;
    if (res.status !== expected) wrong.push(`${name}: ${res.status}, not ${expected}`);
    wrong.push(...(await traces(res, from, marks)).map((where) => `${name}: ${where}`));
  }
  return wrong;
}

/** The site's database with every statement of that shape failing, as a fault of its own would. */
const faulty = (which: RegExp) => (e: Env): Env => ({ ...e, DB: new Proxy(e.DB, { get(db, p) {
  if (p === "prepare") return (sql: string) => db.prepare(which.test(sql) ? "SELECT made_up FROM nowhere" : sql);
  const v = Reflect.get(db, p) as unknown;
  return typeof v === "function" ? v.bind(db) : v;
} }) }) as Env;

// --- the router's lines

const NOTHING = "answers nothing", HERS = "her section", HIS = "his key";
/** Each line of `route()` as test-node/router.ts gives it, in the router's order, and the addresses that reach it — or whose it is. `living`: the home the site is in. */
const ROUTE: [string, ((living: boolean) => Go[]) | string][] = [
  [`always → parts = url.pathname.split("/").slice(1)`, NOTHING],
  [`parts[0] === "cuisine" → session = await door.signedIn(request, env)`, NOTHING],
  [`parts[0] === "cuisine" → answer = await herSection(request, env, parts.slice(1), session, films)`, NOTHING],
  [`parts[0] === "cuisine" → door.remembered(request, env, answer, session)`, HERS],
  [`parts[0] === "o" && parts[2] === "souhaits" → runnerRoutes(request, env, parts.slice(1))`, HIS],
  [`parts[0] === "o" && parts[2] === "apercu" → previewUnderHisKey(request, env, parts.slice(1))`, HIS],
  [`parts[0] === "o" && parts[2] === "problemes" → problemRoutes(request, env, parts.slice(1))`, HIS],
  [`parts[0] === "o" && parts[2] === "porte" → doorRoute(request, env, parts.slice(1))`, HIS],
  [`parts[0] === "o" && parts[2] === "sante" → healthUnderHisKey(request, env, parts.slice(1))`, HIS],
  [`parts[0] === "tg" → telegramWebhook(request, env, parts.slice(1), (tokenSha) => pressedForLink(env, url.origin, tokenSha))`, () => [get("/tg/made-up-path-000001", 404), get("/tg/made-up-path-000001", 404, { init: POST("{}") })]],
  [`parts[0] === "o" → ownerSection(request, env, parts.slice(1))`, HIS],
  [`url.pathname === "/porte" && request.method === "POST" → door.oneTry(request, env)`, () => [get("/porte", 200, { init: POST(`{"code":"made up"}`, { origin: ORIGIN }) }), get("/porte", 403, { init: POST(`{"code":"made up"}`) })]],
  [`request.method === "POST" && (url.pathname === "/" || (url.pathname === EMPTY_HOME && demo.isDemo(env))) → switched(request)`,
    () => [get("/", 303, { init: POST("exemples=oui") }), get(EMPTY_HOME, 303, { init: POST("exemples=non"), demo: true })]],
  [`cookedOn(env) && request.method === "POST" && parts[0] === "recette" && parts.length === 3 && parts[2] === "faite" → cooked(request, env, url, parts[1]!)`,
    () => [get(`/recette/${DISH}/faite`, 200, { init: POST(undefined, { origin: ORIGIN }), hers: 403 }), get(`/recette/${DISH}/faite`, 403, { init: POST() }), get("/recette/made-up/faite", 404, { init: POST(undefined, { origin: ORIGIN }), hers: 403 })]],
  [`request.method !== "GET" && request.method !== "HEAD" → notFound(405)`, () => [get(`/recette/${DISH}`, 405, { init: POST() }), get("/", 405, { init: { method: "DELETE" } }), get("/made-up", 405, { init: { method: "PUT", body: "made up" } })]],
  [`url.pathname === "/porte" → door.codeScreen(request, env, doorInClothes)`, () => [get("/porte", 200, { hers: 303 })]],
  [`always → reader = async (): Promise<readers.Reader> => { const [session, waiting] = await Promise.all([door.signedIn(request, env), door.bringsCookie(request) ? recipes.waiting(env) : 0]); return session === null ? { signedIn: false } : { signedIn: true, waiting }; }`, NOTHING],
  [`url.pathname === "/" → readers.home(request, env, reader(), ctx, shelf(env).catch((e) => { console.error("examples", e instanceof Error ? e.message : String(e)); return null; }))`,
    () => [get("/"), get("/?apercu=made-up"), get("/", 200, { demo: true })]],
  [`url.pathname === EMPTY_HOME && demo.isDemo(env) && (await door.signedIn(request, env)) !== null → readers.emptyHome(request, env, { signedIn: true, waiting: 0 }, await shelf(env, true))`,
    () => [get(EMPTY_HOME, 404), get(EMPTY_HOME, 404, { hers: 200, demo: true })]],
  [`parts[0] === "exemple" && parts.length === 2 → exampleSite(request, env, parts[1]!, reader(), ctx)`,
    (living) => [get(`/exemple/${EXAMPLES[0]!.id}`, living ? 200 : 303), get(`/exemple/${EXAMPLES[0]!.id}.jpg`), get(`/exemple/${EXAMPLES[0]!.id}-720.jpg`), get("/exemple/made-up", 404)]],
  [`parts[0] === "recette" && parts.length === 2 && parts[1] → slug = null`, NOTHING],
  [`parts[0] === "recette" && parts.length === 2 && parts[1] & try → slug = decodeURIComponent(parts[1])`, NOTHING],
  [`parts[0] === "recette" && parts.length === 2 && parts[1] & catch → slug = null`, NOTHING],
  [`parts[0] === "recette" && parts.length === 2 && parts[1] → slug === null ? notFound() : readers.recipe(request, env, slug, reader(), ctx)`,
    () => [get(`/recette/${DISH}`), get(`/recette/${TWIN}`), get(`/recette/${DISH}`, 200, { demo: true }), get(`/recette/${GONE}`, 404), get("/recette/made-up", 404), get("/recette/%", 404)]],
  [`url.pathname === sitePicturePath() → sitePictureFile()`, () => (sitePicturePath() ? [get(sitePicturePath())] : [get("/made-up", 404)])],
  [`parts[0] === "photo" && parts.length === 2 → readers.photo(request, env, parts[1]!)`, () => [get(`/photo/${PHOTO}.jpg`), get(`/photo/${PHOTO}-720.jpg`), get(`/photo/${PHOTO}-1200.jpg`), get(`/photo/${newId()}.jpg`, 404)]],
  [`url.pathname === readers.LOOK_PATH → readers.look()`, () => [get(LOOK_PATH)]],
  [`url.pathname === EXAMPLES_CSS → examplesSheet()`, () => [get(EXAMPLES_CSS)]],
  [`url.pathname.startsWith("/vivante-") → livingFile(url.pathname) ?? notFound()`, () => [get(LIVING_CSS), get(LIVING_JS), get(CHEF_PATH), get("/vivante-made-up", 404)]],
  [`url.pathname.startsWith("/dessin-") → drawingFile(url.pathname) ?? notFound()`, () => [...DRAWINGS.map((d) => drawingPath(d)).filter((p) => p !== null).map((p) => get(p)), get("/dessin-made-up", 404)]],
  [`url.pathname === readers.SHARE_PATH → readers.shareScript()`, () => [get(SHARE_PATH)]],
  [`url.pathname === TOUCH_PATH → touchScript()`, () => [get(TOUCH_PATH)]],
  [`url.pathname === AWAKE_PATH → awakeScript()`, () => [get(AWAKE_PATH)]],
  [`cookedOn(env) && url.pathname === COOKED_PATH → cookedScript()`, () => [get(COOKED_PATH)]],
  [`Object.hasOwn(install.ICONS, url.pathname) → (demo.isDemo(env) ? demo.icon(url.pathname) : null) ?? install.icon(url.pathname as install.IconPath)`,
    () => Object.keys(ICONS).flatMap((path) => [get(path), get(path, 200, { demo: true })])],
  [`url.pathname === install.MANIFEST_PATH → new Response(JSON.stringify(install.manifest(env, demo.nameOf(env))), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" } })`,
    () => [get(MANIFEST_PATH), get(MANIFEST_PATH, 200, { demo: true })]],
  [`demo.isDemo(env) && demo.owesCredits() && url.pathname === demo.CREDITS_PATH → html(demo.creditsPage(await readers.siteLook(env)))`,
    () => [get(demo.CREDITS_PATH, 404), get(demo.CREDITS_PATH, demo.owesCredits() ? 200 : 404, { demo: true })]],
  [`parts[0] === "mascot" && parts.length === 2 → install.mascotFile(parts[1]!) ?? notFound()`, () => [get(cookPath()), get(mascotPath("welcome")), get("/mascot/made-up.png", 404)]],
  [`url.pathname === "/robots.txt" → new Response(readers.ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } })`, () => [get("/robots.txt")]],
  [`url.pathname === "/health" → health(env)`, () => [get("/health")]],
  [`always → notFound()`, () => [get("/made-up", 404), get("/souvenirs", 404), get(`/recette/${DISH}/souvenirs`, 404), get("/photo", 404)]],
];
/** What the entry does around the router: an answer given before it, or changed after it, would be here. */
const FETCH: [string, Go[]][] = [
  ["always → url = new URL(request.url)", []],
  [`try → response = url.hostname === "www.your-domain.example" ? toApex(url) : await route(request, env, url, ctx, films)`, [get("https://www.your-domain.example/recette/made-up", 301)]],
  [`catch → response = url.pathname.startsWith("/cuisine/api/") ? json({ error: "server" }, 500) : html(readers.faultPage(), 500, { "cache-control": "no-store" })`, []], // « a fault », below
  ["always → body = response.body", []],
  ["page → body = withVideosRow(text, (marked ? all : hers).length > 0, url.pathname, hers.length ? undefined : demo.block)", []],
  [`page → body = withNewsDot(body, text.includes(NEWS_MARK) && !/<body class="[^"]*\\bpremiere\\b/.test(text) && (await news) === true)`, []],
  ["marked → body = demo.dressed(body as string, url.pathname)", []],
  ["always → out = new Response(body, response)", []],
  ["always → out", []],
];
/** Her section before its own routes: with no session, nothing passes the third answer. */
const HER_SECTION = [
  `always → api = path[0] === "api"`,
  `!session && path[0] === "video" → none = notFound()`,
  `!session && path[0] === "video" → none`,
  `!session && examplePost(request, path) && asksForPage(request) → new Response(null, { status: 303, headers: { location: "/porte", ...HERS } })`,
  `!session → api ? json({ error: "signin" }, 401, HERS) : new Response(null, { status: 303, headers: { location: "/porte", ...HERS } })`,
  `always → write = request.method !== "GET" && request.method !== "HEAD"`,
  `always → from = request.headers.get("origin")`,
  `write && from !== null && from !== new URL(request.url).origin → json({ error: "origin" }, 403, HERS)`,
  "always → response = await route(request, env, session, path, films)",
  "always → out = new Response(response.body, response)",
  "always → out",
];
/** Each condition of her own routes that answers, in order, and an address that would reach it: asked here with no session. */
const HER_ROUTE: [string, string, string?][] = [
  ["path.length === 0", "/cuisine"],
  [`method === "GET" && path.length === 1 && first === "" & wanted`, `/cuisine/?exemple=${EXAMPLES[0]!.id}`],
  [`method === "GET" && path.length === 1 && first === ""`, "/cuisine/"],
  [`method === "GET" && first === "exemples" && path.length === 2`, `/cuisine/exemples/${EXAMPLES[0]!.id}`],
  [`method === "GET" && path.length === 1 && first === "souhaits"`, "/cuisine/souhaits"],
  [`method === "POST" && path.length === 3 && first === "souhaits" && (third === "retirer" || third === "reprendre")`, "/cuisine/souhaits/<wish>/retirer", "POST"],
  [`method === "GET" && path.length === 1 && first === "souvenirs"`, "/cuisine/souvenirs"],
  [`method === "POST" && path.length === 3 && first === "souvenirs" && (third === "retirer" || third === "reprendre")`, `/cuisine/souvenirs/${"0".repeat(32)}/retirer`, "POST"],
  [`method === "GET" && path.length === 1 && first === "belle-photo"`, "/cuisine/belle-photo"],
  [`method === "GET" && path.length === 1 && first === "menu"`, "/cuisine/menu"],
  [`method === "GET" && path.length === 1 && first === AGENT_PATH`, "/cuisine/mon-agent"],
  [`method === "GET" && path.length === 1 && first === NEWS_PATH`, "/cuisine/nouveautes"],
  [`method === "GET" && path.length === 1 && first === "videos"`, "/cuisine/videos"],
  [`method === "GET" && first === "video" && path.length === 2`, "/cuisine/video/made-up"],
  [`method === "GET" && first === "photo" && path.length === 2`, "/cuisine/photo/<photo>"],
  [`method === "GET" && first === "photo" && path.length === 3 && third === String(SMALL)`, "/cuisine/photo/<photo>/720"],
  [`method === "GET" && first === "page" && path.length === 2`, "/cuisine/page/cuisine.mjs"],
  [`first !== "api"`, "/cuisine/made-up"],
  [`method === "GET" && second === "thread" && path.length === 2`, "/cuisine/api/thread"],
  [`method === "GET" && second === "turn" && path.length === 3`, "/cuisine/api/turn/<turn>"],
  [`method === "POST" && second === "turn" && path.length === 4 && path[3] === "retry"`, "/cuisine/api/turn/<turn>/retry", "POST"],
  [`method === "POST" && second === "message" && path.length === 2`, "/cuisine/api/message", "POST"],
  [`method === "POST" && second === "card" && path.length === 4`, "/cuisine/api/card/<wish>/correct", "POST"],
  [`method === "POST" && second === "recette" && path.length === 4 && (path[3] === "corriger" || path[3] === "question") & card && path[3] === "corriger"`, "/cuisine/api/recette/<dish>/corriger", "POST"],
  [`method === "POST" && second === "recette" && path.length === 4 && (path[3] === "corriger" || path[3] === "question")`, "/cuisine/api/recette/<dish>/question", "POST"],
  [`method === "POST" && second === "todo" && path.length === 3`, "/cuisine/api/todo/<dish>", "POST"],
  ["examplePost(request, path)", `/cuisine/api/exemples/${EXAMPLES[0]!.id}/copie`, "POST"],
  [`method === "POST" && second === "look" && path.length === 4`, "/cuisine/api/look/<dish>/keep", "POST"],
  [`method === "POST" && second === "avis" && path.length === 2`, "/cuisine/api/avis", "POST"],
  [`method === "POST" && second === "photo" && path.length === 4`, "/cuisine/api/photo/<photo>/out", "POST"],
  [`method === "PUT" && second === "photo" && path.length === 3`, "/cuisine/api/photo/<photo>", "PUT"],
  [`method === "PUT" && second === "original" && path.length === 3`, "/cuisine/api/original/<photo>", "PUT"],
  [`method === "POST" && second === "event" && path.length === 2`, "/cuisine/api/event", "POST"],
  [`method === "POST" && second === "search" && path.length === 2`, "/cuisine/api/search", "POST"],
  [`demo.isDemo(env) && method === "GET" && second === "demo" && path.length === 2`, "/cuisine/api/demo"],
  ["always", "/cuisine/api/made-up"],
];
const whole = (path: string) => path.replace("<dish>", DISH).replace("<wish>", WISH).replace("<photo>", PHOTO).replace("<turn>", newId());
/** Every address a visitor may ask. */
const open = (living: boolean): Go[] => [...ROUTE.flatMap(([, to]) => (typeof to === "string" ? [] : to(living))), ...FETCH.flatMap(([, to]) => to)];

describe("the list of addresses is the router's", () => {
  const said = (name: keyof Cloudflare.Env["ROUTER"]) => env.ROUTER[name].map((s) => `${s.when} → ${s.does}`);
  // A red one here is an address, a condition or an answer that changed: read it, then write its line and how to reach it.
  it("each condition of route() that leads to an answer has its line, and each line its condition, in the same order", () => {
    expect(said("route")).toEqual(ROUTE.map(([step]) => step));
  });
  it("nothing answers before the router, or after it", () => {
    // The page's own reads aside (its films, its news): of the variables, the address, the body and the answer.
    expect(env.ROUTER.fetch.filter((s) => s.kind !== "is" || /^(?:url|body|out)\b/.test(s.does)).map((s) => `${s.when} → ${s.does}`)).toEqual(FETCH.map(([step]) => step));
  });
  it("her section answers a request with no session before any route of hers", () => {
    expect(said("herSection")).toEqual(HER_SECTION);
  });
  it("each of her own routes has its line, and each line its route", () => {
    expect(env.ROUTER.herRoute.filter((s) => s.kind === "answers").map((s) => s.when)).toEqual(HER_ROUTE.map(([when]) => when));
  });
  it("what is behind his key asks for it first: the first answer of each is the refusal", () => {
    for (const name of ["runnerRoutes", "problemRoutes", "doorRoute", "healthUnderHisKey", "ownerSection", "previewUnderHisKey"] as const) {
      const first = env.ROUTER[name].find((s) => s.kind !== "is")!;
      expect([name, first.kind, first.when], name).toEqual([name, "answers", expect.stringMatching(/^(?!.* & ).*\|\| !\(await isHisKey\(env, key\)\)$/)]);
      expect(first.does, name).toMatch(/^(?:gone|notFound)\(\)$/);
    }
  });
  it("the reader followed all of it", () => {
    expect(Object.values(env.ROUTER).flat().filter((s) => s.kind === "lost")).toEqual([]);
  });
});

describe("the walk sees what is there", () => {
  it("a word of a published recipe is found on its page and on the home, in either look, and in no picture, script or sheet", async () => {
    for (const home of [siteHome, classicHome]) {
      await home();
      const found = (await walk(open(home === siteHome), { marks: SEEN })).filter((w) => !/not \d+$/.test(w));
      for (const at of [`GET /recette/${DISH}: body`, "GET /: body"]) expect(found).toContain(at);
      expect(found.filter((w) => !/^GET \/(?:recette\/[0-9a-f]{32}|\?apercu=made-up)?(?: \(demo\))?: body$/.test(w))).toEqual([]);
    }
  });
  it("a word in a header, in the log, in an error's own message", async () => {
    const from = logged.length;
    expect(await traces(new Response("made up", { headers: { "x-made-up": "Cocobulle" } }), from, SEEN)).toEqual(["header x-made-up"]);
    console.error("made up", new Error("made up: COCOBULLE"));
    expect(await traces(new Response("made up"), from, SEEN)).toEqual(["log"]);
  });
});

describe("signed out: every address a visitor may ask", () => {
  for (const [name, home, living] of [["the site's home", siteHome, true], ["the home before it", classicHome, false]] as const) {
    it(`${name}: the mark is in no body, no header, no log`, async () => {
      await home();
      expect(await walk(open(living))).toEqual([]);
    });
    it(`${name}, the same asked with HEAD`, async () => {
      await home();
      expect(await walk(open(living).filter((go) => !go.init), { method: "HEAD" })).toEqual([]);
    });
    it(`${name}, on her signed-in phone, which she shows, prints and shares`, async () => {
      await home();
      expect(await walk(open(living), { cookie: COOKIE })).toEqual([]);
    });
  }

  it("her section with no session, or with one that has ended: 401, 404 or the way to the door, and nothing of hers", async () => {
    const extra: [string, string, string?][] = [
      ["", "/cuisine/souvenirs"], ["", `/cuisine/souvenirs/${newId()}/retirer`, "POST"], ["", `/cuisine/souvenirs/${newId()}/reprendre`, "POST"],
      ["", "/cuisine/souvenirs?ouvert=made-up"], ["", "/cuisine/api/souvenirs"],
    ];
    const expected = (path: string) => (path.startsWith("/cuisine/api/") ? 401 : path.startsWith("/cuisine/video/") ? 404 : 303);
    const all = [...HER_ROUTE, ...extra].map(([, to, method]): Go => { const path = whole(to); return get(path, expected(path), method ? { init: { method, body: "{}", headers: { origin: ORIGIN } } } : {}); });
    all.push(get(`/cuisine/api/exemples/${EXAMPLES[0]!.id}/copie`, 303, { init: POST("", { accept: "text/html" }) }), get("/cuisine/api/demo", 401, { demo: true }));
    for (const cookie of ["", `cuisine=${ENDED}`]) {
      expect(await walk(all, { cookie })).toEqual([]);
      for (const go of all.filter((g) => g.status === 303)) expect((await anon(go.path, { ...go.init, headers: { ...(go.init?.headers as Record<string, string>), cookie } })).headers.get("location"), go.path).toBe("/porte");
    }
  });

  it("with a wrong key, everything behind his is not found", async () => {
    const wrong = `/o/${"x".repeat(43)}`;
    expect(await walk([
      get(`${wrong}/souhaits`, 404, { init: POST("{}") }), get(`${wrong}/souhaits/${WISH}`, 404), get(`${wrong}/problemes`, 404), get(`${wrong}/porte`, 404, { init: POST("") }), get(`${wrong}/sante`, 404), get(`${wrong}/photos`, 404), get(`${wrong}/export/2026-12-28/manifest.json`, 404),
      get(`${wrong}/apercu/`, 404), get(`${wrong}/apercu/cuisine/api/thread`, 404), get(`${wrong}/apercu/cuisine/api/thread`, 404, { demo: true }), get("/o/", 404),
    ])).toEqual([]);
  });

  it("a fault while a memory is read changes no public answer; one of the whole database is the fault's page, whose words are fixed", async () => {
    await siteHome();
    for (const cookie of ["", COOKIE]) expect(await walk(open(true), { cookie, change: faulty(/souvenir/i) })).toEqual([]);
    const all = faulty(/./);
    expect(await walk([get("/", 500), get(`/recette/${DISH}`, 500), get(`/photo/${PHOTO}.jpg`, 500), get("/health", 503)], { change: all })).toEqual([]);
    expect(await walk([get("/cuisine/", 500), get("/cuisine/api/thread", 500)], { cookie: COOKIE, change: all })).toEqual([]);
    const page = async (path: string) => (await anon(path, {}, all(env))).text();
    expect(await page("/")).toBe(await page(`/recette/${DISH}`));
  });
});

describe("the recipe's page and its preview", () => {
  it("on her signed-in phone, the page of a recipe with a memory is the page of the same recipe with none, to the byte", async () => {
    for (const home of [siteHome, classicHome]) {
      await home();
      for (const cookie of [COOKIE, ""]) {
        const page = async (id: string) => (await (await anon(`/recette/${id}`, { headers: cookie ? { cookie } : {} })).text()).replaceAll(id, "<id>");
        for (const id of [DISH, TWIN]) await page(id); // what a first reading makes behind it is made
        expect(await page(DISH)).toBe(await page(TWIN));
      }
    }
  });

  it("under his key, on the test copy: no page « Mes souvenirs », and the mark in no page there but her own thread", async () => {
    const at = `/o/${HIS_KEY}/apercu`, copy = (e: Env) => ({ ...e, TARI_ENV: "test" }) as Env;
    expect(await walk([
      get(`${at}/`), get(`${at}/recette/${DISH}`), get(`${at}/recette/made-up`, 404), get(`${at}/cuisine/`),
      get(`${at}/souvenirs`, 404), get(`${at}/cuisine/souvenirs`, 404), get(`${at}/cuisine/souvenirs/`, 404), get(`${at}/cuisine/api/souvenirs`, 404), get(`${at}/recette/${DISH}/souvenirs`, 404),
    ], { change: copy })).toEqual([]);
    expect(await walk([get(`${at}/`, 404), get(`${at}/cuisine/souvenirs`, 404), get(`${at}/cuisine/api/thread`, 404)])).toEqual([]); // on live, nothing at all
  });
});

// --- Telegram

const NOT_QUOTED = "Her words are not quoted here: part of them is a memory she keeps for herself.";
const NOT_CHECKED = "Her words are not quoted here: the site could not check them.";
type Way = "a problem" | "a problem her agent words otherwise" | "a message for him" | "a wish taken back" | "a wish drawn" | "a wish that could not be done" | "a wish stopped at a stage";
/** A day of its own for each telling, long after every row written on the real clock. */
let clock = Date.parse("2035-03-01T09:00:00Z");
const nextDay = () => new Date(clock += 4 * 86_400_000);
/**
 * What the stand-in for Telegram receives, for each text that quotes her, when she said `words`; everything of a call is
 * read, captions and buttons included. `agent`: what the runner's agent writes beside, its note and what it tried; `stage`: where it says it stopped. `change`: the site's faults.
 */
async function tellings(words: string, agent = "made up", change: (e: Env) => Env = (e) => e, stage = "made up"): Promise<Record<Way, string>> {
  const live = change(withBot({ TARI_ENV: "live", TELL_HIM: "oui" }));
  const heard = async (tell: () => Promise<unknown>, expected: unknown): Promise<string> => {
    const tg = stubTelegram();
    expect(await tell()).toEqual(expected);
    expect(tg.calls.some((c) => c.method === "sendMessage"), "the alert itself goes").toBe(true);
    return tg.calls.map((c) => (c.json ? JSON.stringify(c.json) : [...c.form!.entries()].map(([k, v]) => `${k}: ${typeof v === "string" ? v : "a picture"}`).join("\n"))).join("\n");
  };
  const wish = async (kind: string, text_: string, at: Date) => {
    // Her message was answered, by a turn of its own: one that waits would be taken up by the next turn of this file.
    const id = newId(), said = newId(), answered = newId();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO turn (id, status, started_at, at) VALUES (?1, 'fait', ?2, ?2)").bind(answered, at.toISOString()),
      env.DB.prepare("INSERT INTO message (id, who, text, at) VALUES (?, 'elle', ?, ?)").bind(said, words, at.toISOString()),
      env.DB.prepare("INSERT INTO turn_input (turn_id, message_id) VALUES (?, ?)").bind(answered, said),
      env.DB.prepare("INSERT INTO wish (id, kind, text, summary, message_id, at) VALUES (?, ?, ?, 'made up', ?, ?)").bind(id, kind, text_, said, at.toISOString()),
    ]);
    return id;
  };
  const event = (kind: string, data: object, at: Date) => env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES (?, 'elle', ?, ?)").bind(kind, JSON.stringify(data), at.toISOString()).run();
  const problem = async (noted: string) => {
    // Told of everything before this one, so that this one is alone.
    await env.DB.prepare("INSERT INTO event (kind, data, at) SELECT 'problème dit', json_object('upto', coalesce(max(id), 0)), '2000-01-01T00:00:00.000Z' FROM event").run();
    const at = nextDay();
    await event("alerte", { cause: "problème", wish: await wish("problème", noted, at), summary: "made up" }, at);
    return heard(() => tellProblems(live, new Date(at.getTime() + 60_000), true), { did: "sent", again: null });
  };
  const him = async (kind: string, cause: string, data: (id: string) => object) => {
    const at = nextDay();
    await event(cause, data(await wish(kind, words, at)), at);
    return heard(() => tellHim(live, new Date(at.getTime() + 60_000)), "sent");
  };
  const loop = async (report: object) => {
    const id = await seedTaken(words), bot = change(withBot());
    const said = await heard(() => result(id, report, bot), [200, { ok: true, again: false }]);
    stubTelegram();
    await result(id, FAILED, withBot()); // left aside, so that no wish is in hand for the next
    return said;
  };
  return {
    "a problem": await problem(words),
    "a problem her agent words otherwise": await problem("Un résumé inventé, sans un mot à elle."),
    "a message for him": await him("pour Guillaume", "alerte", (id) => ({ cause: "pour Guillaume", wish: id, summary: "made up" })),
    "a wish taken back": await him("souhait", "souhait retiré", (id) => ({ wish: id })),
    "a wish drawn": await loop(ready({ note: agent })),
    "a wish that could not be done": await loop({ ...FAILED, tried: agent }),
    "a wish stopped at a stage": await loop({ ...FAILED, stage }),
  };
}

describe("Telegram: each text that quotes her", () => {
  it("the stand-in hears what she wrote when it is no memory: nothing is held back for nothing, and it is not deaf", async () => {
    for (const [way, said] of Object.entries(await tellings("Un mot inventé, marqué cocobulle."))) expect([way, holds(said, SEEN), said.includes("not quoted here")]).toEqual([way, true, false]);
  });
  line("tool", "a memory in her words: not one of them leaves, the sentence stands in their place, and the alert still goes", async () => {
    for (const [way, said] of Object.entries(await tellings(HER_WORDS))) expect([way, holds(said), said.includes(NOT_QUOTED)]).toEqual([way, false, true]);
  });
  line("tool", "a piece of a memory, in capitals and with no accent: held back too", async () => {
    for (const [way, said] of Object.entries(await tellings("LA PAGE NE REPOND PAS. TANTE ADELE A CHANTE POUR LA TOURTE DE FARFELONDE"))) expect([way, holds(said), said.includes(NOT_QUOTED)]).toEqual([way, false, true]);
  });
  line("tool", "her memories cannot be read: her words are held back, and the alert says why", async () => {
    for (const [way, said] of Object.entries(await tellings(HER_WORDS, "made up", faulty(/souvenir/i)))) expect([way, holds(said), said.includes(NOT_CHECKED)]).toEqual([way, false, true]);
  });
  // Each compared whole, before it is shortened: the memory stands past what a shortened text would keep.
  line("tool", "a memory in what the runner's agent writes, its note, what it tried or its stage: held back as her own words are", async () => {
    const report = `${"Un long compte rendu inventé. ".repeat(30)}${MEMORY}`, stage = `${"Arrêté ici, inventé. ".repeat(3)}${MEMORY}`;
    const said = await tellings("Un souhait inventé.", report, (e) => e, stage);
    for (const way of ["a wish drawn", "a wish that could not be done", "a wish stopped at a stage"] as const) expect([way, holds(said[way]), said[way].includes(NOT_QUOTED)]).toEqual([way, false, true]);
  });
});

// --- what her agent and the runner are given, and what the site refuses

describe("her agent, and the runner", () => {
  line("tool", "the context says how many memories a recipe has, and never a word of one", async () => {
    const { stub } = await turn("Un mot inventé.", []);
    const context = stub.sent[0]!.body.system[1].text as string;
    expect(context.split("\n").find((l) => l.includes(`[${DISH}]`))).toMatch(/souvenirs : 1(?!\d)/);
    expect((await rows<{ text: string }>("SELECT text FROM turn_context")).filter((r) => holds(r.text))).toEqual([]);
  });
  line("tool", "a story, a tip, a title of a recipe or the site's title that holds a memory is refused, and nothing is written", async () => {
    const { results } = await turn("Un mot inventé.", [
      saveDraft("toolu_story", { recipe_id: DISH, story: `Une histoire. ${MEMORY}` }),
      saveDraft("toolu_piece", { recipe_id: DISH, story: PIECE }),
      saveDraft("toolu_tip", { recipe_id: DISH, tip: PIECE }),
      saveDraft("toolu_title", { recipe_id: DISH, title: EIGHT }), // eight words, not six: the ruling accepts up to seven in a title
      tool("propose_look", "toolu_look", { theme: "inchange", title: PIECE, cover: "", size: "inchange", cards: "inchange" }),
    ], true);
    // Refused for that, and not for another fault of the call.
    for (const r of results) expect(r.value).toContain("These words are a memory she keeps for herself");
    for (const sql of ["SELECT body AS text FROM recipe_version", "SELECT coalesce(title, '') AS text FROM look", "SELECT coalesce(slug, '') AS text FROM recipe"]) {
      expect((await rows<{ text: string }>(sql)).filter((r) => holds(r.text)), sql).toEqual([]);
    }
  });
  // CLAIM hands a wish whole to another machine, where an agent reads it and writes code from it.
  const taken = async () => (await rows<{ n: number }>("SELECT count(*) AS n FROM event WHERE kind = 'souhait pris'"))[0]!.n;
  line("tool", "a wish that holds a memory is not handed to the runner: it stays untaken, nothing is written for it, and the next goes in its place", async () => {
    const held = await seedWish(HER_WORDS, "souhait", "2001-01-01T00:00:00.000Z");
    const next = await seedWish("Un souhait inventé, qui vient après.", "souhait", "2001-01-02T00:00:00.000Z");
    const before = await taken();
    const said = await (await runner("souhaits", withBot())).text();
    expect((JSON.parse(said) as { work: { wish: { id: string } } | null }).work?.wish.id).toBe(next);
    expect(holds(said)).toBe(false);
    expect(await rows("SELECT kind FROM event WHERE json_extract(data, '$.wish') = ?", held)).toEqual([]);
    expect(await taken(), "one of the day's three, for the wish handed out alone").toBe(before + 1);
    stubTelegram();
    await result(next, FAILED, withBot()); // left aside, so that no wish is in hand for the next
  });
  line("tool", "a memory kept once the wish is in the runner's hands: handed out again, its text and its summary are the sentence", async () => {
    // Its own words and its own mark, on a recipe of its own: the lines about the memory of the kitchen are not moved.
    const later = "Le four de Brandelune fumait toujours quand grand-père Anselme sifflait sa vieille chanson.";
    const id = await seedTaken(later), other = newId();
    await onSite(other, { title: "Autre plat inventé", ingredients: [{ text: "2 œufs", unsure: false }], steps: ["Cuire."] });
    await turn("Un mot inventé.", [memories({ recipe_id: other, words: later })]);
    const said = await (await runner("souhaits", withBot())).text();
    const wish = (JSON.parse(said) as { work: { wish: { id: string; text: string; summary: string } } | null }).work?.wish;
    expect([wish?.id, wish?.text, wish?.summary]).toEqual([id, NOT_QUOTED, NOT_QUOTED]);
    expect(holds(said, ["brandelune"])).toBe(false);
    stubTelegram();
    await result(id, FAILED, withBot());
  });
  line("tool", "her memories cannot be read: the claim fails as an ordinary fault and nothing is taken", async () => {
    const id = await seedWish(HER_WORDS, "souhait", "2000-01-01T00:00:00.000Z"), before = await taken();
    const res = await runner("souhaits", faulty(/souvenir/i)(withBot()));
    expect(res.status).toBe(500);
    expect(holds(await res.text())).toBe(false); // and the log, after every test
    expect(await rows("SELECT kind FROM event WHERE json_extract(data, '$.wish') = ?", id)).toEqual([]);
    expect(await taken(), "none of the day's three is spent").toBe(before);
  });
});

// --- her page

describe("« Mes souvenirs »", () => {
  line("page", "it is hers, it holds her memory, and no cache may keep it", async () => {
    const res = await call(`${ME}souvenirs`);
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(holds(await res.text())).toBe(true); // hers: this is the page where it is read
  });
});

// --- the night's files, and a restore

/** The night's files, by path. */
async function night(date: string): Promise<Map<string, string>> {
  const made = (await nightlyExport(env, new Date(`${date}T02:00:00.000Z`)))!, files = new Map<string, string>();
  for (const f of made.files) files.set(f.path, await (await env.FILES.get(`exports/${date}/${f.path}`))!.text());
  return files;
}
const holding = (files: Map<string, string>, folder: string, marks = MARKS) => [...files].filter(([path, words]) => path.startsWith(folder) && holds(words, marks)).map(([path]) => path);

describe("the night and a restore", () => {
  it("the night's files are read whole: a word of a published recipe is in its file", async () => {
    expect(holding(await night("2035-01-01"), "recettes/", SEEN)).toContain(`recettes/${DISH}.md`);
  });
  line("tool", "a memory is in tables/souvenir and in no file of recettes/, though she told it with a quantity, or as she copied an example", async () => {
    await turn(HER_WORDS, [tool("example_recipes", "toolu_copy", { action: "copy", example_id: EXAMPLES[1]!.id })]);
    const files = await night("2035-01-02");
    expect(holding(files, "recettes/")).toEqual([]);
    expect(holding(files, "tables/souvenir.")).toEqual(["tables/souvenir.0001.jsonl"]);
  });
  line("tool", "a memory she took out is still out after a restore, its rows as they were", async () => {
    const [kept] = await rows<{ souvenir: string }>("SELECT souvenir FROM souvenir WHERE recipe_id = ?", DISH);
    await turn("Un mot inventé.", [memories({ action: "take_out", memory_id: kept!.souvenir })]);
    const files = await night("2035-01-03"), back = { ...env, DB: env.BACKUP_DB } as Env;
    await applyD1Migrations(env.BACKUP_DB, env.TEST_MIGRATIONS);
    for (const table of ["session", "recipe", "recipe_version", "souvenir"]) {
      // The newest first: a row's own number says which is the newest, never the order of the replay.
      for (const row of files.get(`tables/${table}.0001.jsonl`)!.split("\n").filter(Boolean).reverse().map((l) => JSON.parse(l) as Record<string, unknown>)) {
        const columns = Object.keys(row);
        await env.BACKUP_DB.prepare(`INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
      }
    }
    const all = "SELECT * FROM souvenir ORDER BY id", restored = (await env.BACKUP_DB.prepare(all).all<{ souvenir: string; how: string }>()).results;
    expect(restored).toEqual(await rows(all));
    expect(restored.filter((r) => r.souvenir === kept!.souvenir).at(-1)!.how).toBe("retiré");
    if (PAGE) {
      const page = await (await call(`${ME}souvenirs`, {}, back)).text(), out = page.indexOf("Retirés");
      expect(out).toBeGreaterThan(0);
      expect(page.toLowerCase().indexOf(MARKS[0]!)).toBeGreaterThan(out); // folded with those taken out, and nowhere above
    }
  });
});

describe("what waits is said", () => {
  it("the lines that wait are counted, and none waits once what it needs is there", async () => {
    const names = [...waiting.tool, ...waiting.page];
    if (names.length) aloud(`memories-leak: ${names.length} line(s) of v2.202 wait for a memory to plant:\n${names.map((n) => `  · ${n}`).join("\n")}`);
    expect([waiting.tool.length, waiting.page.length]).toEqual([TOOL ? 0 : 11, TOOL && PAGE ? 0 : 1]);
    // `PAGE` is read in the router's text; the site itself must say the same, whatever name her page's condition was given.
    expect((await call(`${ME}souvenirs`)).status === 200, "the page answers, and its line here still waits").toBe(PAGE);
  });
});
