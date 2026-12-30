// Why a turn ended badly, in the two groups design/architecture.md §6's table treats apart — one source for the model
// client (which names a failure), the data module (which decides who may be answered again) and her page's button.

/** A passing failure: `err.chat` with « Réessayer »; only her tap sends her messages again. */
// ((5)) Two of the loop's own: an output the provider could not hold to a tool's schema, discarded
// whole; and a save refused twice for what it would drop of hers — nothing was written wrong, a second try often goes through.
/** And a turn stopped at its sixth answer: three corrections in one message take more. The second try is told
 * what the first one saved, and goes on from there. A name of its own: a turn that ended as « six appels » before this
 * rule, or a second time with nothing done, keeps that name, is no passing failure, and never brings its message back.
 */
export const SIX_KEPT = "six appels, message gardé";
export const PASSING_KINDS = ["overloaded", "server_error", "rate_limit", "timeout", "network", "error", "cut", "turn object", "schema_enforcement_failed", "sauvegarde refusée", SIX_KEPT] as const;
/** A cap, a limit, a missing or refused key: her kept message is answered first once the chat works again (§6). */
export const LIMIT_KINDS = ["plafond du jour", "workspace_limit", "tier_cap", "credit_out", "clé absente", "auth"] as const;

export const isPassing = (kind: string) => (PASSING_KINDS as readonly string[]).includes(kind);
export const sqlList = (kinds: readonly string[]) => kinds.map((k) => `'${k}'`).join(", ");

/** A placeholder is never her recipe's words: a text that, trimmed and with any wrapping braces, brackets,
 * angle marks or quotes taken off, is one of these four words (any case) — or is nothing but such wrapping. The list is
 * short on purpose: a French recipe has no use for these four, and a longer one would one day refuse a word of hers —
 * « nan » was the fifth and did: it is how a French dictionary spells naan, so it is hers.
 * A text that merely holds one of them inside a longer phrase is hers. A plain empty text is not judged here: it is
 * how a field is cleared, and a title that is empty is refused where titles are.
 */
const PLACEHOLDERS = new Set(["null", "undefined", "none", "n/a"]);
export function isPlaceholder(text: string): boolean {
  const given = text.trim();
  if (given === "") return false;
  let bare = given;
  for (let before = ""; before !== bare;) { before = bare; bare = bare.replace(/^[{}[\]<>"'`«»“”‘’\s]+|[{}[\]<>"'`«»“”‘’\s]+$/g, ""); }
  return bare === "" || PLACEHOLDERS.has(bare.toLowerCase());
}

