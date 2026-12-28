// @cloudflare/vitest-plugin on local D1, R2 and Durable Object simulations,
// the migrations applied before each file (test/setup.ts), every outbound fetch refused, the model a strict stub.
// No binding is remote (`remoteBindings: false`), and scripts/gate.sh runs this with no login to inherit. The key and
// the door's code below are made up: they only let the turn object run against the stub and the door be tried.

import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { readRouters } from "./test-node/router.ts";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      remoteBindings: false,
      miniflare: {
        // The tests' own empty database and bucket: where test/export.test.ts replays a made-up export, so a call is
        // rebuilt « from the backup alone » (§17). Local simulations, like every binding here.
        d1Databases: { BACKUP_DB: "made-up-backup-db" },
        r2Buckets: { BACKUP_FILES: "made-up-backup-files" },
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")),
          // What the router answers, read from its text by TypeScript's parser (test-node/router.ts): test/memories-leak.test.ts.
          ROUTER: await readRouters(import.meta.dirname),
          ANTHROPIC_API_KEY: "made-up-key-for-the-stub",
          DEPLOY_COMMIT: "0000000000000000000000000000000000000000",
          // The tests' own door code: six made-up digits, built here so that no file holds a code beside its name.
          HER_CODE: String(7 * 58_771),
          // Live's own dated settings (wrangler.jsonc's top block) are not the tests': no message to him, and the
          // ordinary limit whatever the day the tests run on. The tests of both name their settings themselves.
          TELL_HIM: "", DAILY_CAP_RAISED_FROM: "", DAILY_CAP_RAISED_TO: "",
          // Room for a whole file's made-up turns in one day; the tests of the limit read its amount here.
          DAILY_CAP_MICRO: 10_000_000,
        },
      },
    })),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
  },
});
