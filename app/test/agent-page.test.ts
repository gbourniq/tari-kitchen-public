// Her page about her agent (design/product.md; app/src/agent-page.ts): her session only, never cached; a read that
// writes nothing; every word there and in order, in plain HTML, with no script; nothing of it on the readers' pages.

import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { agentPage } from "../src/agent-page";
import { AGENT_PATH, AGENT_TITLE, AGENT_TOOLS, HE_READS } from "../src/agent-words";
import { TOUCH_TAG } from "../src/touch";
import { WORDS } from "../src/words";
import { ME, addHerKey, anon, call, rows } from "./helpers";

const HERE = `${ME}${AGENT_PATH}`;
const everything = async () => JSON.stringify(await Promise.all(["event", "message", "photo", "look", "wish"].map((table) => rows(`SELECT * FROM ${table}`))));
/** The page without what every page of hers has: the panel « Menu » opens, and its one script (menu.test.ts's). */
const own = (page: string) => page.slice(page.indexOf("<body")).replace(/<dialog.*?<\/dialog><script src="page\/menu-[0-9a-f]+\.mjs"><\/script>/, "");
/** What she reads of a page, top to bottom, a line for each block of words. */
const read = (page: string) => own(page).replace(/<\/?(?:strong|mark)>/g, "").replace(/<[^>]+>/g, "\n").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\u00a0/g, " ").split("\n").map((l) => l.trim()).filter(Boolean);

