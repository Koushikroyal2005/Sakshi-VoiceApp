CREATE TABLE IF NOT EXISTS employment_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  json TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS employment_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS employment_sessions (
  hash TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS employment_sessions_actor ON employment_sessions(actor);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS employment_rate_limit (
  key TEXT PRIMARY KEY,
  until_at INTEGER NOT NULL,
  count INTEGER NOT NULL
);
