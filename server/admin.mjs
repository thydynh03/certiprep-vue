import { EXAM_LOCK_MS, examLockRemaining, shortcutAction } from './exam-lock.mjs';
import { certificationRequestAction, certificationRequestDetail } from './certification-requests.mjs';

const roles = new Set(['admin', 'candidate']);
const statuses = new Set(['active', 'disabled']);
const outcomes = new Set(['success', 'denied']);
const identifier = /^[a-zA-Z0-9-]{1,80}$/;
const eventName = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;

function adminError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

function userView(row) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role, status: row.status, createdAt: row.created_at };
}

function auditDetails(detail) {
  if (!detail || typeof detail !== 'object') return null;
  const allowed = { previousRole: roles, role: roles, previousStatus: statuses, status: statuses };
  const entries = Object.entries(allowed).filter(([key, values]) => values.has(detail[key])).map(([key]) => [key, detail[key]]);
  return entries.length ? JSON.stringify(Object.fromEntries(entries)) : null;
}

function transaction(db, apply) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = apply();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openAdministration(db, { now = Date.now } = {}) {
  transaction(db, () => db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY,
      at INTEGER NOT NULL,
      actor_id TEXT,
      action TEXT NOT NULL,
      target_id TEXT,
      outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied')),
      trace_id TEXT,
      detail_json TEXT CHECK (detail_json IS NULL OR json_valid(detail_json))
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
      BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_log_no_replace BEFORE INSERT ON audit_log
      WHEN EXISTS(SELECT 1 FROM audit_log WHERE id = NEW.id)
      BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END;
  `));

  const accountFields = 'id, email, display_name, role, status, created_at';
  const readUser = db.prepare(`SELECT ${accountFields} FROM users WHERE id = ?`);
  const findEmail = db.prepare(`SELECT ${accountFields} FROM users WHERE email = ?`);
  db.exec('CREATE INDEX IF NOT EXISTS users_admin_order ON users(created_at DESC, id DESC)');
  db.function('admin_search_text', { deterministic: true }, value => value.normalize('NFC').toLowerCase());
  const listUsers = db.prepare(`SELECT ${accountFields} FROM users WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT ?`);
  const searchUsers = db.prepare(`SELECT ${accountFields} FROM users WHERE (created_at, id) < (?, ?) AND (instr(admin_search_text(display_name), ?) > 0 OR instr(email, ?) > 0) ORDER BY created_at DESC, id DESC LIMIT ?`);
  const listAudit = db.prepare('SELECT * FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT ?');
  const listActivity = db.prepare("SELECT * FROM audit_log WHERE id < ? AND action NOT LIKE 'admin.%' ORDER BY id DESC LIMIT ?");
  const listRequests = db.prepare('SELECT * FROM audit_log WHERE id < ? AND action = ? ORDER BY id DESC LIMIT ?');
  const changeUser = db.prepare('UPDATE users SET role = ?, status = ? WHERE id = ?');
  const revokeSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');
  const otherAdmin = db.prepare("SELECT 1 FROM users WHERE role = 'admin' AND status = 'active' AND id <> ? LIMIT 1");
  const writeAudit = db.prepare('INSERT INTO audit_log (at, actor_id, action, target_id, outcome, trace_id, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const latestShortcut = db.prepare('SELECT MAX(at) AS at FROM audit_log WHERE at > ? AND actor_id = ? AND action = ?');

  function examLock(userId) {
    const time = now();
    return examLockRemaining(latestShortcut.get(time - EXAM_LOCK_MS, userId, shortcutAction).at, time);
  }

  function record({ actorId, action, targetId, outcome, traceId, detail }) {
    if (typeof action !== 'string' || action.length > 64 || !eventName.test(action) || !outcomes.has(outcome)) {
      throw new TypeError('Invalid audit event');
    }
    const idOrNull = value => typeof value === 'string' && identifier.test(value) ? value : null;
    const safeTrace = typeof traceId === 'string' && /^[a-f0-9]{32}$/.test(traceId) ? traceId : null;
    const serialized = action === certificationRequestAction ? JSON.stringify(certificationRequestDetail(detail)) : auditDetails(detail);
    const result = writeAudit.run(now(), idOrNull(actorId), action, idOrNull(targetId), outcome, safeTrace, serialized);
    return Number(result.lastInsertRowid);
  }

  function update(actorId, targetId, changes, traceId) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) || Object.keys(changes).some(key => key !== 'role' && key !== 'status') ||
        (!Object.hasOwn(changes, 'role') && !Object.hasOwn(changes, 'status')) ||
        (Object.hasOwn(changes, 'role') && !roles.has(changes.role)) || (Object.hasOwn(changes, 'status') && !statuses.has(changes.status))) {
      throw adminError(400, 'Provide a valid role or account status.', 'invalid_account_change');
    }
    const result = transaction(db, () => {
      const actor = readUser.get(actorId);
      if (actor?.role !== 'admin' || actor.status !== 'active') {
        record({ actorId, targetId, traceId, action: 'admin.account_changed', outcome: 'denied' });
        return adminError(403, 'Administrator access required.', 'admin_required');
      }
      const target = readUser.get(targetId);
      if (!target) return adminError(404, 'Account not found.', 'account_not_found');
      const role = changes.role ?? target.role;
      const status = changes.status ?? target.status;
      if (role === target.role && status === target.status) return userView(target);

      const detail = { role, status, previousRole: target.role, previousStatus: target.status };
      if (target.role === 'admin' && target.status === 'active' && (role !== 'admin' || status !== 'active') && !otherAdmin.get(targetId)) {
        record({ actorId, targetId, traceId, detail, action: 'admin.account_changed', outcome: 'denied' });
        return adminError(409, 'At least one active administrator is required.', 'last_active_admin');
      }
      changeUser.run(role, status, targetId);
      revokeSessions.run(targetId);
      record({ actorId, targetId, traceId, detail, action: 'admin.account_changed', outcome: 'success' });
      return userView({ ...target, role, status });
    });
    if (result instanceof Error) throw result;
    return result;
  }

  function promoteLocal(email) {
    return transaction(db, () => {
      const user = findEmail.get(email.trim().toLowerCase());
      if (!user) throw adminError(404, 'No registered account has that email.', 'account_not_found');
      if (user.status !== 'active') throw adminError(409, 'The account must be active before promotion.', 'account_inactive');
      if (user.role === 'admin') return userView(user);
      changeUser.run('admin', user.status, user.id);
      revokeSessions.run(user.id);
      record({ targetId: user.id, action: 'admin.promoted_locally', outcome: 'success', detail: { previousRole: user.role, role: 'admin' } });
      return userView({ ...user, role: 'admin' });
    });
  }

  function overview(search = '', { pageSize, usersBefore, eventsBefore, activityOnly = false, certificationRequestsOnly = false } = {}) {
    if (typeof search !== 'string' || search.length > 100) throw adminError(400, 'Use a search term of at most 100 characters.', 'invalid_user_search');
    const query = search.trim().normalize('NFC').toLowerCase();
    const cursor = usersBefore && /^(\d{1,15})\.([a-zA-Z0-9-]{1,80})$/.exec(usersBefore);
    const eventId = eventsBefore ? Number(eventsBefore) : Number.MAX_SAFE_INTEGER;
    if ((usersBefore && !cursor) || !Number.isSafeInteger(eventId) || eventId < 1 ||
      (pageSize !== undefined && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100))) {
      throw adminError(400, 'Invalid administration page.', 'invalid_admin_page');
    }
    const userLimit = pageSize ?? 200;
    const eventLimit = pageSize ?? 100;
    const bounds = cursor ? [Number(cursor[1]), cursor[2]] : [Number.MAX_SAFE_INTEGER, ''];
    const users = (query ? searchUsers.all(...bounds, query, query, userLimit + 1) : listUsers.all(...bounds, userLimit + 1)).map(userView);
    const eventRows = certificationRequestsOnly ? listRequests.all(eventId, certificationRequestAction, eventLimit + 1)
      : (activityOnly ? listActivity : listAudit).all(eventId, eventLimit + 1);
    const events = eventRows.map(row => ({
      id: row.id, at: row.at, action: row.action, outcome: row.outcome,
      ...(row.actor_id && { actorId: row.actor_id }), ...(row.target_id && { targetId: row.target_id }),
      ...(row.trace_id && { traceId: row.trace_id }), ...(row.detail_json && { detail: JSON.parse(row.detail_json) }),
    }));
    const userPage = users.slice(0, userLimit);
    const eventPage = events.slice(0, eventLimit);
    const lastUser = userPage.at(-1);
    return {
      users: userPage, events: eventPage,
      nextUsers: users.length > userLimit && lastUser ? `${lastUser.createdAt}.${lastUser.id}` : null,
      nextEvents: events.length > eventLimit ? String(eventPage.at(-1).id) : null,
    };
  }

  return { overview, promoteLocal, record, update, examLock };
}
