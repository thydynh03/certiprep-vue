import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PRACTICE_VIEW_KEY, usePracticeStorage } from './account-storage';
import ProctorMonitor, { requestExamFullscreen } from './ProctorMonitor';
import type { Incident } from './proctor-rules';
import AdvancedQuestion from './AdvancedQuestion';
import { HighlightContext, HighlightTools } from './exam-highlights';
import type { ContextType } from 'react';
import ExamTools from './ExamTools';
import ExamTutorial from './ExamTutorial';
import CourseCatalog from './CourseCatalog';
import OfflinePage from './OfflinePage';
import TurnstileChallenge from './TurnstileChallenge';
import { useI18n } from './i18n';
import { examConfigs, examPlan } from './data/exams';
import type { ExamConfig } from './data/exams';
const loadTestCenter = () => import('./TestCenter');
const TestCenter = lazy(loadTestCenter);
const loadHistoryPage = () => import('./HistoryPage');
const HistoryPage = lazy(loadHistoryPage);
import { AccountRequestError } from './account-client';
import type { AccountUser } from './account-client';
import { changeAttempt, getActiveAttempt, getAttempt, getExamCatalog, getExamHistory, requestExamQuota, startExam, submitAttempt } from './attempt-client';
import type { ExamAction, ExamSnapshot } from './attempt-client';
import type { Delivery, ExamMode } from './exam';
import CandidateProfile from './CandidateProfile';
import { ReviewMistakesPage, SavedExamsPage, useSavedExams } from './StudyLibrary';
import PracticeSettingsPanel from './PracticeSettings';
import ChatPanel from './ChatPanel';
import { readSettings } from './scenarios';
import type { ReactNode } from 'react';
import { describeAnswer, formatTime, isComplete, isCorrect, percentCorrect } from './exam';
import type { Attempt, Question, Screen, scoreAttempt } from './exam';
const loadSystemTest = () => import('./SystemTest');
const SystemTest = lazy(loadSystemTest);
const loadCheckIn = () => import('./CheckIn');
const CheckIn = lazy(loadCheckIn);
import { CHECKIN_KEY } from './checkin-state';
import { readLastSystemTest } from './systemtest-helpers';

// Fetch the lazily split screens in the background once the dashboard is up, so navigation stays instant.
export function preloadScreens() { void Promise.all([loadCheckIn(), loadSystemTest(), loadTestCenter(), loadHistoryPage()]).catch(() => { /* Loaded on demand instead. */ }); }



type IconName = 'home' | 'user' | 'flag' | 'clock' | 'arrow' | 'grid' | 'help' | 'chevron' | 'sliders' | 'monitor' | 'chart' | 'document' | 'bookmark' | 'book';
function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  const paths: Record<IconName, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z" /></>,
    user: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" /></>,
    flag: <><path d="M5 22V3m0 1c5-5 9 5 15 0v11c-6 5-10-5-15 0" fill={filled ? 'currentColor' : 'none'} /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" /></>,
    arrow: <><path d="M3 12h18m-7-7 7 7-7 7" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 1 1 4 3c-1 0-1 1-1 2m0 3h.01" /></>,
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    book: <path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 7v14" />,
    sliders: <><path d="M5 3v4m0 4v10m7-18v10m0 4v4m7-18v4m0 4v10M2 7h6m1 10h6m1-10h6" /></>,
    monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4m-5 0h10" /></>,
    chart: <><path d="M4 3v17h17M8 16v-4m5 4V8m5 8V5" /></>,
    document: <><path d="M5 3h9l5 5v13H5zM14 3v5h5M8 12h8m-8 4h8" /></>,
    chevron: <><path d="m5 5 7 7-7 7m7-14 7 7-7 7" /></>,
  };
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{paths[name]}</svg>;
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className="modal" aria-labelledby="modal-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2 id="modal-title">{title}</h2><button aria-label="Close dialog" onClick={onClose}>×</button></header>
    <div className="modal-content">{children}</div>
  </dialog>;
}

