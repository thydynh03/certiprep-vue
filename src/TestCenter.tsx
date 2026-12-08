import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

const ARRIVAL = [
  'I will arrive at least 30 minutes before my appointment (late arrival can mean the seat is forfeited).',
  'I have two valid IDs: a primary government-issued ID with photo and signature, plus a secondary ID with at least a signature. Names match my registration exactly.',
  'I will store phone, smart watch, wallet, bag, notes, food and drinks in the assigned locker. Phones are switched off.',
  'I will not wear a watch or fitness band, and I may be asked to show empty pockets, lift sleeves or remove glasses for inspection.',
];
const RULES = [
  'You will receive an erasable noteboard and marker. Do not write on it before the exam starts; return it when you leave.',
  'Raise your hand for help. The administrator cannot answer questions about exam content.',
  'Breaks may be unscheduled and the exam clock may keep running. Sign out and back in (palm scan / ID) for every break.',
  'You are recorded by video and audio, and staff observe the room through a window or monitors.',
  'Do not access your locker, phone or notes during the exam or breaks unless the rules of your exam program allow it.',
];

function PalmIllustration() {
  return <svg className="palm-svg" viewBox="0 0 220 160" role="img" aria-label="Illustration of a palm held above a vein scanner">
    <rect x="30" y="120" width="160" height="26" rx="6" className="palm-device" />
    <rect x="70" y="112" width="80" height="10" rx="3" className="palm-sensor" />
    <path d="M75 108 C70 80 62 60 64 40 C66 30 76 32 77 42 L80 70 L82 22 C83 12 95 12 95 22 L96 66 L99 16 C100 6 112 6 112 16 L112 66 L116 22 C117 12 129 13 128 24 L126 72 L134 50 C138 40 150 44 146 56 L136 92 C132 104 120 110 108 110 Z" className="palm-hand" />
    <path d="M90 100 C95 85 100 80 104 66 M104 66 C108 80 116 88 120 96 M104 66 L104 40 M96 88 L86 72" className="palm-veins" />
    <path d="M60 118 L110 104 L160 118" className="palm-beam" />
  </svg>;
}

function SignaturePad({ onSigned }: { onSigned: (signed: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - r.left) * 500 / r.width, y: (e.clientY - r.top) * 140 / r.height }; };
  return <div className="signature-pad">
    <canvas ref={ref} width={500} height={140} aria-label="Signature pad" onPointerDown={e => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const c = e.currentTarget.getContext('2d')!; const p = point(e); c.lineWidth = 2.5; c.lineCap = 'round'; c.strokeStyle = '#1b2a4a'; c.beginPath(); c.moveTo(p.x, p.y); }}
      onPointerMove={e => { if (!drawing.current) return; const p = point(e); const c = e.currentTarget.getContext('2d')!; c.lineTo(p.x, p.y); c.stroke(); onSigned(true); }}
      onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
    <button type="button" onClick={() => { ref.current?.getContext('2d')?.clearRect(0, 0, 500, 140); onSigned(false); }}>Clear signature</button>
  </div>;
}

function OptionalPhoto() {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photo, setPhoto] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => stream?.getTracks().forEach(t => t.stop()), [stream]);
  useEffect(() => { if (video.current && stream) video.current.srcObject = stream; }, [stream]);
  const start = async () => { try { setError(''); setStream(await navigator.mediaDevices.getUserMedia({ video: true })); } catch { setError('Camera unavailable. The photo step is optional in this practice.'); } };
  const capture = () => { const v = video.current; if (!v) return; const c = document.createElement('canvas'); c.width = v.videoWidth || 320; c.height = v.videoHeight || 240; c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height); setPhoto(c.toDataURL('image/jpeg', .7)); stream?.getTracks().forEach(t => t.stop()); setStream(null); };
  return <div className="tc-photo">
    {photo ? <img src={photo} alt="Your sign-in photo" /> : stream ? <video ref={video} autoPlay muted playsInline aria-label="Camera preview" /> : null}
    <div className="flex gap-2 flex-wrap">{!stream && <button type="button" onClick={() => void start()}>{photo ? 'Retake photo' : 'Take photo with webcam (optional)'}</button>}{stream && <button type="button" onClick={capture}>Capture photo</button>}</div>
    {error && <p role="status">{error}</p>}
  </div>;
}

