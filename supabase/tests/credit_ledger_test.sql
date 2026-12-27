-- The credit ledger (20261022000100, renewal as of 20261022000252). Purchased
-- credits are a balance that spending draws down after the monthly allowance.
-- A renewal applies once per period key (the paid Stripe invoice), only for the
-- plan the profile is on, and never for a period older than the last renewal.
-- Runs as postgres in a transaction that rolls back.
--
-- Rows are found by amount, never by created_at: now() is the transaction start,
-- so every row written here carries the same timestamp.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(58);

-- A user on a 1,000-credit allowance with nothing bought, on Pro.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c1');
UPDATE public.profiles SET subscription_tier = 'pro' WHERE id = '00000000-0000-4000-8000-0000000000c1';
INSERT INTO public.user_credits (user_id, credit_balance, subscription_allowance, purchased_credits)
VALUES ('00000000-0000-4000-8000-0000000000c1', 1000, 1000, 0);

CREATE TEMP VIEW ledger AS
  SELECT credit_balance, purchased_credits
  FROM public.user_credits
  WHERE user_id = '00000000-0000-4000-8000-0000000000c1';

-- Buying a pack adds to both the balance and the purchased bucket.
SELECT results_eq(
  $$SELECT * FROM public.add_credits('00000000-0000-4000-8000-0000000000c1', 500, 'credit_purchase', '{}', 'pi_ledger_1', 'starter', 499)$$,
  $$VALUES (1500, false)$$,
  'a 500-credit pack lands on a 1,000 balance'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (1500, 500)$$, '500 of the 1,500 are purchased');

-- Spending takes the allowance first.
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 800, 'chat_message', '{}')$$,
  $$VALUES (true, 700)$$,
  'spending 800 leaves 700'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (700, 500)$$, 'the 800 came out of the allowance; purchased credits untouched');
SELECT results_eq(
  $$SELECT (metadata->>'from_purchased')::int FROM public.credit_transactions
    WHERE user_id = '00000000-0000-4000-8000-0000000000c1' AND credits_consumed = 800$$,
  ARRAY[0],
  'the transaction records 0 taken from purchased credits'
);

-- Past the allowance, spending moves into purchased credits.
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 400, 'chat_message', '{}')$$,
  $$VALUES (true, 300)$$,
  'spending 400 more leaves 300'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (300, 300)$$, '200 allowance and 200 purchased spent; 300 purchased left');
SELECT results_eq(
  $$SELECT (metadata->>'from_purchased')::int FROM public.credit_transactions
    WHERE user_id = '00000000-0000-4000-8000-0000000000c1' AND credits_consumed = 400$$,
  ARRAY[200],
  'the transaction records 200 taken from purchased credits'
);

-- Renewal: a fresh allowance plus what is left of the purchased credits.
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 'pro', 1000, 'in_ledger_1', '2026-10-01')$$,
  $$VALUES ('applied', 1300)$$,
  'the reset grants 1,000 on top of 300 purchased'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (1300, 300)$$, 'purchased credits survive the reset');
SELECT results_eq(
  $$SELECT (metadata->>'tier_credits')::int, (metadata->>'purchased_carried')::int
    FROM public.credit_transactions
    WHERE action_type = 'monthly_reset' AND metadata->>'period_key' = 'in_ledger_1'$$,
  $$VALUES (1000, 300)$$,
  'the reset is recorded with its allowance and the purchased credits carried'
);

-- A redelivered invoice after some spending must not hand the spending back.
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 100, 'chat_message', '{}')$$,
  $$VALUES (true, 1200)$$,
  'spending 100 after the reset leaves 1,200'
);
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 'pro', 1000, 'in_ledger_1', '2026-10-01')$$,
  $$VALUES ('already_applied', 1200)$$,
  'the same invoice again is reported as already applied'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (1200, 300)$$, 'and grants nothing');
SELECT results_eq(
  $$SELECT count(*)::int FROM public.credit_transactions
    WHERE action_type = 'monthly_reset' AND metadata->>'period_key' = 'in_ledger_1'$$,
  ARRAY[1],
  'one reset row per invoice'
);
SELECT throws_ok(
  $$INSERT INTO public.credit_transactions (user_id, action_type, credits_added, credits_consumed, balance_after, metadata)
    VALUES ('00000000-0000-4000-8000-0000000000c1', 'monthly_reset', 1000, 0, 2200, '{"period_key": "in_ledger_1"}')$$,
  '23505', NULL,
  'a second reset row for the same invoice is impossible, whatever writes it'
);

-- The next invoice, after a downgrade the sync has applied.
UPDATE public.profiles SET subscription_tier = 'standard' WHERE id = '00000000-0000-4000-8000-0000000000c1';
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 'standard', 500, 'in_ledger_2', '2026-11-01')$$,
  $$VALUES ('applied', 800)$$,
  'a 500 allowance plus 300 purchased'
);

-- Not enough credits: nothing moves.
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 900, 'backtest_ai', '{}')$$,
  $$VALUES (false, 800)$$,
  'spending 900 of 800 is refused'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (800, 300)$$, 'a refused spend changes nothing');

