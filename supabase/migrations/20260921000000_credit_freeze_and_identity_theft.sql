-- ADR-0013 — credit-freeze and identity-theft storage.
--
-- The ADR sat at Status: Proposed since 2026-08-17 with three open decisions,
-- and six endpoints stayed 404 behind it. Decided 2026-09-21:
--
--   D1 — Fynvita does NOT store the credit-freeze PIN. Option 1 of three.
--        The PIN is the credential that LIFTS a freeze, so a table holding it
--        is a target whose compromise unfreezes a user's credit at all three
--        bureaus — worse than leaking the report, because it is actionable.
--        Fynvita does not place or lift freezes; the page links out to each
--        bureau. Nothing in the product needs the PIN, so nothing holds it.
--        There is deliberately no `pin` column below.
--
--   D2 — Freeze status is SELF-REPORTED, and the UI says so. No bureau API
--        here observes freeze state, so the alternative to self-reporting is
--        nothing. A "frozen" badge the user set is a useful tracker; the same
--        badge implying we verified it with Experian is a false claim about
--        their credit file. `reported_at`, not `verified_at`.
--
--   D3 — Identity-theft documents REUSE public.documents rather than getting
--        a second store with its own S3 handling to keep in sync. No table
--        here; the route filters `documents` by type.
--
-- `/api/credit-builder/budget` is deliberately still absent. It needs an
-- incomes/expenses model and only `income_sources` exists; that is a
-- budgeting decision, not an identity one, and gets its own ADR.

-- D3: identity-theft documents live in `documents`, so its `type` vocabulary
-- has to admit them. Without this, every identity-theft upload fails the
-- existing CHECK — which is the whole reason a second document table looked
-- necessary. Widening the vocabulary is cheaper than a second store with its
-- own S3 handling to keep in sync.
-- Dropping and re-adding is not free: between the two statements there is no
-- constraint, and the ADD fails outright if any existing row holds a type
-- outside the new list — which would abort the migration on a database whose
-- vocabulary drifted. So: one transaction, and refuse loudly with the offending
-- values rather than with Postgres's generic violation message.
DO $$
DECLARE
  v_unknown text[];
BEGIN
  SELECT array_agg(DISTINCT type) INTO v_unknown
  FROM public.documents
  WHERE type <> ALL (ARRAY[
    'credit_report', 'id', 'proof_of_address', 'supporting_doc',
    'police_report', 'ftc_report', 'affidavit', 'dispute_letter',
    'correspondence', 'evidence'
  ]::text[]);

  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION
      'documents.type holds values outside the ADR-0013 vocabulary: %. Widen the list or migrate the rows before re-running.',
      v_unknown;
  END IF;

  ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_type_check;
  ALTER TABLE public.documents ADD CONSTRAINT documents_type_check CHECK (
    type = ANY (ARRAY[
      -- Pre-existing vocabulary, preserved exactly.
      'credit_report', 'id', 'proof_of_address', 'supporting_doc',
      -- ADR-0013 D3.
      'police_report', 'ftc_report', 'affidavit', 'dispute_letter',
      'correspondence', 'evidence'
    ]::text[])
  );
END $$;

-- Self-reported freeze state, one row per user per bureau.
CREATE TABLE public.credit_freeze_status (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bureau text NOT NULL CHECK (bureau IN ('experian', 'equifax', 'transunion')),
  status text NOT NULL DEFAULT 'unknown'
    CHECK (status IN ('frozen', 'unfrozen', 'unknown')),
  -- NO pin column. See D1.
  -- The bureau's receipt for the action. Not a credential: it cannot lift a
  -- freeze, and the user may need it to prove to a lender that they froze.
  -- Capped: a bureau receipt is a short reference, and an uncapped text column
  -- on a user-writable row lets one caller store an arbitrary amount and bloat
  -- every later SELECT. The route rejects anything longer with a 400.
  confirmation_number text CHECK (
    confirmation_number IS NULL OR char_length(confirmation_number) <= 64
  ),
  reported_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, bureau)
);
ALTER TABLE public.credit_freeze_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_freeze_status FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.credit_freeze_status TO service_role;

