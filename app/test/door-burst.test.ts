// The door under a burst (design/architecture.md §3, §4, « A try », v2.19; design/decisions.md, v2.204; §17): twenty wrong tries sent at the
// same instant from one address. A file of its own: it needs a quarter of an hour with no earlier try. Every code and
// address is made up.

import { expect, it } from "vitest";
import { ORIGIN, anon, rows } from "./helpers";

it("twenty wrong tries at once: five reserved and refused, the fifth of them saying the door is shut (v2.168), fifteen met by the pause, no alerte for a visitor — the reservation holds", async () => {
  const tries = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    anon("/porte", { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": "192.0.2.7" }, body: JSON.stringify({ code: String(100000 + i) }) })
      .then((r) => r.json<{ state: string }>()).then((j) => j.state)));
  expect(tries.filter((s) => s === "wrong")).toHaveLength(4);
  expect(tries.filter((s) => s === "pause")).toHaveLength(16);
  expect(await rows("SELECT kind, count(*) AS n FROM event GROUP BY kind ORDER BY kind")).toEqual([{ kind: "code refusé", n: 5 }]);
  expect(await rows("SELECT kind, count(*) AS n FROM comptage GROUP BY kind, who")).toEqual([{ kind: "porte", n: 5 }]);
});
