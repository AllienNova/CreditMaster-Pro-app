-- Views no longer read past row-level security.
--
-- The nine views in public ran with their owner's rights (security_invoker
-- false), so they read their tables as postgres, past every RLS policy, and
-- Supabase's default privileges had granted anon and authenticated SELECT on
-- them, and writes on the eight plain ones. None filters by auth.uid().
-- Measured on a database built from these migrations, as anon (no sign-in,
-- only the public anon key): credit_reports returns no rows, the view
-- latest_credit_scores returns another user's score. The same held for every
-- user's portfolio, bills, accounts, goals, health and vitality scores,
-- insights and chat statistics. user_vitality_summary is auto-updatable, so
-- it also took writes.
--
-- No application code reads these views. With security_invoker each plain
-- view runs with the caller's rights, so the tables' own-row policies apply
-- through it: a signed-in user sees their rows, anon sees none. Anon loses
-- every privilege on them, and clients lose writes. chat_session_stats is a
-- materialized view, which stores its rows and cannot apply RLS, so clients
-- lose access to it entirely.
--
-- Supabase's default privileges grant the same on any view created later; a
-- view must be created WITH (security_invoker = true).
-- supabase/tests/views_respect_rls_test.sql checks every view in public.

ALTER VIEW public.account_summary SET (security_invoker = true);
ALTER VIEW public.active_goals_summary SET (security_invoker = true);
ALTER VIEW public.latest_credit_scores SET (security_invoker = true);
ALTER VIEW public.latest_health_scores SET (security_invoker = true);
ALTER VIEW public.monthly_bills_summary SET (security_invoker = true);
ALTER VIEW public.portfolio_summary SET (security_invoker = true);
ALTER VIEW public.unread_insights_count SET (security_invoker = true);
ALTER VIEW public.user_vitality_summary SET (security_invoker = true);

REVOKE ALL ON
  public.account_summary, public.active_goals_summary, public.latest_credit_scores,
  public.latest_health_scores, public.monthly_bills_summary, public.portfolio_summary,
  public.unread_insights_count, public.user_vitality_summary, public.chat_session_stats
FROM anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON
  public.account_summary, public.active_goals_summary, public.latest_credit_scores,
  public.latest_health_scores, public.monthly_bills_summary, public.portfolio_summary,
  public.unread_insights_count, public.user_vitality_summary
FROM authenticated;

REVOKE ALL ON public.chat_session_stats FROM authenticated;
