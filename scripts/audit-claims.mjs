#!/usr/bin/env node
/**
 * audit:claims — product copy must not claim users, results or guarantees the
 * product cannot show.
 *
 * WHY. Fynvita is pre-launch and sells credit repair and money tools. Review
 * 1792706547 found, in live copy: invented testimonials with score gains,
 * "50K+ Active Users", "98% User Satisfaction", "94% success rate" on the
 * landing page, success-rate claims on four credit-repair pages, and a
 * money-back guarantee the Terms contradict. Two honesty passes and every
 * existing gate missed them: audit:screen-data saw the testimonial array and
 * its baseline filed it as product content; audit:inline-metrics only reads a
 * text node shaped like a single number. Claims like these are an FTC
 * endorsement-rule problem anywhere and a CROA problem (15 U.S.C. 1679b) on a
 * credit-repair surface.
 *
 * WHAT IT READS. Every string literal, template-literal text and JSX element
 * under src/app, src/components, mobile-app/app and mobile-app/src, through the
 * TypeScript parser — so comments, which document past removals, are never
 * read, and an `{expression}` is data, not copy. Tests are skipped. A JSX
 * element is read the way it renders, children joined: "by an average of
 * <span>127 points</span>" is one sentence on screen, and the first version of
 * this gate, reading text nodes one at a time, passed it.
 *
 * NUMBERS HELD IN DATA (G-010). Copy is not the only place a claim lives:
 * `successRate: 72` on a dispute strategy and `scoreIncrease = 40` in an
 * analyzer reached the screen through `{s.successRate}% success`, and this gate
 * passed them. So a non-zero number or digit-bearing string written straight
 * into a field named like a success rate or a score gain (CLAIM_FIELD) fails,
 * and so does a template or JSX sentence that interpolates a value into a
 * success-rate or "up to N points" shape. src/lib is scanned for both, since
 * that is where the constants sat.
 *
 * WHAT IT CANNOT SEE. "+{rec.impact} points" stays readable as a real delta:
 * a value computed from the user's own data is its engine's to justify, and a
 * constant routed through an unrelated name still needs a human reviewer.
 *
 * WHAT FAILS: any DETECTORS match, and any object literal pairing a
 * metric-shaped value ("50K+", "$2.1B+", "98%") with a social-proof or outcome
 * label ("Active Users", "Debt Analyzed"). A negated guarantee ("we can't
 * guarantee", "No Guarantees") is not a claim. "Bank-level security" is a
 * certification claim: it asserts parity with a bank's audited controls.
 *
 * A REVIEWED EXCEPTION goes in scripts/claims-baseline.json with its reason.
 * The baseline is exact: a new claim fails, and so does an entry that no longer
 * matches anything (delete it — the list only shrinks).
 */

import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join, relative, sep } from "path";
import ts from "typescript";

const ROOT = process.cwd();
const SCAN_ROOTS = ["src/app", "src/components", "src/lib", "mobile-app/app", "mobile-app/src"];
const BASELINE = "scripts/claims-baseline.json";
const SKIP_DIR = new Set(["node_modules", "__tests__", "__mocks__", ".next"]);
const SKIP_FILE = /\.(test|spec|stories)\.tsx?$|\.d\.ts$/;

const NOUN = "(?:active\\s+|happy\\s+|satisfied\\s+)?(?:users|members|customers|clients|families|people|reviews|ratings)";
// "Join thousands" counts users without a number. "Millions of Americans" is a
// fact about the country, not about Fynvita, so the crowd must be ours.
const CROWD =
  "\\b(?:join(?:ing)?|trusted by|loved by|used by|connect with)\\s+(?:over\\s+|more than\\s+)?(?:hundreds|thousands|millions)\\b" +
  "|\\b(?:thousands|millions)\\s+of\\s+(?:happy\\s+|satisfied\\s+)?(?:users|members|customers|clients|investors|borrowers)\\b";

// A score figure is damage, not a promise, when a loss verb leads straight into
// it: "can drop your score 60-110 points". "Lower your utilization (20-50
// points)" is still a promise: the verb governs utilization, not the score.
const LOSS_LEAD =
  /\b(?:costs?|drops?|lowers?|hurts?|damages?|reduces?|dings?|knocks?(?:\s+off)?)\s+(?:your\s+)?(?:credit\s+)?(?:score\s+)?(?:by\s+)?(?:about\s+|roughly\s+|around\s+|up to\s+|as much as\s+)?$/i;

