import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PRACTICE_VIEW_KEY, usePracticeStorage } from './account-storage';
import ProctorMonitor, { requestExamFullscreen } from './ProctorMonitor';
import type { Incident } from './proctor-rules';
import AdvancedQuestion from './AdvancedQuestion';
import ExamTools from './ExamTools';
import ExamTutorial from './ExamTutorial';
import CourseCatalog from './CourseCatalog';
import OfflinePage from './OfflinePage';
import TurnstileChallenge from './TurnstileChallenge';
import { examConfigs, examPlan } from './data/exams';
import type { ExamConfig } from './data/exams';
const loadTestCenter = () => import('./TestCenter');
const TestCenter = lazy(loadTestCenter);
const loadHistoryPage = () => import('./HistoryPage');
const HistoryPage = lazy(loadHistoryPage);
import { AccountRequestError } from './account-client';
import type { AccountUser } from './account-client';
import { changeAttempt, getActiveAttempt, getAttempt, getExamCatalog, requestExamQuota, startExam, submitAttempt } from './attempt-client';
import type { ExamAction, ExamSnapshot } from './attempt-client';
import type { Delivery, ExamMode } from './exam';
import PracticeSettingsPanel from './PracticeSettings';
import ChatPanel from './ChatPanel';
import { readSettings, warningInterval } from './scenarios';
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
const screenFallback = <main className="report-content" role="status"><h1>Loading…</h1></main>;

const disclaimer = 'Practice simulator - not affiliated with Pearson VUE';
type IconName = 'home' | 'user' | 'flag' | 'clock' | 'arrow' | 'grid' | 'help' | 'chevron';
function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  const paths: Record<IconName, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z" /></>,
    user: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" /></>,
    flag: <><path d="M5 22V3m0 1c5-5 9 5 15 0v11c-6 5-10-5-15 0" fill={filled ? 'currentColor' : 'none'} /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" /></>,
    arrow: <><path d="M3 12h18m-7-7 7 7-7 7" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 1 1 4 3c-1 0-1 1-1 2m0 3h.01" /></>,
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
    return () => { dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="modal" aria-labelledby="modal-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2 id="modal-title">{title}</h2><button aria-label="Close dialog" onClick={onClose}>×</button></header>
    <div className="modal-content">{children}</div>
  </dialog>;
}

