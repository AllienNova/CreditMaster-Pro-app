-- profiles.subscription_status mirrors the Stripe subscription status
-- (20261022000200). The subscription webhook writes whatever Stripe sends; a
-- CHECK that refused 'trialing' made it throw on every trial start. Runs as
-- postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(10);

-- handle_new_user creates the profile.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000d1');

SELECT lives_ok(
  format($$UPDATE public.profiles SET subscription_status = %L WHERE id = '00000000-0000-4000-8000-0000000000d1'$$, s),
  format('Stripe status %s is stored', s)
)
FROM unnest(ARRAY[
  'active', 'canceled', 'incomplete', 'incomplete_expired',
  'past_due', 'paused', 'trialing', 'unpaid'
]) AS s;

SELECT lives_ok(
  $$UPDATE public.profiles SET subscription_status = NULL WHERE id = '00000000-0000-4000-8000-0000000000d1'$$,
  'no subscription at all is stored'
);

SELECT throws_ok(
  $$UPDATE public.profiles SET subscription_status = 'cancelled' WHERE id = '00000000-0000-4000-8000-0000000000d1'$$,
  '23514', NULL,
  'a status Stripe never sends is refused'
);

SELECT * FROM finish();
ROLLBACK;
