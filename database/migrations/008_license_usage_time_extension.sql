-- Optional analytics: time extension in minutes per redemption
ALTER TABLE license_usage ADD COLUMN time_extension_minutes INTEGER;

-- Record migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('008_license_usage_time_extension', datetime('now'));
