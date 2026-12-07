import { describe, expect, it } from 'vitest';
import { APP_NAMES } from '../src/AppChecklist';
import { captureTarget, checkInReducer, createCheckIn, PHOTO_LIMIT, recentSystemPass, requiredPhotos, restoreCheckIn } from '../src/checkin-state';
import type { CheckInState, IdType } from '../src/checkin-state';
import { restoreState } from '../src/exam';
import bank from '../src/data/exams/saa-c03.json';

const now = 1_800_000_000_000;
const passed = { passed: true, date: new Date(now).toISOString(), checks: {} };
const photo = 'data:image/jpeg;base64,aGVsbG8=';
describe('check-in state machine', () => {
  it('requires both policies and the generated access code', () => {
    const initial = createCheckIn();
    expect(initial.code).toMatch(/^\d{3}-\d{3}-\d{3}$/);
    expect(checkInReducer(initial, { type: 'AGREE', admission: true, privacy: false })).toBe(initial);
    const code = checkInReducer(initial, { type: 'AGREE', admission: true, privacy: true });
    expect(code.step).toBe(1);
    expect(checkInReducer(code, { type: 'CODE', code: '000', result: passed, now })).toBe(code);
    expect(checkInReducer(code, { type: 'CODE', code: code.code, result: null, now }).step).toBe(2);
    expect(checkInReducer(code, { type: 'CODE', code: code.code.replace(/-/g, ''), result: passed, now }).step).toBe(3);
  });
  it('only skips a passing system test less than 24 hours old, never a future result', () => {
    expect(recentSystemPass(passed, now)).toBe(true);
    expect(recentSystemPass(passed, now + 86400000 - 1)).toBe(true);
    expect(recentSystemPass(passed, now + 86400000)).toBe(false);
    expect(recentSystemPass(passed, now - 1)).toBe(false);
    expect(recentSystemPass({ ...passed, passed: false }, now)).toBe(false);
    expect(recentSystemPass({ ...passed, date: 'invalid' }, now)).toBe(false);
    const state = { ...createCheckIn(), step: 2 };
    expect(checkInReducer(state, { type: 'SYSTEM_PASS', result: null, now })).toBe(state);
    expect(checkInReducer(state, { type: 'SYSTEM_PASS', result: passed, now }).step).toBe(3);
  });
  it('requires every prohibited app and prevents out-of-order transitions', () => {
    const state = { ...createCheckIn(), step: 3 };
    expect(checkInReducer(state, { type: 'APPS', closed: APP_NAMES.slice(1) })).toBe(state);
    expect(checkInReducer(state, { type: 'WEBCAM' })).toBe(state);
    expect(checkInReducer(state, { type: 'NEXT', now, waitSeconds: 20 })).toBe(state);
    const method = checkInReducer(state, { type: 'APPS', closed: APP_NAMES });
    expect(method.step).toBe(4);
    expect(checkInReducer(method, { type: 'WEBCAM' }).step).toBe(5);
  });
  it.each<IdType>(['passport', 'national-id', 'driver-licence'])('captures all required photos, retakes and completes %s check-in', idType => {
    let state: CheckInState = { ...createCheckIn(), step: 5, idType };
    for (const key of requiredPhotos(idType)) {
      expect(captureTarget(state)).toBe(key);
      state = checkInReducer(state, { type: 'PHOTO', key, data: photo });
    }
    expect(state.step).toBe(8);
    expect(Object.keys(state.photos)).toHaveLength(idType === 'passport' ? 6 : 7);
    state = checkInReducer(state, { type: 'NEXT', now, waitSeconds: 20 });
    expect(state.step).toBe(9);
    for (const key of requiredPhotos(idType)) {
      state = checkInReducer(state, { type: 'RETAKE', key });
      expect(captureTarget(state)).toBe(key);
      state = checkInReducer(state, { type: 'PHOTO', key, data: photo + 'new' });
      expect(state.step).toBe(9);
      expect(state.photos[key]).toBe(photo + 'new');
    }
    state = checkInReducer(state, { type: 'NEXT', now, waitSeconds: 20 });
    expect(state.step).toBe(10);
    state = checkInReducer(state, { type: 'NEXT', now, waitSeconds: 20 });
    expect(state.queueEnd).toBe(now + 20000);
    expect(checkInReducer(state, { type: 'APPROVE', now })).toBe(state);
    expect(checkInReducer(state, { type: 'APPROVE', now: now + 20000 }).step).toBe(12);
    expect(checkInReducer(state, { type: 'APPROVE', now, skip: true }).step).toBe(12);
  });
  it('rejects wrong capture slots, oversized photos and incomplete submissions', () => {
    const state = { ...createCheckIn(), step: 5 };
    expect(checkInReducer(state, { type: 'PHOTO', key: 'front', data: photo })).toBe(state);
    expect(checkInReducer(state, { type: 'PHOTO', key: 'headshot', data: 'data:image/png;base64,abc' })).toBe(state);
    expect(checkInReducer(state, { type: 'PHOTO', key: 'headshot', data: photo + 'a'.repeat(PHOTO_LIMIT) })).toBe(state);
    const review = { ...state, step: 9 };
    expect(checkInReducer(review, { type: 'NEXT', now, waitSeconds: 60 })).toBe(review);
  });
  it('clears both ID photos if the document type changes', () => {
    const state: CheckInState = { ...createCheckIn(), step: 6, idType: 'national-id', photos: { headshot: photo, 'id-front': photo } };
    const changed = checkInReducer(state, { type: 'ID_TYPE', idType: 'passport' });
    expect(changed.photos.headshot).toBe(photo);
    expect(changed.photos['id-front']).toBeUndefined();
    expect(captureTarget(changed)).toBe('id-front');
  });
  it('restores session data and resets corrupted or incomplete late-step sessions', () => {
    const state = { ...createCheckIn(), step: 6, photos: { headshot: photo } };
    expect(restoreCheckIn(JSON.stringify(state))).toEqual(state);
    for (const raw of [null, 'bad', '{}', JSON.stringify({ ...state, step: 9 }), JSON.stringify({ ...state, photos: { headshot: '<script>' } })]) {
      expect(restoreCheckIn(raw).step).toBe(0);
    }
    expect(restoreState(JSON.stringify({ version: 1, screen: 'checkin', attempt: null }), bank).screen).toBe('checkin');
  });
  it('clamps the simulated queue to 20–60 seconds', () => {
    const state: CheckInState = { ...createCheckIn(), step: 10, photos: Object.fromEntries(requiredPhotos('passport').map(key => [key, photo])) };
    expect(checkInReducer(state, { type: 'NEXT', now, waitSeconds: 0 }).queueEnd).toBe(now + 20000);
    expect(checkInReducer(state, { type: 'NEXT', now, waitSeconds: 100 }).queueEnd).toBe(now + 60000);
  });
});
