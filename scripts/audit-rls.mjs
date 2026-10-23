#!/usr/bin/env node
/**
 * audit:rls — a table reachable by `anon` or `authenticated` must be governed
 * by Row Level Security.
 *
 * WHY. Measured 2026-09-15 against a clean replay of all 109 migrations: 20
 * tables had RLS disabled while `anon` held SELECT/INSERT/UPDATE/DELETE, and 2
 * more carried live grants behind a deny-all RLS state. `anon` is the key
 * shipped to every browser in NEXT_PUBLIC_SUPABASE_ANON_KEY, so those rows were
 * readable by anyone who loaded the site. Probed directly against PostgREST
 * with no user session: all 20 returned HTTP 200 on SELECT. Ten of them were
 * user-scoped — broker_connections, trade_history, tax_audit_log, user_quotas.
 * Among the rest, anon held DELETE on `rate_limits`, which defeats rate
 * limiting outright, and UPDATE on `tax_federal_brackets`, which rewrites the
 * numbers every tax calculation reads.
 *
 * None of it was visible from the application side. Every one of those tables
 * is reached by server code holding the service-role key, which bypasses RLS,
 * so the app behaved identically whether the table was locked or wide open.
 * 18,369 passing tests said nothing about it. Only the database knows.
 *
 * WHAT IT CHECKS. Every base table in `public`:
 *   FAIL  a grant to anon/authenticated with RLS disabled  — open table.
 *   FAIL  a grant to anon/authenticated with RLS on and no policy — fail-closed
 *         today, but the grant is already in place, so the day anyone adds a
 *         permissive policy the table opens with it. A grant nothing uses is a
 *         loaded gun, not a no-op.
 *   PASS  a grant governed by at least one policy — intentional, and the policy
 *         is the thing under review.
 *   PASS  no grant at all — service-role-only, unreachable by client keys.
 *
 * WHY AGAINST THE LIVE DATABASE. Grants and RLS state are set across 109
 * migrations and amended by several more. Only the installed catalog says what
 * actually holds. Reading the .sql files reports the intent of whichever
 * migration you happened to open.
 *
 * FUNCTIONS TOO. A SECURITY DEFINER function runs as its owner and bypasses
 * RLS, so a client role holding EXECUTE on one is as open as a table with RLS
 * off. Measured 2026-10-22: 15 such functions in `public` were executable by
 * anon and authenticated, add_credits among them. POSTing to
 * /rest/v1/rpc/add_credits with the anon key ran the function (stopped only by a
 * foreign key on the made-up user id). 20260501000000 had revoked them FROM
 * PUBLIC, which does not touch a grant made to anon directly. Any
 * client-executable SECURITY DEFINER function fails here, and the exemption
 * file cannot silence it. None needs to be client-callable; one that did would
 * be a change to this gate, argued in review, not a line in a JSON file.
 *
 * NOT GREEN BY ABSENCE. If the database cannot be reached, this exits non-zero.
 * ADR-0015 names the opposite behaviour in audit:cascade as a defect: a gate
 * that passes when it cannot measure is worse than no gate, because it reports
 * safety it never established.
 *
 * Deliberate exemptions live in scripts/rls-exempt.json with a reason each.
 * The file is currently empty: after 20260915000000_rls_user_scoped_tables.sql
 * every one of the 204 tables passes without an exemption.
 */

import { execFileSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const arg = (n, d = null) => {
  const i = process.argv.indexOf(`--${n}`);
  return i === -1 ? d : process.argv[i + 1];
};

const CONTAINER = arg("container", "supabase_db_fynvita-verification");
const EXEMPT_PATH = join(process.cwd(), "scripts", "rls-exempt.json");

const CLIENT_ROLES = ["anon", "authenticated"];
const PRIVILEGES = ["SELECT", "INSERT", "UPDATE", "DELETE"];

/**
 * The whole judgement, as a pure function so --self-test can prove it fails.
 * `rows` are {table, rls, policies, anon_privs[], auth_privs[]}.
 */
export function classify(rows, exempt = {}) {
  const findings = [];
  for (const row of rows) {
    const granted = [...row.anon_privs, ...row.auth_privs];
    if (granted.length === 0) continue; // service-role-only: unreachable by client keys
    if (row.table in exempt) continue;

    if (!row.rls) {
      findings.push({
        table: row.table,
        severity: "CRITICAL",
        reason: `RLS disabled while ${describe(row)} — readable with the public anon key`,
      });
    } else if (row.policies === 0) {
      findings.push({
        table: row.table,
        severity: "HIGH",
        reason: `RLS enabled but zero policies while ${describe(row)} — fail-closed now, opens with the first permissive policy`,
      });
    }
  }
  return findings;
}

/**
 * `rows` are {fn, anon, authed}: SECURITY DEFINER, non-trigger functions in
 * `public` and whether each client role may EXECUTE them. No exemptions.
 */
export function classifyFunctions(rows) {
  return rows
    .filter((row) => row.anon || row.authed)
    .map((row) => ({
      table: `function ${row.fn}`,
      severity: "CRITICAL",
      reason: `SECURITY DEFINER and executable by ${[row.anon && "anon", row.authed && "authenticated"].filter(Boolean).join(" and ")} — runs as its owner, past RLS, for anyone holding a client key`,
    }));
}

/** Everything the gate reports. The exemption file applies to tables only. */
export function findingsFor(tableRows, fnRows, exempt = {}) {
  return [...classify(tableRows, exempt), ...classifyFunctions(fnRows)];
}

function describe(row) {
  const parts = [];
  if (row.anon_privs.length) parts.push(`anon holds ${row.anon_privs.join("/")}`);
  if (row.auth_privs.length) parts.push(`authenticated holds ${row.auth_privs.join("/")}`);
  return parts.join(" and ");
}

function selfTest() {
  const cases = [
    {
      name: "open table (RLS off, anon SELECT) is CRITICAL",
      rows: [{ table: "t", rls: false, policies: 0, anon_privs: ["SELECT"], auth_privs: [] }],
      expect: (f) => f.length === 1 && f[0].severity === "CRITICAL",
    },
    {
      name: "grant behind deny-all RLS is HIGH",
      rows: [{ table: "t", rls: true, policies: 0, anon_privs: [], auth_privs: ["SELECT"] }],
      expect: (f) => f.length === 1 && f[0].severity === "HIGH",
    },
    {
      name: "policy-governed grant passes",
      rows: [{ table: "t", rls: true, policies: 2, anon_privs: [], auth_privs: ["SELECT"] }],
      expect: (f) => f.length === 0,
    },
    {
      name: "service-role-only table passes even with RLS off",
      rows: [{ table: "t", rls: false, policies: 0, anon_privs: [], auth_privs: [] }],
      expect: (f) => f.length === 0,
    },
    {
      name: "anon DELETE with RLS off is CRITICAL",
      rows: [{ table: "rate_limits", rls: false, policies: 0, anon_privs: ["DELETE"], auth_privs: [] }],
      expect: (f) => f.length === 1 && f[0].severity === "CRITICAL",
    },
    {
      name: "an exemption suppresses the finding",
      rows: [{ table: "t", rls: false, policies: 0, anon_privs: ["SELECT"], auth_privs: [] }],
      exempt: { t: "documented reason" },
      expect: (f) => f.length === 0,
    },
  ];

  const fnCases = [
    {
      name: "SECURITY DEFINER function executable by anon is CRITICAL",
      rows: [{ fn: "add_credits(uuid,integer)", anon: true, authed: true }],
      expect: (f) => f.length === 1 && f[0].severity === "CRITICAL",
    },
    {
      name: "authenticated-only EXECUTE is still CRITICAL",
      rows: [{ fn: "award_xp(uuid)", anon: false, authed: true }],
      expect: (f) => f.length === 1,
    },
    {
      name: "service-role-only function passes",
      rows: [{ fn: "add_credits(uuid,integer)", anon: false, authed: false }],
      expect: (f) => f.length === 0,
    },
    {
      // A later migration must not be able to open a function and add a line
      // to rls-exempt.json in the same change.
      name: "an exemption entry cannot silence a client-executable function",
      rows: [{ fn: "my_rpc()", anon: false, authed: true }],
      exempt: { "function:my_rpc()": "checks auth.uid()", "my_rpc()": "checks auth.uid()" },
      expect: (f) => f.length === 1 && f[0].severity === "CRITICAL",
    },
  ];
  let failed = 0;
  for (const c of fnCases) {
    const ok = c.expect(findingsFor([], c.rows, c.exempt ?? {}));
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${c.name}`);
  }
  for (const c of cases) {
    const got = classify(c.rows, c.exempt ?? {});
    const ok = c.expect(got);
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${c.name}`);
  }
  if (failed > 0) {
    console.error(`audit:rls SELF-TEST FAILED — ${failed} case(s). The gate cannot be trusted.`);
    process.exit(1);
  }
  console.log(`audit:rls self-test passed (${cases.length + fnCases.length} cases).`);
}

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-X", "-v", "ON_ERROR_STOP=1", "-tAF|", "-c", sql],
    { encoding: "utf8", timeout: 60000 },
  ).trim();
}

