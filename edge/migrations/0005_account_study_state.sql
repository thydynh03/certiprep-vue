CREATE TABLE account_study_state (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_id TEXT REFERENCES attempts(id) ON DELETE SET NULL,
  question_id TEXT,
  swipelate_v1_read INTEGER NOT NULL DEFAULT 0
) STRICT;