function Dashboard({ config, onSelect, snapshot, banks, bankCount, onBegin, onReport, onSystemTest, delivery, onDelivery, mode, onMode, onHistory, user }: { config: ExamConfig; onSelect: (id: string) => void; snapshot: ExamSnapshot | null; banks: Record<string, number>; bankCount: number; onBegin: () => void; onReport: () => void; onSystemTest: () => void; delivery: Delivery; onDelivery: (d: Delivery) => void; mode: ExamMode; onMode: (m: ExamMode) => void; onHistory: () => void; user: AccountUser }) {
  const plan = examPlan(config, bankCount);
  const [info, setInfo] = useState<'profile' | 'help' | null>(null);
  const { local } = usePracticeStorage();
  const lastTest = readLastSystemTest(local);
  const [expanded, setExpanded] = useState(false);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const active = snapshot?.status === 'active';
  return <div className="dashboard min-h-dvh flex flex-col">
    <header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">CertiPrep</div><span className="brand-caption">Practice portal</span></header>
    <div className="portal-bar" />
    <div className="portal-layout flex flex-1">
      <nav className={`sidebar ${expanded ? 'expanded' : ''}`} aria-label="Portal navigation">
        <button aria-label="Toggle navigation labels" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><Icon name="chevron" />{expanded && <span>Navigation</span>}</button>
        <button onClick={() => setInfo('profile')} aria-label="Candidate profile"><Icon name="user" />{expanded && <span>Candidate</span>}</button>
        <button className="selected" aria-current="page" aria-label="Online exam details" onClick={() => setInfo(null)}><Icon name="grid" />{expanded && <span>Exam details</span>}</button>
        <button onClick={onHistory} aria-label="Practice history"><Icon name="clock" />{expanded && <span>History</span>}</button>
        <button onClick={() => setInfo('help')} aria-label="Practice help"><Icon name="help" />{expanded && <span>Help</span>}</button>
      </nav>
      <main className="portal-main flex-1 min-w-0">
        <div className="portal-content">
          <CourseCatalog banks={banks} selected={config.id} active={active} onSelect={id => { if (!active) onSelect(id); detailsHeading.current?.focus(); detailsHeading.current?.scrollIntoView({ block: 'start' }); }} />
          <h2 className="course-exam-heading" ref={detailsHeading} tabIndex={-1}>Online Exam Details</h2>
          <div className="system-banner">We highly recommend that you <button className="text-link" onClick={onSystemTest}>run the system test</button> on the same computer and at the location you will be testing from on exam day to ensure system compatibility. Running the system test helps avoid issues during the exam.</div>
          {lastTest && <p className={`dashboard-system-result ${lastTest.passed ? 'pass' : 'fail'}`}>System test: {lastTest.passed ? 'passed' : 'failed'} <time dateTime={lastTest.date}>{new Date(lastTest.date).toLocaleString()}</time></p>}
          <label className="exam-picker">Exam<select aria-label="Exam" value={config.id} disabled={!!active} onChange={e => onSelect(e.target.value)}>{examConfigs.map(c => <option key={c.id} value={c.id}>{c.id === 'demo' ? c.title : `${c.code} – ${c.title}`}</option>)}</select></label>
          <label className="exam-picker">Delivery<select aria-label="Delivery" value={delivery} disabled={!!active} onChange={e => onDelivery(e.target.value as Delivery)}><option value="onvue">OnVUE online</option><option value="center">Test center</option></select></label>
          <label className="exam-picker">Mode<select aria-label="Mode" value={mode} disabled={!!active} onChange={e => onMode(e.target.value as ExamMode)}><option value="exam">Exam mode (answers after submit)</option><option value="practice">Practice mode (instant answer & explanation)</option></select></label>
          {plan.scaled && <p className="system-banner scaled-note" role="note">This practice bank has {bankCount} questions, fewer than the {config.count} on the real exam. Your attempt uses all {plan.count} questions and the time is scaled proportionally: {plan.minutes} of {config.minutes} minutes.</p>}<section className="details-panel" aria-label="Exam appointment">
            <div className="table-scroll"><table className="details-table">
              <thead><tr><th>Exam</th><th>Delivery</th><th>Practice status</th></tr></thead>
              <tbody><tr>
                <td><strong>Exam</strong><p>{config.code}: {config.title}</p><p className="mt-5">Language: English<br />Exam Length: {plan.minutes} minutes<br />Questions: {plan.count}</p></td>
                <td><strong>Appointment</strong><p>On-demand practice session</p><p>Start Time: When you begin</p><p className="mt-5"><strong>Delivery</strong><br />{delivery === 'center' ? 'Test center (simulated)' : 'OnVUE online practice exam'}</p></td>
                <td><strong>Status</strong><p>{active ? 'In progress' : 'Ready to begin'}</p><p className="mt-5">Your progress and results are saved to your account.</p></td>
              </tr></tbody>
            </table></div>
            <div className="panel-actions flex flex-wrap justify-end gap-3">
              {snapshot && !active && <button className="secondary" onClick={onReport}>View Score Report</button>}
              <button className="primary" onClick={onBegin}>{active ? 'Resume Exam' : 'Begin Exam'}</button>
            </div>
          </section>
          <PracticeSettingsPanel /><section className="policies-panel"><h2>Practice Testing Policies</h2><p>This practice session contains {plan.count} questions. You have {plan.minutes} minutes to complete the exam. You can flag questions for review. Case study sections cannot be revisited after leaving.</p><p>The timer continues if you close or reload the page. Select Begin Exam to complete check-in, then read and accept the practice agreement.</p><details><summary>About this practice exam</summary><p>Scores use a practice-only calculation. System testing is available from the banner above. Use a webcam or pair your phone to rehearse check-in.</p></details></section>
        </div>
      </main>
    </div>
    <footer className="portal-footer">{disclaimer}</footer>
    {info && <Modal title={info === 'profile' ? 'Candidate Profile' : 'Practice Help'} onClose={() => setInfo(null)}>
      {info === 'profile' ? <><p>{user.displayName}</p><p>{user.email}</p></> : <p>Begin Exam opens check-in. You can use Skip check-in (practice) to go straight to the practice agreement. During the exam, select your answer, use Next or Previous to navigate, and Flag for Review to mark a question. Review shows all, incomplete, or flagged questions. End Review asks for confirmation twice before scoring.</p>}
      <div className="dialog-actions"><button className="primary" onClick={() => setInfo(null)}>Close</button></div>
    </Modal>}
  </div>;
}

