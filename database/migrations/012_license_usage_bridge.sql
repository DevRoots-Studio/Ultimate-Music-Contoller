-- Migration: 012_license_usage_bridge
-- Description: Add actor/beneficiary identity columns for license redemption tracking

ALTER TABLE license_usage
  ADD COLUMN actor_user_id TEXT;

ALTER TABLE license_usage
  ADD COLUMN beneficiary_user_id TEXT;

ALTER TABLE license_usage
  ADD COLUMN operation TEXT DEFAULT 'legacy_redeem';

UPDATE license_usage
SET actor_user_id = COALESCE(actor_user_id, user_id),
    beneficiary_user_id = COALESCE(beneficiary_user_id, user_id),
    operation = COALESCE(operation, 'legacy_redeem');

CREATE INDEX IF NOT EXISTS idx_license_usage_actor_user
ON license_usage(actor_user_id);

CREATE INDEX IF NOT EXISTS idx_license_usage_beneficiary_user
ON license_usage(beneficiary_user_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_license_usage_code_beneficiary
ON license_usage(code, beneficiary_user_id)
WHERE beneficiary_user_id IS NOT NULL;

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('012_license_usage_bridge', datetime('now'));
