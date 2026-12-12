-- Rollback for 20261212010000_credit_pull_consents.sql.
-- Drops the consent record table: export it first if any row must be kept.
DROP FUNCTION IF EXISTS public.consume_credit_pull_consent(uuid, text, text, integer);
DROP TABLE IF EXISTS public.credit_pull_consents;
DELETE FROM public.feature_flags
 WHERE key IN ('credit_bureau_pull', 'credit_bureau_submit', 'tax_doc_extraction', 'trading_live_orders');
