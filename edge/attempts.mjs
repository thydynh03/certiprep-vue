import sap0 from '../src/data/exams/sap-c03-a.json' with { type: 'json' };
import sap1 from '../src/data/exams/sap-c03-b.json' with { type: 'json' };
import sap2 from '../src/data/exams/sap-c03-c.json' with { type: 'json' };
import sap3 from '../src/data/exams/sap-c03-d.json' with { type: 'json' };
import sap4 from '../src/data/exams/sap-c03-1.json' with { type: 'json' };
import sap5 from '../src/data/exams/sap-c03-2.json' with { type: 'json' };
import sap6 from '../src/data/exams/sap-c03-3.json' with { type: 'json' };
import sap7 from '../src/data/exams/sap-c03-4.json' with { type: 'json' };
import review1 from '../src/data/exams/saa-c03-review-1.json' with { type: 'json' };
import review2 from '../src/data/exams/saa-c03-review-2.json' with { type: 'json' };
import review3 from '../src/data/exams/saa-c03-review-3.json' with { type: 'json' };
import review4 from '../src/data/exams/saa-c03-review-4.json' with { type: 'json' };
import review5 from '../src/data/exams/saa-c03-review-5.json' with { type: 'json' };
import saa from '../src/data/exams/saa-c03.json' with { type: 'json' };
import saa2 from '../src/data/exams/saa-c03-2.json' with { type: 'json' };
import saa3 from '../src/data/exams/saa-c03-3.json' with { type: 'json' };
import saa4 from '../src/data/exams/saa-c03-4.json' with { type: 'json' };
import saa5 from '../src/data/exams/saa-c03-5.json' with { type: 'json' };
import saa6 from '../src/data/exams/saa-c03-6.json' with { type: 'json' };
import saa7 from '../src/data/exams/saa-c03-7.json' with { type: 'json' };
import saa8 from '../src/data/exams/saa-c03-8.json' with { type: 'json' };
import saa9 from '../src/data/exams/saa-c03-9.json' with { type: 'json' };
import saa10 from '../src/data/exams/saa-c03-10.json' with { type: 'json' };
import saaJbs1 from '../src/data/exams/saa-c03-jbs-1.json' with { type: 'json' };
import saaJbs2 from '../src/data/exams/saa-c03-jbs-2.json' with { type: 'json' };
import saaJbs3 from '../src/data/exams/saa-c03-jbs-3.json' with { type: 'json' };
import saaJbs4 from '../src/data/exams/saa-c03-jbs-4.json' with { type: 'json' };
import saaJbs5 from '../src/data/exams/saa-c03-jbs-5.json' with { type: 'json' };
import saaJbs6 from '../src/data/exams/saa-c03-jbs-6.json' with { type: 'json' };
import saaSpm1 from '../src/data/exams/saa-c03-spm-1.json' with { type: 'json' };
import saaSpm2 from '../src/data/exams/saa-c03-spm-2.json' with { type: 'json' };
import saaSpm3 from '../src/data/exams/saa-c03-spm-3.json' with { type: 'json' };
import dva1 from '../src/data/exams/dva-c02.json' with { type: 'json' };
import dva2 from '../src/data/exams/dva-c02-2.json' with { type: 'json' };
import dva3 from '../src/data/exams/dva-c02-3.json' with { type: 'json' };
import dva4 from '../src/data/exams/dva-c02-4.json' with { type: 'json' };
import dva5 from '../src/data/exams/dva-c02-5.json' with { type: 'json' };
import dva6 from '../src/data/exams/dva-c02-6.json' with { type: 'json' };
import dvaNds1 from '../src/data/exams/dva-c02-nds-1.json' with { type: 'json' };
import demo from '../src/data/exams/demo-advanced.json' with { type: 'json' };
import aif from '../src/data/exams/aif-c01.json' with { type: 'json' };
import clf from '../src/data/exams/clf-c02.json' with { type: 'json' };
import az900 from '../src/data/exams/az-900.json' with { type: 'json' };
import ai900 from '../src/data/exams/ai-900.json' with { type: 'json' };
import ai102 from '../src/data/exams/ai-102.json' with { type: 'json' };
import google from '../src/data/exams/gcp-cdl.json' with { type: 'json' };
import { HISTORY_CAP } from '../src/history.ts';
import { createAttemptDomain } from '../server/attempt-domain.mjs';
import { prepareAudit } from './audit.mjs';
import { importedEdgeBankCounts } from './imported-banks.mjs';

