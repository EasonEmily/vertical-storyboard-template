-- No Google access or refresh tokens are retained.
CREATE TABLE IF NOT EXISTS visitor_pending_logins (
  state_hash TEXT PRIMARY KEY, origin TEXT NOT NULL, return_path TEXT NOT NULL,
  verifier TEXT NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visitor_pending_expiry ON visitor_pending_logins(expires_ms);
CREATE TABLE IF NOT EXISTS visitor_sessions (
  cookie_hash TEXT PRIMARY KEY, origin TEXT NOT NULL, subject TEXT NOT NULL,
  email TEXT NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visitor_session_expiry ON visitor_sessions(expires_ms);