function Dashboard({ config, onSelect, snapshot, banks, bankCount, onBegin, onReport, onSystemTest, delivery, onDelivery, mode, onMode, onHistory }: { config: ExamConfig; onSelect: (id: string) => void; snapshot: ExamSnapshot | null; banks: Record<string, number>; bankCount: number; onBegin: () => void; onReport: () => void; onSystemTest: () => void; delivery: Delivery; onDelivery: (d: Delivery) => void; mode: ExamMode; onMode: (m: ExamMode) => void; onHistory: () => void }) {
  const { t } = useI18n();
  const plan = examPlan(config, bankCount);
  const [info, setInfo] = useState(false);
  const { local, session } = usePracticeStorage();
  const lastTest = readLastSystemTest(local);
  const [expanded, setExpanded] = useState(() => {
    try { return local.getItem('certiprep.sidebar-expanded') === 'true'; } catch { return false; }
  });
  function toggleSidebar() {
    const next = !expanded;
    setExpanded(next);
    try { local.setItem('certiprep.sidebar-expanded', String(next)); } catch { /* Navigation remains usable. */ }
  }
  const readPage = () => location.pathname.replace(/\/$/, '') || '/';
  const [page, setPage] = useState(readPage);
  const details = page === '/exam-details';
  const savedPage = page === '/saved-exams';
  const mistakesPage = page === '/review-mistakes';
  const library = useSavedExams(details || savedPage);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function sync() { setPage(readPage()); }
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (details) { window.scrollTo(0, 0); detailsHeading.current?.focus({ preventScroll: true }); }
  }, [details]);
  function openDetails(id: string) {
    if (!active) onSelect(id);
    if (!details) history.pushState(null, '', '/exam-details');
    setPage('/exam-details');
  }
  function openCatalog() {
    if (!details) return;
    history.pushState(null, '', '/');
    setPage('/');
    window.scrollTo(0, 0);
  }
  const active = snapshot?.status === 'active';
  const saved = library.entries?.some(entry => entry.examId === config.id) ?? false;
  const [latestResultId, setLatestResultId] = useState<string>();
  useEffect(() => {
    let mounted = true;
    if (!active) void getExamHistory().then(({ entries }) => {
      const latest = entries.filter(entry => entry.source === 'server').sort((a, b) => b.date - a.date)[0];
      if (mounted) setLatestResultId(latest?.id);
    }).catch(() => { /* The rest of the catalog remains usable. */ });
    return () => { mounted = false; };
  }, [active, snapshot?.id]);
  const resultId = latestResultId ?? (snapshot && !active ? snapshot.id : undefined);
  return <div className="dashboard min-h-dvh flex flex-col">
    <div className="portal-layout flex flex-1">
      <nav className={`sidebar candidate-sidebar ${expanded ? 'expanded' : ''}`} aria-label={t('dash.nav')}>
        <button type="button" className="sidebar-toggle" aria-label={t('dash.nav')} title={t('dash.nav')} aria-expanded={expanded} onClick={toggleSidebar}><Icon name="chevron" />{expanded && <span>{t('dash.nav')}</span>}</button>
        {!details && active && <button type="button" className="sidebar-resume" aria-label={t('dash.resumeExam')} title={t('dash.resumeExam')} onClick={onBegin}><Icon name="arrow" />{expanded && <span>{t('dash.resumeExam')}</span>}</button>}
        <a href="/" onClick={() => {
          try { session.setItem(PRACTICE_VIEW_KEY, 'dashboard'); } catch { /* The catalog remains reachable. */ }
        }} className={!details && !savedPage && !mistakesPage ? 'selected' : undefined} aria-current={!details && !savedPage && !mistakesPage ? 'page' : undefined} aria-label={t('dash.library')} title={t('dash.library')}><Icon name="grid" />{expanded && <span>{t('dash.library')}</span>}</a>
        <button type="button" className={details ? 'selected' : undefined} aria-current={details ? 'page' : undefined} aria-label={t('dash.examDetails')} title={t('dash.examDetails')} onClick={() => openDetails(config.id)}><Icon name="document" />{expanded && <span>{t('dash.examDetails')}</span>}</button>
        <button type="button" onClick={onSystemTest} aria-label={t('sys.title')} title={t('sys.title')}><Icon name="monitor" />{expanded && <span>{t('sys.title')}</span>}</button>
        <a href="/saved-exams" className={savedPage ? 'selected' : undefined} aria-current={savedPage ? 'page' : undefined} aria-label={t('study.savedExams')} title={t('study.savedExams')}><Icon name="bookmark" />{expanded && <span>{t('study.savedExams')}</span>}</a>
        <a href="/review-mistakes" className={mistakesPage ? 'selected' : undefined} aria-current={mistakesPage ? 'page' : undefined} aria-label={t('study.reviewMistakes')} title={t('study.reviewMistakes')}><Icon name="book" />{expanded && <span>{t('study.reviewMistakes')}</span>}</a>
        <button type="button" onClick={onHistory} aria-label={t('dash.history')} title={t('dash.history')}><Icon name="clock" />{expanded && <span>{t('dash.history')}</span>}</button>
        {resultId && !active && <a href={`/report/${encodeURIComponent(resultId)}`} aria-label={t('dash.latestResult')} title={t('dash.latestResult')}><Icon name="document" />{expanded && <span>{t('dash.latestResult')}</span>}</a>}
        <a href="/profile#practice-progress" aria-label={t('dash.practiceProgress')} title={t('dash.practiceProgress')}><Icon name="chart" />{expanded && <span>{t('dash.practiceProgress')}</span>}</a>
        <a href="/profile" aria-label={t('dash.profileTitle')} title={t('dash.profileTitle')}><Icon name="user" />{expanded && <span>{t('dash.profileTitle')}</span>}</a>
        <a href="/profile#practice-preferences" aria-label={t('settings.panelTitle')} title={t('settings.panelTitle')}><Icon name="sliders" />{expanded && <span>{t('settings.panelTitle')}</span>}</a>
        <button type="button" onClick={() => setInfo(true)} aria-label={t('dash.help')} title={t('dash.help')}><Icon name="help" />{expanded && <span>{t('dash.help')}</span>}</button>
      </nav>
      <main className="portal-main flex-1 min-w-0">
        <div className="portal-content">
          <div hidden={details || savedPage || mistakesPage}>
            <CourseCatalog banks={banks} selected={config.id} active={active} onSelect={openDetails} />
          </div>
          {savedPage && <SavedExamsPage library={library} onOpen={openDetails} activeExamId={active ? config.id : undefined} />}
          {mistakesPage && <ReviewMistakesPage />}
          {details && <div className="exam-details-page">
          <button className="text-link" onClick={openCatalog}>{t('common.backToCourses')}</button>
          {config.code === 'SAP-C02' && <p className="announcement-pinned"><a className="text-link" href="/courses/SAP-C03">{t('notice.sapAvailable')} →</a></p>}
          <div className="study-heading-actions">
            <h2 className="course-exam-heading" ref={detailsHeading} tabIndex={-1}>{t('dash.onlineExamDetails')}</h2>
            <button className="secondary" disabled={!library.entries || library.pending} aria-pressed={saved} onClick={() => void library.setSaved(config.id, !saved)}>
              {saved ? t('study.removeSaved') : t('study.saveExam')}
            </button>
          </div>
          {library.error && <div role="alert" className="fail">{t('study.saveError')} {!library.entries && <button className="text-link" onClick={library.retry}>{t('common.retry')}</button>}</div>}
          <div className="system-banner">{t('dash.systemBannerBefore')}<button className="text-link" onClick={onSystemTest}>{t('dash.systemBannerLink')}</button>{t('dash.systemBannerAfter')}</div>
          {lastTest && <p className={`dashboard-system-result ${lastTest.passed ? 'pass' : 'fail'}`}>{t('dash.systemTestResult', { status: lastTest.passed ? t('dash.systemPassed') : t('dash.systemFailed') })} <time dateTime={lastTest.date}>{new Date(lastTest.date).toLocaleString()}</time></p>}
          <label className="exam-picker">{t('dash.exam')}<select aria-label={t('dash.exam')} value={config.id} disabled={!!active} onChange={e => onSelect(e.target.value)}>{examConfigs.map(c => <option key={c.id} value={c.id}>{c.id === 'demo' ? c.title : `${c.code} – ${c.title}`}</option>)}</select></label>
          <label className="exam-picker">{t('dash.delivery')}<select aria-label={t('dash.delivery')} value={delivery} disabled={!!active} onChange={e => onDelivery(e.target.value as Delivery)}><option value="onvue">{t('dash.deliveryOnvue')}</option><option value="center">{t('dash.deliveryCenter')}</option></select></label>
          <label className="exam-picker">{t('dash.mode')}<select aria-label={t('dash.mode')} value={mode} disabled={!!active} onChange={e => onMode(e.target.value as ExamMode)}><option value="exam">{t('dash.modeExam')}</option><option value="practice">{t('dash.modePractice')}</option></select></label>
          {plan.scaled && <p className="system-banner scaled-note" role="note">{t('dash.scaledNote', { bankCount, configCount: config.count, planCount: plan.count, planMinutes: plan.minutes, configMinutes: config.minutes })}</p>}<section className="details-panel" aria-label="Exam appointment">
            <div className="table-scroll"><table className="details-table">
              <thead><tr><th>{t('dash.colExam')}</th><th>{t('dash.colDelivery')}</th><th>{t('dash.colStatus')}</th></tr></thead>
              <tbody><tr>
                <td><strong>{t('dash.colExam')}</strong><p>{config.code}: {config.title}</p><p className="mt-5">{t('dash.languageEn')}<br />{t('dash.examLength', { minutes: plan.minutes })}<br />{t('dash.questionsCount', { count: plan.count })}</p></td>
                <td><strong>{t('dash.appointment')}</strong><p>{t('dash.onDemand')}</p><p>{t('dash.startTime')}</p><p className="mt-5"><strong>{t('dash.colDelivery')}</strong><br />{delivery === 'center' ? t('dash.deliveryCenterSim') : t('dash.deliveryOnvueSim')}</p></td>
                <td><strong>{t('dash.status')}</strong><p>{active ? t('dash.inProgress') : t('dash.readyToBegin')}</p><p className="mt-5">{t('dash.progressSaved')}</p></td>
              </tr></tbody>
            </table></div>
            <div className="panel-actions flex flex-wrap justify-end gap-3">
              {snapshot && !active && <button className="secondary" onClick={onReport}>{t('dash.viewScoreReport')}</button>}
              <button className="primary" onClick={onBegin}>{active ? t('dash.resumeExam') : t('dash.beginExam')}</button>
            </div>
          </section>
          <PracticeSettingsPanel /><section className="policies-panel"><h2>{t('dash.policiesTitle')}</h2><p>{t('dash.policiesP1', { count: plan.count, minutes: plan.minutes })}</p><p>{t('dash.policiesP2')}</p><details><summary>{t('dash.aboutTitle')}</summary><p>{t('dash.aboutText')}</p></details></section>
          </div>}
        </div>
      </main>
    </div>
    <footer className="portal-footer">{t('app.disclaimer')}</footer>
    {info && <Modal title={t('dash.helpTitle')} onClose={() => setInfo(false)}>
      <p>{t('dash.helpText')}</p>
      <div className="dialog-actions"><button className="primary" onClick={() => setInfo(false)}>{t('common.close')}</button></div>
    </Modal>}
  </div>;
}

