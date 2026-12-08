export const RELAY_PHOTO_LIMIT = 320_000;
export const RELAY_LIMIT = RELAY_PHOTO_LIMIT + 256;
export const PHOTO_SLOTS = ['headshot', 'id-front', 'id-back', 'front', 'back', 'left', 'right'] as const;
export type RelaySlot = typeof PHOTO_SLOTS[number];
export type RelayRole = 'desktop' | 'mobile';
export type RelayMessage = { type: 'photo'; slot: RelaySlot; dataUrl: string }
  | { type: 'progress'; step: number }
  | { type: 'done' }
  | { type: 'authenticate'; sessionId: string; role: RelayRole; token: string }
  | { type: 'ready'; token: string }
  | { type: 'ack'; slot: RelaySlot }
  | { type: 'ackDone' }
  | { type: 'complete' };

export function isRelayToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(value);
}

export function isRelayKey(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function parseRelayMessage(raw: string): RelayMessage | null {
  if (raw.length > RELAY_LIMIT) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const fields = Object.keys(value).length;
    if (fields === 1 && (value.type === 'done' || value.type === 'ackDone' || value.type === 'complete')) return value;
    if (fields === 2 && value.type === 'progress' && Number.isInteger(value.step) && value.step >= 1 && value.step <= 4) return value;
    if (fields === 2 && value.type === 'ready' && isRelayToken(value.token)) return value;
    if (fields === 2 && value.type === 'ack' && PHOTO_SLOTS.includes(value.slot)) return value;
    if (fields === 4 && value.type === 'authenticate' && typeof value.sessionId === 'string' && /^[a-f0-9]{32}$/.test(value.sessionId) &&
      (value.role === 'desktop' || value.role === 'mobile') && isRelayToken(value.token)) return value;
    if (fields === 3 && value.type === 'photo' && PHOTO_SLOTS.includes(value.slot) && typeof value.dataUrl === 'string' &&
      value.dataUrl.length <= RELAY_PHOTO_LIMIT && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.dataUrl)) return value;
  } catch { /* Invalid input never reaches peers. */ }
  return null;
}

export function relayUrl(relayKey?: string) {
  const url = new URL('/__relay', location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (relayKey) url.searchParams.set('route', relayKey);
  return url.href;
}
