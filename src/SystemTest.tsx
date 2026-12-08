import { useEffect, useRef, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { cameraStatus, combineStatuses, measureNetwork, MIC_THRESHOLD, screenStatus, SYSTEM_TEST_KEY } from './systemtest-helpers';
import type { CheckStatus } from './systemtest-helpers';
import type { LastSystemTest } from './systemtest-helpers';
import AppChecklist, { APP_NAMES as appNames } from './AppChecklist';
import './systemtest.css';

const checks = [
  { id: 'microphone', title: 'Microphone', tip: 'Allow microphone access in your browser, select a working input in your system settings, unmute it, and say something.' },
  { id: 'webcam', title: 'Webcam', tip: 'Allow camera access, close other camera apps, and select a camera that supports at least 640 × 480.' },
  { id: 'internet', title: 'Internet connection', tip: 'Use a stable wired connection if possible, stop downloads, turn off your VPN, and run again. Minimum: 6 Mbps download / 2 Mbps upload.' },
  { id: 'screen', title: 'Screen', tip: 'Use a resolution of at least 1024 × 768 and disconnect extra monitors. If detection is unavailable, verify that only one monitor is connected.' },
  { id: 'browser', title: 'Browser / operating system', tip: 'This is informational. Use an up-to-date browser; this simulator does not certify browser or OS compatibility.' },
  { id: 'apps', title: 'Close apps', tip: 'Close each listed app, disconnect VPNs, and shut down virtual machines before confirming below.' },
] as const;
type CheckId = typeof checks[number]['id'];
type Result = { status: CheckStatus; detail: string };
const initial = () => Object.fromEntries(checks.map(c => [c.id, { status: 'pending', detail: 'Ready to check.' }])) as Record<CheckId, Result>;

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
export default function SystemTest({ onDashboard, embedded = false, onContinue }: { onDashboard: () => void; embedded?: boolean; onContinue?: (result: LastSystemTest) => void }) {
  const { local } = usePracticeStorage();
  const [results, setResults] = useState(initial);
  const [closed, setClosed] = useState<string[]>([]);
  const [level, setLevel] = useState(0);
  const [storageError, setStorageError] = useState('');
  const [networkInfo, setNetworkInfo] = useState('');
  const jobs = useRef<Partial<Record<CheckId, Job>>>({});
  const video = useRef<HTMLVideoElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);
  const summary = combineStatuses(Object.values(results).map(r => r.status));
  const finished = summary === 'pass' || summary === 'fail' || summary === 'warn';

  useEffect(() => {
    mounted.current = true;
    heading.current?.focus();
    const connection = (navigator as Navigator & { connection?: { type?: string; effectiveType?: string; addEventListener?: EventTarget['addEventListener']; removeEventListener?: EventTarget['removeEventListener'] } }).connection;
    const update = () => setNetworkInfo(`Browser reports: ${navigator.onLine ? 'online' : 'offline'} · Connection type: ${connection?.type ?? 'unknown'} · Effective type: ${connection?.effectiveType ?? 'unknown'}`);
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
    } catch { setStorageError('The result could not be saved in this browser.'); }
  }, [local, results, summary, finished]);

  async function run(id: CheckId) {
    jobs.current[id]?.stop();
    const job = createJob();
    jobs.current[id] = job;
    const publish = (status: CheckStatus, detail: string) => {
      if (mounted.current && jobs.current[id] === job && !job.signal.aborted) setResults(previous => ({ ...previous, [id]: { status, detail } }));
    };
    publish('running', 'Checking…');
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
        publish('running', 'Say something. Listening for up to 10 seconds…');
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
        publish(heard ? 'pass' : 'fail', heard ? 'Sound detected. Your microphone is working.' : 'No audible input detected within 10 seconds.');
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
        publish(status, `${width} × ${height} · ${status === 'pass' ? 'Camera is ready. Preview stays on until you leave.' : 'Camera does not meet the minimum resolution.'}`);
        track.addEventListener('ended', () => publish('fail', 'Camera disconnected. Reconnect it and run again.'), { once: true });
        if (status === 'fail') job.stop();
      } else if (id === 'internet') {
        if (!navigator.onLine) throw new Error('Your browser is offline. Reconnect and run again.');
        const measurement = await measureNetwork(job.signal, import.meta.env.BASE_URL);
        publish(measurement.status, measurement.detail);
      } else if (id === 'screen') {
        const { width, height } = window.screen;
        const extended = (window.screen as Screen & { isExtended?: boolean }).isExtended;
        publish(screenStatus(width, height, extended), `${width} × ${height} · Monitors: ${extended === true ? 'multiple detected' : extended === false ? 'single monitor detected' : 'unknown (detection not supported)'}.`);
      } else if (id === 'browser') {
        publish('pass', `Information collected (no compatibility verdict). Platform: ${navigator.platform || 'unknown'} · User agent: ${navigator.userAgent}`);
      } else {
        publish(closed.length === appNames.length ? 'pass' : 'fail', closed.length === appNames.length ? 'You confirmed that all listed apps are closed.' : 'Confirm that every listed app is closed or not running.');
      }
    } catch (error) {
      publish('fail', error instanceof Error ? error.message : 'Unable to complete this check. Run again.');
      job.stop();
    }
  }

  function toggleApp(name: string, checked: boolean) {
    const next = checked ? [...closed, name] : closed.filter(item => item !== name);
    setClosed(next);
    setResults(previous => ({ ...previous, apps: { status: next.length === appNames.length ? 'pass' : 'fail', detail: next.length === appNames.length ? 'You confirmed that all listed apps are closed.' : 'Confirm that every listed app is closed or not running.' } }));
  }

  const completed = Object.values(results).filter(r => ['pass', 'fail', 'warn'].includes(r.status)).length;
  return <div className={`system-page flex flex-col ${embedded ? 'system-embedded' : 'min-h-dvh'}`}>
    {!embedded && <><header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">CertiPrep</div><span className="brand-caption">CertiPrep VUE · System test</span></header><div className="portal-bar" /></>}
    <div className="system-main flex-1">
      <div className="system-heading"><div><p className="system-eyebrow">BEFORE YOUR PRACTICE EXAM</p><h1 ref={heading} tabIndex={-1}>Test your system</h1></div><button className="secondary" onClick={onDashboard}>Return to Dashboard</button></div>
      <p>Use the same computer and location you plan to use on exam day. Allow microphone and camera access when prompted.</p>
      <div className="system-intro"><span>Check your equipment and connection, then confirm your apps are closed.</span><button className="primary" disabled={Object.values(results).some(r => r.status === 'running')} onClick={() => checks.forEach(c => void run(c.id))}>{completed ? 'Run all checks again' : 'Run all checks'}</button></div>
      <progress className="system-progress" aria-label="Checks completed" value={completed} max={checks.length} />
      <p className="system-progress-label">{completed} of {checks.length} checks completed</p>
      <ol className="system-checks">
        {checks.map((check, index) => <li key={check.id} className={`system-check status-${results[check.id].status}`} aria-labelledby={`${check.id}-title`} data-testid={`check-${check.id}`}>
          <span className="check-symbol" aria-hidden="true">{({ pending: String(index + 1), running: '…', pass: '✓', fail: '×', warn: '!' })[results[check.id].status]}</span>
          <div className="check-body"><div className="check-heading"><h2 id={`${check.id}-title`}>{check.title}</h2><span className="check-status" role="status">{results[check.id].status}</span></div>
            <p className="check-detail">{results[check.id].detail}</p>
            {check.id === 'microphone' && <div className="mic-meter"><label htmlFor="mic-level">Microphone level <span>(live while listening)</span></label><meter id="mic-level" min={0} max={100} value={level} /></div>}
            {check.id === 'webcam' && <video ref={video} className="camera-preview" muted autoPlay playsInline aria-label="Live webcam preview" />}
            {check.id === 'internet' && <><p className="check-note">{networkInfo}</p><p className="check-note">Measures your internet connection against Cloudflare. If unavailable, a local server measurement is shown with a warning. Latency and jitter are informational.</p></>}
            {check.id === 'apps' && <AppChecklist closed={closed} onChange={toggleApp} />}
            <p className="check-tip"><strong>{check.id === 'browser' ? 'Note:' : 'Fix tip:'}</strong> {check.tip}</p>
          </div>
          <button className="text-link check-rerun" disabled={results[check.id].status === 'running'} aria-label={`Run again: ${check.title}`} onClick={() => void run(check.id)}>Run again</button>
        </li>)}
      </ol>
      <section className={`system-summary ${finished ? summary === 'pass' ? 'summary-pass' : 'summary-fail' : ''}`} aria-label="System test summary" aria-live="polite">
        <h2>{finished ? summary === 'pass' ? 'Your system meets the requirements' : 'Your system needs attention' : 'Complete all checks to see your result'}</h2>
        {finished ? <>{summary !== 'pass' && <ul>{checks.filter(c => results[c.id].status !== 'pass').map(c => <li key={c.id}>{c.title}: {results[c.id].status === 'fail' ? 'failed' : 'warning — not fully verified'}</li>)}</ul>}<p>{summary === 'pass' ? 'All checks passed. ' : 'Only a result with every check passed is saved as passed. '}This is a practice check, not official exam approval.</p></> : <p>Allow the running checks to finish and confirm the app checklist. Warnings require attention before a result can pass.</p>}
      </section>
      {storageError && <p role="alert" className="storage-warning">{storageError}</p>}
      {onContinue && <button className="primary" disabled={summary !== 'pass'} onClick={() => onContinue({ passed: true, date: new Date().toISOString(), checks: Object.fromEntries(Object.entries(results).map(([key, result]) => [key, result.status])) })}>Continue check-in</button>}
      <div className="system-bottom"><button className="secondary" onClick={onDashboard}>Return to Dashboard</button><span>Camera and microphone access stops when you leave this page.</span></div>
    </div>
    {!embedded && <footer className="portal-footer">Practice simulator - not affiliated with Pearson VUE</footer>}
  </div>;
}
