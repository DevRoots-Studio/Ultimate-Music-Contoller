-- Migration: 014_tokens_relational_hardening
-- Description: Rebuild tokens table with enforced relations and normalized assignment state

PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

CREATE TABLE tokens_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT NOT NULL UNIQUE,
    token TEXT NOT NULL DEFAULT '[REDACTED]',
    encrypted_token TEXT,
    token_key_version TEXT,
    token_fingerprint TEXT,
    is_used INTEGER NOT NULL DEFAULT 0,
    used_by_bot_id TEXT,
    added_at TEXT NOT NULL,
    added_by TEXT NOT NULL,
    notes TEXT,
    last_validated_at TEXT,
    is_valid INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'available',
    subscription_id TEXT,
    encrypted_at TEXT,
    CHECK (is_used IN (0, 1)),
    CHECK (is_valid IN (0, 1)),
    CHECK (status IN ('available', 'assigned', 'broken', 'disabled')),
    CHECK (used_by_bot_id IS NOT NULL OR is_used = 0),
    CHECK (status != 'assigned' OR used_by_bot_id IS NOT NULL),
    FOREIGN KEY (used_by_bot_id) REFERENCES bots(bot_id) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO tokens_new (
    id,
    client_id,
    token,
    encrypted_token,
    token_key_version,
    token_fingerprint,
    is_used,
    used_by_bot_id,
    added_at,
    added_by,
    notes,
    last_validated_at,
    is_valid,
    status,
    subscription_id,
    encrypted_at
)
SELECT
    t.id,
    t.client_id,
    CASE
        WHEN t.token IS NULL OR TRIM(t.token) = '' THEN '[REDACTED]'
        ELSE t.token
    END,
    t.encrypted_token,
    t.token_key_version,
    t.token_fingerprint,
    CASE
        WHEN b.bot_id IS NOT NULL THEN 1
        ELSE 0
    END,
    CASE
        WHEN b.bot_id IS NOT NULL THEN t.used_by_bot_id
        ELSE NULL
    END,
    COALESCE(t.added_at, datetime('now')),
    COALESCE(NULLIF(t.added_by, ''), 'SYSTEM'),
    t.notes,
    t.last_validated_at,
    CASE
        WHEN t.is_valid = 0 THEN 0
        ELSE 1
    END,
    CASE
        WHEN t.is_valid = 0 THEN 'broken'
        WHEN LOWER(COALESCE(t.status, '')) = 'disabled' THEN 'disabled'
        WHEN b.bot_id IS NOT NULL THEN 'assigned'
        ELSE 'available'
    END,
    CASE
        WHEN b.bot_id IS NOT NULL THEN b.subscription_id
        ELSE NULL
    END,
    t.encrypted_at
FROM tokens t
LEFT JOIN bots b
  ON b.bot_id = t.used_by_bot_id;

DROP TABLE tokens;

ALTER TABLE tokens_new RENAME TO tokens;

CREATE INDEX IF NOT EXISTS idx_tokens_is_used ON tokens(is_used);
CREATE INDEX IF NOT EXISTS idx_tokens_client_id ON tokens(client_id);
CREATE INDEX IF NOT EXISTS idx_tokens_used_by ON tokens(used_by_bot_id);
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);
CREATE INDEX IF NOT EXISTS idx_tokens_subscription_id ON tokens(subscription_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_fingerprint
ON tokens(token_fingerprint)
WHERE token_fingerprint IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tokens_key_version
ON tokens(token_key_version);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_used_by_unique
ON tokens(used_by_bot_id)
WHERE used_by_bot_id IS NOT NULL;

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('014_tokens_relational_hardening', datetime('now'));

COMMIT;

PRAGMA foreign_keys = ON;
