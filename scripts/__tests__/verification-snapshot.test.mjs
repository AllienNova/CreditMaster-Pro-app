import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const moduleUrl = process.env.VERIFICATION_SNAPSHOT_MODULE
  ? pathToFileURL(process.env.VERIFICATION_SNAPSHOT_MODULE).href
  : new URL("../verification-snapshot.mjs", import.meta.url).href;
const { createRuntimeSnapshot, runtimeSourceDigest } = await import(moduleUrl);

function write(root, name, content) {
  const target = join(root, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "fynvita-snapshot-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: root });
  write(root, "source.js", "export const value = 1;\n");
  execFileSync("git", ["add", "source.js"], { cwd: root });
  return root;
}

function snapshot(t, root) {
  const result = createRuntimeSnapshot({ projectRoot: root });
  t.after(() => result.dispose());
  return result;
}

test("dependency files remain isolated in both directions", (t) => {
  const root = fixture(t);
  for (const directory of ["node_modules", "mobile-app/node_modules"]) {
    write(root, `${directory}/example/index.js`, "original dependency\n");
  }
  const result = snapshot(t, root);
  for (const directory of ["node_modules", "mobile-app/node_modules"]) {
    const name = `${directory}/example/index.js`;
    write(root, name, "checkout changed\n");
    assert.equal(readFileSync(join(result.root, name), "utf8"), "original dependency\n");
    write(result.root, name, "snapshot changed\n");
    assert.equal(readFileSync(join(root, name), "utf8"), "checkout changed\n");
  }
});

for (const absolute of [false, true]) {
  test(`internal ${absolute ? "absolute" : "relative"} dependency links resolve within the snapshot`, (t) => {
    const root = fixture(t);
    write(root, "node_modules/example/cli.js", "original command\n");
    const link = join(root, "node_modules/.bin/example");
    mkdirSync(dirname(link), { recursive: true });
    const target = join(root, "node_modules/example/cli.js");
    symlinkSync(absolute ? target : relative(dirname(link), target), link);
    const result = snapshot(t, root);
    write(root, "node_modules/example/cli.js", "checkout changed\n");
    assert.equal(readFileSync(join(result.root, "node_modules/.bin/example"), "utf8"), "original command\n");
    write(result.root, "node_modules/.bin/example", "snapshot command\n");
    assert.equal(readFileSync(join(result.root, "node_modules/example/cli.js"), "utf8"), "snapshot command\n");
    assert.equal(readFileSync(target, "utf8"), "checkout changed\n");
  });
}

for (const dangling of [false, true]) {
  test(`rejects ${dangling ? "dangling" : "external"} dependency links`, (t) => {
    const root = fixture(t);
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(root, dangling ? "missing.js" : "source.js"), join(root, "node_modules/escape.js"));
    assert.throws(() => snapshot(t, root), /Dependency link must resolve within its dependency tree/);
  });
}

test("snapshot keeps copied source and excludes original dotenv files, including later changes", (t) => {
  const root = fixture(t);
  write(root, ".env.local", "NEXT_PUBLIC_EXAMPLE=before\n");
  write(root, "mobile-app/.env", "EXPO_PUBLIC_EXAMPLE=before\n");
  const result = snapshot(t, root);
  assert.equal(readFileSync(join(result.root, "source.js"), "utf8"), "export const value = 1;\n");
  assert.equal(existsSync(join(result.root, ".env.local")), false);
  assert.equal(existsSync(join(result.root, "mobile-app/.env")), false);
  write(root, ".env.local", "NEXT_PUBLIC_EXAMPLE=after\n");
  write(root, ".env.development.local", "NEXT_PUBLIC_EXAMPLE=new\n");
  write(root, "mobile-app/.env.development", "EXPO_PUBLIC_EXAMPLE=new\n");
  assert.equal(runtimeSourceDigest(root), result.digest);
  assert.doesNotThrow(() => result.assertCurrent());
  assert.equal(existsSync(join(result.root, ".env.local")), false);
  assert.equal(existsSync(join(result.root, ".env.development.local")), false);
  assert.equal(existsSync(join(result.root, "mobile-app/.env.development")), false);
  write(root, "source.js", "export const value = 2;\n");
  assert.equal(readFileSync(join(result.root, "source.js"), "utf8"), "export const value = 1;\n");
  assert.throws(() => result.assertCurrent(), /Source changed since runtime startup/);
});

