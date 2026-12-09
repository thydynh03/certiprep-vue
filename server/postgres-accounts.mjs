import { randomBytes, randomUUID } from 'node:crypto';
import {
  accountError,
  createAccountSecurity,
  isAcceptablePassword,
  normalizeEmail,
  publicUser,
  registrationFields,
  SESSION_TTL_MS,
  sessionDigest,
  validateSessionTtl,
} from './accounts.mjs';
import { withPostgresTransaction } from './postgres-db.mjs';

import { incorrectPassword, passwordChange, profileConflict, profileExpired, profileLookup, profileName, profileView,
  updateProfileName, updateProfilePassword } from './profile-domain.mjs';

function positional(sql) {
  let index = 0;
  return sql.replaceAll('?', () => '$' + ++index);
}

const findByEmail = 'SELECT id, email, display_name, password_hash, role, status FROM users WHERE email = $1';

export function openPostgresAccounts(pool, { now = Date.now, sessionTtlMs = SESSION_TTL_MS, registrationLimit = 8, onAuth } = {}) {
  validateSessionTtl(sessionTtlMs);
  const security = createAccountSecurity(now);

  async function createUser(client, { email, displayName }, passwordHash, role) {
    const result = await client.query(`
      INSERT INTO users (id, email, display_name, password_hash, role, created_at)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email, display_name, role
    `, [randomUUID(), email, displayName, passwordHash, role, now()]);
    const user = result.rows[0];
    if (!user) throw accountError(409, 'Could not create an account with those details.', 'account_conflict');
    return publicUser(user);
  }

  async function issueSession(client, user, previousSessionId, action, signal) {
    const sessionId = randomBytes(32).toString('base64url');
    const stamp = now();
    // Concurrent sign-ins can clean different batches without waiting on the same expired session rows.
    await client.query(`
      DELETE FROM sessions WHERE id_hash IN (
        SELECT id_hash FROM sessions WHERE expires_at <= $1
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
      )
    `, [stamp]);
    const previous = sessionDigest(previousSessionId);
    if (previous) await client.query('DELETE FROM sessions WHERE id_hash = $1', [previous]);
    await client.query('INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)',
      [sessionDigest(sessionId), user.id, stamp, stamp + sessionTtlMs]);
    await onAuth?.({ action, userId: user.id }, client);
    signal?.throwIfAborted();
    return { user, sessionId };
  }

  return {
    db: pool,
    authQueueSnapshot: security.authQueueSnapshot,
    rateLimit: security.rateLimit,
    async register(input, requestKey = 'unknown', previousSessionId, signal) {
      signal?.throwIfAborted();
      security.rateLimit(`register:${requestKey}`, registrationLimit);
      const fields = registrationFields(input);
      const passwordHash = await security.encodePassword(fields.password, signal);
      signal?.throwIfAborted();
      return withPostgresTransaction(pool, async client => {
        const user = await createUser(client, fields, passwordHash, 'candidate');
        return issueSession(client, user, previousSessionId, 'auth.registered', signal);
      });
    },
    async login(input, requestKey = 'unknown', previousSessionId, signal) {
      signal?.throwIfAborted();
      security.rateLimit(`login:request:${requestKey}`, 30);
      const email = normalizeEmail(input?.email);
      if (email) security.rateLimit(`login:email:${email}`, 10);
      const initial = email ? (await pool.query(findByEmail, [email])).rows[0] : undefined;
      const validInput = isAcceptablePassword(input?.password);
      const matches = await security.verifyPassword(validInput ? input.password : '', initial?.password_hash, signal);
      signal?.throwIfAborted();
      const invalidLogin = () => accountError(401, 'Email or password is incorrect.', 'invalid_login');
      if (!validInput || !matches || initial?.status !== 'active') throw invalidLogin();

      return withPostgresTransaction(pool, async client => {
        const { rows: [current] } = await client.query(`${findByEmail} FOR UPDATE`, [email]);
        signal?.throwIfAborted();
        if (current?.status !== 'active' || current.id !== initial.id || current.password_hash !== initial.password_hash) throw invalidLogin();
        return issueSession(client, publicUser(current), previousSessionId, 'auth.signed_in', signal);
      });
    },
    async getSession(rawId) {
      const digest = sessionDigest(rawId);
      if (!digest) return null;
      const result = await pool.query(`
        SELECT users.id, users.email, users.display_name, users.role
        FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE sessions.id_hash = $1 AND sessions.expires_at > $2 AND users.status = 'active'
      `, [digest, now()]);
      return result.rows[0] ? publicUser(result.rows[0]) : null;
    },
    async profile(rawId) {
      const at = now();
      const { rows: [row] } = await pool.query(positional(profileLookup), [at, sessionDigest(rawId), at]);
      return profileView(row);
    },
    async updateProfile(rawId, input) {
      const result = await pool.query(positional(updateProfileName), [profileName(input), sessionDigest(rawId), now()]);
      if (!result.rowCount) throw profileExpired();
      return this.profile(rawId);
    },
    async changePassword(rawId, input) {
      const digest = sessionDigest(rawId);
      const at = now();
      const { rows: [row] } = await pool.query(positional(profileLookup), [at, digest, at]);
      if (!row) throw profileExpired();
      security.rateLimit(`password-change:${row.id}`, 5);
      const { currentPassword, newPassword } = passwordChange(input);
      if (!await security.verifyPassword(currentPassword, row.password_hash)) throw incorrectPassword();
      const hash = await security.encodePassword(newPassword);
      await withPostgresTransaction(pool, async client => {
        const changed = await client.query(positional(updateProfilePassword), [hash, row.id, row.password_hash, digest, now()]);
        if (!changed.rowCount) throw profileConflict();
        await client.query('DELETE FROM sessions WHERE user_id = $1 AND id_hash <> $2', [row.id, digest]);
      });
      return this.profile(rawId);
    },
    async logout(rawId) {
      const digest = sessionDigest(rawId);
      if (!digest) return;
      await withPostgresTransaction(pool, async client => {
        const { rows: [current] } = await client.query(`
          WITH removed AS (
            DELETE FROM sessions WHERE id_hash = $1 RETURNING user_id, expires_at
          )
          SELECT removed.user_id FROM removed JOIN users ON users.id = removed.user_id
          WHERE removed.expires_at > $2 AND users.status = 'active'
        `, [digest, now()]);
        if (current) await onAuth?.({ action: 'auth.signed_out', userId: current.user_id }, client);
      });
    },
    async bootstrapAdmin(input) {
      const fields = registrationFields(input);
      const passwordHash = await security.encodePassword(fields.password);
      return withPostgresTransaction(pool, async client => {
        const user = await createUser(client, fields, passwordHash, 'admin');
        await onAuth?.({ action: 'admin.bootstrapped', userId: user.id }, client);
        return user;
      });
    },
    close: security.close,
  };
}
