import assert from "node:assert/strict";
import { test } from "node:test";
import { markArrival } from "../dogfood-sweep.mjs";
import {
  expandDynamic,
  parseAccessibilityScreen,
  selectRoutes,
  summarizeSweep,
  validateSeedDocument,
} from "../verification-sweep-contract.mjs";

test("seed documents must be objects", () => {
  for (const value of [null, [], "seed", 1, true]) {
    assert.throws(() => validateSeedDocument(value), /object/i);
  }
  const seed = { "/items/[id]": "a" };
  assert.equal(validateSeedDocument(seed), seed);
});

test("dynamic routes validate every parameter and encode each segment", () => {
  const routes = ["/", "/items/[id]", "/teams/[team]/items/[id]"];
  assert.deepEqual(
    expandDynamic(routes, {
      "/items/[id]": "a/b ?#",
      "/teams/[team]/items/[id]": { team: "alpha", id: 42 },
    }),
    {
      expanded: [
        { route: "/", pattern: "/" },
        { route: "/items/a%2Fb%20%3F%23", pattern: "/items/[id]" },
        { route: "/teams/alpha/items/42", pattern: "/teams/[team]/items/[id]" },
      ],
      unseeded: [],
    },
  );
});

test("missing and malformed route parameters remain unmeasured", () => {
  const pattern = "/items/[id]";
  for (const value of [
    undefined,
    null,
    {},
    [],
    "",
    "  ",
    false,
    1.5,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.deepEqual(expandDynamic([pattern], { [pattern]: value }), {
      expanded: [],
      unseeded: [pattern],
    });
  }
  const multiple = "/teams/[team]/items/[id]";
  for (const value of ["scalar", { team: "a" }, { team: "a", id: [] }]) {
    assert.deepEqual(
      expandDynamic([multiple], { [multiple]: value }).unseeded,
      [multiple],
    );
  }
});

test("catch-all parameters require arrays and encode individual segments", () => {
  assert.deepEqual(
    expandDynamic(["/docs/[...slug]", "/help/[[...slug]]"], {
      "/docs/[...slug]": { slug: ["one/two", "three"] },
      "/help/[[...slug]]": { slug: [] },
    }).expanded,
    [
      { route: "/docs/one%2Ftwo/three", pattern: "/docs/[...slug]" },
      { route: "/help", pattern: "/help/[[...slug]]" },
    ],
  );
  for (const value of [[], "a", ["a", ""], ["a", {}]]) {
    assert.deepEqual(
      expandDynamic(["/docs/[...slug]"], {
        "/docs/[...slug]": { slug: value },
      }).unseeded,
      ["/docs/[...slug]"],
    );
  }
});

test("route selection rejects unknown routes and preserves the inventory", () => {
  const all = ["/a", "/b"];
  assert.deepEqual(selectRoutes(all, ["/b", "/b"]), ["/b"]);
  assert.deepEqual(all, ["/a", "/b"]);
  assert.throws(() => selectRoutes(all, ["/unknown"]), /unknown/i);
});

test("accessibility input rejects malformed trees and labels", () => {
  for (const raw of [
    "",
    "oops",
    "null",
    "{}",
    "[null]",
    "[[]]",
    '[{"AXLabel":42}]',
    '[{"AXValue":{}}]',
  ]) {
    assert.deepEqual(parseAccessibilityScreen(raw), {
      elements: 0,
      texts: [],
      chars: 0,
      tree: [],
    });
  }
  assert.deepEqual(
    parseAccessibilityScreen(
      '[{"AXLabel":"Profile"},{"AXValue":"user@example.test"}]',
    ).texts,
    ["Profile", "user@example.test"],
  );
});

test("sweep success requires the full inventory and affirmative arrival", () => {
  const ok = (pattern) => ({ pattern, arrived: true, ok: true });
  assert.equal(summarizeSweep(["/a", "/b"], [ok("/a"), ok("/b")]).passed, true);
  const partial = summarizeSweep(["/a", "/b"], [ok("/a")]);
  assert.equal(partial.passed, false);
  assert.deepEqual(partial.unmeasured, ["/b"]);
  assert.equal(summarizeSweep([], []).passed, false);
  assert.equal(summarizeSweep(["/a"], []).passed, false);
  for (const arrived of [null, undefined, false]) {
    assert.equal(
      summarizeSweep(["/a"], [{ pattern: "/a", ok: true, arrived }]).passed,
      false,
    );
  }
});

test("a successful retry cannot erase an earlier failed observation", () => {
  const failed = { pattern: "/a", arrived: false, ok: false };
  const report = summarizeSweep(
    ["/a"],
    [failed, { pattern: "/a", arrived: true, ok: true }],
  );
  assert.equal(report.passed, false);
  assert.deepEqual(report.failing, [failed]);
  assert.equal(
    summarizeSweep(
      ["/a"],
      [
        { pattern: "/a", arrived: true, ok: true },
        { pattern: "/unknown", arrived: true, ok: true },
      ],
    ).passed,
    false,
  );
});

test("arrival requires two distinct content lines", () => {
  const result = {
    route: "/a",
    landedOn: "/a",
    lines: ["Only", "Only"],
    contentLines: ["Only", "Only"],
  };
  markArrival([result]);
  assert.equal(result.arrived, false);
  assert.deepEqual(result.ownLines, ["Only"]);
});

test("repetition on one page does not count as shared navigation", () => {
  const results = [
    {
      route: "/a",
      landedOn: "/a",
      lines: ["Repeated", "Repeated", "A detail"],
      contentLines: ["Repeated", "Repeated", "A detail"],
    },
    {
      route: "/b",
      landedOn: "/b",
      lines: ["B title", "B detail"],
      contentLines: ["B title", "B detail"],
    },
    {
      route: "/c",
      landedOn: "/c",
      lines: ["C title", "C detail"],
      contentLines: ["C title", "C detail"],
    },
  ];
  const chrome = markArrival(results);
  assert.equal(chrome.has("Repeated"), false);
  assert.equal(results[0].arrived, true);
});

test("arrival fails when the destination is absent or unexpected", () => {
  for (const landedOn of [undefined, null, "", "/elsewhere"]) {
    const result = {
      route: "/wanted",
      landedOn,
      lines: ["Page title", "Page detail"],
      contentLines: ["Page title", "Page detail"],
    };
    markArrival([result]);
    assert.equal(result.arrived, false);
    assert.match(result.arrivalNote, landedOn ? /redirected/ : /not observed/);
  }
});

test("arrival normalizes lines and excludes navigation shared across pages", () => {
  const results = [
    {
      route: "/a",
      landedOn: "/a",
      lines: ["Nav", " A title ", "A detail", "", " ", null, 7],
      contentLines: [" A title ", "A detail", "", " ", null, 7],
    },
    {
      route: "/b",
      landedOn: "/b",
      lines: ["Nav", "B title", "B detail"],
      contentLines: ["B title", "B detail"],
    },
    { route: "/c", landedOn: "/c", lines: ["Nav", "Nav"], contentLines: [] },
  ];
  markArrival(results);
  assert.deepEqual(results[0].ownLines, ["A title", "A detail"]);
  assert.equal(results[0].arrived, true);
  assert.equal(results[1].arrived, true);
  assert.equal(results[2].arrived, false);
});

test("login aliases still require distinct page content", () => {
  for (const [route, landedOn] of [
    ["/login", "/auth/login"],
    ["/auth/login", "/login"],
  ]) {
    const result = {
      route,
      landedOn,
      lines: ["Sign in", "Email address"],
      contentLines: ["Sign in", "Email address"],
    };
    markArrival([result]);
    assert.equal(result.arrived, true);
    result.contentLines = ["Sign in", " Sign in "];
    markArrival([result]);
    assert.equal(result.arrived, false);
  }
});
