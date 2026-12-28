// The line under a recipe's name on the home (app/src/row-time.ts; design/look.md, v2.126, point 9): one plain time in
// one form, read from her own words, or nothing. Every time here is made up, or one of the ruling's own.

import assert from "node:assert/strict";
import { test } from "node:test";
import { rowTime } from "../src/row-time.ts";

/** As it reads, whatever holds its parts together. */
const row = (time: string | null | undefined) => rowTime(time)?.replace(/ /g, " ") ?? null;
const all = (cases: [string | null | undefined, string | null][]) => { for (const [time, shown] of cases) assert.equal(row(time), shown, `« ${time} »`); };

test("the ruling's five", () => all([
  ["1 h 30 à 180 °C", "1 h 30"], ["1 h 30 de cuisson", "1 h 30"], ["1 h 15 de cuisson", "1 h 15"], ["1 h 15", "1 h 15"], ["10 min de cuisson, 2 h au frais", null],
]));

test("every form read is written in one: figures, words, quarters and halves", () => all([
  ["1h30", "1 h 30"], ["1 h 30", "1 h 30"], ["1 h 30 min", "1 h 30"], ["1h30mn", "1 h 30"], ["1 heure 30", "1 h 30"], ["1 heure 30 minutes", "1 h 30"], ["2 heures", "2 h"], ["1 h 5", "1 h 05"], ["1 h 00", "1 h"],
  ["45 min", "45 min"], ["45min", "45 min"], ["45 min.", "45 min"], ["45 mn", "45 min"], ["45 minutes", "45 min"], ["90 minutes", "1 h 30"], ["60 min", "1 h"], ["120 mn", "2 h"], ["1 minute", "1 min"],
  ["une heure", "1 h"], ["Une heure", "1 h"], ["deux heures", "2 h"], ["six heures", "6 h"], ["une heure et quart", "1 h 15"], ["une heure et demie", "1 h 30"], ["trois heures et demie", "3 h 30"], ["2 heures et demie", "2 h 30"],
  ["un quart d'heure", "15 min"], ["un quart d’heure", "15 min"], ["une demi-heure", "30 min"], ["une demi heure", "30 min"], ["trois quarts d'heure", "45 min"],
]));

test("what may stand beside a time and change nothing: « environ », how it cooks, its heat — alone or together", () => all([
  ["environ 1 h", "1 h"], ["à peu près 45 min", "45 min"], ["1 h environ", "1 h"], ["45 min à peu près", "45 min"], ["1 h 30 en tout", "1 h 30"], ["2 h au total", "2 h"], ["40 min au four", "40 min"], ["3 h à feu doux", "3 h"],
  ["1 h à 180 degrés", "1 h"], ["1 h à 180°", "1 h"], ["45 min thermostat 6", "45 min"], ["1 h 30 de cuisson à 180 °C", "1 h 30"], ["environ 40 min de cuisson, à 200 °C", "40 min"], ["une heure et demie au four", "1 h 30"], ["  1 h 30  \n à 180 °C ", "1 h 30"],
]));

test("a range in one unit stays a range", () => all([
  ["30 à 40 min", "30 à 40 min"], ["30-40 minutes", "30 à 40 min"], ["2 à 3 h", "2 à 3 h"], ["2 à 3 heures de cuisson", "2 à 3 h"], ["environ 30 à 40 min", "30 à 40 min"], ["60 à 90 min", "60 à 90 min"],
  ["40 à 30 min", null], ["1 h 30 à 180 °C", "1 h 30"], // a heat is never the end of a range
]));

test("any other word, a second time, or no time at all: nothing, and never a sum", () => all([
  [null, null], [undefined, null], ["", null], ["   ", null], ["2 h au frais", null], ["10 min de préparation", null], ["1 h de repos", null], ["une nuit", null], ["1 h + 30 min", null], ["1 h et 20 min", null], ["10 min, 1 h", null],
  ["20 min de préparation et 1 h de cuisson", null], ["1 h 30 de cuisson, 2 h au frais", null], ["environ", null], ["180 °C", null], ["40", null], ["min", null], ["1 h 75", null], ["0 min", null], ["1 h 15 <le matin>", null], ["1 h 30 min 20", null], ["plus d'1 h", null], ["1,5 h", null], ["1/2 h", null],
]));

test("its parts never break apart across two lines, and a very long time is read at once", () => {
  for (const time of ["1 h 30", "45 min", "30 à 40 min"]) assert.doesNotMatch(rowTime(time)!, / /, time);
  const start = Date.now();
  assert.equal(rowTime(`1 h${" environ".repeat(20_000)} du matin`), null);
  assert.equal(rowTime(" ".repeat(200_000) + "x"), null);
  assert.ok(Date.now() - start < 1000);
});
