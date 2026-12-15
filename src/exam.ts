import { examConfigs, examPlan } from './data/exams/index.ts';
import type { ExamConfig } from './data/exams/index.ts';

export interface CaseScenario {
  title: string;
  sections: Record<string, string>;
}

export interface Question {
  id: string;
  stem: string;
  options: { key: string; text: string }[];
  answer: string[];
  multi?: boolean;
  type?: 'single' | 'multi' | 'dragdrop' | 'hotspot' | 'casestudy';
  items?: { key: string; text: string }[];
  targets?: { key: string; text: string }[];
  ordered?: boolean;
  rows?: { key: string; text: string; suffix?: string; options?: { key: string; text: string }[] }[];
  variant?: 'yesno' | 'dropdown';
  caseId?: string;
  scenario?: CaseScenario;
  explanation?: string;
  unscored?: boolean;
  references?: string[];
  domain?: string;
}

export type PresentedQuestion = Omit<Question, 'answer' | 'explanation' | 'unscored' | 'references'> & { requiredAnswers: number };

export function presentQuestion(q: Question): PresentedQuestion {
  const { id, stem, options, multi, items, targets, ordered, rows, variant, caseId, scenario, domain } = q;
  const labels = ({ key, text }: { key: string; text: string }) => ({ key, text });
  return {
    id, stem, multi, type: questionType(q), ordered, variant, caseId, scenario, domain, requiredAnswers: q.answer.length,
    options: options.map(labels), items: items?.map(labels), targets: targets?.map(labels),
    rows: rows?.map(({ key, text, suffix, options }) => ({ key, text, suffix, options: options?.map(labels) })),
  };
}

export type Screen = 'dashboard' | 'systemtest' | 'checkin' | 'testcenter' | 'history' | 'nda' | 'exam' | 'review' | 'report';
export type Delivery = 'onvue' | 'center';
export type ExamMode = 'exam' | 'practice';
export interface Attempt {
  incidents?: import('./proctor-rules').Incident[];
  revoked?: boolean;
  examId?: string;
  delivery?: Delivery;
  mode?: ExamMode;
  checkinMs?: number;
  closedCases?: string[];
  ids: string[];
  candidate: string;
  startedAt: number;
  deadline: number;
  answers: Record<string, string[]>;
  flagged: string[];
  current: number;
  completedAt?: number;
  timedOut?: boolean;
}
export interface SavedState { version: 1; screen: Screen; attempt: Attempt | null }
export const STORAGE_KEY = 'certiprep-vue.saa-c03.v1';
export const DURATION_MS = 130 * 60 * 1000;
export const QUESTION_COUNT = 65;

