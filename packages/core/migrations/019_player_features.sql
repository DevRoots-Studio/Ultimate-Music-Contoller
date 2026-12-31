-- What the music bots remember: settings per server, favourites, play history and unfinished queues.

CREATE TABLE player_settings (
    bot_id TEXT NOT NULL,                   -- Discord client ID
    guild_id TEXT NOT NULL,
    volume INTEGER NOT NULL DEFAULT 80 CHECK (volume BETWEEN 0 AND 150),
    autoplay INTEGER NOT NULL DEFAULT 0 CHECK (autoplay IN (0, 1)),
    announce INTEGER NOT NULL DEFAULT 1 CHECK (announce IN (0, 1)),
    dj_role_id TEXT,
    locale TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (bot_id, guild_id)
) WITHOUT ROWID;

-- One list per person, shared by every bot in the fleet.
CREATE TABLE favorites (
    user_id TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    duration INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    PRIMARY KEY (user_id, url)
) WITHOUT ROWID;

CREATE TABLE play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bot_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    user_id TEXT,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    duration INTEGER NOT NULL DEFAULT 0,
    played_at TEXT NOT NULL
);
CREATE INDEX idx_play_history_guild ON play_history(guild_id, played_at);
CREATE INDEX idx_play_history_played_at ON play_history(played_at);

-- A queue that was playing when its bot stopped, so that it continues after a restart.
CREATE TABLE player_sessions (
    bot_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    voice_channel_id TEXT NOT NULL,
    text_channel_id TEXT,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (bot_id, guild_id)
) WITHOUT ROWID;

-- Each expiry warning goes out once per end date.
CREATE TABLE subscription_warnings (
    subscription_id TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    days_left INTEGER NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (subscription_id, ends_at, days_left),
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE ON UPDATE CASCADE
) WITHOUT ROWID;

-- Deleting a subscription used to need its licence history deleted first. Now the history stays,
-- so a used code stays used.
CREATE TABLE license_usage_new (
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
    FOREIGN KEY (code) REFERENCES license_codes(code) ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO license_usage_new
SELECT id, code, redeemed_by_user_id, beneficiary_user_id, subscription_id, operation, duration_spec,
       previous_ends_at, new_ends_at, previous_max_bots, new_max_bots, created_at
FROM license_usage;
DROP TABLE license_usage;
ALTER TABLE license_usage_new RENAME TO license_usage;
CREATE INDEX license_usage_by_subscription ON license_usage(subscription_id);
CREATE INDEX license_usage_by_beneficiary ON license_usage(beneficiary_user_id);
CREATE INDEX license_usage_by_date ON license_usage(created_at);

-- The category used to be stored as the start of the summary text.
ALTER TABLE audit_logs ADD COLUMN category TEXT;
UPDATE audit_logs
SET category = substr(summary, 1, instr(summary, ': ') - 1)
WHERE instr(summary, ': ') > 1 AND instr(substr(summary, 1, instr(summary, ': ') - 1), ' ') = 0;
CREATE INDEX audit_logs_by_category ON audit_logs(category, created_at);
