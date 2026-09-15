import { fork } from "node:child_process";
import { createServer, request } from "node:http";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { apiUrl, localStatus } from "./verification-env.mjs";

const observerPath = fileURLToPath(import.meta.url);
const identityTimeoutMs = 30_000;

export function validateExpectedOwner(owner) {
  if (
    !owner ||
    typeof owner.id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      owner.id,
    ) ||
    typeof owner.email !== "string" ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(owner.email)
  ) {
    throw new Error(
      "Native identity verification requires a seed owner UUID and email.",
    );
  }
}

export async function verifyNativeIdentity(authorization, owner, client) {
  validateExpectedOwner(owner);
  if (
    typeof authorization !== "string" ||
    !/^Bearer [^\s]+$/.test(authorization)
  ) {
    throw new Error("Native profile request did not provide a bearer token.");
  }
  const { data, error } = await client.auth.getUser(authorization.slice(7));
  if (error || !data?.user) {
    throw new Error(
      "Native profile bearer token failed isolated Supabase verification.",
    );
  }
  if (data.user.id !== owner.id || data.user.email !== owner.email) {
    throw new Error("Native profile JWT belongs to a different seed owner.");
  }
  return { id: data.user.id, email: data.user.email, verified: true };
}

// The destination is fixed: this observer must never relay native credentials
// to a hosted environment or to a target supplied in the incoming request.
export function createMobileProxy({
  owner,
  client,
  onIdentity,
  onFailure,
  targetPort = 3100,
}) {
  validateExpectedOwner(owner);
  return createServer(async (incoming, outgoing) => {
    if (!incoming.url?.startsWith("/api/") || incoming.url.includes("\\")) {
      outgoing.writeHead(400).end();
      return;
    }
    try {
      if (
        incoming.method === "GET" &&
        incoming.url.split("?")[0] === "/api/profile"
      ) {
        const identity = await verifyNativeIdentity(
          incoming.headers.authorization,
          owner,
          client,
        );
        onIdentity(identity);
      }
    } catch (error) {
      onFailure(error.message);
      outgoing.writeHead(401, { "content-type": "application/json" });
      outgoing.end(
        JSON.stringify({ error: "Native verification identity mismatch" }),
      );
      return;
    }
    const upstream = request(
      {
        hostname: "127.0.0.1",
        port: targetPort,
        path: incoming.url,
        method: incoming.method,
        headers: { ...incoming.headers, host: `127.0.0.1:${targetPort}` },
        timeout: 30_000,
      },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.on("error", () => outgoing.destroy());
        response.pipe(outgoing);
      },
    );
    upstream.on("timeout", () =>
      upstream.destroy(new Error("Local API timed out")),
    );
    upstream.on("error", () => {
      if (!outgoing.headersSent) outgoing.writeHead(502);
      outgoing.end();
    });
    incoming.on("aborted", () => upstream.destroy());
    outgoing.on("close", () => upstream.destroy());
    incoming.pipe(upstream);
  });
}

