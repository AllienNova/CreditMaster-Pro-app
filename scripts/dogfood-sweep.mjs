#!/usr/bin/env node
/**
 * Systematic dogfood sweep — every page, signed in, in a real browser.
 *
 * WHY A BROWSER AND NOT curl. A page can return 200 and still be broken: an
 * unhandled exception in a client component renders Next's error boundary with
 * a 200 status, and a failed data call shows an empty state that looks like an
 * empty account. Both are invisible to an HTTP-status sweep. This drives a real
 * Chromium, signed in with a real session, and records what the user would
 * actually see.
 *
 * WHAT IT CATCHES, per route:
 *   - HTTP status and any redirect (a protected page bouncing to /auth/login)
 *   - Next.js error overlay / error-boundary text in the DOM
 *   - console errors, deduped
 *   - failed network requests the page itself issued (4xx/5xx on its own APIs)
 *   - whether the page rendered any content at all
 *
 * Usage:
 *   node scripts/dogfood-sweep.mjs --base http://127.0.0.1:3100 \
 *     [--email <user>] [--skip N] [--limit N] [--match <substring>]
 *     [--retry-from report.json] [--out report.json]
 */

import { chromium } from "playwright";
import { createServerClient } from "@supabase/ssr";
import { apiUrl, localStatus, root, workdir } from "./verification-env.mjs";
import { assertRuntimeProvenance } from "./verification-provenance.mjs";
import { credentials, fixtures } from "./verification-seed.mjs";
import {
  readdirSync,
  statSync,
  writeFileSync,
  readFileSync,
  existsSync,
} from "fs";
import { join, resolve } from "path";
import { pathToFileURL } from "url";
import {
  expandDynamic,
  summarizeSweep,
  validateSeedDocument,
} from "./verification-sweep-contract.mjs";

const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};

const BASE = arg("base", "http://127.0.0.1:3100");
const EMAIL = arg(
  "email",
  fixtures.users.find((user) => user.role === "owner").email,
);
const LIMIT = parseInt(arg("limit", "0"), 10);
/**
 * Start at the Nth route instead of the first, so a full sweep can be run as
 * consecutive shards against a freshly started server.
 *
 * `next dev` compiles each route on demand and keeps the result, so its heap
 * grows with every route the sweep visits — measured at roughly 95 MB per
 * route on this codebase, reaching 5.4 GB by route 46 with swap 81% full.
 * Two sweeps were killed by the OS partway through before the cause was
 * identified; the browser was blamed the first time, wrongly. Recycling the
 * Playwright context does not help, because the memory is not in the browser.
 *
 * Sharding bounds the server's heap by ending its life between shards. The
 * durable fix is to dogfood a production build, which serves prebuilt routes
 * and does not grow — tracked separately, as that changes what the runtime
 * provenance guard is signing.
 */
const SKIP = parseInt(arg("skip", "0"), 10);
const OUT = arg("out", "dogfood-report.json");
const SEEDS = arg("seeds", "scripts/dogfood-seeds.json");
/**
 * Re-run only the routes that failed or warned in a previous report.
 *
 * A full sweep is ~200 page loads against a dev server, and a dev server that
 * dies partway through (OOM, or a hot-recompile triggered by editing a source
 * file mid-run) turns every remaining route into ERR_CONNECTION_REFUSED. Those
 * are infrastructure failures wearing a product failure's clothes, and the only
 * honest response is to re-measure them — not to report them, and not to quietly
 * drop them either.
 */
const RETRY_FROM = arg("retry-from");

/**
 * Sweep only routes whose path contains this substring.
 *
 * Sharding is by index, which is the right tool for "walk all 200 without
 * killing the server" and the wrong one for "I changed four screens, show me
 * those four". Finding a route's ordinal by hand to build a --skip/--limit
 * window is how a targeted re-check gets skipped instead.
 */
const MATCH = arg("match");

/** Every page route Next.js will serve, derived from the filesystem. */
function collectRoutes(dir = "src/app", prefix = "") {
  const routes = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      // Route groups `(name)` do not appear in the URL.
      const segment = /^\(.*\)$/.test(entry) ? "" : `/${entry}`;
      routes.push(...collectRoutes(full, prefix + segment));
    } else if (entry === "page.tsx" || entry === "page.js") {
      routes.push(prefix || "/");
    }
  }
  return routes;
}

const isDynamic = (r) => r.includes("[");

/**
 * Substitute real record ids into dynamic routes.
 *
 * Dynamic routes were previously skipped outright, which left seven pages
 * permanently unmeasured — and that is exactly where two stacked defects were
 * hiding on /disputes/[id]: the detail component fetched a LIST endpoint that
 * ignores its id param, and under that, the DB mapper omitted the `timeline`
 * array the UI maps over unguarded. A sweep that skips a route cannot find
 * either.
 *
 * A pattern with no seed is REPORTED as unseeded rather than silently dropped,
 * so the coverage gap stays visible instead of looking like a pass.
 */
function loadSeeds(path) {
  if (!existsSync(path)) return { seeds: {}, meta: {} };
  const raw = validateSeedDocument(JSON.parse(readFileSync(path, "utf8")));
  const entries = Object.entries(raw);
  return {
    seeds: Object.fromEntries(entries.filter(([k]) => !k.startsWith("_"))),
    meta: Object.fromEntries(entries.filter(([k]) => k.startsWith("_"))),
  };
}

/**
 * Refuse to run when the seeded rows belong to someone other than the user we
 * sign in as.
 *
 * These resources are scoped by owner and answer 404 — not 403, so existence is
 * not leaked — for another user's row. A foreign seed id therefore produces a
 * page failure that is INDISTINGUISHABLE from a broken endpoint.
 *
 * This is not hypothetical. The seeds were created for m@t.co (6ba6571a) and a
 * later run signed in as dogios@fynvita.test (0ae37503). Four pages reported
 * failures — /disputes/[id], /documents/[id], goal-detail/[id],
 * /trading/strategies/[id] — against code that was behaving exactly right, and
 * the only way to tell was to query the owner of each row by hand. A comment in
 * the seeds file already warned about this and did not prevent it, so the check
 * is mechanical now.
 *
 * Exits rather than warns: a sweep measuring the wrong user's data is worse
 * than no sweep, because its green rows are meaningless too.
 */
export function preflightSeedOwnership(meta, email) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      meta._owner ?? "",
    )
  ) {
    throw new Error("Seed metadata must declare a valid _owner user ID");
  }
  if (!meta._ownerEmail || meta._ownerEmail !== email) {
    throw new Error(
      "Seed owner email does not match the requested authenticated user",
    );
  }
}

/**
 * Arrival requires an observed destination and visible page content outside
 * navigation and application chrome. Cross-page text frequency is diagnostic
 * only: subsection links cannot prove that a page rendered its own content.
 */
