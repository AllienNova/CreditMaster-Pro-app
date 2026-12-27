import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { EventEmitter, once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { apiUrl, root } from "../verification-env.mjs";
import {
  launchArguments,
  runtimeEnvironment,
  spawnOwnedRuntime,
  superviseRuntime,
} from "../verification-runtime.mjs";
import { createRuntimeSnapshot } from "../verification-snapshot.mjs";

const require = createRequire(import.meta.url);
const status = {
  API_URL: apiUrl,
  DB_URL: "postgresql://postgres:local-password@127.0.0.1:54422/postgres",
  ANON_KEY: "local-anonymous-test-key",
  SERVICE_ROLE_KEY: "local-service-test-key",
};

test("local runtime strips inherited credentials and forces local service URLs", () => {
  const env = runtimeEnvironment({
    status,
    parentEnv: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      STRIPE_SECRET_KEY: "inherited-test-credential",
      AWS_SECRET_ACCESS_KEY: "inherited-test-credential",
      NODE_OPTIONS: "--require=/untrusted-loader.cjs",
      HTTP_PROXY: "https://proxy.invalid",
      NEXT_PUBLIC_SUPABASE_URL: "https://hosted.invalid",
      STANDALONE_MODE: "true",
    },
  });
  assert.equal(env.PATH, process.env.PATH);
  assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, apiUrl);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, apiUrl);
  assert.equal(env.NEXT_PUBLIC_SUPABASE_ANON_KEY, status.ANON_KEY);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, status.SERVICE_ROLE_KEY);
  assert.equal(env.EXPO_PUBLIC_API_URL, "http://127.0.0.1:3101/api");
  assert.equal(env.NEXT_PUBLIC_APP_URL, "http://127.0.0.1:3100");
  assert.equal(env.STANDALONE_MODE, "false");
  assert.equal(env.NODE_OPTIONS, undefined);
  assert.equal(env.HTTP_PROXY, undefined);
  assert.ok(!Object.values(env).includes("inherited-test-credential"));
});

test("Next forced dotenv reload cannot restore hosted configuration", (t) => {
  const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-runtime-"));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet"], { cwd: projectRoot });
  for (const file of [
    ".env.development.local",
    ".env.local",
    ".env.development",
    ".env",
  ]) {
    writeFileSync(
      join(projectRoot, file),
      [
        "STRIPE_SECRET_KEY=dotenv-test-credential",
        "export UNLISTED_PROVIDER_KEY=dotenv-test-credential",
        "NEXT_PUBLIC_SUPABASE_URL=https://hosted.invalid",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY=hosted-test-key",
        "SUPABASE_SERVICE_ROLE_KEY=hosted-test-key",
        "EXPO_PUBLIC_API_URL=https://hosted.invalid/api",
        "YAML_STYLE_KEY: dotenv-test-credential",
        "",
      ].join("\n"),
    );
  }
  const env = runtimeEnvironment({ status, projectRoot });
  const snapshot = createRuntimeSnapshot({ projectRoot });
  t.after(() => snapshot.dispose());
  const output = execFileSync(
    process.execPath,
    [
      "-e",
      `
    require(${JSON.stringify(require.resolve("@next/env"))}).loadEnvConfig(process.cwd(), true, console, true);
    process.stdout.write(JSON.stringify({
      stripe: process.env.STRIPE_SECRET_KEY,
      unlisted: process.env.UNLISTED_PROVIDER_KEY,
      yaml: process.env.YAML_STYLE_KEY,
      supabase: process.env.NEXT_PUBLIC_SUPABASE_URL,
      anonymous: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      service: process.env.SUPABASE_SERVICE_ROLE_KEY,
      mobile: process.env.EXPO_PUBLIC_API_URL,
    }));
  `,
    ],
    { cwd: snapshot.root, env, encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(output), {
    supabase: apiUrl,
    anonymous: status.ANON_KEY,
    service: status.SERVICE_ROLE_KEY,
    mobile: "http://127.0.0.1:3101/api",
  });
});

test("Next cannot import credentials added to dotenv after runtime creation", (t) => {
  const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-runtime-reload-"));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet"], { cwd: projectRoot });
  const env = runtimeEnvironment({ status, projectRoot });
  const snapshot = createRuntimeSnapshot({ projectRoot });
  t.after(() => snapshot.dispose());
  writeFileSync(
    join(projectRoot, ".env.local"),
    "NEW_PROVIDER_KEY=late-test-credential\n",
  );
  const output = execFileSync(
    process.execPath,
    [
      "-e",
      `
    require(${JSON.stringify(require.resolve("@next/env"))}).loadEnvConfig(process.cwd(), true, { info() {}, error() {} }, true);
    process.stdout.write(JSON.stringify({ key: process.env.NEW_PROVIDER_KEY }));
  `,
    ],
    { cwd: snapshot.root, env, encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(output), {});
});

