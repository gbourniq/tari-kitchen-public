// The skeleton's plain pages (design/decisions.md): placeholders she never sees, replaced by the look
// he picks — so plain, readable at 18 px, and no French of their own: every word is design/conversation.md §7's.
// Every page asks search engines to stay out (§3, §4, « Search engines »).

import { WORDS } from "./words";

const CSS = [
  "body{font:18px/1.5 system-ui,-apple-system,sans-serif;margin:0;padding:12px;color:#111;background:#fff}",
  "h1{font-size:1.3em;margin:0 0 12px}",
  "ol{list-style:none;margin:0;padding:0}",
  "li{margin:8px 0;padding:8px 10px;border:1px solid #ccc;border-radius:8px;max-width:85%}",
  "li.elle{margin-left:auto;background:#eef}",
  "li img{display:block;max-width:100%;height:auto;margin-bottom:6px}",
  "form{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;position:sticky;bottom:0;background:#fff;padding:8px 0}",
  "#note{flex:0 0 100%;margin:0}",
  "textarea{flex:1;font:inherit;min-height:2.6em}",
  "button,label{font:inherit;padding:6px 10px;border:1px solid #333;border-radius:8px;background:#fff;color:#111}",
  "label input{position:absolute;width:1px;height:1px;opacity:0}",
].join("");

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function page(title: string, body: string, head = ""): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
    + `<meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title><!--icons-->${head}<style>${CSS}</style></head>`
    + `<body>${body}</body></html>`;
}

export function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
}

export function json(value: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
}

/** Anything not found: the way back to the home (`fam.back`), status 404. */
export function notFound(status = 404): Response {
  return html(page(WORDS["fam.title"], `<main><p><a href="/">${esc(WORDS["fam.back"])}</a></p></main>`), status);
}