/** Collect visible page content separately from navigation and application chrome. */
export function collectPageEvidence() {
  const text = document.body?.innerText ?? "";
  const normalize = (value) => [
    ...new Set(
      value
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  const excluded =
    'nav, [role="navigation"], header, [role="banner"], footer, [role="contentinfo"], aside, [hidden], [aria-hidden="true"], nextjs-portal';
  const roots = [...document.querySelectorAll('main, [role="main"]')];
  const contentRoots = roots.length ? roots : [document.body].filter(Boolean);
  const contentLines = [];
  for (const root of contentRoots) {
    let currentBlock = null;
    let blockText = "";
    const flushBlock = () => {
      const line = blockText.replace(/\s+/g, " ").trim();
      if (line) contentLines.push(line);
      blockText = "";
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!parent || parent.closest(excluded) || parent.closest("a[href]"))
        continue;
      if (parent.closest("script, style, template, noscript")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (
        ![...range.getClientRects()].some(
          (rect) => rect.width > 0 && rect.height > 0,
        )
      )
        continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.visibility === "collapse")
        continue;
      let transparent = false;
      for (let ancestor = parent; ancestor; ancestor = ancestor.parentElement) {
        if (Number(getComputedStyle(ancestor).opacity) === 0) {
          transparent = true;
          break;
        }
      }
      if (transparent) continue;
      let block = null;
      let semanticBlock = null;
      for (let ancestor = parent; ancestor; ancestor = ancestor.parentElement) {
        const display = getComputedStyle(ancestor).display;
        if (display === "inline-flex" || display === "inline-grid") {
          // Flex/grid blockification obscures a child's original display. Keep
          // explicit heading/paragraph boundaries, but merge generic children
          // conservatively so fragmented loading text cannot prove arrival.
          block = semanticBlock;
        } else if (
          display !== "contents" &&
          display !== "inline" &&
          display !== "inline-block" &&
          display !== "inline-table"
        ) {
          if (
            !semanticBlock &&
            ancestor.matches("h1,h2,h3,h4,h5,h6,p")
          ) {
            semanticBlock = ancestor;
          }
          block ??= ancestor;
        }
        if (ancestor === root) break;
      }
      block ??= root;
      if (block !== currentBlock) {
        flushBlock();
        currentBlock = block;
      }
      blockText += node.textContent ?? "";
    }
    flushBlock();
  }
  return {
    chars: text.trim().length,
    boundary:
      /Application error|Unhandled Runtime Error|client-side exception|This page could not be found/i.test(
        text,
      ),
    head: text.trim().slice(0, 100),
    lines: normalize(text).slice(0, 150),
    contentLines: [...new Set(contentLines)].slice(0, 150),
  };
}

/**
 * Horizontal overflow, measured rather than eyeballed.
 *
 * A page that overflows sideways is the most common responsive defect and the
 * one a status sweep cannot see: the route returns 200, renders its content,
 * and still forces the user to scroll horizontally to read it. This runs in the
 * page at each viewport and reports what is actually past the right edge.
 *
 * Two things keep it from crying wolf:
 *
 *   - An element inside an ancestor with `overflow-x: auto|scroll` is inside a
 *     deliberate scroller — a wide table or a carousel — and is not a defect.
 *   - Only the OUTERMOST offenders are reported. A container 200px too wide
 *     drags every descendant past the edge with it; listing all forty buries
 *     the one element to fix.
 */
export function collectOverflow() {
  const viewport = window.innerWidth;
  // Sub-pixel layout rounding routinely produces fractions of a pixel.
  const TOLERANCE = 1;
  const doc = document.documentElement;

  const describe = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls =
      typeof el.className === "string" && el.className.trim()
        ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".")
        : "";
    return `${el.tagName.toLowerCase()}${id}${cls}`.slice(0, 120);
  };

  const inDeliberateScroller = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const overflowX = getComputedStyle(p).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") return true;
    }
    return false;
  };

  /**
   * A fixed subtree cannot widen the document — `position: fixed` is out of
   * flow, so it contributes nothing to scrollWidth. Skipping only the fixed
   * element itself is not enough: its children are statically positioned and
   * were being reported as the widest offenders on the page.
   *
   * On the landing page this named a closed off-canvas nav drawer, parked
   * off-screen at left:390 and 320px wide, as a "+320px" defect while the
   * document actually scrolled 37px. The real offender was a stat row three
   * entries down the list.
   */
  const inFixedSubtree = (el) => {
    for (let p = el; p; p = p.parentElement) {
      if (getComputedStyle(p).position === "fixed") return true;
    }
    return false;
  };

  const offenders = [];
  const excluded = [];
  /**
   * Content that does not fit its own box, where the box itself stays inside
   * the viewport.
   *
   * `getBoundingClientRect()` returns the border box, not how far the content
   * inside it paints. A `text-5xl` figure in a 93px grid track keeps a 93px
   * border box while its glyphs run to 182px, so no element's right edge ever
   * crosses the viewport and the rect-based scan reports nothing — yet the
   * document scrolls, because `overflow-x: visible` lets that content widen it.
   *
   * This is what `/credit` (+65px) and `/credit-builder/age` (+18px) were
   * doing: both reported a scroll with an empty offender list through two
   * earlier rounds of fixing this detector.
   */
  const contentOverflow = [];
  // `body` itself is in the scan, not only its descendants: a margin or a
  // width set on body widens the document while no child's right edge passes
  // the viewport, which is one way a page reports a scroll and names nothing.
  for (const el of [document.body, ...document.querySelectorAll("body *")]) {
    if (!el) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    if (
      style.overflowX === "visible" &&
      // `body` always "overflows its content" when anything else does. Naming
      // it restates the page-level number instead of pointing at a fix.
      el !== document.body &&
      el.clientWidth > 0 &&
      el.scrollWidth > el.clientWidth + TOLERANCE &&
      !inFixedSubtree(el)
    ) {
      contentOverflow.push({
        el,
        overflowBy: el.scrollWidth - el.clientWidth,
      });
    }
    if (rect.right <= viewport + TOLERANCE) continue;
    if (inFixedSubtree(el)) continue; // out of flow; cannot widen the document
    const entry = { el, overflowBy: Math.round(rect.right - viewport) };
    // Kept, not dropped: if nothing else explains the scroll, a "deliberate"
    // scroller that is itself too wide is the remaining candidate.
    if (inDeliberateScroller(el)) excluded.push(entry);
    else offenders.push(entry);
  }

  const outermostOf = (list) =>
    list.filter((o) => !list.some((other) => other.el !== o.el && other.el.contains(o.el)));

  const pageOverflowBy = Math.max(0, Math.round(doc.scrollWidth - viewport));
  let outermost = outermostOf(offenders);

  // A page that scrolls sideways while naming no cause is a dead end for
  // whoever has to fix it. Two fallbacks, most specific first.
  let cause = "box";
  if (pageOverflowBy > TOLERANCE && outermost.length === 0) {
    // Content that outgrew its own box. Report the INNERMOST such elements:
    // every ancestor inherits the same overflow, and the innermost one is the
    // element whose text or figure actually does not fit.
    const innermost = contentOverflow.filter(
      (c) => !contentOverflow.some((other) => other.el !== c.el && c.el.contains(other.el)),
    );
    if (innermost.length) {
      outermost = innermost;
      cause = "content";
    } else if (excluded.length) {
      // Everything sat inside an overflow-x container, so the scroller itself
      // is what is too wide.
      outermost = outermostOf(excluded);
      cause = "scroller";
    }
  }

  return {
    viewport,
    // The honest page-level signal: can the document be scrolled sideways.
    pageOverflowBy,
    offenders: outermost
      .sort((a, b) => b.overflowBy - a.overflowBy)
      .slice(0, 8)
      .map((o) => ({
        selector: describe(o.el),
        overflowBy: o.overflowBy,
        ...(cause === "box" ? {} : { cause }),
      })),
    offenderCount: outermost.length,
  };
}

/**
 * iPhone, small tablet, and the sweep's own desktop width. Narrow first,
 * because that is where overflow shows up and where it matters most.
 */
const OVERFLOW_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

/**
 * Drives collectOverflow against pages whose correct answer is known, in a real
 * browser — the only place layout exists. Without this the detector could
 * silently return "no overflow" for every route and read as a clean sweep.
 */
async function selfTestOverflow() {
  const page = `<!doctype html><meta name=viewport content="width=device-width">
    <style>body{margin:0}</style><body>__CONTENT__</body>`;
  const CASES = [
    {
      name: "a clean page reports no overflow",
      html: `<div style="width:100%;height:50px;background:#eee">ok</div>`,
      expect: (r) => r.pageOverflowBy === 0 && r.offenders.length === 0,
    },
    {
      name: "an element past the right edge is caught and measured",
      html: `<div id="wide" style="width:900px;height:50px">too wide</div>`,
      expect: (r) => r.pageOverflowBy > 200 && r.offenders[0]?.selector.includes("#wide"),
    },
    {
      name: "a deliberate horizontal scroller is not a defect",
      html: `<div style="overflow-x:auto;width:100%"><div style="width:2000px;height:40px">table</div></div>`,
      expect: (r) => r.offenders.length === 0,
    },
    {
      name: "only the outermost offender is reported, not every descendant",
      html: `<div id="outer" style="width:900px"><div id="inner" style="width:880px">x</div></div>`,
      expect: (r) => r.offenderCount === 1 && r.offenders[0]?.selector.includes("#outer"),
    },
    {
      name: "a position:fixed overlay is viewport-anchored, not overflow",
      html: `<div style="position:fixed;left:0;top:0;width:900px;height:20px">bar</div>`,
      expect: (r) => r.offenders.length === 0,
    },
    {
      name: "a CHILD of a fixed off-canvas drawer is not overflow either",
      // The landing page's closed nav drawer: fixed, parked off-screen right,
      // with a statically-positioned child. Skipping only the fixed element
      // reported that child as the page's widest offender at +320px while the
      // document scrolled 37px.
      html: `<div style="position:fixed;top:0;right:-320px;width:320px;height:100px"><div style="padding:24px">menu</div></div>`,
      expect: (r) => r.offenders.length === 0,
    },
    {
      name: "a display:none wide element does not count",
      html: `<div style="display:none;width:900px">hidden</div>`,
      expect: (r) => r.offenders.length === 0,
    },
    {
      name: "body itself, widened, is named rather than left unexplained",
      // Scanning only `body *` left this case reporting a scroll with an empty
      // offender list — a finding nobody can act on.
      html: `<style>body{width:900px}</style><div style="height:50px">x</div>`,
      expect: (r) => r.pageOverflowBy > 200 && r.offenders[0]?.selector === "body",
    },
    {
      name: "when the scroller is the viewport, the wide child is still named",
      // `overflow-x` on the root makes every element "inside a scroller", so
      // the exclusion rule swallowed the whole page and reported no cause.
      html: `<style>html{overflow-x:auto}</style><div id="wide" style="width:900px;height:50px">x</div>`,
      expect: (r) =>
        r.pageOverflowBy > 200 &&
        r.offenders[0]?.selector.includes("#wide") &&
        r.offenders[0]?.cause === "scroller",
    },
    {
      name: "content too wide for its own box is named, though the box fits",
      // The real shape of /credit: a large figure in a narrow grid track. The
      // border box stays inside the viewport, so a rect-based scan sees
      // nothing, while the glyphs widen the document.
      //
      // `minmax(0,1fr)` is what Tailwind's `grid-cols-3` emits, and it is the
      // reason this happens at all: a plain `1fr` track carries an automatic
      // min-content floor and simply grows to fit, absorbing the overflow.
      html: `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr))">
               <div>a</div><div>b</div>
               <div id="fig" style="font-size:48px;white-space:nowrap">1234567890</div>
             </div>`,
      expect: (r) =>
        r.pageOverflowBy > 4 &&
        r.offenders[0]?.selector.includes("#fig") &&
        r.offenders[0]?.cause === "content",
    },
    {
      name: "a box-level offender still wins over a content-level one",
      // Ordering matters: when something genuinely sticks past the edge, that
      // is the fix, not the text inside it.
      html: `<div id="wide" style="width:900px"><span style="font-size:40px;white-space:nowrap">0123456789</span></div>`,
      expect: (r) =>
        r.offenders[0]?.selector.includes("#wide") && r.offenders[0]?.cause === undefined,
    },
  ];

  const browser = await chromium.launch();
  const failures = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await context.newPage();
    for (const testCase of CASES) {
      await p.setContent(page.replace("__CONTENT__", testCase.html));
      await p.waitForTimeout(50);
      const result = await p.evaluate(collectOverflow);
      if (!testCase.expect(result)) {
        failures.push(`${testCase.name} — got ${JSON.stringify(result)}`);
      }
    }
  } finally {
    await browser.close();
  }

  if (failures.length) {
    console.error(
      `dogfood-sweep overflow self-test FAILED:\n  ${failures.join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log(
    `dogfood-sweep overflow self-test PASSED — ${CASES.length}/${CASES.length} cases correct.`,
  );
}

/** Time for reflow after a resize. Charts and grids re-measure asynchronously. */
const OVERFLOW_SETTLE_MS = 400;

/**
 * A few pixels of horizontal scroll is layout rounding, not a defect worth a
 * developer's afternoon. Anything past this is visible to a user as a sideways
 * drag on a page that should not have one.
 */
const OVERFLOW_TOLERANCE_PX = 4;

/**
 * Routes per browser context before it is recycled. Low enough that the run
 * survives on a machine also hosting Docker and the dev server; high enough
 * that the recycle cost stays negligible against 204 routes.
 */
const CONTEXT_RECYCLE_EVERY = 40;

const CHROME_SHARE = 0.6;
const OWN_LINES_REQUIRED = 2;

/**
 * Both entry points to the sign-in screen. /login redirecting to /auth/login
 * is the app working, not a bounce — used by the failure check below and by
 * the arrival check above, which must agree on what counts as an alias.
 */
const LOGIN_ROUTES = new Set(["/auth/login", "/login"]);

export function markArrival(results) {
  const uniqueLines = (result) => [
    ...new Set(
      (result.lines ?? [])
        .filter((line) => typeof line === "string")
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  const freq = new Map();
  for (const result of results) {
    for (const line of uniqueLines(result))
      freq.set(line, (freq.get(line) ?? 0) + 1);
  }
  const chromeAt = Math.max(2, Math.ceil(results.length * CHROME_SHARE));
  const chrome = new Set(
    [...freq.entries()].filter(([, n]) => n >= chromeAt).map(([line]) => line),
  );
  for (const result of results) {
    const own = uniqueLines({ lines: result.contentLines ?? [] });
    result.ownLines = own.slice(0, 8);
    if (typeof result.landedOn !== "string" || !result.landedOn) {
      result.arrived = false;
      result.arrivalNote = "destination was not observed";
      continue;
    }
    const here = result.landedOn.replace(/\/$/, "");
    const asked = result.route.replace(/\/$/, "");
    const aliased = LOGIN_ROUTES.has(here) && LOGIN_ROUTES.has(asked);
    if (here !== asked && !aliased) {
      result.arrived = false;
      result.arrivalNote = `redirected to ${result.landedOn}`;
      continue;
    }
    result.arrived = own.length >= OWN_LINES_REQUIRED;
    if (!result.arrived)
      result.arrivalNote =
        "no explicit page content or insufficient distinct content";
    else delete result.arrivalNote;
  }
  return chrome;
}

/**
 * Proves the arrival check can tell the two cases apart before it is trusted
 * on 204 real routes — the same discipline the other audit gates use.
 */
/**
 * A cancelled request is not a failed one.
 *
 * React StrictMode mounts every effect twice in dev, so a component that
 * correctly aborts its in-flight read on cleanup — the AbortController pattern
 * this codebase uses deliberately — emits `net::ERR_ABORTED` on EVERY page
 * load. That is the abort working, and it says nothing whatever about the
 * server: no request reached it, so no verdict about it is available.
 *
 * Reported separately rather than dropped, and ONLY this one error text is
 * reclassified: a refused connection, a DNS failure, a timeout and a bare
 * `net::ERR_FAILED` all still fail the route. A page that also failed to
 * render its own content still fails on the arrival check regardless.
 */
export function classifyRequestFailure(errorText) {
  return /net::ERR_ABORTED/.test(errorText ?? "") ? "cancelled" : "failed";
}

/**
 * A 4xx is not automatically a defect:
 *
 *   - **402 / 403 — a denial, judged by judgeDenial below.** A plan
 *     entitlement saying no is the behaviour we want (`/credit-builder/freeze`
 *     on a free account gets 403 from `/api/credit-monitoring/alerts` and says
 *     "Identity alerts are not included on your plan"). An RBAC regression and
 *     mfa_required arrive with the same status (api-guard.ts), so the status
 *     alone proves nothing either way.
 *   - **401 — NOT a decision.** The sweep is signed in. A 401 means the
 *     session broke or the route rejects a valid bearer, which is exactly the
 *     class of bug this sweep exists to find. Stays a failure.
 *   - **404 / 5xx** — the page asked for something that does not exist, or the
 *     server fell over. Always a failure.
 */
export function classifyResponseStatus(status) {
  if (status < 400) return "ok";
  if (status === 402 || status === 403) return "denial";
  return "failed";
}

/**
 * The denials a signed-in account of each role is expected to meet while the
 * sweep reads every screen, as "<api path>::<permission>". Declared here, not
 * derived from rbac.ts: derived, a permission removed from a role by mistake
 * would read as expected, which is the regression this list exists to catch.
 * Add an entry only with the screen that meets it saying so to the user.
 */
export const EXPECTED_DENIALS = {
  user: ["/api/credit-monitoring/alerts::credit:alerts"],
};

/**
 * Is a 402/403 one this account's role is declared to meet? `body` is the
 * parsed response (null when it was not JSON); `declared` is a table shaped
 * like EXPECTED_DENIALS. mfa_required always fails: the sweep signs in with a
 * session that has met MFA, so the gate refusing it means the session or the
 * gate is broken. Anything not declared fails.
 */
export function judgeDenial({ status, path, body, role }, declared) {
  const error = typeof body?.error === "string" ? body.error : "";
  const message = typeof body?.message === "string" ? body.message : "";
  if (error === "mfa_required") {
    return { expected: false, why: "mfa_required: the signed-in session did not satisfy MFA" };
  }
  const permission = status === 403 ? /^Missing required permission: (\S+)$/.exec(message)?.[1] : undefined;
  if (permission) {
    return (declared[role] ?? []).includes(`${path}::${permission}`)
      ? { expected: true, why: permission }
      : { expected: false, why: `undeclared denial of ${permission} for role ${role}` };
  }
  return { expected: false, why: `undeclared ${status}${message ? `: ${message.slice(0, 80)}` : error ? `: ${error}` : ""}` };
}

/** How long a denial's body may take to arrive before the denial fails unread. */
const DENIAL_BODY_TIMEOUT_MS = 10_000;

/**
 * `{ value }` once `promise` settles (`value` is null if it rejected), or
 * `{ timedOut: true }` if `ms` pass first. A body that never finishes must
 * fail its route, not hang the sweep.
 */
export function settleWithin(promise, ms) {
  let timer;
  const timeout = new Promise((done) => {
    timer = setTimeout(() => done({ timedOut: true }), ms);
  });
  return Promise.race([
    promise.then((value) => ({ value }), () => ({ value: null })),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

/** The browser logs its own error line for a 402/403; judged once, by its response. */
export function isDenialConsoleEcho(text) {
  return /Failed to load resource:.*status of (402|403)\b/.test(text ?? "");
}

function selfTestResponseClassification() {
  const cases = [
    // Judged by judgeDenial, on its body.
    [403, "denial"],
    [402, "denial"],
    // The sweep is signed in; a 401 means the session broke or the route
    // rejects a valid bearer. That is the bug this sweep exists to find.
    [401, "failed"],
    [404, "failed"],
    [400, "failed"],
    [409, "failed"],
    [500, "failed"],
    [503, "failed"],
    [200, "ok"],
    [204, "ok"],
    [302, "ok"],
    [399, "ok"],
  ];
  const failures = [];
  for (const [input, want] of cases) {
    const got = classifyResponseStatus(input);
    if (got !== want) {
      failures[failures.length] = `${input}: want ${want}, got ${got}`;
    }
  }
  const echoes = [
    ["Failed to load resource: the server responded with a status of 403 (Forbidden)", true],
    ["Failed to load resource: the server responded with a status of 402 (Payment Required)", true],
    ["Failed to load resource: the server responded with a status of 401 (Unauthorized)", false],
    ["Failed to load resource: the server responded with a status of 404 (Not Found)", false],
    ["Failed to load resource: the server responded with a status of 4030 (Nonsense)", false],
    ["TypeError: Cannot read properties of undefined", false],
    [undefined, false],
  ];
  for (const [input, want] of echoes) {
    const got = isDenialConsoleEcho(input);
    if (got !== want) {
      failures[failures.length] = `echo ${JSON.stringify(input)}: want ${want}, got ${got}`;
    }
  }
  if (failures.length) {
    console.error(
      `dogfood-sweep response-classification self-test FAILED:\n  ${failures.join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log(
    `dogfood-sweep response-classification self-test PASSED — ${cases.length + echoes.length}/${cases.length + echoes.length} cases correct.`,
  );
}

async function selfTestDenials() {
  const permissionDenied = (permission) => ({
    error: "Forbidden",
    message: `Missing required permission: ${permission}`,
  });
  const alerts = "/api/credit-monitoring/alerts";
  // The judge's own table, not EXPECTED_DENIALS: these cases test the rule,
  // and the sweep's real table can grow or shrink without touching them.
  const declared = { user: [`${alerts}::credit:alerts`] };
  const cases = [
    ["a declared plan denial", { status: 403, path: alerts, body: permissionDenied("credit:alerts"), role: "user" }, true],
    ["the same denial for a role that should have it", { status: 403, path: alerts, body: permissionDenied("credit:alerts"), role: "premium" }, false],
    ["a permission the role should have (an RBAC regression)", { status: 403, path: "/api/credit/report", body: permissionDenied("credit:read"), role: "user" }, false],
    ["the declared permission on another route", { status: 403, path: "/api/credit/report", body: permissionDenied("credit:alerts"), role: "user" }, false],
    ["mfa_required, always", { status: 403, path: alerts, body: { error: "mfa_required", message: "Complete multi-factor authentication to continue." }, role: "user" }, false],
    ["a role check", { status: 403, path: "/api/admin/users", body: { error: "Forbidden", message: "Requires admin role or higher" }, role: "user" }, false],
    ["a 402", { status: 402, path: "/api/ai/chat", body: { error: "Insufficient credits" }, role: "user" }, false],
    ["a 403 with no body", { status: 403, path: alerts, body: null, role: "user" }, false],
    ["a 402 that borrows the permission wording", { status: 402, path: alerts, body: permissionDenied("credit:alerts"), role: "user" }, false],
    // Only the guard's own message (api-guard.ts) names a permission.
    ["a message that quotes the wording", { status: 403, path: alerts, body: { error: "Forbidden", message: "Upstream said: Missing required permission: credit:alerts" }, role: "user" }, false],
    ["a message that goes on past the permission", { status: 403, path: alerts, body: { error: "Forbidden", message: "Missing required permission: credit:alerts and plan" }, role: "user" }, false],
  ];
  const failures = cases
    .filter(([, input, want]) => judgeDenial(input, declared).expected !== want)
    .map(([name, , want]) => `${name}: want expected=${want}`);
  // The reason is what the operator reads: a failed MFA is named as one.
  const mfa = judgeDenial({ status: 403, path: alerts, body: { error: "mfa_required" }, role: "user" }, declared);
  if (!mfa.why.startsWith("mfa_required")) failures.push(`mfa_required named as: ${mfa.why}`);
  // A denial's body is read with a deadline: one that never finishes fails
  // its route rather than hanging the sweep.
  const bodies = [
    ["a body that never arrives", () => new Promise(() => {}), { timedOut: true }],
    ["a body that arrives", () => Promise.resolve({ error: "Forbidden" }), { value: { error: "Forbidden" } }],
    ["a body that is not JSON", () => Promise.reject(new SyntaxError("Unexpected token")), { value: null }],
  ];
  for (const [name, body, want] of bodies) {
    const got = await settleWithin(body(), 20);
    if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: want ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  if (failures.length) {
    console.error(`dogfood-sweep denial self-test FAILED:\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  const total = cases.length + bodies.length;
  console.log(`dogfood-sweep denial self-test PASSED — ${total}/${total} cases correct.`);
}

function selfTestRequestClassification() {
  const cases = [
    ["net::ERR_ABORTED", "cancelled"],
    ["net::ERR_ABORTED; maybe frame was detached?", "cancelled"],
    ["net::ERR_CONNECTION_REFUSED", "failed"],
    ["net::ERR_NAME_NOT_RESOLVED", "failed"],
    ["net::ERR_FAILED", "failed"],
    ["net::ERR_CONNECTION_TIMED_OUT", "failed"],
    ["Request failed", "failed"],
    [undefined, "failed"],
    ["", "failed"],
  ];
  const failures = [];
  for (const [input, want] of cases) {
    const got = classifyRequestFailure(input);
    if (got !== want) {
      failures[failures.length] = `${JSON.stringify(input)}: want ${want}, got ${got}`;
    }
  }
  if (failures.length) {
    console.error(
      `dogfood-sweep request-classification self-test FAILED:\n  ${failures.join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log(
    `dogfood-sweep request-classification self-test PASSED — ${cases.length}/${cases.length} cases correct.`,
  );
}

function selfTestArrival() {
  const nav = ["Fynvita", "Overview", "Credit", "Financial", "Sign Out"];
  const rows = [];
  // Routes that all share the nav and add content of their own.
  for (let i = 0; i < 6; i++) {
    rows.push({
      route: `/real-${i}`,
      landedOn: `/real-${i}`,
      lines: [...nav, `Heading ${i}`, `Detail ${i}`],
      contentLines: [`Heading ${i}`, `Detail ${i}`],
    });
  }
  const cases = [
    // Nav and nothing else: reached the URL, showed nothing of itself.
    {
      route: "/chrome-only-a",
      landedOn: "/chrome-only-a",
      lines: [...nav],
      want: false,
    },
    {
      route: "/chrome-only-b",
      landedOn: "/chrome-only-b",
      lines: [...nav, "Loading"],
      want: false,
    },
    // Bounced elsewhere and rendered THAT page in full. Rich, and still not
    // the screen that was asked for — the /admin case.
    {
      route: "/admin",
      landedOn: "/dashboard?error=unauthorized",
      lines: [...nav, "Your dashboard", "Net worth", "Recent activity"],
      want: false,
    },
    // A trailing slash is the same page.
    {
      route: "/real-x",
      landedOn: "/real-x/",
      lines: [...nav, "Alpha", "Beta"],
      contentLines: ["Alpha", "Beta"],
      want: true,
    },
    // /login -> /auth/login is an alias, not a bounce.
    {
      route: "/login",
      landedOn: "/auth/login",
      lines: [...nav, "Welcome Back", "Email"],
      contentLines: ["Welcome Back", "Email"],
      want: true,
    },
  ];
  rows.push(...cases);

  markArrival(rows);
  const failures = [];
  for (const r of rows) {
    const c = cases.find((x) => x.route === r.route);
    const expected = c ? c.want : true;
    if (r.arrived !== expected) {
      failures.push(
        `${r.route}: expected arrived=${expected}, got ${r.arrived} (${r.arrivalNote ?? "-"})`,
      );
    }
  }
  if (failures.length) {
    console.error(
      `dogfood-sweep arrival self-test FAILED:\n  ${failures.join("\n  ")}`,
    );
    process.exit(1);
  }
  console.log(
    `dogfood-sweep arrival self-test PASSED — ${rows.length}/${rows.length} cases correct.`,
  );
}

export async function verifyBrowserIdentity(context, meta, email, status) {
  const cookies = await context.cookies();
  const client = createServerClient(apiUrl, status.ANON_KEY, {
    cookies: {
      getAll: () => cookies,
      setAll: () => {
        throw new Error(
          "Browser session changed during verification; sign in again",
        );
      },
    },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user)
    throw new Error("Browser session could not be verified by local Supabase");
  if (data.user.email !== email || data.user.email !== meta._ownerEmail) {
    throw new Error("Verified browser identity does not match seed owner");
  }
  if (data.user.id !== meta._owner) {
    throw new Error("Verified browser user ID does not match seed owner");
  }
  // The role the denials are judged against, read as the API guard reads it.
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();
  if (profileError || typeof profile?.role !== "string") {
    throw new Error("Signed-in user's role could not be read; denials cannot be judged without it");
  }
  return { id: data.user.id, email: data.user.email, role: profile.role, verified: true };
}

// Each route owns a page so navigation cannot attribute the previous route's
// cancelled requests to the next one. Cookies remain in the shared context.
export async function inspectRoute(
  context,
  { route, pattern },
  {
    base,
    role,
    timeoutMs = 30_000,
    minObservationMs = 2_500,
    settleMs = 500,
    denialBodyTimeoutMs = DENIAL_BODY_TIMEOUT_MS,
  },
) {
  const page = await context.newPage();
  const consoleErrors = [];
  const failedRequests = [];
  const cancelledRequests = [];
  const expectedDenials = [];
  const pendingDenials = [];
  const problems = [];
  const relativeUrl = (url) => url.replace(base, "").slice(0, 160);
  const onConsole = (message) => {
    if (message.type() !== "error") return;
    const text = message.text().slice(0, 300);
    if (isDenialConsoleEcho(text)) return;
    consoleErrors.push(text);
  };
  const onPageError = (error) => {
    consoleErrors.push(`Unhandled page error: ${error.message.slice(0, 300)}`);
  };
  const onRequestFailed = (request) => {
    const errorText = request.failure()?.errorText ?? "Request failed";
    const entry = `${errorText} ${relativeUrl(request.url())}`;
    if (classifyRequestFailure(errorText) === "cancelled") {
      cancelledRequests[cancelledRequests.length] = entry;
      return;
    }
    failedRequests[failedRequests.length] = entry;
  };
  const appOrigin = new URL(base).origin;
  const onResponse = (response) => {
    const status = response.status();
    const kind = classifyResponseStatus(status);
    if (kind === "ok") return;
    const url = new URL(response.url());
    const entry = `${status} ${relativeUrl(response.url())}`;
    // Only the app's own API is judged. Another origin's 402/403 is a resource
    // the page failed to load, whatever its body says.
    if (kind === "failed" || url.origin !== appOrigin) {
      failedRequests.push(entry);
      return;
    }
    pendingDenials.push(
      settleWithin(response.json(), denialBodyTimeoutMs).then(({ value, timedOut }) => {
        if (timedOut) {
          failedRequests.push(`${entry} — body not read within ${denialBodyTimeoutMs}ms`);
          return;
        }
        const verdict = judgeDenial({ status, path: url.pathname, body: value, role }, EXPECTED_DENIALS);
        if (verdict.expected) expectedDenials.push(entry);
        else failedRequests.push(`${entry} — ${verdict.why}`);
      }),
    );
  };
  const stopObserving = () => {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("requestfailed", onRequestFailed);
    page.off("response", onResponse);
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);
  page.on("response", onResponse);
  let status = null;
  let body = { chars: 0, boundary: false, head: "", lines: [], contentLines: [] };
  try {
    try {
      const response = await page.goto(`${base}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      status = response?.status() ?? null;
    } catch (error) {
      problems.push(`navigation: ${error.message.slice(0, 200)}`);
    }
    const observationStarted = Date.now();
    const deadline = observationStarted + timeoutMs;
    let previousContent = null;
    let stableSince = observationStarted;
    let settled = false;
    while (Date.now() <= deadline) {
      try {
        body = await page.evaluate(collectPageEvidence);
      } catch (error) {
        problems.push(`page evaluate failed: ${error.message.slice(0, 120)}`);
        break;
      }
      const now = Date.now();
      const content = JSON.stringify(body.contentLines);
      if (content !== previousContent) {
        previousContent = content;
        stableSince = now;
      }
      if (
        body.contentLines.length >= OWN_LINES_REQUIRED &&
        now - observationStarted >= minObservationMs &&
        now - stableSince >= settleMs
      ) {
        settled = true;
        break;
      }
      await page.waitForTimeout(Math.min(100, Math.max(1, deadline - now)));
    }
    if (!settled) problems.push(`page content did not settle within ${timeoutMs}ms`);
    const landedOn = page.url().replace(base, "");
    if (new URL(page.url()).pathname.startsWith("/auth/login") && !LOGIN_ROUTES.has(route)) {
      problems.push("redirected to login");
    }
    if (status && status >= 400) problems.push(`http ${status}`);
    if (body.boundary) problems.push("error boundary rendered");
    if (body.chars < 25) problems.push(`near-empty body (${body.chars} chars)`);

    // Layout is measured after content settles, so a chart that widens its
    // container on render is caught rather than missed by measuring too early.
    // Narrow viewports first; the page is restored to the sweep's own width so
    // nothing downstream inherits a phone-sized window.
    const overflow = {};
    for (const viewport of OVERFLOW_VIEWPORTS) {
      try {
        await page.setViewportSize(viewport);
        await page.waitForTimeout(OVERFLOW_SETTLE_MS);
        let measured = await page.evaluate(collectOverflow);

        // Resizing an already-rendered page is fast but not always faithful:
        // a component that measured itself at one width may not recompute, and
        // the page reports a scroll a real user never sees. /tax did exactly
        // this — 29px after a 390->768 resize, and completely clean when loaded
        // at 768 directly. So every hit is re-checked with a fresh navigation
        // at that viewport, and only a finding that survives is reported.
        if (measured.pageOverflowBy > OVERFLOW_TOLERANCE_PX) {
          await page.goto(`${base}${route}`, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page.waitForTimeout(minObservationMs);
          measured = await page.evaluate(collectOverflow);
          measured.confirmedByReload = true;
        }

        overflow[viewport.width] = measured;
        if (measured.pageOverflowBy > OVERFLOW_TOLERANCE_PX) {
          const worst = measured.offenders[0];
          problems.push(
            `horizontal overflow at ${viewport.width}px: page scrolls ${measured.pageOverflowBy}px` +
              (worst
                ? ` — widest of ${measured.offenderCount}: ${worst.selector} (+${worst.overflowBy}px${worst.cause ? `, ${worst.cause}` : ""})`
                : ""),
          );
        }
      } catch (error) {
        problems.push(
          `overflow measurement failed at ${viewport.width}px: ${error.message.slice(0, 120)}`,
        );
      }
    }

    // The observation window closes here: with the listeners off, nothing can
    // join pendingDenials, so every denial the route met is judged before it
    // has a result.
    stopObserving();
    await Promise.all(pendingDenials);
    return {
      route, pattern, status, landedOn, bodyChars: body.chars,
      head: body.head, lines: body.lines, contentLines: body.contentLines,
      consoleErrors: [...new Set(consoleErrors)],
      failedRequests: [...new Set(failedRequests)],
      expectedDenials: [...new Set(expectedDenials)],
      cancelledRequests: [...new Set(cancelledRequests)],
      overflow,
      problems,
      ok: false, // Arrival is finalized across the complete sweep.
    };
  } finally {
    stopObserving();
    await page.close();
  }
}

async function main() {
  const runtimeOptions = {
    projectRoot: root,
    mode: "web",
    registryDirectory: workdir,
    baseUrl: BASE,
  };
  const runtimeProof = await assertRuntimeProvenance(runtimeOptions);
  const password = process.env.VERIFICATION_PASSWORD || credentials().password;
  if (!EMAIL || !password)
    throw new Error(
      "An email and local verification password are required for an authenticated sweep",
    );
  const baseUrl = new URL(BASE);
  if (!["127.0.0.1", "localhost"].includes(baseUrl.hostname)) {
    throw new Error("Verification sweep requires a local application URL");
  }
  const status = localStatus();
  selfTestArrival();
  selfTestRequestClassification();
  selfTestResponseClassification();
  await selfTestDenials();
  // Proven on every run, not only under --selftest. A layout detector that
  // silently answers "no overflow" for all 204 routes reads exactly like a
  // clean sweep, which is the failure mode this whole document is about.
  await selfTestOverflow();
  const all = [...new Set(collectRoutes())].sort();
  const staticRoutes = all
    .filter((r) => !isDynamic(r))
    .map((route) => ({ route, pattern: route }));

  // Dynamic segments need a real id to be meaningful; a literal "[id]" URL only
  // ever proves the 404 path. Seeded ones are now exercised for real.
  const { seeds, meta } = loadSeeds(SEEDS);
  preflightSeedOwnership(meta, EMAIL);
  const { expanded, unseeded } = expandDynamic(all.filter(isDynamic), seeds);

  let testable = [...staticRoutes, ...expanded];

  if (RETRY_FROM) {
    const prior = JSON.parse(readFileSync(RETRY_FROM, "utf8"));
    const rerun = new Set(
      prior.results
        .filter(
          (r) =>
            r.ok !== true ||
            r.arrived !== true ||
            r.problems.length ||
            r.failedRequests.length ||
            r.consoleErrors?.length,
        )
        .map((r) => r.route),
    );
    testable = testable.filter((t) => rerun.has(t.route));
    console.log(
      `retrying ${testable.length} route(s) that failed or warned in ${RETRY_FROM}`,
    );
  }

  if (MATCH) {
    const before = testable.length;
    testable = testable.filter((t) => t.route.includes(MATCH));
    if (!testable.length) {
      throw new Error(
        `--match ${MATCH} selected none of the ${before} testable route(s).`,
      );
    }
    console.log(
      `--match ${MATCH} selected ${testable.length} of ${before} route(s)`,
    );
  }

  const shard = testable.slice(SKIP);
  const routes = LIMIT ? shard.slice(0, LIMIT) : shard;

  if (SKIP && !routes.length) {
    throw new Error(
      `--skip ${SKIP} is past the end of the route list (${testable.length} testable). ` +
        `A shard that silently tests nothing reads as a clean pass.`,
    );
  }

  console.log(
    `routes: ${all.length} total, ${staticRoutes.length} static, ${expanded.length} dynamic seeded, ${unseeded.length} dynamic UNSEEDED, testing ${routes.length}` +
      (SKIP ? ` (shard from index ${SKIP})` : ""),
  );
  if (unseeded.length) {
    console.log(`  unseeded (NOT measured): ${unseeded.join(", ")}`);
  }

  const results = [];
  let identity;
  const browser = await chromium.launch();
  try {
    // One place to build a context so a recycled one is identical to the
    // original, interceptor included. An auth interceptor that silently stops
    // being applied halfway through a run would let the sweep talk to a
    // non-local Supabase without anyone noticing.
    const makeContext = async (storageState) => {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        ...(storageState ? { storageState } : {}),
      });
      await ctx.route("**/auth/v1/**", async (route) => {
        if (new URL(route.request().url()).origin !== new URL(apiUrl).origin) {
          await route.abort("blockedbyclient");
          return;
        }
        await route.continue();
      });
      return ctx;
    };

    let context = await makeContext();
    const page = await context.newPage();

    if (EMAIL && password) {
      // Waits for the form to be interactive rather than filling immediately.
      // In dev, Next compiles /auth/login on first visit, so a fill fired right
      // after domcontentloaded can hit an unhydrated page — the run then aborts
      // with "LOGIN FAILED" even though the credentials are perfectly valid.
      //
      // Waiting for the password input to be *visible* is not enough, and that
      // was the actual bug: the input is in the SSR markup and visible well
      // before React hydrates. Measured against this app — fill at that moment
      // and the values read back three seconds later as {email:"",password:0},
      // because hydration mounts the controlled inputs from empty formData and
      // overwrites the DOM. The click that follows submits an empty form, hits
      // the "Please fill in all fields" branch, never navigates, and the sweep
      // reports LOGIN FAILED against perfectly valid credentials.
      //
      // The submit button is the honest readiness signal. It renders
      // "Signing in..." and disabled until useAuth's initial session check
      // resolves, which is strictly after hydration.
      await page.goto(`${BASE}/auth/login`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('button[type="submit"]:not([disabled])', {
        state: "visible",
        timeout: 60000,
      });
      await page.fill('input[type="email"], input[placeholder*="@"]', EMAIL);
      await page.fill('input[type="password"]', password);

      // Assert the values survived. If a future change reintroduces a reset,
      // this fails here naming the cause instead of thirty seconds later as an
      // unexplained "still at /auth/login".
      const filled = await page.evaluate(() => ({
        email: document.querySelector('input[type="email"]')?.value ?? "",
        password: (document.querySelector('input[type="password"]')?.value ?? "")
          .length,
      }));
      if (filled.email !== EMAIL || filled.password !== password.length) {
        throw new Error(
          `Sign-in form was reset after fill (email=${JSON.stringify(filled.email)}, password length=${filled.password}). ` +
            `The page re-rendered over the entered values; submitting now would send an empty form.`,
        );
      }

      // Match on the submit control, not its label: the label is "Signing
      // in..." while loading, so a :has-text("Sign In") selector matches zero
      // buttons during exactly the window this code has to survive.
      await page.click('button[type="submit"]');

      // Wait for the navigation away from the login page rather than a fixed
      // sleep, with one retry: hydration can drop the very first click.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await page.waitForURL((u) => !u.pathname.startsWith("/auth/login"), {
            timeout: 30000,
          });
          break;
        } catch {
          if (attempt === 0) {
            await page.click('button[type="submit"]').catch(() => {});
          }
        }
      }
      const landed = page.url();
      if (landed.includes("/auth/login")) {
        console.error(
          `LOGIN FAILED — still at ${landed}. Aborting: an unauthenticated sweep would report every protected page as a false failure.`,
        );
        throw new Error("Login failed before authenticated route verification");
      }
      console.log(`signed in, landed on ${landed}`);
    }

    identity = await verifyBrowserIdentity(context, meta, EMAIL, status);

    // Chromium does not hand all of a page's memory back on close, and this
    // run drives 204 routes at three viewports each with a reload on every
    // hit. A previous full run was killed by the OS partway through for
    // memory. Recycling the context from the saved auth state releases the
    // accumulated renderer memory without signing in again.
    const authState = await context.storageState();
    await page.close();

    let sinceRecycle = 0;
    for (const { route, pattern } of routes) {
      if (sinceRecycle >= CONTEXT_RECYCLE_EVERY) {
        await context.close();
        context = await makeContext(authState);
        sinceRecycle = 0;
      }
      sinceRecycle++;
      const result = await inspectRoute(context, { route, pattern }, { base: BASE, role: identity.role });
      results.push(result);
      const { problems, failedRequests, consoleErrors, cancelledRequests } =
        result;
      const denied = result.expectedDenials ?? [];
      const mark =
        problems.length || failedRequests.length || consoleErrors.length
          ? "FAIL"
          : "SEEN";
      // Cancelled requests are printed but never promote a route to FAIL:
      // StrictMode aborts every in-flight read once on mount, and that is the
      // abort working. Visible so a real cancellation storm is still readable.
      const cancelled = cancelledRequests?.length
        ? `  (${cancelledRequests.length} cancelled)` : "";
      // Named, not counted: which endpoint said no is the whole question.
      const deniedNote = denied.length ? `  (expected denial: ${denied.join(", ")})` : "";
      console.log(
        `  ${mark} ${route}${problems.length ? "  <- " + problems.join(", ") : ""}${
          !problems.length && failedRequests.length
            ? "  <- " + failedRequests.join("; ") : ""}${deniedNote}${cancelled}`,
      );
    }

    // Denials were judged against the role read at sign-in. A page that
    // changed the account's role would leave every later judgement wrong.
    const after = await verifyBrowserIdentity(context, meta, EMAIL, status);
    if (after.role !== identity.role) {
      throw new Error(
        `Account role changed during the sweep (${identity.role} -> ${after.role}); its denials cannot be trusted`,
      );
    }
  } finally {
    await browser.close();
  }

  await assertRuntimeProvenance({
    ...runtimeOptions,
    expectedRunId: runtimeProof.runId,
  });
  markArrival(results);
  for (const result of results) {
    result.ok =
      result.arrived === true &&
      result.problems.length === 0 &&
      result.failedRequests.length === 0 &&
      result.consoleErrors.length === 0;
  }
  const { failing, unmeasured, passed } = summarizeSweep(all, results);
  // Clean routes that met a denial their account's role is declared to meet.
  const denied = results.filter((r) => r.ok && (r.expectedDenials?.length ?? 0) > 0);
  process.exitCode = passed ? 0 : 1;
  const arrived = results.filter((r) => r.arrived);
  const notArrived = results.filter((r) => !r.arrived);

  writeFileSync(
    OUT,
    JSON.stringify(
      {
        base: BASE,
        runtimeProof,
        passed,
        identity,
        unmeasured,
        total: all.length,
        tested: results.length,
        dynamicSeeded: expanded.map((e) => e.pattern),
        dynamicUnseeded: unseeded,
        arrived: arrived.length,
        notArrived: notArrived.map((r) => r.route),
        results,
      },
      null,
      2,
    ),
  );

  console.log(
    `\n${results.length} tested as role ${identity?.role ?? "unknown"} — ${failing.length} FAIL, ${results.length - failing.length} ok (${denied.length} met an expected denial)`,
  );
  console.log(
    `${arrived.length} of ${results.length} ARRIVED — rendered content of their own beyond the shared chrome`,
  );
  if (notArrived.length) {
    console.log(
      `\n${notArrived.length} did NOT arrive (nav/footer only — a screen that reaches its URL and shows nothing of itself):`,
    );
    for (const r of notArrived) {
      console.log(
        `  ${r.route}  (${r.bodyChars} chars)${r.arrivalNote ? " — " + r.arrivalNote : ""}`,
      );
    }
  }

  // Navigation is excluded from arrival evidence. The content floor still
  // does not prove that controls and workflows function; name weak arrivals
  // so the report keeps that limit visible.
  const weak = arrived
    .filter((r) => (r.ownLines ?? []).length < 6 && (r.lines ?? []).length < 12)
    .map((r) => r.route);
  if (weak.length) {
    console.log(
      `\n${weak.length} arrived on very little of their own — worth a human look: ${weak.join(", ")}`,
    );
  }
  console.log(
    unseeded.length
      ? `${unseeded.length} dynamic routes UNMEASURED (no seed in ${SEEDS}): ${unseeded.join(", ")}`
      : `${results.filter((r) => r.pattern.includes("[")).length} dynamic routes exercised with real ids; ${unmeasured.length} routes remain unmeasured`,
  );
  console.log(`report -> ${OUT}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (process.argv.includes("--selftest")) {
    selfTestArrival();
    selfTestRequestClassification();
    selfTestResponseClassification();
    await selfTestDenials();
    await selfTestOverflow();
  } else {
    main().catch((error) => {
      console.error(error instanceof Error ? error.message : "Sweep failed");
      process.exitCode = 1;
    });
  }
}
