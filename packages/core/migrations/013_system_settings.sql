CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value_text TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO system_settings (key, value_text, updated_at)
SELECT 'feature.ramadan_mode_enabled', value, updated_at
FROM config
WHERE key = 'ramadan_mode_enabled';

INSERT OR IGNORE INTO system_settings (key, value_text, updated_at)
SELECT 'interaction_logger.settings', value, updated_at
FROM config
WHERE key = 'interactionsLogger';

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('013_system_settings', datetime('now'));