test("Expo dotenv loading is disabled in the launched process", (t) => {
  const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-expo-runtime-"));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  const mobileRoot = join(projectRoot, "mobile-app");
  mkdirSync(mobileRoot);
  writeFileSync(
    join(mobileRoot, ".env.local"),
    "EXPO_PUBLIC_API_URL=https://hosted.invalid/api\nEXPO_PUBLIC_UNLISTED_KEY=dotenv-test-credential\n",
  );
  const env = runtimeEnvironment({ status, projectRoot });
  const expoEnv = join(root, "mobile-app/node_modules/@expo/env/build/env.js");
  const output = execFileSync(
    process.execPath,
    [
      "-e",
      `
    require(${JSON.stringify(expoEnv)}).createControlledEnvironment().load(process.cwd(), { force: true });
    process.stdout.write(JSON.stringify({ api: process.env.EXPO_PUBLIC_API_URL, key: process.env.EXPO_PUBLIC_UNLISTED_KEY }));
  `,
    ],
    { cwd: mobileRoot, env, encoding: "utf8" },
  );
  assert.deepEqual(JSON.parse(output), { api: "http://127.0.0.1:3101/api" });
});

test("Expo accepts the mobile runtime's arguments, on localhost and offline", async () => {
  // The CLI's own resolver: it refused `--offline --localhost` as two host
  // options, so the mobile runtime never started.
  const { resolveOptionsAsync } = require(
    join(root, "mobile-app/node_modules/@expo/cli/build/src/start/resolveOptions.js"),
  );
  const [, ...flags] = launchArguments("mobile");
  const parsed = {};
  for (let i = 0; i < flags.length; i += 1) {
    const value = flags[i + 1];
    if (value !== undefined && !value.startsWith("--")) {
      parsed[flags[i]] = Number(value);
      i += 1;
    } else {
      parsed[flags[i]] = true;
    }
  }
  const options = await resolveOptionsAsync(join(root, "mobile-app"), parsed);
  assert.equal(options.host, "localhost");
  assert.equal(options.port, 8081);
  assert.equal(runtimeEnvironment({ status }).EXPO_OFFLINE, "1");
});

test("runtime rejects hosted or incomplete Supabase status", () => {
  for (const invalid of [
    { ...status, API_URL: "https://hosted.invalid" },
    {
      ...status,
      DB_URL: "postgresql://postgres@hosted.invalid:54422/postgres",
    },
    { ...status, DB_URL: "postgresql://postgres@127.0.0.1:54322/postgres" },
    { ...status, ANON_KEY: "" },
    { ...status, SERVICE_ROLE_KEY: "" },
  ]) {
    assert.throws(
      () => runtimeEnvironment({ status: invalid }),
      /isolated local Supabase/i,
    );
  }
});

function lifecycleFixture(t, childScript, stdio = ["ignore", "ignore", "ignore", "ipc"]) {
  const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-runtime-lifecycle-"));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet"], { cwd: projectRoot });
  const source = join(projectRoot, "source.js");
  writeFileSync(source, "export const value = 1;\n");
  const snapshot = createRuntimeSnapshot({ projectRoot });
  t.after(() => snapshot.dispose());
  const child = spawnOwnedRuntime(process.execPath, ["-e", childScript], {
    cwd: snapshot.root,
    stdio,
  });
  t.after(() => {
    if (Number.isSafeInteger(child.pid) && child.pid > 0) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
  });
  const signals = new EventEmitter();
  return { child, snapshot, source, signals };
}

const persistentChild = 'process.send("ready"); setInterval(() => {}, 1000);';

test("runtime cleans up descendants when its leader exits before closing inherited output", { timeout: 10000 }, async (t) => {
  const fixture = lifecycleFixture(t, `
    const { spawn } = require("node:child_process");
    const descendant = spawn(process.execPath, ["-e", 'process.on("SIGTERM", () => {}); process.send("ready"); setInterval(() => {}, 1000);'], { stdio: ["ignore", "inherit", "ignore", "ipc"] });
    descendant.once("message", () => process.send({ descendantPid: descendant.pid }, () => process.exit(0)));
  `, ["ignore", "pipe", "ignore", "ipc"]);
  const ready = once(fixture.child, "message");
  const completion = superviseRuntime({ ...fixture, shutdownTimeoutMs: 100 });
  const [{ descendantPid }] = await ready;
  let timeout;
  t.after(() => clearTimeout(timeout));
  const result = await Promise.race([
    completion,
    new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error("Runtime cleanup waited indefinitely for inherited output to close")), 1500);
    }),
  ]);
  assert.equal(result.code, 0);
  assert.equal(existsSync(fixture.snapshot.root), false);
  assert.throws(() => process.kill(descendantPid, 0), { code: "ESRCH" });
});

