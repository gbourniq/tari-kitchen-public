// The Worker's files as its bundler reads them, for a test run by Node alone: a file named without « .ts » is found, a
// stylesheet is its text and a .json file its value (wrangler.jsonc, `rules`); what a package holds is left to Node. Imported before the file under test,
// which is then imported through a name, so that the scripts' type-check does not follow the Worker's imports.

import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const packaged = (url) => /\/node_modules\//.test(url ?? "");
registerHooks({
  resolve: (name, context, next) => next(/^\.\.?\/[\w/-]+$/.test(name) && !packaged(context.parentURL) ? `${name}.ts` : name, context),
  load: (url, context, next) => {
    if (!/\.(css|json)$/.test(url) || packaged(url)) return next(url, context);
    const text = readFileSync(new URL(url), "utf8");
    return { format: "module", shortCircuit: true, source: `export default ${url.endsWith(".css") ? JSON.stringify(text) : text};` };
  },
});
