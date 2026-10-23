#!/usr/bin/env node
/**
 * audit:cascade — GDPR erasure must reach every table that holds user rows.
 *
 * WHY. FND-056..058: the erasure path missed a large set of tables, so a
 * "delete my account" left personal data behind in whatever the function did
 * not happen to name. That is an Art. 17 failure, and it is invisible from the
 * application side — the RPC returns success either way.
 *
 * WHAT IT CHECKS. Every base table in `public` carrying a `user_id` column is
 * personal data by construction. The audit reads the live definition of
 * `delete_user_data_cascade` and reports any such table the function never
 * mentions.
 *
 * WHY AGAINST THE LIVE DATABASE. The function is defined across many
 * migrations and amended by several more; only the installed definition says
 * what actually runs. Reading the .sql files would report the intent of
 * whichever migration you happened to read.
 *
 * Deliberate exemptions live in scripts/cascade-exempt.json with a reason each
 * — a table that legitimately survives erasure (an immutable financial ledger a
 * regulator requires, say) is a decision worth writing down, not a silent skip.
 */

import { execFileSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i === -1 ? d : process.argv[i + 1];
};

const CONTAINER = arg("container", "supabase_db_fynvita-verification");
const FN = arg("fn", "delete_user_data_cascade");
const EXEMPT_PATH = join(process.cwd(), "scripts", "cascade-exempt.json");

if (!/^[a-z_][a-z0-9_]*$/i.test(FN ?? "")) {
  console.error("audit:cascade FAILED — --fn must be a PostgreSQL function identifier.");
  process.exit(1);
}

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-X", "-v", "ON_ERROR_STOP=1", "-tAc", sql],
    { encoding: "utf8", timeout: 60000 },
  ).trim();
}

let tables, fnBody;
try {
  tables = psql(
    `select c.table_name from information_schema.columns c
     join information_schema.tables t
       on t.table_name = c.table_name and t.table_schema = c.table_schema
     where c.table_schema='public' and c.column_name='user_id'
       and t.table_type='BASE TABLE'
     order by 1;`,
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  fnBody = psql(
    `select coalesce(string_agg(p.prosrc, E'\\n'), '')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname='${FN}';`,
  );
} catch (e) {
  console.error(
    `audit:cascade FAILED — could not inspect the database (${e.message.split("\n")[0]}).\n` +
      `This gate needs a live schema: the erasure function is amended across many\n` +
      `migrations and only the installed definition says what actually runs.`,
  );
  process.exit(1);
}
if (tables.length === 0) {
  console.error("audit:cascade FAILED — no public user_id tables were discovered; schema coverage cannot be verified.");
  process.exit(1);
}

if (!fnBody) {
  console.error(`audit:cascade FAILED — no function named ${FN} is installed.`);
  process.exit(1);
}

// `_`-prefixed keys are documentation, not exemptions — counting them
// overstated the number of tables deliberately skipped.
const exempt = existsSync(EXEMPT_PATH)
  ? Object.fromEntries(
      Object.entries(JSON.parse(readFileSync(EXEMPT_PATH, "utf8"))).filter(
        ([k]) => !k.startsWith("_"),
      ),
    )
  : {};

const missing = tables.filter((t) => {
  if (Object.prototype.hasOwnProperty.call(exempt, t)) return false;
  // Word-boundary match so `orders` does not satisfy `paper_orders`.
  return !new RegExp(`\\b${t}\\b`).test(fnBody);
});

console.log(
  `audit:cascade — ${tables.length} table(s) hold user_id; ` +
    `${Object.keys(exempt).length} exempt by decision`,
);

if (missing.length === 0) {
  console.log(`audit:cascade PASSED — public.${FN} references every non-exempt user_id table. Runtime erasure behavior requires a separate test.`);
  process.exit(0);
}

console.log(
  `\naudit:cascade FAILED — ${missing.length} user_id table(s) are absent from the erasure function source:\n`,
);
missing.forEach((t) => console.log(`  ${t}`));
console.log(
  `\nErasure coverage is unverified for these tables.` +
    `\nAdd it to ${FN}, or record a reason in scripts/cascade-exempt.json:` +
    `\n  { "table_name": "why this legitimately survives erasure" }`,
);
process.exit(1);
