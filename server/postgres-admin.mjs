import { createAdminMonitor } from './admin-metrics.mjs';
import { withPostgresTransaction } from './postgres-db.mjs';
import { EXAM_LOCK_MS, examLockRemaining, shortcutAction } from './exam-lock.mjs';
import { certificationRequestAction, certificationRequestDetail } from './certification-requests.mjs';

const roles = new Set(['admin', 'candidate']);
const statuses = new Set(['active', 'disabled']);
const outcomes = new Set(['success', 'denied']);
const identifier = /^[a-zA-Z0-9-]{1,80}$/;
const eventName = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const userFields = 'id, email, display_name, role, status, created_at';
const hourMs = 3_600_000;

function adminError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

function userView(row) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role, status: row.status, createdAt: row.created_at };
}

function eventView(row) {
  return {
    id: row.id, at: row.at, action: row.action, outcome: row.outcome,
    ...(row.actor_id && { actorId: row.actor_id }), ...(row.target_id && { targetId: row.target_id }),
    ...(row.trace_id && { traceId: row.trace_id }), ...(row.detail_json && { detail: row.detail_json }),
  };
}

function auditDetails(detail) {
  if (!detail || typeof detail !== 'object') return null;
  const allowed = { previousRole: roles, role: roles, previousStatus: statuses, status: statuses };
  const entries = Object.entries(allowed).filter(([key, values]) => values.has(detail[key])).map(([key]) => [key, detail[key]]);
  return entries.length ? Object.fromEntries(entries) : null;
}

function idOrNull(value) { return typeof value === 'string' && identifier.test(value) ? value : null; }

function validChanges(changes) {
  return changes && typeof changes === 'object' && !Array.isArray(changes) &&
    Object.keys(changes).every(key => key === 'role' || key === 'status') &&
    (Object.hasOwn(changes, 'role') || Object.hasOwn(changes, 'status')) &&
    (!Object.hasOwn(changes, 'role') || roles.has(changes.role)) &&
    (!Object.hasOwn(changes, 'status') || statuses.has(changes.status));
}

// All admin transitions share this transaction lock. User-row locks coordinate session revocation with login.
async function lockAdminChanges(client) {
  await client.query('SELECT pg_advisory_xact_lock(1145258576, 1)');
}

async function changeUser(client, id, role, status) {
  await client.query('UPDATE users SET role = $1, status = $2 WHERE id = $3', [role, status, id]);
  await client.query('DELETE FROM sessions WHERE user_id = $1', [id]);
}

