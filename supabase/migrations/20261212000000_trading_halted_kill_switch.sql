-- R-TRD-01 (G-003, G-004, G-021; ADR-0026): one halt column that every trading
-- path reads, set by one RPC.
--
-- The kill switch used to write autonomous_enabled = false while the executor
-- checked operating_mode and the poller selected by operating_mode, so a fired
-- switch stopped nothing. halt_trading sets trading_halted, moves the account to
-- 'watch' and clears autonomous_enabled in one statement.
--
-- Rollback: supabase/rollbacks/20261212000000_trading_halted_kill_switch.down.sql

ALTER TABLE public.trading_accounts
  ADD COLUMN IF NOT EXISTS trading_halted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS halted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS halt_reason TEXT;

-- trading_accounts carries a user FOR ALL policy, so a signed-in client can
-- update, delete and insert its own row. Only the server may set or clear a
-- halt, and a client may not delete a halted row: deleting it and inserting a
-- fresh one would clear the halt without the server (Codex review, M1).
CREATE OR REPLACE FUNCTION public.trading_accounts_guard_halt()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
       (TG_OP = 'INSERT' AND (NEW.trading_halted OR NEW.halted_at IS NOT NULL OR NEW.halt_reason IS NOT NULL))
    OR (TG_OP = 'UPDATE' AND (NEW.trading_halted IS DISTINCT FROM OLD.trading_halted
                              OR NEW.halted_at IS DISTINCT FROM OLD.halted_at
                              OR NEW.halt_reason IS DISTINCT FROM OLD.halt_reason))
    OR (TG_OP = 'DELETE' AND OLD.trading_halted)
  ) THEN
    RAISE EXCEPTION 'trading halt is set and cleared by the server only'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trading_accounts_guard_halt ON public.trading_accounts;
CREATE TRIGGER trading_accounts_guard_halt
  BEFORE INSERT OR UPDATE OR DELETE ON public.trading_accounts
  FOR EACH ROW EXECUTE FUNCTION public.trading_accounts_guard_halt();

CREATE OR REPLACE FUNCTION public.halt_trading(p_user_id UUID, p_reason TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.trading_accounts
  SET trading_halted = true,
      operating_mode = 'watch',
      autonomous_enabled = false,
      halted_at = now(),
      halt_reason = p_reason
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no trading account for user %', p_user_id
      USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.halt_trading(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.halt_trading(UUID, TEXT) TO service_role;

CREATE INDEX IF NOT EXISTS idx_trading_accounts_halted
  ON public.trading_accounts (trading_halted) WHERE trading_halted;
