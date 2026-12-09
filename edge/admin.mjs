import { prepareAudit } from './audit.mjs';
import { EXAM_LOCK_MS, examLockRemaining, shortcutAction } from '../server/exam-lock.mjs';

const roles = new Set(['admin', 'candidate']);
const statuses = new Set(['active', 'disabled']);
const attemptStatuses = new Set(['active', 'submitted', 'expired', 'revoked']);
const userFields = 'id, email, display_name, role, status, created_at';
const attemptStart = "coalesce(CAST(json_extract(a.state_json, '$.startedAt') AS INTEGER), 0)";
const attemptFields = `a.id, a.user_id, u.display_name, u.email, a.status, a.deadline, a.completed_at,
  ${attemptStart} AS started_at, json_extract(a.config_json, '$.id') AS exam_id,
  json_extract(a.state_json, '$.delivery') AS delivery, json_extract(a.score_json, '$.scaled') AS score,
  json_extract(a.score_json, '$.passed') AS passed`;
const hourMs = 3_600_000;

function adminError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

function isActiveAdmin(user) {
  return user?.role === 'admin' && user.status === 'active';
}

function validChanges(changes) {
  return changes && typeof changes === 'object' && !Array.isArray(changes) &&
    Object.keys(changes).every(key => key === 'role' || key === 'status') &&
    (Object.hasOwn(changes, 'role') || Object.hasOwn(changes, 'status')) &&
    (!Object.hasOwn(changes, 'role') || roles.has(changes.role)) &&
    (!Object.hasOwn(changes, 'status') || statuses.has(changes.status));
}

function userView(row) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role, status: row.status, createdAt: row.created_at };
}

function eventView(row) {
  return {
    id: row.id, at: row.at, action: row.action, outcome: row.outcome,
    ...(row.actor_id && { actorId: row.actor_id }), ...(row.target_id && { targetId: row.target_id }),
    ...(row.actor_name && { actorName: row.actor_name }), ...(row.target_name && { targetName: row.target_name }),
    ...(row.trace_id && { traceId: row.trace_id }), ...(row.detail_json && { detail: JSON.parse(row.detail_json) }),
  };
}

function attemptView(row, stamp) {
  return {
    id: row.id, userId: row.user_id, displayName: row.display_name, email: row.email, examId: row.exam_id,
    delivery: row.delivery, status: row.status === 'active' && row.deadline <= stamp ? 'expired' : row.status,
    startedAt: row.started_at, deadline: row.deadline, completedAt: row.completed_at,
    score: row.score, passed: row.passed === null ? null : Boolean(row.passed),
  };
}

function pageBounds(cursor) {
  if (!cursor) return [Number.MAX_SAFE_INTEGER, ''];
  const match = /^(\d{1,16})\.([a-zA-Z0-9_-]{1,80})$/.exec(cursor);
  if (!match || !Number.isSafeInteger(Number(match[1]))) throw adminError(400, 'Invalid administration page.', 'invalid_admin_page');
  return [Number(match[1]), match[2]];
}

function validateLimit(limit) {
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) {
    throw adminError(400, 'Invalid administration page.', 'invalid_admin_page');
  }
}

function searchTerm(value, limit, code = 'invalid_admin_search') {
  if (typeof value !== 'string' || value.length > limit) {
    throw adminError(400, `Use a search term of at most ${limit} characters.`, code);
  }
  return value.trim().normalize('NFC').toLowerCase();
}

