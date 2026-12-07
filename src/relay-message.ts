export const RELAY_LIMIT = 3 * 1024 * 1024;
export const PHOTO_SLOTS = ['headshot', 'id-front', 'id-back', 'front', 'back', 'left', 'right'] as const;
export type RelaySlot = typeof PHOTO_SLOTS[number];
export type RelayMessage = { type: 'photo'; slot: RelaySlot; dataUrl: string } | { type: 'progress'; step: number } | { type: 'done' };
export function parseRelayMessage(raw: string): RelayMessage | null {
  if (raw.length > RELAY_LIMIT) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (value.type === 'done' && Object.keys(value).length === 1) return value;
    if (value.type === 'progress' && Object.keys(value).length === 2 && Number.isInteger(value.step) && value.step >= 1 && value.step <= 4) return value;
    if (value.type === 'photo' && Object.keys(value).length === 3 && PHOTO_SLOTS.includes(value.slot) && typeof value.dataUrl === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.dataUrl)) return value;
  } catch { /* Invalid input never reaches peers. */ }
  return null;
}
const RELAY_BASE = ((import.meta.env?.VITE_RELAY_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
/** True when a relay exists: an external VITE_RELAY_URL, or the Vite dev server's built-in relay. */
export const relayAvailable = Boolean(RELAY_BASE) || Boolean(import.meta.env?.DEV);
export function relayUrl(session: string, role: 'desktop' | 'mobile') {
  const base = RELAY_BASE || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`;
  return `${base}/__relay?session=${encodeURIComponent(session)}&role=${role}`;
}
