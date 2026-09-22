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
 * WHAT IT WILL NOT DO. Any route whose response shape cannot be read
 * statically — a spread, or `NextResponse.json(someVariable)` — is skipped
 * rather than guessed at. A reported mismatch is a claim about code that was
 * read. That costs recall: 38 of 360 routes are unreadable this way and are
 * not covered. Better a gate nobody learns to ignore.
 *
 * Usage:
 *   node scripts/audit-response-envelope.mjs [--self-test]
 */

import { readFileSync, readdirSync, statSync } from "fs";
import { join, dirname, relative } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API_ROOT = join(ROOT, "src", "app", "api");
const SRC = join(ROOT, "src");

/**
 * Mismatches that predate this gate, as "<file>::<route>::<key>".
 *
 * Shrink-only: the gate fails if an entry here stops being a mismatch, which
 * forces the list down as the debt is paid rather than letting it rot.
 */
const BASELINE = new Set([
  // Deliberate, not a defect. The analyze route is a gated 501 — it was
  // returning a FABRICATED analysis and was stopped on purpose — so the page
  // correctly falls through to its "not available" message. Remove this entry
  // when the route is built for real.
  "src/app/marketplace/analysis/page.tsx::/api/credit-report/analyze::results",

  // Dead code behind a request that always 400s: the page posts `loan_id` to a
  // route that requires `loan` + `error_type`. Fixing the key would not make
  // the page work. Full evidence and the three options in
  // docs/specs/student-loan-dispute-wiring.md.
  "src/app/disputes/student-loans/page.tsx::/api/disputes/generate-student-loan::strategies",
]);

