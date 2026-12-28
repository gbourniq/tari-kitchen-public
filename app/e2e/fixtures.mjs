// Made up for the browser tests: the door's code and a sign-in's token, both built here so that no file holds one as
// a literal, and the local ports of the Worker and of the model stub. Nothing here is hers.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

/** Six made-up digits: the local Worker's HER_CODE. */
export const CODE = String(9 * 53_087);
/** A made-up sign-in already in the local database: the token her phone's cookie would hold. */
export const TOKEN = "e2".repeat(32);
/** Three more phones already signed in, for news.spec.ts alone, which needs a phone of its own each time. */
export const PHONES = ["e3", "e4", "e5"].map((two) => two.repeat(32));

/**
 * Two ports of this run's own, free when asked for: gates of several worktrees run at once on this computer, and a fixed
 * pair made them collide. The first process of a run that reads
 * this file — Playwright's own — asks the system for a free port and writes it into its environment; the server it
 * starts and its test workers inherit it. Set by hand to reach a server from outside a run (app/README.md).
 */
function port(name) {
  if (!process.env[name]) {
    const pick = "const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>{process.stdout.write(String(s.address().port));s.close();});";
    process.env[name] = execFileSync(process.execPath, ["-e", pick], { encoding: "utf8" }).trim();
  }
  return Number(process.env[name]);
}
export const WORKER_PORT = port("TARI_E2E_WORKER_PORT");
export const STUB_PORT = port("TARI_E2E_STUB_PORT");
export const STUB = `http://127.0.0.1:${STUB_PORT}`;

/**
 * A second local Worker, the same code with the demo's one setting on (design/decisions.md), its own
 * model stub and its own database: e2e/demo.spec.ts alone drives it, so every other browser test runs, unchanged,
 * against a Worker that has never heard of the setting. Two more free ports of this run's own, handed on the same way.
 */
export const DEMO_WORKER_PORT = port("TARI_E2E_DEMO_WORKER_PORT");
export const DEMO_STUB_PORT = port("TARI_E2E_DEMO_STUB_PORT");
export const DEMO_ORIGIN = `http://127.0.0.1:${DEMO_WORKER_PORT}`;
export const DEMO_STUB = `http://127.0.0.1:${DEMO_STUB_PORT}`;
export const DEMO_STATE = ".wrangler/e2e-state-demo";

/** Whether this run's first server draws her pages in their living dress: yes, since that is what
 * ships; TARI_E2E_CHAT=non runs the suite on the pages of before (e2e/serve.mjs). A test on one of her page's colours or
 * sizes says what it is in each of the two: `CHAT ? its own : before`.
 */
export const CHAT = process.env.TARI_E2E_CHAT !== "non";

/**
 * Drawn text as a test compares it: the no-break spaces her kitchen draws are read as spaces.
 * Playwright's own `toHaveText` already does so; this is for text a test reads raw.
 * @param {string | null | undefined} drawn
 */
export const plain = (drawn) => (drawn ?? "").replace(/\u00a0/g, " ");

/**
 * Her thread is read by its last forty messages, and every browser test writes in the same one: a test
 * that needs all of it — the welcome, a count — reads from its first message. That one's id is always the same
 * (src/ids.ts, `onceId`).
 */
const FIRST_MESSAGE = createHash("sha256").update("welcome:welcome.1").digest("hex").slice(0, 32);
/** @param {string} url the address of a read of her thread */
export const whole = (url) => `${url.split("?")[0]}?micro=${/[?&]micro=1/.test(url) ? 1 : 0}&from=${FIRST_MESSAGE}`;

/** « À compléter » opened as the menu's first row opens it: by the end of her chat's address (design/product.md). */
export async function openTodo(/** @type {import("@playwright/test").Page} */ page) {
  await page.evaluate(() => { location.hash = "a-completer"; });
  await page.locator("#todo-close").waitFor({ state: "visible" });
}

/**
 * For the specs that measure the single big picture (design/decisions.md): since v2.166 a home with two
 * photos of dishes or more draws the row of recipes there, and the tests share one site. The served home is given back
 * with its first card alone, written as readers.ts writes a single picture.
 * @param {import("@playwright/test").Page} page
 */
export async function onePicture(page) {
  await page.route((url) => url.pathname === "/", async (route) => {
    const answer = await route.fetch();
    const body = (await answer.text()).replace(/<figure class="cover rangee">[\s\S]*?<\/figure><script>[\s\S]*?<\/script>/, (row) => {
      const found = (/** @type {RegExp} */ part) => part.exec(row)?.[0] ?? "";
      const img = found(/<img [^>]*>/).replace(/ (draggable|loading|decoding)="[^"]*"/g, "");
      return `<figure class="cover"><a ${found(/href="[^"]*"/)}><span class="pz">${img}</span>${found(/<span class="cvlatest">[^<]*<\/span>/)}`
        + `<span class="cvline"><span class="cvtitle">${/<span class="cvtitle(?: lg)?">([\s\S]*?)<\/span><\/span><\/span>/.exec(row)?.[1] ?? ""}</span></span></a></figure>`;
    });
    await route.fulfill({ response: answer, body });
  });
}
