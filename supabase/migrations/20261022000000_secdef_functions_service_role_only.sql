-- Client roles could execute every SECURITY DEFINER function in `public`.
--
-- FOUND BY PROBING POSTGREST with the anon key, which every browser holds:
--   POST /rest/v1/rpc/add_credits  {"p_user_id": <random uuid>, "p_amount": 1, ...}
--   -> HTTP 409, code 23503 (foreign key on user_credits)
-- The function RAN: only the made-up user id stopped it. With a real id it adds
-- credits, and every signed-in user knows their own: unlimited free credits, on
-- a product that sells them. The control, increment_referral_use, answered 401
-- 42501 permission denied. The catalog showed 15 non-trigger SECURITY DEFINER
-- functions executable by anon and authenticated: add_credits, deduct_credits,
-- set_bank_connection_token, get_bank_connection_token, redeem_backup_code_by_id,
-- user_has_verified_mfa, complete_onboarding, award_xp, update_user_streak,
-- check_badge_eligibility, increment_challenge_participants,
-- increment_rule_match_count, get_latest_vitality_score, calculate_vitality_trend,
-- cleanup_expired_webauthn_challenges. None checks auth.uid(); each takes the
-- user or row id from the caller. (The token getter also needs the server's
-- encryption key, so it could not leak a token, but the setter can overwrite one.)
--
-- WHY THE EARLIER FIX DID NOT HOLD. 20260501000000 revoked EXECUTE FROM PUBLIC.
-- That removes the PUBLIC grant only; grants made to anon and authenticated
-- directly survive it. delete_user_data_cascade was locked correctly because its
-- migration named the roles.
--
-- WHO NEEDS THEM. Every caller in the application uses the service-role key
-- (credit-service, plaid-service, api-guard, backup-codes-server, the onboarding
-- route, transaction rules, community challenges). Nothing in the web or mobile
-- client calls them, no RLS policy uses them, and no function a client may call
-- invokes them. service_role keeps EXECUTE.
--
-- Trigger functions are left alone: PostgREST cannot invoke them and calling one
-- directly raises an error.
--
-- A loop, as in 20260809000020, so no function can be missed. Supabase's
-- default privileges grant EXECUTE on every new function in `public` to anon
-- and authenticated, so each SECURITY DEFINER function added later arrives open:
-- its migration must revoke it the same way. audit:rls (CI, db-gates) fails on
-- any client-executable SECURITY DEFINER function and takes no exemption.
DO $$
DECLARE
  fn RECORD;
  n  INTEGER := 0;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace ns ON ns.oid = p.pronamespace
    WHERE ns.nspname = 'public'
      AND p.prosecdef
      AND p.prorettype <> 'pg_catalog.trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn.sig);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'SECURITY DEFINER functions restricted to service_role: %', n;
END
$$;
