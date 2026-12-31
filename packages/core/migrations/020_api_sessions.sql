-- The dashboard keeps a sign-in in a cookie that scripts can't read. Only the hash of it is stored
-- here, and deleting a row signs that browser out at once. This replaces refresh tokens.
DROP TABLE api_refresh_tokens;

CREATE TABLE api_sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES api_users(discord_user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    last_used_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE INDEX idx_api_sessions_user ON api_sessions(user_id);

-- Programs had a role and a list of 14 permissions. Now they have a list of areas.
UPDATE api_service_accounts SET permissions_json = CASE role
    WHEN 'owner' THEN '["read","subscriptions","bots","tokens","licenses","system"]'
    WHEN 'admin' THEN '["read","subscriptions","bots","tokens","licenses"]'
    ELSE '["read"]'
END;
