// The quantity an ingredient's line begins with (design/decisions.md): bold on her site, and taken away
// where her card names what is missing. One closed list of measures for both.

const FIGURE = "(?:[0-9]+(?:[.,/][0-9]+)?(?:\\s?[½¼¾])?|[½¼¾])";
const COUNT = `(?:${FIGURE}(?:\\s*(?:à|-|–)\\s*${FIGURE})?|(?:une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quelques)(?![\\p{L}]))`;
const MEASURE = "(?:(?:(?:petit|grand)e?s?|gros(?:ses?)?|bon(?:ne)?s?)\\s+)?"
  + "(?:kg|g|mg|l|dl|cl|ml|litres?|c\\.\\s?à\\s(?:soupe|café)|cuillères?(?:\\sà\\s(?:soupe|café))?|pincées?|poignées?|verres?|tasses?|bols?|sachets?|paquets?|boîtes?|pots?|gousses?"
  + "|morceaux?|bouquets?|bottes?|brins?|branches?|feuilles?|tranches?|noix|filets?|cubes?|bouteilles?)(?![\\p{L}])";
export const QUANTITY = new RegExp(`^(?:(un peu)|(${COUNT})(?:(\\s?)(${MEASURE}))?)(?=\\s|$)`, "iu");

const BARE_MEASURE = new RegExp(`^\\?\\s*(?:${MEASURE}\\s+)?`, "iu");
const STARTS_WITH_ONE = new RegExp(`^(?:${MEASURE}|(?:petit|grand|gros|bon)(?:ne|se)?s?(?=\\s|$)|(?:petite|grande)s?(?=\\s|$))`, "iu");
/** A word that is not the name itself: its article cannot be told from « de », « du », « des ». */
const NOT_A_NAME = /^(?:le|la|les|un|une|mon|ma|mes|ton|ta|tes|son|sa|ses|ce|cet|cette|ces|au|aux|à)(?![\p{L}])|^[l]['’]/iu;
/**
 * « de sucre », « d'huile »: how the button under a figure to check names what she is asked for — « Dire combien … ».
 * Her own « de » or « d' » is kept; bare, « d' » goes before a vowel. Null wherever a name or its article would be a
 * guess: « Dire la quantité » then says it.
 */
export function howMuchOf(line: string): string | null {
  const text = line.replace(/\s*\(à vérifier\)/g, "").trim(), unread = text.startsWith("?");
  let rest = text.replace(unread ? BARE_MEASURE : QUANTITY, "").trim().replaceAll("’", "'"), link = "";
  if (rest === text && !unread) rest = rest.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase()); // a line that begins with the name itself
  for (const [said, as] of [[/^de l'/iu, "d'"], [/^de la\s+/iu, "?"], [/^d'/iu, "d'"], [/^de\s+/iu, "de "], [/^d(?:u|es)\s+/iu, "?"]] as const) {
    if (!said.test(rest)) continue;
    rest = rest.replace(said, ""); link = as;
    break;
  }
  if (link === "" || link === "?") {
    if (/^h/iu.test(rest)) return null; // « l'huile » or « le haricot »: only she can tell
    link = /^[aeiouàâäéèêëîïôöùûüœæ]/iu.test(rest) ? "d'" : "de ";
  }
  const words = rest.split(/\s+/).length;
  if (!rest || words > 4 || rest.replace(/[^\p{L}]/gu, "").length > 25) return null;
  if (!/^[\p{L}][\p{L}\s'-]*$/u.test(rest) || /(?:^|\s)(?:et|ou|avec|sans|pour|plus)(?:\s|$)/iu.test(rest)) return null; // a figure, a comma, a bracket; a line in two parts
  return NOT_A_NAME.test(rest) || STARTS_WITH_ONE.test(rest) ? null : link + rest;
}

const MARK = "(à vérifier)";
/** One figure, as she reads it: « 1,5 », « ½ », « 1/2 », « 1 000 », « 30 à 35 », « 2 ou 3 », and a time, « 1 h 30 », « 2 min 30 ». « 1 h 30 à 180 °C » is two. */
const N = String.raw`(?:\d{1,3}(?: \d{3})+(?!\d)|\d+(?:[.,/]\d+)?(?: ?[½¼¾])?|[½¼¾])`, TIME = String.raw`\d+ ?(?:(?:h(?!\p{L})|heures?)(?: ?\d{1,2}(?!\d))?|min \d{2}(?!\d| ?[\p{L}°]))`;
const ONE_FIGURE = new RegExp(String.raw`(^|[^\p{L}\d])(${TIME}(?: (?:à|ou) ${TIME})?|${N}(?: ?[-–] ?${N}| (?:à|ou) ${N})?)`, "gu");
const figures = (text: string) => [...text.matchAll(ONE_FIGURE)].map((m) => ({ at: m.index + m[1]!.length, end: m.index + m[0].length, time: / ?h/.test(m[2]!) }));
/** The last figure of what stands before the mark, to that mark, with the one word before it — not « et », « ou », « puis », nor the unit of the figure before. */
function lastFigure(head: string): string {
  const all = figures(head), last = all.at(-1);
  if (!last) return head;
  const before = all.at(-2), words = head.slice(before?.end ?? 0, last.at).trim().split(/\s+/), word = words.at(-1)!;
  const unit = before !== undefined && ((words.length === 1 && !before.time) || /^(?:c|cuil\S*)\.? à \S+$/.test(words.join(" ")));
  return `${unit || !/\p{L}/u.test(word) || /^(?:et|ou|puis)$/i.test(word) ? "" : `${word} `}${head.slice(last.at)}`.replace(/\s+/g, " ").trim();
}
/** Where a piece of a step begins and ends: « 1,5 l » holds no such place, nor do « c. à soupe », « env. 20 min » and « th. 6 ». */
const stops = (text: string) => [...text.matchAll(/(?:^|[^\p{L}])(?:c|cuil|[Ee]nv|[Tt]h)\.|([,.:;])(?=\s|$)/gu)].filter((m) => m[1]).map((m) => m.index);
/** The short piece of a step, of the time or of her tip that holds the first figure to check, its mark taken
 * away: « Cuire 35 minutes au four ». Null where it would mislead — no figure before the mark, a bracket cut in two — or is
 * over sixty letters. With more than one figure in it, one alone is asked about: the last before the mark.
 */
export function pieceOf(step: string): string | null {
  const line = step.replace(/\s/g, " "), at = line.indexOf(MARK);
  if (at < 0) return null;
  const before = line.slice(0, at), after = line.slice(at + MARK.length), head = before.slice((stops(before).at(-1) ?? -1) + 1);
  const whole = (head + after.slice(0, stops(after)[0])).replace(/\s*\(à vérifier\)/g, "").replace(/\s+/g, " ").trim();
  const piece = figures(whole).length > 1 ? lastFigure(head) : whole;
  return /[0-9½¼¾]/.test(head) && piece.length <= 60 && piece.split("(").length === piece.split(")").length ? piece : null;
}
