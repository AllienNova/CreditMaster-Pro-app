import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { collectPageEvidence, markArrival } from "../dogfood-sweep.mjs";

test("selftest finishes without starting an application sweep", () => {
  const result = spawnSync(process.execPath, [
    fileURLToPath(new URL("../dogfood-sweep.mjs", import.meta.url)),
    "--selftest", "--base", "https://example.invalid",
  ], {
    encoding: "utf8",
    env: { ...process.env, VERIFICATION_PASSWORD: "self-test-does-not-use-credentials" },
    timeout: 10000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /11\/11 cases correct/);
  assert.doesNotMatch(result.stdout, /routes:.*total/);
});

test("subsection navigation alone cannot prove that a page rendered", () => {
  const results = [
    {
      route: "/financial/budgets",
      landedOn: "/financial/budgets",
      lines: ["Fynvita", "Overview", "Budgets", "Transactions"],
      contentLines: [],
    },
    {
      route: "/credit",
      landedOn: "/credit",
      lines: ["Fynvita", "Overview", "Credit score", "Your score is 700"],
      contentLines: ["Credit score", "Your score is 700"],
    },
    {
      route: "/savings",
      landedOn: "/savings",
      lines: ["Fynvita", "Overview", "Savings goals", "No goals yet"],
      contentLines: ["Savings goals", "No goals yet"],
    },
  ];

  markArrival(results);

  assert.equal(results[0].arrived, false);
  assert.deepEqual(results[0].ownLines, []);
  assert.equal(results[1].arrived, true);
  assert.equal(results[2].arrived, true);
});

test("legacy body text without explicit content evidence fails closed", () => {
  const result = {
    route: "/financial/budgets",
    landedOn: "/financial/budgets",
    lines: ["Budgets", "Transactions"],
  };
  markArrival([result]);
  assert.equal(result.arrived, false);
});

test("browser arrival evidence excludes navigation and invisible content", async (t) => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const cases = [
    [
      "subsection navigation",
      '<header>Fynvita</header><main><nav>Budgets Transactions</nav><div><a href="/a">Budget overview</a><a href="/b">Recent transactions</a></div></main>',
      [],
    ],
    [
      "visible page content",
      "<nav>Overview</nav><main><h1>Budgets</h1><p>No budgets yet</p></main>",
      ["Budgets", "No budgets yet"],
    ],
    [
      "loading text split across inline elements",
      "<main><p><span>Loading</span> <span>budgets…</span></p></main>",
      ["Loading budgets…"],
    ],
    [
      "loading text in one element",
      "<main><p>Loading budgets…</p></main>",
      ["Loading budgets…"],
    ],
    ...["inline-block", "inline-flex", "inline-grid", "inline-table"].map(
      (display) => [
        `loading text split across ${display} elements`,
        `<main><p><span style="display:${display}">Loading</span><span style="display:${display}">budgets…</span></p></main>`,
        ["Loadingbudgets…"],
      ],
    ),
    ...["inline-flex", "inline-grid"].flatMap((display) => [
      [
        `loading text in CSS-inline div ${display} children`,
        `<main><div style="display:${display}"><div style="display:inline">Loading</div><div style="display:inline">budgets…</div></div></main>`,
        ["Loadingbudgets…"],
      ],
      [
        `loading text in stylesheet-inline div ${display} children`,
        `<style>.fragment {display:inline}</style><main><div style="display:${display}"><div class="fragment">Loading</div><div class="fragment">budgets…</div></div></main>`,
        ["Loadingbudgets…"],
      ],
      [
        `loading text in nested ${display} children`,
        `<header>Fynvita financial planning and budgeting</header><main><p><span style="display:${display}"><span>Loading</span><span>budgets…</span></span></p></main>`,
        ["Loadingbudgets…"],
      ],
      [
        `loading text in deeply nested ${display} children`,
        `<main><p><span style="display:${display}"><span><span>Loading</span></span><span><span>budgets…</span></span></span></p></main>`,
        ["Loadingbudgets…"],
      ],
      [
        `${display} children preserve separate outer content blocks`,
        `<main><h1><span style="display:${display}"><span>Your </span><span>budgets</span></span></h1><p><span style="display:${display}"><span>No budgets </span><span>yet</span></span></p></main>`,
        ["Your budgets", "No budgets yet"],
      ],
    ]),
    ...["inline-flex", "inline-grid"].flatMap((display) => [
      [
        `${display} main preserves its separate content blocks`,
        `<main style="display:${display};flex-direction:column"><h1>Budgets</h1><p>You have no budgets yet. Create your first budget to get started.</p></main>`,
        ["Budgets", "You have no budgets yet. Create your first budget to get started."],
      ],
      [
        `${display} wrapper preserves its separate content blocks`,
        `<main><div style="display:${display};flex-direction:column"><h1>Budgets</h1><p>You have no budgets yet. Create your first budget to get started.</p></div></main>`,
        ["Budgets", "You have no budgets yet. Create your first budget to get started."],
      ],
    ]),
    [
      "inline-block main preserves its separate content blocks",
      '<main style="display:inline-block"><h1>Budgets</h1><p>No budgets yet</p></main>',
      ["Budgets", "No budgets yet"],
    ],
    [
      "inline-block wrapper preserves its separate content blocks",
      '<main><div style="display:inline-block"><h1>Budgets</h1><p>No budgets yet</p></div></main>',
      ["Budgets", "No budgets yet"],
    ],
    [
      "inline formatting preserves distinct content blocks",
      "<main><h1>Your <strong>budgets</strong></h1><p>No <em>budgets</em> yet</p></main>",
      ["Your budgets", "No budgets yet"],
    ],
    [
      "duplicate content blocks do not prove arrival",
      "<main><p>Loading budgets…</p><p>Loading budgets…</p></main>",
      ["Loading budgets…"],
    ],
    [
      "transparent immediate parent",
      '<main><h1 style="opacity:0">Budgets</h1><p style="opacity:0">No budgets yet</p></main>',
      [],
    ],
    [
      "transparent ancestor",
      '<main style="opacity:0"><h1>Budgets</h1><p>No budgets yet</p></main>',
      [],
    ],
    [
      "hidden content",
      '<main><p hidden>Hidden one</p><p aria-hidden="true">Hidden two</p><p style="display:none">Hidden three</p><p style="visibility:hidden">Hidden four</p><aside>Sidebar</aside></main>',
      [],
    ],
    [
      "body fallback",
      "<header>Fynvita</header><nav>Overview</nav><h1>Login</h1><label>Email address</label><footer>Privacy</footer>",
      ["Login", "Email address"],
    ],
  ];
  for (const [name, html, expected] of cases) {
    await t.test(name, async () => {
      await page.setContent(html);
      const evidence = await page.evaluate(collectPageEvidence);
      assert.deepEqual(evidence.contentLines, expected);
      const result = { route: "/test", landedOn: "/test", ...evidence };
      markArrival([result]);
      assert.equal(result.arrived, expected.length >= 2);
    });
  }
});
