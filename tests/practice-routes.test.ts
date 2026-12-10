import { describe, expect, it } from 'vitest';
import { loginDestination, loginPath } from '../src/practice-routes';

const origin = 'https://certiprep.example';

describe('practice login destinations', () => {
  it('preserves the selected exam and the location of account features', () => {
    for (const path of ['/exam-details?exam=dva-c02-2', '/profile#practice-progress', '/admin-cert/audit']) {
      const { search } = new URL(loginPath(path), origin);
      expect(loginDestination(search, origin)?.href).toBe(origin + path);
    }
  });

  it('ignores external, malformed, and recursive login destinations', () => {
    for (const path of ['https://other.example/profile', '//other.example/profile', '/\\other.example/profile', '//[', '/login', '/not-a-route']) {
      const { search } = new URL(loginPath(path), origin);
      expect(loginDestination(search, origin)).toBeUndefined();
    }
  });
});
