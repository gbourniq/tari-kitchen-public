// « Mes vidéos » (design/product.md): the films. Her page (videos-page.ts), the row of « Menu » (menu.ts,
// `withVideosRow`) and the address of a film (her.ts) all ask here, and nothing else decides: with none there is no row,
// no page and no address. They are the list below, and what a hand has put in the bucket without a release
// (`videos/liste.json`, each row held by videos-list.ts; the site never writes it). The film itself is a file of the
// bucket, `videos/<sha256>.mp4`, named by its own print; its picture stands beside the code, in ./pictures/, as the
// examples' do, or beside the film for one of the bucket's list. ALWAYS THE FILE BEFORE THE
// CODE: an entry comes here once its film is in the bucket (design/product.md). scripts/video-check.mjs prints the
// print, the weight, the length and the size to write; test/videos.test.ts holds every entry to the ruling.
//
//   import decouvrir from "./pictures/decouvrir.jpg";
//   { title: "Découvrir ton site et ton agent", sha256: "…", bytes: …, seconds: …, width: 720, height: …,
//     day: "2027-01-05", picture: decouvrir, words: ["…", "…"] },

import * as data from "./data";
import { STAND_IN, standInOf } from "./demo/videos";
import { within } from "./small";
import { LIST_MAX, rowsOf } from "./videos-list";

export type Film = {
  title: string;
  /** The file's own print, which is its name in the bucket and in its address. */
  sha256: string;
  /** Its weight. A file of another weight in the bucket is not this film, and is not served. */
  bytes: number;
  seconds: number; width: number; height: number;
  /** The day it goes live, « 2027-01-05 »: the newest is drawn first. */
  day: string;
  /** A JPEG of 100 kB at most; null for a film of the bucket's list, whose picture is there too, `videos/<sha256>.jpg`. */
  picture: ArrayBuffer | null;
  /** All its words, in the order they come, a paragraph each. */
  words: readonly string[];
};

/** EMPTY until the first film is made, seen by him and in both buckets. */
export const FILMS: readonly Film[] = [];

let made: readonly Film[] = [];
/** For the tests alone, as offer.ts's `offerForTests`: the list is empty in the code. And nothing kept of the bucket's. */
export const filmsForTests = (films: readonly Film[]): void => { made = films; kept = null; };

/** The films of the code, as this copy has them: no read. */
const written = (env: object): Film[] => [...FILMS, ...standInOf(env, STAND_IN), ...made];
/** Whether a film is there for the demo alone to try the player with: its row is one of the demo's marks (src/index.ts). */
export const toTry = (film: Film): boolean => film === STAND_IN;

type Read = { films: Film[]; off: string[] };
/** The bucket's list as this instance last read it, for five minutes; `by`: the bucket it is of. */
let kept: (Read & { by: unknown; until: number }) | null = null;
const KEPT = 300_000, AGAIN = 60_000, WAIT = 1_000;

/** The list and what the bucket holds, asked together: a row whose film is not there, at its own weight, is no film. */
async function read(env: Env): Promise<Read> {
  const [text, files] = await Promise.all([data.filmList(env, LIST_MAX), data.filmsHeld(env)]);
  if (text === null) return { films: [], off: [] };
  const { rows, off, wrong, unread } = rowsOf(text);
  if (wrong.length) console.error("videos", `the list: ${wrong.join("; ")}`);
  if (unread) await data.filmListUnread(env, unread).catch(fault);
  return { films: rows.filter((r) => files.get(r.sha256) === r.bytes).map((r) => ({ ...r, picture: null })), off };
}
const fault = (e: unknown): void => console.error("videos", e instanceof Error ? e.message : String(e));

/**
 * The bucket's list, one second at most: past it, or the bucket at fault, what this instance last read — a film taken off
 * does not come back for a slow minute — and else nothing, so the code's films alone; asked again a minute later.
 */
async function put(env: Env, anew: boolean): Promise<Read> {
  const now = Date.now(), last = kept?.by === env.FILES ? kept : null;
  if (last && !anew && now < last.until) return last;
  let films: Read = last ?? { films: [], off: [] }, until = now + AGAIN;
  try { films = await within(WAIT, read(env)); until = now + KEPT; } catch (e) { fault(e); }
  kept = { films: films.films, off: films.off, by: env.FILES, until };
  return kept;
}

/**
 * The films this copy shows, the newest first; of one day, the later written first. One print is one film, and the
 * bucket's row wins; a print it says is off is shown by neither list. It never throws, and never waits past a second:
 * src/index.ts asks beside the page's own reads, for her signed-in phone alone.
 */
export async function filmsOf(env: Env, anew = false): Promise<Film[]> {
  const { films, off } = await put(env, anew);
  return [...written(env).filter((f) => !films.some((b) => b.sha256 === f.sha256)), ...films].filter((f) => !off.includes(f.sha256))
    .reverse().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
/** The film of a print, or none. One this instance does not know is looked for once more: another may have shown it already. */
export const filmNamed = async (env: Env, sha256: string): Promise<Film | undefined> => {
  const named = (films: Film[]) => films.find((f) => f.sha256 === sha256);
  return named(await filmsOf(env)) ?? named(await filmsOf(env, true));
};