function AnswerExplanation({ question }: { question: Question }) {
  const { t } = useI18n();
  return <div>
    <p className="practice-explanation"><strong>{t('exam.explanationLabel')}</strong> {question.explanation || t('report.noExp')}</p>
    {question.references?.map((url, index) => <a key={url} className="text-link" href={url} target="_blank" rel="noreferrer">AWS [{index + 1}] ↗ </a>)}
  </div>;
}

function ScoreReport({ questions, attempt, config, score, onDashboard }: { questions: Question[]; attempt: Attempt; config: ExamConfig; score: ReturnType<typeof scoreAttempt>; onDashboard: () => void }) {
  const { t } = useI18n();
  const scoredCount = score.scoredCount ?? questions.length;
  const wrong = questions.filter(q => !q.unscored && !isCorrect(q, attempt.answers[q.id]));
  return <div className="report-page min-h-dvh">
    <header className="brand-header flex items-center justify-between"><a href="/" className="brand certiprep-brand" onClick={e => { e.preventDefault(); onDashboard(); }}>{t('app.brand')}</a><span>{t('report.header')}</span></header>
    <main className="report-content">
      <div className="back-home-bar"><button className="secondary" onClick={onDashboard}><span aria-hidden="true">← </span>{t('common.returnToDashboard')}</button></div>
      <p className="report-code">{config.code} · {attempt.candidate}</p><h1>{config.title}</h1>
      {attempt.timedOut && <p role="status" className="system-banner">{t('report.timedOut')}</p>}
      <section className="score-summary"><div><h2>{t('report.examResult')} <span className={score.passed ? 'pass' : 'fail'}>{score.passed ? t('common.pass') : t('common.fail')}</span></h2><p>{t('report.correctOf', { correct: score.correct, total: scoredCount })}</p></div><div className="score-number"><strong>{score.scaled}</strong><span>{t('report.scaledScore')}</span></div></section>
      <p>{t('report.deliveryLine', { delivery: attempt.delivery === 'center' ? t('dash.deliveryCenter') : t('dash.deliveryOnvue'), percent: percentCorrect(score.correct, scoredCount) })}</p>
      {questions.length < config.count && <p className="muted">{t('report.scaledNote', { used: questions.length, total: config.count })}</p>}
      <p>{config.passPercent ? <>{t('report.passingRule', { percent: config.passPercent })}</> : null}{t('report.passingScore', { score: config.passScore })}</p>
      <p className="muted">{t('report.calcNote', { total: scoredCount })}</p>
      {attempt.revoked && <p role="alert">{t('report.revokedNote')}</p>}
      <section className="report-section"><h2>{t('report.incidentsTitle')}</h2>{attempt.incidents?.length ? <ol>{attempt.incidents.map((incident, index) => <li key={index}><time dateTime={new Date(incident.at).toISOString()}>{new Date(incident.at).toLocaleString()}</time> — {incident.message}</li>)}</ol> : <p>{t('report.noIncidents')}</p>}</section>
      <section className="report-section"><h2>{t('report.domainPerfTitle')}</h2>{Object.keys(score.domains).length ? <table className="domain-table"><thead><tr><th>{t('report.colDomain')}</th><th>{t('report.colCorrect')}</th><th>{t('report.colAccuracy')}</th></tr></thead><tbody>{Object.entries(score.domains).map(([domain, value]) => <tr key={domain}><td>{domain}</td><td>{value.correct} / {value.total}</td><td>{Math.round(value.correct / value.total * 100)}%</td></tr>)}</tbody></table> : <p>{t('report.noDomains')}</p>}</section>
      <section className="report-section"><h2>{t('report.wrongTitle', { count: wrong.length })}</h2>{!wrong.length && <p>{t('report.allCorrect')}</p>}{wrong.map(q => <details className="wrong-answer" key={q.id}><summary>{t('exam.questionNum', { num: attempt.ids.indexOf(q.id) + 1 })} — {(attempt.answers[q.id] ?? []).length ? t('common.incorrect') : t('common.unanswered')}</summary><p className="question-stem">{q.stem}</p><ul className="answer-list">{q.options.map(o => <li key={o.key}><strong>{o.key}.</strong> {o.text}{q.answer.includes(o.key) && <strong className="pass"> ({t('common.correct')})</strong>}{attempt.answers[q.id]?.includes(o.key) && <em> ({t('report.yourAnswer')})</em>}</li>)}</ul><p><strong>{t('report.yourAnswer')}</strong> {describeAnswer(q, attempt.answers[q.id])}<br /><strong>{t('exam.correctAnswerLabel')}</strong> {describeAnswer(q, q.answer)}</p><AnswerExplanation question={q} /></details>)}</section>
      <section className="report-section"><h2>{t('report.allExpTitle')}</h2><details><summary>{t('report.showAllExp', { count: questions.length })}</summary><ol className="all-explanations">{questions.map(q => <li key={q.id}><p className="question-stem">{q.stem}</p><p><span className={isCorrect(q, attempt.answers[q.id]) ? 'pass' : 'fail'}>{isCorrect(q, attempt.answers[q.id]) ? t('common.correct') : t('common.incorrect')}</span>{q.unscored && <strong> · {t('report.unscored')}</strong>}{q.domain ? ` · ${q.domain}` : ''}</p><p><strong>{t('exam.correctAnswerLabel')}</strong> {describeAnswer(q, q.answer)}</p><AnswerExplanation question={q} /></li>)}</ol></details></section>
    </main><footer className="portal-footer">{t('app.disclaimer')}</footer>
  </div>;
}

