-- Subscription sync (20261022000250): a sync that read Stripe earlier never
-- overwrites one that read it later, and the profile's plan is derived from
-- all of the user's subscriptions in the same transaction. ADR-0016.
-- Runs as postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(47);

-- handle_new_user creates the profiles.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-0000000000f1'),
  ('00000000-0000-4000-8000-0000000000f2'),
  ('00000000-0000-4000-8000-0000000000f4');

-- One sync as the server runs it: a token, then Stripe's state for the
-- subscription. p_token stands in for a token taken before an earlier read.
CREATE FUNCTION pg_temp.sync(
  p_user UUID, p_sub TEXT, p_price TEXT, p_status TEXT,
  p_start TIMESTAMPTZ DEFAULT '2026-10-01', p_token BIGINT DEFAULT NULL
) RETURNS public.subscriptions LANGUAGE sql AS $$
  SELECT public.apply_subscription_sync(
    COALESCE(p_token, public.next_subscription_sync_token()),
    p_user, p_sub, p_price, p_status, p_start, p_start + interval '1 month', false,
    '{"price_std": "standard", "price_pro": "pro", "price_fam": "family"}'::jsonb
  );
$$;

CREATE FUNCTION pg_temp.plan_of(p_user UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT subscription_tier || '/' || coalesce(subscription_status, 'none')
    FROM public.profiles WHERE id = p_user;
$$;

-- ── Only the server syncs plans ─────────────────────────────────────────────
SELECT ok(NOT has_function_privilege('anon', 'public.next_subscription_sync_token()', 'EXECUTE'),
  'anon cannot take a sync token');
SELECT ok(NOT has_function_privilege('authenticated', 'public.next_subscription_sync_token()', 'EXECUTE'),
  'a signed-in user cannot take a sync token');
SELECT ok(NOT has_function_privilege('anon',
  'public.apply_subscription_sync(bigint, uuid, text, text, text, timestamptz, timestamptz, boolean, jsonb)', 'EXECUTE'),
  'anon cannot apply a sync');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.apply_subscription_sync(bigint, uuid, text, text, text, timestamptz, timestamptz, boolean, jsonb)', 'EXECUTE'),
  'a signed-in user cannot apply a sync');
SELECT ok(has_function_privilege('service_role', 'public.next_subscription_sync_token()', 'EXECUTE')
  AND has_function_privilege('service_role',
    'public.apply_subscription_sync(bigint, uuid, text, text, text, timestamptz, timestamptz, boolean, jsonb)', 'EXECUTE'),
  'the server can do both');
SELECT ok(NOT has_sequence_privilege('anon', 'public.subscription_sync_token_seq', 'USAGE')
  AND NOT has_sequence_privilege('authenticated', 'public.subscription_sync_token_seq', 'USAGE'),
  'clients cannot draw tokens from the sequence');

-- The fence trusts the stored token, so clients write no subscription row.
SELECT ok(NOT bool_or(has_table_privilege(r, 'public.subscriptions', p)),
  'clients hold no write privilege on subscriptions (the token is the server''s)')
  FROM unnest(ARRAY['anon', 'authenticated']) AS r, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS p;

-- ── Tokens are handed out in order ──────────────────────────────────────────
CREATE TEMP TABLE earlier AS SELECT public.next_subscription_sync_token() AS token;
SELECT ok(public.next_subscription_sync_token() > (SELECT token FROM earlier),
  'a token taken later is larger');
-- Across sessions too: a cached sequence hands each session its own block, so
-- a token taken later in one session could be smaller than one taken earlier
-- in another, and the fence would keep an older read (minimax review, round 7).
SELECT is((SELECT seqcache FROM pg_sequence
            WHERE seqrelid = 'public.subscription_sync_token_seq'::regclass), 1::BIGINT,
  'the token sequence is uncached, so token order is time order across sessions');

-- ── A subscription moves on as Stripe reports it ────────────────────────────
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_a', 'price_pro', 'incomplete')).status,
  'incomplete', 'a first sync writes the subscription');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'free/incomplete',
  'a first payment still pending gives no plan');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_a', 'price_pro', 'active')).status,
  'active', 'a later read moves the row on');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'pro/active',
  'and gives its user the plan');

-- ── Overlapping syncs (Codex review): A takes a token and reads `active`;
--    Stripe cancels; B takes a later token, reads `canceled` and writes; A,
--    paused until now, writes last. ─────────────────────────────────────────
CREATE TEMP TABLE reads AS SELECT public.next_subscription_sync_token() AS a_token, NULL::BIGINT AS b_token;
UPDATE reads SET b_token = public.next_subscription_sync_token();
SELECT is((SELECT (pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_a', 'price_pro', 'canceled',
  '2026-10-01', b_token)).status FROM reads), 'canceled', 'the later read is written');
SELECT is((SELECT (pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_a', 'price_pro', 'active',
  '2026-10-01', a_token)).status FROM reads), 'canceled',
  'the earlier read, written last, is dropped and the stored row comes back');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'free/canceled',
  'the profile stays canceled with it');
SELECT is((SELECT sync_token FROM public.subscriptions WHERE stripe_subscription_id = 'sub_a'),
  (SELECT b_token FROM reads), 'the row keeps the later token');

