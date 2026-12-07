import { describe, expect, it } from 'vitest';
import demo from '../src/data/exams/demo-advanced.json';
import { examConfigs } from '../src/data/exams';
import { createAttempt, isComplete, isCorrect, restoreState, scoreAttempt } from '../src/exam';
import type { Question } from '../src/exam';
const bank = demo as Question[];
describe('advanced scoring', () => {
  for (const q of bank) it(`${q.id}: ${q.type} requires every correct response`, () => {
    expect(isCorrect(q,q.answer)).toBe(true);
    expect(isCorrect(q,[...q.answer].reverse())).toBe(true);
    expect(isComplete(q,q.answer)).toBe(true);
    expect(isCorrect(q,q.answer.slice(1))).toBe(false);
    expect(isCorrect(q,[...q.answer,'invalid'])).toBe(false);
    expect(isCorrect(q,['invalid',...q.answer.slice(1)])).toBe(false);
    expect(isCorrect(q)).toBe(false);
  });
  it('rejects duplicate row mappings and duplicate ordered positions', () => {
    expect(isComplete(bank[4],['r1:yes','r1:no'])).toBe(false);
    expect(isComplete(bank[2],['test:first','deploy:first','observe:third'])).toBe(false);
    expect(isCorrect(bank[1],['A','A'])).toBe(false);
  });
  it('restores mappings, settings and section locks, and scores each item once', () => {
    const a=createAttempt(bank,'Demo',1000,examConfigs[1]);
    expect(a.ids).toEqual(bank.map(q=>q.id));
    expect(a.deadline-a.startedAt).toBe(30*60000);
    a.answers=Object.fromEntries(bank.map(q=>[q.id,q.answer]));
    a.closedCases=['northwind'];a.current=9;
    const state={version:1,screen:'exam',attempt:a};
    expect(restoreState(JSON.stringify(state),bank,1001)).toEqual(state);
    expect(scoreAttempt(bank,a).correct).toBe(10);
    a.answers['demo-5']=['r1:yes'];
    expect(scoreAttempt(bank,a).correct).toBe(9);
    a.current=6;
    expect(restoreState(JSON.stringify({...state,attempt:a}),bank,1001).screen).toBe('review');
  });
});
