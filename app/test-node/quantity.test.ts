// How the button under a figure to check names what it asks for (design/decisions.md; src/quantity.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { howMuchOf, pieceOf } from "../src/quantity.ts";

test("the piece of a step that holds the figure to check: from the stop before the mark to the one after it, the mark taken away; none where it would mislead (v2.198 B)", () => {
  for (const [step, piece] of Object.entries({
    "Cuire 35 minutes au four (à vérifier), puis laisser refroidir.": "Cuire 35 minutes au four",
    "Cuire à 180 °C (à vérifier).": "Cuire à 180 °C",
    "Verser 1,5 l d'eau (à vérifier), puis remuer.": "Verser 1,5 l d'eau",
    "Laisser lever, puis enfourner 1 h 30 (à vérifier)": "puis enfourner 1 h 30",
    "Préchauffer à 200 °C. Cuire 25 minutes (à vérifier) sans ouvrir. Servir.": "Cuire 25 minutes sans ouvrir",
    "Enfourner 20 min (à vérifier), baisser à 160 °C (à vérifier), puis attendre.": "Enfourner 20 min", // two doubts: the first
    "Cuire 20 min (à vérifier) à 160 °C (à vérifier).": "Cuire 20 min",
    // One figure asked about: the last before the mark, with the one word before it.
    "Cuire 35 minutes à 180 °C (à vérifier)": "à 180 °C", "Cuire 20 min (à vérifier) à 160 °C": "Cuire 20 min",
    "Ajouter 3 œufs et 200 g de sucre (à vérifier)": "200 g de sucre", "Cuire 35 minutes 180 °C (à vérifier)": "180 °C", "Cuire 25 minutes (à vérifier) sans ouvrir": "Cuire 25 minutes sans ouvrir",
    "Cuire 1 h 30 à 180 °C (à vérifier).": "à 180 °C", "Cuire 1 heure 30 (à vérifier) à 180 °C": "Cuire 1 heure 30", "Cuire 1h30 puis 10 min (à vérifier)": "10 min", "Verser 2 c. à soupe 1,5 l (à vérifier)": "1,5 l",
    "Enfourner 30 à 35 minutes (à vérifier) à 180 °C": "Enfourner 30 à 35 minutes", "À 180 °C cuire 1 h à 1 h 30 (à vérifier)": "cuire 1 h à 1 h 30", "Mélanger 200 g et 2 ou 3 œufs (à vérifier)": "2 ou 3 œufs",
    "Ajouter 1 000 g de farine T55 (à vérifier)": "Ajouter 1 000 g de farine T55", "Cuire 2 min 30 (à vérifier) à 100 °C": "Cuire 2 min 30",
    "Cuire\u00a035 minutes à 180\u00a0°C (à vérifier)": "à 180 °C",
    "Four : 180 °C (à vérifier) ; attendre 10 min.": "180 °C",
    "Ajouter 2 c. à soupe de sucre (à vérifier). Mélanger.": "Ajouter 2 c. à soupe de sucre",
    "Cuire env. 20 min (à vérifier)": "Cuire env. 20 min",
    "Régler sur th. 6 (à vérifier).": "Régler sur th. 6",
    "Ajouter ½ citron (à vérifier)": "Ajouter ½ citron",
    "1 h 30 (à vérifier)": "1 h 30",
    // No figure before the mark, a bracket cut in two, more than sixty letters, no mark.
    "Cuire 35 minutes, (à vérifier) puis attendre 5 h.": null, "Cuire à feu doux (à vérifier) 35 min.": null, "Cuire ? minutes (à vérifier).": null,
    "Enfourner (chaleur tournante, 180 °C (à vérifier)).": null,
    "Faire cuire tout doucement à couvert en remuant de temps en temps 35 minutes (à vérifier).": null, "Cuire 35 minutes.": null, "": null,
  })) assert.equal(pieceOf(step), piece, step);
  const sixty = `Cuire 35 ${"m".repeat(51)}`;
  assert.deepEqual([pieceOf(`${sixty} (à vérifier).`), pieceOf(`${sixty}m (à vérifier).`)], [sixty, null]);
});

test("the name is lifted from her own line, with « de » or « d' » — or not at all: never a guess at a name or its article", () => {
  for (const [line, said] of Object.entries({
    "sucre": "de sucre", "Sucre": "de sucre", "? g de sucre": "de sucre", "150 g de sucre (à vérifier)": "de sucre", "un peu de sel": "de sel", "du sucre": "de sucre", "? sucre": "de sucre",
    "3 œufs": "d'œufs", "œufs": "d'œufs", "des oignons": "d'oignons", "2 c. à soupe d'huile": "d'huile", "2 c. à soupe d’huile": "d'huile", "de l'huile d'olive": "d'huile d'olive", "200 g de haricots": "de haricots",
    "50 cl de crème fraîche épaisse": "de crème fraîche épaisse", "de la crème": "de crème", "4 belles pommes de terre": "de belles pommes de terre", "yaourt": "de yaourt",
    "huile": null, "haricots": null, "des haricots": null, "3 harengs": null, "sel, poivre": null, "sel et poivre": null, "Farine : 500 g": null, "beurre (mou)": null, "le jus de citron": null, "l'ail": null,
    "c. à soupe de sucre": null, "pincée de sel": null, "farine type 55": null, "1 petit oignon (à vérifier)": null, "2 gros œufs": null, "? grandes courgettes": null, "1 bon verre de lait": "de lait", "500 g de très belles pommes de terre": null, "de chocolat pâtissier extraordinairement": null, "150 g": null, "?": null, "": null,
  })) assert.equal(howMuchOf(line), said, line);
});
