import { accountError, isAcceptablePassword } from './account-domain.mjs';

export const profileLookup = `
  SELECT u.id, u.email, u.display_name, u.role, u.created_at, u.password_hash,
    s.created_at AS session_created_at, s.expires_at AS session_expires_at,
    (SELECT COUNT(*) FROM sessions WHERE user_id = u.id AND expires_at > ?) AS session_count
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.id_hash = ? AND s.expires_at > ? AND u.status = 'active'
`;
export const updateProfileName = `
  UPDATE users SET display_name = ? WHERE status = 'active' AND id = (
    SELECT user_id FROM sessions WHERE id_hash = ? AND expires_at > ?
  )
`;
export const updateProfilePassword = `
  UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ? AND status = 'active'
    AND EXISTS (SELECT 1 FROM sessions WHERE id_hash = ? AND user_id = users.id AND expires_at > ?)
`;
export const revokeOtherSessions = 'DELETE FROM sessions WHERE user_id = ? AND id_hash <> ? AND changes() = 1';
export const profileExpired = () => accountError(401, 'Sign in to continue.', 'session_expired');
export const profileConflict = () => accountError(409, 'Your account changed. Reload and try again.', 'profile_conflict');

export function profileView(row) {
  if (!row) throw profileExpired();
  return {
    displayName: row.display_name,
    createdAt: Number(row.created_at),
    session: { createdAt: Number(row.session_created_at), expiresAt: Number(row.session_expires_at), activeCount: Number(row.session_count) },
  };
}

export function profileName(input) {
  const name = typeof input?.displayName === 'string' ? input.displayName.trim() : '';
  if (!name || [...name].length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    throw accountError(400, 'Enter a name from 1 to 80 characters.', 'invalid_name');
  }
  return name;
}

export function passwordChange(input) {
  if (!isAcceptablePassword(input?.newPassword)) {
    throw accountError(400, 'Use a password of at least 12 characters and at most 256 bytes.', 'invalid_password');
  }
  if (!isAcceptablePassword(input?.currentPassword)) throw incorrectPassword();
  return { currentPassword: input.currentPassword, newPassword: input.newPassword };
}
export const incorrectPassword = () => accountError(400, 'The current password is incorrect.', 'incorrect_password');
