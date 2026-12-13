import { useEffect, useRef, useState } from 'react';
import { accountRequest } from './account-client';
import { getAttempt, getExamHistory, type ExamSnapshot, type SavedHistory } from './attempt-client';
import { examConfigs } from './data/exams';
import { describeAnswer, isComplete, isCorrect, type Question } from './exam';
import AdvancedQuestion from './AdvancedQuestion';
import { useI18n } from './i18n';
import { SWIPELATE_URL } from './Announcements';

type SavedExam = { examId: string; savedAt: number };

export function useSavedExams(enabled: boolean) {
  const [entries, setEntries] = useState<SavedExam[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled || entries) return;
    const controller = new AbortController();
    accountRequest<{ entries: SavedExam[] }>('/api/saved-exams', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setEntries(result.entries);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [enabled, entries, revision]);

  async function setSaved(examId: string, saved: boolean) {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      await accountRequest('/api/saved-exams', { body: { examId, saved } });
      setEntries(previous => {
        const others = (previous ?? []).filter(entry => entry.examId !== examId);
        return saved ? [{ examId, savedAt: Date.now() }, ...others] : others;
      });
    } catch { setError(true); }
    finally { setPending(false); }
  }

  function retry() {
    setError(false);
    setRevision(value => value + 1);
  }
  return { entries, pending, error, setSaved, retry };
}

export function SavedExamsPage({ library, onOpen, activeExamId }: {
  library: ReturnType<typeof useSavedExams>;
  onOpen: (id: string) => void;
  activeExamId?: string;
}) {
  const { t, locale } = useI18n();
  return <section className="study-library">
    <h1>{t('study.savedExams')}</h1>
    <p>{t('study.savedDescription')}</p>
    {library.error && <p className="fail" role="alert">{t('study.saveError')}</p>}
    {!library.entries ? library.error
      ? <button className="secondary" onClick={library.retry}>{t('common.retry')}</button>
      : <p role="status">{t('study.loading')}</p>
      : !library.entries.length ? <p>{t('study.savedEmpty')}</p>
      : <ul className="study-list">{library.entries.map(entry => {
        const config = examConfigs.find(exam => exam.id === entry.examId);
        if (!config) return null;
        return <li key={entry.examId}>
          <div><h2>{config.code} · {config.title}</h2><p>{new Date(entry.savedAt).toLocaleDateString(locale)}</p></div>
          <div className="study-actions">
            <button className="primary" disabled={!!activeExamId && activeExamId !== entry.examId} onClick={() => onOpen(entry.examId)}>{t('dash.examDetails')}</button>
            <button className="secondary" disabled={library.pending} onClick={() => void library.setSaved(entry.examId, false)}>{t('study.removeSaved')}</button>
          </div>
        </li>;
      })}</ul>}
    {activeExamId && <p>{t('catalog.finishAttempt')}</p>}
  </section>;
}

type ReviewAdvance = { reviewed: string[]; nextQuestionId: string | null };
type ReviewSubmission = { correct: false } | ({ correct: true } & ReviewAdvance);
type ReviewPosition = { attemptId: string | null; questionId: string | null };

