import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import ProctorMonitor, { requestExamFullscreen } from './ProctorMonitor';
import type { Incident } from './proctor-rules';
import AdvancedQuestion from './AdvancedQuestion';
import ExamTools from './ExamTools';
import { examConfigs, examPlan } from './data/exams';
import type { ExamConfig } from './data/exams';
const loadTestCenter = () => import('./TestCenter');
const TestCenter = lazy(loadTestCenter);
const loadHistoryPage = () => import('./HistoryPage');
const HistoryPage = lazy(loadHistoryPage);
import { saveHistoryEntry } from './history';
import type { Delivery } from './exam';
import PracticeSettingsPanel from './PracticeSettings';
import ChatPanel from './ChatPanel';
import { readSettings, isRevoked, warningInterval, WARNING_MESSAGES } from './scenarios';
import type { ReactNode } from 'react';
import { createAttempt, describeAnswer, formatTime, isComplete, isCorrect, remainingSeconds, restoreState, scoreAttempt, percentCorrect, STORAGE_KEY } from './exam';
import type { Attempt, Question, SavedState, Screen } from './exam';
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

function Dashboard({ config, onSelect, state, bankCount, onBegin, onReport, onSystemTest, delivery, onDelivery, onHistory }: { config: ExamConfig; onSelect: (id: string) => void; state: SavedState; bankCount: number; onBegin: () => void; onReport: () => void; onSystemTest: () => void; delivery: Delivery; onDelivery: (d: Delivery) => void; onHistory: () => void }) {
  const plan = examPlan(config, bankCount);
  const [info, setInfo] = useState<'profile' | 'help' | null>(null);
  const lastTest = readLastSystemTest();
  const [expanded, setExpanded] = useState(false);
  const active = state.attempt && state.attempt.completedAt === undefined;
  return <div className="dashboard min-h-dvh flex flex-col">
    <header className="brand-header flex items-center justify-between"><div className="brand" aria-label="P Sim">P <span>|</span> Sim</div><span className="brand-caption">CertiPrep VUE · Practice portal</span></header>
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
        <div className="page-title"><h1>Online Exam Details</h1></div>
        <div className="portal-content">
          <div className="system-banner">We highly recommend that you <button className="text-link" onClick={onSystemTest}>run the system test</button> on the same computer and at the location you will be testing from on exam day to ensure system compatibility. Running the system test helps avoid issues during the exam.</div>
          {lastTest && <p className={`dashboard-system-result ${lastTest.passed ? 'pass' : 'fail'}`}>System test: {lastTest.passed ? 'passed' : 'failed'} <time dateTime={lastTest.date}>{new Date(lastTest.date).toLocaleString()}</time></p>}
          <label className="exam-picker">Exam<select aria-label="Exam" value={config.id} disabled={!!active} onChange={e => onSelect(e.target.value)}>{examConfigs.map(c => <option key={c.id} value={c.id}>{c.id === 'demo' ? c.title : `${c.code} – ${c.title}`}</option>)}</select></label>
          <label className="exam-picker">Delivery<select aria-label="Delivery" value={delivery} disabled={!!active} onChange={e => onDelivery(e.target.value as Delivery)}><option value="onvue">OnVUE online</option><option value="center">Test center</option></select></label>
          {plan.scaled && <p className="system-banner scaled-note" role="note">This practice bank has {bankCount} questions, fewer than the {config.count} on the real exam. Your attempt uses all {plan.count} questions and the time is scaled proportionally: {plan.minutes} of {config.minutes} minutes.</p>}<section className="details-panel" aria-label="Exam appointment">
            <div className="table-scroll"><table className="details-table">
              <thead><tr><th>Description</th><th>Details</th><th>Order Information</th></tr></thead>
              <tbody><tr>
                <td><strong>Exam</strong><p>{config.code}: {config.title}</p><p className="mt-5">Language: English<br />Exam Length: {plan.minutes} minutes<br />Questions: {plan.count}</p></td>
                <td><strong>Appointment</strong><p>On-demand practice session</p><p>Start Time: When you begin</p><p className="mt-5"><strong>Delivery</strong><br />{delivery === 'center' ? 'Test center (simulated)' : 'OnVUE online practice exam'}</p></td>
                <td><strong>Order Number/Invoice</strong><p>SIM-{config.code}</p><strong>Registration ID</strong><p>PRACTICE-001</p><strong>Status</strong><p>{active ? 'In progress' : state.attempt ? 'Completed' : 'Ready to begin'}</p></td>
              </tr></tbody>
            </table></div>
            <div className="panel-actions flex flex-wrap justify-end gap-3">
              {state.attempt?.completedAt !== undefined && <button className="secondary" onClick={onReport}>View Score Report</button>}
              <button className="primary" onClick={onBegin}>{active ? 'Resume Exam' : 'Begin Exam'}</button>
            </div>
          </section>
          <PracticeSettingsPanel /><section className="policies-panel"><h2>Practice Testing Policies</h2><p>This practice session contains {plan.count} questions. You have {plan.minutes} minutes to complete the exam. You can flag questions for review. Case study sections cannot be revisited after leaving.</p><p>Your progress is saved in this browser. The timer continues if you close or reload the page. Select Begin Exam to complete check-in, then read and accept the practice agreement.</p><details><summary>About this practice exam</summary><p>Questions come from the selected practice bank ({bankCount.toLocaleString()} questions). Scores use a practice-only calculation and are not an official AWS exam result. System testing is available from the banner above. Desktop webcam check-in is available. Mobile check-in and simulated greeter/proctor practice are available in Practice settings.</p></details></section>
        </div>
      </main>
    </div>
    <footer className="portal-footer">{disclaimer}</footer>
    {info && <Modal title={info === 'profile' ? 'Candidate Profile' : 'Practice Help'} onClose={() => setInfo(null)}>
      {info === 'profile' ? <p>Candidate: {state.attempt?.candidate ?? 'Practice Candidate'}. You can enter your name on the practice agreement screen before starting a new exam.</p> : <p>Begin Exam opens check-in. You can use Skip check-in (practice) to go straight to the practice agreement. During the exam, select your answer, use Next or Previous to navigate, and Flag for Review to mark a question. Review shows all, incomplete, or flagged questions. End Review asks for confirmation twice before scoring.</p>}
      <div className="dialog-actions"><button className="primary" onClick={() => setInfo(null)}>Close</button></div>
    </Modal>}
  </div>;
}

