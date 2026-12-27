-- Clients write no table in public. Every write goes through the server: API
-- routes with the service role, or SECURITY DEFINER functions.
--
-- Supabase's default privileges grant anon and authenticated every privilege
-- on each new table in public, and 135 tables also carried policies letting a
-- signed-in user insert, update or delete their own rows. RLS limits rows, not
-- columns, and the platform trusts much of what those rows say. As a signed-in
-- user, on a database built from these migrations: switch their own trading
-- account to autonomous, credit themselves XP, store a tax document of their
-- own making marked verified (supabase/tests/client_writes_test.sql, which
-- fails on each before this migration). The review-1792706547 triage found
-- the same for risk settings, orders, positions, badges and the bureau-sourced
-- credit tables. 20261022000250, 0260 and 0270 closed subscriptions, profiles
-- and the views; this closes the class.
--
-- No client needs a write grant. Mobile reaches the database only through
-- supabase.auth and the API, no web client component queries a table, and the
-- one server path that wrote as the user (the tax document upload) writes with
-- the service role from the same commit. The policies stay: without the grant
-- their write clauses allow nothing, and FOR ALL policies also carry the reads
-- clients use.
--
-- Excepted, until the owner decides on passkey login: webauthn_challenges and
-- webauthn_credentials, which the WebAuthn routes write with the anon client.
-- client_writes_test.sql fails on any other client-writable table, so a table
-- created later must revoke the default grants, or be added to that list on
-- purpose.

DO $$
DECLARE
  v_table regclass;
BEGIN
  FOR v_table IN
    SELECT c.oid::regclass
      FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace
       AND c.relkind IN ('r', 'p')
       AND c.relname NOT IN ('webauthn_challenges', 'webauthn_credentials')
  LOOP
    EXECUTE format(
      'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON %s FROM anon, authenticated',
      v_table);
  END LOOP;
END;
$$;
