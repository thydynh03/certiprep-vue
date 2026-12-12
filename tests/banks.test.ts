import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import demo from '../src/data/exams/demo-advanced.json';
import importedManifest from '../src/data/exams/imported-manifest.json';
import { examConfigs, examPlan } from '../src/data/exams';
import { practiceBanks } from '../src/data/exams/banks';
import { createAttempt, isCorrect, questionType, restoreState, scoreAttempt, validAnswers } from '../src/exam';
import type { Question } from '../src/exam';

const banks = Object.entries(practiceBanks) as [string, Question[]][];

describe.each(banks)('practice bank %s', (id, bank) => {
  const config = examConfigs.find(c => c.id === id)!;
  it('has a matching exam config with official domains', () => {
    expect(config).toBeDefined();
    expect(config.domains?.length).toBeGreaterThan(0);
  });
  it('has at least 25 valid, explained questions with unique ids', () => {
    expect(bank.length).toBeGreaterThanOrEqual(25);
    expect(new Set(bank.map(q => q.id)).size).toBe(bank.length);
    expect(new Set(bank.map(q => q.stem)).size).toBe(bank.length);
    for (const q of bank) {
      expect(q.explanation?.trim().length, q.id).toBeGreaterThan(20);
      expect(config.domains, q.id).toContain(q.domain);
      expect(q.answer.length, q.id).toBeGreaterThan(0);
      expect(validAnswers(q, q.answer), q.id).toBe(true);
      expect(isCorrect(q, q.answer), q.id).toBe(true);
      const type = questionType(q);
      if (type === 'single' || type === 'multi') {
        expect(q.options.length, q.id).toBeGreaterThanOrEqual(3);
        expect(new Set(q.options.map(o => o.key)).size, q.id).toBe(q.options.length);
        expect(q.answer.every(k => q.options.some(o => o.key === k)), q.id).toBe(true);
        if (q.answer.length > 1) expect(q.multi, q.id).toBe(true);
      }
    }
  });
  it('covers every domain and mixes single and multiple response', () => {
    expect(new Set(bank.map(q => q.domain))).toEqual(new Set(config.domains));
    expect(bank.some(q => questionType(q) === 'single')).toBe(true);
    expect(bank.some(q => questionType(q) === 'multi')).toBe(true);
  });
});

describe('cross-bank rules', () => {
  it('uses globally unique ids', () => {
    const all = [...banks.flatMap(([, b]) => b), ...(demo as Question[])];
    expect(new Set(all.map(q => q.id)).size).toBe(all.length);
  });
  it('Azure banks include hotspot and drag-and-drop items', () => {
    for (const id of ['az-900', 'ai-900']) {
      const types = (practiceBanks[id] as Question[]).map(questionType);
      expect(types).toContain('hotspot');
      expect(types).toContain('dragdrop');
    }
  });
  it('uses all questions and scales time when the bank is smaller than the exam', () => {
    const config = examConfigs.find(c => c.id === 'az-900')!;
    expect(examPlan(config, 26)).toEqual({ count: 26, minutes: Math.round(45 * 26 / 40), scaled: true });
    expect(examPlan(config, 80)).toEqual({ count: 40, minutes: 45, scaled: false });
    const bank = practiceBanks['az-900'] as Question[];
    const attempt = createAttempt(bank, 'A', 1000, config);
    expect(attempt.ids.length).toBe(bank.length);
    expect(attempt.deadline - attempt.startedAt).toBe(examPlan(config, bank.length).minutes * 60000);
    const restored = restoreState(JSON.stringify({ version: 1, screen: 'exam', attempt }), bank, 2000, { 'az-900': bank.length });
    expect(restored.attempt?.ids).toEqual(attempt.ids);
  });
  it('applies the percent pass rule for Cloud Digital Leader', () => {
    const config = examConfigs.find(c => c.id === 'gcp-cdl')!;
    const bank = practiceBanks['gcp-cdl'] as Question[];
    const attempt = createAttempt(bank, 'A', 1000, config);
    const qs = attempt.ids.map(id => bank.find(q => q.id === id)!);
    const need = Math.ceil(qs.length * 0.7);
    const answers = Object.fromEntries(qs.slice(0, need).map(q => [q.id, q.answer]));
    expect(scoreAttempt(qs, { ...attempt, answers }).passed).toBe(true);
    const fewer = Object.fromEntries(qs.slice(0, need - 2).map(q => [q.id, q.answer]));
    expect(scoreAttempt(qs, { ...attempt, answers: fewer }).passed).toBe(false);
  });
});

describe('imported exam banks', () => {
  it('validates schema invariants across all imported banks with globally unique ids', () => {
    const allIds = new Set([
      ...banks.flatMap(([, b]) => b.map(q => q.id)),
      ...(demo as Question[]).map(q => q.id),
    ]);
    expect(importedManifest.length).toBeGreaterThanOrEqual(100);
    for (const entry of importedManifest) {
      const config = examConfigs.find(c => c.id === entry.id);
      expect(config, entry.id).toBeDefined();
      expect(config!.domains?.length, entry.id).toBeGreaterThan(0);
      const bank = JSON.parse(readFileSync(join(process.cwd(), 'src', 'data', 'exams', `${entry.id}.json`), 'utf8')) as Question[];
      expect(bank.length, entry.id).toBe(entry.totalQuestions);
      expect(bank.length, entry.id).toBeGreaterThan(0);
      expect(new Set(bank.map(q => q.stem)).size, entry.id).toBe(bank.length);
      for (const q of bank) {
        expect(allIds.has(q.id), `duplicate id ${q.id}`).toBe(false);
        allIds.add(q.id);
        expect(q.explanation?.trim().length, q.id).toBeGreaterThan(20);
        expect(config!.domains, q.id).toContain(q.domain);
        expect(q.options.length, q.id).toBeGreaterThanOrEqual(3);
        expect(new Set(q.options.map(o => o.key)).size, q.id).toBe(q.options.length);
        expect(q.answer.length, q.id).toBeGreaterThan(0);
        expect(validAnswers(q, q.answer), q.id).toBe(true);
        expect(isCorrect(q, q.answer), q.id).toBe(true);
        if (q.answer.length > 1) expect(q.multi, q.id).toBe(true);
      }
    }
  });
});