// Every detector is global: one piece of copy can carry several claims.
export const DETECTORS = [
  {
    id: "user-count",
    re: new RegExp(
      `\\b\\d{1,3}(?:,\\d{3})+\\+?\\s*${NOUN}\\b|\\b\\d+(?:\\.\\d+)?\\s*[kKmM]\\+?\\s*${NOUN}\\b|${CROWD}`,
      "gi",
    ),
  },
  { id: "rating", re: /\b[1-5]\.\d\s*(?:★|stars?\b|\/\s*5\b|out of 5\b)/gi },
  {
    id: "success-rate",
    re: /\b\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*%\s+(?:(?:average|typical|overall|user)\s+)?(?:success|satisfaction|approval|accuracy|accurate|uptime)\b|\b\d{1,3}\s*%\s+of\s+(?:our\s+)?(?:users|customers|members|clients)\b/gi,
  },
  {
    id: "score-outcome",
    re: /\+\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*(?:pts?|points?)\b|\b(?:average|typical(?:ly)?|up to)\s+(?:of\s+)?\+?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*(?:pts?|points?)\b|\b\d{1,3}(?:\s*[-–]\s*\d{1,3})?\+?\s*(?:pt|point)s?\s+(?:increase|boost|gain|improvement|jump)\b|\b(?:boost|raise|increase|improve|add)s?\s+(?:your\s+)?(?:credit\s+)?score\s+(?:by\s+)?(?:up to\s+)?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*(?:pts?|points?)\b|\b\d{1,3}\s*[-–]\s*\d{1,3}\+?\s*(?:pts?|points?)\b/gi,
    // "(50-150 points)" beside "Dispute inaccurate items" is a promise; "can
    // cost 5-10 points" is the price of a hard inquiry.
    unlessAfter: LOSS_LEAD,
  },
  {
    // "3-5x faster", "30% more errors", "save 10+ hours", "in as little as 30 days".
    id: "performance",
    re: /\b\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*[x×]\s+(?:faster|quicker|sooner|more|better|higher)\b|\b\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*%\s+(?:more|fewer|less|faster|higher|lower|better|sooner)\b|\bsave\s+(?:up to\s+|over\s+)?\d[\d,]*\+?\s*(?:hours?|hrs?|minutes?|days?|weeks?)\b|\bin as little as\s+\d+\s*(?:days?|weeks?|months?)\b|\b\d{1,3}(?:\s*[-–]\s*\d{1,3})?\+?\s*(?:days?|weeks?|months?)\s+(?:to|until)\s+(?:see\s+)?(?:results|improvement)\b/gi,
  },
  {
    // "Save $50,000+", "Earn $500+", "save up to $200": an open-ended promise.
    // "Save $1,000" is a goal the user sets, so a bare amount is not a claim.
    id: "savings",
    re: /\b(?:save|earn)\s+(?:(?:up to|over|more than)\s+\$\d[\d,]*(?:\.\d+)?[kKmM]?|\$\d[\d,]*(?:\.\d+)?[kKmM]?\+)/gi,
  },
  { id: "guarantee", re: /\bguarantee[ds]?\b/gi, negatable: true },
  {
    id: "certification",
    re: /\bmoney[-\s]back\s+guarantee|\bsatisfaction\s+guarantee|\bSOC\s*2\b|\bFDIC[-\s]insured\b|\bPCI[-\s]?DSS\s+(?:certified|compliant)\b|\bbank[-\s](?:level|grade)\b|\bmilitary[-\s]grade\b/gi,
  },
];

// The negation must govern the guarantee itself: "This is not a guarantee",
// "We make no guarantees". "No credit check makes approval virtually
// guaranteed" negates the credit check, and is a guarantee — hence at most
// three words between the negation and the claim.
const NEGATION =
  /\b(?:no|not|never|cannot|can't|can’t|don't|don’t|do not|does not|doesn't|doesn’t|without|disclaims?|make no|makes no)(?:\s+[\w’'-]+){0,3}\s*$/i;
const METRIC_VALUE = /^\s*\+?\$?\d[\d,.]*\s*[kKmMbB]?\+?\s*%?\s*$/;
const ZERO_VALUE = /^\s*\$?0+(?:[.,]0+)?\s*%?\s*$/;
// A statistic, not a record id: "50K+", "$2.1B+", "98%", "12,000", 1000+.
const isStatistic = (v) =>
  METRIC_VALUE.test(v) && !ZERO_VALUE.test(v) && (/[+%$kKmMbB,]/.test(v) || Number(v) >= 1000);
