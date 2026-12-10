CREATE TABLE certiprep.account_study_state (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES certiprep.users(id) ON DELETE CASCADE,
  attempt_id TEXT REFERENCES certiprep.attempts(id) ON DELETE SET NULL,
  question_id TEXT,
  swipelate_v1_read INTEGER NOT NULL DEFAULT 0
);
REVOKE ALL ON certiprep.account_study_state FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON certiprep.account_study_state TO certiprep_runtime;
