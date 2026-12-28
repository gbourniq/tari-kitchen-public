// The five settings (design/decisions.md): what she may change of her site's look by asking —
// colour theme, the site's title, the cover photo, text size, card style — their values, and the check the engine
// makes of one setting and its value. Pure: no database, no network. The names of the themes, sizes and card styles
// are code names of this file alone, the first of each the look as built: the design counts them (four, three, two)
// and does not name them — the stylesheet that draws them takes these names, or this list takes the stylesheet's.

import type Anthropic from "@anthropic-ai/sdk";

export const THEMES = ["creme", "gris", "sauge", "brique"] as const;
export const TEXT_SIZES = ["normal", "grand", "tres-grand"] as const;
export const CARD_STYLES = ["ligne", "photo"] as const;
/** The site's title: forty characters at most (v2.29 (a)), plain text (design/decisions.md, v2.35). */
export const MAX_TITLE = 40;

export const SETTINGS = ["theme", "title", "cover", "text_size", "card_style"] as const;
export type Setting = (typeof SETTINGS)[number];
/** The `look` column each setting writes; a cover is named by its recipe, never by a photo's id (design/decisions.md, v2.35). */
export const COLUMN: Record<Setting, string> = {
  theme: "theme", title: "title", cover: "cover_recipe_id", text_size: "text_size", card_style: "card_style",
};

const LISTS: Partial<Record<Setting, readonly string[]>> = { theme: THEMES, text_size: TEXT_SIZES, card_style: CARD_STYLES };
const ID = /^[0-9a-f]{32}$/;

export type Checked = { setting: Setting; value: string } | { refused: string };

/**
 * One setting and its value, as the model sent them: the pair to write, or why it is refused. A cover's value is
 * checked here for its shape only — that it is a published recipe of hers with a photo is the database's to say
 * (propose.ts). A title is trimmed, counted in characters as she reads them, and holds no markup and no line break:
 * it is drawn on a public page, escaped there all the same.
 */
export function checkSetting(setting: unknown, value: unknown): Checked {
  if (typeof setting !== "string" || !(SETTINGS as readonly string[]).includes(setting)) return { refused: `setting: one of ${SETTINGS.join(", ")}` };
  if (typeof value !== "string") return { refused: "value: a text" };
  const s = setting as Setting;
  const list = LISTS[s];
  if (list) return list.includes(value) ? { setting: s, value } : { refused: `${s}: one of ${list.join(", ")}` };
  if (s === "cover") return ID.test(value) ? { setting: s, value } : { refused: "cover: the id of a published recipe of hers, from her recipe list" };
  const title = value.trim().replace(/ {2,}/g, " ");
  if (!title) return { refused: "title: the site's title, in her words" };
  if ([...title].length > MAX_TITLE) return { refused: `title: ${MAX_TITLE} characters at most` };
  if (/[<>\p{Cc}\p{Zl}\p{Zp}]/u.test(title)) return { refused: "title: plain text only, on one line" };
  return { setting: s, value: title };
}

/** The settings a proposal gives; one left out keeps the kept look's value. */
export type Given = Partial<Record<Setting, string>>;

/** « As it is »: the value of a choice that leaves the kept look's; for her title and the cover, the empty string. */
export const UNCHANGED = "inchange";
/** The cover's value that takes the photo away. A look row holds it as the empty string, which no page draws. */
export const NO_COVER = "aucune";
/** The cover's value that brings back the row of recipes. A look row holds that very word, which `drawn` reads as no choice of hers. */
export const ROW_BACK = "rangee";
/** The tool's names for two settings: `size` and `cards`. */
const TOOL_NAME: Record<string, Setting> = { size: "text_size", cards: "card_style" };

/**
 * The tool's input: all five settings at once — the settings given, checked, or why the whole
 * call is refused. A choice left at « inchange », her title or the cover left empty, and anything null or absent,
 * keep the kept look's value. One wrong value refuses all of it, and a call that changes nothing is refused.
 */