function ScoreReport({ questions, attempt, onDashboard }: { questions: Question[]; attempt: Attempt; onDashboard: () => void }) {
  const config = examConfigs.find(c => c.id === attempt.examId) ?? examConfigs[0];
  const score = scoreAttempt(questions, attempt);
  const wrong = questions.filter(q => !isCorrect(q, attempt.answers[q.id]));
  return <div className="report-page min-h-dvh">
    <header className="brand-header flex items-center justify-between"><div className="brand">P <span>|</span> Sim</div><span>Practice Score Report</span></header>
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

export default function App({ banks }: { banks: Record<string, Question[]> }) {
  const saaBank = banks['saa-c03'];
  useEffect(() => { const id = window.setTimeout(preloadScreens, 300); return () => window.clearTimeout(id); }, []);
  const allBank = Object.values(banks).flat();
  const bankSizes = Object.fromEntries(Object.entries(banks).map(([id, b]) => [id, b.length]));
  const [selected, setSelected] = useState(() => { try { return localStorage.getItem('certiprep.exam') ?? 'saa-c03'; } catch { return 'saa-c03'; } });
  const [delivery, setDelivery] = useState<Delivery>(() => { try { return localStorage.getItem('certiprep.delivery') === 'center' ? 'center' : 'onvue'; } catch { return 'onvue'; } });
  const byId = new Map(allBank.map(q => [q.id, q]));
  const [state, setState] = useState<SavedState>(() => {
    try { return restoreState(localStorage.getItem(STORAGE_KEY), allBank, Date.now(), bankSizes); }
    catch { return { version: 1, screen: 'dashboard', attempt: null }; }
  });
  const config = examConfigs.find(c => c.id === (state.attempt ? state.attempt.examId ?? 'saa-c03' : selected)) ?? examConfigs[0];
  const bank = banks[config.id] ?? saaBank;
  const atCenter = (state.attempt?.delivery ?? delivery) === 'center';
  const checkinMs = useRef<number | undefined>(undefined);
  const checkinStart = useRef<number | undefined>(undefined);
  const [leaveCase, setLeaveCase] = useState<{index?: number; review?: boolean} | null>(null);
  const [practice, setPractice] = useState(readSettings);
  const [warnings, setWarnings] = useState(() => { try { return Number(sessionStorage.getItem('certiprep.proctor.warnings')) || 0; } catch { return 0; } });
  useEffect(() => { try { sessionStorage.setItem('certiprep.proctor.warnings', String(warnings)); } catch { /* Current session still works. */ } }, [warnings]);
  const [now, setNow] = useState(Date.now());
  const [storageWarning, setStorageWarning] = useState('');
  const [candidate, setCandidate] = useState('Practice Candidate');
  const [accepted, setAccepted] = useState(false);
  const [filter, setFilter] = useState<'All' | 'Incomplete' | 'Flagged'>('All');
  const [confirmation, setConfirmation] = useState<0 | 1 | 2>(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { screen, attempt } = state;
  const questions = attempt?.ids.map(id => byId.get(id)!) ?? [];
  const question = attempt ? questions[attempt.current] : undefined;
  const seconds = attempt ? remainingSeconds(attempt, now) : 7800;
  const incomplete = questions.filter(q => !isComplete(q, attempt?.answers[q.id])).length;
  const flagged = attempt?.flagged.length ?? 0;

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); setStorageWarning(''); }
    catch { setStorageWarning('Progress could not be saved in this browser. Keep this tab open to finish your exam.'); }
  }, [state]);
  useEffect(() => {
    if (!attempt || attempt.completedAt === undefined || !questions.length) return;
    const s = scoreAttempt(questions, attempt);
    saveHistoryEntry({ id: `${attempt.examId ?? 'saa-c03'}-${attempt.startedAt}`, examId: attempt.examId ?? 'saa-c03', examCode: config.code, delivery: attempt.delivery ?? 'onvue', date: attempt.completedAt, score: s.scaled, percent: percentCorrect(s.correct, questions.length), passed: s.passed, timeUsedMs: attempt.completedAt - attempt.startedAt, checkinMs: attempt.checkinMs ?? 0, incidents: attempt.incidents?.length ?? 0, domains: s.domains });
  }, [attempt?.completedAt]);
  useEffect(() => {
    if (!attempt || attempt.completedAt !== undefined) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [attempt?.deadline, attempt?.completedAt]);
  useEffect(() => {
    if (attempt && attempt.completedAt === undefined && seconds === 0) {
      setConfirmation(0);
      setState(previous => previous.attempt ? { ...previous, screen: 'report', attempt: { ...previous.attempt, completedAt: previous.attempt.deadline, timedOut: true } } : previous);
    }
  }, [seconds, attempt]);
  useEffect(() => {
    document.title = screen === 'exam' && attempt ? `Question ${attempt.current + 1} | CertiPrep VUE` : `${screen === 'dashboard' ? 'Online Exam Details' : screen === 'systemtest' ? 'System Test' : screen === 'checkin' ? 'Check-in' : screen === 'testcenter' ? 'Test Center Check-in' : screen === 'history' ? 'Practice History' : screen === 'nda' ? 'Practice Agreement' : screen === 'review' ? 'Exam Review' : 'Score Report'} | CertiPrep VUE`;
    if (headingRef.current) headingRef.current.focus();
    else {
      // Lazy screens mount after Suspense resolves; move focus to their main heading for screen readers.
      const timer = window.setTimeout(() => { const h = document.querySelector<HTMLElement>('main h1, h1'); if (h && !h.contains(document.activeElement) && (document.activeElement === document.body || !document.activeElement)) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }, 120);
      window.scrollTo(0, 0);
      return () => window.clearTimeout(timer);
    }
    window.scrollTo(0, 0);
  }, [screen, attempt?.current]);

  const navigate = (next: Screen) => setState(previous => ({ ...previous, screen: next }));
  const updateAttempt = (change: (a: Attempt) => Attempt) => setState(previous => {
    if (!previous.attempt || previous.attempt.completedAt !== undefined) return previous;
    if (Date.now() >= previous.attempt.deadline) return { ...previous, screen: 'report', attempt: { ...previous.attempt, completedAt: previous.attempt.deadline, timedOut: true } };
    return { ...previous, attempt: change(previous.attempt) };
  });
  const locked = (q?: Question) => !!q?.caseId && !!attempt?.closedCases?.includes(q.caseId);
  const go = (index?: number, review = false, confirmed = false) => {
    if (index !== undefined && locked(questions[index])) return;
    if (!confirmed && screen === 'exam' && question?.caseId && (review || questions[index ?? -1]?.caseId !== question.caseId)) { setLeaveCase({index, review}); return; }
    updateAttempt(a => ({ ...a, current: index ?? a.current, closedCases: confirmed && question?.caseId ? [...new Set([...(a.closedCases ?? []), question.caseId])] : a.closedCases }));
    setLeaveCase(null); navigate(review ? 'review' : 'exam');
  };
  const jump = (index: number) => go(index);
  const finish = () => {
    setConfirmation(0);
    setState(previous => previous.attempt ? { ...previous, screen: 'report', attempt: { ...previous.attempt, completedAt: Math.min(Date.now(), previous.attempt.deadline), timedOut: Date.now() >= previous.attempt.deadline } } : previous);
  };

  const revoked = !atCenter && (!!attempt?.revoked || isRevoked(warnings, practice.strict));
  const recordIncident = (incident: Incident) => {
    setWarnings(n => n + 1);
    setState(previous => {
      if (!previous.attempt || previous.attempt.completedAt !== undefined || previous.attempt.revoked) return previous;
      const incidents = [...(previous.attempt.incidents ?? []), incident];
      return { ...previous, attempt: { ...previous.attempt, incidents, revoked: practice.strict && incidents.length >= 3 } };
    });
  };
  const latestWarning = attempt?.incidents?.at(-1)?.message ?? WARNING_MESSAGES[(warnings - 1) % 2];
  useEffect(() => {
    const interval = warningInterval(practice.frequency);
    if (!interval || atCenter || !['exam', 'review'].includes(screen) || revoked || attempt?.completedAt !== undefined) return;
    const timer = setInterval(() => recordIncident({ at: Date.now(), kind: 'reminder', message: WARNING_MESSAGES[Math.floor(Date.now() / interval) % 2] }), interval);
    return () => clearInterval(timer);
  }, [screen === 'exam' || screen === 'review', practice.frequency, revoked, attempt?.completedAt]);
  if (revoked && ['exam', 'review'].includes(screen)) return <main className="revoked"><h1>Exam revoked (simulation)</h1><p>Three proctor warnings ended this strict-mode practice session. This is a simulation only.</p><button className="primary" onClick={finish}>View Score Report</button><button className="primary" onClick={() => { setWarnings(0); setState({ version: 1, screen: 'dashboard', attempt: null }); }}>Return to Dashboard</button></main>;

  const warning = storageWarning && <div role="alert" className="storage-warning">{storageWarning}</div>;
  if (screen === 'checkin') return <>{warning}<Suspense fallback={screenFallback}><CheckIn onDashboard={() => navigate('dashboard')} onLaunch={() => { checkinMs.current = checkinStart.current ? Date.now() - checkinStart.current : undefined; setAccepted(false); navigate('nda'); }} /></Suspense></>;
  if (screen === 'testcenter') return <>{warning}<Suspense fallback={screenFallback}><TestCenter onDashboard={() => navigate('dashboard')} onLaunch={ms => { checkinMs.current = ms; setAccepted(false); navigate('nda'); }} /></Suspense></>;
  if (screen === 'history') return <>{warning}<Suspense fallback={screenFallback}><HistoryPage onDashboard={() => navigate('dashboard')} /></Suspense></>;
  if (screen === 'systemtest') return <>{warning}<Suspense fallback={screenFallback}><SystemTest onDashboard={() => navigate('dashboard')} /></Suspense></>;
  if (screen === 'dashboard') return <>{warning}<Dashboard config={config} onSelect={id => { setSelected(id); try {localStorage.setItem('certiprep.exam',id);} catch { /* Selection remains usable. */ } setState({version:1,screen:'dashboard',attempt:null}); }} delivery={delivery} onDelivery={d => { setDelivery(d); try { localStorage.setItem('certiprep.delivery', d); } catch { /* Selection remains usable. */ } }} onHistory={() => navigate('history')} state={state} bankCount={bank.length} onSystemTest={() => navigate('systemtest')} onReport={() => navigate('report')} onBegin={() => {
    setPractice(readSettings());
    if (attempt && attempt.completedAt === undefined) { if (readSettings().monitor !== 'off') requestExamFullscreen(); setNow(Date.now()); navigate('exam'); }
    else { setWarnings(0); setAccepted(false); setCandidate(attempt?.candidate ?? 'Practice Candidate'); checkinStart.current = Date.now(); checkinMs.current = undefined; if (delivery === 'center') { navigate('testcenter'); return; } try { sessionStorage.removeItem(CHECKIN_KEY); } catch { /* Check-in reports storage errors. */ } navigate('checkin'); }
  }} /></>;
  if (screen === 'report' && attempt) return <>{warning}<ScoreReport questions={questions} attempt={attempt} onDashboard={() => navigate('dashboard')} /></>;

  return <div className="exam-shell min-h-dvh flex flex-col">
    {warning}
    {screen !== 'nda' && !atCenter && <><ChatPanel role="Proctor" incoming={warnings ? `Warning ${warnings}: ${latestWarning}` : 'Your simulated proctor is available if you need help.'} />{warnings > 0 && <div className="proctor-warning" role="alert">Proctor warning {warnings}: {latestWarning}</div>}</>}
    <header className="exam-header flex items-center justify-between gap-4">
      {screen !== 'nda' && !atCenter && practice.monitor !== 'off' && !revoked && attempt?.completedAt === undefined && <ProctorMonitor onIncident={recordIncident} />}
      <div><strong>{config.code}</strong> · {config.title}<span className="candidate-name">{screen === 'nda' ? candidate : attempt?.candidate}</span></div>
      <div className={`exam-progress ${seconds <= 300 ? 'time-low' : ''}`}><span className="flex items-center justify-end gap-2"><Icon name="clock" /> Time Remaining <strong role="timer" aria-label="Time remaining">{screen === 'nda' ? formatTime(examPlan(config, bank.length).minutes * 60) : formatTime(seconds)}</strong></span><span>{screen === 'exam' ? `Question ${(attempt?.current ?? 0) + 1} of ${questions.length}` : screen === 'nda' ? 'Practice agreement' : 'Exam Review'}</span></div>
    </header>
    <div className="exam-toolbar flex items-center justify-between">
      <span>{screen === 'nda' ? 'Read and accept before continuing' : screen === 'review' ? `${questions.length - incomplete} of ${questions.length} complete` : 'Select the best answer'}</span>
      {screen === 'exam' && question && <button className="flag-button" aria-pressed={attempt?.flagged.includes(question.id)} onClick={() => updateAttempt(a => ({ ...a, flagged: a.flagged.includes(question.id) ? a.flagged.filter(id => id !== question.id) : [...a.flagged, question.id] }))}><Icon name="flag" filled={attempt?.flagged.includes(question.id)} /> Flag for Review</button>}
    </div>
    <main className="exam-content flex-1">
      {screen === 'nda' ? <section className="nda-content"><h1 ref={headingRef} tabIndex={-1}>Non-Disclosure Agreement</h1><p className="nda-subtitle">Practice simulation agreement</p><p>This screen simulates the agreement step before a computer-based exam. It is not an official AWS or Pearson VUE agreement.</p><h2>Please read before you begin</h2><ul><li>This is a practice session for learning the exam interface.</li><li>Use only study content you are permitted to use. Do not upload or share confidential questions from a live certification exam.</li><li>The exam contains {examPlan(config, bank.length).count} questions and allows {examPlan(config, bank.length).minutes} minutes{examPlan(config, bank.length).scaled ? ' (all available practice questions; time scaled proportionally)' : ''}. The timer starts after you accept this agreement and continues while this page is closed.</li><li>You may review answers until submission, except case study sections that you have left. Submission is final for this attempt.</li></ul><label className="candidate-field" htmlFor="candidate">Candidate name<input id="candidate" maxLength={80} value={candidate} onChange={e => setCandidate(e.target.value)} autoComplete="name" /></label><label className="accept-label"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />I have read and accept this practice agreement.</label></section> : screen === 'review' && attempt ? <section className="review-content"><h1 ref={headingRef} tabIndex={-1}>Exam Review</h1><div className="section-bar">Instructions</div><p>Select a question to review or change your answer. Incomplete questions have fewer than the required number of answers selected. You may continue reviewing while time remains.</p><p>Select <strong>End Review</strong> when you are ready to submit your exam.</p><div className="review-summary flex flex-wrap justify-between gap-3"><strong>Response Summary</strong><span>{incomplete} incomplete · {flagged} flagged</span></div><div className="review-filters flex flex-wrap gap-2" aria-label="Filter questions">{(['All', 'Incomplete', 'Flagged'] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value} ({value === 'All' ? questions.length : value === 'Incomplete' ? incomplete : flagged})</button>)}</div><div className="review-grid">{questions.map((q, index) => ({ q, index })).filter(({ q }) => filter === 'All' || (filter === 'Flagged' ? attempt.flagged.includes(q.id) : !isComplete(q, attempt.answers[q.id]))).map(({ q, index }) => <button key={q.id} className="review-question" disabled={locked(q)} onClick={() => jump(index)}><span className={attempt.flagged.includes(q.id) ? 'flag-mark active' : 'flag-mark'}><Icon name="flag" filled={attempt.flagged.includes(q.id)} /><span className="sr-only">{attempt.flagged.includes(q.id) ? 'Flagged, ' : ''}</span></span><span>Question {index + 1}{locked(q) ? ' (Section closed)' : ''}</span><span className={!isComplete(q, attempt.answers[q.id]) ? 'incomplete' : 'complete'}>{isComplete(q, attempt.answers[q.id]) ? 'Complete' : 'Incomplete'}</span></button>)}</div>{(filter === 'Incomplete' && incomplete === 0 || filter === 'Flagged' && flagged === 0) && <p role="status" className="empty-state">No {filter.toLowerCase()} questions.</p>}</section> : question && attempt ? <section className="question-content"><h1 className="question-heading" ref={headingRef} tabIndex={-1}>Question {attempt.current + 1}</h1><AdvancedQuestion key={question.id} question={question} answer={attempt.answers[question.id] ?? []} onChange={value => { if (!locked(question)) updateAttempt(a => ({...a,answers:{...a.answers,[question.id]:value}})); }} /></section> : null}
    </main>
    <div className="exam-bottom flex items-center justify-between gap-3">
      {screen === 'nda' ? <><button onClick={() => navigate('dashboard')}>Decline / Return</button><button disabled={!accepted || !candidate.trim()} onClick={() => {
        if (practice.monitor !== 'off' && delivery !== 'center') requestExamFullscreen();
        const next = { ...createAttempt(bank, candidate, Date.now(), config), delivery, ...(checkinMs.current !== undefined ? { checkinMs: checkinMs.current } : {}) }; setNow(next.startedAt); setFilter('All'); setState({ version: 1, screen: 'exam', attempt: next });
      }}>Accept and Begin Exam <Icon name="arrow" /></button></> : screen === 'review' ? <><button onClick={() => setConfirmation(1)}>End Review</button><button disabled={locked(question)} onClick={() => navigate('exam')}>Return to Question <Icon name="arrow" /></button></> : <><div className="flex gap-2"><button onClick={() => { setFilter('All'); go(undefined, true); }}><Icon name="grid" /> Review</button><button onClick={() => setConfirmation(1)}>End Exam</button></div><div className="flex gap-2"><button disabled={attempt?.current === 0 || locked(questions[(attempt?.current ?? 0) - 1])} onClick={() => jump((attempt?.current ?? 1) - 1)}><span className="reverse"><Icon name="arrow" /></span> Previous</button><button onClick={() => attempt && attempt.current < questions.length - 1 ? jump(attempt.current + 1) : (setFilter('All'), go(undefined, true))}>Next <Icon name="arrow" /></button></div></>}
      {screen !== 'nda' && attempt && <ExamTools attemptId={String(attempt.startedAt)} noteboard={atCenter} />}
    </div><footer className="exam-disclaimer">{disclaimer}</footer>
    {leaveCase && <Modal title="Leave case study?" onClose={() => setLeaveCase(null)}><p>Once you leave this case study section, you cannot return or change its answers, including unanswered questions.</p><div className="dialog-actions"><button className="secondary" autoFocus onClick={() => setLeaveCase(null)}>Stay in case study</button><button className="primary" onClick={() => go(leaveCase.index, leaveCase.review, true)}>Leave section</button></div></Modal>}
    {confirmation > 0 && <Modal key={confirmation} title={confirmation === 1 ? 'End Exam — Confirmation 1 of 2' : 'Submit Exam — Confirmation 2 of 2'} onClose={() => setConfirmation(0)}>{confirmation === 1 ? <><p>You have chosen to end this exam.</p><p><strong>{incomplete} incomplete question{incomplete === 1 ? '' : 's'}</strong> and <strong>{flagged} flagged question{flagged === 1 ? '' : 's'}</strong> remain. Incomplete answers will be scored as incorrect.</p><p>Do you want to continue to final confirmation?</p></> : <><p><strong>Are you sure you want to submit your exam?</strong></p><p>You will not be able to return to these questions or change your answers after submitting.</p></>}<div className="dialog-actions"><button className="secondary" autoFocus onClick={() => setConfirmation(0)}>Return to Exam</button><button className="primary" onClick={() => confirmation === 1 ? setConfirmation(2) : finish()}>{confirmation === 1 ? 'Continue to Submit' : 'Submit Exam'}</button></div></Modal>}
  </div>;
}
