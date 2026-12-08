import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { HISTORY_CAP } from '../src/history.ts';
import { createAttemptDomain } from './attempt-domain.mjs';

export const attemptDomain = createAttemptDomain(name => JSON.parse(readFileSync(
  new URL(`../src/data/exams/${name}.json`, import.meta.url), 'utf8',
)));

const {
  catalog, startBank, newAttempt, project, missing, stale, domainState,
  updateSnapshot, changeSnapshot, transitionEvent, mergeHistory, importSummaries,
} = attemptDomain;

function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (cause) {
    db.exec('ROLLBACK');
    throw cause;
  }
}

function migrate(db) {
  transaction(db, () => {
    db.exec('CREATE TABLE IF NOT EXISTS attempt_migrations (version INTEGER PRIMARY KEY) STRICT');
    if (db.prepare('SELECT 1 FROM attempt_migrations WHERE version = 1').get()) return;
    db.exec(`
      CREATE TABLE attempts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content_version TEXT NOT NULL,
        strict INTEGER NOT NULL CHECK (strict IN (0,1)),
        deadline INTEGER NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','submitted','expired','revoked')),
        state_json TEXT NOT NULL CHECK (json_valid(state_json)),
        config_json TEXT NOT NULL CHECK (json_valid(config_json)),
        questions_json TEXT NOT NULL CHECK (json_valid(questions_json)),
        score_json TEXT CHECK (json_valid(score_json)),
        completed_at INTEGER,
        CHECK ((status = 'active' AND score_json IS NULL AND completed_at IS NULL)
          OR (status <> 'active' AND score_json IS NOT NULL AND completed_at IS NOT NULL))
      ) STRICT;
      CREATE UNIQUE INDEX attempts_one_active ON attempts (user_id) WHERE status = 'active';
      CREATE INDEX attempts_user_history ON attempts (user_id, completed_at DESC, id) WHERE completed_at IS NOT NULL;
      CREATE TABLE legacy_results (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        summary_json TEXT NOT NULL CHECK (json_valid(summary_json)),
        PRIMARY KEY (user_id, id)
      ) STRICT;
      CREATE INDEX legacy_results_history ON legacy_results (user_id, completed_at DESC, id);
      INSERT INTO attempt_migrations (version) VALUES (1);
    `);
  });
}

export function openAttempts(db, { now = Date.now, onTransition } = {}) {
  migrate(db);
  const own = db.prepare('SELECT * FROM attempts WHERE user_id = ? AND id = ?');
  const current = db.prepare("SELECT * FROM attempts WHERE user_id = ? AND status = 'active'");
  const insert = db.prepare('INSERT INTO attempts (id, user_id, content_version, strict, deadline, state_json, config_json, questions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const write = db.prepare('UPDATE attempts SET revision = revision + 1, status = ?, state_json = ?, score_json = ?, completed_at = ? WHERE id = ? AND revision = ?');
  const completed = db.prepare('SELECT id, status, state_json, config_json, score_json, completed_at FROM attempts WHERE user_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC, id LIMIT ?');
  const legacy = db.prepare('SELECT summary_json FROM legacy_results WHERE user_id = ? ORDER BY completed_at DESC, id LIMIT ?');
  const addLegacy = db.prepare('INSERT INTO legacy_results (user_id, id, completed_at, summary_json) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, id) DO NOTHING');
  const pruneLegacy = db.prepare('DELETE FROM legacy_results WHERE user_id = ? AND id IN (SELECT id FROM legacy_results WHERE user_id = ? ORDER BY completed_at DESC, id LIMIT -1 OFFSET ?)');

  function writeSnapshot(snapshot) {
    const { status, state_json: state, score_json: score, completed_at: stamp, id, revision } = snapshot;
    if (!write.run(status, JSON.stringify(state), score ? JSON.stringify(score) : null, stamp, id, revision - 1).changes) throw stale();
    if (status !== 'active') onTransition?.(transitionEvent(snapshot));
    return snapshot;
  }

  function expire(row, stamp) {
    return row?.status === 'active' && stamp >= row.deadline ? writeSnapshot(updateSnapshot(row, domainState(row), 'expired', row.deadline)) : row;
  }

  function freshWith(statement, parameters) {
    const row = statement.get(...parameters);
    let stamp = now();
    if (row?.status === 'active' && stamp >= row.deadline) {
      return transaction(db, () => {
        stamp = now();
        return { row: expire(statement.get(...parameters), stamp), stamp };
      });
    }
    return { row, stamp };
  }

  function change(userId, id, input, submit, progressOnly) {
    return transaction(db, () => {
      const stamp = now();
      const row = expire(own.get(userId, id), stamp);
      if (!row) throw missing();
      if (row.status !== 'active') return project(row, stamp);
      return project(writeSnapshot(changeSnapshot(row, input, stamp, submit)), stamp, progressOnly);
    });
  }

  return {
    catalog,
    active(userId) {
      const { row, stamp } = freshWith(current, [userId]);
      return row?.status === 'active' ? project(row, stamp) : null;
    },
    get(userId, id) {
      const { row, stamp } = freshWith(own, [userId, id]);
      if (!row) throw missing();
      return project(row, stamp);
    },
    start(user, input = {}) {
      const bank = startBank(input);
      return transaction(db, () => {
        const stamp = now();
        const row = expire(current.get(user.id), stamp);
        if (row?.status === 'active') return project(row, stamp);
        const attempt = newAttempt(user, bank, stamp, input);
        const id = randomUUID();
        insert.run(id, user.id, bank.version, attempt.delivery === 'onvue' && input.strict === true ? 1 : 0, attempt.deadline, JSON.stringify(attempt), JSON.stringify(bank.config),
          JSON.stringify(attempt.ids.map(questionId => bank.byId.get(questionId))));
        onTransition?.({ userId: user.id, attemptId: id, examId: bank.config.id, status: 'active' });
        return project(own.get(user.id, id), stamp);
      });
    },
    act(userId, id, input, { progressOnly = false } = {}) { return change(userId, id, input, false, progressOnly); },
    submit(userId, id, input) { return change(userId, id, input, true); },
    history(userId) {
      freshWith(current, [userId]);
      return mergeHistory(completed.all(userId, HISTORY_CAP), legacy.all(userId, HISTORY_CAP));
    },
    importLegacy(userId, entries) {
      const sanitized = importSummaries(entries, now());
      return transaction(db, () => {
        let imported = 0;
        for (const entry of sanitized) imported += addLegacy.run(userId, entry.id, entry.date, JSON.stringify(entry)).changes;
        pruneLegacy.run(userId, userId, HISTORY_CAP);
        return { imported };
      });
    },
  };
}
