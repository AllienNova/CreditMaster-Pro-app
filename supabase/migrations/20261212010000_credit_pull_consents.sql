-- R-CR-01 (G-008, G-027, G-040): a bureau pull needs the consumer's written
-- instruction (FCRA 604(a)(2), 15 U.S.C. 1681b(a)(2)), one per pull, and the
-- permissible purpose follows the request type instead of a constant.
--
-- The server writes each row with the instruction text it showed the user;
-- clients can read their own rows and nothing else. consume_credit_pull_consent
-- marks one fresh row used and returns its purpose, so a row authorizes
-- exactly one pull. Rows are not deleted: the instruction is the record. They
-- go with the user through the auth.users cascade.
--
-- Rollback: supabase/rollbacks/20261212010000_credit_pull_consents.down.sql

CREATE TABLE IF NOT EXISTS public.credit_pull_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bureau text NOT NULL CHECK (bureau IN ('experian', 'equifax', 'transunion')),
  report_type text NOT NULL CHECK (report_type IN ('full', 'monitoring', 'score_only')),
  purpose text NOT NULL,
  instruction_version text NOT NULL CHECK (length(instruction_version) > 0),
  instruction_text text NOT NULL CHECK (length(instruction_text) > 0),
  granted_at timestamptz NOT NULL DEFAULT now(),
  user_agent text,
  used_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT credit_pull_consents_purpose_matches_type CHECK (
    (report_type = 'full' AND purpose = 'consumer_report_review')
    OR (report_type = 'monitoring' AND purpose = 'credit_monitoring')
    OR (report_type = 'score_only' AND purpose = 'credit_score_review')
  )
);

CREATE INDEX IF NOT EXISTS credit_pull_consents_open_idx
  ON public.credit_pull_consents (user_id, bureau, report_type, granted_at DESC)
  WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.credit_pull_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_pull_consents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.credit_pull_consents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.credit_pull_consents TO service_role;

DROP POLICY IF EXISTS credit_pull_consents_select_own ON public.credit_pull_consents;
CREATE POLICY credit_pull_consents_select_own ON public.credit_pull_consents
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.consume_credit_pull_consent(
  p_user_id uuid,
  p_bureau text,
  p_report_type text,
  p_max_age_seconds integer DEFAULT 900
)
RETURNS TABLE (consent_id uuid, purpose text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.credit_pull_consents AS c
     SET used_at = now()
   WHERE c.id = (
     SELECT o.id
       FROM public.credit_pull_consents AS o
      WHERE o.user_id = p_user_id
        AND o.bureau = p_bureau
        AND o.report_type = p_report_type
        AND o.used_at IS NULL
        AND o.revoked_at IS NULL
        AND o.granted_at > now() - make_interval(secs => p_max_age_seconds)
      ORDER BY o.granted_at DESC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
   )
  RETURNING c.id, c.purpose;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_credit_pull_consent(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_credit_pull_consent(uuid, text, text, integer) TO service_role;

-- Fail-closed flags from M1 (R-AG-00, R-TRD-02, R-CR-01). A missing row
-- already reads as off; the rows make the state visible and editable.
INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('credit_bureau_pull', false, 'R-CR-01: bureau report pulls (needs a written instruction per pull)'),
  ('credit_bureau_submit', false, 'R-CR-01: dispute submission to bureaus (Terms say Fynvita does not)'),
  ('tax_doc_extraction', false, 'R-AG-00: tax document extraction through a vendor model'),
  ('trading_live_orders', false, 'R-TRD-02: live orders on the user''s own broker account')
ON CONFLICT (key) DO NOTHING;
