#!/usr/bin/env node
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  apiUrl,
  databasePort,
  health,
  localStatus,
  root,
  workdir,
} from "./verification-env.mjs";
import { createRuntimeSnapshot } from "./verification-snapshot.mjs";
import { registerRuntimeProof } from "./verification-provenance.mjs";

const hostEnvironmentKeys = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "TERM",
  "TERM_PROGRAM",
  "TERM_PROGRAM_VERSION",
  "COLORTERM",
];

export function runtimeEnvironment({ status, parentEnv = process.env }) {
  let database;
  try {
    database = new URL(status.DB_URL);
  } catch {
    throw new Error("Runtime requires isolated local Supabase status");
  }
  if (
    status.API_URL !== apiUrl ||
    database.hostname !== "127.0.0.1" ||
    database.port !== String(databasePort) ||
    !status.ANON_KEY?.trim() ||
    !status.SERVICE_ROLE_KEY?.trim()
  ) {
    throw new Error("Runtime requires isolated local Supabase status");
  }
  const env = Object.fromEntries(
    hostEnvironmentKeys
      .filter((key) => typeof parentEnv[key] === "string")
      .map((key) => [key, parentEnv[key]]),
  );

  return Object.assign(env, {
    NODE_ENV: "development",
    APP_VARIANT: "development",
    NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
    EXPO_PUBLIC_API_URL: "http://127.0.0.1:3101/api",
    NEXT_PUBLIC_SUPABASE_URL: apiUrl,
    EXPO_PUBLIC_SUPABASE_URL: apiUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
    // The application requires a nonempty key at startup. AI is unavailable in
    // this runtime; its endpoint is loopback and this value grants no access.
    AIML_API_KEY: "local-verification-ai-unavailable",
    AIML_BASE_URL: "http://127.0.0.1:59999/v1",
    AIML_API_URL: "http://127.0.0.1:59999/v1",
    STANDALONE_MODE: "false",
    __NEXT_PROCESSED_ENV: "1",
    EXPO_NO_DOTENV: "1",
    // What Expo's --offline sets (@expo/cli api/settings.js): no requests to
    // Expo's servers, anonymous manifest signatures.
    EXPO_OFFLINE: "1",
    NEXT_TELEMETRY_DISABLED: "1",
    DO_NOT_TRACK: "1",
    CI: "1",
  });
}

const ownedRuntimes = new WeakSet();

export function spawnOwnedRuntime(command, args, options) {
  if (process.platform === "win32") {
    throw new Error("Verification runtime process groups require a POSIX host");
  }
  const child = spawn(command, args, { ...options, detached: true });
  ownedRuntimes.add(child);
  return child;
}

