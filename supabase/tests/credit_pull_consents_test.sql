-- R-CR-01 (20261212010000_credit_pull_consents): one written instruction
-- authorizes one pull, its purpose follows the report type, and a signed-in
-- client can read its own rows but not write any. Rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(14);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-4000-8000-0000000000c1'),
  ('00000000-0000-4000-8000-0000000000c2');

SELECT has_table('public', 'credit_pull_consents', 'credit_pull_consents exists');
SELECT ok(NOT has_function_privilege('authenticated', 'public.consume_credit_pull_consent(uuid, text, text, integer)', 'EXECUTE'), 'authenticated cannot consume a consent');
SELECT ok(has_function_privilege('service_role', 'public.consume_credit_pull_consent(uuid, text, text, integer)', 'EXECUTE'), 'service_role can consume a consent');
SELECT ok(NOT has_table_privilege('authenticated', 'public.credit_pull_consents', 'INSERT'), 'authenticated cannot insert a consent');

-- The purpose is tied to the report type.
SELECT throws_ok(
  $$INSERT INTO public.credit_pull_consents (user_id, bureau, report_type, purpose, instruction_version, instruction_text)
    VALUES ('00000000-0000-4000-8000-0000000000c1', 'experian', 'full', 'credit_monitoring', 'v1', 'text')$$,
  '23514', NULL, 'a purpose that does not match the report type is refused'
);

INSERT INTO public.credit_pull_consents (user_id, bureau, report_type, purpose, instruction_version, instruction_text)
VALUES ('00000000-0000-4000-8000-0000000000c1', 'experian', 'full', 'consumer_report_review', 'v1', 'I instruct Fynvita to obtain my report.');

-- Nothing to consume for another bureau or another type.
SELECT is((SELECT count(*)::int FROM public.consume_credit_pull_consent('00000000-0000-4000-8000-0000000000c1', 'equifax', 'full')), 0, 'no consent for another bureau');
SELECT is((SELECT count(*)::int FROM public.consume_credit_pull_consent('00000000-0000-4000-8000-0000000000c1', 'experian', 'score_only')), 0, 'no consent for another report type');

-- One consent, one pull.
SELECT results_eq(
  $$SELECT purpose FROM public.consume_credit_pull_consent('00000000-0000-4000-8000-0000000000c1', 'experian', 'full')$$,
  $$VALUES ('consumer_report_review'::text)$$,
  'the consent is consumed and returns its purpose'
);
SELECT is((SELECT count(*)::int FROM public.consume_credit_pull_consent('00000000-0000-4000-8000-0000000000c1', 'experian', 'full')), 0, 'a used consent does not authorize a second pull');
SELECT ok((SELECT used_at IS NOT NULL FROM public.credit_pull_consents WHERE user_id = '00000000-0000-4000-8000-0000000000c1'), 'the row records when it was used');

-- A stale consent does not count.
INSERT INTO public.credit_pull_consents (user_id, bureau, report_type, purpose, instruction_version, instruction_text, granted_at)
VALUES ('00000000-0000-4000-8000-0000000000c1', 'transunion', 'monitoring', 'credit_monitoring', 'v1', 'text', now() - interval '1 hour');
SELECT is((SELECT count(*)::int FROM public.consume_credit_pull_consent('00000000-0000-4000-8000-0000000000c1', 'transunion', 'monitoring')), 0, 'a consent older than the window is refused');

-- A client sees its own rows only, and cannot mark one unused.
INSERT INTO public.credit_pull_consents (user_id, bureau, report_type, purpose, instruction_version, instruction_text)
VALUES ('00000000-0000-4000-8000-0000000000c2', 'equifax', 'score_only', 'credit_score_review', 'v1', 'text');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.credit_pull_consents), 2, 'the user sees only their own two rows');
SELECT throws_ok(
  $$UPDATE public.credit_pull_consents SET used_at = NULL$$,
  '42501', NULL, 'authenticated cannot update a consent'
);
RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM public.feature_flags WHERE key IN ('credit_bureau_pull', 'credit_bureau_submit') AND enabled = false),
  2, 'both bureau flags are seeded off'
);

SELECT * FROM finish();
ROLLBACK;
