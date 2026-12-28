// Which drawing stands for a recipe without a photo, or the letter (app/src/drawing.ts; design/decisions.md, 8: fourteen, and that is the whole), and what the shipped files may weigh and hold. The drawing's place in
// the homes is test/drawing.test.ts's. Every title is made up.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// The Worker's files name each other without « .ts », as its bundler reads them: Node is told where they are.
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/[\w/-]+$/.test(name) ? `${name}.ts` : name, context) });
const load = <T>(file: string) => import(file) as Promise<T>; // through a name: the scripts' type-check does not follow the Worker's imports
const { DRAWINGS, drawingOf } = await load<{ DRAWINGS: readonly string[]; drawingOf: (title: string, category: string) => string | null }>("../src/drawing.ts");
const { DRAWING_FILES } = await load<{ DRAWING_FILES: Record<string, string> }>("../src/drawing-files.ts");

type Case = [title: string, category: string, drawing: string | null];
const all = (cases: Case[]) => { for (const [title, category, drawing] of cases) assert.equal(drawingOf(title, category), drawing, `« ${title} », « ${category} »`); };

test("there are fourteen", () => {
  assert.deepEqual([...DRAWINGS].sort(), ["biscuits", "boissons", "clafoutis", "cocotte", "confiture", "creme", "crepes", "gateau", "gratin", "pates", "salade", "soupes", "tarte", "tarte-salee"]);
});

test("the gate's titles", () => all([
  ["Poulet basquaise", "Plats", "cocotte"],
  ["Tarte aux abricots", "Desserts", null], ["TARTE ABRICOTS", "Desserts", null], ["Tarte Tatin", "Desserts", null],
  ["Tarte aux fruits et aux abricots", "Desserts", null], ["Quiche lorraine", "Plats", null], ["Salade de fruits", "Desserts", null],
  ["Salade de fruits", "Entrées", null], ["Soupe à l'oignon", "Soupes", null], ["Tarte aux poireaux", "Plats", null], ["Confiture d'abricots", "Confitures", null],
  ["Ma tarte du dimanche", "Desserts", "tarte"], ["Quiche de Noël", "Plats", "tarte-salee"], ["Mousse au chocolat de mamie Rose", "Desserts", "creme"],
  ["Gratin de poireaux", "Plats", "gratin"], ["Cassis", "Boissons", "boissons"],
  ["Potage parmentier", "Soupes", null], ["Potage parmentier", "Entrées", null], ["Pommes parmentier", "Accompagnements", null], ["Pain maison", "Accompagnements", null],
  ["Béchamel pour lasagnes", "Sauces", null], ["Pizza", "Plats", null], ["Steak frites", "Plats", null], ["Madeleines", "Goûter", null],
  ["Gratin de pâtes", "Plats", "gratin"], ["Hachis parmentier", "Plats", "gratin"], ["Parmentier de canard", "Plats", "gratin"],
]));

test("« parmentier » is the dish first or right after « hachis »; elsewhere it means « with potatoes »", () => all([
  ["Mon parmentier du dimanche", "Plats", "gratin"], ["Le hachis parmentier de mamie", "Plats", "gratin"], ["Gratin parmentier", "Plats", "gratin"],
  ["Omelette parmentier", "Plats", null], ["Velouté Parmentier", "Soupes", null], ["Canard en parmentier", "Plats", null], ["Soupe au gratin", "Soupes", null],
]));

test("what is never cooked in a casserole keeps the letter, in any writing; a word that only begins like one does not", () => all([
  ["CROQUE-MONSIEUR", "Plats", null], ["Hot-dogs maison", "Plats", null], ["Œufs brouillés", "Plats", null], ["Oeufs au plat", "Plats", null], ["Courgettes POELEES", "Accompagnements", null],
  ["Poulet au four", "Plats", null], ["Rouleaux de printemps", "Plats", null], ["Légumes grillés", "Accompagnements", null], ["Aïoli", "Accompagnements", null],
  ["Gratin de pain", "Plats", "gratin"], ["Lapin aux olives", "Plats", "cocotte"], ["Crustacés du vendredi", "Plats", "cocotte"], ["Fricassée de poulet", "Plats", "cocotte"],
]));