export function checkLook(input: Record<string, unknown>): { given: Given } | { refused: string } {
  const given: Given = {};
  const asked: Partial<Record<Setting, unknown>> = {};
  for (const [key, value] of Object.entries(input)) {
    const setting = TOOL_NAME[key] ?? key;
    if (!(SETTINGS as readonly string[]).includes(setting)) return { refused: `${key}: not a setting — one of theme, title, cover, size, cards` };
    asked[setting as Setting] = value;
  }
  for (const s of SETTINGS) {
    const value = asked[s];
    if (value === null || value === undefined) continue;
    if (LISTS[s] ? value === UNCHANGED : value === "") continue;
    if (s === "cover" && value === NO_COVER) { given.cover = ""; continue; }
    if (s === "cover" && value === ROW_BACK) { given.cover = ROW_BACK; continue; }
    const checked = checkSetting(s, value);
    if ("refused" in checked) return checked;
    given[s] = checked.value;
  }
  return Object.keys(given).length ? { given } : { refused: "nothing to show: change at least one setting" };
}

/** What her card needs: the look to draw her own site with (`?apercu=<look>`), and what was asked. */
export type LookCard = { look: string; given: Given; preview: string };

/** A look's values as a row holds them; null is the look as built. */
export type LookRow = {
  id: string; theme: string | null; title: string | null; cover_recipe_id: string | null; text_size: string | null;
  card_style: string | null; variant: string | null; home: string | null; proposed_by: string; wish_id: string | null; at: string;
};

/** What a page draws: every setting with a value this code knows; a title or a cover left null is the page's own. */
export type Drawn = { theme: string; title: string | null; coverRecipeId: string | null; textSize: string; cardStyle: string; variant: string | null };

/**
 * A look as a page draws it — null, the look as built. A value this code does not hold (a row from another commit,
 * a title too long) falls back to the look as built: a page is never drawn from an unchecked value.
 */
export function drawn(look: LookRow | null): Drawn {
  const among = (list: readonly string[], v: string | null | undefined) => (v && list.includes(v) ? v : list[0]!);
  const title = look?.title ? checkSetting("title", look.title) : null;
  return {
    theme: among(THEMES, look?.theme), textSize: among(TEXT_SIZES, look?.text_size), cardStyle: among(CARD_STYLES, look?.card_style),
    title: title && "value" in title ? title.value : null,
    coverRecipeId: look?.cover_recipe_id && ID.test(look.cover_recipe_id) ? look.cover_recipe_id : null,
    variant: look?.variant ?? null,
  };
}

const choice = (list: readonly string[], description: string) => ({ type: "string", enum: [...list, UNCHANGED], description }) as const;

/**
 * The sixth tool's schema, strict as the five others are (src/prompt.ts): the five settings at once, each required
 * and NONE of a type that may be null — a request's strict tools may carry 16 parameters of a union type
 * in all, and the five other tools spend 14. Each setting has a value that means « as it is ».
 */
export const PROPOSE_LOOK: Anthropic.Tool = {
  name: "propose_look",
  description: "She wants her site to look different in one or several of five ways: its colours, its title, the photo at the top of the home, the size of its text, how the recipes sit on the home. Give what she asked and leave the rest as it is. Shows her a card with her own site drawn with the change; nothing changes on her site before her tap.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      theme: choice(THEMES, `The colours: ${THEMES[0]} is the site as built; ${UNCHANGED} leaves them as they are.`),
      title: { type: "string", description: `The site's title, in her words: ${MAX_TITLE} characters at most, plain text. An empty string leaves it as it is.` },
      cover: { type: "string", description: `The id of a published recipe from her recipe list: its first photo of the dish goes at the top of the home, alone. ${ROW_BACK} puts back the row of several recipes, as when she has chosen nothing: for « enlève cette photo » when one recipe stands there by her choice, « remets comme avant » said of that photo, « je veux voir plusieurs recettes en haut ». ${NO_COVER} only when she wants no photo at all at the top. An empty string leaves it as it is.` },
      size: choice(TEXT_SIZES, `The size of the text: ${TEXT_SIZES[0]} is the site as built; ${UNCHANGED} leaves it as it is.`),
      cards: choice(CARD_STYLES, `How the recipes sit on the home: ${CARD_STYLES[0]} is a row with its photo at the left, as built; ${CARD_STYLES[1]} is a tile with its photo on top; ${UNCHANGED} leaves it as it is.`),
    },
    required: ["theme", "title", "cover", "size", "cards"], additionalProperties: false,
  },
};
