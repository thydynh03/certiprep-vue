import { incorrectPassword, passwordChange, profileConflict, profileExpired, profileLookup, profileName, profileView,
  revokeOtherSessions, updateProfileName, updateProfilePassword } from './profile-domain.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createAuthQueue } from './auth-queue.mjs';
import {
  accountError, AUTH_RATE_WINDOW_MS, createPasswordSecurity, isAcceptablePassword, normalizeEmail,
  publicUser, registrationFields, SESSION_TTL_MS, sessionDigest, validateSessionTtl,
} from './account-domain.mjs';

export {
  accountError, isAcceptablePassword, normalizeEmail, publicUser, registrationFields,
  SESSION_TTL_MS, sessionDigest, validateSessionTtl,
} from './account-domain.mjs';

const maxRateEntries = 10_000;

function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function migrateAccounts(db) {
  transaction(db, () => {
    db.exec('CREATE TABLE IF NOT EXISTS account_migrations (version INTEGER PRIMARY KEY) STRICT');
    if (db.prepare('SELECT 1 FROM account_migrations WHERE version = 1').get()) return;
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('candidate', 'admin')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        created_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE sessions (
        id_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL CHECK (expires_at >= created_at)
      ) STRICT;
      CREATE INDEX sessions_user ON sessions (user_id);
      CREATE INDEX sessions_expiry ON sessions (expires_at);
      INSERT INTO account_migrations (version) VALUES (1);
    `);
  });
}

export function createAccountSecurity(now) {
  const rateEntries = new Map();
  let nextRateSweep = 0;
  const authQueue = createAuthQueue();

  function rateLimit(key, limit, windowMs = AUTH_RATE_WINDOW_MS) {
    const time = now();
    if (time >= nextRateSweep) {
      for (const [storedKey, entry] of rateEntries) {
        if (entry.expiresAt <= time) rateEntries.delete(storedKey);
      }
      nextRateSweep = time + 60_000;
    }
    const entry = rateEntries.get(key);
    if (entry && entry.expiresAt > time) {
      if (entry.attempts >= limit) throw accountError(429, 'Too many attempts. Try again later.', 'rate_limit');
      entry.attempts += 1;
    } else {
      if (!entry && rateEntries.size >= maxRateEntries) throw accountError(429, 'Too many attempts. Try again later.', 'rate_limit');
      rateEntries.set(key, { attempts: 1, expiresAt: time + windowMs });
    }
  }

  return {
    ...createPasswordSecurity(authQueue.run), rateLimit,
    authQueueSnapshot: authQueue.snapshot, close: authQueue.close,
  };
}

export function openAccounts(databasePath, { now = Date.now, sessionTtlMs = SESSION_TTL_MS, registrationLimit = 8, onAuth } = {}) {
  validateSessionTtl(sessionTtlMs);
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(databasePath);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    migrateAccounts(db);
  } catch (error) {
    db.close();
    throw error;
  }

  const { rateLimit, encodePassword, verifyPassword, authQueueSnapshot, close: closeAuthQueue } = createAccountSecurity(now);
  const findByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const insertUser = db.prepare('INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const insertSession = db.prepare('INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)');
  const pruneSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const findSession = db.prepare(`
    SELECT users.id, users.email, users.display_name, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id_hash = ? AND sessions.expires_at > ? AND users.status = 'active'
  `);
  const deleteSession = db.prepare('DELETE FROM sessions WHERE id_hash = ?');

  function createUser({ email, displayName }, passwordHash, role) {
    if (findByEmail.get(email)) throw accountError(409, 'Could not create an account with those details.', 'account_conflict');
    const id = randomUUID();
    insertUser.run(id, email, displayName, passwordHash, role, now());
    return { id, email, displayName, role };
  }

  function issueSession(user, previousSessionId, action) {
    const sessionId = randomBytes(32).toString('base64url');
    const stamp = now();
    pruneSessions.run(stamp);
    const previous = sessionDigest(previousSessionId);
    if (previous) deleteSession.run(previous);
    insertSession.run(sessionDigest(sessionId), user.id, stamp, stamp + sessionTtlMs);
    onAuth?.({ action, userId: user.id });
    return { user, sessionId };
  }

  return {
    db,
    authQueueSnapshot,
    rateLimit,
    async register(input, requestKey = 'unknown', previousSessionId, signal) {
      signal?.throwIfAborted();
      rateLimit(`register:${requestKey}`, registrationLimit);
      const fields = registrationFields(input);
      const passwordHash = await encodePassword(fields.password, signal);
      signal?.throwIfAborted();
      return transaction(db, () => issueSession(createUser(fields, passwordHash, 'candidate'), previousSessionId, 'auth.registered'));
    },
    async login(input, requestKey = 'unknown', previousSessionId, signal) {
      signal?.throwIfAborted();
      rateLimit(`login:request:${requestKey}`, 30);
      const email = normalizeEmail(input?.email);
      if (email) rateLimit(`login:email:${email}`, 10);
      const row = email ? findByEmail.get(email) : undefined;
      const validInput = isAcceptablePassword(input?.password);
      const matches = await verifyPassword(validInput ? input.password : '', row?.password_hash, signal);
      signal?.throwIfAborted();
      const invalidLogin = () => accountError(401, 'Email or password is incorrect.', 'invalid_login');
      if (!validInput || !matches || row?.status !== 'active') throw invalidLogin();
      return transaction(db, () => {
        const current = findByEmail.get(email);
        if (current?.status !== 'active' || current.id !== row.id || current.password_hash !== row.password_hash) throw invalidLogin();
        return issueSession(publicUser(current), previousSessionId, 'auth.signed_in');
      });
    },
    getSession(rawId) {
      const digest = sessionDigest(rawId);
      if (!digest) return null;
      const row = findSession.get(digest, now());
      return row ? publicUser(row) : null;
    },
    profile(rawId) {
      const at = now();
      return profileView(db.prepare(profileLookup).get(at, sessionDigest(rawId), at));
    },
    updateProfile(rawId, input) {
      const result = db.prepare(updateProfileName).run(profileName(input), sessionDigest(rawId), now());
      if (!result.changes) throw profileExpired();
      return this.profile(rawId);
    },
    async changePassword(rawId, input) {
      const digest = sessionDigest(rawId);
      const at = now();
      const row = db.prepare(profileLookup).get(at, digest, at);
      if (!row) throw profileExpired();
      rateLimit(`password-change:${row.id}`, 5);
      const { currentPassword, newPassword } = passwordChange(input);
      if (!await verifyPassword(currentPassword, row.password_hash)) throw incorrectPassword();
      const hash = await encodePassword(newPassword);
      return transaction(db, () => {
        const changed = db.prepare(updateProfilePassword).run(hash, row.id, row.password_hash, digest, now());
        if (!changed.changes) throw profileConflict();
        db.prepare(revokeOtherSessions).run(row.id, digest);
        return this.profile(rawId);
      });
    },
    logout(rawId) {
      const digest = sessionDigest(rawId);
      if (!digest) return;
      transaction(db, () => {
        const current = findSession.get(digest, now());
        deleteSession.run(digest);
        if (current) onAuth?.({ action: 'auth.signed_out', userId: current.id });
      });
    },
    async bootstrapAdmin(input) {
      const fields = registrationFields(input);
      const passwordHash = await encodePassword(fields.password);
      return transaction(db, () => {
        const user = createUser(fields, passwordHash, 'admin');
        onAuth?.({ action: 'admin.bootstrapped', userId: user.id });
        return user;
      });
    },
    close() { closeAuthQueue(); db.close(); },
  };
}
