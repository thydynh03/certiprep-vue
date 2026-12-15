import { expect, it } from 'vitest';
import { sapSets } from '../src/data/exams';
import { practiceBanks } from '../src/data/exams/banks';
import { createAttempt, presentQuestion, scoreAttempt } from '../src/exam';
import type { Question } from '../src/exam';

type Item = Question & { skill: string; decisions: string; difficulty: string; references: string[] };
const sets = sapSets.map(config => practiceBanks[config.id] as Item[]);
const questions = sets.flat();
const domains = (items: Item[]) => sapSets[0].domains.map(d => items.filter(q => q.domain === d).length);

it('covers the SAP-C03 blueprint without repeated decisions, stems or choice sets', () => {
  expect(questions.length).toBe(500);
  expect(domains(questions)).toEqual([125,125,75,75,100]);
  expect(new Set(questions.map(q => q.skill)).size).toBe(115);
  expect(new Set(questions.map(q => q.decisions)).size).toBe(500);
  expect(new Set(questions.map(q => q.stem)).size).toBe(500);
  expect(new Set(questions.map(q => q.options.map(o => o.text).sort().join('|'))).size).toBe(500);
  expect([1,2,3].map(n => questions.filter(q => q.answer.length === n).length)).toEqual([350,120,30]);
  expect(['M','H','X'].map(d => questions.filter(q => q.difficulty === d).length)).toEqual([100,275,125]);
  for (const q of questions) {
    expect(q.options.length).toBe(q.answer.length + 3);
    expect(new Set(q.options.map(o => o.text)).size).toBe(q.options.length);
    expect(q.references[0]).toContain('solutions-architect-professional-03-domain' + q.skill[0]);
    expect(q.explanation).toContain('Đáp án ' + q.answer.join(', '));
    for (const option of q.options) if (!q.answer.includes(option.key)) expect(q.explanation).toContain(option.key + ' —');
  }
});

it('excludes hidden trial items from grading and never discloses them during an attempt', () => {
  expect(domains(sets.slice(0,4).flat().filter(q => !q.unscored))).toEqual([65,65,39,39,52]);
  sets.forEach((bank, index) => {
    const config = sapSets[index];
    const attempt = createAttempt(bank, 'Tester', 0, config);
    const scored = bank.filter(q => !q.unscored);
    expect(bank.length).toBe(config.count);
    expect(scored.length).toBe(index < 4 ? 65 : 50);
    if (index < 4) expect(new Set(scored.map(q => q.skill.slice(0,3))).size).toBe(21);
    for (const q of bank) {
      const view = presentQuestion(q);
      expect(view).not.toHaveProperty('unscored');
      expect(view).not.toHaveProperty('decisions');
      expect(view).not.toHaveProperty('answer');
      expect(view).not.toHaveProperty('references');
    }
    attempt.answers = Object.fromEntries(scored.map(q => [q.id, q.answer]));
    const result = scoreAttempt(bank, attempt, config);
    expect(result.correct).toBe(scored.length);
    expect(result.scaled).toBe(1000);
    expect(Object.values(result.domains).reduce((sum,d) => sum + d.total, 0)).toBe(scored.length);
    attempt.answers = Object.fromEntries(bank.filter(q => q.unscored).map(q => [q.id, q.answer]));
    expect(scoreAttempt(bank, attempt, config).correct).toBe(0);
  });
});