-- Spending everything empties both.
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 800, 'backtest_ai', '{}')$$,
  $$VALUES (true, 0)$$,
  'spending exactly the balance succeeds'
);
SELECT results_eq('SELECT * FROM ledger', $$VALUES (0, 0)$$, 'the allowance and the purchased credits are both spent');

-- The invariant is the table's, not just the functions'.
SELECT throws_ok(
  $$UPDATE public.user_credits SET purchased_credits = 1 WHERE user_id = '00000000-0000-4000-8000-0000000000c1'$$,
  '23514', NULL,
  'purchased credits cannot exceed the balance'
);
SELECT throws_ok(
  $$UPDATE public.user_credits SET purchased_credits = -1 WHERE user_id = '00000000-0000-4000-8000-0000000000c1'$$,
  '23514', NULL,
  'purchased credits cannot be negative'
);

-- Arguments that would corrupt the ledger are refused.
SELECT throws_ok(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', 0, 'chat_message', '{}')$$,
  'P0001', NULL,
  'a zero spend is refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c1', -5, 'chat_message', '{}')$$,
  'P0001', NULL,
  'a negative spend is refused (it would add credits)'
);
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 'standard', 100, '  ', '2026-12-01')$$,
  'P0001', NULL,
  'a reset without a period key is refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 'standard', -1, 'in_ledger_9', '2026-12-01')$$,
  'P0001', NULL,
  'a negative allowance is refused'
);

-- A user the ledger has never seen.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c2');
UPDATE public.profiles SET subscription_tier = 'family' WHERE id = '00000000-0000-4000-8000-0000000000c2';
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c2', 'family', 5000, 'in_ledger_3', '2026-10-01')$$,
  $$VALUES ('applied', 5000)$$,
  'a first reset creates the row with the allowance'
);
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c3');
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c3', 50, 'chat_message', '{}')$$,
  $$VALUES (true, 450)$$,
  'a first spend starts from the 500-credit free allowance'
);

-- ── The renewal follows the plan (20261022000252) ──────────────────────────
-- c4 is on Pro. Invoices arrive in the order Stripe happens to deliver them.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c4');
UPDATE public.profiles SET subscription_tier = 'pro' WHERE id = '00000000-0000-4000-8000-0000000000c4';
CREATE TEMP VIEW c4 AS
  SELECT credit_balance, subscription_allowance, renewed_period_start
  FROM public.user_credits
  WHERE user_id = '00000000-0000-4000-8000-0000000000c4';

SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'standard', 5000, 'in_fence_1', '2026-10-01')$$,
  $$VALUES ('not_current_plan', NULL::INT)$$,
  'a Standard invoice does not renew a user on Pro'
);
SELECT is((SELECT count(*)::INT FROM c4), 0, 'and a refused renewal creates no credits row');

SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'pro', 15000, 'in_fence_2', '2026-10-15')$$,
  $$VALUES ('applied', 15000)$$,
  'the Pro invoice renews at 15,000'
);
SELECT results_eq('SELECT * FROM c4', $$VALUES (15000, 15000, '2026-10-15'::TIMESTAMPTZ)$$,
  'and records the period it renewed');
SELECT results_eq(
  $$SELECT metadata->>'tier', (metadata->>'period_start')::TIMESTAMPTZ FROM public.credit_transactions
    WHERE action_type = 'monthly_reset' AND metadata->>'period_key' = 'in_fence_2'$$,
  $$VALUES ('pro', '2026-10-15'::TIMESTAMPTZ)$$,
  'the renewal is recorded with its tier and period'
);

-- Codex round 4: the Standard invoice from before the upgrade, delivered late.
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'standard', 5000, 'in_fence_3', '2026-10-01')$$,
  $$VALUES ('not_current_plan', 15000)$$,
  'the pre-upgrade Standard invoice, arriving after the Pro one, changes nothing'
);
SELECT results_eq('SELECT credit_balance, subscription_allowance FROM c4', $$VALUES (15000, 15000)$$,
  'the allowance stays Pro''s');

SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'pro', 15000, 'in_fence_4', '2026-10-01')$$,
  $$VALUES ('stale_period', 15000)$$,
  'an invoice for an earlier period of the same plan does not renew again'
);
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'pro', 15000, 'in_fence_5', '2026-10-15')$$,
  $$VALUES ('stale_period', 15000)$$,
  'nor does a second invoice for the same period'
);
SELECT is(
  (SELECT count(*)::INT FROM public.credit_transactions
    WHERE metadata->>'period_key' IN ('in_fence_1', 'in_fence_3', 'in_fence_4', 'in_fence_5')),
  0, 'refused renewals write nothing to the ledger');

SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c4', 1000, 'chat_message', '{}')$$,
  $$VALUES (true, 14000)$$,
  'spending 1,000 leaves 14,000'
);
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'pro', 15000, 'in_fence_6', '2026-11-15')$$,
  $$VALUES ('applied', 15000)$$,
  'the next period''s Pro invoice renews'
);