function main() {
  if (process.argv.includes("--self-test")) {
    selfTest();
    return;
  }

  const privExpr = (role) =>
    PRIVILEGES.map(
      (p) => `case when has_table_privilege('${role}', c.oid, '${p}') then '${p}' end`,
    ).join(", ");

  let raw;
  try {
    raw = psql(
      `select c.relname,
              c.relrowsecurity,
              (select count(*) from pg_policy p where p.polrelid = c.oid),
              array_to_string(array_remove(array[${privExpr("anon")}], null), ','),
              array_to_string(array_remove(array[${privExpr("authenticated")}], null), ',')
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
       order by c.relname;`,
    );
  } catch (error) {
    console.error(
      `audit:rls FAILED — cannot reach Postgres in container "${CONTAINER}". ` +
        `This is a failure, not a skip: the audit cannot report safety it did not measure. ` +
        `Start the verification stack with \`npm run env:up\`, or pass --container. ` +
        `(${error.message.split("\n")[0]})`,
    );
    process.exit(1);
  }

  const rows = raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [table, rls, policies, anon, auth] = line.split("|");
      return {
        table,
        rls: rls === "t",
        policies: Number(policies),
        anon_privs: anon ? anon.split(",") : [],
        auth_privs: auth ? auth.split(",") : [],
      };
    });

  if (rows.length === 0) {
    console.error("audit:rls FAILED — the schema reported zero public tables. Refusing to pass on an empty measurement.");
    process.exit(1);
  }

  const exempt = existsSync(EXEMPT_PATH)
    ? Object.fromEntries(
        Object.entries(JSON.parse(readFileSync(EXEMPT_PATH, "utf8"))).filter(
          ([k]) => !k.startsWith("_"),
        ),
      )
    : {};

  const fnRows = psql(
    `select p.oid::regprocedure,
            has_function_privilege('anon', p.oid, 'EXECUTE'),
            has_function_privilege('authenticated', p.oid, 'EXECUTE')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and p.prorettype <> 'pg_catalog.trigger'::regtype
     order by 1;`,
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [fn, anon, authed] = line.split("|");
      return { fn, anon: anon === "t", authed: authed === "t" };
    });

  const findings = findingsFor(rows, fnRows, exempt);
  const governed = rows.filter((r) => (r.anon_privs.length || r.auth_privs.length) && r.rls && r.policies > 0).length;
  const serviceOnly = rows.filter((r) => !r.anon_privs.length && !r.auth_privs.length).length;

  console.log(
    `audit:rls — ${rows.length} public tables | ${governed} policy-governed | ${serviceOnly} service-role-only | ${fnRows.length} SECURITY DEFINER functions | ${Object.keys(exempt).length} exempt`,
  );

  if (findings.length > 0) {
    console.error("");
    for (const f of findings.sort((a, b) => a.severity.localeCompare(b.severity))) {
      console.error(`  [${f.severity}] ${f.table} — ${f.reason}`);
    }
    console.error("");
    console.error(
      `audit:rls FAILED — ${findings.length} table(s) or function(s) reachable by a client key without RLS governing the access.`,
    );
    process.exit(1);
  }

  console.log(
    "audit:rls PASSED — every client-reachable table is governed by at least one policy, and no client role can execute a SECURITY DEFINER function.",
  );
}

main();
