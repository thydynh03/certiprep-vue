export const EXAM_LOCK_MS = 30_000;
export const shortcutAction = 'security.devtools_shortcut';
export function examLockError() {
  return Object.assign(new Error('Practice is temporarily locked after a browser shortcut was reported.'), {
    status: 423, code: 'exam_locked',
  });
}

export function examLockRemaining(at, now) {
  return at == null ? 0 : Math.max(0, Math.min(EXAM_LOCK_MS, Number(at) + EXAM_LOCK_MS - now));
}
