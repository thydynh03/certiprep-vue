import { incorrectPassword, passwordChange, profileConflict, profileExpired, profileLookup, profileName, profileView,
  revokeOtherSessions, updateProfileName, updateProfilePassword } from '../server/profile-domain.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  accountError, createPasswordSecurity, isAcceptablePassword, normalizeEmail, publicUser,
  registrationFields, SESSION_TTL_MS, sessionDigest, validateSessionTtl,
} from '../server/account-domain.mjs';
import { prepareAudit } from './audit.mjs';

const userFields = 'id, email, display_name, role, status, password_hash';
const lookupSession = `
  SELECT users.id, users.email, users.display_name, users.role
  FROM sessions JOIN users ON users.id = sessions.user_id
  WHERE sessions.id_hash = ? AND sessions.expires_at > ? AND users.status = 'active'
`;

function invalidLogin() {
  return accountError(401, 'Email or password is incorrect.', 'invalid_login');
}

function accountConflict() {
  return accountError(409, 'Could not create an account with those details.', 'account_conflict');
}

export function openEdgeAccounts(db, { now = Date.now, sessionTtlMs = SESSION_TTL_MS, registrationLimit = 8, security } = {}) {
  validateSessionTtl(sessionTtlMs);
  if (!security || typeof security.rateLimit !== 'function' || typeof security.runHash !== 'function') {
    throw new TypeError('Edge authentication requires shared rate limiting and hash admission.');
  }
  const passwords = createPasswordSecurity((work, options) => security.runHash(work, options));

  function insertUser({ email, displayName }, id, passwordHash, role, stamp) {
    return db.prepare(`
      INSERT INTO users (id, email, display_name, password_hash, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING
    `).bind(id, email, displayName, passwordHash, role, stamp);
  }

  async function issueSession({ userId, passwordHash, previousSessionId, action, traceId, signal, newUser }) {
    const sessionId = randomBytes(32).toString('base64url');
    const digest = sessionDigest(sessionId);
    const previous = sessionDigest(previousSessionId);
    const stamp = now();
    const dependsOnSession = { condition: 'EXISTS (SELECT 1 FROM sessions WHERE id_hash = ?)', bindings: [digest] };
    const statements = [
      ...(newUser ? [insertUser(newUser, userId, passwordHash, 'candidate', stamp)] : []),
      db.prepare(`
        INSERT INTO sessions (id_hash, user_id, created_at, expires_at)
        SELECT ?, id, ?, ? FROM users WHERE id = ? AND status = 'active' AND password_hash = ?
      `).bind(digest, stamp, stamp + sessionTtlMs, userId, passwordHash),
      db.prepare(`
        DELETE FROM sessions WHERE id_hash IN (SELECT id_hash FROM sessions WHERE expires_at <= ?
          ORDER BY expires_at LIMIT 100) AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = ?)
      `).bind(stamp, digest),
      ...(previous ? [db.prepare(`
        DELETE FROM sessions WHERE id_hash = ? AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = ?)
      `).bind(previous, digest)] : []),
      prepareAudit(db, { at: stamp, actorId: userId, action, targetId: userId, outcome: 'success', traceId }, dependsOnSession),
      db.prepare(lookupSession).bind(digest, stamp),
    ];
    signal?.throwIfAborted();
    const results = await db.batch(statements);
    const row = results.at(-1).results[0];
    if (!row) throw newUser ? accountConflict() : invalidLogin();
    return { user: publicUser(row), sessionId };
  }

  return {
    async register(input, requestKey = 'unknown', previousSessionId, signal, traceId) {
      signal?.throwIfAborted();
      await security.rateLimit(`register:${requestKey}`, registrationLimit);
      const fields = registrationFields(input);
      const passwordHash = await passwords.encodePassword(fields.password, signal);
      return issueSession({
        userId: randomUUID(), passwordHash, previousSessionId, action: 'auth.registered', traceId, signal, newUser: fields,
      });
    },
    async login(input, requestKey = 'unknown', previousSessionId, signal, traceId) {
      signal?.throwIfAborted();
      await security.rateLimit(`login:request:${requestKey}`, 30);
      const email = normalizeEmail(input?.email);
      if (email) await security.rateLimit(`login:email:${email}`, 10);
      const row = email ? await db.prepare(`SELECT ${userFields} FROM users WHERE email = ?`).bind(email).first() : null;
      const validInput = isAcceptablePassword(input?.password);
      const matches = await passwords.verifyPassword(validInput ? input.password : '', row?.password_hash, signal);
      if (!validInput || !matches || row?.status !== 'active') throw invalidLogin();
      return issueSession({
        userId: row.id, passwordHash: row.password_hash, previousSessionId, action: 'auth.signed_in', traceId, signal,
      });
    },
    async getSession(rawId) {
      const digest = sessionDigest(rawId);
      if (!digest) return null;
      const row = await db.prepare(lookupSession).bind(digest, now()).first();
      return row ? publicUser(row) : null;
    },
    async profile(rawId) {
      const at = now();
      return profileView(await db.prepare(profileLookup).bind(at, sessionDigest(rawId), at).first());
    },
    async updateProfile(rawId, input) {
      const result = await db.prepare(updateProfileName).bind(profileName(input), sessionDigest(rawId), now()).run();
      if (!result.meta.changes) throw profileExpired();
      return this.profile(rawId);
    },
    async changePassword(rawId, input, signal) {
      const digest = sessionDigest(rawId);
      const at = now();
      const row = await db.prepare(profileLookup).bind(at, digest, at).first();
      if (!row) throw profileExpired();
      await security.rateLimit(`password-change:${row.id}`, 5);
      const { currentPassword, newPassword } = passwordChange(input);
      if (!await passwords.verifyPassword(currentPassword, row.password_hash, signal)) throw incorrectPassword();
      const hash = await passwords.encodePassword(newPassword, signal);
      signal?.throwIfAborted();
      const [changed] = await db.batch([
        db.prepare(updateProfilePassword).bind(hash, row.id, row.password_hash, digest, now()),
        db.prepare(revokeOtherSessions).bind(row.id, digest),
      ]);
      if (!changed.meta.changes) throw profileConflict();
      return this.profile(rawId);
    },
    async logout(rawId, traceId) {
      const digest = sessionDigest(rawId);
      if (!digest) return;
      const at = now();
      const session = await db.prepare(lookupSession).bind(digest, at).first();
      const statements = [];
      if (session) {
        statements.push(prepareAudit(db, {
          at, actorId: session.id, action: 'auth.signed_out', targetId: session.id, outcome: 'success', traceId,
        }, { condition: `EXISTS (${lookupSession})`, bindings: [digest, at] }));
      }
      statements.push(db.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(digest));
      await db.batch(statements);
    },
    async bootstrapAdmin(input, traceId) {
      const fields = registrationFields(input);
      const passwordHash = await passwords.encodePassword(fields.password);
      const id = randomUUID();
      const at = now();
      const [result] = await db.batch([
        insertUser(fields, id, passwordHash, 'admin', at),
        prepareAudit(db, { at, actorId: id, action: 'admin.bootstrapped', targetId: id, outcome: 'success', traceId }, {
          condition: 'changes() = 1', bindings: [],
        }),
      ]);
      if (!result.meta.changes) throw accountConflict();
      return { id, email: fields.email, displayName: fields.displayName, role: 'admin' };
    },
  };
}