-- The other way: a downgrade the sync has applied, then a late Pro invoice.
UPDATE public.profiles SET subscription_tier = 'standard' WHERE id = '00000000-0000-4000-8000-0000000000c4';
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'standard', 5000, 'in_fence_7', '2026-12-15')$$,
  $$VALUES ('applied', 5000)$$,
  'the Standard invoice after the downgrade renews at 5,000'
);
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'pro', 15000, 'in_fence_8', '2026-11-20')$$,
  $$VALUES ('not_current_plan', 5000)$$,
  'a late Pro invoice does not overgrant a user now on Standard'
);

-- Two subscriptions: the plan, and so the allowance, follows the higher one.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c5');
SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000c5',
  'sub_c5_std', 'price_std', 'active', '2026-10-05', '2026-11-05', false, '{"price_std": "standard", "price_pro": "pro"}');
SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000c5',
  'sub_c5_pro', 'price_pro', 'active', '2026-10-10', '2026-11-10', false, '{"price_std": "standard", "price_pro": "pro"}');
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c5', 'pro', 15000, 'in_two_1', '2026-10-10')$$,
  $$VALUES ('applied', 15000)$$,
  'with Standard and Pro subscriptions, the Pro invoice renews'
);
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c5', 'standard', 5000, 'in_two_2', '2026-11-05')$$,
  $$VALUES ('not_current_plan', 15000)$$,
  'and the Standard subscription''s later invoice does not replace it'
);

-- Refusals.
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c9', 'pro', 15000, 'in_fence_9', '2026-10-01')$$,
  'P0001', 'reset_monthly_allowance: no profile for user 00000000-0000-4000-8000-0000000000c9',
  'a user with no profile is refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', NULL, 5000, 'in_fence_10', '2026-12-20')$$,
  'P0001', NULL,
  'a renewal without a tier is refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c4', 'standard', 5000, 'in_fence_11', NULL)$$,
  'P0001', NULL,
  'a renewal without a period is refused'
);
-- Codex round 5: a Pro plan that has ended in Stripe, its cancellation not yet
-- delivered, and the Standard renewal arriving first. invoice.paid reads every
-- subscription that can still change from Stripe before renewing (unit-tested
-- in stripe-webhook-handlers); this is the database's half. While the stale
-- Pro row stands the renewal is refused and writes nothing, so once Pro is
-- synced canceled the same invoice renews, once.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c6');
SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000c6',
  'sub_c6_std', 'price_std', 'active', '2026-10-05', '2026-11-05', false, '{"price_std": "standard", "price_pro": "pro"}');
SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000c6',
  'sub_c6_pro', 'price_pro', 'active', '2026-10-10', '2026-11-10', false, '{"price_std": "standard", "price_pro": "pro"}');
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c6', 'standard', 5000, 'in_lag_1', '2026-11-05')$$,
  $$VALUES ('not_current_plan', NULL::INT)$$,
  'a Standard renewal is refused while the ended Pro plan still reads active'
);
SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000c6',
  'sub_c6_pro', 'price_pro', 'canceled', '2026-10-10', '2026-11-10', false, '{"price_std": "standard", "price_pro": "pro"}');
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c6', 'standard', 5000, 'in_lag_1', '2026-11-05')$$,
  $$VALUES ('applied', 5000)$$,
  'once Pro is synced canceled, the same invoice renews'
);
SELECT is(
  (SELECT count(*)::INT FROM public.credit_transactions
    WHERE action_type = 'monthly_reset' AND metadata->>'period_key' = 'in_lag_1'),
  1, 'exactly once');

SELECT is(
  (SELECT count(*)::INT FROM public.user_credits uc
    WHERE uc.renewed_period_start IS NULL
      AND EXISTS (SELECT 1 FROM public.credit_transactions t
                   WHERE t.user_id = uc.user_id AND t.action_type = 'monthly_reset')),
  0, 'every renewed credits row carries the period it renewed');

SELECT hasnt_function('public', 'reset_monthly_allowance', ARRAY['uuid', 'integer', 'text'],
  'the unfenced three-argument renewal is gone');

-- Only the server moves credits.
SELECT ok(NOT has_function_privilege('anon', 'public.reset_monthly_allowance(uuid,text,integer,text,timestamptz)', 'EXECUTE'), 'anon cannot reset an allowance');
SELECT ok(NOT has_function_privilege('authenticated', 'public.reset_monthly_allowance(uuid,text,integer,text,timestamptz)', 'EXECUTE'), 'a signed-in user cannot reset an allowance');
SELECT ok(has_function_privilege('service_role', 'public.reset_monthly_allowance(uuid,text,integer,text,timestamptz)', 'EXECUTE'), 'the server can reset an allowance');
SELECT ok(NOT has_function_privilege('anon', 'public.deduct_credits(uuid,integer,text,jsonb)', 'EXECUTE'), 'anon cannot spend credits');
SELECT ok(NOT has_function_privilege('authenticated', 'public.deduct_credits(uuid,integer,text,jsonb)', 'EXECUTE'), 'a signed-in user cannot spend credits directly');

SELECT * FROM finish();
ROLLBACK;
