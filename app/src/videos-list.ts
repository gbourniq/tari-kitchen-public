// The films a hand has put in the bucket without a release: `videos/liste.json`, an array of rows, read here field by
// field. NOTHING IN IT IS TRUSTED: a row that is not a film as design/product.md rules it is left out, whatever stands
// beside it, and a list that cannot be read is an empty one. Pure, and it imports nothing: the site (videos.ts) and
// scripts/video-check.mjs, which checks a list before it is put, read a row by the same rule.

export type Row = { title: string; sha256: string; bytes: number; seconds: number; width: number; height: number; day: string; words: string[] };

/** The list's own weight, in bytes: past it, it is not read. */
export const LIST_MAX = 64_000;
export const PICTURE_MAX = 100_000;
const whole = (v: unknown, least: number, most: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= least && v <= most;
/** Words one can read — a letter in them, nothing a page would not draw — and no longer than a page can hold. */
const said = (v: unknown, most: number): v is string => typeof v === "string" && [...v].length <= most && /\p{L}/u.test(v) && !/[\p{C}\p{Zl}\p{Zp}]/u.test(v);
const realDay = (v: unknown): v is string => typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

const PRINT = /^[0-9a-f]{64}$/;
/** What is wrong with a row, field by field; nothing, and it is a film. `hors`, if it is there, is false. */
function faults(r: Record<string, unknown>): string[] {
  return [
    said(r.title, 60) ? "" : "title", typeof r.sha256 === "string" && PRINT.test(r.sha256) ? "" : "sha256",
    whole(r.bytes, 1, 25_000_000) ? "" : "bytes", whole(r.seconds, 1, 120) ? "" : "seconds",
    whole(r.width, 720, 720) ? "" : "width", whole(r.height, 721, 2_560) ? "" : "height", realDay(r.day) ? "" : "day",
    Array.isArray(r.words) && r.words.length > 0 && r.words.length <= 60 && r.words.every((w) => said(w, 1_000)) ? "" : "words",
    r.hors === undefined || r.hors === false ? "" : "hors",
  ].filter(Boolean);
}

/**
 * A list, read. `rows`: its films, in its order, one print once. `off`: the prints it takes off (`"hors": true`), whatever
 * else their row says: a film that has become false goes even if its title was mistyped. `wrong`: what was left out, by its
 * place in the list, for the check. `unread`: why the whole list is left out.
 */
export function rowsOf(text: string): { rows: Row[]; off: string[]; wrong: string[]; unread: string } {
  const none = (unread: string) => ({ rows: [], off: [], wrong: [unread], unread });
  let list: unknown;
  if (/^\d+ bytes$/.test(text)) return none(`the list weighs ${text}, ${LIST_MAX} at most`);
  try { list = JSON.parse(text); } catch { return none("the list is not JSON"); }
  if (!Array.isArray(list)) return none("the list is not an array");
  const rows: Row[] = [], off: string[] = [], wrong: string[] = [];
  list.forEach((one: unknown, i) => {
    const row = typeof one === "object" && one !== null && !Array.isArray(one) ? (one as Record<string, unknown>) : null;
    if (row?.hors === true && typeof row.sha256 === "string" && PRINT.test(row.sha256)) { off.push(row.sha256); return; }
    const why = row ? faults(row) : ["no row"];
    if (why.length) { wrong.push(`row ${i + 1}: ${why.join(", ")}`); return; }
    const { title, sha256, bytes, seconds, width, height, day, words } = row as unknown as Row;
    if (rows.some((other) => other.sha256 === sha256)) wrong.push(`row ${i + 1}: this film is there twice`);
    else rows.push({ title, sha256, bytes, seconds, width, height, day, words: [...words] });
  });
  return { rows: rows.filter((row) => !off.includes(row.sha256)), off, wrong, unread: "" };
}
