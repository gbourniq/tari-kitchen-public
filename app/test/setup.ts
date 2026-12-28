// Runs before every test file: the migrations applied to the local database, and every
// outbound fetch refused — the global one and the model client's — so no test reaches Anthropic, Cloudflare or anything
// else. A strict stub (test/stub-model.ts) must have played its whole script by each test's end.

import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach } from "vitest";
import { useFetchForTests } from "../src/model";
import { drainStub, refuseFetch } from "./stub-model";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
globalThis.fetch = refuseFetch;
useFetchForTests(refuseFetch);
afterEach(() => drainStub());