/** Every category the site knows, one it does not, and none. */
const EVERY = ["Apéritifs", "Entrées", "Soupes", "Plats", "Accompagnements", "Desserts", "Boissons", "Sauces", "Goûter", ""];
const only = (...names: string[]) => names, but = (...names: string[]) => EVERY.filter((c) => !names.includes(c));
/** The ruling's table: each drawing, the words of its dish, its other words, and where it stands. */
const TABLE: [drawing: string, dish: string[], other: string[], where: string[]][] = [
  ["tarte", ["tarte", "tartelette"], ["fruits"], only("Desserts")],
  ["tarte-salee", ["tarte", "quiche", "tourte"], [], only("Apéritifs", "Entrées", "Plats", "Accompagnements")],
  ["gateau", ["gâteau"], ["yaourt", "vanille", "citron", "orange"], only("Desserts")],
  ["crepes", ["crêpe"], ["sucre"], only("Desserts")],
  ["clafoutis", ["clafoutis"], ["cerises"], only("Desserts")],
  ["creme", ["mousse"], ["chocolat"], only("Desserts")],
  ["biscuits", ["biscuit"], [], only("Desserts")],
  ["confiture", ["confiture"], ["fraises", "framboises", "cerises", "groseilles", "fruits rouges"], but("Entrées", "Plats")],
  ["pates", ["pâtes", "tagliatelles"], ["tomate", "basilic"], but("Desserts")],
  ["salade", ["salade"], ["composée", "tomate", "concombre"], but("Desserts")],
  ["soupes", ["soupe", "velouté", "potage"], ["potiron", "courge", "citrouille", "butternut", "carotte", "légumes", "crème"], but("Desserts")],
  ["boissons", ["cassis"], [], only("Boissons")],
  ["gratin", ["gratin", "parmentier", "lasagne"], ["poireaux", "inventé"], but("Desserts", "Soupes", "Sauces", "Boissons")],
];

test("each dish with each of its other words, in each category: its drawing where it is true, else the letter, never the casserole", () => {
  for (const [drawing, dish, other, where] of TABLE) {
    for (const word of dish) {
      for (const title of [word, ...other.map((o) => `${word} ${o}`)]) {
        for (const category of EVERY) {
          const got = drawingOf(title, category);
          if (where.includes(category)) assert.equal(got, drawing, `« ${title} », « ${category} »`);
          else assert.ok(got !== drawing && got !== "cocotte", `« ${title} », « ${category} »: ${got}`);
        }
      }
    }
  }
});

test("the small words, the free words, and the one name after whoever gave the recipe; nothing guesses a name", () => all([
  ["La tarte de ma mamie et de mon papi", "Desserts", "tarte"], ["Tarte de tante Lise", "Desserts", "tarte"], ["Tarte de grand-mère Lise", "Desserts", "tarte"],
  ["Le gâteau d'anniversaire de l'oncle Paul", "Desserts", "gateau"], ["Crêpes de la Chandeleur", "Desserts", "crepes"],
  ["Gâteau facile, simple et rapide, traditionnel, maison", "Desserts", "gateau"], ["Soupe de saison en automne", "Soupes", "soupes"],
  ["Salade d'été", "Entrées", "salade"], ["Biscuits de Pâques", "Desserts", "biscuits"], ["Mousses des fêtes d'hiver", "Desserts", "creme"],
  ["Tarte de Lison", "Desserts", null], ["Tarte de tante Lise Martin", "Desserts", null], ["Tarte de mamie aux abricots", "Desserts", null], ["Mousse de mamie au chocolat", "Desserts", "creme"],
  ["Tarte de la maman de Lise", "Desserts", null],
]));

test("a word that is not known, a second dish too, gives the letter; a gratin knows every word", () => all([
  ["Salade de pâtes", "Plats", null], ["Soupe et salade", "Soupes", null], ["Gâteau aux pommes", "Desserts", null], ["Confiture de fruits", "Confitures", null],
  ["Tarte aux fraises", "Desserts", null], ["Gratin de crêpes", "Plats", "gratin"], ["Poulet au gratin", "Plats", "gratin"], ["Gratin de pommes", "Desserts", null],
  ["Pâtes à la bolognaise", "Plats", null], ["Salade verte", "Entrées", null], ["Tarte flambée", "Plats", null],
]));

test("a title with no dish of the table: the casserole in « Plats » and « Accompagnements » only, else the letter, in a category we do not know too", () => {
  for (const title of ["Made-up", "Madeleines", "Compote de pommes", ""]) {
    for (const category of EVERY) assert.equal(drawingOf(title, category), ["Plats", "Accompagnements"].includes(category) ? "cocotte" : null, `« ${title} », « ${category} »`);
  }
});

