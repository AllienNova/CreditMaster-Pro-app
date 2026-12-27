-- The forward half of 20260921000000_credit_freeze_and_identity_theft.sql.
--
-- That migration was edited in place twice after it had been applied
-- (95636b4 and 4d6580a, 2026-09-21), which ADR-0001 forbids: a database that
-- applied an earlier version never re-runs it, so it never received the
-- edits. A database migrated between the two commits has no
-- record_freeze_status at all, and the freeze route calls it on every save.
-- That file is back to its first committed form, and everything the edits
-- added is here, so a database that applied any of its three versions ends in
-- the same state.
--
-- Two of the edits' changes need nothing here. The documents_type_check
-- vocabulary they rewrote is the same list in every version; the rewrite only
-- checked existing rows first. The REVOKE they added on
-- delete_user_data_cascade is already made by 20260401000000 and again by
-- 20261022000300.

-- A bureau receipt is a short reference, and an uncapped text column on a
-- user-writable row lets one caller store an arbitrary amount. The route
-- rejects anything longer with a 400. Added only where it is missing, and
-- refused with the count of offending rows rather than Postgres's generic
-- violation if a row already breaks it.
DO $$
DECLARE
  v_too_long bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.credit_freeze_status'::regclass
      AND conname = 'credit_freeze_status_confirmation_number_check'
  ) THEN
    SELECT count(*) INTO v_too_long
    FROM public.credit_freeze_status
    WHERE char_length(confirmation_number) > 64;

    IF v_too_long > 0 THEN
      RAISE EXCEPTION
        'credit_freeze_status has % confirmation number(s) over 64 characters; shorten them before re-running.',
        v_too_long;
    END IF;

    ALTER TABLE public.credit_freeze_status
      ADD CONSTRAINT credit_freeze_status_confirmation_number_check
      CHECK (confirmation_number IS NULL OR char_length(confirmation_number) <= 64);
  END IF;
END $$;

-- Record a self-reported freeze in ONE statement.
--
-- The route used to upsert the status and then insert the event as two
-- service-role calls. Two failure modes followed, and both corrupt a log the
-- ADR says a user can show a lender or a court:
--
--   - a re-submit of a state the user is already in (double-click, a re-PUT on
--     focus) appended a second `freeze` event for an action that happened once;
--   - the event insert could fail after the status upsert committed, so the
--     route returned 500 with the status already saved, and the retry appended
--     the event a second time.
--
-- A single function call is one transaction, and the event is written only when
-- the status actually changed. An event is a record of something that happened;
-- re-confirming a state is not an action.
CREATE OR REPLACE FUNCTION public.record_freeze_status(
  p_user_id uuid,
  p_bureau text,
  p_status text,
  p_confirmation text DEFAULT NULL
)
RETURNS TABLE (status_changed boolean, reported_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_previous text;
  v_now timestamptz := now();
BEGIN
  -- An advisory lock, NOT `FOR UPDATE` alone.
  --
  -- `SELECT ... FOR UPDATE` locks rows that exist. On the very first call for
  -- a (user, bureau) pair there is no row to lock, so two concurrent PUTs both
  -- read v_previous as NULL, both pass the IS DISTINCT FROM test below, and
  -- both append a `freeze` event for one action — in the append-only log
  -- ADR-0013 says a user can show a lender. A double-click before the first
  -- response lands is enough. Reproduced against the local database on
  -- 2026-09-21: without the lock below, one double-click wrote 2 events;
  -- with it, 1.
  --
  -- The advisory lock is held for the transaction and keyed on the same pair,
  -- so the read-then-decide below is serialised whether or not a row exists.
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text || ':' || p_bureau));

  SELECT s.status INTO v_previous
  FROM credit_freeze_status s
  WHERE s.user_id = p_user_id AND s.bureau = p_bureau
  FOR UPDATE;

  INSERT INTO credit_freeze_status AS t
    (user_id, bureau, status, confirmation_number, reported_at, updated_at)
  VALUES (p_user_id, p_bureau, p_status, p_confirmation, v_now, v_now)
  ON CONFLICT (user_id, bureau) DO UPDATE
    SET status = EXCLUDED.status,
        confirmation_number = EXCLUDED.confirmation_number,
        reported_at = EXCLUDED.reported_at,
        updated_at = EXCLUDED.updated_at;

  -- 'unknown' is the absence of a claim, not an action taken.
  IF p_status <> 'unknown' AND v_previous IS DISTINCT FROM p_status THEN
    INSERT INTO credit_freeze_events (user_id, bureau, action, occurred_at)
    VALUES (
      p_user_id,
      p_bureau,
      CASE WHEN p_status = 'frozen' THEN 'freeze' ELSE 'unfreeze' END,
      v_now
    );
    RETURN QUERY SELECT true, v_now;
  ELSE
    RETURN QUERY SELECT false, v_now;
  END IF;
END;
$function$;

-- Stated here rather than left to 20261022000000, which revoked EXECUTE from
-- every SECURITY DEFINER function that existed when it ran: on a database that
-- applied the first version of 20260921000000, this one did not exist yet.
-- Supabase's default privileges grant EXECUTE on every new function in public
-- to anon and authenticated, so the REVOKE is what keeps a signed-in user from
-- writing anyone's freeze log. They grant service_role too; the GRANT says so
-- rather than relying on it.
REVOKE ALL ON FUNCTION public.record_freeze_status(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_freeze_status(uuid, text, text, text)
  TO service_role;