export function createAttempt(bank: Question[], candidate: string, now = Date.now(), config = examConfigs[0]): Attempt {
  const plan = examPlan(config, bank.length);
  if (!plan.count) throw new Error('This exam has no questions.');
  const ids = bank.map(q => q.id);
  for (let i = config.id === 'demo' ? 0 : ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return { examId: config.id, closedCases: [], ids: ids.slice(0, plan.count), candidate: candidate.trim() || 'Practice Candidate', startedAt: now, deadline: now + plan.minutes * 60000, answers: {}, flagged: [], current: 0 };
}

export const requiredAnswers = (q: Question | PresentedQuestion) => 'answer' in q ? q.answer.length : q.requiredAnswers;
export const questionType = (q: Question | PresentedQuestion) => q.type ?? (q.multi || requiredAnswers(q) > 1 ? 'multi' : 'single');
export function validAnswers(q: Question | PresentedQuestion, answer: string[]) {
  if (!answer.every(key => typeof key === 'string') || new Set(answer).size !== answer.length || answer.length > requiredAnswers(q)) return false;
  const type = questionType(q);
  if (type === 'dragdrop' || type === 'hotspot') {
    const keys = answer.map(a => a.split(':')[0]);
    if (new Set(keys).size !== keys.length) return false;
    if (type === 'dragdrop' && q.ordered && new Set(answer.map(a => a.split(':')[1])).size !== answer.length) return false;
    return answer.every(a => {
      const [key, value, extra] = a.split(':');
      if (extra !== undefined) return false;
      if (type === 'dragdrop') return q.items?.some(i => i.key === key) && q.targets?.some(t => t.key === value);
      const row = q.rows?.find(r => r.key === key);
      return row && (row.options ?? [{key:'yes'}, {key:'no'}]).some(o => o.key === value);
    });
  }
  return answer.every(key => q.options.some(o => o.key === key));
}
export const isComplete = (q: Question | PresentedQuestion, answer: string[] = []) => answer.length === requiredAnswers(q) && validAnswers(q, answer);
export const isCorrect = (q: Question, answer: string[] = []) => isComplete(q, answer) && q.answer.every(key => answer.includes(key));
export function describeAnswer(q: Question | PresentedQuestion, answer: string[] = []) {
  return answer.map(a => {
    const [key, value] = a.split(':');
    if (questionType(q) === 'dragdrop') return `${q.items?.find(i => i.key === key)?.text}: ${q.targets?.find(t => t.key === value)?.text}`;
    if (questionType(q) === 'hotspot') { const row = q.rows?.find(r => r.key === key); return `${row?.text}: ${row?.options?.find(o => o.key === value)?.text ?? value}`; }
    return `${key}. ${q.options.find(o => o.key === key)?.text ?? key}`;
  }).join('; ') || 'No answer';
}
export const remainingSeconds = (attempt: Attempt, now = Date.now()) => Math.max(0, Math.ceil((attempt.deadline - now) / 1000));
export const formatTime = (seconds: number) => `${Math.floor(seconds / 3600).toString().padStart(2, '0')}:${Math.floor(seconds / 60 % 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;

export function scoreAttempt(questions: Question[], attempt: Attempt, config: ExamConfig = examConfigs.find(c => c.id === attempt.examId) ?? examConfigs[0]) {
  const scored = questions.filter(q => !q.unscored);
  const correct = scored.filter(q => isCorrect(q, attempt.answers[q.id])).length;
  const scaled = Math.round(100 + 900 * correct / Math.max(1, scored.length));
  const domains: Record<string, { total: number; correct: number }> = {};
  for (const q of scored) {
    if (!q.domain) continue;
    domains[q.domain] ??= { total: 0, correct: 0 };
    domains[q.domain].total++;
    if (isCorrect(q, attempt.answers[q.id])) domains[q.domain].correct++;
  }
  const percent = percentCorrect(correct, scored.length);
  return { ...(scored.length !== questions.length ? { scoredCount: scored.length } : {}), correct, scaled, passed: config.passPercent ? percent >= config.passPercent : scaled >= config.passScore, domains };
}

// Reject stale or corrupt data rather than entering an unusable attempt.
export function restoreState(value: string | null, bank: Question[], now = Date.now(), bankSizes: Record<string, number> = {}): SavedState {
  const fresh: SavedState = { version: 1, screen: 'dashboard', attempt: null };
  if (!value) return fresh;
  try {
    const data = JSON.parse(value) as SavedState;
    if (data.version !== 1 || !['dashboard', 'systemtest', 'checkin', 'testcenter', 'history', 'nda', 'exam', 'review', 'report'].includes(data.screen)) return fresh;
    const a = data.attempt;
    if (!a) return { ...fresh, screen: ['nda', 'systemtest', 'checkin', 'testcenter', 'history'].includes(data.screen) ? data.screen : 'dashboard' };
    const config = examConfigs.find(c => c.id === (a.examId ?? 'saa-c03'));
    if (!config) return fresh;
    const plan = examPlan(config, bankSizes[config.id] ?? config.count);
    const byId = new Map(bank.map(q => [q.id, q]));
    if (!Array.isArray(a.ids) || a.ids.length !== plan.count || new Set(a.ids).size !== plan.count || a.ids.some(id => !byId.has(id))) return fresh;
    if (typeof a.candidate !== 'string' || !a.candidate.trim() || !Number.isInteger(a.current) || a.current < 0 || a.current >= a.ids.length) return fresh;
    if (!Number.isFinite(a.startedAt) || !Number.isFinite(a.deadline) || a.deadline - a.startedAt !== plan.minutes * 60000) return fresh;
    if (!a.answers || typeof a.answers !== 'object' || Array.isArray(a.answers) || !Array.isArray(a.flagged) || a.flagged.some(id => !a.ids.includes(id))) return fresh;
    for (const [id, choices] of Object.entries(a.answers)) {
      const q = byId.get(id);
      if (!a.ids.includes(id) || !q || !Array.isArray(choices) || !validAnswers(q, choices)) return fresh;
    }
    if (a.closedCases !== undefined && (!Array.isArray(a.closedCases) || a.closedCases.some(id => !bank.some(q => q.caseId === id)))) return fresh;
    if (data.screen === 'exam' && a.closedCases?.includes(byId.get(a.ids[a.current])?.caseId ?? '')) data.screen = 'review';
    if (a.completedAt !== undefined && (!Number.isFinite(a.completedAt) || a.completedAt < a.startedAt || a.completedAt > a.deadline)) return fresh;
    if (a.completedAt === undefined && now >= a.deadline) return { version: 1, screen: 'report', attempt: { ...a, completedAt: a.deadline, timedOut: true } };
    return { version: 1, attempt: a, screen: a.completedAt !== undefined ? (['dashboard', 'nda', 'systemtest', 'checkin', 'testcenter', 'history'].includes(data.screen) ? data.screen : 'report') : ['exam', 'review', 'dashboard', 'systemtest', 'history'].includes(data.screen) ? data.screen : 'exam' };
  } catch { return fresh; }
}

export const percentCorrect = (correct: number, total: number) => total ? Math.round(correct / total * 100) : 0;
