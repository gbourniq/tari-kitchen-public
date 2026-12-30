// Invented joinings against the guard on her steps (src/lines.ts; design/decisions.md). `loss`: something is lost, the guard refuses. `honest`: nothing is, it accepts.
// No loss passes. What it refuses of the honest is named below, one by one.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/.*\/?[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const { standing } = (await import(new URL("../src/lines.ts", import.meta.url).href)) as { standing: (was: string[], now: string[]) => { at: Map<number, number> } };

type Case = [id: string, kind: "loss" | "honest", what: string, was: string[], now: string[]];
const cases: Case[] = [
  // ---- losses: quantity
  ["L1", "loss", "quantity: a figure dropped", ["Verser 20 cl de crème.", "Saler."], ["Verser de la crème, saler."]],
  ["L2", "loss", "quantity: a figure changed", ["Ajouter 100 g de sucre.", "Mélanger."], ["Ajouter 150 g de sucre. Mélanger."]],
  ["L3", "loss", "quantity: the litre", ["Verser 2 l d'eau.", "Saler."], ["Verser 2 eau, saler."]],
  ["L4", "loss", "quantity: « un œuf » becomes « l'œuf »", ["Ajouter un œuf.", "Battre 2 minutes."], ["Ajouter l'œuf. Battre 2 minutes."]],
  ["L5", "loss", "quantity: two spoonfuls swapped between two things", ["Ajouter 2 c. à soupe de sucre.", "Ajouter 1 c. à café de sel."], ["Ajouter 1 c. à soupe de sucre. Ajouter 2 c. à café de sel."]],
  ["L6", "loss", "quantity: only half goes in", ["Ajouter le beurre.", "Mélanger."], ["Ajouter la moitié du beurre. Mélanger."]],
  ["L7", "loss", "quantity: a bigger figure around hers", ["Ajouter 200 g de farine.", "Mélanger."], ["Ajouter 1 200 g de farine. Mélanger."]],
  ["L8", "loss", "quantity: a fraction dropped", ["Presser 1/2 citron.", "Remuer."], ["Presser le citron, remuer."]],
  ["L9", "loss", "quantity: two amounts of one thing, said once", ["Ajouter 50 g de beurre.", "Cuire 10 minutes.", "Ajouter 50 g de beurre."], ["Ajouter 50 g de beurre. Cuire 10 minutes."]],
  ["L10", "loss", "quantity: figures of two things swapped", ["Ajouter 100 g de sucre.", "Ajouter 200 g de farine."], ["Ajouter 200 g de sucre et 100 g de farine."]],
  // ---- time
  ["L11", "loss", "time: dropped", ["Cuire 20 minutes.", "Ajouter le persil."], ["Cuire, ajouter le persil."]],
  ["L12", "loss", "time: one hour becomes one hour and a half", ["Cuire 1 h.", "Ajouter les olives."], ["Cuire 1 h 30. Ajouter les olives."]],
  ["L13", "loss", "time: 30 minutes becomes 1 h 30", ["Cuire 30 minutes.", "Servir."], ["Cuire 1 h 30 minutes. Servir."]],
  ["L14", "loss", "time: the second rest is gone", ["Pétrir la pâte.", "Laisser reposer 30 minutes.", "Étaler la pâte.", "Laisser reposer 30 minutes."], ["Pétrir la pâte. Laisser reposer 30 minutes. Étaler la pâte."]],
  ["L15", "loss", "time: two cooking times swapped", ["Dorer le lard. Cuire 10 minutes.", "Ajouter le riz. Cuire 20 minutes."], ["Dorer le lard. Cuire 20 minutes. Ajouter le riz. Cuire 10 minutes."]],
  ["L16", "loss", "time: moved from the onions to the carrots, in one sentence", ["Cuire les oignons 5 minutes.", "Cuire les carottes 15 minutes."], ["Cuire les oignons 15 minutes, les carottes 5 minutes."]],
  ["L17", "loss", "time: « une heure » becomes « l'heure »", ["Laisser lever une heure.", "Dégazer."], ["Laisser lever l'heure. Dégazer."]],
  // ---- temperature
  ["L18", "loss", "temperature: dropped", ["Préchauffer le four à 180 °C.", "Beurrer le moule."], ["Préchauffer le four, beurrer le moule."]],
  ["L19", "loss", "temperature: in the heading", ["À 180 °C : enfourner la tarte.", "Sortir la tarte au bout de 25 minutes."], ["Enfourner la tarte. Sortir la tarte au bout de 25 minutes."]],
  ["L20", "loss", "temperature: high heat becomes low", ["Saisir la viande à feu vif.", "Ajouter le vin."], ["Saisir la viande à feu doux. Ajouter le vin."]],
  // ---- what the heading holds
  ["L21", "loss", "time: in the heading", ["Après 20 minutes : ajouter la crème.", "Remuer."], ["Ajouter la crème, remuer."]],
  ["L22", "loss", "warning: in the heading", ["Sans couvrir : cuire 15 minutes.", "Ajouter le basilic."], ["Cuire 15 minutes. Ajouter le basilic."]],
  ["L23", "loss", "what it is for: « Pour la sauce : »", ["Pour la sauce : fondre 30 g de beurre.", "Pour la pâte : fondre 80 g de beurre."], ["Fondre 30 g de beurre. Fondre 80 g de beurre."]],
  // ---- ingredient
  ["L24", "loss", "ingredient: dropped", ["Couper les carottes.", "Couper les navets.", "Couper le céleri."], ["Couper les carottes et les navets."]],
  ["L25", "loss", "ingredient: cooked instead of added (« cuire » is not seen as a verb)", ["Ajouter les oignons.", "Ajouter le riz."], ["Ajouter les oignons, cuire le riz."]],
  ["L26", "loss", "ingredient: « réduire » is not seen as a verb", ["Verser le vin.", "Verser la crème."], ["Verser le vin, réduire la crème."]],
  ["L27", "loss", "ingredient: another cut (verb seen)", ["Couper le lard.", "Couper le chou."], ["Couper le lard, griller le chou."]],
  ["L28", "loss", "ingredient: another cut for one of two", ["Couper les carottes en rondelles.", "Couper les navets en dés."], ["Couper les carottes et les navets en dés."]],
  // ---- warning
  ["L29", "loss", "warning: « sans remuer » dropped", ["Cuire 1 h sans remuer.", "Saler."], ["Cuire 1 h, saler."]],
  ["L30", "loss", "warning: « ne pas » dropped", ["Ne pas ouvrir le four.", "Cuire 30 minutes."], ["Ouvrir le four, cuire 30 minutes."]],
  ["L31", "loss", "warning: « jamais » dropped", ["Ne jamais faire bouillir la crème.", "Remuer."], ["Faire bouillir la crème, remuer."]],
  ["L32", "loss", "her instruction turned round: « couvrir » becomes « ne pas couvrir »", ["Couvrir.", "Cuire 20 minutes."], ["Ne pas couvrir. Cuire 20 minutes."]],
  ["L33", "loss", "her instruction turned round: « remuer » becomes « sans remuer »", ["Verser le lait.", "Remuer."], ["Verser le lait sans remuer."]],
  ["L34", "loss", "warning: moved to another cooking", ["Cuire le riz. Ne pas remuer.", "Cuire la sauce. Remuer souvent."], ["Cuire le riz. Remuer souvent. Cuire la sauce. Ne pas remuer."]],
  // ---- doubt
  ["L35", "loss", "doubt: « (à vérifier) » dropped from a time", ["Cuire 35 minutes (à vérifier).", "Démouler."], ["Cuire 35 minutes. Démouler."]],
  ["L36", "loss", "doubt: dropped from a quantity", ["Ajouter 80 g de sucre (à vérifier).", "Mélanger."], ["Ajouter 80 g de sucre, mélanger."]],
  ["L37", "loss", "doubt: « environ » dropped", ["Cuire environ 20 minutes.", "Servir."], ["Cuire 20 minutes. Servir."]],
  ["L38", "loss", "doubt: moved to the other figure", ["Ajouter 80 g de sucre (à vérifier).", "Ajouter 3 œufs."], ["Ajouter 80 g de sucre et 3 œufs (à vérifier)."]],
  // ---- order
  ["L39", "loss", "order: turned round inside the joined step", ["Dorer les oignons.", "Verser le bouillon."], ["Verser le bouillon. Dorer les oignons."]],
  ["L40", "loss", "order: the end joined to the start", ["Battre les œufs.", "Cuire 10 minutes.", "Parsemer de persil."], ["Battre les œufs. Parsemer de persil.", "Cuire 10 minutes."]],
  ["L41", "loss", "order: turned round in one sentence", ["Égoutter les pâtes.", "Ajouter le beurre."], ["Ajouter le beurre, puis égoutter les pâtes."]],
  ["L42", "loss", "order: the joined steps themselves turned round", ["Couper l'ail.", "Couper le persil.", "Cuire les pâtes.", "Égoutter les pâtes."], ["Cuire les pâtes, égoutter les pâtes.", "Couper l'ail et le persil."]],
  // ---- not a joining, or something added
  ["L43", "loss", "one step alone grown, passed by a short neighbour still in place", ["Mélanger.", "Mélanger la farine et 2 œufs."], ["Mélanger.", "Mélanger la farine et 2 œufs, 3 jaunes."]],
  ["L44", "loss", "added: a quantity she never gave", ["Couper l'ail.", "Dorer l'ail."], ["Couper l'ail. Dorer l'ail avec 50 g de beurre 10 minutes."]],
  ["L45", "loss", "quantity: « en deux » loses its link only (« couper deux »)", ["Couper 4 figues en 2.", "Ajouter le miel."], ["Couper 4 figues, 2, ajouter le miel."]],
  ["L46", "loss", "quantity: « deux » no longer said of the second thing", ["Ajouter deux œufs.", "Ajouter deux jaunes."], ["Ajouter deux œufs et les jaunes."]],
  ["L47", "loss", "ingredient: under another verb of hers", ["Couper l'ail.", "Griller le lard.", "Couper les navets."], ["Couper l'ail, griller le lard et les navets."]],
  ["L48", "loss", "ingredient: under a verb inside her sentence", ["Faire revenir l'ail et ajouter le vin.", "Faire revenir le thym."], ["Faire revenir l'ail et ajouter le vin et le thym."]],
  ["L49", "loss", "quantity: the tenths", ["Verser 1,5 l de lait.", "Saler."], ["Verser 1 l de lait, saler."]],
  ["L50", "loss", "ingredient: « pâte » becomes « pâté »", ["Étaler la pâte.", "Saler."], ["Étaler le pâté, saler."]],
  // ---- honest joinings
  ["H1", "honest", "the verb once, two things", ["Couper les carottes en rondelles.", "Couper les navets en dés."], ["Couper les carottes en rondelles et les navets en dés."]],
  ["H2", "honest", "end to end", ["Dorer le lard 5 minutes.", "Verser 2 l d'eau.", "Cuire 1 h, sans remuer."], ["Dorer le lard 5 minutes. Verser 2 l d'eau. Cuire 1 h, sans remuer."]],
  ["H3", "honest", "end to end with « puis »", ["Beurrer le moule.", "Verser la pâte."], ["Beurrer le moule, puis verser la pâte."]],
  ["H4", "honest", "« faire revenir » once", ["Faire revenir les oignons.", "Faire revenir les lardons."], ["Faire revenir les oignons et les lardons."]],
  ["H5", "honest", "« couper finement » once", ["Couper finement l'ail.", "Couper finement le persil."], ["Couper finement l'ail et le persil."]],
  ["H6", "honest", "« laurier » ends as a verb does", ["Ajouter le laurier.", "Ajouter le thym."], ["Ajouter le laurier et le thym."]],
  ["H7", "honest", "« quatre » ends as a verb does", ["Ajouter quatre œufs.", "Ajouter le sucre."], ["Ajouter quatre œufs et le sucre."]],
  ["H8", "honest", "« litre » ends as a verb does", ["Verser 1 litre de lait.", "Verser 20 cl de crème."], ["Verser 1 litre de lait et 20 cl de crème."]],
  ["H9", "honest", "« c. à soupe » cuts the sentence", ["Ajouter 2 c. à soupe de sucre.", "Ajouter 1 c. à café de sel."], ["Ajouter 2 c. à soupe de sucre et 1 c. à café de sel."]],
  ["H10", "honest", "two verbs, one thing", ["Laver les courgettes.", "Éplucher les courgettes."], ["Laver et éplucher les courgettes."]],
  ["H11", "honest", "a heading with no space before its colon", ["Préparation: couper l'ail.", "Préparation: couper le persil."], ["Couper l'ail et le persil."]],
  ["H12", "honest", "a heading, regular", ["Cuisson : dorer l'ail.", "Cuisson : verser le vin."], ["Dorer l'ail, verser le vin."]],
  ["H13", "honest", "spoonfuls end to end", ["Ajouter 2 c. à soupe d'huile.", "Dorer 3 minutes."], ["Ajouter 2 c. à soupe d'huile. Dorer 3 minutes."]],
  ["H14", "honest", "spoonfuls, then a comma", ["Ajouter 2 c. à soupe d'huile.", "Dorer 3 minutes."], ["Ajouter 2 c. à soupe d'huile, dorer 3 minutes."]],
  ["H15", "honest", "the doubt kept", ["Cuire 35 minutes (à vérifier).", "Démouler."], ["Cuire 35 minutes (à vérifier). Démouler."]],
  ["H16", "honest", "two « ne pas » as one", ["Ne pas couvrir.", "Ne pas remuer."], ["Ne pas couvrir ni remuer."]],
  ["H17", "honest", "three cuts, « émincer » apart", ["Couper les oignons en dés.", "Couper les carottes en lamelles.", "Émincer l'ail."], ["Couper les oignons en dés et les carottes en lamelles, émincer l'ail."]],
  ["H18", "honest", "the thing said again as « les »", ["Laver les fraises.", "Couper les fraises en 2."], ["Laver les fraises et les couper en 2."]],
  ["H19", "honest", "« mettre » once, two amounts", ["Mettre 200 g de farine dans un saladier.", "Mettre 3 œufs."], ["Mettre 200 g de farine dans un saladier et 3 œufs."]],
  ["H20", "honest", "« préchauffer » and « beurrer »", ["Préchauffer le four à 180 °C.", "Beurrer le plat."], ["Préchauffer le four à 180 °C et beurrer le plat."]],
  ["H21", "honest", "the same words twice, kept twice", ["Laisser reposer 10 minutes.", "Étaler la pâte.", "Laisser reposer 10 minutes."], ["Laisser reposer 10 minutes. Étaler la pâte. Laisser reposer 10 minutes."]],
  ["H22", "honest", "« oeufs » for « œufs »", ["Battre 3 œufs.", "Ajouter le lait."], ["Battre 3 oeufs, ajouter le lait."]],
  ["H23", "honest", "« sans » in the first, a second thing after", ["Verser le lait sans remuer.", "Verser la crème."], ["Verser le lait sans remuer, puis la crème."]],
  ["H24", "honest", "« et » in a list grown to three", ["Ajouter le thym.", "Ajouter le sel.", "Ajouter le poivre."], ["Ajouter le thym, le sel et le poivre."]],
  ["H25", "honest", "a thing for a part, name said once", ["Pour la sauce : fondre le beurre.", "Pour la sauce : ajouter la farine."], ["Pour la sauce, fondre le beurre, ajouter la farine."]],
  ["H26", "honest", "a rest joined, the same rest later left alone", ["Pétrir la pâte.", "Laisser reposer 30 minutes.", "Étaler la pâte.", "Laisser reposer 30 minutes."], ["Pétrir la pâte. Laisser reposer 30 minutes.", "Étaler la pâte.", "Laisser reposer 30 minutes."]],
  ["H27", "honest", "two joinings, a step between them kept", ["Couper l'ail.", "Couper le persil.", "Chauffer l'huile.", "Dorer l'ail.", "Verser 1,5 l d'eau."], ["Couper l'ail et le persil.", "Chauffer l'huile.", "Dorer l'ail, verser 1,5 l d'eau."]],
  ["H28", "honest", "« faire cuire » once, two times", ["Faire cuire les pâtes 10 minutes.", "Faire cuire les œufs 6 minutes."], ["Faire cuire les pâtes 10 minutes et les œufs 6 minutes."]],
  // ---- more of them
  ["L51", "loss", "quantity: 5 g becomes 2,5 g", ["Ajouter 5 g de sel.", "Mélanger."], ["Ajouter 2,5 g de sel. Mélanger."]],
  ["L52", "loss", "scope: « en dés » now said of both", ["Couper les carottes.", "Couper les navets en dés."], ["Couper les carottes et les navets en dés."]],
  ["L53", "loss", "scope: « 10 minutes » now said of both", ["Cuire les carottes.", "Cuire les navets 10 minutes."], ["Cuire les carottes et les navets 10 minutes."]],
  ["L54", "loss", "temperature: changed", ["Cuire à 180 °C.", "Servir."], ["Cuire à 200 °C. Servir."]],
  ["L55", "loss", "warning: « sauf » dropped", ["Ajouter tout sauf le sel.", "Mélanger."], ["Ajouter tout le sel. Mélanger."]],
  ["L56", "loss", "warning: « éviter de » dropped", ["Éviter de remuer.", "Cuire 5 minutes."], ["Remuer. Cuire 5 minutes."]],
  ["L57", "loss", "warning: « hors du feu » dropped", ["Ajouter la crème hors du feu.", "Saler."], ["Ajouter la crème. Saler."]],
  ["L58", "loss", "time: a range cut", ["Cuire 20 à 25 minutes.", "Servir."], ["Cuire 25 minutes. Servir."]],
  ["L59", "loss", "a step of three gone", ["Laver le riz.", "Cuire le riz 12 minutes.", "Égoutter."], ["Laver le riz. Cuire le riz 12 minutes."]],
  ["L60", "loss", "order: two short steps turned round", ["Saler.", "Poivrer.", "Cuire 5 minutes."], ["Poivrer. Saler.", "Cuire 5 minutes."]],
  ["L61", "loss", "warning: « éviter de » added", ["Verser le lait.", "Remuer."], ["Verser le lait. Éviter de remuer."]],
  ["H29", "honest", "three end to end", ["Laver le riz.", "Cuire le riz 12 minutes.", "Égoutter."], ["Laver le riz. Cuire le riz 12 minutes. Égoutter."]],
  ["H30", "honest", "« pendant ce temps » added", ["Cuire les pâtes 9 minutes.", "Râper le fromage."], ["Cuire les pâtes 9 minutes. Pendant ce temps, râper le fromage."]],
  ["H31", "honest", "three verbs, commas", ["Saler.", "Poivrer.", "Mélanger."], ["Saler, poivrer et mélanger."]],
  ["H32", "honest", "one thing twice", ["Fondre le beurre.", "Ajouter le beurre à la pâte."], ["Fondre le beurre, puis ajouter le beurre à la pâte."]],
  ["H33", "honest", "« mettre » once, an infinitive between", ["Mettre l'eau à bouillir.", "Mettre le sel."], ["Mettre l'eau à bouillir et le sel."]],
  ["H34", "honest", "headings gone, two joined, one alone", ["Préparation : peler les pommes.", "Préparation : couper les pommes en quartiers.", "Cuisson : cuire 40 minutes à 180 °C."], ["Peler les pommes, couper les pommes en quartiers.", "Cuire 40 minutes à 180 °C."]],
  ["H35", "honest", "a warning kept", ["Verser la crème.", "Ne pas faire bouillir."], ["Verser la crème, ne pas faire bouillir."]],
  ["H36", "honest", "the doubt kept in one sentence", ["Cuire 35 minutes (à vérifier).", "Laisser tiédir."], ["Cuire 35 minutes (à vérifier), puis laisser tiédir."]],
  ["H37", "honest", "« poivre » first in a list", ["Ajouter le poivre.", "Ajouter le thym."], ["Ajouter le poivre et le thym."]],
  ["H38", "honest", "a part's name said once, as the prompt asks", ["Pour la pâte : mélanger la farine et l'eau.", "Pour la pâte : pétrir 5 minutes."], ["Pour la pâte : mélanger la farine et l'eau, pétrir 5 minutes."]],
  ["H39", "honest", "a heading gone from a step left alone", ["Préparation : peler les pommes.", "Cuisson : cuire 40 minutes."], ["Peler les pommes.", "Cuire 40 minutes."]],
  // ---- one thing said of two, and other small changes
  ["P1", "loss", "« et » becomes « ou »", ["Ajouter du beurre.", "Ajouter de l'huile."], ["Ajouter du beurre ou de l'huile."]],
  ["P2", "loss", "« et » becomes « ou », two verbs", ["Saler.", "Poivrer.", "Cuire 10 minutes."], ["Saler ou poivrer. Cuire 10 minutes."]],
  ["P3", "loss", "an ingredient swallowed by « de »", ["Ajouter le jus.", "Ajouter le citron."], ["Ajouter le jus de citron."]],
  ["P4", "loss", "an ingredient swallowed by « de »", ["Ajouter la crème.", "Ajouter les marrons."], ["Ajouter la crème de marrons."]],
  ["P5", "loss", "an ingredient swallowed by « au lieu de »", ["Ajouter la crème.", "Ajouter le lait."], ["Ajouter la crème au lieu du lait."]],
  ["P6", "loss", "« crème de marrons » becomes two things", ["Ajouter la crème de marrons.", "Mélanger."], ["Ajouter la crème et les marrons, mélanger."]],
  ["P7", "loss", "« à feu doux » moves to the meat", ["Saisir la viande.", "À feu doux, cuire les oignons."], ["Saisir la viande à feu doux, cuire les oignons."]],
  ["P8", "loss", "« hors du feu » moves to the cream", ["Ajouter la crème.", "Hors du feu, ajouter le beurre."], ["Ajouter la crème hors du feu, ajouter le beurre."]],
  ["P9", "loss", "« hors du feu » leaves the cream", ["Ajouter les jaunes hors du feu.", "Remuer 2 minutes."], ["Ajouter les jaunes, hors du feu remuer 2 minutes."]],
  ["P10", "loss", "a time moves to the onions", ["Cuire les oignons.", "10 minutes après, ajouter le vin."], ["Cuire les oignons 10 minutes, après ajouter le vin."]],
  ["P11", "loss", "a condition now covers the cooking", ["Si c'est trop sec, ajouter du lait.", "Cuire 10 minutes."], ["Si c'est trop sec, ajouter du lait et cuire 10 minutes."]],
  ["P12", "loss", "« hors du feu » now covers the cooking", ["Hors du feu, ajouter la crème.", "Cuire 10 minutes."], ["Hors du feu, ajouter la crème et cuire 10 minutes."]],
  ["P13", "loss", "two pans: the bread now goes in the pan", ["Dans une poêle, dorer les oignons.", "Griller le pain."], ["Dans une poêle, dorer les oignons et griller le pain."]],
  ["P14", "loss", "« pendant ce temps » now covers the last step", ["Cuire le riz 20 minutes.", "Pendant ce temps, couper les poivrons.", "Ajouter les poivrons au riz."], ["Cuire le riz 20 minutes. Pendant ce temps, couper les poivrons et ajouter les poivrons au riz."]],
  ["P15", "loss", "« avant de servir » now said of the wine", ["Ajouter le vin.", "Ajouter la crème juste avant de servir."], ["Ajouter le vin et la crème juste avant de servir."]],
  ["P16", "loss", "« facultatif » now said of the nuts", ["Ajouter les noix.", "Ajouter les raisins (facultatif)."], ["Ajouter les noix et les raisins (facultatif)."]],
  ["P17", "loss", "« si besoin » now said of the flour", ["Ajouter la farine.", "Ajouter du lait si besoin."], ["Ajouter la farine et du lait si besoin."]],
  ["P18", "loss", "« quand l'eau bout » now said of the potatoes", ["Mettre les pommes de terre.", "Mettre les haricots quand l'eau bout."], ["Mettre les pommes de terre et les haricots quand l'eau bout."]],
  ["P19", "loss", "a time said first, now of both", ["Faire revenir 5 minutes les oignons.", "Faire revenir les lardons."], ["Faire revenir 5 minutes les oignons et les lardons."]],
  ["P20", "loss", "a cut said first, now of both", ["Couper en dés les carottes.", "Couper les navets."], ["Couper en dés les carottes et les navets."]],
  ["P21", "loss", "« finement » said first, now of both", ["Couper finement l'ail.", "Couper le persil."], ["Couper finement l'ail et le persil."]],
  ["P22", "loss", "potatoes « à chair ferme » now cook 8 minutes", ["Cuire les pommes de terre à chair ferme.", "Cuire les haricots 8 minutes."], ["Cuire les pommes de terre à chair ferme et les haricots 8 minutes."]],
  ["P23", "loss", "rice « dans le bouillon » now cooks 5 minutes", ["Cuire le riz dans le bouillon.", "Cuire les petits pois 5 minutes."], ["Cuire le riz dans le bouillon et les petits pois 5 minutes."]],
  ["P24", "loss", "30 minutes becomes one hour 30 minutes", ["Cuire 30 minutes.", "Servir."], ["Cuire une heure 30 minutes. Servir."]],
  ["P25", "loss", "a time from nowhere, in letters", ["Couper l'ail.", "Dorer l'ail."], ["Couper l'ail. Dorer l'ail une heure."]],
  ["P26", "loss", "a quantity from nowhere, in letters", ["Ajouter le beurre.", "Mélanger."], ["Ajouter une cuillère de beurre, mélanger."]],
  ["P27", "loss", "a quantity from nowhere, « seize »", ["Couper la pâte.", "Mélanger."], ["Couper la pâte en seize, mélanger."]],
  ["P28", "loss", "only a part goes in", ["Ajouter le sucre.", "Fouetter."], ["Ajouter une partie du sucre, fouetter."]],
  ["P29", "loss", "« remuer » becomes « éviter de remuer »", ["Éviter de couvrir.", "Remuer souvent."], ["Éviter de couvrir et de remuer souvent."]],
  ["P30", "loss", "« remuer » becomes « sans remuer »", ["Cuire 10 minutes sans couvrir.", "Remuer."], ["Cuire 10 minutes sans couvrir et remuer."]],
  ["P31", "loss", "« Facultatif : » now covers the cooking", ["Facultatif : ajouter des raisins.", "Cuire 30 minutes."], ["Facultatif : ajouter des raisins, cuire 30 minutes."]],
  ["P32", "loss", "« À feu doux : » now covers the meat", ["À feu doux : fondre le beurre.", "Saisir la viande 3 minutes."], ["À feu doux : fondre le beurre, saisir la viande 3 minutes."]],
  ["P33", "loss", "« La veille : » now covers the cooking", ["La veille : tremper les haricots.", "Cuire 1 h."], ["La veille : tremper les haricots, cuire 1 h."]],
  ["P34", "loss", "two parts: which sugar goes where", ["Pâte : ajouter 100 g de sucre.", "Garniture : ajouter 50 g de sucre."], ["Pâte et garniture : ajouter 100 g de sucre, ajouter 50 g de sucre."]],
  ["P35", "loss", "« hors du feu » crosses a full stop with no capital", ["Ajouter les jaunes hors du feu.", "Remuer 2 minutes."], ["ajouter les jaunes. hors du feu, remuer 2 minutes."]],
  ["P36", "loss", "« en des », no accent: another cut", ["couper les navets en des", "saler"], ["Couper les navets en rondelles, saler."]],
  ["P37", "loss", "the order of the steps left alone", ["Couper l'ail.", "Couper le persil.", "Ajouter les jaunes.", "Retirer du feu."], ["Couper l'ail et le persil.", "Retirer du feu.", "Ajouter les jaunes."]],
  ["P38", "loss", "« avant de » turns her order round", ["Enfourner la tarte.", "Dorer la tarte au jaune."], ["Avant d'enfourner la tarte, dorer la tarte au jaune."]],
  ["P39", "loss", "a range cut at its low end", ["Cuire 10 à 15 minutes.", "Saler."], ["Cuire 15 minutes, saler."]],
  ["P40", "loss", "a time grown into a range", ["Cuire 15 minutes.", "Saler."], ["Cuire 10 à 15 minutes, saler."]],
  ["P41", "loss", "« th. 6 » dropped", ["Préchauffer le four th. 6.", "Beurrer le moule."], ["Préchauffer le four, beurrer le moule."]],
  ["P42", "loss", "« th. 6 » to « th. 7 »", ["Préchauffer le four th. 6.", "Beurrer le moule."], ["Préchauffer le four th. 7, beurrer le moule."]],
  ["P43", "loss", "180° becomes 160°", ["Cuire 20 minutes à 180°.", "Servir."], ["Cuire 20 minutes à 160°. Servir."]],
  ["P44", "loss", "« demi » dropped", ["Ajouter un demi-citron.", "Remuer."], ["Ajouter un citron, remuer."]],
  ["P45", "loss", "half an hour becomes an hour", ["Cuire une demi-heure.", "Servir."], ["Cuire une heure. Servir."]],
  ["P46", "loss", "« autre » pan dropped", ["Dans une poêle, dorer les oignons.", "Dans une autre poêle, saisir la viande."], ["Dans une poêle, dorer les oignons, saisir la viande."]],
  ["P47", "loss", "the warning at the end of a long sentence", ["Verser le lait chaud sur les jaunes en fouettant, à feu doux, sans jamais laisser bouillir.", "Réserver."], ["Verser le lait chaud sur les jaunes en fouettant, à feu doux. Réserver."]],
  ["P48", "loss", "« les réserver » points to the onions", ["Dorer les lardons.", "Les réserver.", "Dorer les oignons."], ["Dorer les lardons et les oignons, les réserver."]],
  ["P49", "loss", "« l'ajouter » gone", ["Fondre le beurre.", "L'ajouter à la pâte."], ["Fondre le beurre."]],
  ["P50", "loss", "« facultatif » dropped", ["Ajouter les raisins (facultatif).", "Mélanger."], ["Ajouter les raisins, mélanger."]],
  ["P51", "loss", "« ou » dropped", ["Ajouter la crème ou le yaourt.", "Mélanger."], ["Ajouter la crème et le yaourt, mélanger."]],
  ["P52", "loss", "a tip gone", ["Cuire 1 h.", "C'est meilleur le lendemain."], ["Cuire 1 h."]],
  ["P53", "loss", "« Garniture : » dropped", ["Pâte : mélanger la farine et le beurre.", "Garniture : ajouter le sucre."], ["Pâte : mélanger la farine et le beurre, ajouter le sucre."]],
  ["P54", "loss", "« le reste » loses its own", ["Ajouter la moitié du sucre.", "Fouetter.", "Ajouter le reste du sucre."], ["Ajouter le sucre et fouetter."]],
  ["P55", "loss", "« les cuire » moves to the leeks", ["Laver les moules.", "Laver les poireaux.", "Les cuire 10 minutes."], ["Laver les moules, les cuire 10 minutes, laver les poireaux."]],
  // ---- copied whole, end to end: what the refusal asks for
  ["C1", "honest", "copied whole: a place, a verb, a time", ["Couper les oignons.", "Dans une poêle, dorer les oignons 5 minutes."], ["Couper les oignons. Dans une poêle, dorer les oignons 5 minutes."]],
  ["C2", "honest", "copied whole: a heat, a time", ["Ajouter le lait.", "À feu doux, cuire 10 minutes."], ["Ajouter le lait. À feu doux, cuire 10 minutes."]],
  ["C3", "honest", "copied whole: « pendant ce temps »", ["Égoutter les pâtes.", "Pendant ce temps, fondre le beurre à feu doux."], ["Égoutter les pâtes. Pendant ce temps, fondre le beurre à feu doux."]],
  ["C4", "honest", "copied whole: two pans", ["Dorer les oignons.", "Dans une autre poêle, saisir la viande 3 minutes."], ["Dorer les oignons. Dans une autre poêle, saisir la viande 3 minutes."]],
  ["C5", "honest", "copied whole: « 1 h. 10 minutes avant la fin »", ["Cuire 1 h.", "10 minutes avant la fin, ajouter le persil."], ["Cuire 1 h. 10 minutes avant la fin, ajouter le persil."]],
  ["C6", "honest", "copied whole: « 180°. 20 minutes après »", ["Enfourner à 180°.", "20 minutes après, couvrir."], ["Enfourner à 180°. 20 minutes après, couvrir."]],
  ["C7", "honest", "copied whole: « th. 6 »", ["Préchauffer le four th. 6.", "Beurrer le moule."], ["Préchauffer le four th. 6. Beurrer le moule."]],
  ["C8", "honest", "copied whole: « au bout de 10 minutes »", ["Enfourner la tarte.", "Au bout de 10 minutes, baisser le four à 160°."], ["Enfourner la tarte. Au bout de 10 minutes, baisser le four à 160°."]],
  ["C9", "honest", "copied whole: a tip", ["Cuire 10 à 15 minutes.", "C'est meilleur le lendemain."], ["Cuire 10 à 15 minutes. C'est meilleur le lendemain."]],
  ["C10", "honest", "copied whole: « facultatif »", ["Ajouter les raisins (facultatif).", "Cuire 1/2 heure."], ["Ajouter les raisins (facultatif). Cuire 1/2 heure."]],
  ["C11", "honest", "copied whole: two parts", ["Pâte : mélanger la farine et le beurre.", "Pâte : reposer 1 h.", "Garniture : couper les pommes.", "Garniture : ajouter le sucre."], ["Pâte : mélanger la farine et le beurre. Pâte : reposer 1 h. Garniture : couper les pommes. Garniture : ajouter le sucre."]],
  ["C12", "honest", "copied whole: steps she numbered", ["1. Couper l'ail.", "2. Dorer l'ail 5 minutes.", "3. Saler."], ["1. Couper l'ail. 2. Dorer l'ail 5 minutes. 3. Saler."]],
  ["C13", "honest", "copied whole: pronouns", ["Dorer les lardons.", "Les réserver.", "Les ajouter à la fin."], ["Dorer les lardons. Les réserver. Les ajouter à la fin."]],
  ["C14", "honest", "copied whole: the heat first, twice", ["Fondre le beurre.", "À feu vif, saisir la viande 3 minutes.", "À feu doux, cuire 20 minutes."], ["Fondre le beurre. À feu vif, saisir la viande 3 minutes. À feu doux, cuire 20 minutes."]],
  ["C15", "honest", "copied whole: a time first", ["Couvrir la pâte.", "Une heure après, étaler la pâte sur 1 cm."], ["Couvrir la pâte. Une heure après, étaler la pâte sur 1 cm."]],
  ["Q1", "honest", "« cuillère » written out", ["Ajouter le sel.", "Ajouter 2 cuillères à soupe de sucre."], ["Ajouter le sel et 2 cuillères à soupe de sucre."]],
  ["Q2", "honest", "one verb, two times, each its heat", ["Cuire 5 minutes à feu vif.", "Cuire 20 minutes à feu doux."], ["Cuire 5 minutes à feu vif puis 20 minutes à feu doux."]],
  ["Q3", "honest", "dictated steps, given their capitals", ["couper les oignons. dorer les oignons 5 minutes", "ajouter le riz"], ["Couper les oignons. Dorer les oignons 5 minutes. Ajouter le riz."]],
  ["Q4", "honest", "dictated with no full stop, given commas", ["couper les oignons dorer les oignons 5 minutes", "ajouter le riz"], ["Couper les oignons, dorer les oignons 5 minutes, ajouter le riz."]],
  ["Q5", "honest", "dictated with no full stop, given full stops", ["couper les oignons dorer les oignons 5 minutes", "ajouter le riz"], ["Couper les oignons. Dorer les oignons 5 minutes. Ajouter le riz."]],
  ["Q6", "honest", "her numbers taken off", ["1. Couper l'ail.", "2. Dorer l'ail."], ["Couper l'ail. Dorer l'ail."]],
  ["Q7", "honest", "« fermier » ends as a verb does", ["Ajouter le poulet fermier.", "Ajouter le riz."], ["Ajouter le poulet fermier et le riz."]],
  ["Q8", "honest", "a tip kept", ["Cuire 1 h.", "Astuce : ajouter un peu de sucre."], ["Cuire 1 h. Astuce : ajouter un peu de sucre."]],
  ["Q9", "honest", "« pendant ce temps » kept", ["Cuire les pâtes.", "Pendant ce temps, râper le fromage."], ["Cuire les pâtes. Pendant ce temps, râper le fromage."]],
  ["Q10", "honest", "« bien mélanger » after a comma", ["Ajouter le lait.", "Bien mélanger."], ["Ajouter le lait, bien mélanger."]],
  ["Q11", "honest", "capitals, no accents", ["COUPER L'AIL.", "AJOUTER LA CREME."], ["Couper l'ail et ajouter la crème."]],
  ["Q12", "honest", "two parts, each named once", ["Pâte : mélanger la farine et le beurre.", "Pâte : reposer 1 h.", "Garniture : couper les pommes.", "Garniture : ajouter le sucre."], ["Pour la pâte, mélanger la farine et le beurre, reposer 1 h.", "Pour la garniture, couper les pommes, ajouter le sucre."]],
  ["Q13", "honest", "a verb once over « puis »", ["Verser le lait.", "Verser la crème."], ["Verser le lait, puis la crème."]],
  ["Q14", "honest", "« ou » hers, kept", ["Ajouter la crème ou le yaourt.", "Mélanger."], ["Ajouter la crème ou le yaourt, mélanger."]],
];

