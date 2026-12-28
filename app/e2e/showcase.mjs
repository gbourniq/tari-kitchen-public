// The showcase: the site served on this computer with the model's stand-in, a full made-up book and a made-up sign-in —
// for anyone who must look at every screen without a key, a cent or anything on Cloudflare. Started by
// `sh app/scripts/showcase.sh` (sealed, as the gate is); it prints each address worth seeing and stays up until
// Ctrl-C. Nothing here is hers: every recipe is a made-up telling of a dish anyone knows, every photo is drawn by
// this file — a plate and a food-coloured round, no word on it — and every reply is scripted.
//
// The photos are read from ONE folder, e2e/showcase-photos/: a file that is there is used as it is, a file that is
// missing is drawn. So real, licensed photos of dishes can replace the drawn ones later by being put there under the
// same names (the names are printed with `--photos`), with no change to this file. Drawn files are not committed.
//
//   --empty     her kitchen as she first meets it: the welcome and nothing else
//   --waiting   the book, and a last message of hers still being answered (the waiting shows for five minutes)
//   --photos    only draw the missing photos and list the folder's names, then stop
//
// It builds the book the way she would: through her section's own routes, one scripted turn a recipe, her taps on
// the cards — so what is shown is what the engine really writes, never rows written by hand.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";

process.env.TARI_E2E_STATE = ".wrangler/showcase-state"; // its own database: a gate may run beside it
const { CODE, STUB, TOKEN, WORKER_PORT } = await import("./fixtures.mjs");

const FLAGS = new Set(process.argv.slice(2));
const SITE = `http://127.0.0.1:${WORKER_PORT}`;
const ME = `${SITE}/cuisine/`;
const PHOTOS = "e2e/showcase-photos";
const id = () => randomBytes(16).toString("hex");

// --- the photos: drawn when missing, read from the one folder

/** A 24-bit BMP from a function of each pixel — the one picture format written here by hand; `sips` makes the JPEG. */
function bmp(width, height, pixel) {
  const row = Math.ceil((width * 3) / 4) * 4, out = Buffer.alloc(54 + row * height);
  out.write("BM"); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14); out.writeInt32LE(width, 18); out.writeInt32LE(-height, 22); // top-down
  out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y), at = 54 + y * row + x * 3;
      out[at] = b; out[at + 1] = g; out[at + 2] = r;
    }
  }
  return out;
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));
/** A number in [0, 1) from two whole numbers: the same speckle each time. */
const noise = (x, y, seed) => { const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453; return n - Math.floor(n); };

/** A dish from above: a table, a pale plate, a round of food in its own colour with a darker rim and a little grain. */
function dish(width, height, table, food, seed) {
  const cx = width / 2 + (noise(seed, 1, 3) - 0.5) * width * 0.06, cy = height / 2 + (noise(seed, 2, 5) - 0.5) * height * 0.06;
  const plate = Math.min(width, height) * 0.43, inner = plate * 0.78;
  return bmp(width, height, (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    const ground = mix(table, table.map((v) => v * 0.88), ((x + y) / (width + height)) * 0.9 + noise(x >> 3, y >> 3, seed) * 0.08);
    if (d > plate + 6) return ground;
    if (d > plate) return mix([250, 248, 242], ground, (d - plate) / 6);
    if (d > inner + 3) return mix([252, 250, 245], [226, 222, 212], (d - inner) / (plate - inner));
    const grain = noise(x >> 2, y >> 2, seed + 11) * 0.22 + noise(x >> 4, y >> 4, seed + 23) * 0.18;
    return mix(mix(food, food.map((v) => v * 0.62), (d / inner) ** 3 * 0.8), [255, 255, 255], grain * 0.35 - 0.05);
  });
}
/** A page of a notebook: cream paper, ruled lines, a soft margin — and no word on it. */
function paperPage(width, height, seed) {
  return bmp(width, height, (x, y) => {
    const paper = mix([246, 240, 224], [232, 224, 204], noise(x >> 3, y >> 3, seed) * 0.5 + y / height * 0.3);
    if (Math.abs(x - width * 0.12) < 1.2) return mix(paper, [214, 150, 150], 0.7);
    if (y > height * 0.1 && (y - Math.round(height * 0.1)) % Math.round(height / 22) < 2) return mix(paper, [150, 170, 200], 0.55);
    return paper;
  });
}

