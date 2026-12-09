CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('candidate', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS users_admin_order ON users(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at >= created_at)
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_version TEXT NOT NULL,
  strict INTEGER NOT NULL CHECK (strict IN (0, 1)),
  deadline INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'submitted', 'expired', 'revoked')),
  state_json TEXT NOT NULL CHECK (json_valid(state_json)),
  config_json TEXT NOT NULL CHECK (json_valid(config_json)),
  questions_json TEXT NOT NULL CHECK (json_valid(questions_json)),
  score_json TEXT CHECK (json_valid(score_json)),
  completed_at INTEGER,
  CHECK ((status = 'active' AND score_json IS NULL AND completed_at IS NULL)
    OR (status <> 'active' AND score_json IS NOT NULL AND completed_at IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS attempts_one_active ON attempts(user_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS attempts_user_history ON attempts(user_id, completed_at DESC, id) WHERE completed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS attempts_metrics_deadline ON attempts(deadline) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS attempts_metrics_completed ON attempts(completed_at) WHERE completed_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS legacy_results (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  summary_json TEXT NOT NULL CHECK (json_valid(summary_json)),
  PRIMARY KEY (user_id, id)
) STRICT;
CREATE INDEX IF NOT EXISTS legacy_results_history ON legacy_results(user_id, completed_at DESC, id);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied')),
  trace_id TEXT,
  detail_json TEXT CHECK (detail_json IS NULL OR json_valid(detail_json))
) STRICT;
CREATE INDEX IF NOT EXISTS audit_metrics_time ON audit_log(at);
CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
  BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
  BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_replace BEFORE INSERT ON audit_log
  WHEN EXISTS(SELECT 1 FROM audit_log WHERE id = NEW.id)
  BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;

CREATE TABLE IF NOT EXISTS edge_imports (
  id INTEGER PRIMARY KEY CHECK (id = 1)
) STRICT;
