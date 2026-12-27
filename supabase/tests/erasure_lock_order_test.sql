-- Every writer of a user's plan, credits or rows locks the user's profile
-- before anything else (ADR-0016, amendment 2): erasure (20261022000251), the
-- subscription sync (20261022000250) and the renewal (20261022000252). Without
-- it, erasure and a concurrent sync deadlocked; 0251 says how. These checks
-- read the functions as defined, so a later migration that redefines one
-- without the lock fails here. Runs as postgres in a transaction that rolls
-- back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(9);

-- The body before its first row lock writes nothing, and that first lock is
-- the user's profile.
CREATE FUNCTION pg_temp.locks_profile_first(fn regprocedure) RETURNS boolean
LANGUAGE sql AS $fn$
  WITH body AS (
    SELECT regexp_replace(prosrc, '--[^\n]*', '', 'g') AS src FROM pg_proc WHERE oid = fn
  )
  SELECT substring(src from '^((?:.|\n)*?FOR\s+UPDATE)') ~ 'FROM\s+(public\.)?profiles\s+WHERE\s+id\s*=\s*p_user_id\s+FOR\s+UPDATE$'
     AND substring(src from '^((?:.|\n)*?FOR\s+UPDATE)') !~* '(INSERT\s+INTO|\mUPDATE\s+\S+\s+SET|DELETE\s+FROM)'
    FROM body;
$fn$;

SELECT ok(pg_temp.locks_profile_first(
  'public.apply_subscription_sync(bigint,uuid,text,text,text,timestamptz,timestamptz,boolean,jsonb)'::regprocedure),
  'the subscription sync locks the user''s profile before anything else');
SELECT ok(pg_temp.locks_profile_first(
  'public.reset_monthly_allowance(uuid,text,integer,text,timestamptz)'::regprocedure),
  'the renewal locks the user''s profile before anything else');

-- Spending never waits on a profile: the credit tables reference auth.users,
-- not profiles, and no trigger on them writes a table that does. If either
-- changed, a spend holding a credits row could wait on a profile held by a
-- renewal waiting on that row (qwen review, round 7; reproduced as no
-- deadlock while both hold).
SELECT is((SELECT count(*)::INT FROM pg_constraint
            WHERE contype = 'f' AND confrelid = 'public.profiles'::regclass
              AND conrelid IN ('public.user_credits'::regclass,
                               'public.credit_transactions'::regclass,
                               'public.credit_purchases'::regclass)), 0,
  'the credit tables do not reference profiles');
SELECT is((SELECT count(*)::INT FROM pg_trigger
            WHERE NOT tgisinternal
              AND tgrelid IN ('public.user_credits'::regclass,
                              'public.credit_transactions'::regclass,
                              'public.credit_purchases'::regclass)), 0,
  'and carry no triggers');

SELECT ok((SELECT proconfig FROM pg_proc
            WHERE oid = 'public.delete_user_data_cascade(uuid,text)'::regprocedure)
          @> ARRAY['search_path=public, pg_temp'],
  'erasure resolves names in public, then pg_temp, never pg_temp first');

SELECT matches(
  regexp_replace(substring(prosrc from '\mBEGIN\M(.*)$'), '--[^\n]*', '', 'g'),
  '^\s*PERFORM 1 FROM (public\.)?profiles WHERE id = p_user_id FOR UPDATE;',
  'the first statement of erasure locks the user''s profile')
  FROM pg_proc
 WHERE oid = 'public.delete_user_data_cascade(uuid,text)'::regprocedure;

-- It still erases.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000e6');
SELECT public.apply_subscription_sync(
  public.next_subscription_sync_token(), '00000000-0000-4000-8000-0000000000e6',
  'sub_e6', 'price_pro', 'active', now(), now() + interval '1 month', false,
  '{"price_pro": "pro"}');
SELECT lives_ok(
  $$SELECT public.delete_user_data_cascade('00000000-0000-4000-8000-0000000000e6', 'lock order test')$$,
  'erasure runs');
SELECT is((SELECT count(*)::INT FROM public.subscriptions
            WHERE user_id = '00000000-0000-4000-8000-0000000000e6'), 0,
  'the user''s subscriptions are gone');
SELECT is((SELECT count(*)::INT FROM public.profiles
            WHERE id = '00000000-0000-4000-8000-0000000000e6'), 0,
  'and so is their profile');

SELECT * FROM finish();
ROLLBACK;
