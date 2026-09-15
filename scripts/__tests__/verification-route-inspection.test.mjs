import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "playwright";
import { inspectRoute } from "../dogfood-sweep.mjs";

test("route inspection waits for content and isolates browser requests", async (t) => {
  const server = createServer((request, response) => {
    if (request.url === "/pending") {
      request.on("close", () => response.destroy());
      return;
    }
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    if (request.url === "/delayed") {
      response.end(`<main><p>Loading…</p></main><script>
        setTimeout(() => document.querySelector('main').innerHTML =
          '<h1>Account summary</h1><p>Balance loaded successfully</p>', 2800);
      </script>`);
    } else if (request.url === "/previous") {
      response.end(`<main><h1>Previous route</h1><p>Content is ready</p></main>
        <script>fetch('/pending').catch(() => {});</script>`);
    } else if (request.url === "/abort") {
      response.end(`<main><h1>Current route</h1><p>Content is ready</p></main><script>
        const controller = new AbortController();
        fetch('/pending', {signal: controller.signal}).catch(() => {});
        setTimeout(() => controller.abort(), 50);
      </script>`);
    } else if (request.url === "/stuck") {
      response.end("<main><p>Loading…</p></main>");
    } else {
      response.end(`<main><h1>Authenticated account</h1><p>${
        request.headers.cookie === "verification-session=owner"
          ? "Owner session retained"
          : "Session missing"
      }</p></main>`);
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.addCookies([
    { name: "verification-session", value: "owner", url: base },
  ]);
  const inspect = (route, options = {}) => inspectRoute(
    context,
    { route, pattern: route },
    { base, timeoutMs: 5000, minObservationMs: 150, settleMs: 100, ...options },
  );

  await t.test("waits beyond the former fixed delay for route content", async () => {
    const result = await inspect("/delayed");
    assert.deepEqual(result.contentLines, [
      "Account summary", "Balance loaded successfully",
    ]);
    assert.deepEqual(result.problems, []);
    assert.equal(context.pages().length, 0);
  });
  await t.test("prior-page cancellation cannot leak into the next route", async () => {
    const previous = await inspect("/previous");
    assert.deepEqual(previous.failedRequests, []);
    const next = await inspect("/next");
    assert.deepEqual(next.failedRequests, []);
    assert.ok(next.contentLines.includes("Owner session retained"));
    assert.equal(context.pages().length, 0);
  });
  await t.test("retains a request aborted by the current page", async () => {
    const result = await inspect("/abort");
    assert.ok(result.failedRequests.some((failure) =>
      failure.includes("ERR_ABORTED") && failure.includes("/pending")),
    JSON.stringify(result.failedRequests));
  });
  await t.test("reports a bounded timeout when own content never arrives", async () => {
    const result = await inspect("/stuck", { timeoutMs: 500 });
    assert.ok(result.problems.some((problem) => problem.includes("content")));
    assert.deepEqual(result.contentLines, ["Loading…"]);
    assert.equal(context.pages().length, 0);
  });
});
