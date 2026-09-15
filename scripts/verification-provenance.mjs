import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { runtimeSourceDigest } from "./verification-snapshot.mjs";

function localOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Expected a local application origin");
  }
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Expected a local application origin");
  }
  return url.origin;
}

function registrationPath(registryDirectory, mode) {
  if (mode !== "web" && mode !== "mobile")
    throw new Error("Invalid verification runtime mode");
  return join(registryDirectory, `runtime-${mode}.json`);
}

function removeOwned(path, runId) {
  try {
    if (JSON.parse(readFileSync(path, "utf8")).runId === runId)
      unlinkSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function registerRuntimeProof({
  snapshot,
  mode,
  registryDirectory,
  baseUrl,
}) {
  const path = registrationPath(registryDirectory, mode);
  const record = {
    mode,
    baseUrl: localOrigin(baseUrl),
    runId: randomUUID(),
    sourceDigest: snapshot.digest,
  };
  snapshot.assertCurrent();
  mkdirSync(registryDirectory, { recursive: true });
  const temporary = `${path}.${record.runId}`;
  let asset;
  try {
    if (mode === "web") {
      const directory = join(snapshot.root, "public", "static");
      mkdirSync(directory, { recursive: true });
      asset = join(directory, `verification-runtime-${record.runId}.json`);
      writeFileSync(asset, JSON.stringify(record), { flag: "wx", mode: 0o600 });
    }
    writeFileSync(temporary, JSON.stringify(record), {
      flag: "wx",
      mode: 0o600,
    });
    renameSync(temporary, path);
  } catch (error) {
    removeOwned(temporary, record.runId);
    if (asset) removeOwned(asset, record.runId);
    throw error;
  }
  return {
    record,
    dispose() {
      removeOwned(path, record.runId);
      if (asset) removeOwned(asset, record.runId);
    },
  };
}

export async function assertRuntimeProvenance({
  projectRoot,
  mode,
  registryDirectory,
  baseUrl,
  expectedRunId,
}) {
  const origin = localOrigin(baseUrl);
  const path = registrationPath(registryDirectory, mode);
  let record;
  try {
    record = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(
      `Missing or invalid ${mode} runtime registration; start the verification runtime`,
    );
  }
  if (
    !record ||
    record.mode !== mode ||
    !/^[a-f0-9]{64}$/.test(record.sourceDigest) ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      record.runId,
    )
  ) {
    throw new Error("Invalid runtime registration");
  }
  if (record.baseUrl !== origin)
    throw new Error(
      "Runtime registration origin does not match the selected server",
    );
  if (expectedRunId !== undefined && record.runId !== expectedRunId) {
    throw new Error(
      "Runtime changed during evidence collection; restart the sweep",
    );
  }
  const assertCurrent = () => {
    if (runtimeSourceDigest(projectRoot) !== record.sourceDigest) {
      throw new Error(
        "Source changed since runtime startup; restart verification runtime before collecting evidence",
      );
    }
  };
  assertCurrent();
  const url =
    mode === "web"
      ? `${origin}/static/verification-runtime-${record.runId}.json`
      : `${origin}/`;
  const response = await fetch(url, {
    headers:
      mode === "mobile"
        ? { Accept: "application/json", "expo-platform": "ios" }
        : { Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok)
    throw new Error(`Runtime proof request failed (${response.status})`);
  const body = await response.json();
  const served =
    mode === "web" ? body : body?.extra?.expoClient?.extra?.verificationRuntime;
  if (!isDeepStrictEqual(served, record))
    throw new Error("Serving runtime proof does not match its registration");
  let currentRecord;
  try {
    currentRecord = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(
      "Runtime changed during evidence collection; restart the sweep",
    );
  }
  if (!isDeepStrictEqual(currentRecord, record)) {
    throw new Error(
      "Runtime changed during evidence collection; restart the sweep",
    );
  }
  assertCurrent();
  return record;
}
