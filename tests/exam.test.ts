import { describe, expect, it } from 'vitest';
import bank from '../src/data/exams/saa-c03.json';
import { createAttempt, DURATION_MS, formatTime, isComplete, isCorrect, remainingSeconds, restoreState, scoreAttempt } from '../src/exam';
import type { Question } from '../src/exam';

describe('original SAA-C03 bank', () => {
  it('has unique, valid questions and answer keys', () => {
    expect(bank.length).toBe(65);
    expect(bank.some(q => /\/\/IMG\/\//.test(q.stem + q.options.map(o => o.text).join('')))).toBe(false);
    expect(new Set(bank.map(q => q.id)).size).toBe(bank.length);
    expect(new Set(bank.map(q => q.stem)).size).toBe(bank.length);
    for (const q of bank) {
      expect(q.options.length).toBeGreaterThan(1);
      expect(q.options.every(o => o.key && o.text)).toBe(true);
      expect(q.answer.every(key => q.options.some(o => o.key === key))).toBe(true);
      expect(q.multi === true).toBe(q.answer.length > 1);
    }
  });
});

describe('exam session', () => {
  it('samples 65 unique questions without mutating the bank', () => {
    const before = bank.map(q => q.id);
    const attempt = createAttempt(bank, ' Candidate ', 1000);
    expect(new Set(attempt.ids).size).toBe(65);
    expect(attempt.ids.every(id => before.includes(id))).toBe(true);
    expect(attempt.candidate).toBe('Candidate');
    expect(attempt.deadline).toBe(1000 + DURATION_MS);
    expect(bank.map(q => q.id)).toEqual(before);
    expect(createAttempt(bank, 'Candidate').ids).not.toEqual(attempt.ids);
  });
  it('uses a deadline that keeps running across reloads', () => {
    const a = createAttempt(bank, 'Candidate', 1000);
    expect(remainingSeconds(a, 1000)).toBe(7800);
    expect(remainingSeconds(a, 61_000)).toBe(7740);
    expect(remainingSeconds(a, a.deadline + 1000)).toBe(0);
    expect(formatTime(7800)).toBe('02:10:00');
    expect(formatTime(59)).toBe('00:00:59');
  });
  it('restores navigation, selections, flags, and deadline', () => {
    const a = createAttempt(bank, 'Candidate', 1000);
    const q = bank.find(q => q.id === a.ids[0])!;
    a.answers[q.id] = [q.options[0].key];
    a.flagged = [q.id];
    a.current = 3;
    const saved = { version: 1, screen: 'review', attempt: a };
    expect(restoreState(JSON.stringify(saved), bank, 61_000)).toEqual(saved);
    const expired = restoreState(JSON.stringify(saved), bank, a.deadline);
    expect(expired.screen).toBe('report');
    expect(expired.attempt?.timedOut).toBe(true);
    expect(expired.attempt?.completedAt).toBe(a.deadline);
    expect(expired.attempt?.answers).toEqual(a.answers);
  });
  it('rejects malformed, obsolete, and tampered sessions safely', () => {
    for (const value of ['broken json', 'null', '{}', '{"version": 9}', JSON.stringify({ version: 1, screen: 'exam', attempt: { ids: [] } })]) {
      expect(restoreState(value, bank).screen).toBe('dashboard');
    }
    const a = createAttempt(bank, 'Candidate', 1000);
    a.answers[a.ids[0]] = ['Z'];
    expect(restoreState(JSON.stringify({ version: 1, screen: 'exam', attempt: a }), bank, 1001).attempt).toBeNull();
  });
});

describe('scoring', () => {
  const q: Question = { id: 'fixture', stem: 'Pick two', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }, { key: 'C', text: 'c' }], answer: ['A', 'C'], multi: true, domain: 'Security' };
  it('requires the exact answer set with no partial credit', () => {
    expect(isComplete(q, ['A'])).toBe(false);
    expect(isCorrect(q, ['C', 'A'])).toBe(true);
    expect(isCorrect(q, ['A'])).toBe(false);
    expect(isCorrect(q, ['A', 'B', 'C'])).toBe(false);
    expect(isCorrect(q)).toBe(false);
  });
  it('scales from 100 to 1000 and computes domain breakdowns', () => {
    const a = createAttempt(bank, 'Candidate');
    expect(scoreAttempt([q], a).scaled).toBe(100);
    a.answers[q.id] = ['C', 'A'];
    expect(scoreAttempt([q], a)).toEqual({ correct: 1, scaled: 1000, passed: true, domains: { Security: { total: 1, correct: 1 } } });
  });
  it('uses the requested 720 passing threshold', () => {
    const a = createAttempt(bank, 'Candidate');
    const selected = a.ids.map(id => bank.find(q => q.id === id)!);
    for (const q of selected.slice(0, 44)) a.answers[q.id] = q.answer;
    expect(scoreAttempt(selected, a).passed).toBe(false);
    a.answers[selected[44].id] = selected[44].answer;
    expect(scoreAttempt(selected, a).passed).toBe(true);
  });
});
