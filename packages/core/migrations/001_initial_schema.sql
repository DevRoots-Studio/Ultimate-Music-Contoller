-- ============================================
-- Initial Database Schema for Multi-Bot Subscription System
-- Version: 1.0
-- Created: 2026-02-08
-- ============================================

-- ============================================
-- Table: migration_history (MUST BE FIRST)
-- Track which migrations have been run
-- ============================================
CREATE TABLE IF NOT EXISTS migration_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    migration_name TEXT UNIQUE NOT NULL,
    executed_at TEXT NOT NULL
);

-- ============================================
-- Table: subscriptions
-- Main subscription container for multiple bots
-- ============================================
CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,                    -- Format: sub_timestamp_ownerId
    owner_id TEXT NOT NULL,                 -- Discord user ID
    server_id TEXT NOT NULL,                -- Discord server/guild ID
    max_bots INTEGER NOT NULL DEFAULT 1,    -- Maximum bots allowed in this subscription
    start_date TEXT NOT NULL,               -- ISO timestamp
    end_date TEXT NOT NULL,                 -- ISO timestamp
    duration TEXT NOT NULL,                 -- Original duration string (e.g., "1y", "1mo")
    status TEXT NOT NULL DEFAULT 'active',  -- active, expired, suspended, pending
    
    -- Shared settings (apply to all bots)
    prefix TEXT DEFAULT '',                 -- Command prefix for all bots in subscription
    
    -- Timestamps
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    
    -- Indexes for performance
    CHECK (status IN ('active', 'expired', 'suspended', 'pending')),
    CHECK (max_bots > 0)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_owner ON subscriptions(owner_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_server ON subscriptions(server_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date);

-- ============================================
-- Table: subscription_admins
-- Users who have admin permissions for a subscription
-- ============================================
CREATE TABLE IF NOT EXISTS subscription_admins (
    subscription_id TEXT NOT NULL,
    user_id TEXT NOT NULL,                  -- Discord user ID of the admin
    added_at TEXT NOT NULL,                 -- When they were added
    added_by TEXT NOT NULL,                 -- Who added them (user ID)
    
    PRIMARY KEY (subscription_id, user_id),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subscription_admins_user ON subscription_admins(user_id);

-- ============================================
-- Table: bots
-- Individual music bots linked to subscriptions
-- ============================================
CREATE TABLE IF NOT EXISTS bots (
    bot_id TEXT PRIMARY KEY,                -- Discord bot client ID
    subscription_id TEXT NOT NULL,          -- FK to subscriptions
    token_id INTEGER,                       -- FK to tokens (can be null temporarily)
    
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bots_subscription ON bots(subscription_id);
CREATE INDEX IF NOT EXISTS idx_bots_token ON bots(token_id);

-- ============================================
-- Table: bot_profiles
-- Individual customization for each bot
-- ============================================
CREATE TABLE IF NOT EXISTS bot_profiles (
    bot_id TEXT PRIMARY KEY,
    
    -- Visual customization
    name TEXT DEFAULT 'DevRoots Music Bot',
    avatar_url TEXT,
    banner_url TEXT,
    
    -- Status customization
    status_text TEXT,                       -- Custom status text
    activity TEXT,                          -- Playing/Listening/Watching activity
    
    -- Channel configuration
    perm_channel_id TEXT,                   -- Permanent voice channel ID
    temp_channel_id TEXT,                   -- Temporary voice channel ID
    
    -- Control panel customization
    control_panel_image_url TEXT,           -- Custom control panel image
    
    -- Timestamps
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    
    FOREIGN KEY (bot_id) REFERENCES bots(bot_id) ON DELETE CASCADE
);

-- ============================================
-- Table: tokens
-- Bot token stock pool
-- ============================================
CREATE TABLE IF NOT EXISTS tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT UNIQUE NOT NULL,         -- Bot client ID (extracted from token)
    token TEXT NOT NULL,                    -- Bot token
    is_used INTEGER DEFAULT 0,              -- 0 = available, 1 = in use
    used_by_bot_id TEXT,                    -- Which bot is using this token
    
    -- Metadata
    added_at TEXT NOT NULL,
    added_by TEXT NOT NULL,                 -- User ID who added this token
    notes TEXT,                             -- Optional notes about this token
    
    -- Validation
    last_validated_at TEXT,                 -- Last time token was tested
    is_valid INTEGER DEFAULT 1,             -- 1 = valid, 0 = invalid/revoked
    
    CHECK (is_used IN (0, 1)),
    CHECK (is_valid IN (0, 1))
);


CREATE INDEX IF NOT EXISTS idx_tokens_is_used ON tokens(is_used);
CREATE INDEX IF NOT EXISTS idx_tokens_client_id ON tokens(client_id);
CREATE INDEX IF NOT EXISTS idx_tokens_used_by ON tokens(used_by_bot_id);

-- ============================================
-- Table: license_codes
-- Redeemable codes for subscriptions
-- ============================================
CREATE TABLE IF NOT EXISTS license_codes (
    code TEXT PRIMARY KEY,
    duration TEXT NOT NULL,                 -- e.g., "1y", "1mo", "1d"
    max_uses INTEGER NOT NULL DEFAULT 1,    -- How many times this code can be redeemed
    max_bots_per_use INTEGER NOT NULL DEFAULT 1,  -- How many bots each redemption allows
    used_count INTEGER DEFAULT 0,           -- How many times it's been used
    
    note TEXT,                              -- Optional note/description
    status TEXT NOT NULL DEFAULT 'active',  -- active, used, expired, disabled
    
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL,               -- User ID who created the code
    
    CHECK (status IN ('active', 'used', 'expired', 'disabled')),
    CHECK (max_uses > 0),
    CHECK (max_bots_per_use > 0),
    CHECK (used_count >= 0),
    CHECK (used_count <= max_uses)
);

CREATE INDEX IF NOT EXISTS idx_license_codes_status ON license_codes(status);
CREATE INDEX IF NOT EXISTS idx_license_codes_created_by ON license_codes(created_by);

-- ============================================
-- Table: license_usage
-- Audit trail of license code redemptions
-- ============================================
CREATE TABLE IF NOT EXISTS license_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    user_id TEXT NOT NULL,                  -- Who redeemed it
    subscription_id TEXT NOT NULL,          -- Which subscription it was applied to
    redeemed_at TEXT NOT NULL,
    
    FOREIGN KEY (code) REFERENCES license_codes(code),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id)
);