const CLAIM_LABEL =
  /\b(?:users?|members?|customers?|clients?|families|reviews?|ratings?|satisfaction|success|approval|analy[sz]ed|saved|managed|helped|resolved|removed|won)\b/i;

const claimKey = (c) => `${c.detector} | ${c.snippet}`;

// A field or variable that, by its name, states an outcome rate or a score gain.
const CLAIM_FIELD =
  /^(?:(?:estimated|expected|historical|average|avg|typical|potential|base)_?)?(?:success|removal|deletion|approval|win)_?(?:rate|probability|chance|pct|percent(?:age)?)$|^(?:(?:estimated|expected|potential|average|avg|typical|projected)_?)?(?:score|points?|credit_?score)_?(?:increase|gain|boost|improvement|lift)$/i;

// An interpolated value, written as INTERP, in a claim's shape: "INTERP% success",
// "success rate of INTERP%", "up to INTERP points". A win rate is left out: on
// every screen that shows one it is computed from the user's own trades.
const INTERP = "\u00a7";
const INTERP_CLAIM = new RegExp(
  `${INTERP}\\s*%\\s+(?:(?:average|typical|overall|historical)\\s+)?(?:success|removal|deletion|approval)\\b` +
    `|\\b(?:success|removal|deletion|approval)\\s+rate\\s+(?:of\\s+)?(?:about\\s+|around\\s+|roughly\\s+)?${INTERP}\\s*%` +
    `|\\bup to\\s+\\+?${INTERP}\\s*(?:pts?|points?)\\b`,
  "gi",
);

/** Interpolation claims in text whose substitutions are written as INTERP. */
export function interpolatedClaims(text) {
  const found = new Map();
  for (const m of text.matchAll(INTERP_CLAIM)) {
    const claim = { detector: "interpolated-claim", snippet: m[0].replace(new RegExp(INTERP, "g"), "{…}").trim() };
    found.set(claimKey(claim), claim);
  }
  return [...found.values()];
}

const METRIC_STRING = /^\s*[~≈]?\s*\+?\d[\d.,]*\s*(?:[-–]\s*\d[\d.,]*)?\s*(?:%|pts?|points?)?\+?\s*$/i;

const nameOf = (node) =>
  ts.isIdentifier(node) || ts.isStringLiteral(node) ? node.text : ts.isPropertyAccessExpression(node) ? node.name.text : null;

/** The written-in value of a claim field, or null when it is computed or zero. */
function literalClaimValue(node) {
  let n = node;
  while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression?.(n)) n = n.expression;
  if (ts.isNumericLiteral(n)) return Number(n.text) === 0 ? null : n.text;
  // "42-71%" is a figure; "number (0-100)" in a prompt schema is not.
  const s = stringValue(n);
  return s !== null && /[1-9]/.test(s) && METRIC_STRING.test(s) ? s : null;
}

/** Claims found in one piece of copy, each distinct claim once. */
export function claimsInText(text) {
  const found = new Map();
  for (const d of DETECTORS) {
    for (const m of text.matchAll(d.re)) {
      const before = text.slice(0, m.index);
      if (d.negatable && NEGATION.test(before)) continue;
      if (d.unlessAfter?.test(before)) continue;
      const claim = { detector: d.id, snippet: m[0].trim() };
      found.set(claimKey(claim), claim);
    }
  }
  return [...found.values()];
}

// Attribute values nobody reads: anchors, ids, classes, keys. `aria-label`,
// `alt`, `title` and `placeholder` ARE read, so they stay in.
const NON_COPY_ATTRS = new Set(["id", "href", "className", "key", "testID", "nativeID", "style", "role", "type", "name", "src"]);
const isNonCopyAttr = (node) =>
  ts.isJsxAttribute(node.parent) && NON_COPY_ATTRS.has(node.parent.name.getText());
