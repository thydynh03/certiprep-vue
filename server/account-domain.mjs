import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;

const scryptAsync = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const passwordFormat = 'scrypt-v1';
const dummySalt = Buffer.alloc(16);
const dummyDigest = Buffer.alloc(64);

export function accountError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/.test(email)) return '';
  const [local, domain] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return '';
  if (!domain.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return '';
  return email;
}

export function isAcceptablePassword(password) {
  return typeof password === 'string' && [...password].length >= 12 && Buffer.byteLength(password) <= 256;
}

export function registrationFields(input) {
  const email = normalizeEmail(input?.email);
  const displayName = typeof input?.displayName === 'string' ? input.displayName.trim() : '';
  const password = input?.password;
  if (!email) throw accountError(400, 'Enter a valid email address.', 'invalid_email');
  if (!displayName || [...displayName].length > 80 || /[\p{Cc}\p{Cf}]/u.test(displayName)) {
    throw accountError(400, 'Enter a name from 1 to 80 characters.', 'invalid_name');
  }
  if (!isAcceptablePassword(password)) {
    throw accountError(400, 'Use a password of at least 12 characters and at most 256 bytes.', 'invalid_password');
  }
  return { email, displayName, password };
}

export function publicUser(row) {
  return { id: row.id, email: row.email, displayName: row.display_name, role: row.role };
}

export function sessionDigest(rawId) {
  return typeof rawId === 'string' && /^[A-Za-z0-9_-]{43}$/.test(rawId)
    ? createHash('sha256').update(rawId, 'ascii').digest('hex')
    : null;
}

export function validateSessionTtl(sessionTtlMs) {
  if (!Number.isSafeInteger(sessionTtlMs) || sessionTtlMs <= 0) throw new TypeError('Session lifetime must be a positive integer.');
}

export function createPasswordSecurity(runHash) {
  function derive(password, salt, options) {
    return runHash(() => scryptAsync(password, salt, 64, scryptOptions), options);
  }

  async function encodePassword(password, signal) {
    const salt = randomBytes(16);
    const digest = await derive(password, salt, { signal });
    return `${passwordFormat}$${salt.toString('hex')}$${digest.toString('hex')}`;
  }

  async function verifyPassword(password, encoded = '', signal) {
    const [format, saltHex, digestHex] = encoded.split('$');
    const valid = format === passwordFormat && /^[a-f0-9]{32}$/.test(saltHex) && /^[a-f0-9]{128}$/.test(digestHex);
    const salt = valid ? Buffer.from(saltHex, 'hex') : dummySalt;
    const expected = valid ? Buffer.from(digestHex, 'hex') : dummyDigest;
    const digest = await derive(password, salt, { login: true, signal });
    return timingSafeEqual(digest, expected) && valid;
  }

  return { encodePassword, verifyPassword };
}
