-- Migration: 003_multi_guild_support
-- Description: Moves server_id from subscriptions to bots to support multi-guild subscriptions

-- 1. Add server_id column to bots table (nullable initially for migration)
ALTER TABLE bots ADD COLUMN server_id TEXT;

-- 2. Populate bots.server_id from subscriptions.server_id
UPDATE bots 
SET server_id = (
    SELECT server_id 
    FROM subscriptions 
    WHERE subscriptions.id = bots.subscription_id
);

-- 3. Make server_id in subscriptions nullable (optional reference guild)
-- SQLite doesn't support ALTER TABLE DROP NOT NULL, so we leave it as is but it can be changed if recreated.
-- However, we will just treat it as the "owner's home guild" or metadata.

-- 4. Record this migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('003_multi_guild_support', datetime('now'));
