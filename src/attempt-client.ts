import { accountRequest } from './account-client';
import type { Attempt, Delivery, ExamMode, PresentedQuestion, Question, scoreAttempt } from './exam';
import type { HistoryEntry } from './history';
import type { Incident } from './proctor-rules';
import type { ExamConfig } from './data/exams';

type GradedStatus = 'submitted' | 'expired' | 'revoked';
type SnapshotBase = { id: string; revision: number; attempt: Attempt; config: ExamConfig; serverNow: number };
export type ExamSnapshot = SnapshotBase & (
  { status: 'active'; questions: PresentedQuestion[]; revealed?: Record<string, { answer: string[]; explanation?: string }> } |
  { status: GradedStatus; questions: Question[]; score: ReturnType<typeof scoreAttempt> }
);
type ActiveExam = Extract<ExamSnapshot, { status: 'active' }>;
type ProgressUpdate = Omit<ActiveExam, 'questions'> | Exclude<ExamSnapshot, ActiveExam>;
export type SavedHistory = HistoryEntry & { source: 'server' | 'legacy'; status?: GradedStatus };
export type ExamAction = { type: 'answer'; questionId: string; choices: string[] }
  | { type: 'flag'; questionId: string; flagged: boolean }
  | { type: 'navigate'; current?: number; leaveCase?: boolean; review?: boolean }
  | { type: 'incident'; kind: Incident['kind'] };

const CATALOG_TTL_MS = 5 * 60 * 1000;
const HISTORY_TTL_MS = 30 * 1000;

let cacheEpoch = 0;
let catalogCache: { data: { banks: { examId: string; count: number }[] }; at: number } | null = null;
let catalogInFlight: Promise<{ banks: { examId: string; count: number }[] }> | null = null;
let historyCache: { data: { entries: SavedHistory[] }; at: number } | null = null;
let historyInFlight: Promise<{ entries: SavedHistory[] }> | null = null;

export function clearAttemptClientCaches() {
  cacheEpoch += 1;
  catalogCache = null;
  catalogInFlight = null;
  historyCache = null;
  historyInFlight = null;
}

export async function getExamCatalog(): Promise<{ banks: { examId: string; count: number }[] }> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.data;
  if (!catalogInFlight) {
    const epoch = cacheEpoch;
    const req = accountRequest<{ banks: { examId: string; count: number }[] }>('/api/exams')
      .then(data => {
        if (epoch === cacheEpoch) catalogCache = { data, at: Date.now() };
        return data;
      })
      .finally(() => { if (catalogInFlight === req) catalogInFlight = null; });
    catalogInFlight = req;
  }
  return catalogInFlight;
}

export const getActiveAttempt = (signal?: AbortSignal) => accountRequest<{ attempt: ExamSnapshot | null }>('/api/attempts/active', { signal });

export async function getExamHistory(force = false): Promise<{ entries: SavedHistory[] }> {
  if (!force && historyCache && Date.now() - historyCache.at < HISTORY_TTL_MS) return historyCache.data;
  if (force || !historyInFlight) {
    const epoch = cacheEpoch;
    const req = accountRequest<{ entries: SavedHistory[] }>('/api/attempts/history')
      .then(data => {
        if (epoch === cacheEpoch) historyCache = { data, at: Date.now() };
        return data;
      })
      .finally(() => { if (historyInFlight === req) historyInFlight = null; });
    historyInFlight = req;
    return req;
  }
  return historyInFlight;
}

export async function importHistory(entries: HistoryEntry[]) {
  const result = await accountRequest<{ imported: number }>('/api/attempts/import', { body: { entries } });
  historyCache = null;
  return result;
}

export const requestExamQuota = (note?: string) => accountRequest<{ requested: boolean }>('/api/attempts/quota-request', { body: { note } });

export const startExam = (body: { examId: string; delivery: Delivery; mode?: ExamMode; agreement: boolean; strict: boolean; checkinMs?: number; turnstileToken?: string }) => accountRequest<ExamSnapshot>('/api/attempts', { body });
const pathFor = (id: string) => `/api/attempts/${encodeURIComponent(id)}`;
export const getAttempt = (id: string, signal?: AbortSignal) => accountRequest<ExamSnapshot>(pathFor(id), { signal });
export async function changeAttempt(current: ActiveExam, action: ExamAction): Promise<ExamSnapshot> {
  const next = await accountRequest<ProgressUpdate>(`${pathFor(current.id)}/actions?view=progress`, { body: { revision: current.revision, ...action } });
  if (next.status !== 'active') {
    historyCache = null;
    return next;
  }
  return { ...next, questions: current.questions };
}
export async function submitAttempt(id: string, revision: number) {
  const result = await accountRequest<ExamSnapshot>(`${pathFor(id)}/submit`, { body: { revision } });
  historyCache = null;
  return result;
}