describe("her page about her agent", () => {
  it("signed out: the door, and none of its words; any other method, or anything after its address, is not found", async () => {
    const out = await anon(`/cuisine/${AGENT_PATH}`);
    expect([out.status, out.headers.get("location")]).toEqual([303, "/porte"]);
    expect(await out.text()).not.toContain(AGENT_TITLE);
    await addHerKey();
    expect((await call(HERE, { method: "POST" })).status).toBe(404);
    expect((await call(`${HERE}/more`)).status).toBe(404);
  });

  it("signed in: never cached, writes nothing; no script but « Menu »'s and the touch's, no address but her stylesheet, her icon, « Menu » and the way to her chat", async () => {
    await addHerKey();
    const before = await everything(), res = await call(HERE), page = await res.text();
    expect([res.status, res.headers.get("cache-control"), res.headers.get("referrer-policy"), res.headers.get("content-type")]).toEqual([200, "no-store", "no-referrer", "text/html; charset=utf-8"]);
    expect(await everything()).toBe(before);
    expect(read(page).filter((line) => line !== "· Nouveau")).toEqual(read(agentPage())); // the dot's words (news.test.ts)
    expect(page.slice(0, page.indexOf("<body")).replace(TOUCH_TAG, "") + own(page)).not.toMatch(/<script|<img|<iframe|<form|<input|https?:|\son\w+=/i);
    expect([...own(page).matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/cuisine/menu", "./"]);
    for (const path of ["/", "/porte"]) expect(await (await anon(path)).text()).not.toContain(AGENT_TITLE);
  });

  it("every sentence is design/product.md's, letter for letter and in its order (this list was made from its table by a script)", () => {
    expect(read(agentPage())).toEqual([WORDS["head.menu"], // the bar: « Menu », and nothing else
      "Comment marche mon agent ?",
      `Ton agent s'appelle ${WORDS["head.title"]}. Un agent, c'est une intelligence artificielle qui a plusieurs outils et choisit lequel utiliser selon ce que tu lui demandes.`,
      "Tu connais déjà ChatGPT",
      "« Corrige ma tarte : 100 g de sucre, pas 150. »",
      "Dans une conversation avec ChatGPT",
      "ChatGPT a aussi des outils, mais il n'a pas tes recettes : tu lui en donnes une, il te rend le texte corrigé, et c'est à toi de le recopier.",
      "Ici, avec ton agent",
      "Il ouvre ta recette, remplace 150 g par 100 g et te la montre. Tu touches « Publier », et ton site est à jour.",
      "Le clafoutis aux cerises",
      "1",
      "Tu envoies une photo",
      "Tu as retrouvé une vieille recette de clafoutis. Tu la prends en photo et tu l'envoies à ton agent.",
      "2",
      "Ce que reçoit ton agent",
      "Ta photo, les derniers messages entre toi et lui, et la liste de tes recettes.",
      "3",
      "Il choisit un outil",
      "Pour garder ton clafoutis, il utilise « Noter une recette ».",
      "4",
      "Un chiffre est difficile à lire",
      "Ton agent n'est pas sûr de la quantité de sucre. Il la note « à vérifier » dans ta recette.",
      "5",
      "Il te demande",
      "« 100 ou 150 g de sucre ? »",
      "« 100 g. »",
      "Il corrige la recette et te la montre.",
      "Clafoutis aux cerises",
      "100 g de sucre",
      "6",
      "Tu touches « Publier »",
      "C'est ce geste qui met ton clafoutis sur ton site. Maintenant, tout le monde peut le lire.",
      "Ses huit outils",
      "Noter une recette",
      "L'écrire et la garder, ou corriger celle que tu as déjà.",
      "Ouvrir une recette",
      "Retrouver ta recette et la lire en entier, pour te répondre ou la corriger.",
      "Retirer une recette",
      "Si elle est sur ton site, c'est toi qui touches « Retirer ». Sinon, il la met de côté pour toi.",
      "Remettre une recette comme avant",
      "Retrouver ta recette comme elle était avant, ou une recette retirée. Si ton site doit changer, c'est toi qui touches « Remettre ».",
      "Essayer une autre présentation",
      "Te montrer ton site avec d'autres couleurs, ou un texte plus grand. C'est toi qui touches « Je garde ».",
      "Noter un souhait",
      "Te proposer de garder une idée dans « Mes souhaits ». Il note aussi un mot pour Guillaume, le prévient quand quelque chose ne marche pas, et te dit quand c'est arrangé.",
      "Partir d'un exemple",
      "Copier un exemple dans tes recettes, pour en faire ta version. C'est toi qui touches « Publier ». Il peut aussi enlever des exemples de ton site, ou les remettre.",
      "Garder un souvenir",
      "Garder dans « Mes souvenirs » ce que tu lui racontes autour d'un plat. Ceux qui visitent ton site ne le voient pas.",
      "C'est toi qui décides",
      "Ton agent ne peut ni publier une recette, ni la retirer de ton site, ni en changer l'apparence. Il prépare, et c'est toi qui touches le bouton.",
      "Il peut se tromper. Avant de publier, relis surtout les quantités et les temps de cuisson.",
      "Quand une recette change, l'ancienne est gardée.",
      "Qui peut voir quoi ?",
      "Sur ton site, tout le monde peut lire les recettes que tu publies, avec leurs photos, ton astuce et l'histoire du plat. La photo d'une page de ton cahier y est aussi, si elle est dans la recette. Tes messages n'y sont pas, tes souvenirs non plus, sauf celui que tu as voulu y mettre.",
      "Guillaume, qui a construit le site, peut lire tes messages et tes souvenirs, et voir tes photos.",
      "Pour que ton agent te réponde, tes messages, tes photos, tes recettes et tes souvenirs sont envoyés à Claude, l'intelligence artificielle de la société Anthropic.",
      "Tes recettes, tes messages, tes photos et tes souvenirs sont gardés en Europe, chez Cloudflare, la société qui fait marcher ton site. Guillaume en garde aussi une copie privée.",
      "Quatre idées à essayer",
      "« Je vais te raconter mon plat de dimanche. On commence par la sauce ? »",
      "« Pour ma tarte aux pommes, note mon astuce : je laisse les pommes dix minutes dans le caramel. »",
      "« Ma mayonnaise a tourné. Je fais quoi ? »",
      "« Montre-moi mon site en vert. »",
      WORDS["head.title"],
    ]);
  });

  it("each kind of part is what it is: one title, her words in quotes, six steps in a list, the tools a list of names and lines, no picture but « Menu »'s strokes, and nothing to touch but « Menu » and the way to her chat", () => {
    const page = own(agentPage()),count = (tag: string) => page.split(`<${tag}`).length - 1;
    expect([count("h1"), count("h2"), count("blockquote"), count("dt"), count("dd"), count("svg"), count("button"), count("figure")]).toEqual([1, 6, 2, 8, 8, 1, 0, 1]);
    expect(page.match(/<ol[^>]*>.*?<\/ol>/)![0].match(/<li>/g)).toHaveLength(6);
    expect(page).toContain(`<p><strong>${HE_READS}</strong></p>`);
    expect(page).toContain(`<strong>choisit lequel utiliser</strong>`);
    expect(page).toContain(`<mark>100\u00a0g</mark>`);
  });

  it("a tool more changes the count; « Quoi de neuf ? » has left the page, which ends with its button (v2.195)", () => {
    expect(read(agentPage(undefined, [...Object.values(AGENT_TOOLS), { title: "Un outil inventé", line: "Made up." }]))).toContain("Ses neuf outils");
    expect(own(agentPage())).not.toMatch(/Quoi de neuf|<time/);
    expect(own(agentPage())).toMatch(/<a class="btn" href="\.\/">[^<]*<\/a><\/section><\/main><\/div><\/body><\/html>$/);
  });
});

// One address outside, drawn
// only where the setting `PUBLIC_SOURCE` is exactly « oui ». No configuration file names it: it is put like a secret.
describe("« Pour les curieux », the link to how her site is built", () => {
  const ADDRESS = "https://github.com/gbourniq/tari-kitchen-public";
  const WORDS_THERE = ["Pour les curieux",
    "Guillaume montre comment ton site est construit, sur une page que tout le monde peut lire.",
    "On y parle de ton site, et de toi sous le nom de Chef Tari. Tes recettes, tes messages, tes photos et tes souvenirs n'y sont pas.",
    "La page est en anglais, pour ceux qui fabriquent des sites. Elle s'ouvre en dehors du tien.",
    "Voir comment mon site est construit"];
  const set = (value?: string): Env => ({ ...env, PUBLIC_SOURCE: value }) as Env;
  const served = async (value?: string) => (await call(HERE, undefined, set(value))).text();

  it("with no setting, or any word but « oui »: the page as it is without it, to the byte, and nothing of the address", async () => {
    await addHerKey();
    const off = await served();
    expect(off).not.toMatch(/github|curieux|a-out/i);
    for (const value of ["", "non", "Oui", "OUI", " oui", "oui ", "1", "true"]) expect(await served(value), value).toBe(off);
  });

  it("« oui »: the first section, after the title and its line, its words to the letter; the page still ends with its button", async () => {
    await addHerKey();
    const off = await served(), on = await served("oui");
    const lines = (page: string) => read(page).filter((line) => line !== "· Nouveau"), before = lines(off); // the dot's words
    expect(before[2]).toMatch(/^Ton agent s'appelle /);
    expect(lines(on)).toEqual([...before.slice(0, 3), ...WORDS_THERE, ...before.slice(3)]);
    expect(own(on)).toMatch(/<\/h1><p>(?:(?!<section).)*<\/p><section><h2>Pour les curieux<\/h2>/);
    expect(own(on)).toMatch(/<a class="btn" href="\.\/">[^<]*<\/a><\/section><\/main>/);
    // The section and nothing else: taken out, the page is the one of the setting off.
    expect(on.replace(/<section><h2>Pour les curieux<\/h2>.*?<\/section>/, "")).toBe(off);
  });

  it("« oui »: one address outside on the whole page, a link in a new page that says nothing of where it came from, never a button", async () => {
    await addHerKey();
    const on = await served("oui");
    expect(on.replace(TOUCH_TAG, "").match(/https?:\/\/[^"'\s<)]+/g)).toEqual([ADDRESS]);
    expect(on).toMatch(new RegExp(`<a class="a-out" target="_blank" rel="noopener noreferrer" href="${ADDRESS}">[^<]+</a>`));
    expect([...own(on).matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/cuisine/menu", ADDRESS, "./"]);
  });

  it("signed out, and on the public pages: the address nowhere, « oui » or not", async () => {
    for (const path of [`/cuisine/${AGENT_PATH}`, "/", "/porte"]) expect(await (await anon(path, undefined, set("oui"))).text(), path).not.toContain(ADDRESS);
  });
});
