import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
const baseConfig = require("../../jest.config.js");
const fixture = "src/__tests__/fixtures/msw-lifecycle.fixture.ts";
const serverOverride = process.env.JEST_MSW_SERVER_MODULE;
const config = {
  ...baseConfig,
  rootDir: root,
  testRegex: "msw-lifecycle\\.fixture\\.ts$",
  testPathIgnorePatterns: ["/node_modules/"],
  moduleNameMapper: {
    ...(serverOverride
      ? { "^\\./__tests__/mocks/server$": serverOverride }
      : {}),
    ...baseConfig.moduleNameMapper,
  },
};

// A passing assertion inside Jest cannot detect a crash after environment
// teardown. Assert the real child process exits cleanly after MSW handles HTTP.
for (const environment of ["node", "jsdom"]) {
  for (const timers of ["real", "fake"]) {
    test(`MSW ${environment} teardown exits cleanly with ${timers} timers`, () => {
      const result = spawnSync(
        process.execPath,
        [
          path.join(root, "node_modules/jest/bin/jest.js"),
          "--config",
          JSON.stringify(config),
          "--runInBand",
          "--watchman=false",
          "--env",
          environment,
          "--runTestsByPath",
          fixture,
        ],
        {
          cwd: root,
          env: { ...process.env, MSW_LIFECYCLE_TIMERS: timers },
          encoding: "utf8",
          timeout: 15000,
          maxBuffer: 1024 * 1024,
        },
      );
      assert.ifError(result.error);
      assert.equal(result.signal, null);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(
        stripVTControlCharacters(result.stderr),
        /Tests:\s+1 passed, 1 total/,
      );
    });
  }
}