-- Append-only. A freeze log the user can show a lender or a court.
CREATE TABLE public.credit_freeze_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bureau text NOT NULL CHECK (bureau IN ('experian', 'equifax', 'transunion')),
  action text NOT NULL CHECK (action IN ('freeze', 'unfreeze', 'temporary_lift')),
  duration_days integer CHECK (duration_days IS NULL OR duration_days > 0),
  reason text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  -- A duration only means anything for a temporary lift; a permanent freeze
  -- carrying one is a bug in the caller, not a row to keep.
  CONSTRAINT credit_freeze_events_duration_only_for_lift
    CHECK (action = 'temporary_lift' OR duration_days IS NULL)
);
CREATE INDEX credit_freeze_events_user_time_idx
  ON public.credit_freeze_events (user_id, occurred_at DESC);
ALTER TABLE public.credit_freeze_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_freeze_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.credit_freeze_events TO service_role;

CREATE TABLE public.identity_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN
    ('hard_inquiry', 'new_account', 'address_change', 'suspicious_activity')),
  bureau text NOT NULL,
  description text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz
);
CREATE INDEX identity_alerts_user_time_idx
  ON public.identity_alerts (user_id, occurred_at DESC);
ALTER TABLE public.identity_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.identity_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.identity_alerts TO service_role;

CREATE TABLE public.fraudulent_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN
    ('credit_card', 'loan', 'utility', 'government', 'medical', 'other')),
  creditor text NOT NULL,
  -- Last four only. A full account number on an account the user is DISPUTING
  -- is data we have no use for and every reason not to hold.
  account_mask text CHECK (account_mask IS NULL OR account_mask ~ '^[0-9]{4}$'),
  date_opened date,
  amount_owed numeric(14,2) CHECK (amount_owed IS NULL OR amount_owed >= 0),
  status text NOT NULL DEFAULT 'reported' CHECK (status IN
    ('reported', 'disputed', 'investigating', 'resolved', 'closed')),
  reported_to text[] NOT NULL DEFAULT '{}',
  dispute_date date,
  resolution_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fraudulent_accounts_user_idx
  ON public.fraudulent_accounts (user_id, created_at DESC);
ALTER TABLE public.fraudulent_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fraudulent_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.fraudulent_accounts TO service_role;

