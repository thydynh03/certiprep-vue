import { describe, expect, it } from 'vitest';
import { parseRelayMessage, RELAY_LIMIT, RELAY_PHOTO_LIMIT } from '../src/relay-message';
describe('relay validation', () => {
  it('accepts photos, progress and completion', () => {
    for (const message of [{ type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,YWJj' }, { type: 'progress', step: 4 }, { type: 'done' }]) expect(parseRelayMessage(JSON.stringify(message))).toEqual(message);
  });
  it.each([null, [], {}, { type: 'photo', slot: '__proto__', dataUrl: 'data:image/jpeg;base64,YWJj' }, { type: 'photo', slot: 'headshot', dataUrl: 'data:image/svg+xml;base64,YWJj' }, { type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,' }, { type: 'photo', slot: 'headshot', dataUrl: 1 }, { type: 'progress', step: 0 }, { type: 'progress', step: 5 }, { type: 'progress', step: 1.5 }, { type: 'done', extra: true }])('rejects malformed message %j', value => {
    expect(parseRelayMessage(JSON.stringify(value))).toBeNull();
  });
  it('validates role-specific authentication and delivery controls', () => {
    const token = 'A'.repeat(43);
    const value = { type: 'authenticate', sessionId: 'a'.repeat(32), role: 'desktop', token };
    expect(parseRelayMessage(JSON.stringify(value))).toEqual(value);
    expect(parseRelayMessage(JSON.stringify({ ...value, role: 'other' }))).toBeNull();
    expect(parseRelayMessage(JSON.stringify({ type: 'ready', token }))).toEqual({ type: 'ready', token });
    expect(parseRelayMessage(JSON.stringify({ type: 'ack', slot: 'headshot' }))).toEqual({ type: 'ack', slot: 'headshot' });
    expect(parseRelayMessage(JSON.stringify({ type: 'ack', slot: 'unknown' }))).toBeNull();
    expect(parseRelayMessage(JSON.stringify({ type: 'complete', extra: 1 }))).toBeNull();
  });
  it('rejects invalid JSON and individual frames over the configured size limit', () => {
    expect(parseRelayMessage('{')).toBeNull();
    expect(parseRelayMessage(' '.repeat(RELAY_LIMIT + 1))).toBeNull();
    expect(parseRelayMessage(JSON.stringify({ type: 'photo', slot: 'headshot', dataUrl: `data:image/jpeg;base64,${'A'.repeat(RELAY_PHOTO_LIMIT)}` }))).toBeNull();
  });
});
