// The browser tests (design/architecture.md §17): Playwright on Chromium at a phone's size, 393 × 852, against
// `wrangler dev --local` with the strict model stub behind it (e2e/serve.mjs). WebKit is left out of the gate, as §17
// says: her way in carries no cookie. One worker, one retry with a flaky test failing the run, every wait bounded. Only e2e/*.spec.ts is collected. Where its own Chromium is not
// installed, the tests drive the installed Google Chrome (`channel: "chrome"`), in a fresh profile, never his own.

import { existsSync } from "node:fs";
import { chromium, defineConfig, devices } from "@playwright/test";
import { DEMO_ORIGIN, DEMO_STATE, DEMO_STUB_PORT, DEMO_WORKER_PORT, TOKEN, WORKER_PORT } from "./e2e/fixtures.mjs";

function bundledChromium(): boolean {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}
const channel = bundledChromium() ? undefined : "chrome";

/** A phone that is not an iPhone: where « Parler » is drawn. */
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /\.spec\.ts$/,
  outputDir: "./e2e-results",
  retries: 1,
  failOnFlakyTests: true,
  forbidOnly: true,
  workers: 1,
  fullyParallel: false,
  // The whole suite's budget. Five minutes held 89 tests in about four; with 94, a loaded machine ran out twice
  // with every test that ran passing. Fifteen were met on a busy computer with nine tests still to run. A test's own 30 s and every wait inside a test are unchanged.
  globalTimeout: 45 * 60_000,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${WORKER_PORT}`, locale: "fr-FR", trace: "on-first-retry",
    // The tests' browser is a phone already signed in (e2e/serve.mjs wrote its `session` row); e2e/door.spec.ts starts
    // from a browser that is not, and goes through the door.
    storageState: { cookies: [{ name: "cuisine", value: TOKEN, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] },
  },
  projects: [
    // A phone's size and touch — presented as an Android phone: on an iPhone or an iPad her page draws no
    // « Parler » (design/decisions.md), and the tests of her box, written with the microphone in it,
    // stay tests of a device that draws it. e2e/iphone.spec.ts presents an iPhone, and has what she has there.
    { name: "chromium", use: { ...devices["iPhone 15"], userAgent: ANDROID, browserName: "chromium", channel, viewport: { width: 393, height: 852 } } },
  ],
  webServer: [
    {
      command: "node e2e/serve.mjs",
      // The site in the home before the living one, which most of these tests measure (e2e/serve.mjs).
      env: { TARI_E2E_HOME: process.env.TARI_E2E_HOME ?? "classique" },
      url: `http://127.0.0.1:${WORKER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
    // The same Worker with the demo's one setting on, for e2e/demo.spec.ts alone: its own ports, its own
    // model stub, its own database. Every other test runs against the server above, which has no such setting.
    {
      command: "node e2e/serve.mjs",
      env: { TARI_E2E_DEMO: "oui", TARI_E2E_WORKER_PORT: String(DEMO_WORKER_PORT), TARI_E2E_STUB_PORT: String(DEMO_STUB_PORT), TARI_E2E_STATE: DEMO_STATE },
      url: `${DEMO_ORIGIN}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
  ],
});
