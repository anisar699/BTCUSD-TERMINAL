CREATE TABLE signin_account (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  token_hash TEXT UNIQUE,
  expires_at INTEGER
);
CREATE TABLE signin_code (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_token TEXT
);
CREATE INDEX signin_code_expiry ON signin_code(expires_at);
CREATE TABLE signin_limit (
  scope TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX signin_limit_expiry ON signin_limit(expires_at);