function ScoreReport({ questions, attempt, config, score, onDashboard }: { questions: Question[]; attempt: Attempt; config: ExamConfig; score: ReturnType<typeof scoreAttempt>; onDashboard: () => void }) {
  const wrong = questions.filter(q => !isCorrect(q, attempt.answers[q.id]));
  return <div className="report-page min-h-dvh">
    <header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">CertiPrep</div><span>Practice Score Report</span></header>
    <main className="report-content">
      <p className="report-code">{config.code} · {attempt.candidate}</p><h1>{config.title}</h1>
      {attempt.timedOut && <p role="status" className="system-banner">Time expired. Your saved answers were submitted automatically.</p>}
      <section className="score-summary"><div><h2>Exam result: <span className={score.passed ? 'pass' : 'fail'}>{score.passed ? 'PASS' : 'FAIL'}</span></h2><p>{score.correct} of {questions.length} questions correct</p></div><div className="score-number"><strong>{score.scaled}</strong><span>Scaled score / 1000</span></div></section>
      <p>Delivery: {attempt.delivery === 'center' ? 'Test center' : 'OnVUE online'} · {percentCorrect(score.correct, questions.length)}% correct</p>
      {questions.length < config.count && <p className="muted">This attempt used all {questions.length} available questions (real exam: {config.count}); time was scaled proportionally.</p>}
      <p>{config.passPercent ? <>Passing rule: <strong>{config.passPercent}% correct</strong> · </> : null}Passing score: <strong>{config.passScore}</strong> · Score range: 100–1000</p>
      <p className="muted">Practice calculation: 100 + (correct answers ÷ {questions.length}) × 900, rounded to the nearest whole number. Multiple-response questions require all correct options; no partial credit. This is not the official AWS scoring model.</p>
      {attempt.revoked && <p role="alert">Exam revoked — this result is for practice review only.</p>}
      <section className="report-section"><h2>Proctoring incidents</h2>{attempt.incidents?.length ? <ol>{attempt.incidents.map((incident, index) => <li key={index}><time dateTime={new Date(incident.at).toISOString()}>{new Date(incident.at).toLocaleString()}</time> — {incident.message}</li>)}</ol> : <p>No incidents recorded.</p>}</section>
      <section className="report-section"><h2>Performance by domain</h2>{Object.keys(score.domains).length ? <table className="domain-table"><thead><tr><th>Domain</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>{Object.entries(score.domains).map(([domain, value]) => <tr key={domain}><td>{domain}</td><td>{value.correct} / {value.total}</td><td>{Math.round(value.correct / value.total * 100)}%</td></tr>)}</tbody></table> : <p>Domain labels are not provided in the imported question bank.</p>}</section>
      <section className="report-section"><h2>Incorrect answers ({wrong.length})</h2>{!wrong.length && <p>All questions were answered correctly.</p>}{wrong.map(q => <details className="wrong-answer" key={q.id}><summary>Question {attempt.ids.indexOf(q.id) + 1} — {(attempt.answers[q.id] ?? []).length ? 'Incorrect' : 'Unanswered'}</summary><p className="question-stem">{q.stem}</p><ul className="answer-list">{q.options.map(o => <li key={o.key}><strong>{o.key}.</strong> {o.text}{q.answer.includes(o.key) && <strong className="pass"> (Correct answer)</strong>}{attempt.answers[q.id]?.includes(o.key) && <em> (Your selection)</em>}</li>)}</ul><p><strong>Your answer:</strong> {describeAnswer(q, attempt.answers[q.id])}<br /><strong>Correct answer:</strong> {describeAnswer(q, q.answer)}</p><p><strong>Explanation:</strong> {q.explanation || 'No explanation was supplied in the source question bank.'}</p></details>)}</section>
      <section className="report-section"><h2>All questions and explanations</h2><details><summary>Show all {questions.length} explanations</summary><ol className="all-explanations">{questions.map(q => <li key={q.id}><p className="question-stem">{q.stem}</p><p><span className={isCorrect(q, attempt.answers[q.id]) ? 'pass' : 'fail'}>{isCorrect(q, attempt.answers[q.id]) ? 'Correct' : 'Incorrect'}</span>{q.domain ? ` · ${q.domain}` : ''}</p><p><strong>Correct answer:</strong> {describeAnswer(q, q.answer)}</p><p><strong>Explanation:</strong> {q.explanation || 'No explanation was supplied.'}</p></li>)}</ol></details></section>
      <button className="primary" onClick={onDashboard}>Return to Dashboard</button>
    </main><footer className="portal-footer">{disclaimer}</footer>
  </div>;
}