const TABLES = [[196, 164, 128], [222, 214, 198], [120, 128, 136], [176, 190, 170], [210, 186, 160]];
/** The photos the book needs, by name: [kind, width, height, the food's colour]. A file of that name in the folder is used as it is. */
const NEEDED = {
  // Larger than the others: small-photos.spec.ts weighs its 1,200 px copy against it.
  "tarte-tatin-1": ["plat", 2048, 1536, [190, 110, 40]], "tarte-tatin-2": ["plat", 900, 1200, [176, 98, 36]], "tarte-tatin-3": ["plat", 1200, 900, [204, 128, 52]],
  "tarte-tatin-4": ["plat", 1200, 900, [168, 90, 30]], "tarte-tatin-papier": ["recette papier", 900, 1200, null],
  "daube-1": ["plat", 1200, 900, [170, 96, 40]], "basquaise-1": ["plat", 1200, 900, [214, 176, 80]], "ratatouille-1": ["plat", 1200, 900, [190, 70, 50]],
  "soupe-potiron-1": ["plat", 1200, 900, [232, 140, 40]], "veloute-poireaux-1": ["plat", 1200, 900, [176, 200, 130]],
  "salade-lentilles-1": ["plat", 1200, 900, [120, 100, 70]], "gratin-dauphinois-papier": ["recette papier", 900, 1200, null],
  "clafoutis-1": ["plat", 900, 1200, [226, 190, 120]], "mousse-chocolat-1": ["plat", 1200, 900, [80, 50, 36]],
  "confiture-abricots-1": ["plat", 1200, 900, [236, 150, 50]], "potee-1": ["plat", 1200, 900, [206, 110, 50]], "potee-2": ["plat", 1200, 900, [220, 130, 60]],
  "pain-perdu-1": ["plat", 1200, 900, [214, 160, 90]],
};

