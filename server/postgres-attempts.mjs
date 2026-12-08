import { randomUUID } from 'node:crypto';
import { HISTORY_CAP } from '../src/history.ts';
import { attemptDomain } from './attempts.mjs';
import { withPostgresTransaction } from './postgres-db.mjs';

const {
  catalog, startBank, newAttempt, project, missing, stale, domainState,
  updateSnapshot, changeSnapshot, transitionEvent, mergeHistory, importSummaries,
} = attemptDomain;

const ownedAttempt = 'SELECT * FROM attempts WHERE user_id = $1 AND id = $2';
const activeAttempt = "SELECT * FROM attempts WHERE user_id = $1 AND status = 'active'";
const lockRow = ' FOR UPDATE';

export function openPostgresAttempts(pool, { now = Date.now, onTransition } = {}) {
  async function lockActiveOwner(client, id, exclusive = false) {
    const { rows: [user] } = await client.query(
      `SELECT status FROM users WHERE id = $1 FOR ${exclusive ? 'UPDATE' : 'SHARE'}`, [id],
    );
    if (user?.status !== 'active') throw Object.assign(new Error('Sign in to continue.'), { status: 401 });
  }

  async function writeSnapshot(client, next) {
    const { status, state_json: state, score_json: score, completed_at: stamp, id, revision } = next;
    const result = await client.query(`UPDATE attempts SET revision = revision + 1, status = $1,
      state_json = $2, score_json = $3, completed_at = $4 WHERE id = $5 AND revision = $6`,
    [status, JSON.stringify(state), score === null ? null : JSON.stringify(score), stamp, id, revision - 1]);
    if (result.rowCount !== 1) throw stale();
    if (status !== 'active') await onTransition?.(transitionEvent(next), client);
    return next;
  }

  function needsExpiry(row, stamp) { return row?.status === 'active' && stamp >= row.deadline; }

  async function expire(client, row, stamp) {
    return needsExpiry(row, stamp)
      ? writeSnapshot(client, updateSnapshot(row, domainState(row), 'expired', row.deadline)) : row;
  }

  async function freshRead(statement, parameters) {
    const { rows: [row] } = await pool.query(statement, parameters);
    const stamp = now();
    if (!needsExpiry(row, stamp)) return { row, stamp };
    return withPostgresTransaction(pool, async client => {
      // Keep the user-then-attempt lock order when a read must materialize expiry.
      await client.query('SELECT id FROM users WHERE id = $1 FOR SHARE', [parameters[0]]);
      const { rows: [locked] } = await client.query(statement + lockRow, parameters);
      const lockedStamp = now();
      return { row: await expire(client, locked, lockedStamp), stamp: lockedStamp };
    });
  }

  async function change(userId, id, input, submit, progressOnly) {
    const { row, stamp } = await withPostgresTransaction(pool, async client => {
      await lockActiveOwner(client, userId);
      const { rows: [locked] } = await client.query(ownedAttempt + lockRow, [userId, id]);
      if (!locked) throw missing();
      const stamp = now();
      const current = await expire(client, locked, stamp);
      if (current.status !== 'active') return { row: current, stamp };
      return { row: await writeSnapshot(client, changeSnapshot(current, input, stamp, submit)), stamp };
    });
    return project(row, stamp, progressOnly);
  }

  return {
    catalog,
    async active(userId) {
      const { row, stamp } = await freshRead(activeAttempt, [userId]);
      return row?.status === 'active' ? project(row, stamp) : null;
    },
    async get(userId, id) {
      const { row, stamp } = await freshRead(ownedAttempt, [userId, id]);
      if (!row) throw missing();
      return project(row, stamp);
    },
    async start(user, input = {}) {
      const bank = startBank(input);
      const { row, stamp } = await withPostgresTransaction(pool, async client => {
        await lockActiveOwner(client, user.id, true);
        const { rows: [locked] } = await client.query(activeAttempt + lockRow, [user.id]);
        const stamp = now();
        const existing = await expire(client, locked, stamp);
        if (existing?.status === 'active') return { row: existing, stamp };
        const attempt = newAttempt(user, bank, stamp, input);
        const questions = attempt.ids.map(id => bank.byId.get(id));
        const strict = attempt.delivery === 'onvue' && input.strict === true ? 1 : 0;
        const { rows: [row] } = await client.query(`INSERT INTO attempts
          (id, user_id, content_version, strict, deadline, state_json, config_json, questions_json)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [randomUUID(), user.id, bank.version, strict, attempt.deadline, JSON.stringify(attempt),
          JSON.stringify(bank.config), JSON.stringify(questions)]);
        await onTransition?.(transitionEvent(row), client);
        return { row, stamp };
      });
      return project(row, stamp);
    },
    act(userId, id, input, { progressOnly = false } = {}) { return change(userId, id, input, false, progressOnly); },
    submit(userId, id, input) { return change(userId, id, input, true); },
    async history(userId) {
      await freshRead(activeAttempt, [userId]);
      const [verified, imported] = await Promise.all([
        pool.query(`SELECT id, status, state_json, config_json, score_json, completed_at FROM attempts
          WHERE user_id = $1 AND completed_at IS NOT NULL ORDER BY completed_at DESC, id LIMIT $2`, [userId, HISTORY_CAP]),
        pool.query(`SELECT summary_json FROM legacy_results WHERE user_id = $1
          ORDER BY completed_at DESC, id LIMIT $2`, [userId, HISTORY_CAP]),
      ]);
      return mergeHistory(verified.rows, imported.rows);
    },
    async importLegacy(userId, entries) {
      const summaries = importSummaries(entries, now());
      return withPostgresTransaction(pool, async client => {
        await lockActiveOwner(client, userId, true);
        const { rowCount: imported } = await client.query(`INSERT INTO legacy_results
          (user_id, id, completed_at, summary_json)
          SELECT $1, item->>'id', (item->>'date')::bigint, item FROM jsonb_array_elements($2::jsonb) AS batch(item)
          ON CONFLICT (user_id, id) DO NOTHING`, [userId, JSON.stringify(summaries)]);
        await client.query(`DELETE FROM legacy_results WHERE user_id = $1 AND id IN (
          SELECT id FROM legacy_results WHERE user_id = $1 ORDER BY completed_at DESC, id OFFSET $2)`, [userId, HISTORY_CAP]);
        return { imported };
      });
    },
  };
}
