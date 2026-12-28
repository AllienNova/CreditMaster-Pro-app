-- The marketplace schema seeded eight invented companies "for testing", with
-- invented ratings, review counts, BBB grades and a verified badge, and people
-- were shown them as real. Products, tradelines and reviews of them go too
-- (ON DELETE CASCADE).
--
-- Matched on name AND the reserved .example.com address, so a real company that
-- shares a name is left alone.
--
-- Before running on shared data, list any reviews that would be removed:
--   SELECT r.* FROM marketplace_reviews r
--   LEFT JOIN marketplace_products p ON p.id = r.product_id
--   JOIN marketplace_providers m ON m.id = COALESCE(r.provider_id, p.provider_id)
--   WHERE m.website LIKE 'https://%.example.com';
--
-- Rollback: re-run the SEED DATA section of
-- 20251218000000_marketplace_schema.sql. It does not bring reviews back.
DELETE FROM marketplace_providers
WHERE website LIKE 'https://%.example.com'
  AND name IN (
    'TradelinePro', 'CreditBoost Services', 'ScoreMax Tradelines',
    'CreditRepair Pro', 'DisputeGenius', 'CreditWatch 360',
    'Credit Academy', 'Consumer Law Group'
  );