export function superviseRuntime({
  child,
  snapshot,
  signals = process,
  checkIntervalMs = 1000,
  shutdownTimeoutMs = 5000,
}) {
  if (!ownedRuntimes.has(child)) {
    throw new Error("Runtime supervision requires an owned process group");
  }
  let failure;
  let shutdownTimer;
  let cleanupTimer;
  let cleanupDeadline;
  let stopping = false;
  let settled = false;
  let closed = false;
  let exitCode;
  let exitSignal;
  let freshnessTimer;
  const groupExists = () => {
    if (!Number.isSafeInteger(child.pid) || child.pid <= 0) return false;
    try {
      process.kill(-child.pid, 0);
      return true;
    } catch (error) {
      if (error.code === "ESRCH") return false;
      // Darwin reports EPERM for groups containing only unreaped zombies.
      // Keep waiting until ESRCH confirms the entire group is gone.
      if (error.code === "EPERM") return true;
      throw error;
    }
  };
  const signalGroup = (signal) => {
    if (!Number.isSafeInteger(child.pid) || child.pid <= 0) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") failure ??= error;
    }
  };
  const stop = (signal) => {
    if (stopping || settled) return;
    stopping = true;
    signalGroup(signal);
    shutdownTimer = setTimeout(() => {
      signalGroup("SIGKILL");
      cleanupDeadline = Date.now() + shutdownTimeoutMs;
    }, shutdownTimeoutMs);
  };
  const interrupt = () => stop("SIGINT");
  const terminate = () => stop("SIGTERM");
  const assertCurrent = () => {
    if (stopping || settled) return;
    try {
      snapshot.assertCurrent();
    } catch (error) {
      failure = error;
      stop("SIGTERM");
    }
  };
  return new Promise((resolveCompletion) => {
    const finish = (disposeSnapshot) => {
      if (settled) return;
      settled = true;
      clearInterval(freshnessTimer);
      clearInterval(cleanupTimer);
      clearTimeout(shutdownTimer);
      signals.off("SIGINT", interrupt);
      signals.off("SIGTERM", terminate);
      try {
        snapshot.assertCurrent();
      } catch (error) {
        failure ??= error;
      }
      // Preserve the snapshot if termination of the complete group is unverified.
      if (disposeSnapshot) {
        try {
          snapshot.dispose();
        } catch (error) {
          failure ??= error;
        }
      }
      resolveCompletion({
        code: failure ? 1 : (exitCode ?? (exitSignal === "SIGINT" ? 130 : 1)),
        error: failure,
        sourceDigest: snapshot.digest,
      });
    };
    const checkCleanup = () => {
      try {
        const alive = groupExists();
        if (closed && !alive) {
          finish(true);
        } else if (closed && !stopping) {
          stop("SIGTERM");
        } else if (cleanupDeadline && Date.now() >= cleanupDeadline) {
          failure ??= new Error(`Runtime termination could not be verified; source snapshot retained at ${snapshot.root}`);
          finish(false);
        }
      } catch (error) {
        failure ??= error;
        stop("SIGTERM");
        if (cleanupDeadline && Date.now() >= cleanupDeadline) finish(false);
      }
    };
    signals.on("SIGINT", interrupt);
    signals.on("SIGTERM", terminate);
    child.once("error", (error) => {
      failure ??= error;
    });
    child.once("exit", () => stop("SIGTERM"));
    child.once("close", (code, signal) => {
      closed = true;
      exitCode = code;
      exitSignal = signal;
      checkCleanup();
    });
    cleanupTimer = setInterval(checkCleanup, 10);
    freshnessTimer = setInterval(assertCurrent, checkIntervalMs);
    assertCurrent();
  });
}

/**
 * The dev server's arguments. Expo accepts one host option of --offline,
 * --host, --tunnel, --lan and --localhost, and --offline forces lan
 * (@expo/cli start/resolveOptions.js), so the runtime stays offline through
 * EXPO_OFFLINE in runtimeEnvironment instead.
 */
export function launchArguments(mode) {
  return mode === "mobile"
    ? ["start", "--localhost", "--port", "8081"]
    : ["dev", "--hostname", "127.0.0.1", "--port", "3100"];
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "web" && mode !== "mobile") {
    throw new Error("Usage: node scripts/verification-runtime.mjs web|mobile");
  }
  await health();
  const env = runtimeEnvironment({ status: localStatus() });
  const snapshot = createRuntimeSnapshot({ projectRoot: root });
  const mobile = mode === "mobile";
  let proof;
  try {
    proof = registerRuntimeProof({
      snapshot,
      mode,
      registryDirectory: workdir,
      baseUrl: mobile ? "http://127.0.0.1:8081" : "http://127.0.0.1:3100",
    });
  } catch (error) {
    snapshot.dispose();
    throw error;
  }
  if (mobile) env.VERIFICATION_RUNTIME_PROOF = JSON.stringify(proof.record);
  const cwd = mobile ? join(snapshot.root, "mobile-app") : snapshot.root;
  const cli = mobile
    ? "node_modules/expo/bin/cli"
    : "node_modules/next/dist/bin/next";
  const args = launchArguments(mode);
  console.log(
    `Starting isolated local ${mode} runtime; source SHA-256 ${snapshot.digest}; external AI is unavailable.`,
  );
  let child;
  try {
    snapshot.assertCurrent();
    child = spawnOwnedRuntime(process.execPath, [join(cwd, cli), ...args], {
      cwd,
      env,
      stdio: "inherit",
    });
  } catch (error) {
    proof.dispose();
    snapshot.dispose();
    throw error;
  }
  try {
    const completion = await superviseRuntime({ child, snapshot });
    if (completion.error) console.error(completion.error.message);
    process.exitCode = completion.code;
  } finally {
    proof.dispose();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
