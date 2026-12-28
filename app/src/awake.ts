// « Garder l'écran allumé » on a recipe's page (design/decisions.md): the address of
// its one script, page/awake.mjs, which makes the switch, and the one tag a page with steps carries. Its words are
// words.ts's, handed to the script on the tag. This file imports nothing of the site's data.

import SCRIPT from "./page/awake.mjs";
import { esc } from "./pages";
import { WORDS } from "./words";

export const AWAKE_PATH = `/awake-${[...SCRIPT].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.js`;
export const AWAKE_TAG = `<script src="${AWAKE_PATH}" data-hour="${esc(WORDS["fam.awake.hour"])}" data-no="${esc(WORDS["fam.awake.no"])}" data-word="${esc(WORDS["fam.awake"])}" defer></script>`;
export const awakeScript = (): Response =>
  new Response(SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });
