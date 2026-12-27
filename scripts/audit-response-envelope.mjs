#!/usr/bin/env node
/**
 * Fail when client code reads a response key its API route never returns.
 *
 * WHY THIS EXISTS. Three separate times, a page was found broken only by
 * opening it in a browser, and each time the cause was the same shape:
 *
 *   - `/settings/credits` died with "a client-side exception has occurred".
 *     The route answers `{ balance, usage }`; the component declared five
 *     other fields and called `.toLocaleString()` on one of them.
 *   - every dispute detail page rendered "Dispute not found". The route
 *     answers `{ success, data }`; the component read `.dispute`.
 *   - `/financial/coach/goal-detail/[id]` showed "We couldn't load your
 *     financial data" on a 200. The route answers `{ success, data }`; the
 *     page read `.goal`, fell through to assigning the envelope itself, and
 *     `goal.status.charAt(0)` threw.
 *
 * Nothing mechanical caught any of them. The route and the component do not
 * share a type, so there is nothing for tsc to compare — and in all three the
 * response was cast (`as T`), which silences tsc even where a type exists.
 * Route tests assert the route; component tests mock the route with whatever
 * shape the component already believed. Only a browser disagreed.
 *
 * So this compares the two sides directly, from source.
 *
 * HOW CALLERS ARE READ. From the TypeScript AST: the Response a fetch returns
 * is followed through variables, casts, awaits, fallbacks, Promise.all and
 * Promise.allSettled slots, `.then` chains, same-file fetch wrappers and
 * body helpers, one hop into a parser function, and one hop into React
 * state (`setData(body)`, then every read of `data`), to every key read off
 * its body. A body parsed with a same-file `const S = z.object({ ... })`
 * reads the schema's keys. The regex this replaced matched `const x = await r.json()` only
 * and skipped 117 of 299 call sites without a word while printing PASSED.
 *
 * Every use of a body is accounted for: a key read, a test (`!b`, a
 * comparison), or an escape with its reason. A use this check does not
 * recognise is an escape, never a harmless one; the first version counted
 * `setData(body)` and `return body` as checked sites that read nothing.
 *
 * WHAT IT WILL NOT DO. Any route whose response shape cannot be read
 * statically — a spread, `NextResponse.json(someVariable)`, a Response built
 * by hand, or answers made only through an imported helper — is skipped
 * rather than guessed at. A reported mismatch is a claim about code that was
 * read. That costs recall: 39 of 362 routes are unreadable this way. The call
 * sites it sees but cannot check are all listed in OUT_OF_REACH, so a new one
 * fails the gate: calls to those routes, fetches whose URL is built at run
 * time, and call sites whose body leaves the function (returned, or handed to
 * something it cannot follow). A call to a path no route serves is counted
 * here and failed by audit:web-api. A catch-all route fails the gate, because
 * its paths cannot be matched.
 *
 * What it does not see at all: a fetch in a file that never mentions
 * "/api/", and a call through anything not recognisably a fetch (the global,
 * a name typed or bound to it, or a same-file function declared to return a
 * Response). Keys read after a body leaves through a hook or a callback are
 * not checked here either; the call site is out of reach.
 *
 * Usage:
 *   node scripts/audit-response-envelope.mjs [--self-test]
 */

import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, dirname, relative, resolve } from "path";
import { fileURLToPath } from "url";
import ts from "typescript";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API_ROOT = join(ROOT, "src", "app", "api");
const SRC = join(ROOT, "src");

/**
 * Mismatches that predate this gate, as "<file>::<route>::<key>" -> count.
 *
 * Shrink-only and counted: another occurrence of a listed mismatch fails the
 * gate like a new one, and an entry that stops matching must be removed, so
 * the list goes down as the debt is paid rather than rotting.
 */
const BASELINE = new Map([
  // Deliberate, not a defect. The analyze route is a gated 501 — it was
  // returning a FABRICATED analysis and was stopped on purpose — so the page
  // correctly falls through to its "not available" message. Remove this entry
  // when the route is built for real.
  ["src/app/marketplace/analysis/page.tsx::/api/credit-report/analyze::results", 1],

  // Dead code behind a request that always 400s: the page posts `loan_id` to a
  // route that requires `loan` + `error_type`. Fixing the key would not make
  // the page work. Full evidence and the three options in
  // docs/specs/student-loan-dispute-wiring.md.
  ["src/app/disputes/student-loans/page.tsx::/api/disputes/generate-student-loan::strategies", 1],
]);

/**
 * Call sites this check cannot read, as "<file>::<route>::<reason>" -> count.
 * Each is a place a mismatch could pass unseen, so the list is shrink-only,
 * like BASELINE: a new one fails the gate, and one that becomes readable must
 * be removed.
 */
const OUT_OF_REACH = new Map([
  // react-query fetchers: the body is returned to the hook, and the keys are
  // read by whichever component uses it. A per-file check cannot follow that.
  ["src/hooks/use-chat-queries.ts::/api/chat/financial/sessions::body returned to caller", 2],
  ["src/hooks/use-chat-queries.ts::/api/chat/financial/sessions/[id]/messages::body returned to caller", 2],
  ["src/lib/react-query/query-client-config.ts::/api/chat/financial/sessions::body returned to caller", 1],
  ["src/lib/react-query/query-client-config.ts::/api/chat/financial/sessions/[id]/messages::body returned to caller", 1],
  // Two PATCHes kept as an array and read only for `.ok`; no body is parsed.
  ["src/app/dashboard/settings/transaction-rules/page.tsx::/api/financial/transaction-rules/[id]::Promise.all results handled as an array", 2],
  // Each read by hand on 2026-10-23, when this check stopped counting a body
  // that left the function as checked:
  // triggerEvent returns the event result; no caller reads it.
  ["src/hooks/useGamification.ts::/api/gamification/events::body returned to caller", 1],
  // Paired with labels to test `.ok` and `.status` only; each body is parsed
  // and checked on its own (`posBody.data`, ...).
  ["src/app/trading/paper/page.tsx::/api/trading/paper/positions::unparsed shape: response in ArrayLiteralExpression", 1],
  ["src/app/trading/paper/page.tsx::/api/trading/paper/orders::unparsed shape: response in ArrayLiteralExpression", 1],
  ["src/app/trading/paper/page.tsx::/api/trading/paper/performance::unparsed shape: response in ArrayLiteralExpression", 2],
  // The export is saved as a file: `body.data ?? body`, no other key read.
  ["src/app/settings/privacy/page.tsx::/api/privacy/export::body used as a fallback", 1],
  // `setState({ status: "ready", data })`; BillingContent destructures plans,
  // subscription, paymentMethods and invoices, all four sent by the route.
  ["src/app/settings/billing/page.tsx::/api/payment/billing::unparsed shape: body in ShorthandPropertyAssignment", 1],
  // onPatternScan is setPatternData; the panel reads `.patterns`, which the
  // route sends.
  ["src/components/investments/dashboard/InvestmentDashboard.tsx::/api/investments/patterns::body passed to onPatternScan", 1],
  // An injected fetch (`fetchImpl: typeof fetch`), assigned to a `let` before
  // its try. Read by hand: the body goes through responseSchema, which reads
  // `data`, and the route's GET answers { success, data }.
  ["src/lib/credit-monitoring/identity-alerts-view.ts::/api/credit-monitoring/alerts::response assigned elsewhere", 1],

  // Inventoried on 2026-10-23, NOT reviewed: call sites this check never
  // read, listed so that the unchecked surface cannot grow unseen. Each line
  // goes when its route answers with NextResponse.json({ ... }) in its own
  // file, or its fetch gets a URL this check can read.
  //
  // Calls to routes whose answers cannot be read statically.
  ["src/app/admin/health/page.tsx::/api/admin/health::route's answers cannot be read", 1],
  ["src/app/admin/settings/page.tsx::/api/admin/settings::route's answers cannot be read", 1],
  ["src/app/badges/page.tsx::/api/gamification/badges::route's answers cannot be read", 1],
  ["src/app/challenges/page.tsx::/api/gamification/leaderboard::route's answers cannot be read", 1],
  ["src/app/experts/page.tsx::/api/experts::route's answers cannot be read", 1],
  ["src/app/financial-intelligence/page.tsx::/api/financial/aggregated::route's answers cannot be read", 1],
  ["src/app/leaderboard/page.tsx::/api/gamification/leaderboard::route's answers cannot be read", 1],
  ["src/app/recommendations/page.tsx::/api/ai/financial-coach/recommendations::route's answers cannot be read", 1],
  ["src/app/trading/page.tsx::/api/trading/orders::route's answers cannot be read", 2],
  ["src/components/auth/MfaChallengeStep.tsx::/api/auth/backup-codes/redeem::route's answers cannot be read", 1],
  ["src/components/chat/ChatInterface.tsx::/api/chat/financial::route's answers cannot be read", 1],
  ["src/components/chat/ChatInterface.tsx::/api/chat/financial/sessions/[id]::route's answers cannot be read", 2],
  ["src/components/documents/DocumentViewer.tsx::/api/documents/[id]/download::route's answers cannot be read", 1],
  ["src/components/financial/AIFinancialCoach.tsx::/api/ai/financial-coach/dashboard::route's answers cannot be read", 1],
  ["src/components/financial/AIFinancialCoach.tsx::/api/ai/financial-coach/goals/[goalId]::route's answers cannot be read", 1],
  ["src/components/financial/AIFinancialCoach.tsx::/api/ai/financial-coach/recommendations::route's answers cannot be read", 1],
  ["src/components/financial/ActionPlanManager.tsx::/api/ai/financial-coach/recommendations::route's answers cannot be read", 1],
  ["src/components/financial/BudgetManagement.tsx::/api/financial/budgets::route's answers cannot be read", 1],
  ["src/components/financial/SmartBudgetManagement.tsx::/api/financial/budgets::route's answers cannot be read", 1],
  ["src/components/financial/SmartBudgetManagement.tsx::/api/financial/budgets/[id]::route's answers cannot be read", 1],
  ["src/components/financial/SpendingAnalysis.tsx::/api/financial/spending/forecast::route's answers cannot be read", 1],
  ["src/components/gamification/GamifiedDashboard.tsx::/api/gamification/badges::route's answers cannot be read", 1],
  ["src/components/gamification/GamifiedDashboard.tsx::/api/gamification/progress::route's answers cannot be read", 2],
  ["src/components/gamification/GamifiedDashboard.tsx::/api/gamification/quests::route's answers cannot be read", 2],
  ["src/components/trading/OpportunityRadar.tsx::/api/trading/ise::route's answers cannot be read", 2],
  ["src/hooks/use-chat-queries.ts::/api/chat/financial/sessions/[id]::route's answers cannot be read", 3],
  ["src/hooks/useAIInsights.ts::/api/ai/insights::route's answers cannot be read", 1],
  ["src/hooks/useAIInsights.ts::/api/ai/spending-analysis::route's answers cannot be read", 2],
  ["src/hooks/useGamification.ts::/api/gamification/progress::route's answers cannot be read", 2],
  ["src/hooks/useOnboardingProgress.ts::/api/onboarding/progress::route's answers cannot be read", 2],
  ["src/hooks/useOnline.ts::/api/health::route's answers cannot be read", 1],
  // Fetches whose URL has nothing literal in it: same-file wrappers that take
  // the URL as a parameter, and clients of external APIs.
  ["src/app/trading/journal/page.tsx::(run time)::URL built at run time", 1],
  ["src/app/trading/paper/page.tsx::(run time)::URL built at run time", 1],
  ["src/components/auth/BackupCodesManagement.tsx::(run time)::URL built at run time", 1],
  ["src/components/financial/BudgetManagement.tsx::(run time)::URL built at run time", 1],
  ["src/components/notifications/NotificationCenter.tsx::(run time)::URL built at run time", 1],
  ["src/lib/affiliate/moneylion-client.ts::(run time)::URL built at run time", 1],
  ["src/lib/connectors/insurance/canopy-connector.ts::(run time)::URL built at run time", 1],
  ["src/lib/integrations/coingecko.ts::(run time)::URL built at run time", 1],
]);

function walk(dir, match, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e === "node_modules" || e === ".next") continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, match, out);
    else if (match(p)) out.push(p);
  }
  return out;
}

/**
 * Blanks comments and string bodies so prose cannot be mistaken for code.
 *
 * LENGTH-PRESERVING, and that is the whole point: callers locate a `fetch` in
 * the raw text and then scan the blanked text from the same index. Collapsing
 * a comment to a single space shifts every index after it, which silently
 * attributes one call site's reads to a different route — this gate reported
 * exactly that on its first run.
 *
 * SINGLE PASS, for a second reason. Doing it as a chain of regexes ran the
 * line-comment rule before the string rule, so the `//` inside a perfectly
 * ordinary `const url = "https://example.com/x"` was read as the start of a
 * comment and the rest of that line was blanked. A `fetch` after it on the
 * same line became unbindable, and the gate skipped a real mismatch — a
 * verifier that fails open is worse than no verifier.
 */
export function stripNoise(src) {
  const n = src.length;
  const out = src.split("");
  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) if (src[k] !== "\n") out[k] = " ";
  };

  /** Index just past the closing quote (or the newline that ends it). */
  function scanString(quote, start) {
    let j = start + 1;
    while (j < n) {
      if (src[j] === "\\") {
        j += 2;
        continue;
      }
      if (src[j] === quote) return j + 1;
      if (src[j] === "\n") return j; // unterminated; do not eat the file
      j++;
    }
    return n;
  }

  /**
   * Blanks a template literal's TEXT but keeps each `${...}` expression, which
   * is ordinary code. `` `Found ${result.accountsCount} accounts` `` is a read
   * of `accountsCount`; blanking the literal whole made it invisible, and that
   * is how most components display a fetched value.
   */
  function scanTemplate(start) {
    blank(start, start + 1);
    let j = start + 1;
    while (j < n) {
      if (src[j] === "\\") {
        blank(j, j + 2);
        j += 2;
        continue;
      }
      if (src[j] === "`") {
        blank(j, j + 1);
        return j + 1;
      }
      if (src[j] === "$" && src[j + 1] === "{") {
        j = scanExpr(j + 2); // `${` and `}` are left in place
        continue;
      }
      blank(j, j + 1);
      j++;
    }
    return n;
  }

  /** Inside `${ ... }`: full rules again, code kept, to the matching brace. */
  function scanExpr(start) {
    let j = start;
    let depth = 0;
    while (j < n) {
      const c = src[j];
      if (c === "/" && src[j + 1] === "*") {
        const e = src.indexOf("*/", j + 2);
        const stop = e === -1 ? n : e + 2;
        blank(j, stop);
        j = stop;
        continue;
      }
      if (c === "/" && src[j + 1] === "/") {
        let stop = src.indexOf("\n", j);
        if (stop === -1) stop = n;
        blank(j, stop);
        j = stop;
        continue;
      }
      if (c === '"' || c === "'") {
        const e = scanString(c, j);
        blank(j, e);
        j = e;
        continue;
      }
      if (c === "`") {
        j = scanTemplate(j);
        continue;
      }
      if (c === "{") {
        depth++;
        j++;
        continue;
      }
      if (c === "}") {
        if (depth === 0) return j + 1;
        depth--;
        j++;
        continue;
      }
      j++;
    }
    return n;
  }

  let i = 0;
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      const stop = e === -1 ? n : e + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      let stop = src.indexOf("\n", i);
      if (stop === -1) stop = n;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      const e = scanString(c, i);
      blank(i, e);
      i = e;
      continue;
    }
    if (c === "`") {
      i = scanTemplate(i);
      continue;
    }
    i++;
  }

  return out.join("");
}

/** Body of the object literal whose `{` is at `open`, plus the index of its `}`. */
function objectBody(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return { body: src.slice(open + 1, i), end: i };
    }
  }
  return { body: "", end: open };
}

/** Splits on commas that sit at depth 0 of the given body. */
function topLevelParts(body) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (const ch of body) {
    if ("{[(".includes(ch)) depth++;
    else if ("}])".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

/**
 * Top-level keys of an object literal body.
 * `opaque` means at least one key could not be read (a spread, a computed key).
 */
export function topLevelKeys(body) {
  const keys = new Set();
  let opaque = false;
  for (const raw of topLevelParts(body)) {
    const p = raw.trim();
    if (!p) continue;
    if (p.startsWith("...")) {
      opaque = true;
      continue;
    }
    let m = /^([A-Za-z_$][\w$]*)\s*:([\s\S]*)$/.exec(p);
    if (m) {
      // JSON.stringify drops a property whose value is undefined: never sent.
      if (m[2].trim() !== "undefined") keys.add(m[1]);
      continue;
    }
    m = /^([A-Za-z_$][\w$]*)$/.exec(p);
    if (m) {
      keys.add(m[1]);
      continue;
    }
    opaque = true;
  }
  return { keys, opaque };
}

/**
 * Every top-level key a route can return, across all status codes — reading
 * `.error` off a failed response is legitimate, so error shapes count too.
 *
 * `producers` counts the responses found. A route with none in its own file
 * (it answers through an imported helper) or with one whose body cannot be
 * read (`opaque`) is not readable, and its callers are not checked.
 */
export function routeResponseKeys(src) {
  const clean = stripNoise(src);
  const keys = new Set();
  let opaque = false;
  let producers = 0;
  const json = /\b(?:Next)?Response\.json\(\s*/g;
  let m;
  while ((m = json.exec(clean)) !== null) {
    producers++;
    if (clean[m.index + m[0].length] !== "{") {
      opaque = true; // json(variable) — shape unknowable from here
      continue;
    }
    const { body } = objectBody(clean, m.index + m[0].length);
    const got = topLevelKeys(body);
    for (const k of got.keys) keys.add(k);
    opaque = opaque || got.opaque;
  }
  // A Response built by hand adds no keys when it has no body, and cannot be
  // read when it has one.
  const built = /\bnew\s+(?:Next)?Response\(\s*/g;
  while ((m = built.exec(clean)) !== null) {
    producers++;
    if (!/^(?:(?:null|undefined)\s*)?[,)]/.test(clean.slice(m.index + m[0].length))) opaque = true;
  }
  return { keys, opaque, producers };
}

/**
 * Can a route's answers be read: it makes at least one here, and every one
 * has a shape this check can see? An answer of `{}` is readable, with no keys.
 */
const isReadable = (shape) => shape.producers > 0 && !shape.opaque;

/** `/api/a/[id]/b` and a caller's `/api/a/${x}/b` both reduce to `/api/a/*​/b`. */
function normalisePath(p) {
  return p.replace(/\[[^\]]+\]/g, "*").replace(/\$\{[^}]*\}/g, "*");
}

/**
 * Routes whose paths normalisePath cannot match: a catch-all (`[...slug]`,
 * `[[...slug]]`) serves any number of segments, so its calls would be counted
 * as going nowhere. None exists; one fails the gate until matching handles it.
 */
export const unmatchableRoutes = (apiPaths) => apiPaths.filter((p) => /\[\.\.\./.test(p));

/** Where a call lands: a readable route, an unreadable one, none, or unknown until run time. */
export function placeOf(path, routes) {
  if (!path) return { kind: "run time" };
  const route = routes.get(normalisePath(path));
  if (!route) return { kind: "no route" };
  return { kind: route.readable ? "readable" : "unreadable", route };
}

// ---------------------------------------------------------------------------
// Callers: which keys does a call site read off the body its fetch returns?
//
// Read from the TypeScript AST. The binder this replaced was a regular
// expression that matched `const x = await r.json()` and skipped every other
// shape without a word: a cast (`(await r.json()) as T`), a default, a
// Promise.all, a `.then` chain. 117 of the 299 call sites to readable routes
// were never checked while the gate printed PASSED.
//
// Every call site to a readable route now ends in one of two places: checked
// (the keys it reads are compared with the route's), or out of reach, with
// the reason (see OUT_OF_REACH).
// ---------------------------------------------------------------------------

/**
 * What a call site does with its Response and body: the `keys` read off the
 * body, and `escape`, the first place either goes that this check cannot
 * follow (null when every use is accounted for). Keys read before an escape
 * are still checked.
 */
const site = (keys, escape = null) => ({ keys, escape });

/** Wrappers that do not change which value an expression denotes. */
function isTransparent(node) {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAwaitExpression(node)
  );
}

const isOperator = (node, ...kinds) =>
  ts.isBinaryExpression(node) && kinds.includes(node.operatorToken.kind);

/**
 * Follow `node`'s value outward through casts, awaits, `.catch(fallback)`,
 * a conditional's branches and `??` / `||` / `&&` defaults, and return the
 * outermost node that still denotes it.
 */
function climbValue(node) {
  let cur = node;
  for (;;) {
    const p = cur.parent;
    if (!p) return cur;
    if (isTransparent(p)) cur = p;
    else if (
      ts.isPropertyAccessExpression(p) && p.expression === cur && p.name.text === "catch" &&
      ts.isCallExpression(p.parent) && p.parent.expression === p
    ) cur = p.parent;
    else if (ts.isConditionalExpression(p) && (p.whenTrue === cur || p.whenFalse === cur)) cur = p;
    else if (
      isOperator(p, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken) && p.left === cur
    ) cur = p;
    else if (isOperator(p, ts.SyntaxKind.AmpersandAmpersandToken) && p.right === cur) cur = p;
    else return cur;
  }
}

/** The block a `const` / `let` / parameter is visible in. */
function scopeOf(node) {
  let p = node.parent;
  while (p && !ts.isBlock(p) && !ts.isSourceFile(p) && !ts.isCaseBlock(p) && !ts.isFunctionLike(p)) {
    p = p.parent;
  }
  return p;
}

/** Names bound by a binding name (identifier or destructuring pattern). */
function boundNames(name, out = new Set()) {
  if (ts.isIdentifier(name)) out.add(name.text);
  else for (const el of name.elements) if (!ts.isOmittedExpression(el)) boundNames(el.name, out);
  return out;
}

const declares = (list, name) => list.declarations.some((d) => boundNames(d.name).has(name));

/**
 * Does `node` bind `name` for everything under it: a parameter, a catch or
 * loop variable, or a variable, function or class declared in its block?
 */
function shadows(node, name) {
  if (ts.isFunctionLike(node)) return node.parameters.some((p) => boundNames(p.name).has(name));
  if (ts.isCatchClause(node)) {
    return Boolean(node.variableDeclaration && boundNames(node.variableDeclaration.name).has(name));
  }
  if (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) {
    const init = node.initializer;
    return Boolean(init && ts.isVariableDeclarationList(init) && declares(init, name));
  }
  const statements =
    ts.isBlock(node) ? node.statements
    : ts.isCaseBlock(node) ? node.clauses.flatMap((c) => [...c.statements])
    : null;
  return Boolean(
    statements?.some(
      (s) =>
        (ts.isVariableStatement(s) && declares(s.declarationList, name)) ||
        ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name?.text === name),
    ),
  );
}

/** Uses of the variable `nameNode` declares, within `scope`, skipping shadowed regions. */
function referencesTo(scope, nameNode) {
  const name = nameNode.text;
  const out = [];
  const visit = (n) => {
    if (n !== scope && shadows(n, name)) return;
    if (ts.isIdentifier(n) && n.text === name && n !== nameNode) {
      const p = n.parent;
      const notAValue =
        (ts.isPropertyAccessExpression(p) && p.name === n) ||
        (ts.isPropertyAssignment(p) && p.name === n) ||
        (ts.isBindingElement(p) && (p.propertyName === n || p.name === n)) ||
        (ts.isVariableDeclaration(p) && p.name === n) ||
        (ts.isParameter(p) && p.name === n) ||
        ts.isJsxAttribute(p) ||
        ts.isTypeReferenceNode(p) ||
        ts.isImportSpecifier(p);
      if (!notAValue) out.push(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(scope);
  return out;
}

const isAssignment = (node) => isOperator(node, ts.SyntaxKind.EqualsToken);

/** Is any of `refs` the target of an assignment? Then no read of it can be attributed. */
const isReassigned = (refs) => refs.some((ref) => isAssignment(ref.parent) && ref.parent.left === ref);

/** `!b`, `if (b)`, `b ? x : y`, `b && …`, `typeof b`, a comparison: a test that reads no key. */
function isTest(end) {
  const p = end.parent;
  if (ts.isPrefixUnaryExpression(p)) return p.operator === ts.SyntaxKind.ExclamationToken;
  if (ts.isTypeOfExpression(p)) return true;
  if (ts.isIfStatement(p) || ts.isWhileStatement(p) || ts.isDoStatement(p)) return p.expression === end;
  if (ts.isConditionalExpression(p)) return p.condition === end;
  if (isOperator(p, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.InstanceOfKeyword)) return p.left === end;
  return isOperator(
    p,
    ts.SyntaxKind.EqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsToken,
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
  );
}

/** Calls that take a value without reading its keys: logging, `Array.isArray`, `JSON.stringify`. */
function isInertCall(call) {
  const e = call.expression;
  if (!ts.isPropertyAccessExpression(e) || !ts.isIdentifier(e.expression)) return false;
  const on = e.expression.text;
  return on === "console" || (on === "Array" && e.name.text === "isArray") || (on === "JSON" && e.name.text === "stringify");
}

const HOOK_WITH_DEPS = /^(React\.)?use(Effect|LayoutEffect|Memo|Callback)$/;

/** An entry in a React hook's dependency array: compared by identity, no key read. */
function isHookDependency(end) {
  const list = end.parent;
  const hook = list?.parent;
  return (
    ts.isArrayLiteralExpression(list) && ts.isCallExpression(hook) && hook.arguments[1] === list &&
    HOOK_WITH_DEPS.test(hook.expression.getText())
  );
}

const isUseState = (e) => ts.isCallExpression(e) && /^(React\.)?useState$/.test(e.expression.getText());

/**
 * `const [state, setState] = useState(...)` declaring the setter `call`
 * names, where `call` can see it: `{ state, setter, scope }`, or null.
 */
function stateSetBy(call) {
  const name = calleeName(call);
  for (let n = call.parent; n; n = n.parent) {
    if (!ts.isBlock(n) && !ts.isSourceFile(n)) continue;
    for (const s of n.statements) {
      if (!ts.isVariableStatement(s)) continue;
      for (const d of s.declarationList.declarations) {
        if (!ts.isArrayBindingPattern(d.name) || !d.initializer || !isUseState(d.initializer)) continue;
        const [state, setter] = d.name.elements;
        const named = (el) => el && ts.isBindingElement(el) && ts.isIdentifier(el.name);
        if (named(state) && named(setter) && setter.name.text === name) {
          return { state: state.name, setter: setter.name, scope: n };
        }
      }
    }
  }
  return null;
}

/**
 * Is the state given anything besides `call`'s argument? An empty reset
 * (`setX(null)`) is not a value; any other call, or the setter handed on,
 * means reads of the state cannot all be this body's.
 */
function stateSetElsewhere({ setter, scope }, call) {
  return referencesTo(scope, setter).some((ref) => {
    const p = ref.parent;
    if (!ts.isCallExpression(p) || p.expression !== ref) return true;
    if (p === call) return false;
    return p.arguments.length > 0 && !isNothing(p.arguments[0]);
  });
}

/**
 * Keys a destructuring of the body names. A rest element holds the keys not
 * named, so its uses are read like the body's own; a computed key names none.
 */
function patternUse(pattern, ctx, keys, hop) {
  let escape = null;
  for (const el of pattern.elements) {
    if (el.dotDotDotToken) {
      escape ??= ts.isIdentifier(el.name)
        ? bodyUses(referencesTo(scopeOf(pattern.parent), el.name), ctx, keys, hop)
        : "unparsed shape: body rest destructured";
      continue;
    }
    const key = el.propertyName ?? el.name;
    if (ts.isIdentifier(key) || ts.isStringLiteral(key)) keys.add(key.text);
    else escape ??= "body destructured with a computed key";
  }
  return escape;
}

/**
 * What one use of a parsed body at `node` does with it. Keys it reads are
 * added to `keys`; a test of the value reads none. Anything else lets the
 * body go where this check cannot follow, and the reason is returned: a use
 * not recognised here is never taken for a harmless one. `hop` counts the
 * functions already entered.
 */
function bodyUse(node, ctx, keys, hop) {
  const end = climbValue(node);
  const p = end.parent;
  if (ts.isVariableDeclaration(p) && p.initializer === end) {
    if (ts.isObjectBindingPattern(p.name)) return patternUse(p.name, ctx, keys, hop);
    if (!ts.isIdentifier(p.name)) return "unparsed shape: body destructured as an array";
    const refs = referencesTo(scopeOf(p), p.name);
    return isReassigned(refs) ? "body variable reassigned" : bodyUses(refs, ctx, keys, hop);
  }
  if (ts.isPropertyAccessExpression(p) && p.expression === end) {
    keys.add(p.name.text);
    return null;
  }
  if (ts.isElementAccessExpression(p) && p.expression === end) {
    if (!ts.isStringLiteralLike(p.argumentExpression)) return "body read with a computed key";
    keys.add(p.argumentExpression.text);
    return null;
  }
  // `"key" in body` asks whether the route sent `key`.
  if (isOperator(p, ts.SyntaxKind.InKeyword) && p.right === end) {
    if (!ts.isStringLiteralLike(p.left)) return "body read with a computed key";
    keys.add(p.left.text);
    return null;
  }
  if (isTest(end) || isHookDependency(end) || ts.isExpressionStatement(p)) return null;
  // `x ?? body`: the result is x or the body, so reads of it are not the body's.
  if (isOperator(p, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken)) return "body used as a fallback";
  if (ts.isCallExpression(p) && p.arguments.includes(end)) {
    if (isInertCall(p)) return null;
    if (hop > 0) return `body passed on to ${calleeName(p)}`;
    const schema = p.arguments[0] === end ? schemaOf(p, ctx) : null;
    if (schema?.reason) return `body parsed by ${calleeName(p)}, ${schema.reason}`;
    if (schema) {
      for (const key of schema.keys) keys.add(key);
      return null;
    }
    const state = p.arguments[0] === end ? stateSetBy(p) : null;
    if (state) {
      // React state holding the body: read wherever the state is.
      if (stateSetElsewhere(state, p)) return `body passed to ${calleeName(p)}, which is also set elsewhere`;
      return bodyUses(referencesTo(state.scope, state.state), ctx, keys, 1);
    }
    return followIntoFunction(p, p.arguments.indexOf(end), ctx, keys);
  }
  if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === end)) return "body returned to caller";
  if (isAssignment(p)) return "body assigned elsewhere";
  return `unparsed shape: body in ${ts.SyntaxKind[p.kind]}`;
}

/** Every use in `refs`, read for keys; the first escape, or null. */
function bodyUses(refs, ctx, keys, hop) {
  let escape = null;
  for (const ref of refs) {
    const why = bodyUse(ref, ctx, keys, hop);
    escape ??= why;
  }
  return escape;
}

const calleeName = (call) => {
  const e = call.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.getText();
  return "a call";
};

/** The `const [a, b] = await Promise.all([...])` slot that `end` fills, if any. */
function promiseSlot(end) {
  const list = end.parent;
  if (!ts.isArrayLiteralExpression(list)) return null;
  const call = list.parent;
  const callee = ts.isCallExpression(call) ? call.expression : null;
  if (
    !callee || call.arguments[0] !== list || !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) || callee.expression.text !== "Promise"
  ) {
    return { reason: "unparsed shape: element of an array" };
  }
  const which = callee.name.text;
  const value = climbValue(call);
  const decl = value.parent;
  if (ts.isVariableDeclaration(decl) && decl.initializer === value && ts.isArrayBindingPattern(decl.name)) {
    const el = decl.name.elements[list.elements.indexOf(end)];
    if (el && ts.isBindingElement(el) && ts.isIdentifier(el.name)) return { which, element: el };
  }
  return { reason: `Promise.${which} results handled as an array` };
}

/**
 * A body handed to a function: read the parameter it lands in, when the
 * function is in this file or imported by name. One hop: a body passed on
 * from there is out of reach.
 */
function followIntoFunction(call, index, ctx, keys) {
  const name = calleeName(call);
  const fn = ctx.functionNamed(name);
  const param = fn?.parameters[index];
  if (!param || !fn.body || param.dotDotDotToken) return `body passed to ${name}`;
  if (ts.isObjectBindingPattern(param.name)) return patternUse(param.name, ctx, keys, 1);
  if (!ts.isIdentifier(param.name)) return `body passed to ${name}`;
  const refs = referencesTo(fn.body, param.name);
  return isReassigned(refs) ? `body reassigned in ${name}` : bodyUses(refs, ctx, keys, 1);
}

/** The body bound by a `const [a, b] = await Promise.all([...])` slot. */
function slotUses(element, ctx, keys) {
  const refs = referencesTo(scopeOf(element.parent.parent), element.name);
  return isReassigned(refs) ? "body variable reassigned" : bodyUses(refs, ctx, keys, 0);
}

/** Where does the body that `expr` (a `.json()` call or its chain) evaluate to go? */
function bindBody(expr, ctx) {
  const end = climbValue(expr);
  const p = end.parent;
  const keys = new Set();
  // .then((body) => body.key)
  if (ts.isPropertyAccessExpression(p) && p.expression === end && p.name.text === "then") {
    const cb = p.parent.arguments?.[0];
    if (!cb || !ts.isFunctionLike(cb)) return site(keys, "unparsed shape: then callback");
    const param = cb.parameters[0];
    if (!param) return site(keys); // the callback ignores the body
    if (ts.isObjectBindingPattern(param.name)) return site(keys, patternUse(param.name, ctx, keys, 0));
    if (!ts.isIdentifier(param.name)) return site(keys, "unparsed shape: then callback");
    return site(keys, bodyUses(referencesTo(cb, param.name), ctx, keys, 0));
  }
  const slot = promiseSlot(end);
  if (slot) return site(keys, slot.element ? slotUses(slot.element, ctx, keys) : slot.reason);
  return site(keys, bodyUse(expr, ctx, keys, 0));
}

/** The values `expr` may evaluate to, through casts, awaits, fallbacks and branches. */
function valueLeaves(expr, out = []) {
  if (isTransparent(expr)) return valueLeaves(expr.expression, out);
  if (
    ts.isCallExpression(expr) && ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.name.text === "catch"
  ) return valueLeaves(expr.expression.expression, out);
  if (ts.isConditionalExpression(expr)) return valueLeaves(expr.whenFalse, valueLeaves(expr.whenTrue, out));
  if (isOperator(expr, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken)) {
    return valueLeaves(expr.right, valueLeaves(expr.left, out));
  }
  out.push(expr);
  return out;
}

const isNothing = (e) =>
  e.kind === ts.SyntaxKind.NullKeyword ||
  (ts.isIdentifier(e) && e.text === "undefined") ||
  (ts.isObjectLiteralExpression(e) && e.properties.length === 0) ||
  (ts.isArrayLiteralExpression(e) && e.elements.length === 0);

/** `name.json()` or `name.value.json()` (a Promise.allSettled slot). */
function isJsonOf(e, name) {
  if (!ts.isCallExpression(e) || !ts.isPropertyAccessExpression(e.expression)) return false;
  if (e.expression.name.text !== "json") return false;
  const on = e.expression.expression;
  if (ts.isIdentifier(on)) return on.text === name;
  return (
    ts.isPropertyAccessExpression(on) && on.name.text === "value" &&
    ts.isIdentifier(on.expression) && on.expression.text === name
  );
}

/**
 * Does `fn` return the parsed body of its parameter `index`, or nothing? Then
 * a call to it is a parse: `const body = async (r) => r.ok ? r.json() : null`.
 */
function returnsBodyOf(fn, index) {
  const param = fn?.parameters[index];
  if (!param || !ts.isIdentifier(param.name) || !fn.body) return false;
  const returned = [];
  if (!ts.isBlock(fn.body)) returned.push(fn.body);
  else {
    const visit = (n) => {
      if (ts.isFunctionLike(n)) return;
      if (ts.isReturnStatement(n) && n.expression) returned.push(n.expression);
      ts.forEachChild(n, visit);
    };
    fn.body.statements.forEach(visit);
  }
  const leaves = returned.flatMap((e) => valueLeaves(e));
  return leaves.some((e) => isJsonOf(e, param.name.text)) &&
    leaves.every((e) => isJsonOf(e, param.name.text) || isNothing(e));
}

/** `.then((r) => r.json())` on a fetch: the chain's result is the body. */
function bindThen(thenCall, ctx) {
  const cb = thenCall.arguments[0];
  const param = cb && ts.isFunctionLike(cb) ? cb.parameters[0] : null;
  const body = cb && !ts.isBlock(cb.body) ? cb.body : null;
  const parsesParam =
    param && ts.isIdentifier(param.name) && body && ts.isCallExpression(body) &&
    ts.isPropertyAccessExpression(body.expression) && body.expression.name.text === "json" &&
    ts.isIdentifier(body.expression.expression) && body.expression.expression.text === param.name.text;
  return parsesParam ? bindBody(thenCall, ctx) : site(new Set(), "unparsed shape: then callback");
}

/** Response members that carry no body. */
const RESPONSE_METADATA = new Set(["ok", "status", "statusText", "headers", "url", "redirected", "type", "bodyUsed"]);

/** Ways of reading a body that cannot yield JSON keys: a file or form download. */
const NON_JSON_READS = new Set(["blob", "arrayBuffer", "formData"]);

/**
 * Every use of a Response (`refs` denote it): each `.json()` is bound as a
 * body; reading `.ok` or `.status`, or testing it, reads no body; any other
 * use hands it somewhere this check does not follow.
 */
function bindResponseUses(refs, ctx) {
  const keys = new Set();
  if (isReassigned(refs)) return site(keys, "response variable reassigned");
  let escape = null;
  const take = (got) => {
    got.keys.forEach((k) => keys.add(k));
    escape ??= got.escape;
  };
  for (const ref of refs) {
    const end = climbValue(ref);
    const p = end.parent;
    if (ts.isPropertyAccessExpression(p) && p.expression === end) {
      const member = p.name.text;
      const called = ts.isCallExpression(p.parent) && p.parent.expression === p;
      if (member === "json" && called) take(bindBody(p.parent, ctx));
      else if (!RESPONSE_METADATA.has(member) && !(called && NON_JSON_READS.has(member))) {
        escape ??= `response read with .${member}`;
      }
      continue;
    }
    if (isTest(end) || ts.isExpressionStatement(p)) continue;
    if (ts.isCallExpression(p) && p.arguments.includes(end)) {
      if (returnsBodyOf(ctx.own.get(calleeName(p)), p.arguments.indexOf(end))) take(bindBody(p, ctx));
      else escape ??= `response passed to ${calleeName(p)}`;
    } else if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === end)) {
      escape ??= "response returned to caller";
    } else if (isAssignment(p)) {
      escape ??= "response assigned elsewhere";
    } else {
      escape ??= `unparsed shape: response in ${ts.SyntaxKind[p.kind]}`;
    }
  }
  return site(keys, escape);
}

/** A Promise.allSettled slot: its Response is `slot.value`. */
function settledResponseRefs(element) {
  return referencesTo(scopeOf(element.parent.parent), element.name).flatMap((ref) => {
    const p = ref.parent;
    if (ts.isPropertyAccessExpression(p) && p.expression === ref) {
      return p.name.text === "value" ? [p] : []; // .status and .reason carry no body
    }
    return [ref];
  });
}

/** Where does the Response from `fetchCall` go, and what is read off its body? */
function bindResponse(fetchCall, ctx) {
  const end = climbValue(fetchCall);
  const p = end.parent;
  if (ts.isPropertyAccessExpression(p) && p.expression === end && p.name.text === "then") {
    return bindThen(p.parent, ctx);
  }
  const slot = promiseSlot(end);
  if (slot) {
    if (!slot.element) return site(new Set(), slot.reason);
    const refs =
      slot.which === "allSettled"
        ? settledResponseRefs(slot.element)
        : referencesTo(scopeOf(slot.element.parent.parent), slot.element.name);
    return bindResponseUses(refs, ctx);
  }
  if (ts.isVariableDeclaration(p) && p.initializer === end && ts.isIdentifier(p.name)) {
    return bindResponseUses(referencesTo(scopeOf(p), p.name), ctx);
  }
  // Used where it is made: `(await fetch(u)).json()`, discarded, returned, passed on.
  return bindResponseUses([fetchCall], ctx);
}

/** The initializer of the `const` that `id` names where it is used, or null. */
function constValueOf(id) {
  for (let n = id.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n) && n.parameters.some((p) => boundNames(p.name).has(id.text))) return null;
    if (!ts.isBlock(n) && !ts.isSourceFile(n)) continue;
    for (const s of n.statements) {
      if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) continue;
      const d = s.declarationList.declarations.find((x) => ts.isIdentifier(x.name) && x.name.text === id.text);
      if (d) return d.initializer ?? null;
    }
  }
  return null;
}

/**
 * A fetch URL's text as far as it can be read: literals, template text, `+`
 * of either, and `const` names bound to them. What cannot be read becomes
 * `${}`, so `/api/items/${}` still names a route.
 */
function urlText(expr, depth = 0) {
  if (isTransparent(expr)) return urlText(expr.expression, depth);
  if (ts.isStringLiteralLike(expr)) return expr.text;
  if (ts.isTemplateExpression(expr)) {
    return expr.head.text + expr.templateSpans.map((s) => urlText(s.expression, depth) + s.literal.text).join("");
  }
  if (isOperator(expr, ts.SyntaxKind.PlusToken)) return urlText(expr.left, depth) + urlText(expr.right, depth);
  const value = ts.isIdentifier(expr) && depth < 3 ? constValueOf(expr) : null;
  return value ? urlText(value, depth + 1) : "${}";
}

/** Text with nothing literal in it: a URL known only at run time. */
const isRuntimeUrl = (text) => text.replaceAll("${}", "") === "";

/**
 * The `/api/...` path a URL's text names, or null. An absolute URL written
 * out names another origin's API, not this app's.
 */
function apiPathOf(text) {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) return null;
  const at = text.indexOf("/api/");
  if (at === -1) return null;
  return /^[^\s?#]*/.exec(text.slice(at))[0].replace(/\/$/, "");
}

/** Functions declared in `sf`, by name: `function f`, `const f = () =>`. */
function functionsIn(sf) {
  const fns = new Map();
  const visit = (n) => {
    if (ts.isFunctionDeclaration(n) && n.name) fns.set(n.name.text, n);
    if (
      ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer &&
      (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
    ) {
      fns.set(n.name.text, n.initializer);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return fns;
}

/** Named imports of `sf`: local name -> { from, name }. */
function namedImportsIn(sf) {
  const imports = new Map();
  for (const s of sf.statements) {
    const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : null;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const el of bindings.elements) {
      imports.set(el.name.text, { from: s.moduleSpecifier.text, name: (el.propertyName ?? el.name).text });
    }
  }
  return imports;
}

function sourceFile(file, text) {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

/** Modules read for the functions they export, parsed once. */
const parsedFiles = new Map();
function parseFile(file) {
  if (!parsedFiles.has(file)) parsedFiles.set(file, sourceFile(file, readFileSync(file, "utf8")));
  return parsedFiles.get(file);
}

/** `@/x` and relative specifiers to a source file, as the project's tsconfig maps them. */
function resolveModule(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null;
  for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + ext)) return base + ext;
  }
  return null;
}

/** The keys an object literal names, or why they cannot all be read. */
function literalKeys(obj) {
  const keys = [];
  for (const prop of obj.properties) {
    const name = ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop) ? prop.name : null;
    if (!name || !(ts.isIdentifier(name) || ts.isStringLiteral(name))) {
      return { reason: "schema keys this check cannot read" };
    }
    keys.push(name.text);
  }
  return { keys };
}

/**
 * Module-level `const S = z.object({ ... })` schemas in `sf`, with `z`
 * imported from zod: name -> the keys the schema requires, or why they cannot
 * be read. z.object drops every other key, so a body parsed with one is read
 * for exactly these.
 */
function zodObjectsIn(sf, imports) {
  const schemas = new Map();
  for (const s of sf.statements) {
    if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const d of s.declarationList.declarations) {
      const init = d.initializer;
      const callee = init && ts.isCallExpression(init) ? init.expression : null;
      if (
        !ts.isIdentifier(d.name) || !callee || !ts.isPropertyAccessExpression(callee) ||
        callee.name.text !== "object" || !ts.isIdentifier(callee.expression)
      ) {
        continue;
      }
      const z = imports.get(callee.expression.text);
      if (z?.from !== "zod" || z.name !== "z") continue;
      const shape = init.arguments[0];
      schemas.set(
        d.name.text,
        shape && ts.isObjectLiteralExpression(shape) ? literalKeys(shape) : { reason: "schema keys this check cannot read" },
      );
    }
  }
  return schemas;
}

/** Is `id` the module-level binding of its name, unshadowed where it is used? */
function isModuleLevel(id) {
  for (let n = id.parent; n && !ts.isSourceFile(n); n = n.parent) {
    if (shadows(n, id.text)) return false;
  }
  return true;
}

const ZOD_PARSES = new Set(["parse", "safeParse", "parseAsync", "safeParseAsync"]);

/** The schema `call` parses with — `S.safeParse(body)` and the like — if this file declares it. */
function schemaOf(call, ctx) {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee) || !ZOD_PARSES.has(callee.name.text)) return null;
  const id = callee.expression;
  return ts.isIdentifier(id) && isModuleLevel(id) ? ctx.schemaNamed(id.text) : null;
}

/** Resolution of names used at call sites in `sf`: its own functions, then named imports. */
function contextFor(sf, resolveImport = resolveModule) {
  const own = functionsIn(sf);
  const imports = namedImportsIn(sf);
  const schemas = zodObjectsIn(sf, imports);
  return {
    own,
    functionNamed(name) {
      if (own.has(name)) return own.get(name);
      const imp = imports.get(name);
      const file = imp ? resolveImport(sf.fileName, imp.from) : null;
      return file ? functionsIn(parseFile(file)).get(imp.name) ?? null : null;
    },
    schemaNamed: (name) => schemas.get(name) ?? null,
  };
}

const RETURNS_RESPONSE = /^(Promise<Response>|Response)$/;

/**
 * Is `e` fetch itself: `fetch`, `window.fetch`, `globalThis.fetch`, or one of
 * them bound (`fetch.bind(window)`, the usual way to inject it)? A const or a
 * default holding a bound fetch was invisible, and not even counted.
 */
function isFetchValue(e) {
  if (!e) return false;
  if (ts.isIdentifier(e)) return e.text === "fetch";
  if (ts.isPropertyAccessExpression(e)) {
    return e.name.text === "fetch" && /^(window|globalThis)$/.test(e.expression.getText());
  }
  return (
    ts.isCallExpression(e) &&
    ts.isPropertyAccessExpression(e.expression) &&
    e.expression.name.text === "bind" &&
    isFetchValue(e.expression.expression)
  );
}
const isFetchType = (t) => Boolean(t) && t.getText().replace(/\s+/g, "") === "typeoffetch";

/**
 * Does `id` name fetch where it is called: a parameter or const typed
 * `typeof fetch`, or defaulting or bound to fetch? An injected fetch
 * (`fetchImpl: typeof fetch = fetch`) was invisible: its calls were neither
 * checked nor counted.
 */
function aliasesFetch(id) {
  for (let n = id.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n)) {
      const p = n.parameters.find((x) => ts.isIdentifier(x.name) && x.name.text === id.text);
      if (p) return isFetchType(p.type) || isFetchValue(p.initializer);
    }
    if (!ts.isBlock(n) && !ts.isSourceFile(n)) continue;
    for (const s of n.statements) {
      if (!ts.isVariableStatement(s)) continue;
      const d = s.declarationList.declarations.find((x) => ts.isIdentifier(x.name) && x.name.text === id.text);
      if (d) {
        const isConst = Boolean(s.declarationList.flags & ts.NodeFlags.Const);
        return isConst && (isFetchType(d.type) || isFetchValue(d.initializer));
      }
    }
  }
  return false;
}

/** Is `call` a fetch: the global, a name for it, or a function in this file declared to return a Response? */
function isFetch(call, ctx) {
  const e = call.expression;
  if (isFetchValue(e)) return true;
  if (ts.isIdentifier(e) && aliasesFetch(e)) return true;
  const own = ts.isIdentifier(e) ? ctx.own.get(e.text) : null;
  return Boolean(own?.type && RETURNS_RESPONSE.test(own.type.getText().replace(/\s+/g, "")));
}

/**
 * Every fetch of an `/api/` path in a file, with what is read off its body.
 * A fetch whose URL has nothing literal in it is listed with `path: null`:
 * which route it calls cannot be known here.
 */