function WorkspaceSidebar({ activePath, onDashboard, onHistory, onSystemTest, expanded, onToggle }: { activePath: 'history' | 'report'; onDashboard: () => void; onHistory: () => void; onSystemTest: () => void; expanded: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <nav className={`sidebar candidate-sidebar ${expanded ? 'expanded' : ''}`} aria-label={t('dash.nav')}>
      <button type="button" className="sidebar-toggle" aria-label={t('dash.nav')} title={t('dash.nav')} aria-expanded={expanded} onClick={onToggle}><Icon name="chevron" />{expanded && <span>{t('dash.nav')}</span>}</button>
      <a href="/" onClick={e => { e.preventDefault(); onDashboard(); }} aria-label={t('dash.library')} title={t('dash.library')}><Icon name="grid" />{expanded && <span>{t('dash.library')}</span>}</a>
      <button type="button" onClick={onSystemTest} aria-label={t('sys.title')} title={t('sys.title')}><Icon name="monitor" />{expanded && <span>{t('sys.title')}</span>}</button>
      <a href="/saved-exams" aria-label={t('study.savedExams')} title={t('study.savedExams')}><Icon name="bookmark" />{expanded && <span>{t('study.savedExams')}</span>}</a>
      <a href="/review-mistakes" aria-label={t('study.reviewMistakes')} title={t('study.reviewMistakes')}><Icon name="book" />{expanded && <span>{t('study.reviewMistakes')}</span>}</a>
      <button type="button" className={activePath === 'history' ? 'selected' : undefined} aria-current={activePath === 'history' ? 'page' : undefined} onClick={onHistory} aria-label={t('dash.history')} title={t('dash.history')}><Icon name="clock" />{expanded && <span>{t('dash.history')}</span>}</button>
      <a href="/profile#practice-progress" aria-label={t('dash.practiceProgress')} title={t('dash.practiceProgress')}><Icon name="chart" />{expanded && <span>{t('dash.practiceProgress')}</span>}</a>
      <a href="/profile" aria-label={t('dash.profileTitle')} title={t('dash.profileTitle')}><Icon name="user" />{expanded && <span>{t('dash.profileTitle')}</span>}</a>
      <a href="/profile#practice-preferences" aria-label={t('settings.panelTitle')} title={t('settings.panelTitle')}><Icon name="sliders" />{expanded && <span>{t('settings.panelTitle')}</span>}</a>
    </nav>
  );
}

const viewedAttemptKey = 'certiprep.viewed-attempt';
type WorkspaceScreen = Screen | 'tutorial' | 'revoked';
const workspacePaths: Record<WorkspaceScreen, string> = {
  dashboard: '/', history: '/history', checkin: '/checkin', testcenter: '/test-center',
  systemtest: '/system-test', nda: '/exam/agreement', tutorial: '/exam/tutorial',
  exam: '/exam', review: '/exam/review', report: '/report', revoked: '/exam/revoked',
};
function readWorkspaceRoute(path: string) {
  const normalized = path.replace(/\/$/, '') || '/';
  const report = /^\/report\/([a-zA-Z0-9-]{1,80})$/.exec(normalized);
  if (report) return { screen: 'report' as const, attemptId: report[1] };
  const screen = (Object.keys(workspacePaths) as WorkspaceScreen[]).find(key => key !== 'report' && workspacePaths[key] === normalized);
  return { screen: screen ?? 'dashboard', attemptId: undefined };
}


function caseLocked(snapshot: ExamSnapshot) {
  const key = snapshot.questions[snapshot.attempt.current]?.caseId;
  return !!key && !!snapshot.attempt.closedCases?.includes(key);
}