const banks = {
  'saa-c03-review-1': review1, 'saa-c03-review-2': review2, 'saa-c03-review-3': review3, 'saa-c03-review-4': review4, 'saa-c03-review-5': review5,
  'sap-c03-a': sap0, 'sap-c03-b': sap1, 'sap-c03-c': sap2, 'sap-c03-d': sap3, 'sap-c03-1': sap4, 'sap-c03-2': sap5, 'sap-c03-3': sap6, 'sap-c03-4': sap7,
  'saa-c03': saa,
  'saa-c03-2': saa2, 'saa-c03-3': saa3, 'saa-c03-4': saa4,
  'saa-c03-5': saa5, 'saa-c03-6': saa6, 'saa-c03-7': saa7,
  'saa-c03-8': saa8, 'saa-c03-9': saa9, 'saa-c03-10': saa10,
  'saa-c03-jbs-1': saaJbs1, 'saa-c03-jbs-2': saaJbs2, 'saa-c03-jbs-3': saaJbs3,
  'saa-c03-jbs-4': saaJbs4, 'saa-c03-jbs-5': saaJbs5, 'saa-c03-jbs-6': saaJbs6,
  'saa-c03-spm-1': saaSpm1, 'saa-c03-spm-2': saaSpm2, 'saa-c03-spm-3': saaSpm3,
  'dva-c02': dva1, 'dva-c02-2': dva2, 'dva-c02-3': dva3,
  'dva-c02-4': dva4, 'dva-c02-5': dva5, 'dva-c02-6': dva6, 'dva-c02-nds-1': dvaNds1,
  'demo-advanced': demo, 'aif-c01': aif, 'clf-c02': clf,
  'az-900': az900, 'ai-900': ai900, 'ai-102': ai102, 'gcp-cdl': google,
};
const {
  catalog, validateStartInput, resolveBank, cacheBank, newAttempt, project, missing, stale, domainState,
  updateSnapshot, changeSnapshot, transitionEvent, mergeHistory, importSummaries,
} = createAttemptDomain(name => banks[name], { counts: importedEdgeBankCounts });

