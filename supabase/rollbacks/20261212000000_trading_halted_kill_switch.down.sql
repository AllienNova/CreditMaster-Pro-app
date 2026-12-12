-- Rollback for 20261212000000_trading_halted_kill_switch.sql.
-- Drops the halt state: any account halted at rollback time stays in 'watch'
-- with autonomous_enabled = false, which the old code still honours.
DROP INDEX IF EXISTS public.idx_trading_accounts_halted;
DROP FUNCTION IF EXISTS public.halt_trading(UUID, TEXT);
DROP TRIGGER IF EXISTS trading_accounts_guard_halt ON public.trading_accounts;
DROP FUNCTION IF EXISTS public.trading_accounts_guard_halt();
ALTER TABLE public.trading_accounts
  DROP COLUMN IF EXISTS halt_reason,
  DROP COLUMN IF EXISTS halted_at,
  DROP COLUMN IF EXISTS trading_halted;
