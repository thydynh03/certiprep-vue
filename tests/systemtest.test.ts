import { describe, expect, it } from 'vitest';
import { calculateMbps, cameraStatus, combineStatuses, latencyStats, screenStatus, speedStatus } from '../src/systemtest-helpers';
import { createAttempt, restoreState } from '../src/exam';
import bank from '../src/data/exams/saa-c03.json';

describe('system test measurements', () => {
  it('converts bytes and milliseconds to decimal Mbps', () => {
    expect(calculateMbps(750_000, 1000)).toBe(6);
    expect(calculateMbps(250_000, 1000)).toBe(2);
    expect(calculateMbps(8 * 1024 * 1024, 2000)).toBeCloseTo(33.554432);
  });
  it.each([[0, 100], [-1, 100], [1, 0], [1, -1], [NaN, 10], [1, Infinity]])('rejects invalid measurement (%s, %s)', (bytes, time) => {
    expect(calculateMbps(bytes, time)).toBe(0);
  });
  it('includes the exact speed thresholds and rejects unknown values', () => {
    expect(speedStatus(6, 'download')).toBe('pass');
    expect(speedStatus(5.999, 'download')).toBe('fail');
    expect(speedStatus(2, 'upload')).toBe('pass');
    expect(speedStatus(1.999, 'upload')).toBe('fail');
    expect(speedStatus(Infinity, 'download')).toBe('fail');
    expect(speedStatus(NaN, 'upload')).toBe('fail');
  });
  it('checks both camera dimensions', () => {
    expect(cameraStatus(640, 480)).toBe('pass');
    expect(cameraStatus(1920, 1080)).toBe('pass');
    expect(cameraStatus(639, 480)).toBe('fail');
    expect(cameraStatus(640, 479)).toBe('fail');
    expect(cameraStatus(NaN, 480)).toBe('fail');
  });
  it('requires screen dimensions and distinguishes unknown monitor detection', () => {
    expect(screenStatus(1024, 768, false)).toBe('pass');
    expect(screenStatus(1023, 768, false)).toBe('fail');
    expect(screenStatus(1024, 767, false)).toBe('fail');
    expect(screenStatus(1920, 1080, true)).toBe('fail');
    expect(screenStatus(1920, 1080)).toBe('warn');
    expect(screenStatus(NaN, 1080, false)).toBe('fail');
  });
  it('requires all checks to finish and all to pass for a passed summary', () => {
    expect(combineStatuses(['pass', 'pass'])).toBe('pass');
    expect(combineStatuses(['pass', 'warn'])).toBe('warn');
    expect(combineStatuses(['warn', 'fail'])).toBe('fail');
    expect(combineStatuses(['fail', 'running'])).toBe('running');
    expect(combineStatuses(['pass', 'pending'])).toBe('pending');
    expect(combineStatuses([])).toBe('pending');
  });
  it('uses mean round trip and mean absolute successive difference for jitter', () => {
    expect(latencyStats([10, 20, 10, 30, 20])).toEqual({ latency: 18, jitter: 12.5 });
    expect(latencyStats([10])).toEqual({ latency: 10, jitter: 0 });
    expect(latencyStats([])).toEqual({ latency: 0, jitter: 0 });
  });
  it('restores the systemtest screen without losing an exam attempt', () => {
    const attempt = createAttempt(bank, 'Candidate', 1000);
    const saved = { version: 1, screen: 'systemtest', attempt };
    expect(restoreState(JSON.stringify(saved), bank, 2000)).toEqual(saved);
    expect(restoreState(JSON.stringify({ ...saved, attempt: null }), bank, 2000).screen).toBe('systemtest');
    expect(restoreState(JSON.stringify(saved), bank, attempt.deadline).screen).toBe('report');
  });
});