export async function startMobileIdentityObserver(owner) {
  validateExpectedOwner(owner);
  const child = fork(observerPath, [], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  let failure;
  let verifiedIdentity;
  let finishing = false;
  let finished = false;
  let acknowledged = false;
  let finishPromise;
  let readyTimer;
  let identityTimer;
  let resolveReady;
  let rejectReady;
  let resolveIdentity;
  let rejectIdentity;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const identity = new Promise((resolve, reject) => {
    resolveIdentity = resolve;
    rejectIdentity = reject;
  });
  identity.catch(() => {});
  const fail = (error) => {
    failure ??= error;
    clearTimeout(readyTimer);
    clearTimeout(identityTimer);
    rejectReady(failure);
    rejectIdentity(failure);
  };
  const exited = new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      if (!acknowledged || code !== 0 || signal !== null) {
        fail(
          new Error(
            "Native identity observer stopped before verification completed.",
          ),
        );
      }
      resolve();
    });
  });
  child.on("error", () => {
    fail(
      new Error(
        "Native identity observer stopped before verification completed.",
      ),
    );
  });
  child.on("message", (message) => {
    if (message.type === "ready") {
      clearTimeout(readyTimer);
      identityTimer = setTimeout(
        () =>
          fail(
            new Error(
              "No verified native profile request received. Start Expo with EXPO_PUBLIC_API_URL=http://127.0.0.1:3101/api and the isolated Supabase environment.",
            ),
          ),
        identityTimeoutMs,
      );
      resolveReady();
    } else if (message.type === "identity") {
      clearTimeout(identityTimer);
      verifiedIdentity = message.identity;
      resolveIdentity(verifiedIdentity);
    } else if (message.type === "failure") {
      fail(new Error(message.reason));
    } else if (message.type === "finished" && finishing) {
      acknowledged = true;
    }
  });
  readyTimer = setTimeout(
    () => fail(new Error("Native identity observer did not start.")),
    15000,
  );
  const close = async () => {
    clearTimeout(readyTimer);
    clearTimeout(identityTimer);
    if (!finished)
      fail(
        new Error(
          "Native identity observer closed before verification completed.",
        ),
      );
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    await exited;
  };
  const finish = () => {
    finishPromise ??= (async () => {
      finishing = true;
      clearTimeout(identityTimer);
      let timeout;
      try {
        if (failure) throw failure;
        if (
          child.exitCode !== null ||
          child.signalCode !== null ||
          !child.connected
        ) {
          throw new Error(
            "Native identity observer stopped before verification completed.",
          );
        }
        child.send({ type: "finish" }, (error) => {
          if (error)
            fail(
              new Error(
                "Native identity observer stopped before verification completed.",
              ),
            );
        });
        await Promise.race([
          exited,
          new Promise((_, reject) => {
            timeout = setTimeout(
              () =>
                reject(new Error("Native identity observer did not finish.")),
              35000,
            );
          }),
        ]);
        if (failure) throw failure;
        if (!acknowledged)
          throw new Error(
            "Native identity observer stopped before verification completed.",
          );
        if (!verifiedIdentity)
          throw new Error("No verified native profile request received.");
        finished = true;
        return verifiedIdentity;
      } catch (error) {
        fail(error);
        await close();
        throw failure;
      } finally {
        clearTimeout(timeout);
      }
    })();
    return finishPromise;
  };
  child.send({ type: "start", owner }, (error) => {
    if (error) fail(new Error("Native identity observer did not start."));
  });
  try {
    await ready;
    return { pid: child.pid, identity, finish, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (process.send && process.argv[1] === observerPath) {
  process.once("message", (message) => {
    try {
      if (message.type !== "start")
        throw new Error("Invalid observer startup.");
      const status = localStatus();
      const client = createClient(apiUrl, status.ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          fetch: (url, options) =>
            fetch(url, {
              ...options,
              signal: AbortSignal.timeout(10000),
              redirect: "error",
            }),
        },
      });
      const server = createMobileProxy({
        owner: message.owner,
        client,
        onIdentity: (identity) =>
          process.send?.({ type: "identity", identity }),
        onFailure: (reason) => process.send?.({ type: "failure", reason }),
      });
      let finishing = false;
      server.on("error", () => {
        process.send?.({
          type: "failure",
          reason: "Native observer could not listen on 127.0.0.1:3101.",
        });
        process.exitCode = 1;
        process.disconnect();
      });
      process.on("message", (command) => {
        if (command.type !== "finish" || finishing) return;
        finishing = true;
        server.close(() => {
          process.send?.({ type: "finished" }, () => process.disconnect());
        });
      });
      server.listen(3101, "127.0.0.1", () => process.send?.({ type: "ready" }));
      process.once("disconnect", () => server.close());
    } catch {
      process.send?.({
        type: "failure",
        reason:
          "Native observer requires the isolated local Supabase environment.",
      });
      process.exitCode = 1;
      process.disconnect();
    }
  });
}
