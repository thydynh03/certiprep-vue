import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import { SCAN_VIEWS } from './scenarios';
const viewLabels = { Left: 'scan.left', Right: 'scan.right', Behind: 'scan.behind', 'Desk surface': 'scan.desk', 'Under desk': 'scan.underDesk' } as const;

export default function RoomScan({ started, views, onView, onComplete }: { started: number; views: string[]; onView: (view: string, checked: boolean) => void; onComplete: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null); const [ready, setReady] = useState(false); const [error, setError] = useState(''); const [retry, setRetry] = useState(0); const [now, setNow] = useState(Date.now());
  useEffect(() => { let cancelled = false; let stream: MediaStream | undefined; setReady(false); setError(''); navigator.mediaDevices?.getUserMedia({ video: true, audio: false }).then(s => { if (cancelled) { s.getTracks().forEach(t => t.stop()); return; } stream = s; if (video.current) video.current.srcObject = s; setReady(true); }).catch(() => setError(t('scan.camError'))); if (!navigator.mediaDevices) setError(t('scan.httpsError')); const timer = setInterval(() => setNow(Date.now()), 250); return () => { cancelled = true; stream?.getTracks().forEach(t => t.stop()); clearInterval(timer); }; }, [retry, t]);
  const remaining = Math.max(0, Math.ceil((started + 30000 - now) / 1000));
  return <section className="room-scan"><h2>{t('scan.title')}</h2><video ref={video} autoPlay muted playsInline aria-label={t('scan.webcamAria')} /><p role="timer">{t('scan.timer', { seconds: remaining })}</p>{error && <p role="alert">{error}<button onClick={() => setRetry(n => n + 1)}>{t('photo.tryAgain')}</button></p>}<fieldset><legend>{t('scan.legend')}</legend>{SCAN_VIEWS.map(view => <label key={view}><input type="checkbox" disabled={!ready} checked={views.includes(view)} onChange={e => onView(view, e.target.checked)} />{t(viewLabels[view])}</label>)}</fieldset><button className="primary" disabled={!ready || remaining > 0 || views.length !== 5} onClick={onComplete}>{t('scan.complete')}</button></section>;
}
