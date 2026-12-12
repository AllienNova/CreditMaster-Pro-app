-- What audit_logs accepts, and what an erasure leaves in it. ip_address is
-- inet and user_id references profiles(id) ON DELETE SET NULL; the app's
-- writers depend on both (src/lib/audit/client-inet.ts stores an address or
-- none; writeErasureOutcome in src/app/api/privacy/_lib/audit.ts names an
-- erased subject only in details.deleted_user_id, as the cascade does). Until
-- 2026-10-23 a raw header ("unknown", a proxy chain) or a post-erasure row
-- naming the subject failed the insert and the audit row was lost; the unit
-- tests, which mock the insert, could not see it. Runs as postgres in a
-- transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(9);

SELECT lives_ok(
  $$INSERT INTO public.audit_logs (action, resource_type, ip_address) VALUES ('probe', 'probe', '203.0.113.7')$$,
  'an address is stored');
SELECT lives_ok(
  $$INSERT INTO public.audit_logs (action, resource_type, ip_address) VALUES ('probe', 'probe', NULL)$$,
  'no address is stored');
SELECT throws_ok(
  $$INSERT INTO public.audit_logs (action, resource_type, ip_address) VALUES ('probe', 'probe', 'unknown')$$,
  '22P02', NULL, 'the "unknown" fallback fails the whole row');
SELECT throws_ok(
  $$INSERT INTO public.audit_logs (action, resource_type, ip_address) VALUES ('probe', 'probe', '203.0.113.7, 10.0.0.1')$$,
  '22P02', NULL, 'a raw proxy chain fails the whole row');

-- A subject who asks to be erased: the request row is written while the
-- profile exists, then the real cascade runs.
INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000f1');
INSERT INTO public.audit_logs (user_id, action, resource_type, details, ip_address, user_agent)
VALUES ('00000000-0000-4000-8000-0000000000f1', 'gdpr_erasure_api_requested', 'user_account',
        '{"reason": "audit_rows_test"}', '203.0.113.7', 'test-agent');
SELECT public.delete_user_data_cascade('00000000-0000-4000-8000-0000000000f1', 'audit_rows_test');

SELECT is(
  (SELECT row(user_id, ip_address, user_agent)::text FROM public.audit_logs
    WHERE action = 'gdpr_erasure_api_requested' AND details->>'reason' = 'audit_rows_test'),
  row(NULL::uuid, NULL::inet, NULL::text)::text,
  'the cascade keeps the request row but clears its subject, address and browser');
SELECT is(
  (SELECT count(*)::int FROM public.audit_logs
    WHERE action = 'gdpr_erasure_completed'
      AND user_id IS NULL
      AND details->>'deleted_user_id' = '00000000-0000-4000-8000-0000000000f1'),
  1,
  'the cascade names its subject only in details.deleted_user_id');
SELECT throws_ok(
  $$INSERT INTO public.audit_logs (user_id, action, resource_type)
    VALUES ('00000000-0000-4000-8000-0000000000f1', 'gdpr_erasure_api_completed', 'user_account')$$,
  '23503', NULL, 'after the erasure, a row naming the subject in user_id is refused');
SELECT lives_ok(
  $$INSERT INTO public.audit_logs (user_id, action, resource_type, details, ip_address, user_agent)
    VALUES (NULL, 'gdpr_erasure_api_completed', 'user_account',
            jsonb_build_object('deleted_user_id', '00000000-0000-4000-8000-0000000000f1'), NULL, NULL)$$,
  'the outcome row the route writes after the erasure is stored');
SELECT is(
  (SELECT count(*)::int FROM public.audit_logs
    WHERE action = 'gdpr_erasure_api_completed'
      AND details->>'deleted_user_id' = '00000000-0000-4000-8000-0000000000f1'),
  1,
  'and it still says whose erasure it was');

SELECT * FROM finish();
ROLLBACK;
