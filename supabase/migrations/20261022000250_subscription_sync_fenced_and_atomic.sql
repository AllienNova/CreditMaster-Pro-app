-- A subscription and the plan it gives its user are written in one
-- transaction, and a sync that read Stripe earlier can no longer overwrite one
-- that read it later. ADR-0016, amendments 1 and 2 as revised 2026-10-22.
--
-- What it replaces. The sync read the subscription from Stripe, upserted the
-- row, then updated the profile: two writes, each from whatever Stripe said
-- when that handler read it. Handlers overlap (Stripe redelivers, and sends
-- events in no particular order), so a handler that read `active` could write
-- the profile after another had read and written `canceled`. A second read
-- from Stripe after each write caught that, unless the second read failed or
-- the process died; the retry Stripe then sends finds the event already marked
-- processed by the other handler and does nothing. Found by Codex review:
-- Stripe canceled, row canceled, profile still Pro, nothing left to fix it.
-- The profile was also written from the one subscription being synced, so a
-- late event for a user's old, canceled subscription set them to Free while a
-- newer one was active.
--
-- 1. next_subscription_sync_token() hands out numbers from a sequence. A sync
--    takes one BEFORE it reads Stripe. The sequence keeps CACHE 1, so nextval
--    values are generated in order (PostgreSQL, CREATE SEQUENCE, Notes): a
--    larger token belongs to a read that was sent later.
-- 2. apply_subscription_sync writes the row only when its token is larger than
--    the token the row was last written with. A stale read is dropped, not
--    applied. Stripe emits an event for every change, and the sync for that
--    event takes a later token and reads the change, so the row converges on
--    Stripe whatever the order of delivery.
-- 3. In the same transaction it derives the profile's plan from ALL of the
--    user's subscriptions, holding the profile row's lock so that two syncs for
--    one user run one after the other. PL/pgSQL functions are VOLATILE, and a
--    VOLATILE function takes a fresh snapshot for each query, so everything
--    read after the lock includes what the previous holder committed.
--
-- The tier of a price lives in the application (tier-mapping.ts), so the
-- caller passes the mapping. A subscription that entitles its user to a price
-- the mapping does not name makes the call fail (FND-018: never guess a tier).

-- The fence trusts the token stored on the row, so nobody but the server may
-- write the row. Signed-in users could: 20260110000002 gave them insert,
-- update and delete policies here, on top of Supabase's default grants. One
-- who set their own row's token past every future token would have the fence
-- refuse every later sync, cancellation included, and keep the plan for good
-- (measured before this line was added: canceled in Stripe, row and profile
-- still active). 20261022000300 drops those policies; the grants go here, so
-- the fence never exists without them gone.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.subscriptions FROM anon, authenticated;

ALTER TABLE public.subscriptions
  ADD COLUMN sync_token BIGINT NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.subscriptions.sync_token IS
  'Token of the sync that last wrote this row (next_subscription_sync_token, taken before reading Stripe). A sync holding a smaller token read Stripe earlier and does not overwrite the row.';

-- CACHE 1 is the default and must stay: with a larger cache, sessions hand out
-- preallocated values and tokens stop reflecting the order of the reads.
CREATE SEQUENCE public.subscription_sync_token_seq CACHE 1;
REVOKE ALL ON SEQUENCE public.subscription_sync_token_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.next_subscription_sync_token()
RETURNS BIGINT
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT nextval('public.subscription_sync_token_seq');
$$;

CREATE OR REPLACE FUNCTION public.apply_subscription_sync(
  p_sync_token BIGINT,
  p_user_id UUID,
  p_stripe_subscription_id TEXT,
  p_stripe_price_id TEXT,
  p_status TEXT,
  p_current_period_start TIMESTAMPTZ,
  p_current_period_end TIMESTAMPTZ,
  p_cancel_at_period_end BOOLEAN,
  p_price_tiers JSONB
)
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Ascending, as profiles_subscription_tier_check lists them: each plan costs
  -- more than the one before and includes it. A user entitled by more than one
  -- subscription gets the highest.
  v_tier_order CONSTANT TEXT[] :=
    ARRAY['free', 'standard', 'pro', 'family-duo', 'family', 'family-plus'];
  -- The statuses in which a subscriber keeps the plan (ADR-0016, amendment 2).
  v_entitled CONSTANT TEXT[] := ARRAY['active', 'trialing', 'past_due'];
  v_row public.subscriptions;
  v_untiered public.subscriptions;
  v_governing public.subscriptions;
