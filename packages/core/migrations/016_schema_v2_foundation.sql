-- Migration: 016_schema_v2_foundation
-- Description: Create side-by-side v2 relational schema for cutover preparation

CREATE TABLE IF NOT EXISTS system_settings_v2 (
    key TEXT PRIMARY KEY,
    value_text TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions_v2 (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    home_guild_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'frozen', 'cancelled', 'expired', 'pending')),
    max_bots INTEGER NOT NULL CHECK (max_bots > 0),
    prefix TEXT NOT NULL DEFAULT '',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    freeze_used INTEGER NOT NULL DEFAULT 0 CHECK (freeze_used IN (0, 1)),
    freeze_started_at TEXT,
    cancelled_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_v2_owner
ON subscriptions_v2(owner_user_id);

CREATE INDEX IF NOT EXISTS idx_subscriptions_v2_status
ON subscriptions_v2(status);

CREATE INDEX IF NOT EXISTS idx_subscriptions_v2_ends_at
ON subscriptions_v2(ends_at);

CREATE INDEX IF NOT EXISTS idx_subscriptions_v2_home_guild
ON subscriptions_v2(home_guild_id);

CREATE TABLE IF NOT EXISTS subscription_admins_v2 (
    subscription_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    added_by_user_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (subscription_id, user_id),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions_v2(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subscription_admins_v2_user
ON subscription_admins_v2(user_id);

CREATE TABLE IF NOT EXISTS tokens_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id TEXT NOT NULL UNIQUE,
    secret_ciphertext BLOB NOT NULL,
    secret_iv BLOB NOT NULL,
    secret_auth_tag BLOB NOT NULL,
    key_version INTEGER NOT NULL,
    secret_fingerprint TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK (state IN ('available', 'assigned', 'broken', 'disabled', 'revoked', 'rotating')),
    added_by_user_id TEXT NOT NULL,
    added_at TEXT NOT NULL,
    last_validated_at TEXT,
    last_validation_error TEXT,
    notes TEXT,
    rotated_from_token_id INTEGER,
    disabled_at TEXT,
    revoked_at TEXT,
    FOREIGN KEY (rotated_from_token_id) REFERENCES tokens_v2(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tokens_v2_state
ON tokens_v2(state);

CREATE INDEX IF NOT EXISTS idx_tokens_v2_last_validated_at
ON tokens_v2(last_validated_at);

CREATE TABLE IF NOT EXISTS bots_v2 (
    id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL,
    token_id INTEGER NOT NULL UNIQUE,
    discord_client_id TEXT NOT NULL UNIQUE,
    slot_index INTEGER NOT NULL,
    desired_state TEXT NOT NULL DEFAULT 'running' CHECK (desired_state IN ('running', 'stopped', 'retired')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (subscription_id, slot_index),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions_v2(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens_v2(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_bots_v2_subscription
ON bots_v2(subscription_id);

CREATE INDEX IF NOT EXISTS idx_bots_v2_desired_state
ON bots_v2(desired_state);

CREATE INDEX IF NOT EXISTS idx_bots_v2_discord_client_id
ON bots_v2(discord_client_id);

CREATE TABLE IF NOT EXISTS bot_profiles_v2 (
    bot_id TEXT PRIMARY KEY,
    display_name TEXT,
    avatar_url TEXT,
    banner_url TEXT,
    status_text TEXT,
    activity_type TEXT CHECK (activity_type IN ('PLAYING', 'LISTENING', 'WATCHING', 'COMPETING', 'CUSTOM')),
    activity_text TEXT,
    permanent_voice_channel_id TEXT,
    control_panel_image_url TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (bot_id) REFERENCES bots_v2(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS license_codes_v2 (
    code TEXT PRIMARY KEY,
    duration_spec TEXT NOT NULL,
    max_uses INTEGER NOT NULL CHECK (max_uses > 0),
    max_bots_per_use INTEGER NOT NULL CHECK (max_bots_per_use > 0),
    used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0 AND used_count <= max_uses),
    status TEXT NOT NULL CHECK (status IN ('active', 'disabled', 'exhausted', 'revoked')),
    note TEXT,
    created_by_user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_license_codes_v2_status
ON license_codes_v2(status);

CREATE INDEX IF NOT EXISTS idx_license_codes_v2_created_by
ON license_codes_v2(created_by_user_id);

CREATE INDEX IF NOT EXISTS idx_license_codes_v2_expires_at
ON license_codes_v2(expires_at);

CREATE TABLE IF NOT EXISTS license_usage_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    redeemed_by_user_id TEXT NOT NULL,
    beneficiary_user_id TEXT NOT NULL,
    subscription_id TEXT,
    operation TEXT NOT NULL CHECK (operation IN ('create_subscription', 'extend_subscription', 'restore_subscription', 'scale_subscription')),
    duration_spec TEXT NOT NULL,
    previous_ends_at TEXT,
    new_ends_at TEXT,
    previous_max_bots INTEGER,
    new_max_bots INTEGER,
    created_at TEXT NOT NULL,
    UNIQUE (code, beneficiary_user_id),
    FOREIGN KEY (code) REFERENCES license_codes_v2(code)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions_v2(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_license_usage_v2_subscription
ON license_usage_v2(subscription_id);

CREATE INDEX IF NOT EXISTS idx_license_usage_v2_beneficiary
ON license_usage_v2(beneficiary_user_id);

CREATE INDEX IF NOT EXISTS idx_license_usage_v2_created_at
ON license_usage_v2(created_at);

CREATE TABLE IF NOT EXISTS audit_logs_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id TEXT,
    actor_role TEXT CHECK (actor_role IN ('system_owner', 'subscription_owner', 'subscription_admin', 'system')),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('subscription', 'bot', 'token', 'license', 'profile', 'notification', 'system')),
    target_id TEXT,
    subscription_id TEXT,
    bot_id TEXT,
    token_id INTEGER,
    license_code TEXT,
    status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    summary TEXT NOT NULL,
    details_json TEXT,
    request_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions_v2(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (bot_id) REFERENCES bots_v2(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (token_id) REFERENCES tokens_v2(id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (license_code) REFERENCES license_codes_v2(code)
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_created_at
ON audit_logs_v2(created_at);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_actor
ON audit_logs_v2(actor_user_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_target_type
ON audit_logs_v2(target_type);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_subscription
ON audit_logs_v2(subscription_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_bot
ON audit_logs_v2(bot_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_v2_status
ON audit_logs_v2(status);

CREATE TABLE IF NOT EXISTS notifications_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed', 'read')),
    subscription_id TEXT,
    bot_id TEXT,
    payload_json TEXT NOT NULL,
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    sent_at TEXT,
    read_at TEXT,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions_v2(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (bot_id) REFERENCES bots_v2(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_v2_user
ON notifications_v2(user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_v2_status
ON notifications_v2(status);

CREATE INDEX IF NOT EXISTS idx_notifications_v2_created_at
ON notifications_v2(created_at);

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('016_schema_v2_foundation', datetime('now'));
