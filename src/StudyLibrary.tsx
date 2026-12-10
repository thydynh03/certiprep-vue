import { useEffect, useState } from 'react';
import { accountRequest } from './account-client';
import { getAttempt, getExamHistory, type ExamSnapshot, type SavedHistory } from './attempt-client';
import { examConfigs } from './data/exams';
import { describeAnswer, isCorrect } from './exam';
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

type FinishedAttempt = Exclude<ExamSnapshot, { status: 'active' }>;
export function ReviewMistakesPage() {
  const { t, locale } = useI18n();
  const [attempts, setAttempts] = useState<SavedHistory[]>();
  const [selected, setSelected] = useState('');
  const [report, setReport] = useState<FinishedAttempt>();
  const [error, setError] = useState<'history' | 'report'>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (attempts) return;
    let mounted = true;
    getExamHistory(true).then(({ entries }) => {
      if (!mounted) return;
      const eligible = entries.filter(entry => entry.source === 'server' && (entry.status === 'submitted' || entry.status === 'expired')
        && Object.values(entry.domains).some(domain => domain.correct < domain.total))
        .sort((a, b) => b.date - a.date);
      setAttempts(eligible);
      setSelected(eligible[0]?.id ?? '');
    }).catch(() => { if (mounted) setError('history'); });
    return () => { mounted = false; };
  }, [attempts, retry]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    getAttempt(selected, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.status !== 'submitted' && result.status !== 'expired') {
        setError('report');
        return;
      }
      setReport(result);
    }).catch(() => { if (!controller.signal.aborted) setError('report'); });
    return () => controller.abort();
  }, [selected, retry]);

  const current = report?.id === selected ? report : undefined;
  const mistakes = current?.questions.map((question, index) => ({ question, index, answer: current.attempt.answers[question.id] ?? [] }))
    .filter(({ question, answer }) => !isCorrect(question, answer));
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
        setSelected(event.target.value);
        setError(undefined);
      }}>{attempts.map(entry => <option key={entry.id} value={entry.id}>{entry.examCode} · {new Date(entry.date).toLocaleString(locale)}</option>)}</select></label>
      {!current && !error && <p role="status">{t('study.loading')}</p>}
      {current && <>
        <p>{t('study.mistakeCount', { count: mistakes?.length ?? 0 })} · <a className="text-link" href={`/report/${encodeURIComponent(current.id)}`}>{t('dash.viewScoreReport')}</a></p>
        <ol className="study-list study-questions">{mistakes?.map(({ question, index, answer }) => <li key={question.id}>
          <h2>{t('exam.questionNum', { num: index + 1 })}{question.domain && ` · ${question.domain}`}</h2>
          {question.scenario && <details>
            <summary>{t('adv.caseStudyTitle', { title: question.scenario.title })}</summary>
            {Object.entries(question.scenario.sections).map(([heading, content]) => <p key={heading}><strong>{heading}</strong><br />{content}</p>)}
          </details>}
          <p>{question.stem}</p>
          {!!question.options.length && <ul>{question.options.map(option => <li key={option.key}>{option.key}. {option.text}</li>)}</ul>}
          {!!question.items?.length && <ul aria-label={t('adv.item')}>{question.items.map(item => <li key={item.key}>{item.text}</li>)}</ul>}
          {!!question.targets?.length && <ul aria-label={t('adv.targets')}>{question.targets.map(target => <li key={target.key}>{target.text}</li>)}</ul>}
          {!!question.rows?.length && <ul>{question.rows.map(row => <li key={row.key}>{row.text}{row.options?.length ? ` · ${row.options.map(option => option.text).join(' / ')}` : ''}{row.suffix ? ` ${row.suffix}` : ''}</li>)}</ul>}
          <details className="study-answer"><summary>{t('study.showAnswer')}</summary>
            <p><strong>{t('study.yourAnswer')}</strong> {answer.length ? describeAnswer(question, answer) : t('study.unanswered')}</p>
            <p><strong>{t('exam.correctAnswerLabel')}</strong> {describeAnswer(question, question.answer)}</p>
            {question.explanation && <p>{question.explanation}</p>}
          </details>
        </li>)}</ol>
      </>}
    </>}
  </section>;
}
