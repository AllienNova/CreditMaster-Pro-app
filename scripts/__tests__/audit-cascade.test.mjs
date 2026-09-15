import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const script =
  process.env.AUDIT_CASCADE_SCRIPT ?? join(root, "scripts/audit-cascade.mjs");
const container =
  process.env.AUDIT_CASCADE_CONTAINER ?? "supabase_db_fynvita-verification";

function audit(args = [], targetContainer = container) {
  const result = spawnSync(
    process.execPath,
    [script, "--container", targetContainer, ...args],
    { cwd: root, encoding: "utf8", timeout: 30_000 },
  );
  assert.ifError(result.error);
  assert.equal(result.signal, null, "audit must finish without a signal");
  return result;
}

test("installed cascade covering the live schema exits successfully", () => {
  const result = audit();
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /[1-9]\d* table\(s\) hold user_id/);
  assert.match(result.stdout, /audit:cascade PASSED/);
  assert.match(
    result.stdout,
    /Runtime erasure behavior requires a separate test/,
  );
});

test("unavailable database container fails closed", () => {
  const result = audit([], `fynvita-cascade-missing-${randomUUID()}`);
  assert.equal(result.status, 1, result.stderr || result.stdout);
  assert.match(
    result.stderr,
    /audit:cascade FAILED — could not inspect the database/,
  );
  assert.doesNotMatch(result.stdout, /audit:cascade PASSED/);
});

test("missing installed cascade function fails closed", () => {
  const functionName = `cascade_missing_${randomUUID().replaceAll("-", "")}`;
  const result = audit(["--fn", functionName]);
  assert.equal(result.status, 1, result.stderr || result.stdout);
  assert.match(
    result.stderr,
    new RegExp(`no function named ${functionName} is installed`),
  );
  assert.doesNotMatch(result.stdout, /audit:cascade PASSED/);
});

for (const [description, args] of [
  ["empty", ["--fn", ""]],
  ["missing", ["--fn"]],
  ["schema qualified", ["--fn", "public.delete_user_data_cascade"]],
  ["numeric prefix", ["--fn", "123cascade"]],
  ["SQL punctuation", ["--fn", "cascade';select 1;--"]],
  ["unicode", ["--fn", "cascade_é"]],
  ["whitespace", ["--fn", "cascade function"]],
]) {
  test(`${description} function identifier is rejected before database access`, () => {
    const result = audit(args, `fynvita-cascade-missing-${randomUUID()}`);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.match(
      result.stderr,
      /--fn must be a PostgreSQL function identifier/,
    );
    assert.doesNotMatch(result.stderr, /could not inspect the database/);
    assert.doesNotMatch(result.stdout, /audit:cascade PASSED/);
  });
}
