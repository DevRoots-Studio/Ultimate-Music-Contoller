-- Migration: 004_audit_and_log_channels
-- Description: Adds audit logging and configurable notification channels

-- Table: audit_logs
-- Centralized store for all system actions
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    category TEXT NOT NULL,                -- tokens, low, high, uses, redeems, code_generates, start_working, profiles
    user_id TEXT,                          -- Actor ID
    guild_id TEXT,                         -- Guild ID (if applicable)
    bot_id TEXT,                           -- Bot ID (if applicable)
    action TEXT NOT NULL,                  -- Human readable action (e.g., "Redeemed License", "Started Bot")
    details TEXT,                          -- Additional JSON details
    status TEXT DEFAULT 'success',         -- success, failed
    
    CHECK (category IN ('tokens', 'low', 'high', 'uses', 'redeems', 'code_generates', 'start_working', 'profiles'))
);

-- Table: log_channel_settings
-- Maps log categories to Discord channel IDs
CREATE TABLE IF NOT EXISTS log_channel_settings (
    category TEXT PRIMARY KEY,             -- tokens, low, high, etc.
    channel_id TEXT NOT NULL,
    is_enabled INTEGER DEFAULT 1,
    
    CHECK (is_enabled IN (0, 1))
);

-- Insert default categories for easier discovery
INSERT OR IGNORE INTO log_channel_settings (category, channel_id, is_enabled) VALUES
    ('tokens', 'none', 0),
    ('low', 'none', 0),
    ('high', 'none', 0),
    ('uses', 'none', 0),
    ('redeems', 'none', 0),
    ('code_generates', 'none', 0),
    ('start_working', 'none', 0),
    ('profiles', 'none', 0);

-- Record migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('004_audit_and_log_channels', datetime('now'));
