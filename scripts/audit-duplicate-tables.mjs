#!/usr/bin/env node
/**
 * audit:duplicate-tables — a table name may be declared once across the whole
 * migration set.
 *
 * WHY. `CREATE TABLE IF NOT EXISTS subscriptions` appears in two migrations
 * for two unrelated things: Fynvita's own Stripe billing rows, and the user's
 * Netflix and gym memberships. The second declaration was a silent no-op, so
 * the consumer columns were later ALTERed onto the Stripe table while
 * `stripe_subscription_id` and `stripe_price_id` stayed NOT NULL.
 *
 * The result is a table that cannot hold the thing half the codebase thinks it
 * holds: a consumer subscription has no Stripe id, so the row is unwritable.
 * The feature could never have worked, and nothing failed loudly enough to say
 * so — the table exists, every column exists, and the types compile.
 * `audit:phantom-columns` reports 0 hits against it, correctly, because the
 * defect is not a missing column. It is two concepts sharing one name.
 *
 * Measured 2026-09-17 across 205 declared tables: 17 names are declared twice.
 * Fourteen were rescued by later ALTERs. Three left columns that were written
 * in a migration and never created — 13 of them, across
 * financial_chat_messages, investment_holdings and investment_transactions.
 * None is currently queried by name, so they are latent rather than live; the
 * hazard is a developer reading the newer, fuller migration and believing it.
 *
 * WHAT IT CHECKS. Every `CREATE TABLE [IF NOT EXISTS] <name> (` in
 * supabase/migrations. A name appearing more than once fails, unless it is
 * held in the baseline below.
 *
 * The baseline is SHRINK-ONLY and records debt, not permission. Every entry is
 * a table whose second declaration did not apply. Removing one means the
 * duplicate declaration was actually deleted from the migration set.
 *
 * Usage:
 *   node scripts/audit-duplicate-tables.mjs [--self-test]
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = join(ROOT, "supabase", "migrations");

const TABLE =
  /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["']?([a-z_][a-z0-9_]*)["']?\s*\(/gi;

/**
 * Known-duplicated names, frozen 2026-09-17. A RATCHET, not an exemption.
 * Each one is a table whose second CREATE silently did nothing.
 */
const BASELINE = new Set([
  "audit_logs",
  "budgets",
  "credit_reports",
  "disputes",
  "financial_chat_messages",
  "financial_chat_sessions",
  "financial_goals",
  "financial_health_scores",
  "financial_insights",
  "investment_holdings",
  "investment_portfolios",
  "investment_transactions",
  "payments",
  "profiles",
  "recurring_bills",
  "subscriptions",
  "trading_signals",
]);

/** Strips line and block comments so a commented-out CREATE is not counted. */
export function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

/** table name -> [file, …] for every declaration found. */
export function findDeclarations(files) {
  const found = new Map();
  for (const { name, sql } of files) {
    for (const match of stripComments(sql).matchAll(TABLE)) {
      const table = match[1].toLowerCase();
      const list = found.get(table);
      if (list) list.push(name);
      else found.set(table, [name]);
    }
  }
  return found;
}

function selfTest() {
  const cases = [
    {
      what: "counts a plain CREATE TABLE",
      files: [{ name: "a.sql", sql: "CREATE TABLE foo (id uuid);" }],
      expect: (d) => d.get("foo")?.length === 1,
    },
    {
      what: "counts IF NOT EXISTS and public-qualified forms as the same name",
      files: [
        { name: "a.sql", sql: "CREATE TABLE public.foo (id uuid);" },
        { name: "b.sql", sql: "CREATE TABLE IF NOT EXISTS foo (id uuid);" },
      ],
      expect: (d) => d.get("foo")?.length === 2,
    },
    {
      what: "ignores a CREATE inside a line comment",
      files: [{ name: "a.sql", sql: "-- CREATE TABLE foo (id uuid);" }],
      expect: (d) => !d.has("foo"),
    },
    {
      what: "ignores a CREATE inside a block comment",
      files: [{ name: "a.sql", sql: "/* CREATE TABLE foo (id uuid); */" }],
      expect: (d) => !d.has("foo"),
    },
    {
      what: "is case-insensitive on the keyword and the name",
      files: [
        { name: "a.sql", sql: "create table Foo (id uuid);" },
        { name: "b.sql", sql: "CREATE TABLE foo (id uuid);" },
      ],
      expect: (d) => d.get("foo")?.length === 2,
    },
    {
      what: "does not confuse CREATE INDEX for a table",
      files: [{ name: "a.sql", sql: "CREATE INDEX foo ON bar (id);" }],
      expect: (d) => !d.has("foo"),
    },
  ];

  let failed = 0;
  for (const c of cases) {
    if (!c.expect(findDeclarations(c.files))) {
      console.error(`  self-test FAILED: ${c.what}`);
      failed++;
    }
  }
  if (failed) {
    console.error(`audit:duplicate-tables self-test FAILED (${failed})`);
    process.exit(2);
  }
  console.log(`audit:duplicate-tables self-test passed (${cases.length} cases)`);
}

function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }

  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name), "utf8") }));

  const declarations = findDeclarations(files);
  const duplicates = [...declarations.entries()].filter(([, f]) => f.length > 1);
  const blocking = duplicates.filter(([t]) => !BASELINE.has(t));
  const stale = [...BASELINE].filter(
    (t) => (declarations.get(t) ?? []).length < 2,
  );

  console.log(`migrations scanned      : ${files.length}`);
  console.log(`distinct tables declared: ${declarations.size}`);
  console.log(`declared more than once : ${duplicates.length}`);

  if (blocking.length) {
    console.log(
      `\n${blocking.length} table(s) are declared twice and NOT baselined:`,
    );
    for (const [table, where] of blocking) {
      console.log(`  ${table}`);
      for (const f of where) console.log(`      ${f}`);
    }
    console.log(
      `\nThe second CREATE TABLE IF NOT EXISTS does nothing. Either the two` +
        `\ndeclarations describe the same table — in which case delete one — or` +
        `\nthey describe different things and one needs its own name. Adding the` +
        `\nname to the baseline instead is how subscriptions ended up unable to` +
        `\nstore a subscription.`,
    );
  }

  if (stale.length) {
    console.log(
      `\n${stale.length} baseline entr(ies) are no longer duplicated: ${stale.join(", ")}` +
        `\nThe debt was paid down. Remove them from BASELINE in this file.`,
    );
  }

  if (!blocking.length && !stale.length) {
    console.log(
      `\naudit:duplicate-tables PASSED — no NEW duplicate declaration.` +
        `\n${BASELINE.size} pre-existing duplicate(s) remain baselined. That is tracked` +
        `\ndebt, NOT a pass: each one is a CREATE that silently did nothing.`,
    );
  }

  process.exitCode = blocking.length || stale.length ? 1 : 0;
}

main();
