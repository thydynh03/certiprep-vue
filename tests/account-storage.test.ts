import { afterEach, expect, test, vi } from 'vitest';
import { createPracticeStorage } from '../src/account-storage';

function memoryStore() {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    key: (index: number) => Array.from(entries.keys())[index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  };
}

afterEach(() => vi.unstubAllGlobals());

test('account practice data is isolated from other users and anonymous browser history', () => {
  vi.stubGlobal('localStorage', memoryStore());
  vi.stubGlobal('sessionStorage', memoryStore());
  const legacy = createPracticeStorage();
  const first = createPracticeStorage('candidate:one');
  const second = createPracticeStorage('candidate:two');
  const history = 'certiprep-vue.history';
  const checkIn = 'certiprep-vue.checkin.v1';

  legacy.local.setItem(history, 'anonymous');
  first.local.setItem(history, 'first result');
  first.session.setItem(checkIn, 'first check-in');
  expect(second.local.getItem(history)).toBeNull();
  expect(second.session.getItem(checkIn)).toBeNull();
  second.local.setItem(history, 'second result');

  first.session.clear();
  expect(first.session.getItem(checkIn)).toBeNull();
  expect(first.local.getItem(history)).toBe('first result');
  first.local.clear();
  expect(first.local.getItem(history)).toBeNull();
  expect(legacy.local.getItem(history)).toBe('anonymous');
  expect(second.local.getItem(history)).toBe('second result');

  legacy.local.clear();
  expect(legacy.local.getItem(history)).toBeNull();
  expect(second.local.getItem(history)).toBe('second result');
});
