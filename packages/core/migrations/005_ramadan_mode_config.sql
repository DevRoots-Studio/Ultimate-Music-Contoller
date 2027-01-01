-- Migration: 005_ramadan_mode_config
-- Description: Adds global config for Ramadan mode (restrict playback to Islamic content only)

-- Default: disabled. When enabled, all music bots will only allow Islamic content (Quran, nasheeds, lectures, etc.)
INSERT OR IGNORE INTO config (key, value, updated_at) VALUES
    ('ramadan_mode_enabled', 'false', datetime('now'));

-- Record migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('005_ramadan_mode_config', datetime('now'));
