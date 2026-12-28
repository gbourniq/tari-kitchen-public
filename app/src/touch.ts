// Every touch is seen, and a wait has one sign (design/decisions.md): the one script, page/touch.mjs, and
// its styles, touch.css, used by the readers' pages (readers.ts) and by her kitchen's (her-page.ts). The script is one
// file of the site under an address that changes when it does, kept for good by a browser, so a page of either finds it
// already there after the other. This file imports nothing of the site's data.

import SCRIPT from "./page/touch.mjs";
export { default as TOUCH_CSS } from "./touch.css";

export const TOUCH_PATH = `/touch-${[...SCRIPT].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(16)}.js`;
/** The one tag, in a page's head: deferred, it holds nothing back; and no element is added to the body, where the demo's foot counts its neighbours. */
export const TOUCH_TAG = `<script src="${TOUCH_PATH}" defer></script>`;
export const touchScript = (): Response =>
  new Response(SCRIPT, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" } });