const isPathOrAnchor = (text) => /^[#/][\w#/.?=&-]*$/.test(text);

function stringValue(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
}

// JSX text is raw source. "can&apos;t guarantee" is a negation only once the
// apostrophe is back.
const ENTITIES = { apos: "'", rsquo: "’", lsquo: "‘", quot: '"', ldquo: "“", rdquo: "”", amp: "&", nbsp: " ", ndash: "–", mdash: "—" };
const decodeEntities = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (/^#x/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const isJsxContainer = (node) => ts.isJsxElement(node) || ts.isJsxFragment(node);
// An `{expression}` child is data. It joins the text as a break no detector
// matches across, so "{delta} points gained" claims nothing.
const DATA_BREAK = " … ";

/**
 * What a reader sees in a JSX element: text and literal children, joined.
 * `.text`, not getText(): getText() drops a text node's leading space, which
 * glued "<b>3-5x</b> faster" into "3-5xfaster". A nested element is set off by
 * spaces, since "<h3>3-5x</h3><p>faster</p>" renders as two words.
 */
function visibleText(node, dataBreak = DATA_BREAK) {
  let text = "";
  for (const child of node.children) {
    if (ts.isJsxText(child)) text += decodeEntities(child.text);
    else if (ts.isJsxExpression(child)) text += (child.expression && stringValue(child.expression)) ?? dataBreak;
    else if (isJsxContainer(child)) text += ` ${visibleText(child, dataBreak)} `;
    else text += " ";
  }
  return text.replace(/\s+/g, " ");
}

/** Claims found in one source file, by parsing it. */
export function claimsInSource(source, fileName = "x.tsx") {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const record = (node, c) =>
    out.push({ ...c, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
  const add = (node, text) => {
    for (const c of claimsInText(text)) record(node, c);
  };
  // Claims a child of a JSX element reports itself: a nested element, or a
  // literal {"…"} (read as a string literal below).
  const childClaims = (child) => {
    if (isJsxContainer(child)) return claimsInText(visibleText(child));
    const literal = ts.isJsxExpression(child) && child.expression ? stringValue(child.expression) : null;
    return literal === null ? [] : claimsInText(literal);
  };
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!isNonCopyAttr(node) && !isPathOrAnchor(node.text)) add(node, node.text);
    }
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) add(node, node.text);
    else if (ts.isTemplateExpression(node)) {
      const text = node.head.text + node.templateSpans.map((s) => INTERP + s.literal.text).join("");
      for (const c of interpolatedClaims(text)) record(node, c);
    }
    else if (isJsxContainer(node)) {
      // An element reports only the claims its children's text does not hold
      // alone, so each claim surfaces once, on the innermost element that has it.
      const inChildren = new Set(node.children.flatMap(childClaims).map(claimKey));
      for (const c of claimsInText(visibleText(node))) if (!inChildren.has(claimKey(c))) record(node, c);
      const interpInChildren = new Set(
        node.children.filter(isJsxContainer).flatMap((c) => interpolatedClaims(visibleText(c, INTERP))).map(claimKey),
      );
      for (const c of interpolatedClaims(visibleText(node, INTERP))) if (!interpInChildren.has(claimKey(c))) record(node, c);
    }
    else if (
      (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
      node.initializer && CLAIM_FIELD.test(nameOf(node.name) ?? "")
    ) {
      const value = literalClaimValue(node.initializer);
      if (value !== null) record(node, { detector: "claim-field", snippet: `${nameOf(node.name)}: ${value}` });
    }
    else if (
      ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      CLAIM_FIELD.test(nameOf(node.left) ?? "")
    ) {
      const value = literalClaimValue(node.right);
      if (value !== null) record(node, { detector: "claim-field", snippet: `${nameOf(node.left)} = ${value}` });
    }
    else if (ts.isObjectLiteralExpression(node)) {
      const values = node.properties
        .filter(ts.isPropertyAssignment)
        .map((p) => stringValue(p.initializer))
        .filter((v) => v !== null);
      const metric = values.find(isStatistic);
      const label = values.find((v) => v !== metric && CLAIM_LABEL.test(v) && !/\d/.test(v));
      if (metric && label) {
        out.push({
          detector: "metric-label",
          snippet: `${metric.trim()} ${label.trim()}`,
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function walk(dir, files = []) {
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(name) && !SKIP_FILE.test(name)) files.push(full);
  }
  return files;
}

const keyOf = (file, c) => `${file} | ${c.detector} | ${c.snippet}`;

function selfTest() {
  const text = [
    ["Join over 50,000 users who are already", "user-count"],
    ["50K+ happy users", "user-count"],
    ["4.9★ from 12,000 reviews", "rating"],
    ["AI-generated dispute letters (94% success rate)", "success-rate"],
    ["dispute letters with 70-95% success", "success-rate"],
    ["94% of users find at least one error", "success-rate"],
    ["+142 points", "score-outcome"],
    ["Average 30-40 point increase", "score-outcome"],
    ["+22–40 pts", "score-outcome"],
    ["Can boost score by 50-100 points per collection removed", "score-outcome"],
    ["Hard inquiries can lower your score by a few points each", null],
    ["Satisfaction Guaranteed", "guarantee"],
    ["approval virtually guaranteed", "guarantee"],
    ["No credit check makes approval virtually guaranteed", "guarantee"],
    ["This is not a guarantee of credit score improvement.", null],
    ["Results may vary and are not guaranteed", null],
    ["All services include a money-back guarantee", "certification"],
    ["SOC 2 Type II Compliant", "certification"],
    ["We can't guarantee results", null],
    ["No Guarantees or Warranties", null],
    ["Get money back", null],
    ["2 members", null],
    ["Payment history is 35% of your score", null],
    ["Hard inquiries can cost 5-10 points each", null],
    ["Dispute inaccurate items (50-150 points)", "score-outcome"],
    ["Send goodwill letters (10-30 points per late payment)", "score-outcome"],
    ["Lower your utilization (20-50 points)", "score-outcome"],
    ["100+ Point Increase", "score-outcome"],
    ["10-100+ Point Increase", "score-outcome"],
    ["45-71% Average Success Rate", "success-rate"],
    ["99.9% Accuracy", "success-rate"],
    ["99.9% uptime", "success-rate"],
    ["30-90 Days to Results", "performance"],
    ["Most negative items fall off after 7 years", null],
    ["A late payment can drop your score 60-110 points", null],
    ["A collection can lower your credit score by up to 100 points", null],
    ["Join thousands who've improved their credit scores", "user-count"],
    ["Connect with thousands of members on their credit journey", "user-count"],
    ["Plaid is trusted by thousands of apps", "user-count"],
    ["Millions of Americans have an error on a credit report", null],
    ["Find up to 30% more errors than manual review", "performance"],
    ["strategies that are 3-5x faster than traditional methods", "performance"],
    ["Users reach goals 40% faster", "performance"],
    ["Save 10+ hours per month on paperwork", "performance"],
    ["See improvements in as little as 30 days", "performance"],
    ["Keep utilization below 30% of your limit", null],
    ["Bureaus generally have 30 days to investigate a dispute", null],
    ["Bank-Level Security", "certification"],
    ["We use bank-level 256-bit encryption", "certification"],
    ["Encrypted at rest with 256-bit AES", null],
    ["Save $50,000+ over 30 years", "savings"],
    ["Earn $500+ in rewards annually", "savings"],
    ["Save up to $200 per month", "savings"],
    ["Cook at home: Save $100+/mo", "savings"],
    ["Save $1,000", null],
    ["Save $10", null],
  ];
  // [source, detector or null, exact number of findings when it matters]
  const source = [
    ['const s = "+45 points";', "score-outcome"],
    ["// a removed claim: \"+45 points\"\nconst s = 1;", null],
    ["const el = <p>{delta} points gained</p>;", null],
    ['const stats = [{ value: "50K+", label: "Active Users" }];', "metric-label"],
    ['const plan = { price: "$159.99", description: "2 members" };', null],
    ['const fact = { metric: "$0", label: "To get started" };', null],
    ['const doc = { id: "1", status: "analyzed" };', null],
    ['const el = <a href="#no-guarantees">No Guarantees or Warranties</a>;', null],
    ['const el = <section id="no-guarantees" />;', null],
    ['const el = <button aria-label="Satisfaction guaranteed or your money back" />;', "guarantee"],
    ['const stat = { value: "$2.1B+", label: "Debt Analyzed" };', "metric-label"],
    ["const el = <span>Average 30-40 point increase</span>;", "score-outcome", 1],
    // The claim the first version missed: split by an inline element.
    ['const el = <p>by an average\n    of <span className="font-bold">127 points</span></p>;', "score-outcome", 1],
    ['const el = <p><strong>3-5x</strong>{" "}faster</p>;', "performance", 1],
    // A text node's leading space is part of what renders.
    ["const el = <p><strong>3-5x</strong> faster than before</p>;", "performance", 1],
    ['const el = <p>{"3-5x"} faster</p>;', "performance", 1],
    // Adjacent blocks render as separate words.
    ["const el = <div><h3>3-5x</h3><p>faster results</p></div>;", "performance", 1],
    // Inside a child: reported once, by the child, not again by each ancestor.
    ["const el = <div><p>+45 points</p><p>in a year</p></div>;", "score-outcome", 1],
    ['const el = <p>{"+45 points"} this year</p>;', "score-outcome", 1],
    ["const el = <p>We can&apos;t guarantee results</p>;", null],
    ["const el = <p>We can&#x27;t guarantee results</p>;", null],
    // "Up to {limit} points" is the interpolated form of "up to 100 points" (G-010).
    ["const el = <p>Up to {limit} points, then +30 pts more</p>;", "score-outcome", 2],
    // G-010: numbers held in data, and values interpolated into a claim.
    ["const s = { name: \"MOV\", successRate: 72 };", "claim-field", 1],
    ["const r = { code: \"X\", successRate: 0.65 };", "claim-field", 1],
    ["const p = { strategy: \"PFD\", successRate: \"42-71%\" };", "claim-field", 1],
    ["let scoreIncrease = 0;\nscoreIncrease = 40;", "claim-field", 1],
    ["const impact = { estimatedScoreIncrease: 25 };", "claim-field", 1],
    ["const stats = { successRate: 0, total: 0 };", null],
    ["const stats = { successRate: Math.round((won / total) * 100) };", null],
    ["const s = { successRate: rate };", null],
    ["const t = `a high historical success rate of ${(r * 100).toFixed(0)}%.`;", "interpolated-claim", 1],
    ["const t = `Up to ${total} points over roughly ${days} days`;", "interpolated-claim", 1],
    ["const el = <span>{s.successRate}% success</span>;", "interpolated-claim", 1],
    ["const el = <div><p>{s.successRate}% removal rate</p></div>;", "interpolated-claim", 1],
    ["const el = <span>{delta} points gained</span>;", null],
    ["const t = `Your score moved ${delta} points`;", null],
    ["const t = `${pct}% of your limit`;", null],
    ["const el = <p>Win Rate {stats.winRate}%</p>;", null],
    ["const schema = { avgSuccessProbability: \"number (0-100)\" };", null],
  ];
  let bad = 0;
  for (const [input, want] of text) {
    const got = claimsInText(input).map((c) => c.detector);
    if (want === null ? got.length === 0 : got.includes(want)) continue;
    bad++;
    console.error(`  SELF-TEST FAIL (text): ${JSON.stringify(input)} → [${got}], want ${want ?? "none"}`);
  }
  for (const [input, want, count] of source) {
    const got = claimsInSource(input).map((c) => c.detector);
    const ok = want === null ? got.length === 0 : got.includes(want) && (count === undefined || got.length === count);
    if (ok) continue;
    bad++;
    console.error(`  SELF-TEST FAIL (source): ${JSON.stringify(input)} → [${got}], want ${want ?? "none"}${count ? ` ×${count}` : ""}`);
  }
  const total = text.length + source.length;
  console.log(
    bad === 0
      ? `audit:claims self-test PASSED — ${total}/${total} detector cases correct.`
      : `audit:claims self-test FAILED — ${bad} of ${total} cases wrong.`,
  );
  return bad === 0;
}

function main() {
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : { exceptions: {} };
  const allowed = new Set(Object.keys(baseline.exceptions ?? {}));
  const seen = new Set();
  const fresh = [];
  for (const root of SCAN_ROOTS) {
    for (const full of walk(join(ROOT, root))) {
      const file = relative(ROOT, full).split(sep).join("/");
      for (const c of claimsInSource(readFileSync(full, "utf8"), full)) {
        const key = keyOf(file, c);
        if (allowed.has(key)) seen.add(key);
        else fresh.push(`  ${file}:${c.line}  [${c.detector}]  ${c.snippet}`);
      }
    }
  }
  const stale = [...allowed].filter((k) => !seen.has(k));
  if (fresh.length) {
    console.log(`audit:claims FAILED — ${fresh.length} claim(s) the product cannot show:\n${fresh.join("\n")}`);
    console.log("\nRemove the claim, or, if it is true and sourced, add a reviewed exception with its reason.");
  }
  if (stale.length) {
    console.log(`audit:claims FAILED — ${stale.length} baseline exception(s) no longer match anything; delete them:`);
    for (const k of stale) console.log(`  ${k}`);
  }
  if (fresh.length || stale.length) return false;
  console.log(`audit:claims PASSED — no unsupported claims in product copy (${allowed.size} reviewed exception(s)).`);
  return true;
}

const ok = process.argv.includes("--self-test") ? selfTest() : main();
process.exit(ok ? 0 : 1);