-- Extend the established erasure cascade without modifying prior migrations.
-- The function is redefined wholesale with a hardcoded array, so this copies
-- the current definition and appends; a per-feature migration that rebuilt the
-- array from memory would silently drop everything added since.
CREATE OR REPLACE FUNCTION public.delete_user_data_cascade(p_user_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tables TEXT[] := ARRAY[
    -- -----------------------------------------------------------------------
    -- Original 28 (preserved, no regression)
    -- -----------------------------------------------------------------------
    'credit_cards',
    'goodwill_letters',
    'negotiations',
    'credit_reports',
    'disputes',
    'credit_scores',
    'subscriptions',
    'cancellation_requests',
    'notifications',
    'notification_preferences',
    'ai_interactions',
    'documents',
    'transactions',
    'transaction_rules',
    'budgets',
    'bills',
    'goals',
    'savings_accounts',
    'debt_accounts',
    'income_sources',
    'spending_categories',
    'onboarding_progress',
    'trading_accounts',
    'compliance_scores',
    'tax_documents',
    'credit_score_history',
    'bureau_connections',
    'consent_records',
    -- -----------------------------------------------------------------------
    -- Delta: 002_production_enhancements.sql
    -- -----------------------------------------------------------------------
    'sessions',
    'uploads',
    'dispute_template_usage',
    'strategy_usage',
    -- -----------------------------------------------------------------------
    -- Delta: 20250107_credit_bureau_tables.sql
    -- -----------------------------------------------------------------------
    'credit_accounts',
    'credit_inquiries',
    'public_records',
    -- -----------------------------------------------------------------------
    -- Delta: 20250203_user_settings.sql
    -- -----------------------------------------------------------------------
    'user_settings',
    -- -----------------------------------------------------------------------
    -- Delta: 20250203000000_student_loan_schema.sql
    -- -----------------------------------------------------------------------
    'student_loans',
    'student_loan_strategies',
    'federal_program_applications',
    'servicer_communications',
    'regulatory_complaints',
    'credit_report_monitoring',
    'document_analyses',
    'ml_predictions',
    'servicer_errors',
    'monitoring_events',
    'performance_analytics',
    -- -----------------------------------------------------------------------
    -- Delta: 20250204000000_credit_repair_schema.sql
    -- -----------------------------------------------------------------------
    'credit_repair_scores',
    'credit_repair_actions',
    'credit_repair_progress',
    -- -----------------------------------------------------------------------
    -- Delta: 20250207000000_financial_intelligence_schema.sql
    -- (investment_holdings and investment_transactions cascade via investment_portfolios;
    --  financial_chat_messages cascades via financial_chat_sessions)
    -- -----------------------------------------------------------------------
    'financial_goals',
    'financial_health_scores',
    'financial_insights',
    'recurring_bills',
    'investment_portfolios',
    'trading_signals',
    'financial_chat_sessions',
    -- -----------------------------------------------------------------------
    -- Delta: 20251218000000_marketplace_schema.sql
    -- -----------------------------------------------------------------------
    'marketplace_reviews',
    -- -----------------------------------------------------------------------
    -- Delta: 20260110_vitality_scores.sql
    -- -----------------------------------------------------------------------
    'vitality_scores',
    'vitality_score_history',
    'quick_wins_completed',
    'milestones_achieved',
    -- -----------------------------------------------------------------------
    -- Delta: 20260115_create_financial_chat_tables.sql
    -- (chat_messages cascades via chat_sessions)
    -- -----------------------------------------------------------------------
    'chat_sessions',
    -- -----------------------------------------------------------------------
    -- Delta: 20260117_add_trading_tables.sql
    -- -----------------------------------------------------------------------
    'trailing_stops',
    'trading_rules',
    'trading_signals_v2',
    'broker_connections',
    'trade_history',
    'risk_rules',
    'backtest_results',
    -- -----------------------------------------------------------------------
    -- Delta: 20260120000000_gamification_ai_personalization.sql
    -- -----------------------------------------------------------------------
    'user_progress',
    'user_badges',
    'badge_progress',
    'xp_transactions',
    'user_quest_progress',
    'user_challenge_participation',
    'user_financial_profiles',
    'spending_patterns',
    'nudge_history',
    'ai_coaching_sessions',
    'goal_tracking',
    'emotional_spending_alerts',
    -- -----------------------------------------------------------------------
    -- Delta: 20260121000000_tax_optimization_schema.sql
    -- -----------------------------------------------------------------------
    'tax_profiles',
    'tax_recommendations',
    -- -----------------------------------------------------------------------
    -- Delta: 20260121000001_tax_documents_table.sql
    -- -----------------------------------------------------------------------
    'tax_document_processing_log',
    -- -----------------------------------------------------------------------
    -- Delta: 20260815000000_tax_deductions_table.sql
    -- -----------------------------------------------------------------------
    'tax_deductions',
    'experts',
    -- -----------------------------------------------------------------------
    -- Delta: 20260204000000_web_push_subscriptions.sql
    -- -----------------------------------------------------------------------
    'push_subscriptions',
    -- -----------------------------------------------------------------------
    -- Delta: 20260204000000_webauthn_tables.sql
    -- -----------------------------------------------------------------------
    'webauthn_credentials',
    -- -----------------------------------------------------------------------
    -- Delta: 20260226_trading_modes_compliance.sql
    -- -----------------------------------------------------------------------
    'trading_agent_logs',
    'mode_transitions',
    'circuit_breaker_events',
    -- -----------------------------------------------------------------------
    -- Delta: 20260420000001_user_risk_settings.sql
    -- -----------------------------------------------------------------------
    'user_risk_settings',
    -- -----------------------------------------------------------------------
    -- Delta: 20260427000001_strategy_lifecycle.sql
    -- -----------------------------------------------------------------------
    'strategy_lifecycle',
    -- -----------------------------------------------------------------------
    -- Delta: 20260427000002_credit_system.sql
    -- -----------------------------------------------------------------------
    'user_credits',
    'credit_transactions',
    'credit_purchases',
    'addon_subscriptions',
    -- -----------------------------------------------------------------------
    -- Delta: 20260516000001_atomic_backup_code_redemption.sql
    -- -----------------------------------------------------------------------
    'backup_codes',
    -- -----------------------------------------------------------------------
    -- Delta: 20260517000004_document_shares.sql
    -- -----------------------------------------------------------------------
    'document_share_links',
    -- -----------------------------------------------------------------------
    -- Delta: 20260517000005_revenue_events.sql
    -- -----------------------------------------------------------------------
    'revenue_events',
    -- -----------------------------------------------------------------------
    -- Delta: 20260517000006_referral_codes.sql
    -- -----------------------------------------------------------------------
    'referral_codes',
    -- -----------------------------------------------------------------------
    -- Delta: 20260331000000_adverse_action_notices.sql
    -- -----------------------------------------------------------------------
    'adverse_action_notices',
    -- -----------------------------------------------------------------------
    -- Delta: 20260518000001_breach_notifications.sql (CMP-2)
    -- -----------------------------------------------------------------------
    'breach_notifications',
    -- -----------------------------------------------------------------------
    -- Delta: 20250208000000_bills_schema.sql
    -- (also reachable via CASCADE from bills, but listed explicitly for
    --  idempotency and to document the dependency clearly)
    -- -----------------------------------------------------------------------
    'bill_payments',
    'bill_alerts',
    -- -----------------------------------------------------------------------
    -- Delta: 20260117_add_trading_tables.sql (ml_models)
    -- user_id is nullable; DELETE WHERE user_id=$1 only matches rows belonging
    -- to the target user; system models (user_id IS NULL) are untouched.
    -- -----------------------------------------------------------------------
    'ml_models',
    -- -----------------------------------------------------------------------
    -- Delta: 20260226_trading_modes_compliance.sql (strategy_library)
    -- user_id is nullable ON DELETE CASCADE; DELETE WHERE user_id=$1 only
    -- matches strategies belonging to the target user; system rows untouched.
    -- -----------------------------------------------------------------------
    'strategy_library',
    -- -----------------------------------------------------------------------
    -- Delta: 20260731000000_trading_orders_positions.sql
    -- Both tables carry user_id UUID REFERENCES auth.users(id) ON DELETE
    -- CASCADE (would eventually clear via the auth.users delete that follows
    -- this RPC), but listed explicitly here per the established
    -- defense-in-depth convention above.
    -- -----------------------------------------------------------------------
    'orders',
    'positions',
    -- Wave 7 build phase (2026-07-31) — consolidated in ONE migration on
    -- purpose. This function is redefined wholesale with a hardcoded array,
    -- so concurrent per-feature migrations silently drop tables added by the others.
    'bureau_disputes',      -- FCRA dispute records + bureau reference_id
    'credit_alerts',        -- fraud/identity alert payloads (jsonb)
    'bank_connections',     -- bank aggregator credentials (plaid | truelayer)
    'user_achievements',    -- per-user achievement progress (20260809000000)
    'financial_accounts',   -- linked bank accounts + balances

    -- ---------------------------------------------------------------------
    -- Wave 7 round 2 (20260731000050). Found by live-schema introspection,
    -- not by self-report. See this file's header for the 3 exclusions.
    -- ---------------------------------------------------------------------
    'credit_builder_actions',     -- credit-builder progress per user
    'credit_monitoring_settings', -- monitoring prefs (user_id is the PK)
    'user_attributions',          -- referral attribution + click history
    'financial_chat_messages',    -- financial assistant transcript
    'investment_holdings',        -- positions per user
    'investment_transactions',    -- buy/sell history per user
    'monthly_summaries',          -- derived monthly financial summaries
    'paper_accounts',             -- paper-trading account per user
    'paper_orders',               -- paper-trading orders per user
    'savings_contributions',      -- contribution history
    'savings_rules',              -- automated savings rules
    'savings_transfers',          -- transfer history
    'user_quotas',                -- per-user AI quota config
    'webauthn_challenges',         -- ephemeral passkey challenges
    -- ---------------------------------------------------------------------
    -- Wave 7 round 3 (20260731000100). 11 tables; only 3 were reported.
    -- ---------------------------------------------------------------------
    'credit_builder_applications', -- restored service; IDOR-hardened (2a99c6d)
    'rent_reporting_accounts',     -- restored service; IDOR-hardened (2a99c6d)
    'rent_payments',               -- rent history per user
    'bill_negotiations',           -- negotiation attempts per user
    'bill_negotiation_outcomes',   -- negotiation results per user
    'budget_alerts',               -- per-user budget threshold alerts
    'financial_alerts',            -- per-user financial alerts
    'investment_alerts',           -- per-user investment alerts
    'debt_history',                -- historical debt balances per user
    'email_logs',                  -- per-user email delivery records
    'trading_journal',              -- per-user trading notes
    -- ---------------------------------------------------------------------
    -- Wave 7 round 4 (20260731000140). analytics_events deliberately absent.
    -- ---------------------------------------------------------------------
    'shared_goal_members',         -- membership of a shared goal
    'financial_journeys',          -- IDOR-hardened 1d24dd9; unwired, not dead
    'gig_platforms',               -- per-user gig platform connections
    'gig_income',                  -- per-user gig earnings
    'gig_deductions',              -- per-user gig expense deductions
    'net_worth_history',           -- derived net-worth snapshots
    'savings_history',             -- derived savings snapshots
    'properties',                  -- real-estate holdings per user
    'crypto_wallets',              -- linked crypto wallets
    'crypto_price_alerts',          -- per-user crypto price alerts
    'investment_history',          -- daily investment totals per user
    -- ---------------------------------------------------------------------
    -- ADR-0013 (accepted 2026-09-21). Credit-freeze and identity-theft
    -- surfaces. All four are user-scoped with no retention obligation:
    -- a freeze log is the user's own record, not a record of money moving.
    -- ---------------------------------------------------------------------
    'credit_freeze_status',        -- self-reported freeze state per bureau
    'credit_freeze_events',        -- append-only freeze/unfreeze log
    'identity_alerts',             -- identity-theft alerts per user
    'fraudulent_accounts'          -- accounts the user reports as fraud
  ];
  v_table TEXT;
BEGIN
  -- Log erasure start as a system event (user_id NULL so it survives
  -- the anonymization pass below).
  INSERT INTO audit_logs (user_id, action, details, created_at)
  VALUES (
    NULL,
    'gdpr_erasure_started',
    jsonb_build_object(
      'deleted_user_id', p_user_id::text,
      'reason', p_reason
    ),
    NOW()
  );

  -- Cascade delete across all user-linked tables.
  -- RESILIENCE: each table is guarded with to_regclass() so a table absent from
  -- the live schema (schema drift — see 20260519000000 header) is skipped
  -- instead of aborting the whole erasure. to_regclass(text) returns NULL
  -- (never raises) for a non-existent relation. Present tables are deleted
  -- exactly as before; any OTHER error (a real constraint failure on an
  -- existing table) still aborts the transaction — no partial state.
  FOREACH v_table IN ARRAY v_tables
  LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      -- Cast BOTH sides to text. Not every registered table types user_id as
      -- uuid: user_quotas and webauthn_challenges use TEXT. Passing a uuid
      -- into `user_id = $1` against a text column raises
      --   operator does not exist: text = uuid
      -- and because this loop has no exception handler, that aborts the ENTIRE
      -- erasure — every table after the failing one is skipped and the caller
      -- sees a hard error instead of a completed Art. 17 request.
      -- The audit_logs UPDATE below already casts for exactly this reason;
      -- the loop did not.
      EXECUTE format('DELETE FROM %I WHERE user_id::text = $1::text', v_table)
        USING p_user_id;
    END IF;
  END LOOP;

  -- Anonymize historical audit log entries (SET NULL, not DELETE — retained
  -- for regulatory audit trail per EXCLUDED table comment above).
  -- user_id in the authoritative schema (20260217000000) is TEXT, so compare
  -- via ::text to avoid a UUID vs TEXT type mismatch at runtime.
  -- ip_address and user_agent are personal data under GDPR Art. 4(1) — nulled.
  UPDATE audit_logs
  SET user_id     = NULL,
      ip_address  = NULL,
      user_agent  = NULL,
      -- actor_email is a direct identifier and was NOT being cleared. The
      -- actor is already identified by user_id, which is nulled on the same
      -- row, so redacting the address costs the audit trail nothing.
      actor_email = NULL,
      -- old_values / new_values are before-and-after snapshots of the user's
      -- own records — the highest-PII columns on this table. The event, its
      -- action, and its timestamp survive; the payload does not.
      old_values  = NULL,
      new_values  = NULL
  -- Compare as text on BOTH sides: the audit_logs twin-schema means this
  -- column is uuid in the winning 002 shape but TEXT in 20260217000000.
  -- Casting both sides works against either, so this cannot silently
  -- break again if the twin is ever reconciled the other way.
  WHERE user_id::text = p_user_id::text;

  -- Anonymize tax audit log entries (same retention policy; ip_address is PII).
  -- user_id is UUID here (20260121000000_tax_optimization_schema.sql), so no cast.
  UPDATE tax_audit_log
  SET user_id    = NULL,
      ip_address = NULL
  WHERE user_id = p_user_id;

  -- Delete the profile last, after all FK-dependent tables are cleared.
  DELETE FROM profiles WHERE id = p_user_id;

  -- Log completion (system event, survives anonymization).
  INSERT INTO audit_logs (user_id, action, details, created_at)
  VALUES (
    NULL,
    'gdpr_erasure_completed',
    jsonb_build_object('deleted_user_id', p_user_id::text),
    NOW()
  );
END;
$function$

;

-- `CREATE OR REPLACE FUNCTION` preserves an existing ACL, so on this database
-- the cascade is already `{postgres, service_role}` and `authenticated` cannot
-- execute it — verified with has_function_privilege, not assumed. But that is
-- a property of the function already existing: run this migration against a
-- fresh database and PostgreSQL's default EXECUTE-to-PUBLIC would apply to a
-- SECURITY DEFINER function that deletes any user's data by uuid. Stated
-- explicitly so the migration is correct standalone rather than by history.
REVOKE ALL ON FUNCTION public.delete_user_data_cascade(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data_cascade(uuid, text)
  TO service_role;

-- Record a self-reported freeze in ONE statement.
--
-- The route used to upsert the status and then insert the event as two
-- service-role calls. Two failure modes followed, and both corrupt a log the
-- ADR says a user can show a lender or a court:
--
--   - a re-submit of a state the user is already in (double-click, a re-PUT on
--     focus) appended a second `freeze` event for an action that happened once;
--   - the event insert could fail after the status upsert committed, so the
--     route returned 500 with the status already saved, and the retry appended
--     the event a second time.
--
-- A single function call is one transaction, and the event is written only when
-- the status actually changed. An event is a record of something that happened;
-- re-confirming a state is not an action.
CREATE OR REPLACE FUNCTION public.record_freeze_status(
  p_user_id uuid,
  p_bureau text,
  p_status text,
  p_confirmation text DEFAULT NULL
)
RETURNS TABLE (status_changed boolean, reported_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_previous text;
  v_now timestamptz := now();
BEGIN
  -- An advisory lock, NOT `FOR UPDATE` alone.
  --
  -- `SELECT ... FOR UPDATE` locks rows that exist. On the very first call for
  -- a (user, bureau) pair there is no row to lock, so two concurrent PUTs both
  -- read v_previous as NULL, both pass the IS DISTINCT FROM test below, and
  -- both append a `freeze` event for one action — in the append-only log
  -- ADR-0013 says a user can show a lender. A double-click before the first
  -- response lands is enough, and an earlier comment here claimed FOR UPDATE
  -- already prevented it. Reproduced against this database: the version
  -- without the lock below wrote 2 events for one double-click, this one 1.
  --
  -- The advisory lock is held for the transaction and keyed on the same pair,
  -- so the read-then-decide below is serialised whether or not a row exists.
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text || ':' || p_bureau));

  SELECT s.status INTO v_previous
  FROM credit_freeze_status s
  WHERE s.user_id = p_user_id AND s.bureau = p_bureau
  FOR UPDATE;

  INSERT INTO credit_freeze_status AS t
    (user_id, bureau, status, confirmation_number, reported_at, updated_at)
  VALUES (p_user_id, p_bureau, p_status, p_confirmation, v_now, v_now)
  ON CONFLICT (user_id, bureau) DO UPDATE
    SET status = EXCLUDED.status,
        confirmation_number = EXCLUDED.confirmation_number,
        reported_at = EXCLUDED.reported_at,
        updated_at = EXCLUDED.updated_at;

  -- 'unknown' is the absence of a claim, not an action taken.
  IF p_status <> 'unknown' AND v_previous IS DISTINCT FROM p_status THEN
    INSERT INTO credit_freeze_events (user_id, bureau, action, occurred_at)
    VALUES (
      p_user_id,
      p_bureau,
      CASE WHEN p_status = 'frozen' THEN 'freeze' ELSE 'unfreeze' END,
      v_now
    );
    RETURN QUERY SELECT true, v_now;
  ELSE
    RETURN QUERY SELECT false, v_now;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_freeze_status(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_freeze_status(uuid, text, text, text)
  TO service_role;
