// The tests' own binding (vitest.config.ts): the migrations, read from app/migrations/, applied by test/setup.ts.

declare namespace Cloudflare {
  interface Env {
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    /** An empty database and bucket of the tests' own, where a made-up export is replayed (test/export.test.ts). */
    BACKUP_DB: D1Database;
    BACKUP_FILES: R2Bucket;
    /** What the router and her section answer, read from their text in Node (test-node/router.ts, whose types these are). */
    ROUTER: Record<"fetch" | "route" | "herSection" | "herRoute" | "runnerRoutes" | "problemRoutes" | "doorRoute" | "healthUnderHisKey" | "ownerSection" | "previewUnderHisKey",
      { kind: "answers" | "sets" | "is" | "lost"; when: string; does: string }[]>;
  }
}
