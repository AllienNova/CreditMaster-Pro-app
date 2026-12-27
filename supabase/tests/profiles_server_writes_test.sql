-- profiles are written by the server only (20261022000260). A signed-in user
-- reads their own row and writes none: role, plan and Stripe identifiers were
-- all theirs to set through the Data API. Runs as postgres in a transaction
-- that rolls back; client steps take the `authenticated` or `anon` role with
-- the claims PostgREST would set.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(20);

-- handle_new_user creates the profiles, naming them from the sign-up metadata.
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('00000000-0000-4000-8000-0000000000a1', '{"name": "Ada Lovelace"}'),
  ('00000000-0000-4000-8000-0000000000a2', '{"full_name": "Grace Hopper", "name": "Grace"}'),
  ('00000000-0000-4000-8000-0000000000a3', '{}');

CREATE FUNCTION pg_temp.as_role(p_role TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', CASE p_role
    WHEN 'authenticated' THEN '{"sub": "00000000-0000-4000-8000-0000000000a1", "role": "authenticated"}'
    ELSE '{"role": "anon"}' END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;

CREATE FUNCTION pg_temp.count_as_user(p_sql TEXT) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub": "00000000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql INTO v;
  RESET ROLE;
  RETURN v;
END;
$$;

-- ── Sign-up names the profile from what clients send ────────────────────────
SELECT is((SELECT full_name FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a1'),
  'Ada Lovelace', 'a sign-up that sends `name` (web form, mobile app) keeps it');
SELECT is((SELECT full_name FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a2'),
  'Grace Hopper', '`full_name` is taken first when both are sent');
SELECT is((SELECT full_name FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a3'),
  '', 'a sign-up that sends no name gets an empty one');

-- ── A signed-in user writes nothing on their own row ────────────────────────
SELECT throws_ok(
  format('SELECT pg_temp.as_role(%L, %L)', 'authenticated',
    format('UPDATE public.profiles SET %s = %s WHERE id = %L', col, val, '00000000-0000-4000-8000-0000000000a1')),
  '42501', NULL, format('a user cannot set their own %s', col))
FROM (VALUES
  ('role', $v$'super_admin'$v$),
  ('subscription_tier', $v$'family-plus'$v$),
  ('subscription_status', $v$'active'$v$),
  ('stripe_customer_id', $v$'cus_someone_else'$v$),
  ('stripe_connect_id', $v$'acct_someone_else'$v$),
  ('email', $v$'someone@example.com'$v$),
  ('onboarding_completed', $v$true$v$),
  ('full_name', $v$'Someone Else'$v$)
) AS t(col, val);

SELECT is((SELECT role || '/' || subscription_tier || '/' || full_name FROM public.profiles
            WHERE id = '00000000-0000-4000-8000-0000000000a1'),
  'user/free/Ada Lovelace', 'and the row is as the server left it');

SELECT throws_ok(
  format('SELECT pg_temp.as_role(%L, %L)', 'authenticated',
    $q$INSERT INTO public.profiles (id, role) VALUES ('00000000-0000-4000-8000-0000000000a1', 'admin')$q$),
  '42501', NULL, 'a user cannot insert a profile, not even their own (refused before the duplicate key)');
SELECT throws_ok(
  format('SELECT pg_temp.as_role(%L, %L)', 'authenticated',
    $q$DELETE FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a1'$q$),
  '42501', NULL, 'a user cannot delete their profile through the Data API');
SELECT throws_ok(
  format('SELECT pg_temp.as_role(%L, %L)', 'anon',
    $q$UPDATE public.profiles SET role = 'admin'$q$),
  '42501', NULL, 'anon cannot write profiles');

-- ── Reading the own row is unchanged ────────────────────────────────────────
SELECT is(pg_temp.count_as_user(
  $q$SELECT count(*) FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a1'$q$),
  1::BIGINT, 'a user still reads their own profile');
SELECT is(pg_temp.count_as_user(
  $q$SELECT count(*) FROM public.profiles WHERE id = '00000000-0000-4000-8000-0000000000a2'$q$),
  0::BIGINT, 'and still sees no one else''s');

SELECT ok(NOT bool_or(has_table_privilege(r, 'public.profiles', priv)),
  'anon and authenticated hold no write privilege on profiles: refused before any policy is consulted')
  FROM unnest(ARRAY['anon', 'authenticated']) AS r, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS priv;

SELECT is((SELECT count(*)::INT FROM pg_policy
            WHERE polrelid = 'public.profiles'::regclass AND polcmd IN ('a', 'w', 'd', '*')),
  0, 'no write policy is left on profiles for a later grant to reopen');

-- ── The server still writes ─────────────────────────────────────────────────
SET LOCAL ROLE service_role;
SELECT lives_ok(
  $q$UPDATE public.profiles SET role = 'admin' WHERE id = '00000000-0000-4000-8000-0000000000a3'$q$,
  'the service role still writes profiles');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
