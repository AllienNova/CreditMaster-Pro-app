-- Credit ledger: purchased credits are spent last, and a renewal applies once
-- per invoice. Decision and alternatives: docs/specs/adr/0017-credit-ledger-spend-order-and-renewal.md.
-- Behaviour: supabase/tests/credit_ledger_test.sql (npm run test:db).
--
-- WHAT WAS WRONG. user_credits keeps credit_balance (spendable),
-- subscription_allowance and purchased_credits. add_credits raised
-- purchased_credits for every pack bought; nothing ever lowered it, because
-- deduct_credits took from credit_balance only. The renewal then set
--     credit_balance = allowance + purchased_credits
-- from the LIFETIME purchase total: buy 1,000 credits, spend them, and every
-- renewal gave all 1,000 back. The renewal was also a read then a write in
-- application code with no key, so each Stripe redelivery of an invoice handed
-- back whatever had been spent since, and a spend between the read and the write
-- was lost. Q8 (add-on credits roll over) sends add-on grants to the same bucket,
-- so they would have regenerated too.
--
-- THE MODEL, now explicit:
--   purchased_credits                      purchased credits left (packs; add-on
--                                          grants from slice S2c). Never reset.
--   credit_balance - purchased_credits     allowance left this period.
--   invariant  0 <= purchased_credits <= credit_balance   (CHECK below)
-- Spending takes the allowance first and purchased credits after it: the
-- allowance expires at renewal and purchased credits do not.
--
-- ADR-0001: no applied migration is edited. CREATE OR REPLACE keeps each
-- function's grants; they are restated anyway, with the search_path that
-- 20260809000020 pinned.

-- 1. Restore the invariant. Rows written under the old rules can hold a lifetime
--    total larger than what is left; purchased credits cannot exceed the balance.
UPDATE public.user_credits
SET purchased_credits = LEAST(GREATEST(purchased_credits, 0), credit_balance),
    updated_at = now()
WHERE purchased_credits > credit_balance OR purchased_credits < 0;

ALTER TABLE public.user_credits
  ADD CONSTRAINT user_credits_purchased_within_balance
  CHECK (purchased_credits >= 0 AND purchased_credits <= credit_balance);

-- 2. Spend the allowance first, then purchased credits.
CREATE OR REPLACE FUNCTION public.deduct_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_action TEXT,
  p_metadata JSONB DEFAULT '{}'
)
RETURNS TABLE(success BOOLEAN, remaining INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance INTEGER;
  v_purchased INTEGER;
  v_from_purchased INTEGER;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'deduct_credits requires p_amount > 0, got %', p_amount;
  END IF;

  SELECT credit_balance, purchased_credits INTO v_balance, v_purchased
  FROM public.user_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    INSERT INTO public.user_credits (user_id, credit_balance, subscription_allowance)
    VALUES (p_user_id, 500, 500)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT credit_balance, purchased_credits INTO v_balance, v_purchased
    FROM public.user_credits
    WHERE user_id = p_user_id
    FOR UPDATE;
  END IF;

  IF v_balance < p_amount THEN
    RETURN QUERY SELECT false, v_balance;
    RETURN;
  END IF;

  v_from_purchased := GREATEST(p_amount - (v_balance - v_purchased), 0);

  UPDATE public.user_credits
  SET credit_balance = credit_balance - p_amount,
      purchased_credits = purchased_credits - v_from_purchased,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (
    user_id, action_type, credits_consumed, balance_after, metadata
  )
  VALUES (
    p_user_id, p_action, p_amount, v_balance - p_amount,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('from_purchased', v_from_purchased)
  );

  RETURN QUERY SELECT true, v_balance - p_amount;
END;
$$;

-- 3. One reset per paid invoice. The key is the Stripe invoice ID, which is
--    globally unique; the index makes a second reset for it impossible even if
--    two deliveries race past the check below.
CREATE UNIQUE INDEX IF NOT EXISTS credit_transactions_monthly_reset_period_key
  ON public.credit_transactions ((metadata->>'period_key'))
  WHERE action_type = 'monthly_reset' AND metadata ? 'period_key';

CREATE OR REPLACE FUNCTION public.reset_monthly_allowance(
  p_user_id UUID,
  p_allowance INTEGER,
  p_period_key TEXT
)
RETURNS TABLE(new_balance INTEGER, already_applied BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_balance INTEGER;
  v_purchased INTEGER;
  v_new_balance INTEGER;
BEGIN
  IF p_allowance IS NULL OR p_allowance < 0 THEN
    RAISE EXCEPTION 'reset_monthly_allowance requires p_allowance >= 0, got %', p_allowance;
  END IF;
  IF p_period_key IS NULL OR btrim(p_period_key) = '' THEN
    RAISE EXCEPTION 'reset_monthly_allowance requires a period key';
  END IF;

  -- Lock first: a concurrent delivery of the same invoice waits here, then finds
  -- the reset already recorded.
  SELECT credit_balance, purchased_credits INTO v_balance, v_purchased
  FROM public.user_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    INSERT INTO public.user_credits (user_id, credit_balance, subscription_allowance)
    VALUES (p_user_id, 0, p_allowance)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT credit_balance, purchased_credits INTO v_balance, v_purchased
    FROM public.user_credits
    WHERE user_id = p_user_id
    FOR UPDATE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.credit_transactions
    WHERE action_type = 'monthly_reset'
      AND metadata ? 'period_key'
      AND metadata->>'period_key' = p_period_key
  ) THEN
    RETURN QUERY SELECT v_balance, true;
    RETURN;
  END IF;

  v_new_balance := p_allowance + v_purchased;

  UPDATE public.user_credits
  SET credit_balance = v_new_balance,
      subscription_allowance = p_allowance,
      period_start = now(),
      period_end = now() + INTERVAL '30 days',
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_transactions (
    user_id, action_type, credits_added, credits_consumed, balance_after, metadata
  )
  VALUES (
    p_user_id, 'monthly_reset', p_allowance, 0, v_new_balance,
    jsonb_build_object(
      'tier_credits', p_allowance,
      'purchased_carried', v_purchased,
      'period_key', p_period_key
    )
  );

  RETURN QUERY SELECT v_new_balance, false;
END;
$$;

-- Only the server may move credits. REVOKE FROM PUBLIC alone does not remove a
-- grant made to anon or authenticated directly, so both are named.
REVOKE EXECUTE ON FUNCTION public.deduct_credits(UUID, INTEGER, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_credits(UUID, INTEGER, TEXT, JSONB) TO service_role;
REVOKE EXECUTE ON FUNCTION public.reset_monthly_allowance(UUID, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_monthly_allowance(UUID, INTEGER, TEXT) TO service_role;
