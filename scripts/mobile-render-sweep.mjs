#!/usr/bin/env node
/**
 * Renders every mobile screen and reports the ones that fail.
 *
 * ## What this measures, and what it does not
 *
 * The mobile app has 252 routes and 1,695 unit tests, and until now nothing
 * had ever confirmed that a given screen *renders at all*. A component test
 * mounts one screen with mocked props; it cannot catch a route that throws on
 * navigation, a missing default export, or a provider that is absent from the
 * real tree. That is the gap this closes.
 *
 * It drives the **React Native Web** export, not a native build. So:
 *
 * - "this screen throws on mount" — REAL. The error is in the screen, and it
 *   would throw on device too.
 * - "this screen rendered nothing" — REAL, with the caveat below.
 * - "this screen overflows horizontally" — INDICATIVE ONLY. RN Web maps
 *   flexbox onto CSS, and native has no document-level horizontal scroll in
 *   the same sense. Reported separately, and never as a failure.
 *
 * A native simulator pass is still the authority on layout. This is the cheap,
 * repeatable check that catches the class of defect where a screen is simply
 * broken — which is the one that had no coverage at all.
 *
 * Usage:
 *   node scripts/mobile-render-sweep.mjs --dir <export-dir> [--limit N] [--skip N]
 *   node scripts/mobile-render-sweep.mjs --selftest
 */

import { createServer } from "node:http";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};

const EXPORT_DIR = arg("dir", "/tmp/fynvita-verify/expo-web");
const LIMIT = parseInt(arg("limit", "0"), 10);
const SKIP = parseInt(arg("skip", "0"), 10);
const OUT = arg("out", "/tmp/fynvita-verify/mobile-render-report.json");
const PORT = parseInt(arg("port", "4319"), 10);
const SETTLE_MS = 2200;

/** Routes Expo emits for its own plumbing, not screens a user reaches. */
const NOT_A_SCREEN = new Set(["_sitemap", "+not-found"]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

function collectHtml(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectHtml(full, base));
    else if (entry.endsWith(".html")) out.push("/" + relative(base, full));
  }
  return out.sort();
}

function serveStatic(root, port) {
  const server = createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let filePath = resolve(root, "." + urlPath);
    // Never serve outside the export directory.
    if (!filePath.startsWith(resolve(root))) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
    } catch {
      res.writeHead(404).end("not found");
      return;
    }
    try {
      const body = readFileSync(filePath);
      res.writeHead(200, { "content-type": MIME[extname(filePath)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server)));
}

/**
 * Decides whether a screen actually put something on the page.
 *
 * Exported and self-tested, because the whole sweep's credibility rests on it:
 * a classifier that calls everything "rendered" reads as a clean run.
 */
export function classifyRender({ text, elementCount, pageErrors }) {
  if (pageErrors.length) return "THREW";
  // An RN Web screen that mounted produces a real element tree. A white screen
  // is a handful of wrapper divs and no words.
  if (elementCount < 5) return "BLANK";
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 3) return "BLANK";
  return "RENDERED";
}

function selfTest() {
  const cases = [
    {
      name: "a screen that threw is THREW even if it painted something",
      input: { text: "Some text here", elementCount: 40, pageErrors: ["boom"] },
      expect: "THREW",
    },
    {
      name: "an empty element tree is BLANK",
      input: { text: "", elementCount: 2, pageErrors: [] },
      expect: "BLANK",
    },
    {
      name: "a tree with elements but no words is BLANK",
      input: { text: "  ", elementCount: 60, pageErrors: [] },
      expect: "BLANK",
    },
    {
      name: "one stray word is not a rendered screen",
      input: { text: "Loading", elementCount: 60, pageErrors: [] },
      expect: "BLANK",
    },
    {
      name: "real content is RENDERED",
      input: { text: "Credit Score 720 View details", elementCount: 120, pageErrors: [] },
      expect: "RENDERED",
    },
  ];
  const failures = cases.filter((c) => classifyRender(c.input) !== c.expect);
  if (failures.length) {
    console.error(
      `mobile-render-sweep self-test FAILED:\n  ${failures
        .map((f) => `${f.name} — got ${classifyRender(f.input)}`)
        .join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log(`mobile-render-sweep self-test PASSED — ${cases.length}/${cases.length} cases correct.`);
}

async function inspect(page, base, route) {
  const pageErrors = [];
  const consoleErrors = [];
  const onPageError = (err) => pageErrors.push(String(err.message ?? err).slice(0, 300));
  const onConsole = (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 300));
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);

  try {
    await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(SETTLE_MS);
    const measured = await page.evaluate(() => ({
      text: document.body?.innerText ?? "",
      elementCount: document.querySelectorAll("body *").length,
      docScrollWidth: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    return {
      route,
      verdict: classifyRender({ ...measured, pageErrors }),
      pageErrors,
      consoleErrors,
      overflowBy: Math.max(0, measured.docScrollWidth - measured.viewport),
      words: measured.text.trim().split(/\s+/).filter(Boolean).length,
    };
  } catch (error) {
    return {
      route,
      verdict: "NAVIGATION_FAILED",
      pageErrors: [String(error.message ?? error).slice(0, 300)],
      consoleErrors,
      overflowBy: 0,
      words: 0,
    };
  } finally {
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
}

async function main() {
  selfTest();

  const all = collectHtml(EXPORT_DIR).filter(
    (r) => !NOT_A_SCREEN.has(r.replace(/^\//, "").replace(/\.html$/, "")),
  );
  const shard = LIMIT ? all.slice(SKIP, SKIP + LIMIT) : all.slice(SKIP);
  if (SKIP && !shard.length) {
    throw new Error(`--skip ${SKIP} is past the end of ${all.length} routes.`);
  }
  console.log(`mobile screens: ${all.length} exported, testing ${shard.length}`);

  const server = await serveStatic(EXPORT_DIR, PORT);
  const base = `http://127.0.0.1:${PORT}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();

  const results = [];
  try {
    for (const route of shard) {
      const result = await inspect(page, base, route);
      results.push(result);
      const flag =
        result.verdict === "RENDERED"
          ? result.overflowBy > 4
            ? `OK (+${result.overflowBy}px wide)`
            : "OK"
          : result.verdict;
      console.log(`  ${flag.padEnd(22)} ${route}`);
      if (result.verdict !== "RENDERED" && result.pageErrors.length) {
        console.log(`      ${result.pageErrors[0]}`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const broken = results.filter((r) => r.verdict !== "RENDERED");
  const overflowing = results.filter((r) => r.verdict === "RENDERED" && r.overflowBy > 4);
  writeFileSync(
    OUT,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), total: results.length, results },
      null,
      2,
    ),
  );

  console.log(
    `\n${results.length} screen(s): ${results.length - broken.length} rendered, ${broken.length} did not.`,
  );
  console.log(`${overflowing.length} rendered screen(s) are wider than the viewport (indicative only — RN Web, not native).`);
  console.log(`report: ${OUT}`);
  process.exitCode = broken.length ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (process.argv.includes("--selftest")) selfTest();
  else await main();
}