const activeAttempt = "SELECT * FROM attempts WHERE user_id = ? AND status = 'active'";
const ownedAttempt = 'SELECT * FROM attempts WHERE user_id = ? AND id = ?';
const activeOwner = "EXISTS (SELECT 1 FROM users WHERE id = ? AND status = 'active')";
const signIn = () => Object.assign(new Error('Sign in to continue.'), { status: 401 });
const bankUnavailable = examId => Object.assign(
  new Error(`Question bank "${examId}" is not uploaded to R2 storage yet.`),
  { status: 503, code: 'bank_unavailable' },
);
export const DAILY_ATTEMPT_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export function openEdgeAttempts(db, { now = Date.now, banksBucket = null } = {}) {
  const prepare = (sql, ...params) => db.prepare(sql).bind(...params);

  async function loadBank(input) {
    const config = validateStartInput(input);
    const cached = resolveBank(config.id);
    if (cached) return cached;
    if (!banksBucket) throw bankUnavailable(config.id);
    const key = `banks/${config.id}.json`;
    const object = await banksBucket.get(key);
    if (!object) throw bankUnavailable(config.id);
    const rawQuestions = await object.json();
    if (!Array.isArray(rawQuestions)) throw bankUnavailable(config.id);
    return cacheBank(config, rawQuestions);
  }

  function auditTransition(row, at, traceId) {
    const { userId, attemptId, status } = transitionEvent(row);
    return prepareAudit(db, {
      actorId: userId, targetId: attemptId, at, traceId,
      action: `attempt.${status === 'active' ? 'started' : status}`,
      outcome: 'success',
    }, { condition: 'changes() = 1' });
  }

  async function requireActiveOwner(userId) {
    if (!(await prepare(`SELECT 1 WHERE ${activeOwner}`, userId).first())) throw signIn();
  }

  async function writeSnapshot(row, at, traceId) {
    const { id, user_id: userId, revision, status, state_json: state, score_json: score, completed_at: completed } = row;
    const write = prepare(`UPDATE attempts
      SET revision = revision + 1, status = ?, state_json = ?, score_json = ?, completed_at = ?
      WHERE id = ? AND user_id = ? AND revision = ? AND status = 'active' AND ${activeOwner}`,
    status, JSON.stringify(state), score === null ? null : JSON.stringify(score),
    completed, id, userId, revision - 1, userId);
    const results = status === 'active'
      ? [await write.run()]
      : await db.batch([write, auditTransition(row, at, traceId)]);
    return results[0].meta.changes === 1;
  }

  async function freshRead(sql, params, traceId) {
    for (let retry = 0; retry < 4; retry++) {
      const row = await prepare(sql, ...params).first();
      const stamp = now();
      if (row?.status !== 'active' || stamp < row.deadline) return { row, stamp };
      const expired = updateSnapshot(row, domainState(row), 'expired', row.deadline);
      if (await writeSnapshot(expired, stamp, traceId)) return { row: expired, stamp };
      await requireActiveOwner(params[0]);
    }
    throw stale();
  }

  async function change(userId, id, input, submit, progressOnly, traceId) {
    const { row, stamp } = await freshRead(ownedAttempt, [userId, id], traceId);
    if (!row) throw missing();
    if (row.status !== 'active') return project(row, stamp);
    const updated = changeSnapshot(row, input, stamp, submit);
    if (await writeSnapshot(updated, stamp, traceId)) return project(updated, stamp, progressOnly);

    await requireActiveOwner(userId);
    const current = await freshRead(ownedAttempt, [userId, id], traceId);
    if (!current.row) throw missing();
    if (current.row.status === 'active') throw stale();
    return project(current.row, current.stamp);
  }

  async function quotaFor(user, stamp = now()) {
    if (user.role === 'admin') return null;
    const since = stamp - DAY_MS;
    const quota = await prepare(`
      SELECT
        (SELECT COUNT(*) FROM attempts WHERE user_id = ? AND coalesce(CAST(json_extract(state_json, '$.startedAt') AS INTEGER), 0) >= ?) AS used,
        (SELECT COALESCE(SUM(CAST(json_extract(detail_json, '$.amount') AS INTEGER)), 0) FROM audit_log WHERE target_id = ? AND action = 'admin.quota_granted' AND outcome = 'success' AND at >= ?) AS bonus
    `, user.id, since, user.id, since).first();
    const used = Number(quota?.used ?? 0);
    const allowed = DAILY_ATTEMPT_LIMIT + Math.max(0, Number(quota?.bonus ?? 0));
    return { used, allowed, remaining: Math.max(0, allowed - used), windowHours: 24 };
  }

  return {
    quota: quotaFor,
    catalog,
    async active(userId, traceId) {
      const { row, stamp } = await freshRead(activeAttempt, [userId], traceId);
      return row?.status === 'active' ? project(row, stamp) : null;
    },
    async get(userId, id, traceId) {
      const { row, stamp } = await freshRead(ownedAttempt, [userId, id], traceId);
      if (!row) throw missing();
      return project(row, stamp);
    },
    async start(user, input = {}, traceId) {
      const bank = await loadBank(input);
      const { row, stamp } = await freshRead(activeAttempt, [user.id], traceId);
      if (row?.status === 'active') return project(row, stamp);

      if (user.role !== 'admin') {
        const { used, allowed } = await quotaFor(user, stamp);
        if (used >= allowed) {
          throw Object.assign(
            new Error(`Daily limit of ${allowed} exam attempts reached. Request additional attempts from an administrator.`),
            { status: 429, code: 'daily_limit_reached' },
          );
        }
      }

      const attempt = newAttempt(user, bank, stamp, input);
      const id = crypto.randomUUID();
      const strict = attempt.delivery === 'onvue' && input.strict === true ? 1 : 0;
      const questions = attempt.ids.map(questionId => bank.byId.get(questionId));
      const insert = prepare(`INSERT INTO attempts
        (id, user_id, content_version, strict, deadline, state_json, config_json, questions_json)
        SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${activeOwner}
        ON CONFLICT (user_id) WHERE status = 'active' DO NOTHING`,
      id, user.id, bank.version, strict, attempt.deadline, JSON.stringify(attempt), JSON.stringify(bank.config),
      JSON.stringify(questions), user.id);
      const [, , { results: [started] }] = await db.batch([
        insert,
        auditTransition({ id, user_id: user.id, config_json: bank.config, status: 'active' }, stamp, traceId),
        prepare(`${activeAttempt} AND ${activeOwner}`, user.id, user.id),
      ]);
      if (!started) throw signIn();
      return project(started, now());
    },
    act(userId, id, input, { progressOnly = false, traceId } = {}) {
      return change(userId, id, input, false, progressOnly, traceId);
    },
    submit(userId, id, input, traceId) {
      return change(userId, id, input, true, false, traceId);
    },
    async history(userId, traceId) {
      await freshRead(activeAttempt, [userId], traceId);
      const [verified, imported] = await db.batch([
        prepare(`SELECT id, status, state_json, config_json, score_json, completed_at FROM attempts
          WHERE user_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC, id LIMIT ?`, userId, HISTORY_CAP),
        prepare(`SELECT summary_json FROM legacy_results
          WHERE user_id = ? ORDER BY completed_at DESC, id LIMIT ?`, userId, HISTORY_CAP),
      ]);
      return mergeHistory(verified.results, imported.results);
    },
    async importLegacy(userId, entries) {
      const summaries = importSummaries(entries, now());
      const [owner, imported] = await db.batch([
        prepare(`SELECT 1 WHERE ${activeOwner}`, userId),
        prepare(`INSERT INTO legacy_results (user_id, id, completed_at, summary_json)
          SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.date'), value
          FROM json_each(?) WHERE ${activeOwner}
          ON CONFLICT (user_id, id) DO NOTHING`, userId, JSON.stringify(summaries), userId),
        prepare(`DELETE FROM legacy_results WHERE user_id = ? AND id IN (
          SELECT id FROM legacy_results WHERE user_id = ? ORDER BY completed_at DESC, id LIMIT -1 OFFSET ?
        ) AND ${activeOwner}`, userId, userId, HISTORY_CAP, userId),
      ]);
      if (!owner.results.length) throw signIn();
      return { imported: imported.meta.changes };
    },
    async requestQuota(userId, note = '', traceId) {
      await requireActiveOwner(userId);
      const cleanNote = typeof note === 'string' ? note.trim().slice(0, 200) : '';
      await prepareAudit(db, {
        actorId: userId,
        targetId: userId,
        at: now(),
        action: 'attempt.quota_requested',
        outcome: 'success',
        traceId,
        ...(cleanNote ? { detail: { note: cleanNote } } : {}),
      }).run();
      return { requested: true };
    },
  };
}
