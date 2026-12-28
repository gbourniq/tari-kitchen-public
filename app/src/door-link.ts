// When the day's tries are spent (design/decisions.md): he is told, once a Paris day, with a button that
// makes a link for her; and the same link asked for under his key. A link lets her type her code on a
// day when the door is closed: 24 hours, five tries, and ten minutes once it has opened. Alone it opens nothing.
//   · WHO MAY MAKE ONE: his Telegram account, through the site's own secret (wishes.ts checks both before anything here),
//     by a button used once within 24 hours; or his key. Nobody else, and no address says otherwise than « not found ».
//   · THE LINK ITSELF goes to him and nowhere else: its SHA-256 is kept in `passe`, and the event says who made one,
//     never which. No log holds it.
//   · TELLING HIM stands apart from him.ts's hour over all causes: one try every five minutes until Telegram says yes,
//     every hour after three refusals in a row, and only while the site's ceiling is truly reached, since a right code gives its try back.

import { DAY_SPENT, dayIsSpent } from "./door-count";
import { newId, sha256Hex, toHex } from "./ids";
import { json } from "./pages";
import * as telegram from "./telegram";
import { dayOf } from "./visitor";
import { isHisKey } from "./wishes";

const HOURS_24 = 24 * 3_600_000;
/** Between two tries at telling him; after three failures in a row, the longer one, as him.ts's `tellProblems` does. */
const EVERY_MS = 5 * 60_000, DOWN_MS = 60 * 60_000, DOWN_AFTER = 3;
const COULD_NOT = "The link could not be sent to you. Ask Claude for one.";

/** A new link: 32 random bytes, and the end of its 24 hours. */
function newLink(origin: string, now: Date) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  return { token, address: `${origin}/porte?passe=${token}`, until: new Date(now.getTime() + HOURS_24).toISOString() };
}

/** What he reads with it, as he can send it on. */
const linkText = (address: string) => `<b>A link for her door</b>\n${telegram.esc(address)}\nSend it to her. It works for 24 hours and five tries, ten minutes once it has opened, and still asks for her code: alone, it opens nothing.`;

/** « Too many wrong codes today »; « live » is said by live alone, by its own name. */
const dayText = (env: Env) => `<b>Chef Tari (${env.TARI_ENV === "live" ? "live" : "demo"}): too many wrong codes today. The door is closed until midnight, Paris time, to any new place</b>\nWhere she has opened her kitchen in the last 30 days, it may still open. Phones already signed in are not affected. If she calls you, tap the button, or ask Claude for a link for her.`;

/** One message at most, for today in Paris; asked behind every answer of the door and of her section (index.ts). */
export async function tellDoor(env: Env, now = new Date()): Promise<"sent" | "failed" | "nothing"> {
  const bot = env.TELL_HIM === "oui" || env.TELL_HIM === "problème" ? telegram.botOf(env) : null;
  if (!bot) return "nothing";
  const day = dayOf(now), at = now.toISOString(), ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const owed = await env.DB.prepare(`SELECT 1 FROM event a WHERE a.kind = 'alerte' AND a.at >= ?2 AND json_extract(a.data, '$.cause') = '${DAY_SPENT}' AND json_extract(a.data, '$.day') = ?1
    AND NOT EXISTS (SELECT 1 FROM event d WHERE d.kind = 'porte dite' AND json_extract(d.data, '$.day') = ?1)`).bind(day, ago(26 * 3_600_000)).first();
  if (!owed || !(await dayIsSpent(env, now))) return "nothing";
  const { failed } = (await env.DB.prepare("SELECT count(*) AS failed FROM event f WHERE f.kind = 'porte échouée' AND f.id > (SELECT coalesce(max(d.id), 0) FROM event d WHERE d.kind = 'porte dite')").first<{ failed: number }>())!;
  const note = (kind: string, data: object) => env.DB.prepare("INSERT INTO event (kind, data, at) VALUES (?, ?, ?)").bind(kind, JSON.stringify(data), at).run();
  // The one write that lets a message go: another request's clock may be a moment ahead, never an hour.
  const may = await env.DB.prepare(`INSERT INTO event (kind, data, at) SELECT 'porte envoi', '{}', ?1
    WHERE NOT EXISTS (SELECT 1 FROM event e WHERE e.kind = 'porte envoi' AND e.at > ?2 AND e.at < ?3)`).bind(at, ago(failed >= DOWN_AFTER ? DOWN_MS : EVERY_MS), ago(-3_600_000)).run();
  if (may.meta.changes !== 1) return "nothing";
  const token = newId();
  await env.DB.prepare("INSERT INTO approval (id, token_sha256, kind, expires_at) VALUES (?, ?, 'porte', ?)").bind(newId(), await sha256Hex(token), new Date(now.getTime() + HOURS_24).toISOString()).run();
  const sent = await telegram.sendText(bot, dayText(env), [{ text: "Make a link for her", data: `porte:${token}` }], false);
  await note(sent.ok ? "porte dite" : "porte échouée", sent.ok ? { day } : { why: sent.why });
  return sent.ok ? "sent" : "failed";
}

/** One
 * statement uses the button, and the link is written by that press alone: two at once make one. What he is answered;
 * null when the button can do nothing.
 */
export async function pressedForLink(env: Env, origin: string, tokenSha: string, now = new Date()): Promise<string | null> {
  const bot = telegram.botOf(env);
  if (!bot) return null;
  const tap = newId(), at = now.toISOString(), link = newLink(origin, now);
  const [used] = await env.DB.batch([
    env.DB.prepare("UPDATE approval SET used_at = ?2, used_as = 'porte', used_tap = ?3 WHERE token_sha256 = ?1 AND kind = 'porte' AND used_at IS NULL AND expires_at > ?2").bind(tokenSha, at, tap),
    env.DB.prepare("INSERT INTO passe (sha256, until, at) SELECT ?3, ?4, ?5 FROM approval a WHERE a.token_sha256 = ?1 AND a.used_tap = ?2").bind(tokenSha, tap, await sha256Hex(link.token), link.until, at),
    env.DB.prepare("INSERT INTO event (kind, who, data, at) SELECT 'porte ouverte', 'lui', json_object('by', 'bouton', 'approval', a.id), ?3 FROM approval a WHERE a.token_sha256 = ?1 AND a.used_tap = ?2").bind(tokenSha, tap, at),
  ]);
  if (used?.meta.changes !== 1) return null;
  return (await telegram.sendText(bot, linkText(link.address), [], false)).ok ? "Done: the link is in this chat." : COULD_NOT;
}

/** `POST /o/<his key>/porte`: the same link, for the command that prints it. `rest` is what follows /o/. */
export async function doorRoute(request: Request, env: Env, rest: string[]): Promise<Response> {
  const [key = ""] = rest;
  if (rest.length !== 2 || request.method !== "POST" || !(await isHisKey(env, key))) return gone();
  const now = new Date(), link = newLink(new URL(request.url).origin, now);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO passe (sha256, until, at) VALUES (?, ?, ?)").bind(await sha256Hex(link.token), link.until, now.toISOString()),
    env.DB.prepare("INSERT INTO event (kind, who, data, at) VALUES ('porte ouverte', 'lui', ?, ?)").bind(JSON.stringify({ by: "commande" }), now.toISOString()),
  ]);
  return json({ link: link.address, until: link.until });
}
const gone = () => json({ error: "not_found" }, 404);
