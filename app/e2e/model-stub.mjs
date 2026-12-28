// The browser tests' strict model stub, on 127.0.0.1 (design/architecture.md §17): it answers POST /v1/messages with
// the next scripted reply; a test scripts it with POST /__stub/script and reads what was asked with GET /__stub/sent.
// An unscripted call is answered with an error and counted. Every reply is made up.

import { createServer } from "node:http";

export function startModelStub(port) {
  let script = [];
  let sent = [];
  let unscripted = 0;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const answer = (status, value) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(value));
    };
    if (req.url === "/__stub/health") return answer(200, { ok: true });
    if (req.url === "/__stub/script" && req.method === "POST") {
      [script, sent, unscripted] = [JSON.parse(body), [], 0];
      return answer(200, { ok: true });
    }
    if (req.url === "/__stub/sent") return answer(200, { sent, left: script.length, unscripted });
    if (req.url === "/v1/messages" && req.method === "POST") {
      sent.push(JSON.parse(body));
      const step = script.shift();
      if (!step) {
        unscripted += 1;
        return answer(500, { type: "error", error: { type: "api_error", message: "unscripted model call" } });
      }
      if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs));
      return answer(step.status ?? 200, step.body);
    }
    answer(404, {});
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
