-- Migration: 011_token_encryption
-- Description: Add encrypted token storage fields and fingerprint-based lookup support

ALTER TABLE tokens
  ADD COLUMN encrypted_token TEXT;

ALTER TABLE tokens
  ADD COLUMN token_key_version TEXT;

ALTER TABLE tokens
  ADD COLUMN token_fingerprint TEXT;

ALTER TABLE tokens
  ADD COLUMN encrypted_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_fingerprint
ON tokens(token_fingerprint)
WHERE token_fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tokens_key_version
ON tokens(token_key_version);

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('011_token_encryption', datetime('now'));
