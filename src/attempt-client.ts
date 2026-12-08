import { accountRequest } from './account-client';
import type { Attempt, Delivery, PresentedQuestion, Question, scoreAttempt } from './exam';
import type { HistoryEntry } from './history';
import type { Incident } from './proctor-rules';
import type { ExamConfig } from './data/exams';

type GradedStatus = 'submitted' | 'expired' | 'revoked';
type SnapshotBase = { id: string; revision: number; attempt: Attempt; config: ExamConfig; serverNow: number };
export type ExamSnapshot = SnapshotBase & (
  { status: 'active'; questions: PresentedQuestion[] } |
  { status: GradedStatus; questions: Question[]; score: ReturnType<typeof scoreAttempt> }
);
type ActiveExam = Extract<ExamSnapshot, { status: 'active' }>;
type ProgressUpdate = Omit<ActiveExam, 'questions'> | Exclude<ExamSnapshot, ActiveExam>;
export type SavedHistory = HistoryEntry & { source: 'server' | 'legacy'; status?: GradedStatus };
export type ExamAction = { type: 'answer'; questionId: string; choices: string[] }
  | { type: 'flag'; questionId: string; flagged: boolean }
  | { type: 'navigate'; current?: number; leaveCase?: boolean; review?: boolean }
  | { type: 'incident'; kind: Incident['kind'] };

export const getExamCatalog = (signal?: AbortSignal) => accountRequest<{ banks: { examId: string; count: number }[] }>('/api/exams', { signal });
export const getActiveAttempt = (signal?: AbortSignal) => accountRequest<{ attempt: ExamSnapshot | null }>('/api/attempts/active', { signal });
export const getExamHistory = () => accountRequest<{ entries: SavedHistory[] }>('/api/attempts/history');
export const importHistory = (entries: HistoryEntry[]) => accountRequest<{ imported: number }>('/api/attempts/import', { body: { entries } });
export const startExam = (body: { examId: string; delivery: Delivery; agreement: boolean; strict: boolean; checkinMs?: number }) => accountRequest<ExamSnapshot>('/api/attempts', { body });
const pathFor = (id: string) => `/api/attempts/${encodeURIComponent(id)}`;
export const getAttempt = (id: string, signal?: AbortSignal) => accountRequest<ExamSnapshot>(pathFor(id), { signal });
export async function changeAttempt(current: ActiveExam, action: ExamAction): Promise<ExamSnapshot> {
  const next = await accountRequest<ProgressUpdate>(`${pathFor(current.id)}/actions?view=progress`, { body: { revision: current.revision, ...action } });
  return next.status === 'active' ? { ...next, questions: current.questions } : next;
}
export const submitAttempt = (id: string, revision: number) => accountRequest<ExamSnapshot>(`${pathFor(id)}/submit`, { body: { revision } });
