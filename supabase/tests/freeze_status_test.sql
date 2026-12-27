-- record_freeze_status as 20261023000000 leaves it, whichever version of
-- 20260921000000 a database applied: a freeze recorded once however often it
-- is re-submitted, an event only when the state changes, receipts capped at 64
-- characters, and nobody but the server able to call it. Until 2026-10-23 the
-- function existed only in in-place edits of 20260921000000 (ADR-0001), so a
-- database migrated before them had none, and nothing tested it here. Runs as
-- postgres in a transaction that rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(14);

SELECT has_function(
  'public', 'record_freeze_status', ARRAY['uuid', 'text', 'text', 'text'],
  'record_freeze_status exists'
);
SELECT is(
  (SELECT prosecdef FROM pg_proc
   WHERE oid = 'public.record_freeze_status(uuid,text,text,text)'::regprocedure),
  true,
  'it runs as its owner'
);
SELECT is(
  (SELECT proconfig FROM pg_proc
   WHERE oid = 'public.record_freeze_status(uuid,text,text,text)'::regprocedure),
  ARRAY['search_path=public'],
  'with its search_path fixed'
);
SELECT ok(
  NOT has_function_privilege(
    'authenticated', 'public.record_freeze_status(uuid,text,text,text)', 'EXECUTE'),
  'a signed-in user cannot call it'
);
SELECT ok(
  NOT has_function_privilege(
    'anon', 'public.record_freeze_status(uuid,text,text,text)', 'EXECUTE'),
  'nor can anyone signed out'
);
SELECT ok(
  has_function_privilege(
    'service_role', 'public.record_freeze_status(uuid,text,text,text)', 'EXECUTE'),
  'the server can'
);
-- Racing it takes two sessions. The lock that serialises them is checked for
-- here; the race itself was reproduced by hand when the lock was added.
SELECT ok(
  (SELECT prosrc LIKE '%pg_advisory_xact_lock(hashtext(p_user_id::text || '':'' || p_bureau))%'
   FROM pg_proc
   WHERE oid = 'public.record_freeze_status(uuid,text,text,text)'::regprocedure),
  'each (user, bureau) pair is serialised'
);

INSERT INTO auth.users (id) VALUES ('00000000-0000-4000-8000-0000000000b8');

SELECT is(
  (SELECT status_changed FROM public.record_freeze_status(
     '00000000-0000-4000-8000-0000000000b8', 'experian', 'frozen')),
  true,
  'a first freeze is an action'
);
SELECT is(
  (SELECT status_changed FROM public.record_freeze_status(
     '00000000-0000-4000-8000-0000000000b8', 'experian', 'frozen')),
  false,
  'freezing what is already frozen is not'
);
SELECT is(
  (SELECT status_changed FROM public.record_freeze_status(
     '00000000-0000-4000-8000-0000000000b8', 'experian', 'unfrozen')),
  true,
  'unfreezing is'
);
SELECT is(
  (SELECT status_changed FROM public.record_freeze_status(
     '00000000-0000-4000-8000-0000000000b8', 'equifax', 'unknown')),
  false,
  'saying nothing is known is not an action'
);
SELECT results_eq(
  $$SELECT bureau, action FROM public.credit_freeze_events
    WHERE user_id = '00000000-0000-4000-8000-0000000000b8'
    ORDER BY action$$,
  $$VALUES ('experian'::text, 'freeze'::text), ('experian', 'unfreeze')$$,
  'four calls, two events: one freeze and one unfreeze'
);
SELECT throws_ok(
  $$SELECT * FROM public.record_freeze_status(
      '00000000-0000-4000-8000-0000000000b8', 'transunion', 'frozen', repeat('x', 65))$$,
  '23514',
  NULL,
  'a receipt over 64 characters is refused'
);
SELECT lives_ok(
  $$SELECT * FROM public.record_freeze_status(
      '00000000-0000-4000-8000-0000000000b8', 'transunion', 'frozen', repeat('x', 64))$$,
  'a receipt of 64 characters is kept'
);

SELECT * FROM finish();
ROLLBACK;
