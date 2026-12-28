// « Quoi de neuf ? » (design/decisions.md): which lines there are, and whether this phone has been served
// them. The lines are NEWS (agent-words.ts), written with a release, and the films' own, one a day, for those the
// bucket's list brought with none. Read means served: one event, `nouveautés lues`, with the prints of the lines shown,
// written only when one of them was unread. By phone (the sign-in), not for the whole site.

import { NEWS, type News } from "./agent-words";
import * as data from "./data";
import { sha256Hex } from "./ids";
import type { Film } from "./videos";
import { filmAnchor } from "./videos-page";
import { WORDS } from "./words";

/** At most, the films' lines included. */
export const MOST = 10;
/** A film of this day, or before it, writes no line: a hand-written one tells of them, with no number. */
export const FILMS_AFTER = "2026-12-27";
const COUNT = ["zéro", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"];

/** A line as the page draws it. `of`: what its print is made from — a written line's day, kind and words; the films' line's, one a film. */
export type Line = { day: string; kind: News["kind"]; words: string; see?: { href: string; heard: string }; of: string[] };

/** The films' lines: only those of the bucket's list (no picture in the code), each day's in one. */
function filmLines(films: readonly Film[]): Line[] {
  const days = new Map<string, Film[]>();
  for (const f of films) if (f.picture === null && f.day > FILMS_AFTER) days.set(f.day, [...(days.get(f.day) ?? []), f]);
  return [...days].map(([day, of]) => {
    const one = of.length === 1 ? of[0]! : null;
    const n = COUNT[of.length] ?? String(of.length);
    return {
      day, kind: "nouveau",
      words: one ? WORDS["videos.new"].replace("{titre}", () => one.title) : WORDS["videos.news"].replace("{Quatre}", n.charAt(0).toUpperCase() + n.slice(1)),
      see: one ? { href: `videos#${filmAnchor(one)}`, heard: one.title } : { href: "videos", heard: WORDS["videos.title"] },
      of: of.map((f) => `film ${f.sha256}`),
    };
  });
}

/**
 * Every line there is to show, the newest day first; of one day the written ones first, then the films'. `films`: what
 * this copy shows (videos.ts, `filmsOf`). With no film there is no « Mes vidéos », so nothing for « Voir » to open.
 */
export function newsLines(films: readonly Film[], news: readonly News[] = NEWS): Line[] {
  const written = news.map((n): Line => ({
    day: n.day, kind: n.kind, words: n.words, of: [`${n.day}\n${n.kind}\n${n.words}`],
    ...(n.see === "videos" && films.length ? { see: { href: "videos", heard: WORDS["videos.title"] } } : {}),
  }));
  return [...written, ...filmLines(films)].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)).slice(0, MOST);
}

const printsOf = (lines: readonly Line[]) => Promise.all(lines.flatMap((l) => l.of).map(async (of) => (await sha256Hex(of)).slice(0, 16)));

/** Whether a line shown is not among those this phone was last served (`seen`: data.ts, `newsSeen`). */
export async function unread(seen: readonly string[], lines: readonly Line[]): Promise<boolean> {
  return (await printsOf(lines)).some((p) => !seen.includes(p));
}

/** The page is served to that phone: said once. It never throws: the page is served all the same, and the dot stays. */
export async function served(env: Env, session: string, lines: readonly Line[]): Promise<void> {
  try {
    if (!(await unread(await data.newsSeenIn(env, session), lines))) return;
    await data.addEvent(env, "nouveautés lues", { prints: await printsOf(lines) }, "elle", null, null, session);
  } catch (e) {
    console.error("nouveautés", e instanceof Error ? e.message : String(e));
  }
}
