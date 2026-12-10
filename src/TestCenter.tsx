import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useI18n } from './i18n';
import type { I18nKey } from './i18n';

const ARRIVAL_KEYS: I18nKey[] = ['tc.arrival1', 'tc.arrival2', 'tc.arrival3', 'tc.arrival4'];
const RULE_KEYS: I18nKey[] = ['tc.rule1', 'tc.rule2', 'tc.rule3', 'tc.rule4', 'tc.rule5'];

function PalmIllustration() {
  const { t } = useI18n();
  return <svg className="palm-svg" viewBox="0 0 220 160" role="img" aria-label={t('tc.palmAria')}>
    <rect x="30" y="120" width="160" height="26" rx="6" className="palm-device" />
    <rect x="70" y="112" width="80" height="10" rx="3" className="palm-sensor" />
    <path d="M75 108 C70 80 62 60 64 40 C66 30 76 32 77 42 L80 70 L82 22 C83 12 95 12 95 22 L96 66 L99 16 C100 6 112 6 112 16 L112 66 L116 22 C117 12 129 13 128 24 L126 72 L134 50 C138 40 150 44 146 56 L136 92 C132 104 120 110 108 110 Z" className="palm-hand" />
    <path d="M90 100 C95 85 100 80 104 66 M104 66 C108 80 116 88 120 96 M104 66 L104 40 M96 88 L86 72" className="palm-veins" />
    <path d="M60 118 L110 104 L160 118" className="palm-beam" />
  </svg>;
}

function SignaturePad({ onSigned }: { onSigned: (signed: boolean) => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - r.left) * 500 / r.width, y: (e.clientY - r.top) * 140 / r.height }; };
  return <div className="signature-pad">
    <canvas ref={ref} width={500} height={140} aria-label={t('tc.sigPadAria')} onPointerDown={e => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const c = e.currentTarget.getContext('2d')!; const p = point(e); c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#1b2a4a'; c.beginPath(); c.moveTo(p.x, p.y); }}
      onPointerMove={e => { if (!drawing.current) return; const p = point(e); const c = e.currentTarget.getContext('2d')!; c.lineTo(p.x, p.y); c.stroke(); onSigned(true); }}
      onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
    <button type="button" className="secondary" onClick={() => { ref.current?.getContext('2d')?.clearRect(0, 0, 500, 140); onSigned(false); }}>{t('tc.sigClear')}</button>
  </div>;
}

function OptionalPhoto() {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => stream?.getTracks().forEach(t => t.stop()), [stream]);
  useEffect(() => { if (video.current && stream) video.current.srcObject = stream; }, [stream]);
  const start = async () => { try { setError(''); setStream(await navigator.mediaDevices.getUserMedia({ video: true })); } catch { setError(t('tc.photoUnavailable')); } };
  const capture = () => { const v = video.current; if (!v) return; const c = document.createElement('canvas'); c.width = v.videoWidth || 320; c.height = v.videoHeight || 240; c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height); setPhoto(c.toDataURL('image/jpeg', .7)); stream?.getTracks().forEach(t => t.stop()); setStream(null); };
  return <div className="tc-photo">
    {photo ? <img src={photo} alt={t('tc.photoAlt')} /> : stream ? <video ref={video} autoPlay muted playsInline aria-label={t('tc.photoCamAria')} /> : null}
    <div className="flex gap-2 flex-wrap">{!stream && <button type="button" className="secondary" onClick={() => void start()}>{photo ? t('tc.photoRetake') : t('tc.photoTake')}</button>}{stream && <button type="button" className="secondary" onClick={capture}>{t('tc.photoCapture')}</button>}</div>
    {error && <p role="status">{error}</p>}
  </div>;
}

