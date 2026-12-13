import { certificationRequestAction, certificationRequestDetail } from '../server/certification-requests.mjs';

const eventPattern = /^[a-z_]+\.[a-z_]+$/;
const identifier = /^[a-zA-Z0-9-]{1,80}$/;
const tracePattern = /^(?!0+$)[a-f0-9]{32}$/;

const idOrNull = value => typeof value === 'string' && identifier.test(value) ? value : null;

function auditDetails(action, detail) {
  if (!detail) return null;
  const fields = {};
  if (['admin', 'candidate'].includes(detail.previousRole)) fields.previousRole = detail.previousRole;
  if (['admin', 'candidate'].includes(detail.role)) fields.role = detail.role;
  if (['active', 'disabled'].includes(detail.previousStatus)) fields.previousStatus = detail.previousStatus;
  if (['active', 'disabled'].includes(detail.status)) fields.status = detail.status;
  if (action === 'admin.quota_granted' && Number.isInteger(detail.amount) && detail.amount >= 1 && detail.amount <= 50) {
    fields.amount = detail.amount;
  }
  if (action === 'attempt.quota_requested' && typeof detail.note === 'string') {
    const note = detail.note.trim().slice(0, 200);
    if (note) fields.note = note;
  }
  return Object.keys(fields).length ? JSON.stringify(fields) : null;
}

export function prepareAudit(db, { at = Date.now(), actorId, action, targetId, outcome = 'success', traceId, detail }, { condition = '1', bindings = [] } = {}) {
  if (!eventPattern.test(action) || action.length > 64 || !['success', 'denied'].includes(outcome)) throw new TypeError('Invalid audit event');
  return db.prepare(`INSERT INTO audit_log (at, actor_id, action, target_id, outcome, trace_id, detail_json)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${condition}`).bind(
    at, idOrNull(actorId), action, idOrNull(targetId), outcome,
    tracePattern.test(traceId) ? traceId : null,
    action === certificationRequestAction ? JSON.stringify(certificationRequestDetail(detail)) : auditDetails(action, detail), ...bindings,
  );
}
