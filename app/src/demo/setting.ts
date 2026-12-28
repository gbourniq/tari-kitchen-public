// The demo's one setting, read in ONE place (design/decisions.md): `DEMO`, exactly "oui" — a line of
// `env.test` in app/wrangler.jsonc and of no other block, so live never has it (test-node/shape.test.ts). This file
// imports nothing, so that the few places that must know — the router's marks (./index.ts), the bot's transport and
// the wish loop's claim — can ask without bringing anything else in.

/**
 * Whether this copy is the demo: the setting, AND the test copy's own name (`TARI_ENV`) — so a variable or a secret
 * named DEMO put on live by mistake changes nothing there. Read without a declared type: the setting is a line of one
 * block of the configuration, so the generated types name it only where that block is the one they are made from.
 */
export const isDemo = (env: object): boolean => {
  const { DEMO: setting, TARI_ENV: copy } = env as { DEMO?: unknown; TARI_ENV?: unknown };
  return setting === "oui" && copy === "test";
};
