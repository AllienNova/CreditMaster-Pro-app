-- Views in public apply the caller's row-level security (20261022000270).
-- They ran as their owner, so anon could read every user's credit scores
-- through latest_credit_scores. The checks over pg_class cover views created
-- later as well. Runs as postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(9);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-0000000000c1'),
  ('00000000-0000-4000-8000-0000000000c2');
INSERT INTO public.credit_reports (user_id, bureau, report_date, credit_score, raw_data, parsed_data) VALUES
  ('00000000-0000-4000-8000-0000000000c1', 'experian', '2026-10-01', 700, '{}', '{}'),
  ('00000000-0000-4000-8000-0000000000c1', 'equifax', '2026-10-01', 705, '{}', '{}'),
  ('00000000-0000-4000-8000-0000000000c2', 'experian', '2026-10-01', 640, '{}', '{}');

CREATE FUNCTION pg_temp.count_as(p_role TEXT, p_sql TEXT) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE v BIGINT;
BEGIN
  PERFORM set_config('request.jwt.claims', CASE p_role
    WHEN 'authenticated' THEN '{"sub": "00000000-0000-4000-8000-0000000000c1", "role": "authenticated"}'
    ELSE '{"role": "anon"}' END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  EXECUTE p_sql INTO v;
  RESET ROLE;
  RETURN v;
END;
$$;

CREATE FUNCTION pg_temp.as_role(p_role TEXT, p_sql TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', CASE p_role
    WHEN 'authenticated' THEN '{"sub": "00000000-0000-4000-8000-0000000000c1", "role": "authenticated"}'
    ELSE '{"role": "anon"}' END, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
  EXECUTE p_sql;
  RESET ROLE;
END;
$$;

-- ── Every view, including ones added later ──────────────────────────────────
SELECT is(
  (SELECT string_agg(c.relname, ', ' ORDER BY c.relname) FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v'
      AND coalesce((SELECT option_value FROM pg_options_to_table(c.reloptions)
                     WHERE option_name = 'security_invoker'), 'false') <> 'true'),
  NULL, 'every view in public runs with the caller''s rights (security_invoker)');
SELECT ok(NOT coalesce(bool_or(has_table_privilege('anon', c.oid, p)), false),
  'anon holds no privilege on any view or materialized view in public')
  FROM pg_class c, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS p
 WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm');
SELECT ok(NOT coalesce(bool_or(has_table_privilege('authenticated', c.oid, p)), false),
  'signed-in users write through no view')
  FROM pg_class c, unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) AS p
 WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v';
SELECT ok(NOT coalesce(bool_or(has_table_privilege('authenticated', c.oid, 'SELECT')), false),
  'no materialized view (which cannot apply RLS) is readable by signed-in users')
  FROM pg_class c
 WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'm';

-- ── What callers see through latest_credit_scores ───────────────────────────
SELECT throws_ok(
  $q$SELECT pg_temp.count_as('anon', 'SELECT count(*) FROM public.latest_credit_scores')$q$,
  '42501', NULL, 'anon cannot read credit scores through the view');
SELECT is(pg_temp.count_as('authenticated', 'SELECT count(*) FROM public.latest_credit_scores'),
  2::BIGINT, 'a signed-in user sees their own latest score per bureau');
SELECT is(pg_temp.count_as('authenticated',
  $q$SELECT count(*) FROM public.latest_credit_scores WHERE user_id <> '00000000-0000-4000-8000-0000000000c1'$q$),
  0::BIGINT, 'and nobody else''s');
SELECT throws_ok(
  $q$SELECT pg_temp.as_role('authenticated', 'UPDATE public.user_vitality_summary SET overall_score = 0')$q$,
  '42501', NULL, 'a signed-in user cannot write through user_vitality_summary');
SELECT is((SELECT count(*)::INT FROM public.latest_credit_scores
            WHERE user_id IN ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c2')), 3,
  'the server still reads every user''s rows');

SELECT * FROM finish();
ROLLBACK;