function RetryQuestion({ attemptId, question, number, original, reviewed, open, onToggle, onReviewed }: {
  attemptId: string; question: Question; number: number; original: string[]; reviewed: boolean;
  open: boolean; onToggle: () => void; onReviewed: (result: ReviewAdvance) => void;
}) {
  const { t } = useI18n();
  const [answer, setAnswer] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<'incorrect' | 'error'>();
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) summary.current?.focus();
  }, [open]);

  async function check() {
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await accountRequest<ReviewSubmission>('/api/mistake-review', {
        body: { attemptId, questionId: question.id, answer },
      });
      if (result.correct) onReviewed(result);
      else setFeedback('incorrect');
    } catch { setFeedback('error'); }
    finally { setPending(false); }
  }

  return <li>
    <details open={open}>
      <summary ref={summary} onClick={event => { event.preventDefault(); if (!pending) onToggle(); }}>{t('exam.questionNum', { num: number })}{question.domain && ` · ${question.domain}`}
        {reviewed && <span className="reviewed-status">{t('study.reviewed')}</span>}
      </summary>
      <fieldset disabled={pending} className="study-retry">
        <legend className="sr-only">{t('exam.questionNum', { num: number })}</legend>
        <AdvancedQuestion question={question} answer={answer} onChange={value => { setAnswer(value); setFeedback(undefined); }} />
        <button type="button" className="primary" disabled={!isComplete(question, answer) || pending} onClick={() => void check()}>{t('study.checkAnswer')}</button>
      </fieldset>
      <p aria-live="polite" className={feedback ? 'fail' : 'pass'}>
        {feedback === 'incorrect' ? t('study.tryAgain') : feedback === 'error' ? t('study.progressError') : reviewed ? t('study.reviewed') : ''}
      </p>
      <details className="study-answer"><summary>{t('study.showAnswer')}</summary>
        <p><strong>{t('study.yourAnswer')}</strong> {original.length ? describeAnswer(question, original) : t('study.unanswered')}</p>
        <p><strong>{t('exam.correctAnswerLabel')}</strong> {describeAnswer(question, question.answer)}</p>
        {question.explanation && <p>{question.explanation}</p>}
      </details>
    </details>
  </li>;
}

