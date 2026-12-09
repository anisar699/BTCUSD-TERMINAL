CREATE TABLE account_device (
  user_id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL,
  bound_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