const viewedAttemptKey = 'certiprep.viewed-attempt';
type WorkspaceScreen = Screen | 'tutorial' | 'revoked';

function caseLocked(snapshot: ExamSnapshot) {
  const key = snapshot.questions[snapshot.attempt.current]?.caseId;
  return !!key && !!snapshot.attempt.closedCases?.includes(key);
}

export default function App({ user, turnstileSiteKey }: { user: AccountUser; turnstileSiteKey?: string }) {
  const { local, session } = usePracticeStorage();
  const [bankSizes, setBankSizes] = useState<Record<string, number>>();
  const [snapshot, setSnapshot] = useState<ExamSnapshot | null>(null);
  const latest = useRef<ExamSnapshot | null>(null);
  const [anchor, setAnchor] = useState(0);
  const [tick, setTick] = useState(0);
  const [screen, setScreen] = useState<WorkspaceScreen>('dashboard');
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
  const offlineActions = useRef<{ change: ExamAction; view?: WorkspaceScreen }[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [leaveCase, setLeaveCase] = useState<{ index?: number; review?: boolean } | null>(null);
  const [filter, setFilter] = useState<'All' | 'Incomplete' | 'Flagged'>('All');
  const [confirmation, setConfirmation] = useState<0 | 1 | 2>(0);
  const [practice, setPractice] = useState(() => readSettings(local));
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
  const warnings = attempt?.incidents?.length ?? 0;
  const latestWarning = attempt?.incidents?.at(-1)?.message;

  function navigate(next: WorkspaceScreen) {
    setScreen(next);
    try { session.setItem(PRACTICE_VIEW_KEY, next); } catch { /* Resume remains available through the account. */ }
  }

  function applySnapshot(next: ExamSnapshot | null) {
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
          && error instanceof AccountRequestError
          && (error.code === 'network_offline' || error.code === 'request_timeout' || error.code === 'network_error')
        ) {
          offlineActions.current.push({ change: offlineChange, view });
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
      const queued = offlineActions.current.splice(0, offlineActions.current.length);
      for (const item of queued) {
        action(item.change, item.view);
      }
    };
    window.addEventListener('online', flushOffline);
    return () => window.removeEventListener('online', flushOffline);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([getExamCatalog(controller.signal), getActiveAttempt(controller.signal)]).then(async ([{ banks }, { attempt: current }]) => {
      if (controller.signal.aborted) return;
      applySnapshot(current);
      let remembered;
      let previousAttempt;
      try { remembered = session.getItem(PRACTICE_VIEW_KEY); previousAttempt = session.getItem(viewedAttemptKey); } catch { /* Resume remains available on the dashboard. */ }
      if (current?.status === 'active' && (remembered === 'exam' || remembered === 'review')) setScreen(remembered === 'review' || caseLocked(current) ? 'review' : 'exam');
      else if (remembered === 'checkin' || remembered === 'testcenter' || remembered === 'systemtest' || remembered === 'history' || remembered === 'nda' || remembered === 'tutorial') setScreen(remembered);
      else if (!current && previousAttempt && (remembered === 'report' || remembered === 'revoked' || remembered === 'exam' || remembered === 'review')) {
        const prior = await getAttempt(previousAttempt, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        if (prior && prior.status !== 'active') { applySnapshot(prior); setScreen(remembered === 'revoked' && prior.status === 'revoked' ? 'revoked' : 'report'); }
      }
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
  useEffect(() => {
    const interval = warningInterval(practice.frequency);
    if (!interval || atCenter || !takingExam || !active) return;
    const timer = window.setInterval(() => recordIncident({ at: Date.now(), kind: 'reminder', message: '' }), interval);
    return () => clearInterval(timer);
  }, [takingExam, atCenter, active, practice.frequency]);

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
      setLeaveCase({ index, review });
      return;
    }
    setLeaveCase(null);
    action({ type: 'navigate', current: index, review, leaveCase: confirmed }, review ? 'review' : 'exam');
  }

  function finish() {
    run(current => current ? submitAttempt(current.id, current.revision) : Promise.resolve(null), 'report');
  }

  function beginCheckin() {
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
    if (delivery === 'center') { navigate('testcenter'); return; }
    try { session.removeItem(CHECKIN_KEY); } catch { /* Check-in reports storage errors. */ }
    navigate('checkin');
  }

  function beginExam() {
    if (practice.monitor !== 'off' && delivery !== 'center') requestExamFullscreen();
    setFilter('All');
    const token = examTurnstileToken;
    setExamTurnstileToken('');
    setTurnstileReset(n => n + 1);
    run(() => startExam({ examId: config.id, delivery, mode, agreement: accepted, strict: practice.strict, checkinMs: checkinMs.current, ...(token ? { turnstileToken: token } : {}) }), 'exam');
  }

  function returnFromReport() {
    run(async current => (await getActiveAttempt()).attempt ?? current, 'dashboard');
  }

  if (loadError) return <OfflinePage title="Unable to load practice exams" message="Check your connection to CertiPrep and try again." onRetry={() => { setLoadError(false); setRetry(value => value + 1); }} />;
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
            .then(() => { setQuotaBlocked(false); setNotice('Request sent to administrator. You can start more exams once approved.'); })
            .catch(err => setNotice(err instanceof AccountRequestError ? err.message : 'Could not send request. Try again.'))
            .finally(() => setRequestingQuota(false));
        }}
      >
        {requestingQuota ? 'Sending…' : 'Request more attempts'}
      </button>
    )}
  </div>;
  if (screen === 'dashboard') return <>{warning}<Dashboard user={user} config={config} banks={bankSizes} onSelect={id => { setSelected(id); try { local.setItem('certiprep.exam', id); } catch { /* Selection remains usable. */ } }} delivery={actualDelivery} onDelivery={value => { setDelivery(value); try { local.setItem('certiprep.delivery', value); } catch { /* Selection remains usable. */ } }} mode={active ? (attempt?.mode ?? mode) : mode} onMode={value => { setMode(value); try { local.setItem('certiprep.mode', value); } catch { /* Selection remains usable. */ } }} onHistory={() => navigate('history')} snapshot={snapshot} bankCount={bankCount} onSystemTest={() => navigate('systemtest')} onReport={() => navigate('report')} onBegin={beginCheckin} /></>;
  if (screen === 'checkin') return <Suspense fallback={screenFallback}><CheckIn onDashboard={() => navigate('dashboard')} onLaunch={() => {
    checkinMs.current = checkinStart.current ? Date.now() - checkinStart.current : undefined;
    try { session.removeItem(CHECKIN_KEY); } catch { /* Closing the account also clears temporary media. */ }
    navigate('nda');
  }} /></Suspense>;
  if (screen === 'testcenter') return <Suspense fallback={screenFallback}><TestCenter onDashboard={() => navigate('dashboard')} onLaunch={ms => { checkinMs.current = ms; navigate('nda'); }} /></Suspense>;
  if (screen === 'history') return <>{warning}<Suspense fallback={screenFallback}><HistoryPage onDashboard={() => navigate('dashboard')} onReport={id => run(() => getAttempt(id), 'report')} /></Suspense></>;
  if (screen === 'systemtest') return <Suspense fallback={screenFallback}><SystemTest onDashboard={() => navigate('dashboard')} /></Suspense>;
  if (screen === 'revoked') return <main className="revoked"><h1>Exam revoked (simulation)</h1><p>Three proctor warnings ended this strict-mode practice session. The attempt is recorded in your practice history.</p><button className="primary" onClick={() => navigate('report')}>View Score Report</button><button className="primary" onClick={returnFromReport}>Return to Dashboard</button></main>;
  if (screen === 'report' && snapshot && snapshot.status !== 'active') return <>{warning}<ScoreReport questions={snapshot.questions} attempt={snapshot.attempt} config={snapshot.config} score={snapshot.score} onDashboard={returnFromReport} /></>;
  if (screen === 'tutorial') return <ExamTutorial onReturn={() => navigate('nda')} />;

  let previous = (attempt?.current ?? 0) - 1;
  while (previous >= 0 && locked(questions[previous])) previous--;
  const next = questions.findIndex((item, index) => index > (attempt?.current ?? 0) && !locked(item));
  const agreement = screen === 'nda';

  return <div className="exam-shell min-h-dvh flex flex-col">
    {warning}
    {!agreement && !atCenter && <><ChatPanel role="Proctor" incoming={warnings ? `Warning ${warnings}: ${latestWarning}` : 'Your simulated proctor is available if you need help.'} />{warnings > 0 && <div className="proctor-warning" role="alert">Proctor warning {warnings}: {latestWarning}</div>}</>}
    <header className="exam-header flex items-center justify-between gap-4">
      {!agreement && !atCenter && practice.monitor !== 'off' && active && <ProctorMonitor onIncident={recordIncident} />}
      <div><strong>{config.code}</strong> · {config.title}<span className="candidate-name">{user.displayName}</span></div>
      <div className={`exam-progress ${!agreement && seconds <= 300 ? 'time-low' : ''}`}><span className="flex items-center justify-end gap-2"><Icon name="clock" /> Time Remaining <strong role="timer" aria-label="Time remaining">{formatTime(agreement ? plan.minutes * 60 : seconds)}</strong></span><span>{screen === 'exam' ? `Question ${(attempt?.current ?? 0) + 1} of ${questions.length}` : agreement ? 'Practice agreement' : 'Exam Review'}</span></div>
    </header>
    <div className="exam-toolbar flex items-center justify-between">
      <span>{agreement ? 'Read and accept before continuing' : screen === 'review' ? `${questions.length - incomplete} of ${questions.length} complete` : 'Select your answer'}</span>
      {screen === 'exam' && question && <button className="flag-button" aria-pressed={attempt?.flagged.includes(question.id)} disabled={busy} onClick={() => action({ type: 'flag', questionId: question.id, flagged: !attempt?.flagged.includes(question.id) })}><Icon name="flag" filled={attempt?.flagged.includes(question.id)} /> Flag for Review</button>}
    </div>
    <main className="exam-content flex-1">
      {agreement && <section className="nda-content"><h1 ref={headingRef} tabIndex={-1}>Non-Disclosure Agreement</h1><p className="nda-subtitle">Practice simulation agreement</p><h2>Please read before you begin</h2><ul><li>Use this session to learn the exam interface.</li><li>Use only study content you are permitted to use. Keep certification exam questions confidential.</li><li>This practice exam contains {plan.count} questions and allows {plan.minutes} minutes. The clock starts when you select Accept and Begin Exam.</li><li>You may review answers until submission, except case study sections you have left.</li></ul><button className="secondary" onClick={() => navigate('tutorial')}>Open exam tutorial</button><p>Candidate: {user.displayName}</p><label className="accept-label"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />I have read and accept this practice agreement.</label>{turnstileSiteKey && <div className="exam-turnstile"><TurnstileChallenge key={`${turnstileSiteKey}:${turnstileReset}`} action="start_exam" disabled={busy} onToken={token => setExamTurnstileToken(token ?? '')} siteKey={turnstileSiteKey} /></div>}</section>}
      {screen === 'review' && attempt && <section className="review-content"><h1 ref={headingRef} tabIndex={-1}>Exam Review</h1><div className="section-bar">Instructions</div><p>Select a question to review or change your answer. Incomplete questions have fewer than the required number of answers selected.</p><p>Select <strong>End Review</strong> when you are ready to submit your exam.</p><div className="review-summary flex flex-wrap justify-between gap-3"><strong>Response Summary</strong><span>{incomplete} incomplete · {flagged} flagged</span></div><div className="review-filters flex flex-wrap gap-2" aria-label="Filter questions">{(['All', 'Incomplete', 'Flagged'] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value} ({value === 'All' ? questions.length : value === 'Incomplete' ? incomplete : flagged})</button>)}</div><div className="review-grid">{questions.map((item, index) => ({ item, index })).filter(({ item }) => filter === 'All' || (filter === 'Flagged' ? attempt.flagged.includes(item.id) : !isComplete(item, attempt.answers[item.id]))).map(({ item, index }) => {
        const marked = attempt.flagged.includes(item.id);
        const complete = isComplete(item, attempt.answers[item.id]);
        return <button key={item.id} className="review-question" disabled={busy || locked(item)} onClick={() => go(index)}><span className={marked ? 'flag-mark active' : 'flag-mark'}><Icon name="flag" filled={marked} /><span className="sr-only">{marked ? 'Flagged, ' : ''}</span></span><span>Question {index + 1}{locked(item) ? ' (Section closed)' : ''}</span><span className={complete ? 'complete' : 'incomplete'}>{complete ? 'Complete' : 'Incomplete'}</span></button>;
      })}</div>{((filter === 'Incomplete' && incomplete === 0) || (filter === 'Flagged' && flagged === 0)) && <p role="status" className="empty-state">No {filter.toLowerCase()} questions.</p>}</section>}
      {screen === 'exam' && question && attempt && <section className="question-content"><h1 className="question-heading" ref={headingRef} tabIndex={-1}>Question {attempt.current + 1}{attempt.mode === 'practice' ? ' · Practice mode' : ''}</h1><fieldset className="question-interaction" disabled={busy}><AdvancedQuestion key={question.id} question={question} answer={attempt.answers[question.id] ?? []} onChange={choices => action({ type: 'answer', questionId: question.id, choices })} /></fieldset>{attempt.mode === 'practice' && snapshot?.status === 'active' && snapshot.revealed?.[question.id] && (() => {
        const revealed = snapshot.revealed[question.id];
        const ok = isCorrect({ ...question, answer: revealed.answer } as Question, attempt.answers[question.id]);
        return <aside className={`practice-feedback ${ok ? 'pass-box' : 'fail-box'}`} role="status">
          <p><strong className={ok ? 'pass' : 'fail'}>{ok ? 'Correct!' : 'Incorrect'}</strong>{question.domain ? ` · ${question.domain}` : ''}</p>
          <p><strong>Correct answer:</strong> {describeAnswer(question, revealed.answer)}</p>
          {revealed.explanation && <p className="practice-explanation"><strong>Explanation:</strong> {revealed.explanation}</p>}
        </aside>;
      })()}</section>}
    </main>
    <div className="exam-bottom flex items-center justify-between gap-3">
      {agreement ? <><button onClick={() => navigate('dashboard')}>Decline / Return</button><button disabled={busy || !accepted || (!!turnstileSiteKey && !examTurnstileToken)} onClick={beginExam}>Accept and Begin Exam <Icon name="arrow" /></button></> : screen === 'review' ? <><button disabled={busy} onClick={() => setConfirmation(1)}>End Review</button><button disabled={busy || locked(question)} onClick={() => navigate('exam')}>Return to Question <Icon name="arrow" /></button></> : <><div className="flex gap-2"><button disabled={busy} onClick={() => { setFilter('All'); go(undefined, true); }}><Icon name="grid" /> Review</button><button disabled={busy} onClick={() => setConfirmation(1)}>End Exam</button></div><div className="flex gap-2"><button disabled={busy || previous < 0} onClick={() => go(previous)}><span className="reverse"><Icon name="arrow" /></span> Previous</button><button disabled={busy} onClick={() => { if (next >= 0) go(next); else { setFilter('All'); go(undefined, true); } }}>Next <Icon name="arrow" /></button></div></>}
      {!agreement && snapshot && <ExamTools attemptId={snapshot.id} noteboard={atCenter} />}
    </div><footer className="exam-disclaimer">{disclaimer}</footer>
    {leaveCase && <Modal title="Leave case study?" onClose={() => setLeaveCase(null)}><p>Once you leave this case study section, you cannot return or change its answers, including unanswered questions.</p><div className="dialog-actions"><button className="secondary" autoFocus onClick={() => setLeaveCase(null)}>Stay in case study</button><button className="primary" onClick={() => go(leaveCase.index, leaveCase.review, true)}>Leave section</button></div></Modal>}
    {confirmation > 0 && <Modal key={confirmation} title={confirmation === 1 ? 'End Exam — Confirmation 1 of 2' : 'Submit Exam — Confirmation 2 of 2'} onClose={() => setConfirmation(0)}>{confirmation === 1 ? <><p>You have chosen to end this exam.</p><p><strong>{incomplete} incomplete question{incomplete === 1 ? '' : 's'}</strong> and <strong>{flagged} flagged question{flagged === 1 ? '' : 's'}</strong> remain. Incomplete answers will be scored as incorrect.</p><p>Do you want to continue to final confirmation?</p></> : <><p><strong>Are you sure you want to submit your exam?</strong></p><p>You will no longer be able to change your answers.</p></>}<div className="dialog-actions"><button className="secondary" disabled={busy} autoFocus onClick={() => setConfirmation(0)}>Return to Exam</button><button className="primary" disabled={busy} onClick={() => confirmation === 1 ? setConfirmation(2) : finish()}>{confirmation === 1 ? 'Continue to Submit' : 'Submit Exam'}</button></div></Modal>}
  </div>;
}
