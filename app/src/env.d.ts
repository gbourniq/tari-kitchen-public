// What app/wrangler.jsonc does not name, beside the types `wrangler types` writes (scripts/gate.sh): the commit, set by
// deploy.sh with --var (design/architecture.md §14); the model's loopback address, given to `wrangler dev` by the
// browser tests alone (§17). The key is named there, in `secrets.required` (§2), so its type is the generated one, a
// string; a second, optional one here would clash with it. A version older than the key's put still runs without it,
// so the code still treats it as possibly absent (§3, §4, « A Worker with no key »); test/helpers.ts's noKey() makes one.

interface TariUnnamed {
  DEPLOY_COMMIT?: string;
  MODEL_BASE_URL?: string;
  /** Set by the browser tests' local server alone (e2e/serve.mjs): her cookie is then sent without `Secure` (door.ts). */
  LOCAL_PLAIN_HTTP?: string;
  /** Set beside it, by the same server: whether her pages wear the living dress there, "oui" or "non" (comptoir.ts). */
  LOCAL_CHAT_LIVING?: string;
  /** Her code, a secret of the Worker (§3, §4, « The code »). It joins `secrets.required` once he has put it on both
   * Workers; until then a version without it answers `door.closed`. */
  HER_CODE?: string;
  /** The bot's four secrets, never in `secrets.required`: without them there is no bot (telegram.ts). */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_WEBHOOK_PATH?: string;
  TELEGRAM_OWNER_ID?: string;
  /** "oui", set by him alone; absent, so off
   * (wishes.ts, « The named setting »). */
  WISH_TAP_IS_GO?: string;
  /** "oui" shows the link to how her site is built on her agent's page (agent-page.ts); put on a copy by hand, as a
   * secret, and named in no configuration file: absent, so off. */
  PUBLIC_SOURCE?: string;
}
// Not named here, because the configuration's `env.test` names them and the generated types hold them from there: the
// raised daily limit and its two days (cap.ts — each copy's own since design/decisions.md, v2.91 (4)), and `TELL_HIM`, what he is told
// from each copy (him.ts). And the demo's two settings,
// `DEMO` and `BOT_CALLS`, are read where they are used without a declared type (demo/index.ts, telegram.ts): they are
// lines of `env.test` only once the demo is switched on, and the code must compile before and after.

interface Env extends TariUnnamed {}

declare namespace Cloudflare {
  interface Env extends TariUnnamed {}
}
