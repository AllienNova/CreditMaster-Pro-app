-- Off switches for the Gemini tools (/api/ai/gemini/*). They send what a user
-- types, uploads and says to Google and cost money per call, and neither their
-- price nor their data terms are decided. A missing row already reads as off;
-- the rows make the state visible and editable. ON CONFLICT keeps whatever an
-- environment already has.
--
-- Rollback: DELETE FROM public.feature_flags
--   WHERE key IN ('gemini_tools', 'gemini_evidence_vault');
--   (leave tax_doc_extraction: another migration may own it)

INSERT INTO public.feature_flags (key, enabled, description) VALUES
  ('gemini_tools', false, 'Gemini voice, research, podcast, simulator, visual and call tools'),
  ('gemini_evidence_vault', false, 'Gemini evidence vault: needs durable storage first, items are held in server memory'),
  ('tax_doc_extraction', false, 'R-AG-00: tax document extraction through a vendor model')
ON CONFLICT (key) DO NOTHING;
