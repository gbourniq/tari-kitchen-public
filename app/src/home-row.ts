// The row of recipes on the readers' home (design/decisions.md), in the place of the big picture:
// which recipes, from the published ones and the date in Paris alone, and how they are drawn. The sliding is the
// browser's (site-row.css); page/home-row.mjs, written into the page after the row, only holds the photos back until
// they are about to show, gives the words to the card that has settled, and moves a mouse's two arrows. Without it the
// row still slides and every card shows its words. Pure: no read, nothing stored.

import SCRIPT from "./page/home-row.mjs";
import { esc } from "./pages";
import { WORDS } from "./words";

/** The time on a large photo: one plain time as row-time.ts reads it, after the name, so it is read once and there. */
export const pill = (time: string | null): string => (time ? `<span class="pill">${esc(time)}</span>` : "");

/** How many besides the first. */
const DAILY = 5;
const PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** The date in Paris as a day's number: one more at each midnight there, summer time or not. */
export function parisDay(at: Date): number {
  const [year, month, day] = PARIS.format(at).split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!) / 86_400_000;
}

/** The five of a day: `older` (from the oldest) five a day, round and round. Five or fewer: all of them, as they are. */
export function ofTheDay<T>(older: T[], day: number): T[] {
  if (older.length <= DAILY) return older;
  return Array.from({ length: DAILY }, (_, k) => older[(day * DAILY + k) % older.length]!);
}

/** One card as readers.ts gives it: `head` and `title` are drawn already (escaped), `head` being the small line. */
export type Card = { slug: string; photo: { id: string; width: number; height: number }; head: string; latest: boolean; title: string; long: boolean; time: string | null };

const RUN = `<script>(function(){${SCRIPT.replace(/^export /gm, "")}\nstart();}());</script>`;

/** The row: a link a card, the first photo asked with the page, every other one only when it shows. */
export function homeRow(cards: Card[]): string {
  const arrow = (way: "prev" | "next") => `<button type="button" class="go ${way}" aria-label="${esc(WORDS[`fam.row.${way}`])}" hidden></button>`;
  const drawn = cards.map((c, i) => `<a class="carte${i ? "" : " on"}" href="/recette/${encodeURIComponent(c.slug)}">`
    + `<span class="ph pz"><img src="/photo/${c.photo.id}.jpg" alt="" width="${c.photo.width}" height="${c.photo.height}" draggable="false"${i ? ` loading="lazy" decoding="async"` : ""}></span>`
    + `<span class="cap"><span class="${c.latest ? "cvlatest" : "cvhead"}">${c.head}</span>`
    + `<span class="cvline"><span class="cvtitle${c.long ? " lg" : ""}">${c.title}</span></span></span>${pill(c.time)}</a>`).join("");
  return `<figure class="cover rangee"><div class="scene">${arrow("prev")}<div class="piste">${drawn}</div>${arrow("next")}</div></figure>${RUN}`;
}
