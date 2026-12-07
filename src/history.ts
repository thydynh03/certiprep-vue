import type { Delivery } from './exam';

export const HISTORY_KEY = 'certiprep-vue.history';
export const HISTORY_VERSION = 1;
export const HISTORY_CAP = 100;

export interface HistoryEntry {
  id: string;
  examId: string;
  examCode: string;
  delivery: Delivery;
  date: number;
  score: number;
  percent: number;
  passed: boolean;
  timeUsedMs: number;
  checkinMs: number;
  incidents: number;
  domains: Record<string, { total: number; correct: number }>;
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function isEntry(v: unknown): v is HistoryEntry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  if (typeof e.id !== 'string' || typeof e.examId !== 'string' || typeof e.examCode !== 'string') return false;
  if (e.delivery !== 'onvue' && e.delivery !== 'center') return false;
  if (![e.date, e.score, e.percent, e.timeUsedMs, e.checkinMs, e.incidents].every(num) || typeof e.passed !== 'boolean') return false;
  if (!e.domains || typeof e.domains !== 'object' || Array.isArray(e.domains)) return false;
  return Object.values(e.domains as Record<string, unknown>).every(d => !!d && typeof d === 'object' && num((d as Record<string, unknown>).total) && num((d as Record<string, unknown>).correct));
}

/** Parse stored history; drops invalid entries and ignores corrupt or unknown-version data. */
export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as { version?: unknown; entries?: unknown };
    if (data?.version !== HISTORY_VERSION || !Array.isArray(data.entries)) return [];
    return data.entries.filter(isEntry).slice(-HISTORY_CAP);
  } catch { return []; }
}

/** Adds or replaces an entry by id, keeps date order and the newest HISTORY_CAP entries. */
export function addEntry(entries: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [...entries.filter(e => e.id !== entry.id), entry].sort((a, b) => a.date - b.date).slice(-HISTORY_CAP);
}

export function readHistory(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): HistoryEntry[] {
  try { return parseHistory(storage?.getItem(HISTORY_KEY) ?? null); } catch { return []; }
}

export function saveHistoryEntry(entry: HistoryEntry, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): boolean {
  try {
    if (!storage) return false;
    storage.setItem(HISTORY_KEY, JSON.stringify({ version: HISTORY_VERSION, entries: addEntry(readHistory(storage), entry) }));
    return true;
  } catch { return false; }
}

/** Aggregates domain accuracy across entries, weakest first. */
export function weakestDomains(entries: HistoryEntry[], limit = 5) {
  const totals: Record<string, { total: number; correct: number; exams: Set<string> }> = {};
  for (const e of entries) for (const [name, d] of Object.entries(e.domains)) {
    totals[name] ??= { total: 0, correct: 0, exams: new Set() };
    totals[name].total += d.total; totals[name].correct += d.correct; totals[name].exams.add(e.examCode);
  }
  return Object.entries(totals).filter(([, d]) => d.total > 0)
    .map(([domain, d]) => ({ domain, exams: [...d.exams].join(', '), total: d.total, correct: d.correct, accuracy: Math.round(d.correct / d.total * 100) }))
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total).slice(0, limit);
}