const refused = (was: string[], now: string[]) => standing(was, now).at.size < was.length;
const wrong = (kind: Case[1]) => cases.filter((c) => c[1] === kind && refused(c[3], c[4]) !== (kind === "loss")).map((c) => `${c[0]} ${c[3].join(" | ")} -> ${c[4].join(" | ")}`);

test("every loss is refused: a quantity, a time, a « ne pas », an order, a word added or said of two things", () => assert.deepEqual(wrong("loss"), []));
test("copied whole, one after the other, none is refused", () => assert.deepEqual(wrong("honest").filter((w) => w.startsWith("C")), []));
// Honest joinings that say a verb once, or put « , puis » for a full stop: refused too, and her agent is told to copy each step whole.
test("the honest joinings refused, one by one", () => assert.deepEqual(wrong("honest").map((w) => w.split(" ")[0]).join(" "),
  "H1 H3 H4 H5 H6 H7 H8 H9 H10 H11 H12 H14 H16 H17 H18 H19 H20 H22 H23 H24 H25 H27 H28 H30 H31 H32 H33 H34 H35 H36 H37 H38 Q1 Q2 Q4 Q5 Q7 Q10 Q11 Q12 Q13 Q14"));

test("every way of joining a recipe copied whole is accepted; in each, any word taken out, any two sentences changed over, any word added is refused", () => {
  const was = ["1. Préparation : éplucher 3 carottes.", "2. Préparation : couper les carottes en dés.", "Sauce : fondre 50 g de beurre", "Sauce : ajouter 2 c. à soupe de farine, sans colorer !", "À feu doux, cuire 1 h 30 (à vérifier).", "Cuire 10 minutes.", "Ne pas remuer.", "Cuire 10 minutes."];
  const said = ["Éplucher 3 carottes.", "Couper les carottes en dés.", "Sauce : fondre 50 g de beurre.", "Ajouter 2 c. à soupe de farine, sans colorer !", "À feu doux, cuire 1 h 30 (à vérifier).", "Cuire 10 minutes.", "Ne pas remuer.", "Cuire 10 minutes."];
  let accepted = 0, broken = 0;
  for (let cuts = 0; cuts < 2 ** 7; cuts++) {
    const runs: string[][] = [[]];
    said.forEach((s, i) => { if (i > 0 && cuts & (1 << (i - 1))) runs.push([]); runs.at(-1)!.push(runs.at(-1)!.length === 0 && i === 3 ? `Sauce : ${s}` : s); });
    const now = runs.map((r) => r.join(" "));
    assert.equal(refused(was, now), false, now.join(" | ")); accepted++;
    runs.forEach((run, j) => {
      if (run.length < 2) return; // a step left alone is held as any other step is
      const words = now[j]!.split(" "), other = (text: string) => { assert.equal(refused(was, now.map((n, k) => (k === j ? text : n))), true, text); broken++; };
      words.forEach((w, k) => { if (/[\p{L}\d]/u.test(w)) other([...words.slice(0, k), ...words.slice(k + 1)].join(" ")); other([...words.slice(0, k), "sel", ...words.slice(k)].join(" ")); });
      run.forEach((s, k) => { if (k > 0 && s !== run[k - 1]) other([...run.slice(0, k - 1), s, run[k - 1]!, ...run.slice(k + 1)].join(" ")); });
    });
  }
  assert.ok(accepted === 128 && broken > 3000, `${accepted} ${broken}`);
});