export function openPostgresAdministration(pool, { now = Date.now } = {}) {
  async function record({ actorId, action, targetId, outcome, traceId, detail }, client = pool) {
    if (typeof action !== 'string' || action.length > 64 || !eventName.test(action) || !outcomes.has(outcome)) {
      throw new TypeError('Invalid audit event');
    }
    const safeTrace = typeof traceId === 'string' && /^[a-f0-9]{32}$/.test(traceId) ? traceId : null;
    const { rows: [event] } = await client.query(`
      INSERT INTO audit_log (at, actor_id, action, target_id, outcome, trace_id, detail_json)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) RETURNING id
    `, [now(), idOrNull(actorId), action, idOrNull(targetId), outcome, safeTrace,
      action === certificationRequestAction ? certificationRequestDetail(detail) : auditDetails(detail)]);
    return event.id;
  }

  async function update(actorId, targetId, changes, traceId) {
    if (!validChanges(changes)) throw adminError(400, 'Provide a valid role or account status.', 'invalid_account_change');
    const event = { actorId, targetId, traceId, action: 'admin.account_changed' };
    const result = await withPostgresTransaction(pool, async client => {
      await lockAdminChanges(client);
      const { rows: [actor] } = await client.query('SELECT role, status FROM users WHERE id = $1', [actorId]);
      if (actor?.role !== 'admin' || actor.status !== 'active') {
        await record({ ...event, outcome: 'denied' }, client);
        return adminError(403, 'Administrator access required.', 'admin_required');
      }
      const { rows: [target] } = await client.query(`SELECT ${userFields} FROM users WHERE id = $1 FOR UPDATE`, [targetId]);
      if (!target) throw adminError(404, 'Account not found.', 'account_not_found');
      const role = changes.role ?? target.role;
      const status = changes.status ?? target.status;
      if (role === target.role && status === target.status) return userView(target);

      const detail = { role, status, previousRole: target.role, previousStatus: target.status };
      if (target.role === 'admin' && target.status === 'active' && (role !== 'admin' || status !== 'active')) {
        const other = await client.query("SELECT 1 FROM users WHERE role = 'admin' AND status = 'active' AND id <> $1 LIMIT 1", [targetId]);
        if (!other.rowCount) {
          await record({ ...event, detail, outcome: 'denied' }, client);
          return adminError(409, 'At least one active administrator is required.', 'last_active_admin');
        }
      }
      await changeUser(client, targetId, role, status);
      await record({ ...event, detail, outcome: 'success' }, client);
      return userView({ ...target, role, status });
    });
    if (result instanceof Error) throw result;
    return result;
  }

  function promoteLocal(email) {
    return withPostgresTransaction(pool, async client => {
      await lockAdminChanges(client);
      const { rows: [user] } = await client.query(`SELECT ${userFields} FROM users WHERE email = $1 FOR UPDATE`, [email.trim().toLowerCase()]);
      if (!user) throw adminError(404, 'No registered account has that email.', 'account_not_found');
      if (user.status !== 'active') throw adminError(409, 'The account must be active before promotion.', 'account_inactive');
      if (user.role === 'admin') return userView(user);
      await changeUser(client, user.id, 'admin', user.status);
      await record({ targetId: user.id, action: 'admin.promoted_locally', outcome: 'success', detail: { previousRole: user.role, role: 'admin' } }, client);
      return userView({ ...user, role: 'admin' });
    });
  }

  async function overview(search = '', { pageSize, usersBefore, eventsBefore, activityOnly = false, certificationRequestsOnly = false } = {}) {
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
    const [users, events] = await Promise.all([
      pool.query(`SELECT ${userFields} FROM users WHERE (created_at, id COLLATE "C") < ($1::bigint, $2::text)
        ${query ? 'AND (strpos(lower(normalize(display_name, NFC)), $4) > 0 OR strpos(email, $4) > 0)' : ''}
        ORDER BY created_at DESC, id COLLATE "C" DESC LIMIT $3`, [...bounds, userLimit + 1, ...(query ? [query] : [])]),
      pool.query(`SELECT id, at, action, outcome, actor_id, target_id, trace_id, detail_json FROM audit_log
        WHERE id < $1 ${activityOnly ? "AND action NOT LIKE 'admin.%'" : ''} ${certificationRequestsOnly ? 'AND action = $3' : ''}
        ORDER BY id DESC LIMIT $2`, [eventId, eventLimit + 1, ...(certificationRequestsOnly ? [certificationRequestAction] : [])]),
    ]);
    const userPage = users.rows.slice(0, userLimit).map(userView);
    const eventPage = events.rows.slice(0, eventLimit).map(eventView);
    const lastUser = userPage.at(-1);
    return {
      users: userPage, events: eventPage,
      nextUsers: users.rows.length > userLimit && lastUser ? `${lastUser.createdAt}.${lastUser.id}` : null,
      nextEvents: events.rows.length > eventLimit ? String(eventPage.at(-1).id) : null,
    };
  }

  async function examLock(userId) {
    const time = now();
    const { rows: [latest] } = await pool.query('SELECT MAX(at) AS at FROM audit_log WHERE at > $1 AND actor_id = $2 AND action = $3',
      [time - EXAM_LOCK_MS, userId, shortcutAction]);
    return examLockRemaining(latest.at, time);
  }

  return { overview, promoteLocal, record, update, examLock };
}

export function createPostgresAdminMetrics(pool, now = Date.now) {
  const monitor = createAdminMonitor(now);

  async function read() {
    const stamp = now();
    const { rows: [row] } = await pool.query(`
      SELECT
        (SELECT jsonb_build_object('total', count(*), 'disabled', count(*) FILTER (WHERE status = 'disabled')) FROM users) AS accounts,
        (SELECT count(*) FROM sessions WHERE expires_at > $1) AS sessions,
        (SELECT count(*) FROM attempts WHERE status = 'active' AND deadline > $1) AS "activeAttempts",
        (SELECT count(*) FROM attempts WHERE completed_at >= $2 AND completed_at <= $1) AS "finishedAttempts",
        COALESCE((SELECT jsonb_agg(hourly) FROM (
          SELECT at / ${hourMs} AS hour,
            count(*) FILTER (WHERE action = 'auth.registered') AS registrations,
            count(*) FILTER (WHERE action = 'attempt.started') AS starts,
            count(*) FILTER (WHERE outcome = 'denied') AS denied
          FROM audit_log WHERE at >= $3 AND at <= $1 GROUP BY at / ${hourMs}
        ) AS hourly), '[]'::jsonb) AS hours
    `, [stamp, stamp - 24 * hourMs, (Math.floor(stamp / hourMs) - 23) * hourMs]);
    return monitor.snapshot(stamp, row);
  }

  return { observe: monitor.observe, read };
}
