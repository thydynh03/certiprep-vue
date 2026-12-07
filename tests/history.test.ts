import { describe, expect, it } from 'vitest';
import { addEntry, HISTORY_CAP, HISTORY_KEY, parseHistory, readHistory, saveHistoryEntry, weakestDomains } from '../src/history';
import type { HistoryEntry } from '../src/history';

const entry = (i: number, over: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: `e${i}`, examId: 'clf-c02', examCode: 'CLF-C02', delivery: 'center', date: 1000 + i, score: 700, percent: 67, passed: true, timeUsedMs: 60000, checkinMs: 5000, incidents: 0, domains: { 'Cloud Concepts': { total: 4, correct: 3 } }, ...over });
function memory() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m }; }

describe('practice history storage', () => {
  it('ignores missing, corrupt and wrong-version data', () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('{not json')).toEqual([]);
    expect(parseHistory(JSON.stringify({ version: 99, entries: [entry(1)] }))).toEqual([]);
    expect(parseHistory(JSON.stringify([entry(1)]))).toEqual([]);
  });
  it('drops invalid entries but keeps valid ones', () => {
    const raw = JSON.stringify({ version: 1, entries: [entry(1), { ...entry(2), delivery: 'moon' }, { ...entry(3), score: -1 }, null, entry(4)] });
    expect(parseHistory(raw).map(e => e.id)).toEqual(['e1', 'e4']);
  });
  it('replaces by id and caps at 100 newest', () => {
    let list: HistoryEntry[] = [];
    for (let i = 0; i < 120; i++) list = addEntry(list, entry(i));
    expect(list.length).toBe(HISTORY_CAP);
    expect(list[0].id).toBe('e20');
    list = addEntry(list, entry(119, { score: 900 }));
    expect(list.length).toBe(HISTORY_CAP);
    expect(list.at(-1)?.score).toBe(900);
  });
  it('saves and reads through storage, surviving storage errors', () => {
    const s = memory();
    expect(saveHistoryEntry(entry(1), s)).toBe(true);
    expect(saveHistoryEntry(entry(1), s)).toBe(true);
    expect(JSON.parse(s.m.get(HISTORY_KEY)!).version).toBe(1);
    expect(readHistory(s)).toHaveLength(1);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(readHistory(broken)).toEqual([]);
    expect(saveHistoryEntry(entry(2), broken)).toBe(false);
  });
  it('ranks weakest domains across attempts', () => {
    const weak = weakestDomains([entry(1, { domains: { A: { total: 2, correct: 2 }, B: { total: 4, correct: 1 } } }), entry(2, { domains: { B: { total: 4, correct: 1 }, C: { total: 0, correct: 0 } } })]);
    expect(weak.map(d => d.domain)).toEqual(['B', 'A']);
    expect(weak[0].accuracy).toBe(25);
  });
});
