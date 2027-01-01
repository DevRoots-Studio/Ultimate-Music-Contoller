-- Discord only tells a bot the name of its server while it is online. Saved, the name also shows
-- for subscriptions whose bots are off.
ALTER TABLE subscriptions ADD COLUMN guild_name TEXT;