export function callSites(file, text, resolveImport) {
  const sf = sourceFile(file, text);
  const ctx = contextFor(sf, resolveImport);
  const sites = [];
  const visit = (n) => {
    if (ts.isCallExpression(n) && n.arguments.length > 0 && isFetch(n, ctx)) {
      const url = urlText(n.arguments[0]);
      const path = apiPathOf(url);
      const line = sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
      if (path) sites.push({ path, line, ...bindResponse(n, ctx) });
      else if (isRuntimeUrl(url)) sites.push({ path: null, line });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return sites;
}

function buildRouteMap() {
  const map = new Map();
  for (const file of walk(API_ROOT, (p) => p.endsWith("route.ts"))) {
    const apiPath = "/" + relative(join(ROOT, "src", "app"), dirname(file)).split("\\").join("/");
    const shape = routeResponseKeys(readFileSync(file, "utf8"));
    map.set(normalisePath(apiPath), {
      ...shape,
      readable: isReadable(shape),
      apiPath,
    });
  }
  return map;
}

/** Keys a call site reads that its route never sends. Every key counts: a body's `status` is a key like any other. */
const mismatchesOf = (keys, routeKeys) => [...keys].filter((k) => !routeKeys.has(k));

/** Why a call site is not checked at all; each is listed in OUT_OF_REACH. */
const UNREADABLE_ROUTE = "route's answers cannot be read";
const RUN_TIME_URL = "URL built at run time";

function scanCallers(routes) {
  const findings = [];
  const sites = [];
  const unchecked = [];
  const noRoute = [];
  const files = walk(
    SRC,
    (p) =>
      (p.endsWith(".ts") || p.endsWith(".tsx")) &&
      !p.includes("__tests__") &&
      !p.includes(`${join("src", "app", "api")}`) &&
      !p.includes("mocks")
  );

  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    if (!raw.includes("/api/")) continue;
    const rel = relative(ROOT, file).split("\\").join("/");
    for (const call of callSites(file, raw)) {
      const place = placeOf(call.path, routes);
      if (place.kind === "run time") {
        unchecked.push({ file: rel, line: call.line, route: "(run time)", escape: RUN_TIME_URL });
        continue;
      }
      // audit:web-api fails a call to a path no route serves; it is counted here.
      if (place.kind === "no route") {
        noRoute.push({ file: rel, line: call.line, path: call.path });
        continue;
      }
      if (place.kind === "unreadable") {
        unchecked.push({ file: rel, line: call.line, route: place.route.apiPath, escape: UNREADABLE_ROUTE });
        continue;
      }
      sites.push({ ...call, file: rel, route: place.route.apiPath });
      for (const key of mismatchesOf(call.keys, place.route.keys)) {
        findings.push({ file: rel, route: place.route.apiPath, key, line: call.line });
      }
    }
  }
  return { findings, sites, unchecked, noRoute };
}

const id = (f) => `${f.file}::${f.route}::${f.key}`;
const outId = (s) => `${s.file}::${s.route}::${s.escape}`;

/**
 * Where live occurrences (id -> count) and a ledger of allowed ones disagree:
 * `added`, ids seen more often than the ledger allows (a new occurrence of a
 * listed id counts), and `stale`, ids seen less often than it lists.
 */
export function compareLedger(live, ledger) {
  return {
    added: [...live].filter(([k, n]) => n > (ledger.get(k) ?? 0)),
    stale: [...ledger].filter(([k, n]) => (live.get(k) ?? 0) < n),
  };
}

function selfTest() {
  const fail = [];
  const check = (name, got, want) => {
    const g = JSON.stringify(got);
    const w = JSON.stringify(want);
    if (g !== w) fail.push(`${name}\n    got  ${g}\n    want ${w}`);
  };
  let checks = 0;
  const counted = (fn) => (...args) => {
    checks++;
    return fn(...args);
  };
  const expect = counted(check);

  // The invariant the route-side scan rests on. When this broke, the gate
  // blamed one route for another route's call site and looked plausible.
  for (const sample of [
    "const a = 1; // a comment that is much longer than one space\nconst b = 2;",
    "/* block\n   comment */ const c = fetch('/api/x');",
    `const d = "a string with { braces } in it"; const e = 'another';`,
  ]) {
    checks++;
    const out = stripNoise(sample);
    if (out.length !== sample.length) {
      fail.push(`stripNoise must preserve length\n    in  ${sample.length}\n    out ${out.length}`);
    }
    const lines = (s) => s.split("\n").length;
    if (lines(out) !== lines(sample)) {
      fail.push(`stripNoise must preserve line count for ${JSON.stringify(sample)}`);
    }
  }

  const ks = (src) => {
    const r = routeResponseKeys(src);
    return { keys: [...r.keys].sort(), opaque: r.opaque };
  };
  expect("shorthand properties are keys", ks("return NextResponse.json({ success: true, debts });"), {
    keys: ["debts", "success"],
    opaque: false,
  });
  expect(
    "error shapes count — reading .error is legitimate",
    ks("NextResponse.json({ success: true, data }); NextResponse.json({ error: 'x' }, { status: 500 });"),
    { keys: ["data", "error", "success"], opaque: false }
  );
  expect("nested keys are not top-level keys", ks("NextResponse.json({ usage: { thisMonth, total } });"), {
    keys: ["usage"],
    opaque: false,
  });
  expect("a spread makes the route opaque", ks("NextResponse.json({ ...base, ok: 1 });"), {
    keys: ["ok"],
    opaque: true,
  });
  expect("json(variable) makes the route opaque", ks("NextResponse.json(payload);"), {
    keys: [],
    opaque: true,
  });

  let sample = 0;
  const raw = (src, resolveImport) => callSites(`/virtual/self-test-${sample++}.tsx`, src, resolveImport);
  // A site as the tests state it: its keys, and `out` when the body escapes.
  const shown = (s) => {
    const keys = [...s.keys].sort();
    if (!s.escape) return { keys };
    return keys.length ? { keys, out: s.escape } : { out: s.escape };
  };
  const all = (src, resolveImport) =>
    raw(src, resolveImport).filter((s) => s.path).map((s) => ({ path: s.path, ...shown(s) }));
  const reads = (src, resolveImport) => {
    const [first] = raw(src, resolveImport).filter((s) => s.path);
    return first ? shown(first) : { none: true };
  };

  // Each of these was a real finding the earlier binders could not see.
  expect(
    "a response parsed on BOTH the error and success branch contributes both",
    reads(
      "const response = await fetch('/api/x');\n" +
        "if (!response.ok) { const error = await response.json(); throw new Error(error.error); }\n" +
        "const result = await response.json(); use(result.reportId);"
    ),
    { keys: ["error", "reportId"] }
  );
  expect(
    "a read inside a template interpolation counts",
    reads("const r = await fetch('/api/x'); const d = await r.json();\nmsg(`Found ${d.accountsCount} accounts`);"),
    { keys: ["accountsCount"] }
  );
  expect(
    "the literal text around an interpolation does not count",
    reads("const r = await fetch('/api/x'); const d = await r.json();\nmsg(`d.notARead and https://x/y`); use(d.real);"),
    { keys: ["real"] }
  );
  expect(
    "a nested template inside an interpolation is read",
    reads("const r = await fetch('/api/x'); const d = await r.json();\nmsg(`outer ${c ? `inner ${d.nested}` : ''} end`);"),
    { keys: ["nested"] }
  );
  expect(
    "reads bind to the parsed variable",
    reads("const r = await fetch('/api/x'); const data = await r.json(); use(data.goal);"),
    { keys: ["goal"] }
  );
  expect(
    "a destructured parse is read directly",
    reads("const r = await fetch('/api/x'); const { goal } = await r.json();"),
    { keys: ["goal"] }
  );
  expect(
    "optional chaining is a read",
    reads("const r = await fetch('/api/x'); const d = await r.json(); use(d?.goal);"),
    { keys: ["goal"] }
  );
  expect(
    "a sibling fetch keeps its own reads",
    all(
      "async function a() { const r = await fetch('/api/x'); const d = await r.json(); use(d.one); }\n" +
        "async function b() { const r = await fetch('/api/y'); const d = await r.json(); use(d.two); }"
    ),
    [
      { path: "/api/x", keys: ["one"] },
      { path: "/api/y", keys: ["two"] },
    ]
  );
  expect(
    "a key in a comment is not a read",
    reads("const r = await fetch('/api/x'); const d = await r.json(); /* d.ghost */ use(d.real);"),
    { keys: ["real"] }
  );
  expect(
    "a URL in a string does not hide the reads after it",
    reads("const base = 'https://example.com/api'; const r = await fetch('/api/x'); const d = await r.json(); use(d.missing);"),
    { keys: ["missing"] }
  );

  // The shapes the regex binder skipped in silence (117 call sites).
  expect(
    "a cast parse is read: (await r.json()) as T",
    reads("const r = await fetch('/api/x'); const d = (await r.json()) as Shape; use(d.cast);"),
    { keys: ["cast"] }
  );
  expect(
    "a cast parse with a .catch fallback is read",
    reads("const r = await fetch('/api/x'); const d = (await r.json().catch(() => ({}))) as Shape; use(d.caught);"),
    { keys: ["caught"] }
  );
  expect(
    "a conditional parse is read, its fallback is not",
    reads("const r = await fetch('/api/x'); const d = r.ok ? await r.json() : { items: [] }; use(d.cond);"),
    { keys: ["cond"] }
  );
  expect(
    "a defaulted parse is read",
    reads("const r = await fetch('/api/x'); const d = (await r.json()) ?? {}; use(d.dflt);"),
    { keys: ["dflt"] }
  );
  expect(
    "a direct read off the parse counts",
    reads("const r = await fetch('/api/x'); use((await r.json()).direct);"),
    { keys: ["direct"] }
  );
  expect(
    "a .then chain is read",
    reads("const d = await fetch('/api/x').then((r) => r.json()); use(d.chain);"),
    { keys: ["chain"] }
  );
  expect(
    "a .then callback's reads count",
    reads("fetch('/api/x').then((r) => r.json()).then((d) => use(d.cb));"),
    { keys: ["cb"] }
  );
  expect(
    "a Promise.all binds each response by position",
    all(
      "const [a, b] = await Promise.all([fetch('/api/x'), fetch('/api/y')]);\n" +
        "const bj = await b.json(); use(bj.two); const aj = await a.json(); use(aj.one);"
    ),
    [
      { path: "/api/x", keys: ["one"] },
      { path: "/api/y", keys: ["two"] },
    ]
  );
  expect(
    "a second Promise.all over the bodies binds by position too",
    reads(
      "const [a] = await Promise.all([fetch('/api/x')]);\n" +
        "const [aj] = await Promise.all([a.json()]); use(aj.staged);"
    ),
    { keys: ["staged"] }
  );
  expect(
    "a Promise.allSettled slot's .value is the response",
    reads(
      "const [s] = await Promise.allSettled([fetch('/api/x')]);\n" +
        "if (s.status === 'fulfilled' && s.value.ok) { const d = await s.value.json(); use(d.settled); }"
    ),
    { keys: ["settled"] }
  );
  expect(
    "a wrapper in the same file declared to return a Response is a fetch",
    all(
      "async function authed(u: string): Promise<Response> { return fetch(u); }\n" +
        "const r = await authed('/api/x'); const d = await r.json(); use(d.wrapped);"
    ),
    [{ path: "/api/x", keys: ["wrapped"] }]
  );
  expect(
    "a wrapper that returns something else is not a fetch",
    all("async function getJson(u: string) { return (await fetch(u)).json(); }\nconst d = await getJson('/api/x');"),
    []
  );
  expect(
    "a body handed to a parser in the same file is read there",
    reads(
      "function parse(json: unknown) { const b = json as Shape; return b.parsed; }\n" +
        "const r = await fetch('/api/x'); const v = parse(await r.json());"
    ),
    { keys: ["parsed"] }
  );
  {
    const parser = "/virtual/self-test-parser.ts";
    parsedFiles.set(
      parser,
      ts.createSourceFile(parser, "export function parseIt(json: unknown) { return (json as Shape).imported; }", ts.ScriptTarget.Latest, true)
    );
    expect(
      "a body handed to an imported parser is read there",
      reads(
        "import { parseIt } from './parser';\nconst r = await fetch('/api/x'); const v = parseIt(await r.json());",
        (_from, spec) => (spec === "./parser" ? parser : null)
      ),
      { keys: ["imported"] }
    );
  }
  expect(
    "a parameter that shadows the body is not the body",
    reads(
      "const r = await fetch('/api/x'); const d = await r.json();\n" +
        "items.map((d) => d.notOurs); use(d.ours);"
    ),
    { keys: ["ours"] }
  );
  expect(
    "a local helper that returns a settled slot's parsed body is a parse",
    reads(
      "const body = async (r: PromiseSettledResult<Response>) =>\n" +
        "  r.status === 'fulfilled' && r.value.ok ? await r.value.json().catch(() => null) : null;\n" +
        "const [s] = await Promise.allSettled([fetch('/api/x')]);\n" +
        "const [sj] = await Promise.all([body(s)]); use(sj?.helped);"
    ),
    { keys: ["helped"] }
  );
  expect(
    "a helper that returns something besides the body is not a parse",
    reads(
      "const body = async (r: Response) => (r.ok ? r.json() : r.statusText);\n" +
        "const r = await fetch('/api/x'); const v = await body(r); use(v.nope);"
    ),
    { out: "response passed to body" }
  );
  expect(
    "a response read only for .ok reads no body",
    reads("const r = await fetch('/api/x'); if (!r.ok) return;"),
    { keys: [] }
  );

  // Out of reach: said so, never guessed at.
  expect(
    "a body returned to the caller is out of reach",
    reads("async function q() { const r = await fetch('/api/x'); return r.json(); }"),
    { out: "body returned to caller" }
  );
  expect(
    "a response handed to a helper is out of reach",
    reads("const r = await fetch('/api/x'); const d = await body(r);"),
    { out: "response passed to body" }
  );
  expect(
    "responses kept as an array are out of reach",
    reads("const rs = await Promise.all([fetch('/api/x')]); rs.some((x) => !x.ok);"),
    { out: "Promise.all results handled as an array" }
  );

  // Every use is accounted for (slice 3 panel, 2026-10-23). Each of these was
  // counted as checked, with nothing read, while the body went elsewhere.
  expect(
    "a body handed to a function this check cannot see is out of reach; its reads are still checked",
    reads("const r = await fetch('/api/x'); const d = await r.json(); setProfile(d); use(d.name);"),
    { keys: ["name"], out: "body passed to setProfile" }
  );
  expect(
    "a body returned after it is parsed is out of reach",
    reads("async function q() { const r = await fetch('/api/x'); const d = await r.json(); return d; }"),
    { out: "body returned to caller" }
  );
  expect(
    "a body read with a computed key is out of reach",
    reads("const r = await fetch('/api/x'); const d = await r.json(); const f = 'k'; use(d[f]);"),
    { out: "body read with a computed key" }
  );
  expect(
    "a body spread into an object is out of reach",
    reads("const r = await fetch('/api/x'); const d = await r.json(); save({ ...d });"),
    { out: "unparsed shape: body in SpreadAssignment" }
  );
  expect(
    "a body a parser passes on is out of reach",
    reads(
      "function normalize(v: any) { return v.missing; }\n" +
        "function parse(json: any) { return normalize(json); }\n" +
        "const r = await fetch('/api/x'); const d = await r.json(); parse(d);"
    ),
    { out: "body passed on to normalize" }
  );

  // Boundary schemas (slice 3c panel, 2026-10-23). The analytics page checks
  // its answer with zod, and handing the body to safeParse put the site out of
  // reach: validating at the boundary cost it the check against the route.
  const ZOD = 'import { z } from "zod";\n';
  const FETCHED = "const r = await fetch('/api/x');";
  expect(
    "a body parsed by a same-file zod object schema reads the schema's keys",
    reads(`${ZOD}const S = z.object({ one: z.string(), "two": z.number() });\n${FETCHED} const a = S.safeParse(await r.json());`),
    { keys: ["one", "two"] }
  );
  expect(
    "parse reads them as safeParse does",
    reads(`${ZOD}const S = z.object({ one: z.string() });\n${FETCHED} use(S.parse(await r.json()));`),
    { keys: ["one"] }
  );
  expect(
    "a schema whose keys cannot all be read leaves the body out of reach",
    reads(`${ZOD}const S = z.object({ ...base, one: z.string() });\n${FETCHED} const a = S.safeParse(await r.json());`),
    { out: "body parsed by S.safeParse, schema keys this check cannot read" }
  );
  expect(
    "an object() from anything but zod is not a schema",
    reads(`import { z } from "./z";\nconst S = z.object({ one: 1 });\n${FETCHED} const a = S.parse(await r.json());`),
    { out: "body passed to S.parse" }
  );
  expect(
    "a name shadowing the schema where the body is parsed is not the schema",
    reads(
      `${ZOD}const S = z.object({ one: z.string() });\n` +
        `async function f(S: Parser) { ${FETCHED} const a = S.parse(await r.json()); }`
    ),
    { out: "body passed to S.parse" }
  );
  expect(
    "a schema that could be reassigned is not trusted",
    reads(`${ZOD}let S = z.object({ one: z.string() });\n${FETCHED} const a = S.parse(await r.json());`),
    { out: "body passed to S.parse" }
  );
  expect(
    "a reassigned body variable is out of reach, and none of its reads is attributed",
    reads("const r = await fetch('/api/x'); let d = await r.json(); d = other(); use(d.k);"),
    { out: "body variable reassigned" }
  );
  expect(
    "a reassigned response is out of reach, and neither fetch is credited with the other's reads",
    all("let r = await fetch('/api/a'); r = await fetch('/api/b'); const d = await r.json(); use(d.b);"),
    [
      { path: "/api/a", out: "response variable reassigned" },
      { path: "/api/b", out: "response assigned elsewhere" },
    ]
  );
  expect(
    "a response kept in an object is out of reach",
    reads("const r = await fetch('/api/x'); pending.set('x', { r });"),
    { out: "unparsed shape: response in ShorthandPropertyAssignment" }
  );
  expect(
    "a response read as text is out of reach",
    reads("const r = await fetch('/api/x'); const t = await r.text();"),
    { out: "response read with .text" }
  );
  expect(
    "testing or logging a body reads no key",
    reads(
      "const r = await fetch('/api/x'); const d = await r.json();\n" +
        "if (!d) return; console.error('got', d); if (d && typeof d === 'object' && Array.isArray(d) === false) use(d.k);"
    ),
    { keys: ["k"] }
  );
  expect(
    "a rest element's reads are the body's",
    reads("const r = await fetch('/api/x'); const { a, ...rest } = await r.json(); use(rest.b);"),
    { keys: ["a", "b"] }
  );
  expect(
    "a catch binding is not the body",
    reads("const r = await fetch('/api/x'); const d = await r.json(); try { work(); } catch (d) { use(d.missing); } use(d.real);"),
    { keys: ["real"] }
  );
  // In a script, a top-level `await (` parses as a call to `await`; real code
  // is in an async function.
  expect(
    "a response used where it is made reads no body",
    reads("async function f() { use((await fetch('/api/x')).ok); }"),
    { keys: [] }
  );
  expect(
    "a response parsed where it is made is read",
    all("async function f() { const d = await (await fetch('/api/y')).json(); use(d.k); }"),
    [{ path: "/api/y", keys: ["k"] }]
  );
  expect(
    "a body kept in React state is read wherever the state is",
    reads(
      "function Page() {\n" +
        "  const [data, setData] = useState<Shape | null>(null);\n" +
        "  useEffect(() => { (async () => { const r = await fetch('/api/x'); setData(await r.json()); })(); }, []);\n" +
        "  const total = useMemo(() => 1, [data]);\n" +
        "  if (!data) return null;\n" +
        "  return <p>{data.summary.total}</p>;\n" +
        "}"
    ),
    { keys: ["summary"] }
  );
  expect(
    "state that is also set from somewhere else is out of reach",
    reads(
      "function Page() {\n" +
        "  const [data, setData] = useState(null);\n" +
        "  async function load() { const r = await fetch('/api/x'); setData(await r.json()); }\n" +
        "  function demo() { setData(sample); }\n" +
        "  return <p>{data?.k}</p>;\n" +
        "}"
    ),
    { out: "body passed to setData, which is also set elsewhere" }
  );
  expect(
    "state reset to nothing is still the body's",
    reads(
      "function Page() {\n" +
        "  const [data, setData] = useState(null);\n" +
        "  async function load() { setData(null); const r = await fetch('/api/x'); setData(await r.json()); }\n" +
        "  return <p>{data?.k}</p>;\n" +
        "}"
    ),
    { keys: ["k"] }
  );
  expect(
    "state handed to a child is out of reach",
    reads(
      "function Page() {\n" +
        "  const [data, setData] = useState(null);\n" +
        "  async function load() { const r = await fetch('/api/x'); setData(await r.json()); }\n" +
        "  return <Chart data={data} />;\n" +
        "}"
    ),
    { out: "unparsed shape: body in JsxExpression" }
  );
  expect(
    "`'key' in body` reads the key",
    reads("const r = await fetch('/api/x'); const p: unknown = await r.json(); if (p && typeof p === 'object' && 'data' in p) use(1);"),
    { keys: ["data"] }
  );
  expect(
    "a body used as a fallback is out of reach",
    reads("const r = await fetch('/api/x'); const d = await r.json(); setReport(d.data ?? d);"),
    { keys: ["data"], out: "body used as a fallback" }
  );
  expect(
    "serialising a body reads no key",
    reads("const r = await fetch('/api/x'); const d = await r.json(); save(JSON.stringify(d)); use(d.k);"),
    { keys: ["k"] }
  );
  expect("a body's status, type or url is a key like any other", mismatchesOf(new Set(["status", "type", "url", "success"]), new Set(["success"])), [
    "status",
    "type",
    "url",
  ]);

  // Which route a URL names.
  expect(
    "a URL built by concatenation names its route",
    all("const r = await fetch('/api/x' + '?full=1'); const d = await r.json(); use(d.k);"),
    [{ path: "/api/x", keys: ["k"] }]
  );
  expect(
    "a URL held in a const names its route",
    all("const url = `/api/x/${id}`; const r = await fetch(url); const d = await r.json(); use(d.k);"),
    [{ path: "/api/x/${}", keys: ["k"] }]
  );
  expect(
    "another origin's /api/ is not this app's",
    all("const r = await fetch('https://third.party/api/x'); const d = await r.json(); use(d.k);"),
    []
  );
  expect(
    "a URL known only at run time is listed, not guessed",
    raw("async function get(u: string) { const r = await fetch(u); return r; }").map((s) => s.path),
    [null]
  );

  // What a route can send.
  const rd = (src) => {
    const r = routeResponseKeys(src);
    return { keys: [...r.keys].sort(), readable: isReadable(r) };
  };
  expect("an empty object is a readable answer with no keys", rd("return NextResponse.json({});"), { keys: [], readable: true });
  expect(
    "Response.json is an answer",
    rd("if (a) return Response.json({ success: true }); return NextResponse.json({ error: 'x' });"),
    { keys: ["error", "success"], readable: true }
  );
  expect("a hand-built Response with a body cannot be read", rd("return new Response(JSON.stringify({ a: 1 }));"), {
    keys: [],
    readable: false,
  });
  expect(
    "a hand-built Response with no body adds nothing",
    rd("if (a) return new NextResponse(null, { status: 204 }); return NextResponse.json({ ok: 1 });"),
    { keys: ["ok"], readable: true }
  );
  expect("a route with no answer in its own file is not readable", rd("return apiError('x');"), { keys: [], readable: false });
  expect("a key whose value is undefined is never sent", rd("return NextResponse.json({ success: true, missing: undefined });"), {
    keys: ["success"],
    readable: true,
  });
  expect(
    "an answer in a route's comment is not one it sends",
    rd("return NextResponse.json({ ok: 1 }); // NextResponse.json({ ghost: 1 })"),
    { keys: ["ok"], readable: true }
  );
  // Strings are blanked before keys are read, so a quoted key cannot be read.
  // Its route is then unreadable and every caller is ledgered, never passed.
  expect("a quoted key makes the route unreadable, not keyless", rd('return NextResponse.json({ "success": true });'), {
    keys: [],
    readable: false,
  });

  // A fetch by another name.
  expect(
    "an injected fetch is a fetch",
    reads(
      "async function load(fetchImpl: typeof fetch = fetch) {\n" +
        "  const r = await fetchImpl('/api/alerts'); if (!r.ok) return; const b = await r.json(); use(b.data);\n}"
    ),
    { keys: ["data"] }
  );
  expect(
    "a parameter typed typeof fetch is a fetch, with no default",
    reads("async function load(f: typeof fetch) { const r = await f('/api/alerts'); const b = await r.json(); use(b.data); }"),
    { keys: ["data"] }
  );
  expect(
    "a parameter defaulting to fetch is a fetch",
    reads("async function load(f = fetch) { const r = await f('/api/alerts'); const b = await r.json(); use(b.data); }"),
    { keys: ["data"] }
  );
  expect(
    "a const bound to fetch is a fetch",
    reads("const get = fetch; const r = await get('/api/alerts'); const b = await r.json(); use(b.data);"),
    { keys: ["data"] }
  );
  expect(
    "a bound fetch held in a const is a fetch",
    reads("const get = fetch.bind(window); const r = await get('/api/alerts'); const b = await r.json(); use(b.data);"),
    { keys: ["data"] }
  );
  expect(
    "window.fetch held in a const is a fetch",
    reads("const get = window.fetch; const r = await get('/api/alerts'); const b = await r.json(); use(b.data);"),
    { keys: ["data"] }
  );
  expect(
    "a bound fetch as a default is a fetch",
    reads(
      "async function load(f = globalThis.fetch.bind(globalThis)) {\n" +
        "  const r = await f('/api/alerts'); const b = await r.json(); use(b.data);\n}"
    ),
    { keys: ["data"] }
  );
  expect(
    "binding something else does not make a fetch",
    reads("const get = load.bind(window); const r = await get('/api/alerts'); const b = await r.json(); use(b.data);"),
    { none: true }
  );
  expect(
    "a name is not a fetch for being called fetchImpl",
    reads("async function load(fetchImpl: Loader) { const r = await fetchImpl('/api/alerts'); use((await r.json()).data); }"),
    { none: true }
  );
  expect(
    "a let that once held fetch is not trusted",
    reads("let get = fetch; get = other; const r = await get('/api/alerts'); const b = await r.json(); use(b.data);"),
    { none: true }
  );

  // Where a call lands. Nothing is dropped: each kind is checked, ledgered or
  // counted for audit:web-api.
  const map = new Map([
    [normalisePath("/api/goals/[id]"), { apiPath: "/api/goals/[id]", readable: true }],
    [normalisePath("/api/report"), { apiPath: "/api/report", readable: false }],
  ]);
  const kind = (path) => placeOf(path, map).kind;
  expect("a call to a dynamic route lands on it", kind("/api/goals/${}"), "readable");
  expect("a call to a route that cannot be read is not checked", kind("/api/report"), "unreadable");
  expect("a call to a path no route serves is counted, not dropped", kind("/api/nowhere"), "no route");
  expect("a URL known only at run time is counted", kind(null), "run time");
  expect(
    "a catch-all route fails the gate rather than swallowing its calls",
    unmatchableRoutes(["/api/items/[...slug]", "/api/docs/[[...rest]]", "/api/goals/[id]"]),
    ["/api/items/[...slug]", "/api/docs/[[...rest]]"]
  );

  // The ledgers count occurrences.
  const ledger = (live, allowed) => {
    const r = compareLedger(new Map(live), new Map(allowed));
    return { added: r.added.map(([k]) => k), stale: r.stale.map(([k]) => k) };
  };
  expect("another occurrence of a listed entry is new", ledger([["a", 2]], [["a", 1]]), { added: ["a"], stale: [] });
  expect("an unlisted entry is new", ledger([["b", 1]], []), { added: ["b"], stale: [] });
  expect("a listed entry that is gone is stale", ledger([], [["a", 1]]), { added: [], stale: ["a"] });
  expect("fewer occurrences than listed is stale", ledger([["a", 1]], [["a", 2]]), { added: [], stale: ["a"] });
  expect("as many as listed passes", ledger([["a", 2]], [["a", 2]]), { added: [], stale: [] });

  if (fail.length) {
    console.error(`SELF-TEST FAILED (${fail.length} of ${checks})\n\n  ${fail.join("\n\n  ")}\n`);
    process.exit(2);
  }
  console.log(`self-test: ${checks} passed`);
}

function countBy(items, key) {
  const counts = new Map();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }

  const routes = buildRouteMap();
  const readable = [...routes.values()].filter((r) => r.readable);
  const unmatchable = unmatchableRoutes([...routes.values()].map((r) => r.apiPath));
  const { findings, sites, unchecked, noRoute } = scanCallers(routes);

  const mismatches = compareLedger(countBy(findings, id), BASELINE);
  const newIds = new Set(mismatches.added.map(([k]) => k));
  const blocking = findings.filter((f) => newIds.has(id(f)));
  const stale = mismatches.stale.map(([k]) => k);

  const out = sites.filter((s) => s.escape);
  const partly = out.filter((s) => s.keys.size > 0);
  const notRead = [...out, ...unchecked];
  const escapes = compareLedger(countBy(notRead, outId), OUT_OF_REACH);
  const newOut = escapes.added;
  const staleOut = escapes.stale;
  const listed = [...BASELINE.values()].reduce((a, b) => a + b, 0);
  const toUnreadable = unchecked.filter((s) => s.escape === UNREADABLE_ROUTE).length;

  console.log(
    `routes: ${routes.size} (${readable.length} statically readable) · ` +
      `call sites to them: ${sites.length} (${sites.length - out.length} checked, ` +
      `${partly.length} partly checked, ${out.length - partly.length} out of reach) · ` +
      `not checked: ${toUnreadable} to unreadable routes, ${unchecked.length - toUnreadable} with a URL built at run time · ` +
      `${noRoute.length} to no route (audit:web-api) · mismatches: ${findings.length} · baselined: ${listed}`
  );
  if (process.argv.includes("--verbose")) {
    for (const s of notRead) console.log(`  not read  ${s.file}:${s.line}  ${s.route}  (${s.escape})`);
    for (const s of noRoute) console.log(`  no route  ${s.file}:${s.line}  ${s.path}`);
  }

  if (unmatchable.length) {
    console.error(
      `\nFAIL — route(s) this check cannot match a call to:\n\n  ${unmatchable.join("\n  ")}\n\n` +
        "A catch-all serves any number of segments, and normalisePath matches one\n" +
        "segment per `[param]`; its calls would be counted as going nowhere. Teach\n" +
        "the matching about catch-alls, with a self-test, before adding one.\n"
    );
  }

  if (blocking.length) {
    console.error(`\nFAIL — ${blocking.length} response key(s) the route never returns:\n`);
    for (const f of blocking) {
      const r = routes.get(normalisePath(f.route));
      console.error(`  ${f.file}:${f.line}`);
      console.error(`    reads  .${f.key}`);
      console.error(`    ${f.route} returns  ${[...r.keys].sort().join(", ")}\n`);
    }
    console.error(
      "Read the route, not the component: the component is the one that is wrong\n" +
        "about the shape. Casting the response (`as T`) is what hides this from tsc,\n" +
        "so removing the cast is usually the real fix.\n"
    );
  }

  if (newOut.length) {
    console.error(`\nFAIL — ${newOut.length} new call site(s) this check cannot read:\n`);
    for (const [k, n] of newOut) {
      const [file, route, reason] = k.split("::");
      const lines = notRead.filter((s) => outId(s) === k).map((s) => s.line).join(", ");
      console.error(`  ${file}:${lines}  ${route}\n    ${reason} (${n}, ${OUT_OF_REACH.get(k) ?? 0} allowed)\n`);
    }
    console.error(
      "A mismatch there would pass unseen. Parse the body in the calling function\n" +
        "(`const body = (await res.json()) as T`), give the fetch a URL it can read,\n" +
        "or make the route answer with NextResponse.json({ ... }) in its own file.\n" +
        "If none of those can be done, add the entry to OUT_OF_REACH with the reason.\n"
    );
  }

  if (stale.length || staleOut.length) {
    console.error(
      `\nBaselined entries that no longer apply. Remove them from this file so the\n` +
        `lists keep shrinking:\n\n  ${[...stale, ...staleOut.map(([k]) => k)].join("\n  ")}\n`
    );
  }

  const failed = unmatchable.length || blocking.length || stale.length || newOut.length || staleOut.length;
  if (!failed) {
    console.log(
      `PASSED — ${sites.length - out.length} call site(s) checked; ${notRead.length} not read in full ` +
        `(${partly.length} partly checked, ${out.length - partly.length} out of reach, ${unchecked.length} not checked) ` +
        `and ${listed} mismatch(es) remain listed in this file as tracked debt.`
    );
  }
  process.exitCode = failed ? 1 : 0;
}

main();
