-- Migration: 015_bot_profiles_update_cascade
-- Description: Rebuild bot_profiles with ON UPDATE CASCADE to keep bot identity changes relationally safe

PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

CREATE TABLE bot_profiles_new (
    bot_id TEXT PRIMARY KEY,
    name TEXT DEFAULT 'DevRoots Music Bot',
    avatar_url TEXT,
    banner_url TEXT,
    status_text TEXT,
    activity TEXT,
    perm_channel_id TEXT,
    temp_channel_id TEXT,
    control_panel_image_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO bot_profiles_new (
    bot_id,
    name,
    avatar_url,
    banner_url,
    status_text,
    activity,
    perm_channel_id,
    temp_channel_id,
    control_panel_image_url,
    created_at,
    updated_at
)
SELECT
    bot_id,
    name,
    avatar_url,
    banner_url,
    status_text,
    activity,
    perm_channel_id,
    temp_channel_id,
    control_panel_image_url,
    created_at,
    updated_at
FROM bot_profiles;

DROP TABLE bot_profiles;

ALTER TABLE bot_profiles_new RENAME TO bot_profiles;

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('015_bot_profiles_update_cascade', datetime('now'));

COMMIT;

PRAGMA foreign_keys = ON;
