-- An account's equity is unknown until it is set. The old default of 100000 was
-- stored whenever any other risk setting was saved, so drawdown and daily-loss
-- limits were measured against an account nobody owns.
--
-- Existing rows are left alone: a stored 100000 cannot be told apart from a
-- real one.
--
-- Rollback:
--   UPDATE user_risk_settings SET equity = 100000 WHERE equity IS NULL;
--   UPDATE user_risk_settings SET peak_equity = equity WHERE peak_equity IS NULL;
--   ALTER TABLE user_risk_settings
--     ALTER COLUMN equity SET DEFAULT 100000, ALTER COLUMN equity SET NOT NULL,
--     ALTER COLUMN peak_equity SET DEFAULT 100000, ALTER COLUMN peak_equity SET NOT NULL;
ALTER TABLE user_risk_settings
  ALTER COLUMN equity DROP DEFAULT,
  ALTER COLUMN equity DROP NOT NULL,
  ALTER COLUMN peak_equity DROP DEFAULT,
  ALTER COLUMN peak_equity DROP NOT NULL;
