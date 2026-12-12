-- R-TRD-01 (20261212000000_trading_halted_kill_switch): one halt column, set by
-- one service-role RPC, which a signed-in client can neither set nor clear.
-- Runs as postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(12);

INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000d1');
INSERT INTO public.trading_accounts (user_id, operating_mode, autonomous_enabled)
VALUES ('00000000-0000-4000-8000-0000000000d1', 'autonomous', true);

SELECT has_column('public', 'trading_accounts', 'trading_halted', 'trading_accounts has trading_halted');
SELECT col_default_is('public', 'trading_accounts', 'trading_halted', 'false', 'a new account is not halted');

-- Only the server may call the RPC.
SELECT ok(NOT has_function_privilege('authenticated', 'public.halt_trading(uuid, text)', 'EXECUTE'), 'authenticated cannot execute halt_trading');
SELECT ok(NOT has_function_privilege('anon', 'public.halt_trading(uuid, text)', 'EXECUTE'), 'anon cannot execute halt_trading');
SELECT ok(has_function_privilege('service_role', 'public.halt_trading(uuid, text)', 'EXECUTE'), 'service_role can execute halt_trading');

-- One call halts, drops to watch and clears autonomous_enabled together.
SELECT lives_ok($$SELECT public.halt_trading('00000000-0000-4000-8000-0000000000d1', 'loss_velocity')$$, 'halt_trading runs');
SELECT results_eq(
  $$SELECT trading_halted, operating_mode::text, autonomous_enabled, halt_reason, halted_at IS NOT NULL
    FROM public.trading_accounts WHERE user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  $$VALUES (true, 'watch', false, 'loss_velocity', true)$$,
  'the account is halted, in watch, with autonomous off and the reason recorded'
);

-- A user with no trading account is an error, not a silent no-op.
SELECT throws_ok(
  $$SELECT public.halt_trading('00000000-0000-4000-8000-00000000ffff', 'loss_velocity')$$,
  'P0002', NULL, 'halting a user without a trading account raises'
);

-- A signed-in client cannot clear its own halt, even though the row policy lets
-- it update the row.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
SELECT throws_ok(
  $$UPDATE public.trading_accounts SET trading_halted = false WHERE user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  '42501', NULL, 'authenticated cannot clear trading_halted'
);
SELECT throws_ok(
  $$UPDATE public.trading_accounts SET halt_reason = NULL WHERE user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  '42501', NULL, 'authenticated cannot edit the halt reason'
);
SELECT throws_ok(
  $$DELETE FROM public.trading_accounts WHERE user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  '42501', NULL, 'authenticated cannot delete a halted account to recreate it unhalted'
);
RESET ROLE;

SELECT results_eq(
  $$SELECT trading_halted FROM public.trading_accounts WHERE user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  $$VALUES (true)$$,
  'the halt is still set'
);

SELECT * FROM finish();
ROLLBACK;