test("in capitals, with accents or without, in the plural; « pâtes » alone needs its accent", () => all([
  ["GÂTEAU AU YAOURT", "DESSERTS", "gateau"], ["Gateau au yaourt", "dessert", "gateau"], ["VELOUTE", " Entrées ", "soupes"], ["CREPES", "Desserts", "crepes"],
  ["Gâteaux aux oranges", "Desserts", "gateau"], ["PÂTES AUX TOMATES", "Plats", "pates"], ["Pâtés impériaux", "Entrées", null], ["Pates au beurre", "Plats", "cocotte"],
]));

test("a recipe renamed, or moved to another category, changes its drawing by the same rule", () => all([
  ["Tarte maison", "Desserts", "tarte"], ["Dessert maison", "Desserts", null], ["Tarte maison", "Plats", "tarte-salee"],
]));

/** The demo's 46 made-up recipes, with what stands for each: null is the letter. */
const DEMO: Case[] = [
  ["Cake au jambon et aux olives", "Apéritifs", null], ["Feuilletés au fromage", "Apéritifs", null], ["Gougères", "Apéritifs", null],
  ["Salade de haricots verts", "Entrées", null], ["Carottes glacées", "Entrées", null], ["Œufs mimosa", "Entrées", null], ["Salade de lentilles", "Entrées", null], ["Poireaux vinaigrette", "Entrées", null],
  ["Soupe à l’oignon", "Soupes", null], ["Velouté de poireaux", "Soupes", null],
  ["Tomates farcies", "Plats", "cocotte"], ["Potée inventée", "Plats", "cocotte"], ["Daube inventée", "Plats", "cocotte"], ["Endives au jambon", "Plats", "cocotte"], ["Bœuf bourguignon", "Plats", "cocotte"], ["Gratin de poireaux", "Plats", "gratin"],
  ["Hachis parmentier", "Plats", "gratin"], ["Poulet rôti du dimanche", "Plats", "cocotte"], ["Ratatouille", "Plats", "cocotte"], ["Blanquette de veau", "Plats", "cocotte"], ["Poulet basquaise aux poivrons et aux tomates", "Plats", "cocotte"],
  ["Sole meunière", "Plats", "cocotte"], ["Cabillaud aux poireaux", "Plats", "cocotte"], ["Quiche de Noël", "Plats", "tarte-salee"], ["Pot-au-feu", "Plats", "cocotte"], ["Gratin dauphinois", "Plats", "gratin"],
  ["Purée maison", "Accompagnements", "cocotte"], ["Haricots verts à l’ail", "Accompagnements", "cocotte"],
  ["Tarte Tatin", "Desserts", null], ["Galette des rois", "Desserts", null], ["Mousse au chocolat", "Desserts", "creme"], ["Tarte au citron avec sa fleur en sucre", "Desserts", null], ["Dessert inventé", "Desserts", null], ["Crème caramel", "Desserts", null],
  ["Madeleines", "Desserts", null], ["Gâteau au yaourt", "Desserts", "gateau"], ["Dessert imaginaire", "Desserts", null], ["Clafoutis aux cerises", "Desserts", "clafoutis"], ["Tarte aux pommes", "Desserts", null], ["Bûche de Noël au chocolat", "Desserts", null],
  ["Jus de raisin", "Boissons", null], ["Cassis", "Boissons", "boissons"], ["Confiture de fraises", "Confitures", "confiture"], ["Confiture d’abricots", "Confitures", null], ["Sauce tomate", "Sauces", null], ["Vinaigrette", "Sauces", null],
];
test("the demo's 46 titles", () => {
  assert.equal(DEMO.length, 46);
  all(DEMO);
  const got = DEMO.map(([title, category]) => drawingOf(title, category));
  assert.deepEqual([got.filter((d) => d && d !== "cocotte").length, got.filter((d) => d === "cocotte").length, got.filter((d) => !d).length], [9, 14, 23]);
});

test("what ships is within its bounds: all fourteen, each file there a WebP of 12 KB at most, with no chunk of metadata", () => {
  assert.deepEqual(Object.keys(DRAWING_FILES).sort(), [...DRAWINGS].sort());
  for (const [name, file] of Object.entries(DRAWING_FILES)) {
    const bytes = Buffer.from(file, "base64");
    assert.ok(DRAWINGS.includes(name), name);
    assert.equal(bytes.toString("latin1", 8, 12), "WEBP", name);
    assert.ok(bytes.length <= 12 * 1024, `${name}: ${bytes.length}`);
    for (const chunk of ["EXIF", "XMP ", "ICCP"]) assert.ok(!bytes.includes(chunk), `${name}: ${chunk}`);
  }
});
