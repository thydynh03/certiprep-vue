import { describe, expect, it } from 'vitest';
import { reviewSets } from '../src/data/exams';
import { practiceBanks } from '../src/data/exams/banks';
import { bankReleases, latestRelease } from '../src/data/exams/release-notes';
import { presentQuestion } from '../src/exam';
import type { Question } from '../src/exam';

const sets = reviewSets.map(config => ({ config, bank: practiceBanks[config.id] as Question[] }));
const all = sets.flatMap(set => set.bank);
const stemEndsWithCount = (stem: string) => /\(Select (TWO|THREE)\.\)$/.exec(stem)?.[1];

describe.each(sets)('$config.id', ({ config, bank }) => {
  it('is a full-length exam weighted like the SAA-C03 guide', () => {
    expect(bank.length).toBe(config.count);
    // Guide weights are 30/26/24/20 percent. Each set may drift by three questions per domain.
    config.domains.forEach((domain, i) => {
      const count = bank.filter(q => q.domain === domain).length;
      expect(Math.abs(count - [20, 17, 15, 13][i]), `${domain}: ${count}`).toBeLessThanOrEqual(3);
    });
  });

  it('does not give answers away by position', () => {
    const single = bank.filter(q => q.answer.length === 1);
    for (const key of ['A', 'B', 'C', 'D']) {
      const share = single.filter(q => q.answer[0] === key).length / single.length;
      expect(share, key).toBeGreaterThan(0.12);
      expect(share, key).toBeLessThan(0.38);
    }
  });
});

describe('SAA-C03 review sets', () => {
  it('states how many answers to pick and offers three distractors', () => {
    for (const q of all) {
      expect(q.options.length, q.id).toBe(q.answer.length + 3);
      expect(new Set(q.options.map(o => o.text)).size, q.id).toBe(q.options.length);
      expect(stemEndsWithCount(q.stem), q.id).toBe({ 1: undefined, 2: 'TWO', 3: 'THREE' }[q.answer.length]);
    }
  });

  it('explains every option in Vietnamese and links AWS documentation', () => {
    for (const q of all) {
      expect(q.explanation, q.id).toMatch(new RegExp(`^Đáp án ${q.answer.join(', ')}`));
      for (const { key } of q.options) if (!q.answer.includes(key)) expect(q.explanation, q.id).toContain(`${key} —`);
      expect(q.references?.length, q.id).toBeGreaterThan(0);
      for (const url of q.references!) expect(url, q.id).toMatch(/^https:\/\/(docs\.)?aws\.amazon\.com\//);
      expect(presentQuestion(q)).not.toHaveProperty('references');
    }
  });

  it('never repeats a question, inside the sets or against older SAA-C03 banks', () => {
    const others = Object.entries(practiceBanks).filter(([id]) => id.startsWith('saa-c03') && !id.includes('-review-'));
    const older = new Set(others.flatMap(([, bank]) => (bank as Question[]).map(q => q.stem.trim())));
    expect(new Set(all.map(q => q.stem)).size).toBe(all.length);
    expect(all.filter(q => older.has(q.stem.trim())).map(q => q.id)).toEqual([]);
  });
});

describe('release notes', () => {
  it('lists the newest release first and counts every bank once', () => {
    expect(bankReleases.map(r => r.date)).toEqual([...bankReleases.map(r => r.date)].sort().reverse());
    expect(latestRelease).toBe(bankReleases[0]);
    for (const set of reviewSets) expect(latestRelease.entries.map(e => e.id)).toContain(set.id);
    const ids = bankReleases.flatMap(r => r.entries.map(e => e.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const release of bankReleases) {
      expect(release.totalBanks).toBe(release.entries.length);
      expect(release.totalQuestions).toBe(release.entries.reduce((sum, e) => sum + e.totalQuestions, 0));
    }
  });
});
