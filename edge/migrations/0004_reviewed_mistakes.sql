CREATE TABLE reviewed_mistakes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  reviewed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, attempt_id, question_id)
) STRICT;
