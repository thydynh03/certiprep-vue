import { describe, expect, it } from 'vitest';
import { parseRelayMessage, RELAY_LIMIT } from '../src/relay-message';
describe('relay validation', () => {
  it('accepts photos, progress and completion', () => {
    for (const message of [{ type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,YWJj' }, { type: 'progress', step: 4 }, { type: 'done' }]) expect(parseRelayMessage(JSON.stringify(message))).toEqual(message);
  });
  it.each([null, [], {}, { type: 'photo', slot: '__proto__', dataUrl: 'data:image/jpeg;base64,YWJj' }, { type: 'photo', slot: 'headshot', dataUrl: 'data:image/svg+xml;base64,YWJj' }, { type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,' }, { type: 'photo', slot: 'headshot', dataUrl: 1 }, { type: 'progress', step: 0 }, { type: 'progress', step: 5 }, { type: 'progress', step: 1.5 }, { type: 'done', extra: true }])('rejects malformed message %j', value => {
    expect(parseRelayMessage(JSON.stringify(value))).toBeNull();
  });
  it('rejects invalid JSON and payloads above 3 MiB', () => {
    expect(parseRelayMessage('{')).toBeNull();
    expect(parseRelayMessage(' '.repeat(RELAY_LIMIT + 1))).toBeNull();
  });
});
