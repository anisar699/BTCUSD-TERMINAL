CREATE TABLE btc_owner_session (
  singleton INTEGER PRIMARY KEY NOT NULL CHECK(singleton=1),
  token_hash TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
