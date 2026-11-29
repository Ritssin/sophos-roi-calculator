-- Audit log for the ROI calculator email gate.
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),  -- UTC ISO-8601
  email      TEXT,                 -- normalised (lower-case) address as typed
  outcome    TEXT    NOT NULL,     -- allowed | denied | view | logout | admin_view | admin_denied
  ip         TEXT,                 -- CF-Connecting-IP
  country    TEXT,                 -- request.cf.country
  city       TEXT,                 -- request.cf.city
  user_agent TEXT,
  path       TEXT,
  detail     TEXT,                 -- e.g. reason a sign-in was denied
  is_test    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_audit_ts      ON audit_log (ts);
CREATE INDEX IF NOT EXISTS idx_audit_email   ON audit_log (email);
CREATE INDEX IF NOT EXISTS idx_audit_outcome ON audit_log (outcome);
