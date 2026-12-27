-- Billing rows are written by the server only; tracked merchant subscriptions
-- live in their own table (20261022000300). Runs as postgres, then as a signed-in
-- client, in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(18);

-- handle_new_user creates both profiles.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-0000000000e1'),
  ('00000000-0000-4000-8000-0000000000e2');
INSERT INTO public.subscriptions (user_id, stripe_subscription_id, stripe_price_id, status)
VALUES ('00000000-0000-4000-8000-0000000000e1', 'sub_test_e1', 'price_pro', 'active');

-- The tracker's table, shaped for what it stores.
SELECT has_table('public', 'tracked_subscriptions', 'tracked subscriptions have their own table');
SELECT fk_ok('public', 'cancellation_requests', 'subscription_id',
             'public', 'tracked_subscriptions', 'id',
             'a cancellation request belongs to a tracked subscription');
SELECT hasnt_column('public', 'subscriptions', 'merchant_name',
                    'the Stripe table no longer carries tracker columns');
SELECT lives_ok(
  $$INSERT INTO public.tracked_subscriptions (user_id, name, merchant_name, amount, frequency, category)
    VALUES ('00000000-0000-4000-8000-0000000000e1', 'Streaming', 'Streaming Co', 15.99, 'monthly', 'entertainment')$$,
  'the server can track a merchant subscription'
);
SELECT is(
  (SELECT annual_cost FROM public.tracked_subscriptions WHERE merchant_name = 'Streaming Co'),
  191.88::numeric,
  'the annual cost is derived from the amount and the frequency'
);
SELECT hasnt_trigger('public', 'subscriptions', 'subscriptions_compute_annual_cost',
                     'the Stripe table no longer runs the tracker''s trigger');
SELECT throws_ok(
  $$INSERT INTO public.tracked_subscriptions (user_id, name, merchant_name, amount, frequency, category)
    VALUES ('00000000-0000-4000-8000-0000000000e1', 'Gym', 'Gym Co', 30, 'fortnightly', 'health')$$,
  '23514', NULL,
  'a frequency the tracker does not model is refused'
);

-- Erasure reaches the new table.
INSERT INTO public.tracked_subscriptions (user_id, name, merchant_name, amount, frequency, category)
VALUES ('00000000-0000-4000-8000-0000000000e2', 'News', 'News Co', 9, 'monthly', 'news');
SELECT lives_ok(
  $$SELECT public.delete_user_data_cascade('00000000-0000-4000-8000-0000000000e2', 'pgtap')$$,
  'erasure runs'
);
SELECT is(
  (SELECT count(*) FROM public.tracked_subscriptions WHERE user_id = '00000000-0000-4000-8000-0000000000e2'),
  0::bigint,
  'erasure deletes the user''s tracked subscriptions'
);

-- A signed-in client, as the Data API sees one.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*) FROM public.subscriptions),
  1::bigint,
  'a user reads their own billing row'
);
SELECT throws_ok(
  $$INSERT INTO public.subscriptions (user_id, stripe_subscription_id, stripe_price_id, status)
    VALUES ('00000000-0000-4000-8000-0000000000e1', 'sub_forged', 'price_pro', 'active')$$,
  '42501', NULL,
  'a user cannot insert a billing row'
);
SELECT throws_ok(
  $$UPDATE public.subscriptions SET stripe_subscription_id = 'sub_someone_else'
    WHERE user_id = '00000000-0000-4000-8000-0000000000e1'$$,
  '42501', NULL,
  'a user cannot repoint their billing row at another subscription'
);
SELECT throws_ok(
  $$UPDATE public.subscriptions SET status = 'active'
    WHERE user_id = '00000000-0000-4000-8000-0000000000e1'$$,
  '42501', NULL,
  'a user cannot change their billing row''s status'
);
SELECT throws_ok(
  $$DELETE FROM public.subscriptions WHERE user_id = '00000000-0000-4000-8000-0000000000e1'$$,
  '42501', NULL,
  'a user cannot delete their billing row'
);
SELECT throws_ok(
  $$SELECT count(*) FROM public.tracked_subscriptions$$,
  '42501', NULL,
  'tracked subscriptions are read through the API, not by a client key'
);
SELECT throws_ok(
  $$INSERT INTO public.cancellation_requests (subscription_id, user_id)
    VALUES (gen_random_uuid(), '00000000-0000-4000-8000-0000000000e1')$$,
  '42501', NULL,
  'a user cannot file a cancellation request directly'
);
SELECT lives_ok(
  $$SELECT count(*) FROM public.cancellation_requests$$,
  'a user can still read their own cancellation requests'
);

RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is(
  (SELECT count(*) FROM public.subscriptions),
  0::bigint,
  'an anonymous key reads no billing rows'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