export default function App({ user, turnstileSiteKey }: { user: AccountUser; turnstileSiteKey?: string }) {
  const { t } = useI18n();
  const screenFallback = <div className="workspace-page"><main className="report-content" role="status">{t('history.loading')}</main><footer className="portal-footer">{t('app.disclaimer')}</footer></div>;
  const { local, session } = usePracticeStorage();
  const [bankSizes, setBankSizes] = useState<Record<string, number>>();
  const [subSidebarExpanded, setSubSidebarExpanded] = useState(() => {
    try { return local.getItem('certiprep.sidebar') === 'expanded'; } catch { return false; }
  });
  const toggleSubSidebar = () => setSubSidebarExpanded(prev => {
    const next = !prev;
    try { local.setItem('certiprep.sidebar', next ? 'expanded' : 'collapsed'); } catch { /* Keeps toggle working. */ }
    return next;
  });
  const [snapshot, setSnapshot] = useState<ExamSnapshot | null>(null);
  const latest = useRef<ExamSnapshot | null>(null);
  const [anchor, setAnchor] = useState(0);
  const [tick, setTick] = useState(0);
  const [screen, setScreen] = useState<WorkspaceScreen>(() => readWorkspaceRoute(location.pathname).screen);
  const dashboardPath = useRef(location.pathname === '/exam-details' || history.state?.certiprepDashboard === '/exam-details' ? '/exam-details' : '/');
  const [selected, setSelected] = useState(() => { try { return local.getItem('certiprep.exam') ?? 'saa-c03'; } catch { return 'saa-c03'; } });
  const [delivery, setDelivery] = useState<Delivery>(() => { try { return local.getItem('certiprep.delivery') === 'center' ? 'center' : 'onvue'; } catch { return 'onvue'; } });
  const [mode, setMode] = useState<ExamMode>(() => { try { return local.getItem('certiprep.mode') === 'practice' ? 'practice' : 'exam'; } catch { return 'exam'; } });
  const [examTurnstileToken, setExamTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [notice, setNotice] = useState('');
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [requestingQuota, setRequestingQuota] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<void>>(Promise.resolve());
  const queueDepth = useRef(0);
  const offlineActions = useRef<{ attemptId: string; change: ExamAction; view?: WorkspaceScreen }[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [leaveCase, setLeaveCase] = useState<{ index?: number; review?: boolean } | null>(null);
  const [filter, setFilter] = useState<'All' | 'Incomplete' | 'Flagged'>('All');
  const [confirmation, setConfirmation] = useState<0 | 1 | 2>(0);
  const [practice, setPractice] = useState(() => readSettings(local));
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [zoom, setZoom] = useState(100);
  const [highlights, setHighlights] = useState<Record<string, ContextType<typeof HighlightContext>>>({});
  const questionRoot = useRef<HTMLElement>(null);
  const checkinMs = useRef<number | undefined>(undefined);
  const checkinStart = useRef<number | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const active = snapshot?.status === 'active';
  const attempt = snapshot?.attempt;
  const questions = snapshot?.questions ?? [];
  const question = attempt ? questions[attempt.current] : undefined;
  const config = active ? snapshot.config : examConfigs.find(item => item.id === selected) ?? examConfigs[0];
  const bankCount = bankSizes?.[config.id] ?? config.count;
  const plan = examPlan(config, bankCount);
  const actualDelivery = active ? attempt?.delivery ?? delivery : delivery;
  const atCenter = actualDelivery === 'center';
  const seconds = snapshot ? Math.max(0, Math.ceil((snapshot.attempt.deadline - snapshot.serverNow - Math.max(0, tick - anchor)) / 1000)) : 0;
  const incomplete = questions.filter(item => !isComplete(item, attempt?.answers[item.id])).length;
  const flagged = attempt?.flagged.length ?? 0;
  const signals = attempt?.incidents?.filter(incident => incident.kind !== 'reminder') ?? [];
  const warnings = signals.length;
  const latestWarning = signals.at(-1)?.message;
  const canReview = attempt?.mode === 'practice' || incomplete === 0;
  const firstUnanswered = questions.findIndex(item => !locked(item) && !isComplete(item, attempt?.answers[item.id]));

  function navigate(next: WorkspaceScreen, replace = false) {
    if (location.pathname === '/' || location.pathname === '/exam-details') dashboardPath.current = location.pathname;
    const path = next === 'dashboard' ? dashboardPath.current :
      next === 'report' && latest.current ? `/report/${latest.current.id}` : workspacePaths[next];
    if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({ certiprepDashboard: dashboardPath.current }, '', path);
    setScreen(next);
    try { session.setItem(PRACTICE_VIEW_KEY, next); } catch { /* Resume remains available through the account. */ }
  }

  useEffect(() => {
    let pending: AbortController | undefined;
    function sync() {
      pending?.abort();
      setConfirmation(0);
      const route = readWorkspaceRoute(location.pathname);
      const current = latest.current;
      if (current?.status === 'active' && (screen === 'exam' || screen === 'review')) {
        const destination = route.screen === 'review' ? 'review' : route.screen === 'exam' && !caseLocked(current) ? 'exam' : screen;
        navigate(destination, true);
        return;
      }
      if (route.screen === 'report' && route.attemptId) {
        const controller = new AbortController();
        pending = controller;
        void getAttempt(route.attemptId, controller.signal).then(result => {
          if (controller.signal.aborted) return;
          if (result.status === 'active') { navigate('dashboard', true); return; }
          applySnapshot(result);
          navigate('report', true);
        }).catch(() => { if (!controller.signal.aborted) navigate('history', true); });
      } else if ((route.screen === 'exam' || route.screen === 'review') && current?.status !== 'active') {
        navigate('dashboard', true);
      } else {
        setScreen(route.screen);
        try { session.setItem(PRACTICE_VIEW_KEY, route.screen); } catch { /* The current URL still represents the view. */ }
        if (route.screen === 'dashboard') dashboardPath.current = location.pathname === '/exam-details' ? '/exam-details' : '/';
      }
    }
    window.addEventListener('popstate', sync);
    return () => { pending?.abort(); window.removeEventListener('popstate', sync); };
  }, [screen, session]);

  function applySnapshot(next: ExamSnapshot | null) {
    const previousId = latest.current?.id;
    if (!next || next.status !== 'active' || (previousId && previousId !== next.id)) {
      offlineActions.current = [];
    }
    const receivedAt = performance.now();
    latest.current = next;
    setSnapshot(next);
    setAnchor(receivedAt);
    setTick(receivedAt);
    if (next) {
      try { session.setItem(viewedAttemptKey, next.id); } catch { /* History still offers the report. */ }
    }
  }

  function run(work: (current: ExamSnapshot | null) => Promise<ExamSnapshot | null>, view?: WorkspaceScreen, offlineChange?: ExamAction) {
    queueDepth.current += 1;
    setBusy(true);
    setNotice('');
    setQuotaBlocked(false);
    pending.current = pending.current.then(async () => {
      const current = latest.current;
      try {
        const next = await work(current);
        applySnapshot(next);
        if (view === 'dashboard') navigate(view);
        else if (next && next.status !== 'active') {
          setConfirmation(0);
          navigate(next.status === 'revoked' && view !== 'report' ? 'revoked' : 'report');
        } else if (view) navigate(view === 'exam' && next && caseLocked(next) ? 'review' : view);
      } catch (error) {
        if (error instanceof AccountRequestError && error.code === 'revision_conflict' && current) {
          try {
            const updated = await getAttempt(current.id);
            applySnapshot(updated);
            setConfirmation(0);
            if (updated.status !== 'active') navigate(updated.status === 'revoked' ? 'revoked' : 'report');
            else if (caseLocked(updated)) navigate('review');
            setNotice('This attempt changed in another tab. The latest saved progress is shown.');
          } catch { setNotice('Progress could not be reloaded. Check your connection and try again.'); }
        } else if (
          offlineChange
          && current?.status === 'active'
          && error instanceof AccountRequestError
          && (error.code === 'network_offline' || error.code === 'request_timeout' || error.code === 'network_error')
        ) {
          offlineActions.current.push({ attemptId: current.id, change: offlineChange, view });
          setNotice(`Connection lost: queued ${offlineActions.current.length} change(s) to sync automatically when reconnected.`);
        } else {
          setQuotaBlocked(error instanceof AccountRequestError && error.code === 'daily_limit_reached');
          setNotice(error instanceof AccountRequestError ? error.message : 'The server could not save your change. Try again.');
        }
      } finally {
        queueDepth.current -= 1;
        if (queueDepth.current === 0) setBusy(false);
      }
    });
  }

  function action(change: ExamAction, view?: WorkspaceScreen) {
    run(current => current?.status === 'active' ? changeAttempt(current, change) : Promise.resolve(current), view, change);
  }

  function recordIncident(incident: Incident) {
    if (latest.current?.status === 'active') action({ type: 'incident', kind: incident.kind });
  }

  useEffect(() => {
    const flushOffline = () => {
      if (offlineActions.current.length === 0) return;
      const activeId = latest.current?.status === 'active' ? latest.current.id : undefined;
      const queued = offlineActions.current.splice(0, offlineActions.current.length);
      for (const item of queued) {
        if (activeId && item.attemptId === activeId) action(item.change, item.view);
      }
    };
    window.addEventListener('online', flushOffline);
    return () => window.removeEventListener('online', flushOffline);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([getExamCatalog(), getActiveAttempt(controller.signal)]).then(async ([{ banks }, { attempt: current }]) => {
      if (controller.signal.aborted) return;
      applySnapshot(current);
      let remembered;
      let previousAttempt;
      try { remembered = session.getItem(PRACTICE_VIEW_KEY); previousAttempt = session.getItem(viewedAttemptKey); } catch { /* Resume remains available on the dashboard. */ }
      const route = readWorkspaceRoute(location.pathname);
      const requested = route.screen === 'dashboard' && location.pathname === '/' ? remembered : route.screen;
      const reportId = route.attemptId ?? previousAttempt;
      if (current?.status === 'active' && (requested === 'exam' || requested === 'review')) {
        navigate(requested === 'review' || caseLocked(current) ? 'review' : 'exam', true);
      } else if (requested === 'checkin' || requested === 'testcenter' || requested === 'systemtest' || requested === 'history' || requested === 'nda' || requested === 'tutorial') {
        navigate(requested, true);
      } else if (reportId && (requested === 'report' || requested === 'revoked' || !current && (requested === 'exam' || requested === 'review'))) {
        const prior = await getAttempt(reportId, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        if (prior && prior.status !== 'active') { applySnapshot(prior); navigate(requested === 'revoked' && prior.status === 'revoked' ? 'revoked' : 'report', true); }
        else navigate('history', true);
      } else if (route.screen !== 'dashboard') navigate('dashboard', true);
      setBankSizes(Object.fromEntries(banks.map(bank => [bank.examId, bank.count])));
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [retry, session]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setTick(performance.now()), 1000);
    const refreshElapsed = () => setTick(performance.now());
    document.addEventListener('visibilitychange', refreshElapsed);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refreshElapsed); };
  }, [active]);

  useEffect(() => {
    if (!active || seconds !== 0 || busy) return;
    const timer = window.setTimeout(() => run(current => current ? getAttempt(current.id) : Promise.resolve(null)), 1200);
    return () => window.clearTimeout(timer);
  }, [active, seconds, busy]);

  const takingExam = screen === 'exam' || screen === 'review';
  const next = questions.findIndex((item, index) => index > (attempt?.current ?? 0) && !locked(item));
  const highlightKey = snapshot && question ? `${snapshot.id}:${question.id}` : '';
  const questionHighlights = highlights[highlightKey] ?? [];
  function adjustZoom(delta: number) {
    setZoom(value => delta === 0 ? 100 : Math.min(160, Math.max(80, value + delta)));
  }
  useEffect(() => {
    if (!takingExam) return;
    function keydown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input:not([type="radio"]):not([type="checkbox"]), textarea, select'))) return;
      const controls: Record<string, number> = { '+': 10, '=': 10, '-': -10, '_': -10, '0': 0 };
      const delta = controls[event.key];
      if (delta === undefined) return;
      event.preventDefault();
      adjustZoom(delta);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [takingExam]);
  useEffect(() => {
    const title = screen === 'exam' ? `Question ${(attempt?.current ?? 0) + 1}` : screen === 'dashboard' ? 'Practice courses' : screen.replace(/^./, char => char.toUpperCase());
    document.title = `${title} | CertiPrep`;
    if (headingRef.current) headingRef.current.focus();
    else {
      const timer = window.setTimeout(() => {
        const heading = document.querySelector<HTMLElement>('main h1');
        if (heading && document.activeElement === document.body) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      }, 120);
      window.scrollTo(0, 0);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo(0, 0);
  }, [screen, attempt?.current]);

  function locked(item?: { caseId?: string }) { return !!item?.caseId && !!attempt?.closedCases?.includes(item.caseId); }

  function go(index?: number, review = false, confirmed = false) {
    if (index !== undefined && locked(questions[index])) return;
    if (!confirmed && screen === 'exam' && question?.caseId && (review || questions[index ?? -1]?.caseId !== question.caseId)) {
      if (attempt?.mode === 'exam') {
        const unanswered = questions.findIndex(item => item.caseId === question.caseId && !isComplete(item, attempt.answers[item.id]));
        if (unanswered >= 0) {
          if (unanswered !== attempt.current) action({ type: 'navigate', current: unanswered }, 'exam');
          setNotice(t('exam.finishCaseFirst'));
          return;
        }
      }
      setLeaveCase({ index, review });
      return;
    }
    setLeaveCase(null);
    action({ type: 'navigate', current: index, review, leaveCase: confirmed }, review ? 'review' : 'exam');
  }

  function openReview() {
    if (!canReview) return;
    setFilter('All');
    go(undefined, true);
  }

  function finish() {
    run(current => current ? submitAttempt(current.id, current.revision) : Promise.resolve(null), 'report');
  }

  function beginCheckin(skip = false) {
    const settings = readSettings(local);
    setPractice(settings);
    if (snapshot?.status === 'active') {
      if (!atCenter && settings.monitor !== 'off') requestExamFullscreen();
      run(() => getAttempt(snapshot.id), caseLocked(snapshot) ? 'review' : 'exam');
      return;
    }
    setAccepted(false);
    setExamTurnstileToken('');
    setTurnstileReset(n => n + 1);
    checkinStart.current = Date.now();
    checkinMs.current = undefined;
    if (skip) { navigate('nda'); return; }
    if (delivery === 'center') { navigate('testcenter'); return; }
    try { session.removeItem(CHECKIN_KEY); } catch { /* Check-in reports storage errors. */ }
    navigate('checkin');
  }

  function beginExam() {
    if (practice.monitor !== 'off' && delivery !== 'center') requestExamFullscreen();
    setFilter('All');
    setHighlights({});
    setZoom(100);
    const token = examTurnstileToken;
    setExamTurnstileToken('');
    setTurnstileReset(n => n + 1);
    run(() => startExam({ examId: config.id, delivery, mode, agreement: accepted, strict: practice.strict, checkinMs: checkinMs.current, ...(token ? { turnstileToken: token } : {}) }), 'exam');
  }

  function returnFromReport() {
    run(async current => (await getActiveAttempt()).attempt ?? current, 'dashboard');
  }

  const saveDelivery: (value: Delivery) => void = value => { setDelivery(value); try { local.setItem('certiprep.delivery', value); } catch { /* Selection remains usable. */ } };
  const saveMode: (value: ExamMode) => void = value => { setMode(value); try { local.setItem('certiprep.mode', value); } catch { /* Selection remains usable. */ } };
  if (/^\/profile\/?$/.test(location.pathname)) return <CandidateProfile user={user} delivery={delivery} mode={mode} onDelivery={saveDelivery} onMode={saveMode} />;
  if (loadError) return <OfflinePage title={t('dash.unableToLoadTitle')} message={t('dash.unableToLoadMsg')} onRetry={() => { setLoadError(false); setRetry(value => value + 1); }} />;
  if (!bankSizes) return screenFallback;

  const warning = notice && <div role="alert" className="storage-warning">
    <span>{notice}</span>
    {quotaBlocked && (
      <button
        type="button"
        className="secondary"
        style={{ marginLeft: '12px' }}
        disabled={requestingQuota}
        onClick={() => {
          setRequestingQuota(true);
          void requestExamQuota('Requesting additional daily exam attempts')
            .then(() => { setQuotaBlocked(false); setNotice(t('dash.requestSent')); })
            .catch(err => setNotice(err instanceof AccountRequestError ? err.message : t('dash.requestFailed')))
            .finally(() => setRequestingQuota(false));
        }}
      >
        {requestingQuota ? t('dash.sending') : t('dash.requestMore')}
      </button>
    )}
  </div>;
  if (screen === 'dashboard') return <>{warning}<Dashboard config={config} banks={bankSizes} onSelect={id => { setSelected(id); try { local.setItem('certiprep.exam', id); } catch { /* Selection remains usable. */ } }} delivery={actualDelivery} onDelivery={saveDelivery} mode={active ? (attempt?.mode ?? mode) : mode} onMode={saveMode} onHistory={() => navigate('history')} snapshot={snapshot} bankCount={bankCount} onSystemTest={() => navigate('systemtest')} onReport={() => navigate('report')} onBegin={() => beginCheckin()} /></>;
  if (screen === 'checkin') return <Suspense fallback={screenFallback}><CheckIn onDashboard={() => navigate('dashboard')} onLaunch={() => {
    checkinMs.current = checkinStart.current ? Date.now() - checkinStart.current : undefined;
    try { session.removeItem(CHECKIN_KEY); } catch { /* Closing the account also clears temporary media. */ }
    navigate('nda');
  }} /></Suspense>;
  if (screen === 'testcenter') return <Suspense fallback={screenFallback}><TestCenter onDashboard={() => navigate('dashboard')} onLaunch={ms => { checkinMs.current = ms; navigate('nda'); }} /></Suspense>;
  if (screen === 'history') return <div className="dashboard min-h-dvh flex flex-col"><div className="portal-layout flex flex-1"><WorkspaceSidebar activePath="history" expanded={subSidebarExpanded} onToggle={toggleSubSidebar} onDashboard={() => navigate('dashboard')} onHistory={() => navigate('history')} onSystemTest={() => navigate('systemtest')} /><div className="flex-1 min-w-0">{warning}<Suspense fallback={screenFallback}><HistoryPage onDashboard={() => navigate('dashboard')} onReport={id => run(() => getAttempt(id), 'report')} /></Suspense></div></div></div>;
  if (screen === 'systemtest') return <Suspense fallback={screenFallback}><SystemTest onDashboard={() => navigate('dashboard')} onSkip={() => beginCheckin(true)} /></Suspense>;
  if (screen === 'revoked') return <main className="revoked"><h1>{t('exam.revokedTitle')}</h1><p>{t('exam.revokedMsg')}</p><button className="primary" onClick={() => navigate('report')}>{t('dash.viewScoreReport')}</button><button className="primary" onClick={returnFromReport}>{t('common.returnToDashboard')}</button></main>;
  if (screen === 'report' && snapshot && snapshot.status !== 'active') return <div className="dashboard min-h-dvh flex flex-col"><div className="portal-layout flex flex-1"><WorkspaceSidebar activePath="report" expanded={subSidebarExpanded} onToggle={toggleSubSidebar} onDashboard={returnFromReport} onHistory={() => navigate('history')} onSystemTest={() => navigate('systemtest')} /><div className="flex-1 min-w-0">{warning}<ScoreReport questions={snapshot.questions} attempt={snapshot.attempt} config={snapshot.config} score={snapshot.score} onDashboard={returnFromReport} /></div></div></div>;
  if (screen === 'tutorial') return <div className="workspace-page"><ExamTutorial onReturn={() => navigate('nda')} /><footer className="portal-footer">{t('app.disclaimer')}</footer></div>;

  let previous = (attempt?.current ?? 0) - 1;
  while (previous >= 0 && locked(questions[previous])) previous--;
  const agreement = screen === 'nda';

  return <div className="exam-shell flex flex-col">
    {warning}
    <header className="exam-header flex items-center justify-between gap-4">
      {takingExam && !atCenter && practice.monitor !== 'off' && active && <ProctorMonitor onIncident={recordIncident} onCameraStream={setCameraStream} />}
      <div><strong>{config.code}</strong> · {config.title}<span className="candidate-name">{user.displayName}</span></div>
      <div className={`exam-progress ${!agreement && seconds <= 300 ? 'time-low' : ''}`}><span className="flex items-center justify-end gap-2"><Icon name="clock" /> {t('exam.timeRemaining')} <strong role="timer" aria-label={t('exam.timeRemaining')}>{formatTime(agreement ? plan.minutes * 60 : seconds)}</strong></span><span>{screen === 'exam' ? t('exam.questionOf', { current: (attempt?.current ?? 0) + 1, total: questions.length }) : agreement ? t('exam.practiceAgreement') : t('exam.examReview')}</span></div>
    </header>
    <div className="exam-toolbar flex items-center">
      {screen === 'exam' && question && <HighlightTools key={highlightKey} root={questionRoot} ranges={questionHighlights}
        onChange={ranges => setHighlights(current => ({ ...current, [highlightKey]: ranges }))} />}
      <span className="exam-toolbar-instruction">{agreement ? t('exam.readAndAccept') : screen === 'review' ? t('exam.completeCount', { done: questions.length - incomplete, total: questions.length }) : t('exam.selectYourAnswer')}</span>
      {takingExam && <div className="exam-view-controls">
        {screen === 'exam' && question && <>
          <button className="flag-button" aria-pressed={attempt?.flagged.includes(question.id)} disabled={busy} onClick={() => action({ type: 'flag', questionId: question.id, flagged: !attempt?.flagged.includes(question.id) })}><Icon name="flag" filled={attempt?.flagged.includes(question.id)} /> {t('exam.flagForReview')}</button>
        </>}
        <div className="exam-zoom">
          <button className="exam-tool-button" aria-label={t('exam.zoomOut')} disabled={zoom === 80} onClick={() => adjustZoom(-10)}>−</button>
          <button className="exam-tool-button" aria-label={`${zoom}% · ${t('exam.zoomReset')}`} onClick={() => adjustZoom(0)}>{zoom}%</button>
          <button className="exam-tool-button" aria-label={t('exam.zoomIn')} disabled={zoom === 160} onClick={() => adjustZoom(10)}>+</button>
        </div>
      </div>}
    </div>
    {takingExam && !atCenter && <><ChatPanel role="Proctor" camera={active ? practice.monitor === 'off' ? 'local' : 'monitor' : undefined} cameraStream={cameraStream} incoming={warnings ? t('exam.warningPrefix', { count: warnings, msg: latestWarning ?? '' }) : t('exam.proctorDefault')} />{warnings > 0 && <div className="proctor-warning" role="alert">{t('exam.proctorWarning', { count: warnings, msg: latestWarning ?? '' })}</div>}</>}
    <main className="exam-content flex-1" ref={questionRoot} style={takingExam ? { zoom: zoom / 100 } : undefined}>
      <HighlightContext.Provider value={questionHighlights}>
      {agreement && <section className="nda-content"><h1 ref={headingRef} tabIndex={-1}>{t('exam.ndaTitle')}</h1><p className="nda-subtitle">{t('exam.ndaSubtitle')}</p><h2>{t('exam.ndaHeading')}</h2><ul><li>{t('exam.ndaBullet1')}</li><li>{t('exam.ndaBullet2')}</li><li>{t('exam.ndaBullet3', { count: plan.count, minutes: plan.minutes })}</li><li>{t('exam.ndaBullet4')}</li></ul><button className="secondary" onClick={() => navigate('tutorial')}>{t('exam.openTutorial')}</button><p>{t('exam.candidateLabel', { name: user.displayName })}</p><label className="accept-label"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />{t('exam.acceptCheckbox')}</label>{turnstileSiteKey && <div className="exam-turnstile"><TurnstileChallenge key={`${turnstileSiteKey}:${turnstileReset}`} action="start_exam" disabled={busy} onToken={token => setExamTurnstileToken(token ?? '')} siteKey={turnstileSiteKey} /></div>}</section>}
      {screen === 'review' && attempt && <section className="review-content"><h1 ref={headingRef} tabIndex={-1}>{t('exam.reviewTitle')}</h1><div className="section-bar">{t('exam.instructions')}</div><p>{t('exam.reviewP1')}</p><p>{t('exam.reviewP2')}</p><div className="review-summary flex flex-wrap justify-between gap-3"><strong>{t('exam.responseSummary')}</strong><span>{t('exam.summaryCounts', { incomplete, flagged })}</span></div><div className="review-filters flex flex-wrap gap-2" aria-label="Filter questions">{(['All', 'Incomplete', 'Flagged'] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'All' ? t('exam.filterAll') : value === 'Incomplete' ? t('exam.filterIncomplete') : t('exam.filterFlagged')} ({value === 'All' ? questions.length : value === 'Incomplete' ? incomplete : flagged})</button>)}</div><div className="review-grid">{questions.map((item, index) => ({ item, index })).filter(({ item }) => filter === 'All' || (filter === 'Flagged' ? attempt.flagged.includes(item.id) : !isComplete(item, attempt.answers[item.id]))).map(({ item, index }) => {
        const marked = attempt.flagged.includes(item.id);
        const complete = isComplete(item, attempt.answers[item.id]);
        return <button key={item.id} className="review-question" disabled={busy || locked(item)} onClick={() => go(index)}><span className={marked ? 'flag-mark active' : 'flag-mark'}><Icon name="flag" filled={marked} /><span className="sr-only">{marked ? 'Flagged, ' : ''}</span></span><span>{t('exam.questionNum', { num: index + 1 })}{locked(item) ? t('exam.sectionClosed') : ''}</span><span className={complete ? 'complete' : 'incomplete'}>{complete ? t('exam.statusComplete') : t('exam.statusIncomplete')}</span></button>;
      })}</div>{((filter === 'Incomplete' && incomplete === 0) || (filter === 'Flagged' && flagged === 0)) && <p role="status" className="empty-state">{t('exam.noFiltered', { filter: filter === 'Incomplete' ? t('exam.filterIncomplete') : t('exam.filterFlagged') })}</p>}</section>}
      {screen === 'exam' && question && attempt && (
        <div className={attempt.mode === 'practice' ? 'practice-exam-layout' : undefined}>
          <section className="question-content"><h1 className="question-heading" ref={headingRef} tabIndex={-1}>{t('exam.questionNum', { num: attempt.current + 1 })}{attempt.mode === 'practice' ? ` · ${t('exam.practiceModeTag')}` : ''}</h1><fieldset className="question-interaction" disabled={busy}><AdvancedQuestion key={question.id} question={question} answer={attempt.answers[question.id] ?? []} onChange={choices => action({ type: 'answer', questionId: question.id, choices })} /></fieldset>{attempt.mode === 'practice' && snapshot?.status === 'active' && snapshot.revealed?.[question.id] && (() => {
            const revealed = snapshot.revealed[question.id];
            const ok = isCorrect({ ...question, answer: revealed.answer } as Question, attempt.answers[question.id]);
            return <aside className={`practice-feedback ${ok ? 'pass-box' : 'fail-box'}`} role="status">
              <p><strong className={ok ? 'pass' : 'fail'}>{ok ? t('exam.correctBang') : t('common.incorrect')}</strong>{question.domain ? ` · ${question.domain}` : ''}</p>
              <p><strong>{t('exam.correctAnswerLabel')}</strong> {describeAnswer(question, revealed.answer)}</p>
              {revealed.explanation && <p className="practice-explanation"><strong>{t('exam.explanationLabel')}</strong> {revealed.explanation}</p>}
            </aside>;
          })()}</section>
          {attempt.mode === 'practice' && (
            <aside className="practice-navigator" aria-label={t('exam.navigatorTitle')}>
              <div className="practice-navigator-head">
                <strong>{t('exam.navigatorTitle')}</strong>
                <span>{t('exam.navigatorCounts', { done: questions.length - incomplete, total: questions.length, flagged })}</span>
              </div>
              <div className="practice-navigator-grid">
                {questions.map((item, index) => {
                  const isCurrent = index === attempt.current;
                  const complete = isComplete(item, attempt.answers[item.id]);
                  const marked = attempt.flagged.includes(item.id);
                  const classes = [
                    'nav-q-btn',
                    isCurrent && 'is-current',
                    complete && 'is-complete',
                    marked && 'is-flagged',
                  ].filter(Boolean).join(' ');
                  const label = [
                    t('exam.questionNum', { num: index + 1 }),
                    complete ? t('exam.statusComplete') : t('exam.statusIncomplete'),
                    marked ? t('exam.filterFlagged') : '',
                  ].filter(Boolean).join(', ');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={classes}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={label}
                      disabled={busy || locked(item)}
                      onClick={() => go(index)}
                    >
                      <span>{index + 1}</span>
                      {marked && <span className="nav-q-flag" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="primary practice-navigator-submit"
                disabled={busy}
                onClick={() => setConfirmation(1)}
              >
                {t('exam.submitExam')}
              </button>
            </aside>
          )}
        </div>
      )}
      </HighlightContext.Provider>
    </main>
    <div className="exam-bottom flex items-center justify-between gap-3">
      {agreement ? <><button onClick={() => navigate('dashboard')}>{t('exam.declineReturn')}</button><button disabled={busy || !accepted || (!!turnstileSiteKey && !examTurnstileToken)} onClick={beginExam}>{t('exam.acceptBegin')} <Icon name="arrow" /></button></> : screen === 'review' ? <><button disabled={busy} onClick={() => setConfirmation(1)}>{t('exam.endReview')}</button><button disabled={busy || locked(question)} onClick={() => navigate('exam')}>{t('exam.returnToQuestion')} <Icon name="arrow" /></button></> : null}
      {screen === 'review' && snapshot && <ExamTools attemptId={snapshot.id} noteboard={atCenter} />}
      {!agreement && screen !== 'review' && <>
        {canReview && <button className="exam-review-action" disabled={busy} onClick={openReview}><Icon name="grid" /> {t('exam.reviewBtn')}</button>}
        {attempt?.mode !== 'practice' && (next >= 0 || canReview || (firstUnanswered >= 0 && firstUnanswered !== attempt?.current)) && (
          <button className="exam-end-action" disabled={busy} onClick={() => setConfirmation(1)}>{t('exam.endExam')}</button>
        )}
        {snapshot && <ExamTools attemptId={snapshot.id} noteboard={atCenter} />}
        <nav className="exam-navigation" aria-label={t('exam.navigation')}>
          <button disabled={busy || previous < 0} onClick={() => go(previous)}><span className="reverse"><Icon name="arrow" /></span> {t('common.previous')}</button>
          {next >= 0
            ? <button disabled={busy} onClick={() => go(next)}>{t('common.next')} <Icon name="arrow" /></button>
            : !canReview && firstUnanswered >= 0 && firstUnanswered !== attempt?.current
              ? <button disabled={busy} onClick={() => go(firstUnanswered)}>{t('exam.nextUnanswered')} <Icon name="arrow" /></button>
              : !canReview && firstUnanswered < 0 && <button disabled={busy} onClick={() => setConfirmation(1)}>{t('exam.endExam')}</button>}
        </nav>
      </>}
    </div><footer className="exam-disclaimer">{t('app.disclaimer')}</footer>
    {leaveCase && <Modal title={t('exam.leaveCaseTitle')} onClose={() => setLeaveCase(null)}><p>{t(attempt?.mode === 'exam' ? 'exam.leaveCompletedCaseMsg' : 'exam.leaveCaseMsg')}</p><div className="dialog-actions"><button className="secondary" autoFocus onClick={() => setLeaveCase(null)}>{t('exam.stayCase')}</button><button className="primary" onClick={() => go(leaveCase.index, leaveCase.review, true)}>{t('exam.leaveSection')}</button></div></Modal>}
    {confirmation > 0 && <Modal key={confirmation} title={confirmation === 1 ? t('exam.endConfirm1Title') : t('exam.endConfirm2Title')} onClose={() => setConfirmation(0)}>{confirmation === 1 ? <><p>{t('exam.endConfirm1P1')}</p><p>{t('exam.endConfirm1P2', { incomplete, flagged })}</p><p>{t('exam.endConfirm1P3')}</p></> : <><p><strong>{t('exam.endConfirm2P1')}</strong></p><p>{t('exam.endConfirm2P2')}</p></>}<div className="dialog-actions"><button className="secondary" disabled={busy} autoFocus onClick={() => setConfirmation(0)}>{t('exam.returnToExam')}</button><button className="primary" disabled={busy} onClick={() => confirmation === 1 ? setConfirmation(2) : finish()}>{confirmation === 1 ? t('exam.continueSubmit') : t('exam.submitExam')}</button></div></Modal>}
  </div>;
}
