// Whether this copy may wear the living dress: alone here, so that readers.ts asks it without loading her chat's dress (comptoir.ts).

/** HER PAGES WEAR THIS DRESS, live as on the demo (as `SITE_HOME`, living.ts): `false` here gives back the pages of before, to the byte. The look's home must be the living one. */
export const CHAT_LIVING = true as boolean;

/**
 * What the tests alone say, on their local server: « oui » wears it whatever the home (their site is in the home before),
 * « non » never does. It counts only beside `LOCAL_PLAIN_HTTP`, and no copy's configuration may name either
 * (test-node/shape.test.ts).
 */
export const told = (env: Env) => (env.LOCAL_PLAIN_HTTP ? env.LOCAL_CHAT_LIVING : undefined);
/** Whether this copy may wear it. */
export const wearable = (env: Env): boolean => (told(env) === "oui" || told(env) === "non" ? told(env) === "oui" : CHAT_LIVING);
