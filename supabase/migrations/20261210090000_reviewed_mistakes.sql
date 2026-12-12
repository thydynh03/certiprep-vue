CREATE TABLE certiprep.reviewed_mistakes (
  user_id TEXT NOT NULL REFERENCES certiprep.users(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL REFERENCES certiprep.attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  reviewed_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, attempt_id, question_id)
);
REVOKE ALL ON certiprep.reviewed_mistakes FROM PUBLIC;
GRANT SELECT, INSERT ON certiprep.reviewed_mistakes TO certiprep_runtime;
