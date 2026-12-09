CREATE TABLE btc_access_key (
  user_id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  access_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)),
  token_hash TEXT UNIQUE,
  session_ends INTEGER
);
CREATE INDEX btc_access_key_created ON btc_access_key(created_at);
