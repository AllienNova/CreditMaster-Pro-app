import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "playwright";
import { inspectRoute } from "../dogfood-sweep.mjs";

const permissionDenied = (permission) =>
  JSON.stringify({ error: "Forbidden", message: `Missing required permission: ${permission}` });

test("route inspection waits for content and isolates browser requests", async (t) => {
  // Another origin, answering every request with the guard's own refusal.
  const other = createServer((request, response) => {
    response.writeHead(403, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    response.end(permissionDenied("credit:alerts"));
  });
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    other.closeAllConnections();
    return new Promise((resolve) => other.close(resolve));
  });
  const otherBase = `http://127.0.0.1:${other.address().port}`;
  const page = (script) =>
    `<main><h1>Current route</h1><p>Content is ready</p></main><script>${script}</script>`;

  const server = createServer((request, response) => {
    if (request.url === "/pending") {
      request.on("close", () => response.destroy());
      return;
    }
    if (request.url === "/api/credit-monitoring/alerts" || request.url === "/api/admin/users") {
      response.writeHead(403, { "Content-Type": "application/json" });
      response.end(permissionDenied(request.url === "/api/admin/users" ? "admin:read" : "credit:alerts"));
      return;
    }
    if (request.url === "/api/slow-denial") {
      // Headers now, so the page sees the 403 while it is observed; the body
      // lands after the route's observation has finished.
      response.writeHead(403, { "Content-Type": "application/json" });
      response.flushHeaders();
      setTimeout(() => response.end(permissionDenied("admin:read")), 2500);
      return;
    }
    if (request.url === "/api/hung-denial") {
      // Headers, then a body that never finishes.
      response.writeHead(403, { "Content-Type": "application/json" });
      response.write('{"error":');
      request.on("close", () => response.destroy());
      return;
    }
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    if (request.url === "/declared") {
      response.end(page("fetch('/api/credit-monitoring/alerts').catch(() => {});"));
      return;
    }
    if (request.url === "/undeclared") {
      response.end(page("fetch('/api/admin/users').catch(() => {});"));
      return;
    }
    if (request.url === "/cross-origin") {
      response.end(page(`fetch('${otherBase}/api/credit-monitoring/alerts').catch(() => {});`));
      return;
    }
    if (request.url === "/hung") {
      response.end(page("fetch('/api/hung-denial').catch(() => {});"));
      return;
    }
    if (request.url === "/slow") {
      response.end(page("fetch('/api/slow-denial').catch(() => {});"));
      return;
    }
    if (request.url === "/delayed") {
      response.end(`<main><p>Loading…</p></main><script>
        setTimeout(() => document.querySelector('main').innerHTML =
          '<h1>Account summary</h1><p>Balance loaded successfully</p>', 2800);
      </script>`);
    } else if (request.url === "/previous") {
      response.end(`<main><h1>Previous route</h1><p>Content is ready</p></main>
        <script>fetch('/pending').catch(() => {});</script>`);
    } else if (request.url === "/abort") {
      // The content appears in the same task as the abort, so the abort falls
      // inside the route's observation by construction, not by a timing margin.
      response.end(`<main><p>Loading…</p></main><script>
        const controller = new AbortController();
        fetch('/pending', {signal: controller.signal}).catch(() => {});
        setTimeout(() => {
          controller.abort();
          document.querySelector('main').innerHTML =
            '<h1>Current route</h1><p>Content is ready</p>';
        }, 50);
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
  await t.test("retains a request aborted by the current page, as cancelled", async () => {
    // An abort is the page's own decision (StrictMode aborts every in-flight
    // read once on mount): kept and shown, never a failure of the route.
    const result = await inspect("/abort");
    assert.ok(result.cancelledRequests.some((cancelled) =>
      cancelled.includes("ERR_ABORTED") && cancelled.includes("/pending")),
    JSON.stringify(result.cancelledRequests));
    assert.deepEqual(result.failedRequests, []);
  });
  await t.test("a denial the role is declared to meet is expected, not a failure", async () => {
    const result = await inspect("/declared", { role: "user" });
    assert.deepEqual(result.failedRequests, []);
    assert.deepEqual(result.expectedDenials, ["403 /api/credit-monitoring/alerts"]);
  });
  await t.test("a denial no role declares fails the route, with its reason", async () => {
    const result = await inspect("/undeclared", { role: "user" });
    assert.deepEqual(result.failedRequests, [
      "403 /api/admin/users — undeclared denial of admin:read for role user",
    ]);
  });
  await t.test("another origin's refusal is a failed resource, whatever its body says", async () => {
    const result = await inspect("/cross-origin", { role: "user" });
    assert.deepEqual(result.expectedDenials, []);
    assert.deepEqual(result.failedRequests, [`403 ${otherBase}/api/credit-monitoring/alerts`]);
  });
  await t.test("a denial whose body arrives after observation is still judged before the result", async () => {
    const result = await inspect("/slow", { role: "user", denialBodyTimeoutMs: 8000 });
    assert.deepEqual(result.failedRequests, [
      "403 /api/slow-denial — undeclared denial of admin:read for role user",
    ]);
  });
  await t.test("a denial whose body never arrives fails within its deadline", async () => {
    const started = Date.now();
    const result = await inspect("/hung", { role: "user", denialBodyTimeoutMs: 300 });
    assert.deepEqual(result.failedRequests, ["403 /api/hung-denial — body not read within 300ms"]);
    // Observation takes about 1.5s here; waiting out the 10s default would not.
    assert.ok(Date.now() - started < 6000, `took ${Date.now() - started}ms`);
    assert.equal(context.pages().length, 0);
  });
  await t.test("reports a bounded timeout when own content never arrives", async () => {
    const result = await inspect("/stuck", { timeoutMs: 500 });
    assert.ok(result.problems.some((problem) => problem.includes("content")));
    assert.deepEqual(result.contentLines, ["Loading…"]);
    assert.equal(context.pages().length, 0);
  });
});
