-- Refresh tokens replace each other. A family is one sign-in: when a replaced token is used again it
-- was probably stolen, and the whole family ends.
ALTER TABLE api_refresh_tokens ADD COLUMN family_id TEXT;
UPDATE api_refresh_tokens SET family_id = id;
CREATE INDEX idx_api_refresh_tokens_family ON api_refresh_tokens(family_id);