type FinishedAttempt = Exclude<ExamSnapshot, { status: 'active' }>;
export function ReviewMistakesPage() {
  const { t, locale } = useI18n();
  const [attempts, setAttempts] = useState<SavedHistory[]>();
  const [selected, setSelected] = useState('');
  const [loaded, setLoaded] = useState<{ report: FinishedAttempt; reviewed: string[] }>();
  const [pendingOnly, setPendingOnly] = useState(false);
  const [error, setError] = useState<'history' | 'report'>();
  const [retry, setRetry] = useState(0);
  const [position, setPosition] = useState<ReviewPosition>();
  const [openQuestion, setOpenQuestion] = useState<string | null>(null);
  const [savingPosition, setSavingPosition] = useState(false);
  const [positionError, setPositionError] = useState(false);
  const selectedAttempt = useRef('');

  useEffect(() => {
    if (attempts) return;
    let mounted = true;
    Promise.all([getExamHistory(true), accountRequest<ReviewPosition>('/api/account-study-state')]).then(([{ entries }, saved]) => {
      if (!mounted) return;
      const eligible = entries.filter(entry => entry.source === 'server' && (entry.status === 'submitted' || entry.status === 'expired')
        && (Object.values(entry.domains).some(domain => domain.correct < domain.total) || entry.percent < 100))
        .sort((a, b) => b.date - a.date);
      setAttempts(eligible);
      setPosition(saved);
      selectedAttempt.current = eligible.find(entry => entry.id === saved.attemptId)?.id ?? eligible[0]?.id ?? '';
      setSelected(selectedAttempt.current);
    }).catch(() => { if (mounted) setError('history'); });
    return () => { mounted = false; };
  }, [attempts, retry]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    Promise.all([
      getAttempt(selected, controller.signal),
      accountRequest<{ reviewed: string[] }>(`/api/mistake-review?attempt=${encodeURIComponent(selected)}`, { signal: controller.signal }),
    ]).then(([result, progress]) => {
      if (controller.signal.aborted) return;
      if (result.status !== 'submitted' && result.status !== 'expired') {
        setError('report');
        return;
      }
      setLoaded({ report: result, reviewed: progress.reviewed });
    }).catch(() => { if (!controller.signal.aborted) setError('report'); });
    return () => controller.abort();
  }, [selected, retry]);

  const current = loaded?.report.id === selected ? loaded.report : undefined;
  const reviewed = new Set(current ? loaded?.reviewed : []);
  const mistakes = current?.questions.map((question, index) => ({ question, index, answer: current.attempt.answers[question.id] ?? [] }))
    .filter(({ question, answer }) => !isCorrect(question, answer));
  async function resume(attemptId: string, questionId: string | null) {
    if (savingPosition) return;
    setSavingPosition(true);
    setPositionError(false);
    try {
      const result = await accountRequest<{ questionId: string | null; reviewed: string[] }>('/api/review-position', {
        body: { attemptId, questionId },
      });
      applyProgress(attemptId, { reviewed: result.reviewed, nextQuestionId: result.questionId });
    } catch { setPositionError(true); }
    finally { setSavingPosition(false); }
  }

  function applyProgress(attemptId: string, result: ReviewAdvance) {
    setPosition({ attemptId, questionId: result.nextQuestionId });
    if (selectedAttempt.current !== attemptId) return;
    setLoaded(previous => previous?.report.id === attemptId ? { ...previous, reviewed: result.reviewed } : previous);
    setOpenQuestion(result.nextQuestionId);
  }

  const hasPending = mistakes?.some(({ question }) => !reviewed.has(question.id));
  return <section className="study-library">
    <h1>{t('study.reviewMistakes')}</h1>
    <p>{t('study.mistakesDescription')}</p>
    <p className="study-vocabulary">{t('notice.vocabulary')}{' '}
      <a className="text-link" href={SWIPELATE_URL} target="_blank" rel="noopener noreferrer">
        {t('notice.swipelateLink')} <span aria-hidden="true">↗</span>
      </a>
    </p>
    {error && <><p className="fail" role="alert">{t('study.loadError')}</p><button className="secondary" onClick={() => { setError(undefined); setRetry(value => value + 1); }}>{t('common.retry')}</button></>}
    {!error && !attempts && <p role="status">{t('study.loading')}</p>}
    {attempts && !attempts.length && <p>{t('study.mistakesEmpty')}</p>}
    {!!attempts?.length && <>
      <label className="exam-picker">{t('study.selectAttempt')}<select value={selected} onChange={event => {
        selectedAttempt.current = event.target.value;
        setSelected(event.target.value);
        setOpenQuestion(null);
        setPositionError(false);
        setError(undefined);
      }}>{attempts.map(entry => <option key={entry.id} value={entry.id}>{entry.examCode} · {new Date(entry.date).toLocaleString(locale)}</option>)}</select></label>
      {!current && !error && <p role="status">{t('study.loading')}</p>}
      {current && <>
        <p>{t('study.mistakeCount', { count: mistakes?.length ?? 0 })} · <a className="text-link" href={`/report/${encodeURIComponent(current.id)}`}>{t('dash.viewScoreReport')}</a></p>
        <div className="study-review-controls">
          <p role="status">{t('study.reviewProgress', { done: mistakes?.filter(({ question }) => reviewed.has(question.id)).length ?? 0, total: mistakes?.length ?? 0 })}</p>
          {hasPending && <button type="button" className="primary" disabled={savingPosition}
            onClick={() => void resume(current.id, position?.attemptId === current.id ? position.questionId : null)}>
            {t('study.continueReview')}
          </button>}
          <label><input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} /> {t('study.pendingOnly')}</label>
        </div>
        {positionError && <p role="alert" className="fail">{t('study.progressError')}</p>}
        {openQuestion === null && !hasPending && <p role="status">{t('study.reviewComplete')}</p>}
        <ol className="study-list study-questions">{mistakes?.filter(({ question }) => !pendingOnly || !reviewed.has(question.id)).map(({ question, index, answer }) =>
          <RetryQuestion key={`${current.id}:${question.id}`} attemptId={current.id} question={question} number={index + 1} original={answer} reviewed={reviewed.has(question.id)}
            open={openQuestion === question.id}
            onToggle={() => {
              if (openQuestion === question.id || reviewed.has(question.id)) {
                setOpenQuestion(openQuestion === question.id ? null : question.id);
              } else void resume(current.id, question.id);
            }}
            onReviewed={result => applyProgress(current.id, result)} />
        )}</ol>
      </>}
    </>}
  </section>;
}
