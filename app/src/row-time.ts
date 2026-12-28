// The line under a recipe's name on the readers' home (design/look.md, v2.126, point 9): ONE PLAIN TIME, IN ONE FORM,
// OR NOTHING. The recipe's time is her own free writing — « 1 h 30 à 180 °C », « 10 min de cuisson, 2 h au frais » —
// and its own page keeps it whole; the row reads it here, by code. A second time, or any word not listed below, and the
// row shows nothing: « 2 h au frais » is not how long the dish takes. Never a sum. Pure: no import, nothing stored.

const WORDS_FOR: Record<string, number> = { une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6 };
const ABOUT = "environ|à peu près";
const HOUR = "(?:heures?|h)", MINUTE = "(?:minutes?|mins?|mn)\\.?";
/** What may follow a time and change nothing of it: how sure it is, how the dish is cooked, and its heat. */
const AFTER = `(?:,?\\s*(?:${ABOUT}|en tout|au total|de cuisson|au four|à feu doux|à \\d{2,3}\\s*(?:°\\s*c?|degrés?)|thermostat \\d{1,2}))*`;
const ALONE = new RegExp(`^(?:(?:${ABOUT})\\s+)?(.+?)${AFTER}\\s*\\.?$`, "u");

/** The spaces inside a time are never where its line breaks. */
const tied = (text: string) => text.replace(/ /g, " ");
/** « 45 min », « 2 h », « 1 h 05 »: from sixty minutes, hours. */
function written(minutes: number): string | null {
  if (minutes < 1) return null;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return tied(h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`);
}

/** One time and nothing else, as she may write or say it. */
function read(text: string): string | null {
  const is = (pattern: string) => new RegExp(`^${pattern}$`, "u").exec(text);
  let m = is(`(\\d{1,3})\\s*${MINUTE}`);
  if (m) return written(Number(m[1]));
  m = is(`(\\d{1,2})\\s*${HOUR}(?:\\s*(\\d{1,2})(?:\\s*${MINUTE})?)?`);
  if (m) return Number(m[2] ?? 0) < 60 ? written(Number(m[1]) * 60 + Number(m[2] ?? 0)) : null;
  m = is(`(\\d{1,2}|${Object.keys(WORDS_FOR).join("|")})\\s*${HOUR}(?:\\s+et\\s+(quart|demie?))?`);
  if (m) return written((WORDS_FOR[m[1]!] ?? Number(m[1])) * 60 + (m[2] === "quart" ? 15 : m[2] ? 30 : 0));
  m = is("(un quart|une demi|trois quarts)(?:\\s+d'|[\\s-])heure");
  if (m) return written(m[1] === "un quart" ? 15 : m[1] === "une demi" ? 30 : 45);
  // A range in one unit stays a range, in that unit.
  m = is(`(\\d{1,3})\\s*(?:à|-|–)\\s*(\\d{1,3})\\s*(?:(${HOUR})|${MINUTE})`);
  if (m && Number(m[1]) > 0 && Number(m[1]) < Number(m[2])) return tied(`${Number(m[1])} à ${Number(m[2])} ${m[3] ? "h" : "min"}`);
  return null;
}

/** Longer than any one plain time and its words: never read, so that no text of any length can keep the page waiting. */
const LONGEST = 120;

/** The line under a recipe's name, from its time as she gave it — or null: the row shows its name alone. */
export function rowTime(time: string | null | undefined): string | null {
  if (!time || time.length > LONGEST) return null;
  const plain = time.normalize("NFC").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  const alone = ALONE.exec(plain);
  return alone ? read(alone[1]!.trim()) : null;
}
