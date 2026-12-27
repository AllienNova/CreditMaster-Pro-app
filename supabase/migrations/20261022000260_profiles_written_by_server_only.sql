-- profiles: signed-in users can no longer write their own row through the
-- Data API. Every write is the server's.
--
-- Measured on a database built from these migrations, as `authenticated` with
-- the user's own JWT (as PostgREST runs it): UPDATE profiles SET role =
-- 'super_admin', SET subscription_tier = 'family-plus' and SET
-- stripe_customer_id = another customer's id all succeeded. resolve-role.ts
-- reads profiles.role, so any signed-in user could make themselves super_admin
-- (the FND-005 class, one layer below user_metadata). Supabase's default
-- privileges grant anon and authenticated every privilege on new tables in
-- public, and the policy "Users can update own profile" limited the rows, not
-- the columns.
--
-- No client needs to write this table. Web and mobile edit a profile through
-- /api/profile (service role, a field allowlist); onboarding through
-- complete_onboarding; the plan through apply_subscription_sync; the email
-- through sync_user_email_to_profile; the row itself is created by
-- handle_new_user when the auth user is. The three client INSERTs that
-- remained (the OAuth callback twice, AuthService.signUp) duplicated that
-- trigger and are removed with this migration. Code comments already said
-- `authenticated` gets 42501 on profiles (api/profile/route.ts,
-- api/onboarding/complete/route.ts, mobile-app/scripts/audit-client-tables.mjs);
-- this makes it so on every database these migrations build.
--
-- Reading the own row (policy "Users can view own profile") is unchanged.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM anon, authenticated;

-- With the privileges gone these policies allow nothing; dropped so that a
-- later GRANT cannot quietly bring back writes to every column.
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

-- handle_new_user is now the only way a profile comes into being, so it takes
-- the name from what sign-up actually sends: the web form and the mobile app
-- send `name`, some OAuth providers send `full_name`. It read `full_name`
-- only, and every email sign-up got an empty name.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, created_at, updated_at)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
      NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''),
      ''
    ),
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