export default function TestCenter({ onDashboard, onLaunch }: { onDashboard: () => void; onLaunch: (checkinMs: number) => void }) {
  const [startedAt] = useState(Date.now());
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState<boolean[]>(ARRIVAL.map(() => false));
  const [signed, setSigned] = useState(false);
  const [palm, setPalm] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [understood, setUnderstood] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); document.title = 'Test Center Check-in | CertiPrep VUE'; }, [step]);
  useEffect(() => { if (palm !== 'scanning') return; const t = setTimeout(() => setPalm('done'), 900); return () => clearTimeout(t); }, [palm]);
  const titles = ['Arrival checklist', 'Sign-in at reception', 'Test administrator rules', 'Escort to workstation'];
  return <div className="testcenter min-h-dvh flex flex-col">
    <header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">CertiPrep</div><span>Test center check-in (simulation)</span></header>
    <main className="report-content tc-main">
      <ol className="tc-steps" aria-label="Check-in progress">{titles.map((t, i) => <li key={t} aria-current={i === step ? 'step' : undefined} className={i < step ? 'done' : i === step ? 'current' : ''}>{t}</li>)}</ol>
      <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1>
      {step === 0 && <section>
        <p>Pearson VUE test centers follow a standard arrival process. Confirm each item before you go to reception.</p>
        <ul className="tc-checklist">{ARRIVAL.map((text, i) => <li key={i}><label><input type="checkbox" checked={checked[i]} onChange={e => setChecked(c => c.map((v, j) => j === i ? e.target.checked : v))} />{text}</label></li>)}</ul>
        <div className="dialog-actions"><button onClick={onDashboard}>Return to Dashboard</button><button className="primary" disabled={!checked.every(Boolean)} onClick={() => setStep(1)}>Continue to reception</button></div>
      </section>}
      {step === 1 && <section>
        <p>The administrator checks your two IDs, then captures your signature, an optional photo and a biometric scan.</p>
        <h2>1. Digital signature</h2><p>Sign with your mouse, finger or stylus.</p>
        <SignaturePad onSigned={setSigned} />
        <h2>2. Photo</h2><OptionalPhoto />
        <h2>3. Palm vein or fingerprint scan</h2>
        <div className="tc-palm"><PalmIllustration /><div>
          <p>Many centers use a palm vein scanner: you hold your hand a few centimetres above the sensor and near-infrared light maps the vein pattern under the skin. Some locations use a fingerprint reader instead. The scan verifies that the same person returns after a break. Where biometrics are not allowed, a signature comparison is used.</p>
          <button onClick={() => setPalm('scanning')} disabled={palm !== 'idle'}>{palm === 'idle' ? 'Scan palm (simulated)' : palm === 'scanning' ? 'Scanning…' : 'Scan complete'}</button>
          <p role="status">{palm === 'done' ? 'Palm vein pattern captured (simulation, nothing is stored).' : ''}</p>
        </div></div>
        <div className="dialog-actions"><button onClick={() => setStep(0)}>Back</button><button className="primary" disabled={!signed || palm !== 'done'} onClick={() => setStep(2)}>Complete sign-in</button></div>
      </section>}
      {step === 2 && <section>
        <p>The test administrator reads these rules aloud before you enter the testing room:</p>
        <ol className="tc-rules">{RULES.map(r => <li key={r}>{r}</li>)}</ol>
        <label className="accept-label"><input type="checkbox" checked={understood} onChange={e => setUnderstood(e.target.checked)} />I understand the test center rules.</label>
        <div className="dialog-actions"><button className="primary" disabled={!understood} onClick={() => setStep(3)}>Follow the administrator</button></div>
      </section>}
      {step === 3 && <section>
        <p>The administrator checks your pockets, escorts you to <strong>Workstation 7</strong>, logs you in and hands you an erasable noteboard and marker. There is no webcam monitoring or chat at a test center; raise your hand if you need help.</p>
        <div className="dialog-actions"><button className="primary" onClick={() => onLaunch(Date.now() - startedAt)}>Sit down and start</button></div>
      </section>}
    </main>
  </div>;
}
