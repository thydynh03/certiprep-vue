CREATE TABLE certiprep.saved_exams (
  user_id TEXT NOT NULL REFERENCES certiprep.users(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL,
  saved_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, exam_id)
);
REVOKE ALL ON certiprep.saved_exams FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON certiprep.saved_exams TO certiprep_runtime;