/** Property reads that are never a response key — DOM, Promise, Array, Response. */
const NOT_A_KEY = new Set([
  "ok", "status", "statusText", "headers", "url", "redirected", "type",
  "json", "text", "blob", "arrayBuffer", "formData", "clone", "body",
  "then", "catch", "finally",
  "map", "filter", "forEach", "find", "findIndex", "some", "every", "reduce",
  "slice", "splice", "sort", "reverse", "concat", "join", "includes",
  "indexOf", "lastIndexOf", "flat", "flatMap", "at", "keys", "values",
  "entries", "length", "toString", "valueOf", "hasOwnProperty",
  "appendChild", "removeChild", "click", "remove", "href", "download",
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
    let m = /^([A-Za-z_$][\w$]*)\s*:/.exec(p);
    if (m) {
      keys.add(m[1]);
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
 */
export function routeResponseKeys(src) {
  const clean = stripNoise(src);
  const keys = new Set();
  let opaque = false;
  const call = /NextResponse\.json\(\s*/g;
  let m;
  while ((m = call.exec(clean)) !== null) {
    if (clean[m.index + m[0].length] !== "{") {
      opaque = true; // json(variable) — shape unknowable from here
      continue;
    }
    const { body } = objectBody(clean, m.index + m[0].length);
    const got = topLevelKeys(body);
    for (const k of got.keys) keys.add(k);
    opaque = opaque || got.opaque;
  }
  return { keys, opaque };
}

/** `/api/a/[id]/b` and a caller's `/api/a/${x}/b` both reduce to `/api/a/*​/b`. */
function normalisePath(p) {
  return p.replace(/\[[^\]]+\]/g, "*").replace(/\$\{[^}]*\}/g, "*");
}

/**
 * Keys read off the parsed body of a `fetch` response.
 *
 * Binds to the variable actually assigned from `.json()` and stops at the end
 * of that variable's enclosing block, so a later unrelated `fetch` in the same
 * function cannot contribute its reads to this one.
 *
 * A response is often parsed TWICE — once on the error branch, once on the
 * success branch:
 *
 *     if (!response.ok) { const error = await response.json(); throw ... }
 *     const result = await response.json();
 *
 * Binding only the first of those checked `error.error` and never looked at
 * `result.<anything>`, which is where the real mismatches live: the error
 * branch reads `.error`, and almost every route does return an `error` key, so
 * the gate agreed with itself and moved on. Every `.json()` taken off the same
 * response now contributes, which is how the shape below was found —
 * /api/credit-bureau/report answers {success, data} and CreditReportImport
 * read `result.accountsCount`, rendering "Found undefined accounts."
 */
export function keysReadFrom(clean, fetchIndex) {
  // A fetch inside `Promise.all([...])` cannot be bound to a parse by position
  // at all: the responses are destructured in array order, so neither the
  // nearest following `.json()` nor the nearest preceding one is reliably ours.
  // Look back to the start of the statement and refuse the whole construct.
  const LOOKBACK = 600;
  const before = clean.slice(Math.max(0, fetchIndex - LOOKBACK), fetchIndex);
  const stmt = before.slice(before.lastIndexOf(";") + 1);
  if (/Promise\s*\.\s*(all|allSettled)\s*\(/.test(stmt)) {
    return { keys: new Set(), bound: false };
  }

  const after = clean.slice(fetchIndex, fetchIndex + 1500);

  // Which variable holds this response? `const response = await fetch(...)`.
  // Knowing it lets us match only `.json()` calls made on THIS response, so a
  // second parse of it is ours and a neighbouring fetch's parse is not.
  const holder = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:await\s+)?$/.exec(
    before
  );
  const holderName = holder ? holder[1] : null;

  const parseRe = holderName
    ? new RegExp(
        `(?:const|let|var)\\s+(\\{[^}]*\\}|[A-Za-z_$][\\w$]*)\\s*(?::[^=]+)?=\\s*(?:await\\s+)?${holderName}\\s*\\.json\\(\\)`,
        "g"
      )
    : /(?:const|let|var)\s+(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:await\s+)?[A-Za-z_$][\w$]*\.json\(\)/g;

  // `Promise.all([fetch(a), fetch(b)])` then destructured: the first `.json()`
  // after fetch(b) belongs to fetch(a), so the binding is a guess. Refuse it.
  // The slice starts past our own `fetch(` token, which is at index 0.
  const OWN_TOKEN = "fetch(".length;

  const keys = new Set();
  let bound = false;
  let parse;
  while ((parse = parseRe.exec(after)) !== null) {
    if (/\bfetch\s*\(/.test(after.slice(OWN_TOKEN, parse.index))) {
      // Another fetch got between us and this parse. If it happened before we
      // bound anything the whole call site is unreadable; if we already have a
      // binding, stop rather than attribute someone else's reads to it.
      if (!bound) return { keys: new Set(), bound: false };
      break;
    }

    const target = parse[1].trim();
    bound = true;

    if (target.startsWith("{")) {
      for (const part of topLevelParts(target.slice(1, -1))) {
        const name = part.split(":")[0].split("=")[0].trim().replace(/^\.\.\./, "");
        if (/^[A-Za-z_$][\w$]*$/.test(name)) keys.add(name);
      }
      continue;
    }

    // Named binding: scan to the end of its enclosing block.
    const start = fetchIndex + parse.index + parse[0].length;
    let depth = 0;
    let end = clean.length;
    for (let i = start; i < clean.length; i++) {
      const ch = clean[i];
      if (ch === "{") depth++;
      else if (ch === "}") {
        if (depth === 0) {
          end = i;
          break;
        }
        depth--;
      }
    }
    const scope = clean.slice(start, end);
    const read = new RegExp(`\\b${target}\\s*(?:\\?\\.|\\.)\\s*([A-Za-z_$][\\w$]*)`, "g");
    let r;
    while ((r = read.exec(scope)) !== null) keys.add(r[1]);

    const destructure = new RegExp(
      `(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*${target}\\b`,
      "g"
    );
    while ((r = destructure.exec(scope)) !== null) {
      for (const part of topLevelParts(r[1])) {
        const name = part.split(":")[0].split("=")[0].trim().replace(/^\.\.\./, "");
        if (/^[A-Za-z_$][\w$]*$/.test(name)) keys.add(name);
      }
    }
  }

  if (!bound) return { keys: new Set(), bound: false };
  return { keys, bound: true };
}

function buildRouteMap() {
  const map = new Map();
  for (const file of walk(API_ROOT, (p) => p.endsWith("route.ts"))) {
    const apiPath = "/" + relative(join(ROOT, "src", "app"), dirname(file)).split("\\").join("/");
    map.set(normalisePath(apiPath), {
      ...routeResponseKeys(readFileSync(file, "utf8")),
      apiPath,
    });
  }
  return map;
}

function scanCallers(routes) {
  const findings = [];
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
    const clean = stripNoise(raw);
    const rel = relative(ROOT, file).split("\\").join("/");

    // Paths survive stripNoise only in the raw text, so locate them there and
    // map the index across — both strings have identical length by construction.
    const call = /fetch\(\s*[`"']([^`"'\s?]*\/api\/[^`"'\s?]*)/g;
    let m;
    while ((m = call.exec(raw)) !== null) {
      const route = routes.get(normalisePath(m[1].replace(/\/$/, "")));
      if (!route || route.opaque || route.keys.size === 0) continue;

      const { keys, bound } = keysReadFrom(clean, m.index);
      if (!bound) continue;

      for (const key of keys) {
        if (route.keys.has(key) || NOT_A_KEY.has(key)) continue;
        findings.push({ file: rel, route: route.apiPath, key });
      }
    }
  }
  return findings;
}

const id = (f) => `${f.file}::${f.route}::${f.key}`;

function selfTest() {
  const fail = [];
  const check = (name, got, want) => {
    const g = JSON.stringify(got);
    const w = JSON.stringify(want);
    if (g !== w) fail.push(`${name}\n    got  ${g}\n    want ${w}`);
  };

  // The invariant the whole scan rests on. When this broke, the gate blamed
  // one route for another route's call site and looked entirely plausible.
  for (const sample of [
    "const a = 1; // a comment that is much longer than one space\nconst b = 2;",
    "/* block\n   comment */ const c = fetch('/api/x');",
    `const d = "a string with { braces } in it"; const e = 'another';`,
  ]) {
    const out = stripNoise(sample);
    if (out.length !== sample.length) {
      fail.push(
        `stripNoise must preserve length\n    in  ${sample.length}\n    out ${out.length}`
      );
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

  check(
    "shorthand properties are keys",
    ks("return NextResponse.json({ success: true, debts });"),
    { keys: ["debts", "success"], opaque: false }
  );
  check(
    "error shapes count — reading .error is legitimate",
    ks(
      "NextResponse.json({ success: true, data }); NextResponse.json({ error: 'x' }, { status: 500 });"
    ),
    { keys: ["data", "error", "success"], opaque: false }
  );
  check(
    "nested keys are not top-level keys",
    ks("NextResponse.json({ usage: { thisMonth, total } });"),
    { keys: ["usage"], opaque: false }
  );
  check("a spread makes the route opaque", ks("NextResponse.json({ ...base, ok: 1 });"), {
    keys: ["ok"],
    opaque: true,
  });
  check("json(variable) makes the route opaque", ks("NextResponse.json(payload);"), {
    keys: [],
    opaque: true,
  });

  const reads = (src) => {
    const r = keysReadFrom(stripNoise(src), src.indexOf("fetch("));
    return { keys: [...r.keys].sort(), bound: r.bound };
  };

  // Both of these were silently unreadable, and each cost a real finding:
  // .reportId hid behind the error-branch parse, .accountsCount behind a
  // template literal. A gate that cannot see a read cannot flag it.
  check(
    "a response parsed on BOTH the error and success branch contributes both",
    reads(
      "const response = await fetch('/api/x');\n" +
        "if (!response.ok) { const error = await response.json(); throw new Error(error.error); }\n" +
        "const result = await response.json(); use(result.reportId);"
    ),
    { keys: ["error", "reportId"], bound: true }
  );
  check(
    "a read inside a template interpolation counts",
    reads(
      "const r = await fetch('/api/x'); const d = await r.json();\n" +
        "msg(`Found ${d.accountsCount} accounts`);"
    ),
    { keys: ["accountsCount"], bound: true }
  );
  check(
    "the literal text around an interpolation still does not count",
    reads(
      "const r = await fetch('/api/x'); const d = await r.json();\n" +
        "msg(`d.notARead and https://x/y`); use(d.real);"
    ),
    { keys: ["real"], bound: true }
  );
  check(
    "a nested template inside an interpolation is handled",
    reads(
      "const r = await fetch('/api/x'); const d = await r.json();\n" +
        "msg(`outer ${cond ? `inner ${d.nested}` : ''} end`);"
    ),
    { keys: ["nested"], bound: true }
  );

  check(
    "reads bind to the parsed variable",
    reads("const r = await fetch('/api/x'); const data = await r.json(); use(data.goal);"),
    { keys: ["goal"], bound: true }
  );
  check(
    "destructured parse is read directly",
    reads("const r = await fetch('/api/x'); const { goal } = await r.json();"),
    { keys: ["goal"], bound: true }
  );
  check(
    "optional chaining still counts as a read",
    reads("const r = await fetch('/api/x'); const d = await r.json(); use(d?.goal);"),
    { keys: ["goal"], bound: true }
  );
  check(
    "a later sibling fetch does not leak its reads in",
    reads(
      "async function a() { const r = await fetch('/api/x'); const d = await r.json(); use(d.one); }\n" +
        "async function b() { const r2 = await fetch('/api/y'); const d2 = await r2.json(); use(d2.two); }"
    ),
    { keys: ["one"], bound: true }
  );
  check(
    "a Promise.all of fetches is unbindable, not guessed at",
    reads(
      "const [a, b] = await Promise.all([fetch('/api/x'), fetch('/api/y')]);\n" +
        "const aj = await a.json(); use(aj.one);"
    ),
    { keys: [], bound: false }
  );
  {
    // Deliberately the SECOND fetch. `reads()` starts at the first one, so
    // using it here re-ran the leading-position case and would have passed
    // even with the trailing-position guard removed.
    const src =
      "const [a, b] = await Promise.all([fetch('/api/x'), fetch('/api/y')]);\n" +
      "const bj = await b.json(); use(bj.two);";
    const second = src.indexOf("fetch(", src.indexOf("fetch(") + 1);
    const r = keysReadFrom(stripNoise(src), second);
    check(
      "the trailing fetch of a Promise.all is refused too",
      { keys: [...r.keys].sort(), bound: r.bound },
      { keys: [], bound: false }
    );
  }
  check(
    "an unparsed response reports nothing rather than guessing",
    reads("const r = await fetch('/api/x'); if (!r.ok) return;"),
    { keys: [], bound: false }
  );
  check(
    "a URL in a string is not a line comment",
    reads(
      "const base = \"https://example.com/api\"; const r = await fetch('/api/x');\n" +
        "const d = await r.json(); use(d.missing);"
    ),
    { keys: ["missing"], bound: true }
  );
  check(
    "a protocol-relative URL does not blank the rest of the line either",
    reads(
      "const cdn = '//cdn.example.com'; const r = await fetch('/api/x'); const d = await r.json(); use(d.one);"
    ),
    { keys: ["one"], bound: true }
  );
  check(
    "a template literal is blanked like any other string",
    reads(
      "const t = `https://x/${y}`; const r = await fetch('/api/x'); const d = await r.json(); use(d.two);"
    ),
    { keys: ["two"], bound: true }
  );
  check(
    "a key in a comment is not a read",
    reads("const r = await fetch('/api/x'); const d = await r.json(); /* d.ghost */ use(d.real);"),
    { keys: ["real"], bound: true }
  );

  if (fail.length) {
    console.error(`SELF-TEST FAILED (${fail.length})\n\n  ${fail.join("\n\n  ")}\n`);
    process.exit(2);
  }
  console.log("self-test: 23 passed");
}

function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }

  const routes = buildRouteMap();
  const readable = [...routes.values()].filter((r) => !r.opaque && r.keys.size > 0);
  const findings = scanCallers(routes);

  const blocking = findings.filter((f) => !BASELINE.has(id(f)));
  const live = new Set(findings.map(id));
  const stale = [...BASELINE].filter((b) => !live.has(b));

  console.log(
    `routes: ${routes.size} (${readable.length} statically readable) · ` +
      `mismatches: ${findings.length} · baselined: ${BASELINE.size}`
  );

  if (blocking.length) {
    console.error(`\nFAIL — ${blocking.length} response key(s) the route never returns:\n`);
    for (const f of blocking) {
      const r = routes.get(normalisePath(f.route));
      console.error(`  ${f.file}`);
      console.error(`    reads  .${f.key}`);
      console.error(`    ${f.route} returns  ${[...r.keys].sort().join(", ")}\n`);
    }
    console.error(
      "Read the route, not the component: the component is the one that is wrong\n" +
        "about the shape. Casting the response (`as T`) is what hides this from tsc,\n" +
        "so removing the cast is usually the real fix.\n"
    );
  }

  if (stale.length) {
    console.error(
      `\n${stale.length} baselined mismatch(es) no longer exist. Remove them from\n` +
        `BASELINE in this file so the list keeps shrinking:\n\n  ${stale.join("\n  ")}\n`
    );
  }

  if (!blocking.length && !stale.length) {
    console.log(
      BASELINE.size
        ? `PASSED — ${BASELINE.size} pre-existing mismatch(es) remain baselined as tracked debt.`
        : "PASSED"
    );
  }

  process.exitCode = blocking.length || stale.length ? 1 : 0;
}

main();