BEGIN
  IF p_sync_token IS NULL OR p_sync_token < 1 THEN
    RAISE EXCEPTION 'apply_subscription_sync: a token from next_subscription_sync_token() is required';
  END IF;
  IF p_price_tiers IS NULL OR jsonb_typeof(p_price_tiers) <> 'object' THEN
    RAISE EXCEPTION 'apply_subscription_sync: p_price_tiers must map price IDs to tiers';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'apply_subscription_sync: no profile for user %', p_user_id;
  END IF;

  INSERT INTO public.subscriptions (
    user_id, stripe_subscription_id, stripe_price_id, status,
    current_period_start, current_period_end, cancel_at_period_end, sync_token
  ) VALUES (
    p_user_id, p_stripe_subscription_id, p_stripe_price_id, p_status,
    p_current_period_start, p_current_period_end, p_cancel_at_period_end, p_sync_token
  )
  ON CONFLICT (stripe_subscription_id) DO NOTHING;

  SELECT * INTO v_row
    FROM public.subscriptions
   WHERE stripe_subscription_id = p_stripe_subscription_id
     FOR UPDATE;

  -- Moving a paid plan between users is a decision, not a side effect of a
  -- sync (ADR-0016, amendment 5).
  IF v_row.user_id <> p_user_id THEN
    RAISE EXCEPTION 'apply_subscription_sync: subscription % belongs to user %, not %; ownership is not moved automatically',
      p_stripe_subscription_id, v_row.user_id, p_user_id;
  END IF;

  IF v_row.sync_token < p_sync_token THEN
    UPDATE public.subscriptions
       SET stripe_price_id = p_stripe_price_id,
           status = p_status,
           current_period_start = p_current_period_start,
           current_period_end = p_current_period_end,
           cancel_at_period_end = p_cancel_at_period_end,
           sync_token = p_sync_token
     WHERE id = v_row.id
    RETURNING * INTO v_row;
  END IF;

  SELECT * INTO v_untiered
    FROM public.subscriptions
   WHERE user_id = p_user_id
     AND status = ANY (v_entitled)
     AND array_position(v_tier_order, p_price_tiers ->> stripe_price_id) IS NULL
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'apply_subscription_sync: subscription % is % on price %, which maps to no tier',
      v_untiered.stripe_subscription_id, v_untiered.status, v_untiered.stripe_price_id;
  END IF;

  -- The subscription that decides the plan: the entitled one with the highest
  -- tier, or, when none is entitled (their rank is NULL, sorted last), the one
  -- with the latest period.
  SELECT * INTO v_governing
    FROM public.subscriptions
   WHERE user_id = p_user_id
   ORDER BY CASE WHEN status = ANY (v_entitled)
                 THEN array_position(v_tier_order, p_price_tiers ->> stripe_price_id)
            END DESC NULLS LAST,
            current_period_start DESC NULLS LAST,
            created_at DESC,
            stripe_subscription_id
   LIMIT 1;

  UPDATE public.profiles
     SET subscription_tier = CASE WHEN v_governing.status = ANY (v_entitled)
                                  THEN p_price_tiers ->> v_governing.stripe_price_id
                                  ELSE 'free'
                             END,
         subscription_status = v_governing.status
   WHERE id = p_user_id;

  RETURN v_row;
END;
$$;

-- Only the server syncs plans. REVOKE FROM PUBLIC alone leaves the grants
-- Supabase's default privileges give anon and authenticated (c8b7da8).
REVOKE EXECUTE ON FUNCTION public.next_subscription_sync_token() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_subscription_sync_token() TO service_role;
REVOKE EXECUTE ON FUNCTION public.apply_subscription_sync(BIGINT, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_subscription_sync(BIGINT, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, JSONB) TO service_role;