CREATE INDEX IF NOT EXISTS idx_license_usage_code ON license_usage(code);
CREATE INDEX IF NOT EXISTS idx_license_usage_user ON license_usage(user_id);
CREATE INDEX IF NOT EXISTS idx_license_usage_subscription ON license_usage(subscription_id);

-- ============================================
-- Table: config
-- System configuration key-value store
-- ============================================
CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- ============================================
-- Table: logs
-- Structured application logs
-- ============================================
CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    level TEXT NOT NULL,                    -- debug, info, warn, error
    component TEXT NOT NULL,                -- Component/module name
    message TEXT NOT NULL,
    data TEXT,                              -- JSON string for additional data
    
    CHECK (level IN ('debug', 'info', 'warn', 'error'))
);

CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp);
CREATE INDEX IF NOT EXISTS idx_logs_level ON logs(level);
CREATE INDEX IF NOT EXISTS idx_logs_component ON logs(component);

-- ============================================
-- Initial Data
-- ============================================

-- Insert default config values
INSERT OR IGNORE INTO config (key, value, updated_at) VALUES
    ('db_version', '1.0', datetime('now')),
    ('migration_version', '001', datetime('now')),
    ('system_initialized', 'true', datetime('now'));

-- Record this migration
INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('001_initial_schema', datetime('now'));

-- ============================================
-- End of Schema
-- ============================================

