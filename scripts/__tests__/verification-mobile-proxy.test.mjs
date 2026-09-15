import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { createClient } from "@supabase/supabase-js";
import { authenticatedClient, fixtures } from "../verification-seed.mjs";
import { apiUrl, localStatus } from "../verification-env.mjs";
import {
  createMobileProxy,
  validateExpectedOwner,
  verifyNativeIdentity,
} from "../verification-mobile-proxy.mjs";

const owner = fixtures.users.find((user) => user.role === "owner");
const other = fixtures.users.find((user) => user.role === "other");
let ownerToken;
let otherToken;
let client;
const clients = [];

before(async () => {
  const status = localStatus();
  client = createClient(apiUrl, status.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ownerClient = await authenticatedClient(owner);
  const otherClient = await authenticatedClient(other);
  clients.push(client, ownerClient, otherClient);
  ownerToken = (await ownerClient.auth.getSession()).data.session.access_token;
  otherToken = (await otherClient.auth.getSession()).data.session.access_token;
});

after(() => {
  for (const entry of clients) entry.auth.stopAutoRefresh();
});

async function harness(t, expectedOwner = owner) {
  const forwarded = [];
  const identities = [];
  const failures = [];
  const upstream = createServer(async (incoming, outgoing) => {
    let body = "";
    for await (const chunk of incoming) body += chunk;
    const received = { method: incoming.method, path: incoming.url, body };
    forwarded.push(received);
    outgoing.writeHead(200, { "content-type": "application/json" });
    outgoing.end(JSON.stringify(received));
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const proxy = createMobileProxy({
    owner: expectedOwner,
    client,
    targetPort: upstream.address().port,
    onIdentity: (identity) => identities.push(identity),
    onFailure: (reason) => failures.push(reason),
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  t.after(async () => {
    await Promise.all(
      [proxy, upstream].map(
        (server) =>
          new Promise((resolve) => {
            server.close(resolve);
            server.closeAllConnections();
          }),
      ),
    );
  });
  return {
    url: `http://127.0.0.1:${proxy.address().port}`,
    port: proxy.address().port,
    forwarded,
    identities,
    failures,
  };
}

test("real isolated Supabase owner JWT proves native identity and forwards the profile request", async (t) => {
  const run = await harness(t);
  const response = await fetch(`${run.url}/api/profile?native=1`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    method: "GET",
    path: "/api/profile?native=1",
    body: "",
  });
  assert.deepEqual(run.identities, [
    { id: owner.id, email: owner.email, verified: true },
  ]);
  assert.equal(run.forwarded.length, 1);
  assert.deepEqual(run.failures, []);
});

test("a valid JWT for the other fixture cannot prove the seed owner's identity", async (t) => {
  const run = await harness(t);
  const response = await fetch(`${run.url}/api/profile`, {
    headers: { authorization: `Bearer ${otherToken}` },
  });
  assert.equal(response.status, 401);
  assert.equal(run.identities.length, 0);
  assert.equal(run.forwarded.length, 0);
  assert.equal(run.failures.length, 1);
});

test("missing, invalid, and forged bearer tokens fail before forwarding", async (t) => {
  const parts = ownerToken.split(".");
  const forged = `${parts[0]}.${parts[1]}.${Buffer.alloc(32, 1).toString("base64url")}`;
  for (const token of [null, "invalid.jwt.token", forged]) {
    const run = await harness(t);
    const response = await fetch(`${run.url}/api/profile`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    assert.equal(response.status, 401);
    assert.equal(run.identities.length, 0);
    assert.equal(run.forwarded.length, 0);
  }
});

test("the expected UUID alone cannot authorize a mismatched owner email", async (t) => {
  const run = await harness(t, { ...owner, email: other.email });
  const response = await fetch(`${run.url}/api/profile`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(response.status, 401);
  assert.equal(run.identities.length, 0);
  assert.equal(run.forwarded.length, 0);
});

test("identity configuration rejects invalid owner records", () => {
  for (const value of [
    null,
    {},
    { ...owner, id: "invalid" },
    { ...owner, email: "invalid" },
  ]) {
    assert.throws(
      () => validateExpectedOwner(value),
      /seed owner UUID and email/,
    );
  }
  assert.doesNotThrow(() => validateExpectedOwner(owner));
});

test("only relative API request targets are forwarded", async (t) => {
  const run = await harness(t);
  for (const path of [
    "/",
    "/api",
    "http://example.invalid/api/profile",
    "/api/\\example.invalid",
  ]) {
    const status = await new Promise((resolve, reject) => {
      const pending = request(
        { hostname: "127.0.0.1", port: run.port, path },
        (response) => {
          response.resume();
          response.once("end", () => resolve(response.statusCode));
        },
      );
      pending.once("error", reject);
      pending.end();
    });
    assert.equal(status, 400);
  }
  assert.equal(run.forwarded.length, 0);
  assert.equal(run.identities.length, 0);
});

test("non-profile API calls preserve their method, path and body without claiming identity proof", async (t) => {
  const run = await harness(t);
  const response = await fetch(`${run.url}/api/financial/goals?mode=verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Local fixture goal" }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    method: "POST",
    path: "/api/financial/goals?mode=verify",
    body: JSON.stringify({ name: "Local fixture goal" }),
  });
  assert.equal(run.identities.length, 0);
});

test("identity verifier rejects non-bearer authorization without contacting auth", async () => {
  for (const authorization of [
    undefined,
    "Basic abc",
    "Bearer ",
    "Bearer a b",
  ]) {
    await assert.rejects(
      verifyNativeIdentity(authorization, owner, client),
      /bearer token/,
    );
  }
});

// The observer must remain trustworthy until the report is ready to publish.
import { startMobileIdentityObserver } from "../verification-mobile-proxy.mjs";

async function observeOwner(t) {
  const observer = await startMobileIdentityObserver(owner);
  t.after(() => observer.close());
  const response = await fetch("http://127.0.0.1:3101/api/profile", {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  await response.arrayBuffer();
  assert.deepEqual(await observer.identity, {
    id: owner.id,
    email: owner.email,
    verified: true,
  });
  return observer;
}

test("observer finalization retains the verified owner and closes its listener", async (t) => {
  const observer = await observeOwner(t);
  assert.deepEqual(await observer.finish(), {
    id: owner.id,
    email: owner.email,
    verified: true,
  });
  await assert.rejects(fetch("http://127.0.0.1:3101/api/profile"));
});

test("a different owner after initial success prevents observer finalization", async (t) => {
  const observer = await observeOwner(t);
  const response = await fetch("http://127.0.0.1:3101/api/profile", {
    headers: { authorization: `Bearer ${otherToken}` },
  });
  assert.equal(response.status, 401);
  await response.arrayBuffer();
  await assert.rejects(observer.finish(), /different seed owner/);
});

test("an invalid JWT after initial success prevents observer finalization", async (t) => {
  const observer = await observeOwner(t);
  const response = await fetch("http://127.0.0.1:3101/api/profile", {
    headers: { authorization: "Bearer invalid.jwt.token" },
  });
  assert.equal(response.status, 401);
  await response.arrayBuffer();
  await assert.rejects(
    observer.finish(),
    /failed isolated Supabase verification/,
  );
});

test("observer process death after initial success prevents finalization", async (t) => {
  const observer = await observeOwner(t);
  assert.equal(Number.isInteger(observer.pid), true);
  process.kill(observer.pid, "SIGKILL");
  await assert.rejects(
    observer.finish(),
    /stopped before verification completed/,
  );
});

test("closing an observer before finalization cannot certify a report", async (t) => {
  const observer = await observeOwner(t);
  await observer.close();
  await assert.rejects(
    observer.finish(),
    /closed before verification completed/,
  );
});

test("finalization without any verified native identity fails", async (t) => {
  const observer = await startMobileIdentityObserver(owner);
  t.after(() => observer.close());
  await assert.rejects(observer.finish(), /No verified native profile request/);
});