export function openEdgeAdministration(db, { now = Date.now } = {}) {
  const readUser = id => db.prepare(`SELECT ${userFields} FROM users WHERE id = ?`).bind(id);
  const revokeChangedUser = id => db.prepare('DELETE FROM sessions WHERE user_id = ? AND changes() = 1').bind(id);
  const afterChange = { condition: 'changes() = 1', bindings: [] };

  async function record(event) {
    return (await prepareAudit(db, { ...event, at: now() }).run()).meta.last_row_id;
  }

  async function update(actorId, targetId, changes, traceId) {
    if (!validChanges(changes)) throw adminError(400, 'Provide a valid role or account status.', 'invalid_account_change');
    const event = { actorId, targetId, traceId, action: 'admin.account_changed' };
    for (let retry = 0; retry < 3; retry += 1) {
      const [actorRows, targetRows] = await db.batch([readUser(actorId), readUser(targetId)]);
      if (!isActiveAdmin(actorRows.results[0])) {
        await record({ ...event, outcome: 'denied' });
        throw adminError(403, 'Administrator access required.', 'admin_required');
      }
      const target = targetRows.results[0];
      if (!target) throw adminError(404, 'Account not found.', 'account_not_found');
      const role = changes.role ?? target.role;
      const status = changes.status ?? target.status;
      if (role === target.role && status === target.status) return userView(target);

      const detail = { role, status, previousRole: target.role, previousStatus: target.status };
      const removingAdmin = isActiveAdmin(target) && (role !== 'admin' || status !== 'active');
      const [changed, , , afterActor, afterTarget, remaining] = await db.batch([
        db.prepare(`
          UPDATE users SET role = ?, status = ? WHERE id = ? AND role = ? AND status = ?
            AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'admin' AND status = 'active')
            AND (? = 0 OR EXISTS (SELECT 1 FROM users WHERE id <> ? AND role = 'admin' AND status = 'active'))
        `).bind(role, status, targetId, target.role, target.status, actorId, Number(removingAdmin), targetId),
        prepareAudit(db, { ...event, at: now(), detail, outcome: 'success' }, afterChange),
        revokeChangedUser(targetId),
        readUser(actorId),
        readUser(targetId),
        db.prepare("SELECT 1 FROM users WHERE id <> ? AND role = 'admin' AND status = 'active' LIMIT 1").bind(targetId),
      ]);
      if (changed.meta.changes === 1) return userView({ ...target, role, status });
      if (!isActiveAdmin(afterActor.results[0])) {
        await record({ ...event, outcome: 'denied' });
        throw adminError(403, 'Administrator access required.', 'admin_required');
      }
      const current = afterTarget.results[0];
      if (!current) throw adminError(404, 'Account not found.', 'account_not_found');
      if (removingAdmin && current.role === target.role && current.status === target.status && !remaining.results.length) {
        await record({ ...event, detail, outcome: 'denied' });
        throw adminError(409, 'At least one active administrator is required.', 'last_active_admin');
      }
    }
    throw adminError(409, 'The account changed. Refresh and try again.', 'account_conflict');
  }

  async function promoteLocal(email, traceId) {
    const normalized = email.trim().toLowerCase();
    for (let retry = 0; retry < 3; retry += 1) {
      const user = await db.prepare(`SELECT ${userFields} FROM users WHERE email = ?`).bind(normalized).first();
      if (!user) throw adminError(404, 'No registered account has that email.', 'account_not_found');
      if (user.status !== 'active') throw adminError(409, 'The account must be active before promotion.', 'account_inactive');
      if (user.role === 'admin') return userView(user);
      const [changed] = await db.batch([
        db.prepare("UPDATE users SET role = 'admin' WHERE id = ? AND status = 'active' AND role = 'candidate'").bind(user.id),
        prepareAudit(db, {
          at: now(), targetId: user.id, action: 'admin.promoted_locally', outcome: 'success',
          traceId, detail: { previousRole: user.role, role: 'admin' },
        }, afterChange),
        revokeChangedUser(user.id),
      ]);
      if (changed.meta.changes === 1) return userView({ ...user, role: 'admin' });
    }
    throw adminError(409, 'The account changed. Refresh and try again.', 'account_conflict');
  }

  async function readUsers(query, { bounds, limit, role, status }) {
    const where = ['(created_at, id) < (?, ?)'];
    const params = [...bounds];
    if (role) { where.push('role = ?'); params.push(role); }
    if (status) { where.push('status = ?'); params.push(status); }
    if (query) {
      const terms = query.match(/[\p{L}\p{N}\p{M}]+/gu);
      const emailMatches = 'SELECT id FROM users WHERE email >= ? AND email < ?';
      const names = !query.includes('@') && terms?.length;
      where.push(`id IN (${emailMatches}${names ? ' UNION SELECT user_id FROM admin_user_names WHERE admin_user_names MATCH ?' : ''})`);
      // Stored email addresses are lowercase ASCII, making this an indexed prefix range.
      params.push(query, query + '\u{10FFFF}');
      if (names) params.push(`display_name : (${terms.map(term => `"${term}"*`).join(' AND ')})`);
    }
    return (await db.prepare(`SELECT ${userFields} FROM users WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .bind(...params, limit).all()).results;
  }

  async function readEvents({ eventId, limit, activityOnly, trace, action, outcome }) {
    const where = ['a.id < ?'];
    const params = [eventId];
    if (activityOnly) where.push("a.action NOT LIKE 'admin.%'");
    if (trace) { where.push('a.trace_id = ?'); params.push(trace); }
    if (action) { where.push('a.action = ?'); params.push(action); }
    if (outcome) { where.push('a.outcome = ?'); params.push(outcome); }
    return (await db.prepare(`
      SELECT a.id, a.at, a.action, a.outcome, a.actor_id, a.target_id, a.trace_id, a.detail_json,
        actor.display_name AS actor_name, target.display_name AS target_name
      FROM audit_log AS a
      LEFT JOIN users AS actor ON actor.id = a.actor_id
      LEFT JOIN users AS target ON target.id = a.target_id
      WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT ?
    `).bind(...params, limit).all()).results;
  }

  async function overview(search = '', { pageSize, usersBefore, eventsBefore, activityOnly = false, view = null,
    role, status, trace = '', action = '', outcome } = {}) {
    const query = searchTerm(search, 100, 'invalid_user_search');
    const bounds = pageBounds(usersBefore);
    const eventId = eventsBefore && /^\d{1,16}$/.test(eventsBefore) ? Number(eventsBefore) : eventsBefore ? NaN : Number.MAX_SAFE_INTEGER;
    const traceKey = searchTerm(trace, 32);
    const actionKey = searchTerm(action, 64);
    validateLimit(pageSize);
    if (!Number.isSafeInteger(eventId) || eventId < 1) throw adminError(400, 'Invalid administration page.', 'invalid_admin_page');
    if ((role && !roles.has(role)) || (status && !statuses.has(status))
      || (traceKey && !/^[a-f0-9]{32}$/.test(traceKey)) || (actionKey && !/^[a-z_]+\.[a-z_]+$/.test(actionKey))
      || (outcome && !['success', 'denied'].includes(outcome)) || (view && !['users', 'audit', 'activity'].includes(view))) {
      throw adminError(400, 'Invalid administration filter.', 'invalid_admin_filter');
    }
    const userLimit = pageSize ?? 200;
    const eventLimit = pageSize ?? 100;
    const [users, events] = await Promise.all([
      view === 'audit' ? [] : readUsers(query, { bounds, limit: userLimit + 1, role, status }),
      view === 'users' ? [] : readEvents({ eventId, limit: eventLimit + 1, activityOnly: activityOnly || view === 'activity',
        trace: traceKey, action: actionKey, outcome }),
    ]);
    const userPage = users.slice(0, userLimit).map(userView);
    const eventPage = events.slice(0, eventLimit).map(eventView);
    const lastUser = userPage.at(-1);
    return {
      users: userPage, events: eventPage,
      nextUsers: users.length > userLimit && lastUser ? `${lastUser.createdAt}.${lastUser.id}` : null,
      nextEvents: events.length > eventLimit ? String(eventPage.at(-1).id) : null,
    };
  }

  async function listAttempts({ q = '', status, before, limit } = {}) {
    const query = searchTerm(q, 254);
    validateLimit(limit);
    if (status && !attemptStatuses.has(status)) throw adminError(400, 'Invalid exam status.', 'invalid_admin_filter');
    const stamp = now();
    const pageSize = limit ?? 24;
    const where = [`(${attemptStart}, a.id) < (?, ?)`];
    const params = pageBounds(before);
    if (status === 'active') {
      where.push("a.status = 'active' AND a.deadline > ?");
      params.push(stamp);
    } else if (status === 'expired') {
      where.push("(a.status = 'expired' OR (a.status = 'active' AND a.deadline <= ?))");
      params.push(stamp);
    } else if (status) {
      where.push('a.status = ?');
      params.push(status);
    }
    if (query.includes('@')) {
      where.push('a.user_id = (SELECT id FROM users WHERE email = ?)');
      params.push(query);
    } else if (query) {
      where.push(`a.id IN (SELECT id FROM attempts WHERE id = ?
        UNION SELECT id FROM attempts WHERE json_extract(config_json, '$.id') = ?)`);
      params.push(query, query);
    }
    const { results } = await db.prepare(`
      SELECT ${attemptFields} FROM attempts AS a JOIN users AS u ON u.id = a.user_id
      WHERE ${where.join(' AND ')} ORDER BY ${attemptStart} DESC, a.id DESC LIMIT ?
    `).bind(...params, pageSize + 1).all();
    const attempts = results.slice(0, pageSize).map(row => attemptView(row, stamp));
    const last = attempts.at(-1);
    return { attempts, nextAttempts: results.length > pageSize ? `${last.startedAt}.${last.id}` : null };
  }

  async function getAttempt(id) {
    const row = await db.prepare(`SELECT ${attemptFields} FROM attempts AS a JOIN users AS u ON u.id = a.user_id WHERE a.id = ?`).bind(id).first();
    if (!row) throw adminError(404, 'Exam attempt not found.', 'attempt_not_found');
    return attemptView(row, now());
  }

  async function grantQuota(actorId, targetId, amount = 10, traceId) {
    const cleanAmount = Number(amount);
    if (!Number.isInteger(cleanAmount) || cleanAmount < 1 || cleanAmount > 50) {
      throw adminError(400, 'Provide an attempt grant between 1 and 50.', 'invalid_quota_grant');
    }
    const [actorRows, targetRows] = await db.batch([readUser(actorId), readUser(targetId)]);
    if (!isActiveAdmin(actorRows.results[0])) {
      await record({ actorId, targetId, traceId, action: 'admin.quota_granted', outcome: 'denied' });
      throw adminError(403, 'Administrator access required.', 'admin_required');
    }
    const target = targetRows.results[0];
    if (!target) throw adminError(404, 'Account not found.', 'account_not_found');
    await record({
      actorId, targetId, traceId, action: 'admin.quota_granted', outcome: 'success',
      detail: { amount: cleanAmount },
    });
    return { userId: targetId, granted: cleanAmount };
  }

  async function examLock(userId) {
    const time = now();
    const latest = await db.prepare('SELECT MAX(at) AS at FROM audit_log WHERE at > ? AND actor_id = ? AND action = ?')
      .bind(time - EXAM_LOCK_MS, userId, shortcutAction).first();
    return examLockRemaining(latest.at, time);
  }

  return { overview, promoteLocal, record, update, grantQuota, listAttempts, getAttempt, examLock };
}

export async function readEdgeAdminMetrics(db, now = Date.now) {
  const stamp = now();
  const [accounts, sessions, activeAttempts, finishedAttempts, hours] = await db.batch([
    db.prepare("SELECT count(*) AS total, count(*) FILTER (WHERE status = 'disabled') AS disabled FROM users"),
    db.prepare('SELECT count(*) AS total FROM sessions WHERE expires_at > ?').bind(stamp),
    db.prepare("SELECT count(*) AS total FROM attempts WHERE status = 'active' AND deadline > ?").bind(stamp),
    db.prepare('SELECT count(*) AS total FROM attempts WHERE completed_at >= ? AND completed_at <= ?').bind(stamp - 24 * hourMs, stamp),
    db.prepare(`
      SELECT at / ${hourMs} AS hour,
        count(*) FILTER (WHERE action = 'auth.registered') AS registrations,
        count(*) FILTER (WHERE action = 'attempt.started') AS starts,
        count(*) FILTER (WHERE outcome = 'denied') AS denied
      FROM audit_log WHERE at >= ? AND at <= ? GROUP BY hour
    `).bind((Math.floor(stamp / hourMs) - 23) * hourMs, stamp),
  ]);
  return {
    accounts: accounts.results[0], sessions: sessions.results[0].total, activeAttempts: activeAttempts.results[0].total,
    finishedAttempts: finishedAttempts.results[0].total, hours: hours.results,
  };
}
