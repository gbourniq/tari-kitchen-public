// « Mes souvenirs », her page (design/decisions.md, points 3 and 5), in the frame of « Mes souhaits », and
// what the cards in her chat say of her memories. Both are for her, signed in, alone: her.ts asks for them under her
// session and answers `no-store`, and nothing here may be asked for by the site's pages, a preview or the runner. No
// script but « Menu »'s and the touch's.

import { AS_BUILT, dressed, groundOf, variantStyle } from "./dress";
import { STYLE_NAME, herBar, siteName } from "./her-page";
import { HEAD_MARK } from "./install";
import type { Drawn } from "./look/settings";
import type { Memory, MemoryText } from "./memories";
import { exposes, type OnHerSite, type Page } from "./memory-held";
import { menuPanel } from "./menu";
import { esc } from "./pages";
import type { Card } from "./recipes";
import { firstDay, tie } from "./tie";
import { TOUCH_TAG } from "./touch";
import { WORDS } from "./words";

/**
 * The cards of her thread, with what each says of her memories: how many its dish has, on the recipe's card whole; and
 * `exposes`, where its button would put on her site a memory the site does not show now (memory-held.ts). `pages`: her
 * site as it is. Read in the thread's one batch: a fault there is the thread's, never a card without its line.
 */
export function withMemories<C extends Card>(cards: C[], counts: Map<string, number>, texts: readonly MemoryText[], pages: readonly Page[]): (C & { memories?: number; exposes?: true })[] {
  return cards.map((c) => {
    const memories = c.kind === "recette" && ["draft", "pending", "published"].includes(c.line) ? counts.get(c.recipe) : undefined;
    const line = c.state === "ouverte" && c.kind !== "retrait" && exposes(c, texts, pages);
    return { ...c, ...(memories ? { memories } : {}), ...(line ? { exposes: true as const } : {}) };
  });
}

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const dayAndYear = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const yearOf = (at: Date) => at.toLocaleDateString("fr-FR", { year: "numeric", timeZone: "Europe/Paris" });
const own = (id: keyof typeof WORDS) => esc(tie(WORDS[id]));

/** In the order given, the last one told first: its recipes are then the one last added to first. */
function byRecipe(some: Memory[]): Memory[][] {
  const groups = new Map<string, Memory[]>();
  for (const m of some) groups.set(m.recipe_id, [...(groups.get(m.recipe_id) ?? []), m]);
  return [...groups.values()];
}

/**
 * The page: one line that says who does not see it, a heading a recipe, each memory whole under it with its day and its
 * words to touch, those she took out folded at the foot under their own recipe's name, then how to add one. `open`: the
 * memory she has just touched, « Retirés » drawn open when it is there. `onSite`: « Aussi sur ton site », of every published recipe (memory-held.ts). Every word of hers is escaped.
 */
export function memoriesPage(memories: Memory[], onSite: OnHerSite, look: Drawn & { css?: string | null } = AS_BUILT, waiting = 0, open: string | null = null): string {
  const year = yearOf(new Date());
  const item = (m: Memory) => {
    const at = new Date(m.told_at), [to, words] = m.out ? (["reprendre", "memories.back"] as const) : (["retirer", "memories.drop"] as const);
    return `<li id="s-${esc(m.id)}"><p class="w-said">${esc(m.text)}</p>`
      + `<p class="w-day">${esc(firstDay((yearOf(at) === year ? day : dayAndYear).format(at)))}${onSite(m, m.recipe_id).length ? ` · ${own("memories.public")}` : ""}</p>`
      + `<form class="w-form" method="post" action="souvenirs/${esc(m.id)}/${to}"><button type="submit" class="w-act">${own(words)}</button></form></li>`;
  };
  const list = (some: Memory[]) => `<ul class="w-list">${some.map(item).join("")}</ul>`;
  const name = (some: Memory[], tag: "h2" | "h3") => (some[0]!.title ? `<${tag}>${esc(some[0]!.title)}</${tag}>` : "");
  const kept = memories.filter((m) => !m.out), out = memories.filter((m) => m.out);
  const groups = byRecipe(kept).map((some) => `<section class="w-group" id="r-${esc(some[0]!.recipe_id)}">${name(some, "h2")}${list(some)}</section>`).join("");
  const old = out.length ? `<details class="w-group w-old"${out.some((m) => m.id === open) ? " open" : ""}><summary><h2>`
    + `${esc(WORDS["memories.old"].replace(" ({n})", ` (${out.length})`))}</h2></summary>${byRecipe(out).map((some) => name(some, "h3") + list(some)).join("")}</details>` : "";
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="theme-color" content="${groundOf(look)}"><meta name="robots" content="noindex, nofollow">`
    + `<title>${own("memories.title")}</title>${HEAD_MARK}${TOUCH_TAG}<link rel="stylesheet" href="page/${STYLE_NAME}">${variantStyle(look)}</head>`
    + `<body class="${dressed("elle", look)} souhaits souvenirs"><div class="shell">`
    + herBar(own("memories.title"), waiting)
    + `<main class="wishes"><p class="m-lead">${own("memories.lead")}</p>`
    + (kept.length ? groups : `<p class="w-empty">${own("memories.empty")}</p>`) + old + (kept.length ? `<p class="m-how">${own("memories.how")}</p>` : "")
    + `</main></div>${menuPanel(siteName(look), null, "memories", waiting)}</body></html>`;
}