export default function TestCenter({ onDashboard, onLaunch }: { onDashboard: () => void; onLaunch: (checkinMs: number) => void }) {
  const { t } = useI18n();
  const skip = useRef<HTMLDialogElement>(null);
  const [startedAt] = useState(Date.now());
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState<boolean[]>(ARRIVAL_KEYS.map(() => false));
  const [signed, setSigned] = useState(false);
  const [palm, setPalm] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [understood, setUnderstood] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); document.title = `${t('tc.header')} | CertiPrep`; }, [step, t]);
  useEffect(() => { if (palm !== 'scanning') return; const timer = setTimeout(() => setPalm('done'), 900); return () => clearTimeout(timer); }, [palm]);
  const titles = [t('tc.step1'), t('tc.step2'), t('tc.step3'), t('tc.step4')];
  return <div className="testcenter workspace-page">
    <main className="report-content tc-main">
      <ol className="tc-steps" aria-label={t('tc.progressAria')}>{titles.map((title, i) => <li key={i} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : i === step ? 'current' : ''}>{title}</li>)}</ol>
      <div className="tc-step-heading">
        <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1>
        <button type="button" className="secondary" onClick={() => skip.current?.showModal()}>{t('tc.skip')}</button>
      </div>
      <dialog ref={skip} className="modal" aria-labelledby="skip-center-title" aria-describedby="skip-center-note">
        <header><h2 id="skip-center-title">{t('tc.skipTitle')}</h2></header>
        <div className="modal-content">
          <p id="skip-center-note">{t('tc.skipNote')}</p>
          <div className="dialog-actions">
            <button type="button" className="secondary" autoFocus onClick={() => skip.current?.close()}>{t('common.cancel')}</button>
            <button type="button" className="primary" onClick={() => { skip.current?.close(); onLaunch(Date.now() - startedAt); }}>{t('sys.skipConfirmStart')}</button>
          </div>
        </div>
      </dialog>
      {step === 0 && <section>
        <p>{t('tc.arrivalLead')}</p>
        <ul className="tc-checklist">{ARRIVAL_KEYS.map((key, i) => <li key={key}><label><input type="checkbox" checked={checked[i]} onChange={e => setChecked(c => c.map((v, j) => j === i ? e.target.checked : v))} />{t(key)}</label></li>)}</ul>
        <div className="dialog-actions"><button className="secondary" onClick={onDashboard}>{t('common.returnToDashboard')}</button><button className="primary" disabled={!checked.every(Boolean)} onClick={() => setStep(1)}>{t('tc.continueReception')}</button></div>
      </section>}
      {step === 1 && <section>
        <p>{t('tc.receptionLead')}</p>
        <h2>{t('tc.sigHeading')}</h2><p>{t('tc.sigDesc')}</p>
        <SignaturePad onSigned={setSigned} />
        <h2>{t('tc.photoHeading')}</h2><OptionalPhoto />
        <h2>{t('tc.palmHeading')}</h2>
        <div className="tc-palm"><PalmIllustration /><div>
          <p>{t('tc.palmDesc')}</p>
          <button className="secondary" onClick={() => setPalm('scanning')} disabled={palm !== 'idle'}>{palm === 'idle' ? t('tc.palmIdle') : palm === 'scanning' ? t('tc.palmScanning') : t('tc.palmDone')}</button>
          <p role="status">{palm === 'done' ? t('tc.palmCaptured') : ''}</p>
        </div></div>
        <div className="dialog-actions"><button className="secondary" onClick={() => setStep(0)}>{t('tc.back')}</button><button className="primary" disabled={!signed || palm !== 'done'} onClick={() => setStep(2)}>{t('tc.completeSignIn')}</button></div>
      </section>}
      {step === 2 && <section>
        <p>{t('tc.rulesLead')}</p>
        <ol className="tc-rules">{RULE_KEYS.map(key => <li key={key}>{t(key)}</li>)}</ol>
        <label className="accept-label"><input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} />{t('tc.rulesUnderstand')}</label>
        <div className="dialog-actions"><button className="primary" disabled={!understood} onClick={() => setStep(3)}>{t('tc.followAdmin')}</button></div>
      </section>}
      {step === 3 && <section>
        <p>{t('tc.escortDesc')}</p>
        <div className="dialog-actions"><button className="primary" onClick={() => onLaunch(Date.now() - startedAt)}>{t('tc.sitStart')}</button></div>
      </section>}
    </main>
    <footer className="portal-footer">{t('app.disclaimer')}</footer>
  </div>;
}
