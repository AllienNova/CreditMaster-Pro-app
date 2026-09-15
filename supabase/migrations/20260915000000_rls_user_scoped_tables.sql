-- Close unauthenticated access to twelve user-scoped tables.
--
-- Measured against a clean local replay of every migration (204 tables):
-- ten of these had ROW LEVEL SECURITY disabled while `anon` and
-- `authenticated` held SELECT/INSERT/UPDATE/DELETE. `anon` is the key shipped
-- in the client bundle as NEXT_PUBLIC_SUPABASE_ANON_KEY, so every row was
-- readable by anyone who loaded the site. Probed directly against PostgREST
-- with the anon key and no user session: all ten returned HTTP 200 on SELECT.
-- Writes were not blocked by authorization either — risk_rules returned 409
-- (unique violation), which only happens after authz has already passed.
--
-- backup_codes and breach_notifications had RLS enabled with zero policies,
-- so they were fail-closed rather than exposed. Their grants are revoked
-- anyway: leaving a live grant behind a deny-all RLS state means the day
-- someone adds a permissive policy, the table opens with it.
--
-- Access posture follows 20260908000000_expert_directory.sql: these tables are
-- reached only by server code holding the service-role key, which bypasses
-- RLS. No owner policy is added, because no client queries them directly —
-- verified by grep across src/components, src/hooks, src/contexts,
-- mobile-app/src and mobile-app/app: zero client-side references for all
-- twelve. A policy nothing evaluates is a claim nothing tests.

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    -- Group 1 — user-scoped, RLS disabled, fully granted to anon.
    -- Confirmed readable without a session (HTTP 200 on SELECT).
    'backtest_results',
    'broker_connections',
    'ml_models',
    'risk_rules',
    'tax_audit_log',
    'trade_history',
    'trading_rules',
    'trading_signals_v2',
    'trailing_stops',
    'user_quotas',

    -- Group 2 — user-scoped, RLS enabled, zero policies, grants still present.
    -- Fail-closed today; hardened so a future permissive policy cannot open them.
    'backup_codes',
    'breach_notifications',

    -- Group 3 — not user-scoped, RLS disabled, anon holds SELECT *and* INSERT.
    -- rate_limits and rate_limit_usage are the sharp ones: anon DELETE on the
    -- table that stores rate-limit state defeats rate limiting outright. The
    -- tax reference tables are the other half of the same problem — anon UPDATE
    -- on tax_federal_brackets rewrites the numbers every tax calculation reads.
    -- None of the ten is referenced by any client; seven are referenced nowhere
    -- in the codebase at all.
    'leaderboard_snapshots',
    'merchant_detection_patterns',
    'merchants',
    'metrics_data',
    'rate_limit_usage',
    'rate_limits',
    'tax_contribution_limits',
    'tax_federal_brackets',
    'tax_state_rules',
    'tax_strategies'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN
      RAISE EXCEPTION 'Expected table public.% to exist; refusing a partial hardening.', v_table;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', v_table);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', v_table);
  END LOOP;

  -- Prove the posture in the same transaction that set it, against the same
  -- list that set it. A migration that silently no-ops is how the original gap
  -- survived eighteen months of green builds.
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname = ANY (v_tables)
      AND (
        NOT c.relrowsecurity
        OR has_table_privilege('anon', c.oid, 'SELECT')
        OR has_table_privilege('authenticated', c.oid, 'SELECT')
      )
  ) THEN
    RAISE EXCEPTION 'Hardening did not take: a listed table is still reachable by anon or authenticated.';
  END IF;
END
$$;
