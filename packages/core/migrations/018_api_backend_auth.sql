-- Migration: 018_api_backend_auth
-- Description: Add API users, refresh tokens, service accounts, and request nonce storage

CREATE TABLE IF NOT EXISTS api_users (
    discord_user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    global_name TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'viewer')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_users_role
ON api_users(role);

CREATE INDEX IF NOT EXISTS idx_api_users_status
ON api_users(status);

CREATE TABLE IF NOT EXISTS api_refresh_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    user_agent TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES api_users(discord_user_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_refresh_tokens_user
ON api_refresh_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_api_refresh_tokens_expires_at
ON api_refresh_tokens(expires_at);

CREATE TABLE IF NOT EXISTS api_service_accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('owner', 'admin', 'viewer')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    permissions_json TEXT NOT NULL DEFAULT '[]',
    secret_ciphertext BLOB NOT NULL,
    secret_iv BLOB NOT NULL,
    secret_auth_tag BLOB NOT NULL,
    key_version INTEGER NOT NULL,
    secret_fingerprint TEXT NOT NULL UNIQUE,
    created_by_user_id TEXT,
    last_used_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (created_by_user_id) REFERENCES api_users(discord_user_id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_service_accounts_role
ON api_service_accounts(role);

CREATE INDEX IF NOT EXISTS idx_api_service_accounts_status
ON api_service_accounts(status);

CREATE TABLE IF NOT EXISTS api_request_nonces (
    nonce TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (client_id) REFERENCES api_service_accounts(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_request_nonces_client_id
ON api_request_nonces(client_id);

CREATE INDEX IF NOT EXISTS idx_api_request_nonces_expires_at
ON api_request_nonces(expires_at);

INSERT OR IGNORE INTO migration_history (migration_name, executed_at)
VALUES ('018_api_backend_auth', datetime('now'));
