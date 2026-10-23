-- The credit ledger (20261022000100). Purchased credits are a balance that
-- spending draws down after the monthly allowance, and the allowance reset
-- applies once per period key: the paid Stripe invoice. Runs as postgres in a
-- transaction that rolls back.
--
-- Rows are found by amount, never by created_at: now() is the transaction start,
-- so every row written here carries the same timestamp.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(34);

-- A user on a 1,000-credit allowance with nothing bought.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c1');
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
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 1000, 'in_ledger_1')$$,
  $$VALUES (1300, false)$$,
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
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 1000, 'in_ledger_1')$$,
  $$VALUES (1200, true)$$,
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

-- The next invoice, on a smaller plan.
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 500, 'in_ledger_2')$$,
  $$VALUES (800, false)$$,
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
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', 100, '  ')$$,
  'P0001', NULL,
  'a reset without a period key is refused'
);
SELECT throws_ok(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c1', -1, 'in_ledger_9')$$,
  'P0001', NULL,
  'a negative allowance is refused'
);

-- A user the ledger has never seen.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c2');
SELECT results_eq(
  $$SELECT * FROM public.reset_monthly_allowance('00000000-0000-4000-8000-0000000000c2', 5000, 'in_ledger_3')$$,
  $$VALUES (5000, false)$$,
  'a first reset creates the row with the allowance'
);
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000c3');
SELECT results_eq(
  $$SELECT * FROM public.deduct_credits('00000000-0000-4000-8000-0000000000c3', 50, 'chat_message', '{}')$$,
  $$VALUES (true, 450)$$,
  'a first spend starts from the 500-credit free allowance'
);

-- Only the server moves credits.
SELECT ok(NOT has_function_privilege('anon', 'public.reset_monthly_allowance(uuid,integer,text)', 'EXECUTE'), 'anon cannot reset an allowance');
SELECT ok(NOT has_function_privilege('authenticated', 'public.reset_monthly_allowance(uuid,integer,text)', 'EXECUTE'), 'a signed-in user cannot reset an allowance');
SELECT ok(has_function_privilege('service_role', 'public.reset_monthly_allowance(uuid,integer,text)', 'EXECUTE'), 'the server can reset an allowance');
SELECT ok(NOT has_function_privilege('anon', 'public.deduct_credits(uuid,integer,text,jsonb)', 'EXECUTE'), 'anon cannot spend credits');
SELECT ok(NOT has_function_privilege('authenticated', 'public.deduct_credits(uuid,integer,text,jsonb)', 'EXECUTE'), 'a signed-in user cannot spend credits directly');

SELECT * FROM finish();
ROLLBACK;