function drawMissing() {
  mkdirSync(PHOTOS, { recursive: true });
  const scratch = mkdtempSync(`${tmpdir()}/showcase-`);
  let drawn = 0;
  for (const [name, [kind, width, height, food]] of Object.entries(NEEDED)) {
    const file = `${PHOTOS}/${name}.jpg`;
    if (existsSync(file)) continue;
    const seed = [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
    const raw = `${scratch}/${name}.bmp`;
    writeFileSync(raw, kind === "plat" ? dish(width, height, TABLES[seed % TABLES.length], food, seed) : paperPage(width, height, seed));
    const made = spawnSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", raw, "--out", file], { encoding: "utf8" });
    if (made.status !== 0) { console.error(`showcase: sips could not write ${file}: ${made.stderr || made.stdout}`); process.exit(1); }
    drawn += 1;
  }
  rmSync(scratch, { recursive: true, force: true });
  return drawn;
}

const drawn = drawMissing();
if (FLAGS.has("--photos")) {
  console.log(`showcase: ${drawn} photo(s) drawn; the folder app/${PHOTOS}/ holds, by name:`);
  for (const [name, [kind]] of Object.entries(NEEDED)) console.log(`  ${name}.jpg — ${kind === "plat" ? "a photo of the dish" : "a page of the recipe on paper"}`);
  process.exit(0);
}

// --- the server: the browser tests' own, on its own database

const server = spawn(process.execPath, ["e2e/serve.mjs"], { stdio: ["ignore", "ignore", "inherit"], env: process.env });
const stop = () => { server.kill("SIGTERM"); process.exit(0); };
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
server.on("exit", (code) => { console.error(`showcase: the local server stopped (${code})`); process.exit(1); });
for (let i = 0; ; i++) {
  const up = await fetch(`${SITE}/health`).then((r) => r.ok, () => false);
  if (up) break;
  if (i > 120) { console.error("showcase: the local server did not answer"); stop(); }
  await new Promise((r) => setTimeout(r, 500));
}

// --- her section's own routes, as her signed-in page uses them

const headers = { cookie: `cuisine=${TOKEN}`, origin: SITE };
const api = async (path, init = {}) => {
  const res = await fetch(`${ME}api/${path}`, { ...init, headers: { ...headers, "content-type": "application/json", ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`showcase: ${init.method ?? "GET"} ${path} → ${res.status} ${await res.text()}`);
  return res.json();
};
const usage = { input_tokens: 1200, output_tokens: 300, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const step = (content, stop_reason = "end_turn", delayMs = 0) => ({ body: { id: "msg_made_up", type: "message", role: "assistant", model: "claude-opus-5-6", content, stop_reason, stop_sequence: null, usage }, delayMs });
const say = (text, delayMs = 0) => step([{ type: "text", text }], "end_turn", delayMs);
const call = (name, input) => step([{ type: "tool_use", id: `toolu_${id().slice(0, 8)}`, name, input }], "tool_use");
const script = (steps) => fetch(`${STUB}/__stub/script`, { method: "POST", body: JSON.stringify(steps) });
const thread = () => api("thread");
/** Waits until no turn runs. */
async function idle() {
  for (let i = 0; i < 240; i++) { if ((await thread()).turn === null) return; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error("showcase: a turn did not end");
}
/** One message of hers with its photos (names from the folder), answered by the scripted steps; returns what the thread then holds. */
async function turn(words, photoNames, steps) {
  const messageId = id(), photoIds = [];
  for (const name of photoNames) {
    const photoId = id();
    const put = await fetch(`${ME}api/photo/${photoId}`, { method: "PUT", headers: { ...headers, "content-type": "image/jpeg", "x-message-id": messageId }, body: readFileSync(`${PHOTOS}/${name}.jpg`) });
    if (!put.ok) throw new Error(`showcase: the photo ${name} was refused (${put.status})`);
    photoIds.push(photoId);
  }
  await script(steps(photoIds));
  await api("message", { method: "POST", body: JSON.stringify({ id: messageId, text: words, photo_ids: photoIds }) });
  await idle();
  return thread();
}
const NOT_GIVEN = { recipe_id: null, title: null, category: null, serves: null, time: null, ingredients: null, steps: null, tip: null, story: null, photos: null, later: null, remove: [] };
const lines = (list) => list.map((text) => ({ text, unsure: false }));
/** A recipe told in one turn; returns its id and its card. */
async function recipe(words, reply, input, photoNames = []) {
  const all = await turn(words, photoNames, (ids) => [
    call("save_draft", { ...NOT_GIVEN, ...input, photos: ids.length ? ids.map((photoId, i) => ({ id: photoId, kind: NEEDED[photoNames[i]][0] })) : null }),
    say(reply),
  ]);
  const card = all.cards.at(-1);
  return { id: card.recipe, card: card.id };
}
const tap = (card, action) => api(`card/${card}/${action}`, { method: "POST" });

// --- the book

const seen = [];
if (!FLAGS.has("--empty")) {
  const tatin = await recipe("La tarte Tatin des jours de pluie, avec la page du cahier", "Je l'ai notée avec tes quatre photos et la page du cahier. Tu veux la publier ?", {
    title: "Tarte Tatin", category: "Desserts", serves: "8", time: "1 h 15",
    ingredients: lines(["1,2 kg de pommes reinettes", "150 g de sucre", "100 g de beurre demi-sel", "1 pâte brisée", "1 pincée de cannelle"]),
    steps: ["Éplucher les pommes et les couper en quartiers.", "Faire un caramel avec le sucre et le beurre dans le moule.", "Ranger les pommes bien serrées sur le caramel.", "Couvrir avec la pâte et rentrer les bords.", "Cuire 45 minutes à 180 °C.", "Retourner la tarte encore tiède sur un plat."],
    tip: "Je laisse les pommes dix minutes dans le caramel avant de mettre la pâte : elles confisent mieux.", story: "On la faisait le dimanche, avec les pommes du jardin.",
  }, ["tarte-tatin-1", "tarte-tatin-2", "tarte-tatin-3", "tarte-tatin-4", "tarte-tatin-papier"]);
  await tap(tatin.card, "publish");

  const book = [
    ["Daube de bœuf", "Plats", "6", "3 h", ["1 kg de bœuf à braiser", "75 cl de vin rouge", "2 oignons", "3 carottes", "1 bouquet garni"], ["Faire dorer la viande et les oignons.", "Mouiller avec le vin.", "Ajouter les carottes et laisser mijoter 3 heures."], ["daube-1"]],
    ["Poulet basquaise aux poivrons et aux tomates, comme au bistrot", "Plats", "4", "1 h 30", ["1 poulet", "3 poivrons", "4 tomates", "2 oignons"], ["Dorer le poulet.", "Fondre les légumes.", "Remettre le poulet et laisser mijoter 45 minutes."], ["basquaise-1"]],
    ["Potée au chou", "Plats", "8", "2 h 30", ["1 kg de palette de porc", "1 chou vert", "6 carottes", "8 pommes de terre", "1 bouquet garni"], ["Cuire la viande 1 h 30 dans une grande marmite.", "Ajouter le chou et les carottes.", "Ajouter les pommes de terre et cuire encore 30 minutes."], ["potee-1", "potee-2"]],
    ["Ratatouille", "Plats", "6", "1 h", ["2 aubergines", "3 courgettes", "2 poivrons", "4 tomates", "2 oignons", "3 gousses d'ail"], ["Couper tous les légumes en dés.", "Les faire revenir séparément à l'huile d'olive.", "Les réunir et laisser mijoter 40 minutes."], ["ratatouille-1"]],
    ["Soupe de potiron", "Soupes", "4", "40 min", ["1 kg de potiron", "2 pommes de terre", "1 oignon", "20 cl de crème"], ["Faire revenir l'oignon.", "Ajouter le potiron et les pommes de terre, couvrir d'eau.", "Cuire 30 minutes puis mixer avec la crème."], ["soupe-potiron-1"]],
    ["Velouté de poireaux", "Soupes", "4", "35 min", ["4 poireaux", "3 pommes de terre", "1 l de bouillon"], ["Émincer les poireaux et les faire suer au beurre.", "Ajouter les pommes de terre et le bouillon.", "Cuire 25 minutes puis mixer."], ["veloute-poireaux-1"]],
    ["Salade de lentilles", "Entrées", "4", "30 min", ["250 g de lentilles vertes", "1 échalote", "2 c. à soupe de vinaigre", "1 c. à soupe de moutarde"], ["Cuire les lentilles 25 minutes.", "Préparer la vinaigrette avec l'échalote.", "Mélanger les lentilles tièdes et la vinaigrette."], ["salade-lentilles-1"]],
    ["Clafoutis aux cerises", "Desserts", "6", "50 min", ["500 g de cerises", "3 œufs", "100 g de sucre", "100 g de farine", "30 cl de lait"], ["Ranger les cerises dans un plat beurré.", "Battre les œufs avec le sucre, la farine et le lait.", "Verser sur les cerises et cuire 35 minutes à 180 °C."], ["clafoutis-1"]],
    ["Mousse au chocolat", "Desserts", "6", "20 min", ["200 g de chocolat noir", "6 œufs", "1 pincée de sel"], ["Faire fondre le chocolat.", "Ajouter les jaunes d'œufs.", "Monter les blancs en neige et les incorporer délicatement.", "Laisser prendre 4 heures au frais."], ["mousse-chocolat-1"]],
    ["Confiture d'abricots", "Confitures", "", "1 h", ["1 kg d'abricots", "700 g de sucre", "le jus d'1 citron"], ["Dénoyauter les abricots et les laisser macérer avec le sucre.", "Cuire 20 minutes à feu vif en écumant.", "Mettre en pots et retourner les pots."], ["confiture-abricots-1"]],
    ["Œufs mimosa", "Entrées", "4", "20 min", ["6 œufs", "3 c. à soupe de mayonnaise", "1 botte de ciboulette"], ["Cuire les œufs durs 10 minutes.", "Écraser les jaunes et en mélanger la moitié à la mayonnaise.", "Garnir les blancs et parsemer du reste des jaunes."], []],
    ["Pain perdu", "Desserts", "4", "15 min", ["6 tranches de pain rassis", "2 œufs", "25 cl de lait", "2 c. à soupe de sucre"], ["Battre les œufs avec le lait et le sucre.", "Tremper les tranches de pain.", "Les dorer à la poêle dans du beurre."], ["pain-perdu-1"]],
  ];
  const made = {};
  for (const [title, category, serves, time, ingredients, steps, photos] of book) {
    made[title] = await recipe(`${title} : je te la raconte`, `C'est noté, j'ai gardé « ${title} ».`, { title, category, serves: serves || null, time, ingredients: lines(ingredients), steps }, photos);
    await tap(made[title].card, "publish");
  }

  // A recipe with only a page of the cahier, published; then a change to it that waits for her « Publier ».
  const gratin = await recipe("Le gratin dauphinois, voici la page", "Je l'ai notée d'après ta page. La prochaine fois que tu le fais, une photo du plat ?", {
    title: "Gratin dauphinois", category: "Plats", serves: "6", time: "1 h 30", ingredients: lines(["1,5 kg de pommes de terre", "50 cl de crème", "50 cl de lait", "2 gousses d'ail"]),
    steps: ["Couper les pommes de terre en rondelles fines.", "Frotter le plat avec l'ail.", "Ranger les pommes de terre, verser la crème et le lait.", "Cuire 1 h 15 à 160 °C."],
  }, ["gratin-dauphinois-papier"]);
  await tap(gratin.card, "publish");
  await turn("Pour le gratin, mets plutôt 60 cl de crème", [], () => [
    call("save_draft", { ...NOT_GIVEN, recipe_id: gratin.id, ingredients: lines(["1,5 kg de pommes de terre", "60 cl de crème", "50 cl de lait", "2 gousses d'ail"]), remove: ["50 cl de crème"] }),
    say("C'est changé. Sur ton site c'est encore l'ancienne : touche « Publier » quand tu veux."),
  ]);

  // One withdrawn: her word, the card, her tap. Then she asks for the ratatouille's first version back: a card left open.
  const gone = await turn("Enlève le pain perdu du site", [], () => [call("prepare_withdrawal", { recipe_id: made["Pain perdu"].id }), say("Touche « Retirer » : la recette quitte ton site.")]);
  await tap(gone.cards.at(-1).id, "withdraw");
  await turn("Remets le pain perdu", [], () => [call("prepare_restore", { recipe_id: made["Pain perdu"].id, version: null }), say("Touche « Remettre » pour la remettre sur le site.")]);

  // A recipe with gaps, never published: it is on « À compléter », and its card names one missing thing.
  await recipe("Les crêpes de la Chandeleur, je n'ai plus les quantités en tête", "Je note les crêpes. Il me manque les étapes : tu me les racontes ?", {
    title: "Crêpes de la Chandeleur", category: "Desserts", ingredients: [{ text: "250 g de farine", unsure: false }, { text: "4 œufs", unsure: true }, { text: "50 cl de lait", unsure: false }],
    later: [{ field: "steps", asked: 1, later: 0 }],
  });

  // A photo her phone could not redraw, sent alone: its grey frame and the chat's own line.
  {
    const [messageId, photoId] = [id(), id()];
    await fetch(`${ME}api/original/${photoId}`, { method: "PUT", headers: { ...headers, "content-type": "image/heic", "x-message-id": messageId }, body: Buffer.from("made-up bytes, no image") });
    await script([]);
    await api("message", { method: "POST", body: JSON.stringify({ id: messageId, text: "", photo_ids: [photoId] }) });
    await idle();
  }

  // A setting she asked for and kept: the site's title — the home and her kitchen wear it from then on.
  {
    const now = await turn("Et j'aimerais que le site s'appelle « Les recettes de Tari »", [], () => [
      call("propose_look", { theme: "inchange", title: "Les recettes de Tari", cover: "", size: "inchange", cards: "inchange" }),
      say("Voici ton site avec ce nom."),
    ]);
    await api(`look/${now.looks.at(-1).look}/keep`, { method: "POST", body: "{}" });
  }

  // A wish of hers that went the whole way — taken, shown to him, approved, put on the site switched off: at her next
  // read the chat's line and the wish's card, « Je garde » and « Non merci », left unanswered. The loop's own rows,
  // written as its routes write them (the routes themselves need his Telegram bot, which this server does not have);
  // the variant named is the tests' own, which this server's code does not draw: the card is true, its picture unchanged.
  {
    const [wish, look, commit] = [id(), id(), "c0ffee".padEnd(40, "0")];
    const event = (kind, data) => `INSERT INTO event (kind, who, data) VALUES ('${kind}', 'lui', '${JSON.stringify({ wish, ...data })}');`;
    const sql = [
      `INSERT INTO wish (id, kind, text, summary) VALUES ('${wish}', 'souhait', 'Je voudrais les titres des recettes en vert sapin', 'les titres des recettes en vert sapin');`,
      `INSERT INTO look (id, theme, title, cover_recipe_id, text_size, card_style, variant, proposed_by, wish_id)
         SELECT '${look}', k.theme, k.title, k.cover_recipe_id, k.text_size, k.card_style, 'essai', 'agent', '${wish}' FROM (SELECT 1) AS one
         LEFT JOIN look k ON k.id = (SELECT json_extract(g.data, '$.look') FROM event g WHERE g.kind = 'look gardé' ORDER BY g.id DESC LIMIT 1);`,
      event("souhait pris", {}), event("souhait montré", { commit, variant: "essai" }), event("souhait approuvé", { commit }), event("souhait en ligne", { commit, look }),
    ].join("\n");
    const put = spawnSync("node_modules/.bin/wrangler", ["d1", "execute", "DB", "--local", "--persist-to", process.env.TARI_E2E_STATE, "--command", sql], { encoding: "utf8" });
    if (put.status !== 0) throw new Error(`showcase: the wish's rows were not written: ${put.stderr || put.stdout}`);
    await thread(); // her next read: the line and the card
  }

  // She asks for another look: the chat shows her own site with it, and two buttons — left unanswered here.
  await turn("J'aimerais des couleurs plus chaudes, et le texte un peu plus gros", [], () => [
    call("propose_look", { theme: "creme", title: "", cover: "", size: "grand", cards: "inchange" }),
    say("Voici ton site avec des couleurs crème et un texte plus grand."),
  ]);

  // A draft whole and unpublished, the last card of the thread: « Publier » and « Corriger » live.
  const last = await recipe("Et la blanquette de veau du dimanche", "Voilà la blanquette, avec ton astuce. Tu la publies quand tu veux.", {
    title: "Blanquette de veau", category: "Plats", serves: "6", time: "2 h", ingredients: lines(["1 kg de tendron de veau", "3 carottes", "250 g de champignons", "20 cl de crème", "1 jaune d'œuf", "1 bouquet garni"]),
    steps: ["Blanchir la viande puis la couvrir d'eau froide avec le bouquet garni.", "Laisser frémir 1 h 30 avec les carottes.", "Faire un roux et le mouiller avec le bouillon.", "Lier avec la crème et le jaune d'œuf hors du feu."],
    tip: "Jamais de couleur : la viande ne doit pas dorer.",
  });
  seen.push(["her kitchen with a card (the last one, « Publier » and « Corriger »)", `${ME}`]);
  seen.push(["a recipe with five photos, swiped", `${SITE}/recette/tarte-tatin`], ["a recipe with no photo", `${SITE}/recette/oeufs-mimosa`], ["a recipe with only its page of the cahier", `${SITE}/recette/gratin-dauphinois`],
    ["a long title", `${SITE}/recette/poulet-basquaise-aux-poivrons-et-aux-tomates-comme-au-bistrot`], ["a recipe withdrawn: the plain page", `${SITE}/recette/pain-perdu`]);
  void last;

  if (FLAGS.has("--waiting")) {
    // A last message still being answered: the waiting shows until the stand-in replies, in five minutes.
    await script([say("Une réponse inventée, venue après cinq minutes d'attente.", 5 * 60 * 1000)]);
    await api("message", { method: "POST", body: JSON.stringify({ id: id(), text: "Tu peux me relire la blanquette ?", photo_ids: [] }) });
  }
}

const counts = await thread();
console.log(`
showcase: the site is up — ${counts.cards.length} cards in her thread, ${counts.todo.length} line(s) on « À compléter ». Ctrl-C stops it.

  To sign in as she would: open ${SITE}/porte and type ${CODE} (a made-up code, this server's alone).
  — or tap three times on the home's title.

  The readers' home                         ${SITE}/
  The door (the code screen)                ${SITE}/porte
  An address that leads nowhere             ${SITE}/recette/rien-de-ce-nom
  Her kitchen (after the code)              ${ME}
${seen.map(([what, where]) => `  ${(what[0].toUpperCase() + what.slice(1)).padEnd(41)} ${where}`).join("\n")}

  In her kitchen, scrolling up from the end: the thumbs under the last reply · the blanquette's card, open · a look's
  card with her own site drawn small, « Je garde » and « Non merci » · her wish's card (« Voilà ce que tu avais
  demandé. ») · a look she kept: the site's new name · a photo that did not pass, its grey frame
  and its line · the crêpes, a draft with gaps and its quiet line · « Remettre » for the pain perdu, a card left open ·
  « Retirer », done · the gratin's change waiting (« Sur le site, c'est encore l'ancienne recette. ») · its older card,
  folded · thirteen recipes published, the Tatin with five photos · the welcome at the very top.
  « À compléter » is in the bar: touch it to open the list.${FLAGS.has("--waiting") ? "\n  The waiting shows under her last message for five minutes (started now)." : "\n  For the waiting under her last message: start again with --waiting. For her kitchen as she first meets it: --empty."}
`);
await new Promise(() => {});
