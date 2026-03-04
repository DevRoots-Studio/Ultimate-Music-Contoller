-- Migration: 006_token_status_and_subscription
-- Description: Add explicit status and subscription_id to tokens and backfill existing data

-- Add status column if it does not exist
ALTER TABLE tokens
  ADD COLUMN status TEXT DEFAULT 'available';

-- Add subscription_id column if it does not exist
ALTER TABLE tokens
  ADD COLUMN subscription_id TEXT;

-- Backfill status based on existing is_used / is_valid flags
UPDATE tokens
SET status = CASE
  WHEN is_valid = 0 THEN 'broken'
  WHEN is_used = 1 THEN 'assigned'
  ELSE 'available'
END
WHERE status IS NULL OR status = '';

-- Backfill subscription_id from bots table based on used_by_bot_id
UPDATE tokens
SET subscription_id = (
  SELECT subscription_id
  FROM bots
  WHERE bots.bot_id = tokens.used_by_bot_id
)
WHERE used_by_bot_id IS NOT NULL
  AND (subscription_id IS NULL OR subscription_id = '');

-- Create helpful indexes
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);
CREATE INDEX IF NOT EXISTS idx_tokens_subscription_id ON tokens(subscription_id);

-- Record migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('006_token_status_and_subscription', datetime('now'));