-- ── The plan comes from all of the user's subscriptions ─────────────────────
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_b', 'price_std', 'active', '2026-11-01')).status,
  'active', 'a new subscription after the cancellation is written');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'standard/active',
  'and its plan applies');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_a', 'price_pro', 'canceled')).status,
  'canceled', 'a late event for the old, canceled subscription is synced');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'standard/active',
  'without taking the plan of the newer one away');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_c', 'price_fam', 'active', '2026-11-05')).status,
  'active', 'a second live subscription is recorded as Stripe has it');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'family/active',
  'a user entitled twice gets the higher plan');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_c', 'price_fam', 'canceled', '2026-11-05')).status,
  'canceled', 'the higher one ends');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'standard/active',
  'and the plan falls back to the subscription still paid for');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f1', 'sub_b', 'price_std', 'past_due', '2026-11-01')).status,
  'past_due', 'a failed renewal is synced');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f1'), 'standard/past_due',
  'and keeps the plan through the retry window');

-- ── Refusals: nothing is written ────────────────────────────────────────────
CREATE FUNCTION pg_temp.as_user(p_user UUID, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;
SELECT throws_ok(
  $$SELECT pg_temp.as_user('00000000-0000-4000-8000-0000000000f1',
    'UPDATE public.subscriptions SET sync_token = 9000000000000000000 WHERE stripe_subscription_id = ''sub_b''')$$,
  '42501', NULL, 'a user cannot push the fence past every future sync on their own subscription');
SELECT throws_ok(
  $$SELECT pg_temp.sync('00000000-0000-4000-8000-0000000000f2', 'sub_b', 'price_std', 'active')$$,
  'P0001',
  'apply_subscription_sync: subscription sub_b belongs to user 00000000-0000-4000-8000-0000000000f1, not 00000000-0000-4000-8000-0000000000f2; ownership is not moved automatically',
  'a subscription is never moved to another user');
SELECT is((SELECT user_id::text || '/' || status FROM public.subscriptions WHERE stripe_subscription_id = 'sub_b'),
  '00000000-0000-4000-8000-0000000000f1/past_due', 'and stays as it was');
SELECT throws_ok(
  $$SELECT pg_temp.sync('00000000-0000-4000-8000-0000000000f2', 'sub_x', 'price_unknown', 'active')$$,
  'P0001',
  'apply_subscription_sync: subscription sub_x is active on price price_unknown, which maps to no tier',
  'an entitled subscription on a price no plan names is refused (FND-018)');
SELECT is((SELECT count(*)::int FROM public.subscriptions WHERE stripe_subscription_id = 'sub_x'), 0,
  'and not written');
SELECT throws_ok(
  $$SELECT public.apply_subscription_sync(0, '00000000-0000-4000-8000-0000000000f2', 'sub_t', 'price_std', 'active',
    now(), now(), false, '{"price_std": "standard"}'::jsonb)$$,
  'P0001', 'apply_subscription_sync: a token from next_subscription_sync_token() is required',
  'a write without a token is refused');
SELECT throws_ok(
  $$SELECT public.apply_subscription_sync(public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000f2',
    'sub_t', 'price_std', 'active', now(), now(), false, '[]'::jsonb)$$,
  'P0001', 'apply_subscription_sync: p_price_tiers must map price IDs to tiers',
  'a write without the price mapping is refused');
SELECT throws_ok(
  $$SELECT pg_temp.sync('00000000-0000-4000-8000-0000000000f9', 'sub_n', 'price_pro', 'active')$$,
  'P0001', 'apply_subscription_sync: no profile for user 00000000-0000-4000-8000-0000000000f9',
  'a subscription for a user without a profile is refused');

-- ── With nothing entitled, the profile shows the latest subscription ────────
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f2', 'sub_y', 'price_unknown', 'canceled')).status,
  'canceled', 'a canceled subscription on an unknown price needs no tier');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f2'), 'free/canceled',
  'and leaves its user on Free');
SELECT is((pg_temp.sync('00000000-0000-4000-8000-0000000000f2', 'sub_z', 'price_std', 'incomplete_expired',
  '2026-11-01')).status, 'incomplete_expired', 'a later subscription that never got paid is synced');
SELECT is(pg_temp.plan_of('00000000-0000-4000-8000-0000000000f2'), 'free/incomplete_expired',
  'and its status is the one shown');

-- ── Every Stripe status: the plan while active, trialing or past_due, Free
--    otherwise (ADR-0016, amendment 2) ──────────────────────────────────────
CREATE FUNCTION pg_temp.plan_after(p_status TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.sync('00000000-0000-4000-8000-0000000000f4', 'sub_e', 'price_pro', p_status);
  RETURN pg_temp.plan_of('00000000-0000-4000-8000-0000000000f4');
END;
$$;
SELECT is(pg_temp.plan_after(status), expected, format('a %s subscription gives %s', status, expected))
  FROM (VALUES
    ('active', 'pro/active'), ('trialing', 'pro/trialing'), ('past_due', 'pro/past_due'),
    ('incomplete', 'free/incomplete'), ('incomplete_expired', 'free/incomplete_expired'),
    ('paused', 'free/paused'), ('unpaid', 'free/unpaid'), ('canceled', 'free/canceled')
  ) AS t(status, expected);

SELECT * FROM finish();
ROLLBACK;
