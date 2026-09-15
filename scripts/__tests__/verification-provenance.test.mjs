import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createRuntimeSnapshot } from "../verification-snapshot.mjs";
import {
  assertRuntimeProvenance,
  registerRuntimeProof,
} from "../verification-provenance.mjs";

async function fixture(t, mode = "web") {
  const projectRoot = mkdtempSync(join(tmpdir(), "fynvita-proof-source-"));
  const registryDirectory = mkdtempSync(
    join(tmpdir(), "fynvita-proof-registry-"),
  );
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  t.after(() => rmSync(registryDirectory, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet"], { cwd: projectRoot });
  writeFileSync(join(projectRoot, "source.js"), "export const value = 1;\n");
  const snapshot = createRuntimeSnapshot({ projectRoot });
  t.after(() => snapshot.dispose());
  let served;
  let beforeResponse = () => {};
  const server = createServer((request, response) => {
    beforeResponse();
    const expectedPath =
      mode === "web"
        ? `/static/verification-runtime-${proof.record.runId}.json`
        : "/";
    if (request.url !== expectedPath) {
      response.writeHead(404).end();
      return;
    }
    if (mode === "mobile")
      assert.equal(request.headers["expo-platform"], "ios");
    response.setHeader("Content-Type", "application/json");
    response.end(
      JSON.stringify(
        mode === "web"
          ? served
          : {
              extra: { expoClient: { extra: { verificationRuntime: served } } },
            },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const options = { projectRoot, mode, registryDirectory, baseUrl };
  const proof = registerRuntimeProof({ ...options, snapshot });
  t.after(() => proof.dispose());
  served = proof.record;
  return {
    ...options,
    options,
    snapshot,
    proof,
    replaceServed(value) {
      served = value;
    },
    beforeResponse(callback) {
      beforeResponse = callback;
    },
  };
}

for (const mode of ["web", "mobile"]) {
  test(`${mode} proof identifies the serving runtime and current source`, async (t) => {
    const f = await fixture(t, mode);
    assert.deepEqual(await assertRuntimeProvenance(f.options), f.proof.record);
    if (mode === "web") {
      assert.deepEqual(
        JSON.parse(
          readFileSync(
            join(
              f.snapshot.root,
              "public",
              "static",
              `verification-runtime-${f.proof.record.runId}.json`,
            ),
            "utf8",
          ),
        ),
        f.proof.record,
      );
    }
  });
}

test("rejects a different runtime even when it serves the same source", async (t) => {
  const f = await fixture(t);
  f.replaceServed({
    ...f.proof.record,
    runId: "00000000-0000-4000-8000-000000000000",
  });
  await assert.rejects(assertRuntimeProvenance(f.options), /does not match/);
});

test("rejects evidence after the original source changes", async (t) => {
  const f = await fixture(t);
  writeFileSync(join(f.projectRoot, "source.js"), "export const value = 2;\n");
  await assert.rejects(assertRuntimeProvenance(f.options), /Source changed/);
});

test("rejects a source change during the runtime request", async (t) => {
  const f = await fixture(t);
  f.beforeResponse(() =>
    writeFileSync(
      join(f.projectRoot, "source.js"),
      "export const value = 3;\n",
    ),
  );
  await assert.rejects(assertRuntimeProvenance(f.options), /Source changed/);
});

test("requires a registration for the selected server", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    assertRuntimeProvenance({ ...f.options, baseUrl: "http://127.0.0.1:1" }),
    /origin/,
  );
  f.proof.dispose();
  await assert.rejects(assertRuntimeProvenance(f.options), /registration/);
});

test("rejects a restarted runtime between the start and end of a sweep", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    assertRuntimeProvenance({
      ...f.options,
      expectedRunId: "00000000-0000-4000-8000-000000000000",
    }),
    /Runtime changed/,
  );
});

test("rejects a registration replacement during the proof request", async (t) => {
  const f = await fixture(t);
  let replacement;
  t.after(() => replacement?.dispose());
  f.beforeResponse(() => {
    replacement = registerRuntimeProof({ ...f.options, snapshot: f.snapshot });
  });
  await assert.rejects(assertRuntimeProvenance(f.options), /Runtime changed/);
});

test("rejects a runtime removed during the proof request", async (t) => {
  const f = await fixture(t);
  f.beforeResponse(() => f.proof.dispose());
  await assert.rejects(assertRuntimeProvenance(f.options), /Runtime changed/);
});

test("cleanup preserves a newer runtime registration", async (t) => {
  const f = await fixture(t);
  const replacement = registerRuntimeProof({
    ...f.options,
    snapshot: f.snapshot,
  });
  t.after(() => replacement.dispose());
  f.proof.dispose();
  assert.equal(
    JSON.parse(
      readFileSync(join(f.registryDirectory, "runtime-web.json"), "utf8"),
    ).runId,
    replacement.record.runId,
  );
  replacement.dispose();
  assert.equal(
    existsSync(join(f.registryDirectory, "runtime-web.json")),
    false,
  );
});

test("rejects nonlocal or credential-bearing origins before requesting them", async (t) => {
  const f = await fixture(t);
  for (const baseUrl of [
    "https://example.com",
    "http://user:secret@127.0.0.1",
    `${f.baseUrl}/other`,
    `${f.baseUrl}?token=value`,
  ]) {
    await assert.rejects(
      assertRuntimeProvenance({ ...f.options, baseUrl }),
      /local application origin/,
    );
  }
});
