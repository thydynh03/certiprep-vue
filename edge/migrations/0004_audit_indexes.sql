CREATE INDEX IF NOT EXISTS audit_actor_action_time ON audit_log (actor_id, action, at DESC);
CREATE INDEX IF NOT EXISTS audit_target_action_outcome_time ON audit_log (target_id, action, outcome, at DESC);