test("runtime terminates descendants before disposing its snapshot", { timeout: 10000 }, async (t) => {
  const fixture = lifecycleFixture(t, `
    const { spawn } = require("node:child_process");
    process.on("SIGTERM", () => {});
    const descendant = spawn(process.execPath, ["-e", 'process.on("SIGTERM", () => {}); process.send("ready"); setInterval(() => {}, 1000);'], { stdio: ["ignore", "ignore", "ignore", "ipc"] });
    descendant.once("message", () => process.send({ descendantPid: descendant.pid }));
    setInterval(() => {}, 1000);
  `);
  const ready = once(fixture.child, "message");
  let descendantPid;
  t.after(() => {
    if (descendantPid) {
      try { process.kill(descendantPid, "SIGKILL"); }
      catch (error) { if (error.code !== "ESRCH") throw error; }
    }
  });
  let descendantAliveWhenDisposed;
  const dispose = fixture.snapshot.dispose.bind(fixture.snapshot);
  const snapshot = {
    ...fixture.snapshot,
    dispose() {
      try {
        process.kill(descendantPid, 0);
        descendantAliveWhenDisposed = true;
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
        descendantAliveWhenDisposed = false;
      }
      dispose();
    },
  };
  const completion = superviseRuntime({ ...fixture, snapshot, shutdownTimeoutMs: 100 });
  [{ descendantPid }] = await ready;
  fixture.signals.emit("SIGTERM");
  const result = await completion;
  assert.equal(result.code, 1);
  assert.equal(descendantAliveWhenDisposed, false);
  assert.equal(existsSync(snapshot.root), false);
});

test(
  "runtime removes its snapshot after a successful child exit",
  { timeout: 5000 },
  async (t) => {
    const fixture = lifecycleFixture(t, "process.exit(0);");
    const completion = await superviseRuntime(fixture);
    assert.equal(completion.code, 0, completion.error?.stack);
    assert.equal(completion.error, undefined);
    assert.equal(completion.sourceDigest, fixture.snapshot.digest);
    assert.equal(existsSync(fixture.snapshot.root), false);
    assert.equal(fixture.signals.listenerCount("SIGINT"), 0);
    assert.equal(fixture.signals.listenerCount("SIGTERM"), 0);
  },
);

test(
  "runtime stops its child and rejects evidence when source changes",
  { timeout: 5000 },
  async (t) => {
    const fixture = lifecycleFixture(t, persistentChild);
    const ready = once(fixture.child, "message");
    const completion = superviseRuntime({ ...fixture, checkIntervalMs: 20 });
    await ready;
    writeFileSync(fixture.source, "export const value = 2;\n");
    const result = await completion;
    assert.equal(result.code, 1);
    assert.match(result.error.message, /Source changed since runtime startup/);
    assert.equal(fixture.child.signalCode, "SIGTERM");
    assert.equal(existsSync(fixture.snapshot.root), false);
  },
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  test(
    `runtime forwards ${signal} and keeps source available during shutdown`,
    { timeout: 5000 },
    async (t) => {
      const fixture = lifecycleFixture(t, persistentChild);
      const ready = once(fixture.child, "message");
      const completion = superviseRuntime(fixture);
      await ready;
      fixture.signals.emit(signal);
      assert.equal(existsSync(fixture.snapshot.root), true);
      const result = await completion;
      assert.equal(result.code, signal === "SIGINT" ? 130 : 1);
      assert.equal(fixture.child.signalCode, signal);
      assert.equal(existsSync(fixture.snapshot.root), false);
    },
  );
}

test(
  "runtime kills a child that ignores graceful termination",
  { timeout: 5000 },
  async (t) => {
    const fixture = lifecycleFixture(
      t,
      `process.on("SIGTERM", () => {}); ${persistentChild}`,
    );
    const ready = once(fixture.child, "message");
    const completion = superviseRuntime({ ...fixture, shutdownTimeoutMs: 50 });
    await ready;
    fixture.signals.emit("SIGTERM");
    const result = await completion;
    assert.equal(result.code, 1);
    assert.equal(fixture.child.signalCode, "SIGKILL");
    assert.equal(existsSync(fixture.snapshot.root), false);
  },
);

test(
  "runtime checks freshness at child exit even between polling intervals",
  { timeout: 5000 },
  async (t) => {
    const fixture = lifecycleFixture(
      t,
      'process.on("message", () => process.exit(0)); process.send("ready");',
    );
    const ready = once(fixture.child, "message");
    const completion = superviseRuntime({ ...fixture, checkIntervalMs: 60000 });
    await ready;
    writeFileSync(fixture.source, "export const value = 2;\n");
    fixture.child.send("exit");
    const result = await completion;
    assert.equal(fixture.child.exitCode, 0);
    assert.equal(result.code, 1);
    assert.match(result.error.message, /Source changed since runtime startup/);
    assert.equal(existsSync(fixture.snapshot.root), false);
  },
);

test(
  "runtime reports a child startup failure and cleans its snapshot",
  { timeout: 5000 },
  async (t) => {
    const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-runtime-spawn-"));
    t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
    execFileSync("git", ["init", "--quiet"], { cwd: projectRoot });
    const snapshot = createRuntimeSnapshot({ projectRoot });
    t.after(() => snapshot.dispose());
  const child = spawnOwnedRuntime(join(snapshot.root, "nonexistent-runtime"), [], {
      stdio: "ignore",
    });
    const result = await superviseRuntime({
      child,
      snapshot,
      signals: new EventEmitter(),
    });
    assert.equal(result.code, 1);
    assert.equal(result.error.code, "ENOENT");
    assert.equal(existsSync(snapshot.root), false);
  },
);
