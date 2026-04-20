ALTER TABLE license_codes
ADD COLUMN expires_at TEXT;

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('017_license_expires_at', datetime('now'));
