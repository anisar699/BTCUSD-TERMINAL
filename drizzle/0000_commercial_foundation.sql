CREATE TABLE account_access (
  user_id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  trial_started_at INTEGER,
  trial_expires_at INTEGER,
  manual_until INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1))
);
--> statement-breakpoint
CREATE TABLE support_ticket (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed'))
);
--> statement-breakpoint
CREATE INDEX support_ticket_owner ON support_ticket(user_id, created_at);
--> statement-breakpoint
CREATE TABLE owner_event (
  id TEXT PRIMARY KEY NOT NULL,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  object_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
