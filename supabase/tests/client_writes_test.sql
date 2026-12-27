-- Clients write no table in public (20261022000310). The first check covers
-- every table, including ones later migrations create: a new table keeps
-- Supabase's default grants until its migration revokes them, and fails here.
-- Runs as postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(9);

CREATE FUNCTION pg_temp.as_user(p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub": "00000000-0000-4000-8000-0000000000d7", "role": "authenticated"}', true);
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;

CREATE FUNCTION pg_temp.as_server(p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role": "service_role"}', true);
  SET LOCAL ROLE service_role;
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;

CREATE FUNCTION pg_temp.count_as_user(p_sql TEXT) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims',
    '{"sub": "00000000-0000-4000-8000-0000000000d7", "role": "authenticated"}', true);
  SET LOCAL ROLE authenticated;
  EXECUTE p_sql INTO v;
  RESET ROLE;
  RETURN v;
END;
$$;

SELECT is(
  (SELECT string_agg(c.relname, ', ' ORDER BY c.relname) FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
      AND EXISTS (
        SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) AS r,
                      unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS p
         WHERE has_table_privilege(r, c.oid, p))),
  'webauthn_challenges, webauthn_credentials',
  'clients can write no table in public but the WebAuthn tables awaiting the owner''s decision');

INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000d7');
INSERT INTO public.trading_accounts (user_id) VALUES ('00000000-0000-4000-8000-0000000000d7');
INSERT INTO public.tax_documents (user_id, tax_year, document_type, document_name, file_size, mime_type, is_verified)
VALUES ('00000000-0000-4000-8000-0000000000d7', 2025, 'W2', 'w2.pdf', 4, 'application/pdf', false);

SELECT throws_ok(
  $$SELECT pg_temp.as_user('UPDATE public.trading_accounts SET operating_mode = ''autonomous''')$$,
  '42501', NULL, 'a user cannot switch their own trading account to autonomous');
SELECT throws_ok(
  $$SELECT pg_temp.as_user('INSERT INTO public.xp_transactions (user_id, amount, reason, event_type) VALUES (''00000000-0000-4000-8000-0000000000d7'', 100000, ''self'', ''self'')')$$,
  '42501', NULL, 'nor credit themselves XP');
SELECT throws_ok(
  $$SELECT pg_temp.as_user('UPDATE public.tax_documents SET is_verified = true')$$,
  '42501', NULL, 'nor mark their own tax document verified');
SELECT throws_ok(
  $$SELECT pg_temp.as_user('INSERT INTO public.tax_documents (user_id, tax_year, document_type, document_name, file_size, mime_type, is_verified) VALUES (''00000000-0000-4000-8000-0000000000d7'', 2025, ''W2'', ''made-up.pdf'', 4, ''application/pdf'', true)')$$,
  '42501', NULL, 'nor store a tax document of their own making');
SELECT throws_ok(
  $$SELECT pg_temp.as_user('DELETE FROM public.tax_documents')$$,
  '42501', NULL, 'nor delete one');

SELECT is(pg_temp.count_as_user('SELECT count(*) FROM public.tax_documents'), 1::BIGINT,
  'the user still reads their own tax documents');
SELECT is(pg_temp.count_as_user('SELECT count(*) FROM public.trading_accounts'), 1::BIGINT,
  'and their trading account');

SELECT lives_ok(
  $$SELECT pg_temp.as_server('UPDATE public.tax_documents SET is_verified = true WHERE user_id = ''00000000-0000-4000-8000-0000000000d7''')$$,
  'the server still writes');

SELECT * FROM finish();
ROLLBACK;
