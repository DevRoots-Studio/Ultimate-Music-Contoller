-- Migration: 007_subscription_freeze_and_cancel
-- Description: Add freeze & cancel metadata to subscriptions

ALTER TABLE subscriptions
  ADD COLUMN freeze_used INTEGER NOT NULL DEFAULT 0;

ALTER TABLE subscriptions
  ADD COLUMN freeze_started_at TEXT;

ALTER TABLE subscriptions
  ADD COLUMN cancelled_at TEXT;

-- Record migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('007_subscription_freeze_and_cancel', datetime('now'));

