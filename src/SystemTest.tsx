import { useEffect, useRef, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { cameraStatus, combineStatuses, measureNetwork, MIC_THRESHOLD, screenStatus, SYSTEM_TEST_KEY } from './systemtest-helpers';
import type { CheckStatus } from './systemtest-helpers';
import type { LastSystemTest } from './systemtest-helpers';
import AppChecklist, { APP_NAMES as appNames } from './AppChecklist';
import { useI18n } from './i18n';
import type { I18nKey } from './i18n';
import './systemtest.css';

const checks = [
  { id: 'microphone', titleKey: 'sys.micTitle' as I18nKey, tipKey: 'sys.micTip' as I18nKey },
  { id: 'webcam', titleKey: 'sys.camTitle' as I18nKey, tipKey: 'sys.camTip' as I18nKey },
  { id: 'internet', titleKey: 'sys.netTitle' as I18nKey, tipKey: 'sys.netTip' as I18nKey },
  { id: 'screen', titleKey: 'sys.scrTitle' as I18nKey, tipKey: 'sys.scrTip' as I18nKey },
  { id: 'browser', titleKey: 'sys.brwTitle' as I18nKey, tipKey: 'sys.brwTip' as I18nKey },
  { id: 'apps', titleKey: 'sys.appTitle' as I18nKey, tipKey: 'sys.appTip' as I18nKey },
] as const;
type CheckId = typeof checks[number]['id'];
type Result = { status: CheckStatus; detail: string };
const initial = (readyLabel: string) => Object.fromEntries(checks.map(c => [c.id, { status: 'pending', detail: readyLabel }])) as Record<CheckId, Result>;

// Each run owns its resources. Aborted permission prompts can resolve later;
// their tracks must still be stopped rather than attached to a departed page.
function createJob() {
  const controller = new AbortController();
  const disposers: (() => void)[] = [];
  return { signal: controller.signal, disposers, stop() { controller.abort(); disposers.splice(0).forEach(dispose => dispose()); } };
}
type Job = ReturnType<typeof createJob>;
async function bounded<T>(promise: Promise<T>, job: Job, milliseconds: number): Promise<T> {
  let timer = 0;
  let abort = () => {};
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      abort = () => reject(new Error('Check cancelled.'));
      timer = window.setTimeout(() => reject(new Error('The check timed out. Please run again.')), milliseconds);
      job.signal.addEventListener('abort', abort, { once: true });
      if (job.signal.aborted) abort();
    })]);
  } finally {
    clearTimeout(timer);
    job.signal.removeEventListener('abort', abort);
  }
}
async function media(constraints: MediaStreamConstraints, job: Job) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Media access requires HTTPS or localhost and a supported browser.');
  const request = navigator.mediaDevices.getUserMedia(constraints).then(stream => {
    const stop = () => stream.getTracks().forEach(track => track.stop());
    if (job.signal.aborted) stop(); else job.disposers.push(stop);
    return stream;
  });
  return bounded(request, job, 15000);
}
export default function SystemTest({ onDashboard, embedded = false, onContinue, onSkip }: { onDashboard: () => void; embedded?: boolean; onContinue?: (result: LastSystemTest) => void; onSkip?: () => void }) {
  const { t } = useI18n();
  const { local } = usePracticeStorage();
  const [results, setResults] = useState(() => initial(t('sys.readyCheck')));
  const [closed, setClosed] = useState<string[]>([]);
  const [level, setLevel] = useState(0);
  const [storageError, setStorageError] = useState('');
  const [networkInfo, setNetworkInfo] = useState('');
  const jobs = useRef<Partial<Record<CheckId, Job>>>({});
  const video = useRef<HTMLVideoElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const skipDialog = useRef<HTMLDialogElement>(null);
  const Title = embedded ? 'h2' : 'h1';
  const mounted = useRef(false);
  const summary = combineStatuses(Object.values(results).map(r => r.status));
  const finished = summary === 'pass' || summary === 'fail' || summary === 'warn';

  useEffect(() => {
    mounted.current = true;
    heading.current?.focus();
    const connection = (navigator as Navigator & { connection?: { type?: string; effectiveType?: string; addEventListener?: EventTarget['addEventListener']; removeEventListener?: EventTarget['removeEventListener'] } }).connection;
    const update = () => setNetworkInfo(t('sys.netInfo', {
      online: navigator.onLine ? t('sys.online') : t('sys.offline'),
      type: connection?.type ?? t('sys.unknown'),
      eff: connection?.effectiveType ?? t('sys.unknown'),
    }));
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    connection?.addEventListener?.('change', update);
    return () => {
      mounted.current = false;
      Object.values(jobs.current).forEach(job => job?.stop());
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      connection?.removeEventListener?.('change', update);
    };
  }, []);

  useEffect(() => {
    if (!finished) return;
    try {
      local.setItem(SYSTEM_TEST_KEY, JSON.stringify({ passed: summary === 'pass', date: new Date().toISOString(), checks: Object.fromEntries(Object.entries(results).map(([key, result]) => [key, result.status])) }));
      setStorageError('');
    } catch { setStorageError(t('sys.saveError')); }
  }, [local, results, summary, finished, t]);

  async function run(id: CheckId) {
    jobs.current[id]?.stop();
    const job = createJob();
    jobs.current[id] = job;
    const publish = (status: CheckStatus, detail: string) => {
      if (mounted.current && jobs.current[id] === job && !job.signal.aborted) setResults(previous => ({ ...previous, [id]: { status, detail } }));
    };
    publish('running', t('sys.checking'));
    try {
      if (id === 'microphone') {
        setLevel(0);
        // Start/resume in the click gesture before awaiting microphone permission.
        const context = new AudioContext();
        job.disposers.push(() => { void context.close().catch(() => {}); });
        const resumed = context.resume();
        const [stream] = await Promise.all([media({ audio: true }, job), bounded(resumed, job, 5000)]);
        if (job.signal.aborted) return;
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);
        job.disposers.push(() => { source.disconnect(); analyser.disconnect(); });
        const samples = new Float32Array(analyser.fftSize);
        publish('running', t('sys.micListening'));
        const started = performance.now();
        const heard = await bounded(new Promise<boolean>(resolve => {
          const timer = window.setInterval(() => {
            analyser.getFloatTimeDomainData(samples);
            const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
            if (!job.signal.aborted) setLevel(Math.min(100, rms * 500));
            if (rms >= MIC_THRESHOLD || performance.now() - started >= 10000) {
              clearInterval(timer); resolve(rms >= MIC_THRESHOLD);
            }
          }, 80);
          job.disposers.push(() => clearInterval(timer));
        }), job, 11000);
        publish(heard ? 'pass' : 'fail', heard ? t('sys.micPass') : t('sys.micFail'));
        job.stop();
      } else if (id === 'webcam') {
        if (video.current) video.current.srcObject = null;
        const stream = await media({ video: { width: { ideal: 640 }, height: { ideal: 480 } } }, job);
        if (job.signal.aborted) return;
        const preview = video.current!;
        preview.srcObject = stream;
        job.disposers.push(() => { if (preview.srcObject === stream) preview.srcObject = null; });
        await bounded(preview.play(), job, 10000);
        const track = stream.getVideoTracks()[0];
        const { width = preview.videoWidth, height = preview.videoHeight } = track.getSettings();
        const status = track.readyState === 'live' ? cameraStatus(width, height) : 'fail';
        publish(status, `${width} × ${height} · ${status === 'pass' ? t('sys.camPass') : t('sys.camFailRes')}`);
        track.addEventListener('ended', () => publish('fail', t('sys.camDisconnected')), { once: true });
        if (status === 'fail') job.stop();
      } else if (id === 'internet') {
        if (!navigator.onLine) throw new Error(t('sys.netOffline'));
        const measurement = await measureNetwork(job.signal, import.meta.env.BASE_URL);
        publish(measurement.status, measurement.detail);
      } else if (id === 'screen') {
        const { width, height } = window.screen;
        const extended = (window.screen as Screen & { isExtended?: boolean }).isExtended;
        publish(screenStatus(width, height, extended), t('sys.scrDetail', { w: width, h: height, monitors: extended === true ? t('sys.monMulti') : extended === false ? t('sys.monSingle') : t('sys.monUnknown') }));
      } else if (id === 'browser') {
        publish('pass', t('sys.brwDetail', { platform: navigator.platform || t('sys.unknown'), ua: navigator.userAgent }));
      } else {
        publish(closed.length === appNames.length ? 'pass' : 'fail', closed.length === appNames.length ? t('sys.appPass') : t('sys.appFail'));
      }
    } catch (error) {
      publish('fail', error instanceof Error ? error.message : 'Unable to complete this check. Run again.');
      job.stop();
    }
  }

  function toggleApp(name: string, checked: boolean) {
    const next = checked ? [...closed, name] : closed.filter(item => item !== name);
    setClosed(next);
    setResults(previous => ({ ...previous, apps: { status: next.length === appNames.length ? 'pass' : 'fail', detail: next.length === appNames.length ? t('sys.appPass') : t('sys.appFail') } }));
  }

  const completed = Object.values(results).filter(r => ['pass', 'fail', 'warn'].includes(r.status)).length;
  return <div className={`system-page flex flex-col ${embedded ? 'system-embedded' : 'min-h-dvh'}`}>
    {!embedded && <><header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">{t('app.brand')}</div><span className="brand-caption">{t('sys.caption')}</span></header><div className="portal-bar" /></>}
    <div className="system-main flex-1">
      <div className="system-heading"><div><p className="system-eyebrow">{t('sys.eyebrow')}</p><Title ref={heading} tabIndex={-1}>{t('sys.title')}</Title></div><div className="flex flex-wrap gap-2">{onSkip && <button className="secondary" onClick={() => skipDialog.current?.showModal()}>{t('sys.skipTest')}</button>}{!embedded && <button className="secondary" onClick={onDashboard}>{t('common.returnToDashboard')}</button>}</div></div>
      <p>{t('sys.lead')}</p>
      <div className="system-intro"><span>{t('sys.intro')}</span><button className="primary" disabled={Object.values(results).some(r => r.status === 'running')} onClick={() => checks.forEach(c => void run(c.id))}>{completed ? t('sys.runAllAgain') : t('sys.runAll')}</button></div>
      <progress className="system-progress" aria-label={t('sys.progressAria')} value={completed} max={checks.length} />
      <p className="system-progress-label">{t('sys.progressLabel', { completed, total: checks.length })}</p>
      <ol className="system-checks">
        {checks.map((check, index) => <li key={check.id} className={`system-check status-${results[check.id].status}`} aria-labelledby={`${check.id}-title`} data-testid={`check-${check.id}`}>
          <span className="check-symbol" aria-hidden="true">{({ pending: String(index + 1), running: '…', pass: '✓', fail: '×', warn: '!' })[results[check.id].status]}</span>
          <div className="check-body"><div className="check-heading"><h2 id={`${check.id}-title`}>{t(check.titleKey)}</h2><span className="check-status" role="status">{results[check.id].status}</span></div>
            <p className="check-detail">{results[check.id].detail}</p>
            {check.id === 'microphone' && <div className="mic-meter"><label htmlFor="mic-level">{t('sys.micLevel')} <span>{t('sys.micLive')}</span></label><meter id="mic-level" min={0} max={100} value={level} /></div>}
            {check.id === 'webcam' && <video ref={video} className="camera-preview" muted autoPlay playsInline aria-label={t('sys.camPreviewAria')} />}
            {check.id === 'internet' && <><p className="check-note">{networkInfo}</p><p className="check-note">{t('sys.netNote')}</p></>}
            {check.id === 'apps' && <AppChecklist closed={closed} onChange={toggleApp} />}
            <p className="check-tip"><strong>{check.id === 'browser' ? t('sys.noteLabel') : t('sys.fixTipLabel')}</strong> {t(check.tipKey)}</p>
          </div>
          <button className="text-link check-rerun" disabled={results[check.id].status === 'running'} aria-label={t('sys.runAgainAria', { title: t(check.titleKey) })} onClick={() => void run(check.id)}>{t('sys.runAgain')}</button>
        </li>)}
      </ol>
      <section className={`system-summary ${finished ? summary === 'pass' ? 'summary-pass' : 'summary-fail' : ''}`} aria-label={t('sys.summaryAria')} aria-live="polite">
        <h2>{finished ? summary === 'pass' ? t('sys.summaryPass') : t('sys.summaryFail') : t('sys.summaryPending')}</h2>
        {finished ? <>{summary !== 'pass' && <ul>{checks.filter(c => results[c.id].status !== 'pass').map(c => <li key={c.id}>{t(c.titleKey)}: {results[c.id].status === 'fail' ? t('sys.statusFailed') : t('sys.statusWarning')}</li>)}</ul>}<p>{summary === 'pass' ? t('sys.allPassed') : t('sys.notAllPassed')}{t('sys.practiceDisclaimer')}</p></> : <p>{t('sys.pendingHint')}</p>}
      </section>
      {storageError && <p role="alert" className="storage-warning">{storageError}</p>}
      {onContinue && <button className="primary" disabled={summary !== 'pass'} onClick={() => onContinue({ passed: true, date: new Date().toISOString(), checks: Object.fromEntries(Object.entries(results).map(([key, result]) => [key, result.status])) })}>{t('sys.continueCheckin')}</button>}
      <div className="system-bottom"><span>{t('sys.leaveNote')}</span></div>
    </div>
    {onSkip && <dialog ref={skipDialog} className="modal" aria-labelledby="skip-system-title" aria-describedby="skip-system-note">
      <header><h2 id="skip-system-title">{t('sys.skipConfirmTitle')}</h2></header>
      <div className="modal-content">
        <p id="skip-system-note">{t('sys.skipConfirmNote')}</p>
        <div className="dialog-actions">
          <button type="button" className="secondary" autoFocus onClick={() => skipDialog.current?.close()}>{t('common.cancel')}</button>
          <button type="button" className="primary" onClick={() => { skipDialog.current?.close(); onSkip(); }}>{t('sys.skipConfirmStart')}</button>
        </div>
      </div>
    </dialog>}
    {!embedded && <footer className="portal-footer">{t('app.disclaimer')}</footer>}
  </div>;
}