for (const change of ["addition", "edit", "removal"]) {
  test(`digest and freshness detect original source ${change}`, (t) => {
    const root = fixture(t);
    const result = snapshot(t, root);
    if (change === "addition") write(root, "new-source.js", "export const extra = true;\n");
    if (change === "edit") write(root, "source.js", "export const value = 2;\n");
    if (change === "removal") rmSync(join(root, "source.js"));
    assert.notEqual(runtimeSourceDigest(root), result.digest);
    assert.throws(() => result.assertCurrent(), /Source changed since runtime startup/);
  });
}

test("automatic root task checkpoints do not invalidate source freshness", (t) => {
  const root = fixture(t);
  write(root, "TASK_TRACKER.md", "Initial checkpoint\n");
  const result = snapshot(t, root);
  assert.equal(existsSync(join(result.root, "TASK_TRACKER.md")), false);
  write(root, "TASK_TRACKER.md", "Updated checkpoint\n");
  assert.equal(runtimeSourceDigest(root), result.digest);
  assert.doesNotThrow(() => result.assertCurrent());
  rmSync(join(root, "TASK_TRACKER.md"));
  assert.equal(runtimeSourceDigest(root), result.digest);
  write(root, "TASK_TRACKER.md", "Recreated checkpoint\n");
  assert.doesNotThrow(() => result.assertCurrent());
  write(root, "src/TASK_TRACKER.md", "Application content\n");
  assert.throws(() => result.assertCurrent(), /Source changed/);
});

test("generated evidence and framework output do not invalidate source freshness", (t) => {
  const root = fixture(t);
  const result = snapshot(t, root);
  for (const name of ["docs/specs/evidence/run.json", ".next/cache/data", "mobile-app/.expo/state.json", "coverage/report.json"]) {
    write(root, name, "generated\n");
  }
  assert.equal(runtimeSourceDigest(root), result.digest);
  assert.doesNotThrow(() => result.assertCurrent());
  assert.equal(existsSync(join(result.root, "docs/specs/evidence/run.json")), false);
});

test("source symlinks are rejected even when pointing inside the project", (t) => {
  const root = fixture(t);
  symlinkSync("source.js", join(root, "linked.js"));
  assert.throws(() => createRuntimeSnapshot({ projectRoot: root }), /Runtime source must be a regular project file/);
});

test("dangling source symlinks are rejected", (t) => {
  const root = fixture(t);
  symlinkSync("missing.js", join(root, "dangling.js"));
  let result;
  t.after(() => result?.dispose());
  assert.throws(() => {
    result = createRuntimeSnapshot({ projectRoot: root });
  }, /Runtime source must be a regular project file/);
});

test("dispose removes only the snapshot and is safe to repeat", (t) => {
  const root = fixture(t);
  write(root, "node_modules/example/index.js", "dependency\n");
  write(root, "mobile-app/node_modules/example/index.js", "mobile dependency\n");
  const result = snapshot(t, root);
  assert.equal(readFileSync(join(result.root, "node_modules/example/index.js"), "utf8"), "dependency\n");
  result.dispose();
  assert.equal(existsSync(result.root), false);
  assert.doesNotThrow(() => result.dispose());
  assert.equal(readFileSync(join(root, "source.js"), "utf8"), "export const value = 1;\n");
  assert.equal(readFileSync(join(root, "node_modules/example/index.js"), "utf8"), "dependency\n");
  assert.equal(readFileSync(join(root, "mobile-app/node_modules/example/index.js"), "utf8"), "mobile dependency\n");
});

test("failed snapshot creation cleans its partial temporary directory", (t) => {
  const root = fixture(t);
  const isolatedTmp = join(root, "isolated-tmp");
  mkdirSync(isolatedTmp);
  symlinkSync("source.js", join(root, "z-linked.js"));
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const { createRuntimeSnapshot } = await import(process.argv[1]);
    try { createRuntimeSnapshot({ projectRoot: process.argv[2] }); process.exitCode = 2; }
    catch (error) {
      if (!/Runtime source must be a regular project file/.test(error.message)) throw error;
    }
  `, moduleUrl, root], {
    encoding: "utf8",
    env: { ...process.env, TMPDIR: isolatedTmp, TMP: isolatedTmp, TEMP: isolatedTmp },
    timeout: 10000,
  });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(readdirSync(isolatedTmp), []);
});
