-- Migration: 010_subscription_status_cancelled
-- Description: Allow 'cancelled' in subscriptions.status (recreate CHECK constraint)

PRAGMA foreign_keys = OFF;

CREATE TABLE subscriptions_new (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    server_id TEXT NOT NULL,
    max_bots INTEGER NOT NULL DEFAULT 1,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    duration TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    prefix TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    freeze_used INTEGER NOT NULL DEFAULT 0,
    freeze_started_at TEXT,
    cancelled_at TEXT,
    CHECK (status IN ('active', 'expired', 'suspended', 'pending', 'cancelled')),
    CHECK (max_bots > 0)
);

INSERT INTO subscriptions_new SELECT * FROM subscriptions;
DROP TABLE subscriptions;
ALTER TABLE subscriptions_new RENAME TO subscriptions;

CREATE INDEX IF NOT EXISTS idx_subscriptions_owner ON subscriptions(owner_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_server ON subscriptions(server_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date);

PRAGMA foreign_keys = ON;

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('010_subscription_status_cancelled', datetime('now'));
