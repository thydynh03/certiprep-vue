CREATE VIRTUAL TABLE IF NOT EXISTS admin_user_names USING fts5(
  user_id, display_name,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3'
);

INSERT INTO admin_user_names(user_id, display_name)
  SELECT id, display_name FROM users;

CREATE TRIGGER IF NOT EXISTS admin_user_names_insert AFTER INSERT ON users
  BEGIN INSERT INTO admin_user_names(user_id, display_name) VALUES(NEW.id, NEW.display_name); END;
CREATE TRIGGER IF NOT EXISTS admin_user_names_update AFTER UPDATE OF display_name ON users
  BEGIN UPDATE admin_user_names SET display_name = NEW.display_name
    WHERE admin_user_names MATCH 'user_id : "' || replace(NEW.id, '"', '""') || '"' AND user_id = NEW.id; END;
CREATE TRIGGER IF NOT EXISTS admin_user_names_delete AFTER DELETE ON users
  BEGIN DELETE FROM admin_user_names
    WHERE admin_user_names MATCH 'user_id : "' || replace(OLD.id, '"', '""') || '"' AND user_id = OLD.id; END;

CREATE INDEX IF NOT EXISTS users_admin_role_page ON users(role, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS users_admin_status_page ON users(status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS users_admin_role_status_page ON users(role, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS audit_admin_trace_page ON audit_log(trace_id, id DESC);
CREATE INDEX IF NOT EXISTS audit_admin_action_page ON audit_log(action, id DESC);
CREATE INDEX IF NOT EXISTS audit_admin_outcome_page ON audit_log(outcome, id DESC);
CREATE INDEX IF NOT EXISTS attempts_admin_page ON attempts(coalesce(CAST(json_extract(state_json, '$.startedAt') AS INTEGER), 0) DESC, id DESC);
CREATE INDEX IF NOT EXISTS attempts_admin_status_page ON attempts(status, coalesce(CAST(json_extract(state_json, '$.startedAt') AS INTEGER), 0) DESC, id DESC);
CREATE INDEX IF NOT EXISTS attempts_admin_user_page ON attempts(user_id, coalesce(CAST(json_extract(state_json, '$.startedAt') AS INTEGER), 0) DESC, id DESC);
CREATE INDEX IF NOT EXISTS attempts_admin_exam_page ON attempts(json_extract(config_json, '$.id'), coalesce(CAST(json_extract(state_json, '$.startedAt') AS INTEGER), 0) DESC, id DESC);
