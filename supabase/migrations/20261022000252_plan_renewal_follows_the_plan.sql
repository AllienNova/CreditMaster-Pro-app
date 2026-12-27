-- A paid invoice renews the credit allowance only for the plan the user is on,
-- and never for a billing period older than the renewal already applied.
-- ADR-0017, amendment of 2026-10-23.
--
-- invoice.paid renewed the allowance from the price that invoice billed, keyed
-- only by the invoice's ID. Stripe delivers events in no particular order and
-- retries a failed one for days, so an older invoice could arrive after a newer
-- one and replace its allowance: a user upgraded to Pro and renewed at 15,000,
-- then the Standard invoice from before the upgrade set 5,000 while the
-- profile said Pro (a downgrade the other way overgranted). A user with two
-- subscriptions got the allowance of whichever invoice came last. Found by
-- Codex review (round 4).
--
-- reset_monthly_allowance now also takes the tier the invoice billed and the
-- start of the period it billed. Holding the profile's lock, the first lock
-- the subscription sync and erasure take as well, it renews only when
--   - the invoice has not renewed before (as it was),
--   - the tier is the profile's subscription_tier, which the subscription sync
--     derives from all of the user's subscriptions (the caller syncs the
--     invoice's subscription first, so the profile is current), and
--   - the period starts after the period of the last renewal
--     (user_credits.renewed_period_start).
-- Otherwise nothing changes and the outcome says why. Two subscriptions on the
-- same plan each renew it when billed; the allowance is the same either way.
--
-- The three-argument function is dropped, so nothing can renew around the
-- checks.

ALTER TABLE public.user_credits
  ADD COLUMN renewed_period_start TIMESTAMPTZ;

COMMENT ON COLUMN public.user_credits.renewed_period_start IS
  'Start of the billing period of the invoice whose renewal set subscription_allowance. A renewal for a period that starts no later than this is not applied.';

-- Rows renewed before this migration carry no period. The time their last
-- renewal was applied stands in for it: that invoice billed a period already
-- under way, so an invoice for the same period or an earlier one is refused,
-- and the next period's invoice starts after it. The cost is on the safe
-- side: an invoice whose period began between that renewal's period start and
-- the moment it was applied is refused, not granted twice. Rows never renewed
-- keep NULL; no older invoice can replace a renewal that never happened.
UPDATE public.user_credits AS uc
   SET renewed_period_start = renewed.applied_at
  FROM (SELECT user_id, max(created_at) AS applied_at
          FROM public.credit_transactions
         WHERE action_type = 'monthly_reset'
         GROUP BY user_id) AS renewed
 WHERE uc.user_id = renewed.user_id;

DROP FUNCTION public.reset_monthly_allowance(UUID, INTEGER, TEXT);

CREATE FUNCTION public.reset_monthly_allowance(
  p_user_id UUID,
  p_tier TEXT,
  p_allowance INTEGER,
  p_period_key TEXT,
  p_period_start TIMESTAMPTZ
)
RETURNS TABLE(outcome TEXT, new_balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan TEXT;
  v_balance INTEGER;
  v_purchased INTEGER;
  v_renewed TIMESTAMPTZ;
  v_new_balance INTEGER;
BEGIN
  IF p_allowance IS NULL OR p_allowance < 0 THEN
    RAISE EXCEPTION 'reset_monthly_allowance requires p_allowance >= 0, got %', p_allowance;
  END IF;
  IF p_period_key IS NULL OR btrim(p_period_key) = '' THEN
    RAISE EXCEPTION 'reset_monthly_allowance requires a period key';
  END IF;
  IF p_tier IS NULL OR p_period_start IS NULL THEN
    RAISE EXCEPTION 'reset_monthly_allowance requires the tier and the start of the period the invoice billed';
  END IF;

  -- The plan read here cannot change until this commits: a sync that would
  -- change it waits for this lock, and this waits for a sync holding it.
  SELECT subscription_tier INTO v_plan
    FROM public.profiles
   WHERE id = p_user_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'reset_monthly_allowance: no profile for user %', p_user_id;
  END IF;

  -- No row yet means no balance to report (NULL) and no renewal to be stale
  -- against. The row is created only if this renewal applies: one created
  -- here for a refused renewal would start the user at 0 instead of the free
  -- allowance deduct_credits starts them at.
  SELECT credit_balance, purchased_credits, renewed_period_start
    INTO v_balance, v_purchased, v_renewed
    FROM public.user_credits
   WHERE user_id = p_user_id
     FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.credit_transactions
    WHERE action_type = 'monthly_reset'
      AND metadata ? 'period_key'
      AND metadata->>'period_key' = p_period_key
  ) THEN
    RETURN QUERY SELECT 'already_applied'::TEXT, v_balance;
    RETURN;
  END IF;

  IF v_plan IS DISTINCT FROM p_tier THEN
    RETURN QUERY SELECT 'not_current_plan'::TEXT, v_balance;
    RETURN;
  END IF;

  IF v_renewed IS NOT NULL AND p_period_start <= v_renewed THEN
    RETURN QUERY SELECT 'stale_period'::TEXT, v_balance;
    RETURN;
  END IF;

  IF v_balance IS NULL THEN
    -- A first spend may create the row meanwhile; either way one row exists
    -- after the insert, and it is locked before it is read.
    INSERT INTO public.user_credits (user_id, credit_balance, subscription_allowance)
    VALUES (p_user_id, 0, p_allowance)
    ON CONFLICT (user_id) DO NOTHING;
    SELECT purchased_credits INTO v_purchased
      FROM public.user_credits
     WHERE user_id = p_user_id
       FOR UPDATE;
  END IF;

  v_new_balance := p_allowance + v_purchased;

  UPDATE public.user_credits
     SET credit_balance = v_new_balance,
         subscription_allowance = p_allowance,
         renewed_period_start = p_period_start,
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
      'tier', p_tier,
      'tier_credits', p_allowance,
      'purchased_carried', v_purchased,
      'period_key', p_period_key,
      'period_start', p_period_start
    )
  );

  RETURN QUERY SELECT 'applied'::TEXT, v_new_balance;
END;
$$;

-- Only the server renews. REVOKE FROM PUBLIC alone leaves the grants Supabase's
-- default privileges give anon and authenticated.
REVOKE EXECUTE ON FUNCTION public.reset_monthly_allowance(UUID, TEXT, INTEGER, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_monthly_allowance(UUID, TEXT, INTEGER, TEXT, TIMESTAMPTZ) TO service_role;
