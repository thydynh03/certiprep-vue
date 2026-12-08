import ChatPanel from './ChatPanel';
import RoomScan from './RoomScan';
import { chooseScenario, readSettings, scenarios } from './scenarios';
import { useEffect, useRef, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import AppChecklist, { APP_NAMES } from './AppChecklist';
import SystemTest from './SystemTest';
import PhotoCapture from './PhotoCapture';
import MobileHandoff from './MobileHandoff';
import { readLastSystemTest } from './systemtest-helpers';
import { captureTarget, CHECKIN_KEY, checkInReducer, PHOTO_LABELS, recentSystemPass, requiredPhotos, restoreCheckIn } from './checkin-state';
import type { CheckInEvent, IdType } from './checkin-state';
import './checkin.css';

const titles = ['Admission and privacy policies', 'Enter your access code', 'Same-day system test', 'Close prohibited applications', 'Choose your photo method', 'Take your headshot', 'Photos of your identification', 'Photograph your workspace', 'Photo check-in complete', 'Review your photos', 'Photos submitted', 'Wait for your greeter', 'Greeter approved'];
const directions = {
  front: 'Take a photo facing your desk. Include the desktop, monitor, keyboard, and the wall behind them.',
  back: 'Turn the camera around to show the area behind your chair, including the wall and any doors.',
  left: 'Point the camera to the left of your seated position. Show the whole side of the room.',
  right: 'Point the camera to the right of your seated position. Show the whole side of the room.',
};

function DeviceIcon({ phone = false }: { phone?: boolean }) {
  return <svg viewBox="0 0 100 86" className="step-device" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5">
    {phone ? <><rect x="29" y="4" width="42" height="76" rx="5" /><path d="M42 12h16M45 72h10" /></> : <><rect x="5" y="5" width="90" height="59" rx="5" /><path d="M50 65v14M23 81h54" /></>}
    <text x="50" y="43" textAnchor="middle" stroke="none" fill="currentColor" fontSize="11">CertiPrep</text>
  </svg>;
}
function Stepper({ step }: { step: number }) {
  return <nav className="checkin-stepper" aria-label="Check-in progress">
    {[{ title: 'ONVUE SETUP', count: 5, start: 0 }, { title: 'MOBILE CHECK-IN', count: 4, start: 5 }, { title: 'FINAL STEPS', count: 4, start: 9 }].map((group, i) => <div key={group.title} className={`step-group ${step >= group.start && step < group.start + group.count ? 'active-group' : ''}`}>
      <DeviceIcon phone={i === 1} /><div className="step-group-body"><h2>{group.title}</h2><ol>{Array.from({ length: group.count }, (_, n) => <li key={n} aria-current={step === group.start + n ? 'step' : undefined} aria-label={`${group.title} step ${n + 1}`}><span>{n + 1}</span>{n < group.count - 1 && <b aria-hidden="true">›</b>}</li>)}</ol></div>{i < 2 && <span className="group-arrow" aria-hidden="true">›</span>}
    </div>)}
  </nav>;
}
function WorkspaceDiagram({ direction }: { direction: keyof typeof directions }) {
  const rotation = { front: 0, right: 90, back: 180, left: 270 }[direction];
  return <svg viewBox="0 0 240 180" className="workspace-diagram" role="img" aria-label={`Room diagram: camera points ${direction}`}>
    <rect x="15" y="10" width="210" height="160" fill="#d7ece7" stroke="#92b9b6" />
    <path d="M120 108L55 18H185Z" fill="#8acac9" transform={`rotate(${rotation} 120 108)`} />
    <rect x="80" y="65" width="80" height="32" fill="white" stroke="#4e707e" /><rect x="102" y="69" width="36" height="20" fill="#16536a" />
    <circle cx="120" cy="112" r="10" fill="#1684a0" /><path d="M120 125v18m-20-4h40" stroke="#1684a0" strokeWidth="8" />
    <text x="120" y="32" textAnchor="middle" fontSize="12" fill="#28515d">FRONT</text>
    <text x="40" y="105" textAnchor="middle" fontSize="11" fill="#28515d">LEFT</text>
    <text x="199" y="105" textAnchor="middle" fontSize="11" fill="#28515d">RIGHT</text>
    <text x="120" y="163" textAnchor="middle" fontSize="12" fill="#28515d">BACK</text>
  </svg>;
}
export default function CheckIn({ onDashboard, onLaunch }: { onDashboard: () => void; onLaunch: () => void }) {
  const { local, session } = usePracticeStorage();
  const [state, setState] = useState(() => { try { return restoreCheckIn(session.getItem(CHECKIN_KEY)); } catch { return restoreCheckIn(null); } });
  const [settings] = useState(() => readSettings(local));
  const [retakeMobile, setRetakeMobile] = useState(false);
  const scenario = scenarios.find(s => s.id === state.greeter?.scenario);
  const [mobile, setMobile] = useState(false);
  const [admission, setAdmission] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [code, setCode] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const target = captureTarget(state);
  const remaining = Math.max(0, Math.ceil(((state.queueEnd ?? now) - now) / 1000));
  function dispatch(event: CheckInEvent) {
    const updated = checkInReducer(state, event);
    if (updated === state) return;
    try { session.setItem(CHECKIN_KEY, JSON.stringify(updated)); setError(''); setState(updated); }
    catch { setError('Unable to save this check-in in session storage. Free browser storage and try again, or use Skip check-in (practice). Your current step has been kept.'); }
  }
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [state.step, target]);
  useEffect(() => {
    if (state.step !== 11) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [state.step]);
  useEffect(() => {
    if (state.step !== 11) return;
    if (state.greeter?.phase === 'approved') dispatch({ type: 'APPROVE', now, skip: true });
    else if (remaining === 0 && !state.greeter) dispatch({ type: 'START_GREETER', scenario: chooseScenario(settings.scenario).id, now });
  }, [state.step, remaining, now, state.greeter]);
  const next = () => dispatch({ type: 'NEXT', now: Date.now(), waitSeconds: 20 + Math.floor(Math.random() * 41) });
  const allPhotos = requiredPhotos(state.idType);
  return <div className="checkin-page">
    <header className="checkin-header"><div className="brand certiprep-brand">CertiPrep</div><span>Practice check-in</span><span className="checkin-access">Access code: <strong data-testid="access-code">{state.code}</strong></span></header>
    <div className="checkin-utilities"><button className="text-link" onClick={onDashboard}>Return to Dashboard</button><button className="text-link" onClick={onLaunch}>Skip check-in (practice)</button></div>
    <main className="checkin-main">
      <p className="checkin-window">Check-in is available 30 minutes before to 15 minutes after appointment. Practice is available at any time.</p>
      <section className="checkin-panel" aria-labelledby="checkin-title">
        <progress className="checkin-progress" aria-label="Check-in steps completed" value={state.step} max={13} />
        <div className="checkin-title"><p>{state.step < 5 ? 'ONVUE SETUP' : state.step < 9 ? 'MOBILE CHECK-IN · USING WEBCAM' : 'FINAL STEPS'} · STEP {state.step < 5 ? state.step + 1 : state.step < 9 ? state.step - 4 : state.step - 8}</p><h1 id="checkin-title" ref={heading} tabIndex={-1}>{titles[state.step]}</h1></div>
        {error && <p role="alert" className="storage-warning">{error}</p>}
        {state.step === 0 && <><p className="checkin-lead">Before we begin, review the policies for your practice appointment.</p><div className="policy-columns"><section className="instruction-box"><h2>Admission policy</h2><p>Use a quiet, private room. Clear your desk, close other applications, and keep your phone out of reach after check-in. Stay at your desk for the exam.</p><label><input type="checkbox" checked={admission} onChange={e => setAdmission(e.target.checked)} />I agree to the admission policy.</label></section><section className="instruction-box"><h2>Privacy policy</h2><p>Your practice photos stay in this tab’s session storage. Mobile photos pass through the local server and expire there after 30 minutes. They are not sent to a proctor. Closing the tab ends this photo session. A sample ID can be used for practice.</p><label><input type="checkbox" checked={privacy} onChange={e => setPrivacy(e.target.checked)} />I agree to the privacy policy.</label></section></div><div className="checkin-actions"><button className="primary" disabled={!admission || !privacy} onClick={() => dispatch({ type: 'AGREE', admission, privacy })}>Agree and continue</button></div></>}
        {state.step === 1 && <><p className="checkin-lead">Enter your unique exam access code to begin this practice session.</p><form className="access-form instruction-box" onSubmit={e => { e.preventDefault(); if (code.replace(/\D/g, '') !== state.code.replace(/-/g, '')) setError('The access code does not match. Enter the code shown above.'); else dispatch({ type: 'CODE', code, result: readLastSystemTest(local), now: Date.now() }); }}><p>Your practice access code: <strong>{state.code}</strong></p><label htmlFor="access-code">Access code</label><input id="access-code" autoComplete="off" inputMode="numeric" placeholder="123-456-789" maxLength={15} value={code} onChange={e => setCode(e.target.value)} /><p className="checkin-note">Type the code displayed on this screen. No download is required for this simulator.</p><button className="primary" disabled={!code.trim()} type="submit">Continue</button></form></>}
        {state.step === 2 && <><p className="checkin-lead">A passing system test from the last 24 hours is required. Complete the checks below to continue.</p><SystemTest embedded onDashboard={onDashboard} onContinue={result => dispatch({ type: 'SYSTEM_PASS', result, now: Date.now() })} /></>}
        {state.step === 3 && <><p className="checkin-lead">Close all other applications before continuing.</p>{recentSystemPass(readLastSystemTest(local)) && <p className="recent-pass">✓ Passing system test saved within the last 24 hours.</p>}<div className="instruction-box"><h2>Prepare your testing computer</h2><p>Close messaging, screen sharing, cloud sync, VPN, and virtual machine apps. Confirm each item when it is closed or not running.</p><AppChecklist closed={closed} onChange={(name, checked) => setClosed(previous => checked ? [...previous, name] : previous.filter(item => item !== name))} /></div><div className="checkin-actions"><button className="primary" disabled={!APP_NAMES.every(name => closed.includes(name))} onClick={() => dispatch({ type: 'APPS', closed })}>Continue</button></div></>}
        {state.step === 4 && !mobile && <><p className="checkin-lead">Take a headshot, a photo of your ID, and four photos of your workspace.</p><div className="method-columns"><section className="instruction-box mobile-method"><h2>Use mobile phone</h2><DeviceIcon phone /><p>Scan a QR code to take photos on your phone.</p><button className="secondary" onClick={() => setMobile(true)}>Use mobile phone</button></section><section className="instruction-box webcam-method"><DeviceIcon /><h2>Use webcam</h2><p>Use your computer’s camera to take each photo. You can review and retake photos before submitting.</p><button className="primary" onClick={() => dispatch({ type: 'WEBCAM' })}>Use webcam</button></section></div></>}
        {state.step === 4 && mobile && <><MobileHandoff onDone={photos => { session.removeItem('certiprep.mobile.session'); dispatch({ type: 'MOBILE_DONE', photos }); }} /><button className="text-link" onClick={() => { setMobile(false); session.removeItem('certiprep.mobile.session'); }}>Choose another method / new session</button></>}
        {target && <>
          {state.greeter && <p role="alert">{scenario?.message}</p>}
          {state.greeter && <button className="secondary" onClick={() => { session.removeItem('certiprep.mobile.session'); setRetakeMobile(v => !v); }}>{retakeMobile ? 'Use webcam instead' : 'Retake on mobile'}</button>}
          {retakeMobile ? <MobileHandoff retake={target} onDone={photos => { const data = photos[target]; if (data) { dispatch({ type: 'PHOTO', key: target, data }); setRetakeMobile(false); session.removeItem('certiprep.mobile.session'); } }} /> : <>
          {state.step === 6 && !state.retake && <label className="id-type">Identification type<select value={state.idType} onChange={e => dispatch({ type: 'ID_TYPE', idType: e.target.value as IdType })}><option value="passport">Passport (photo page only)</option><option value="national-id">National ID (front and back)</option><option value="driver-licence">Driver licence (front and back)</option></select></label>}
          <div className="capture-layout"><aside className="instruction-box"><h2>{PHOTO_LABELS[target]}{target === 'id-front' && state.idType === 'passport' ? ' · Passport photo page' : ''}</h2>
            {target === 'headshot' ? <><p>Look directly at the camera. Center your face in the oval.</p><ul><li>Use a plain background and good lighting.</li><li>Keep your whole face visible and in focus.</li></ul></> : target.startsWith('id-') ? <><p>Fit the {target === 'id-back' ? 'back of your ID' : state.idType === 'passport' ? 'passport photo page' : 'front of your ID'} inside the rectangle.</p><ul><li>Keep all edges visible and avoid glare.</li><li>Your name and photograph should be readable.</li><li>You may use a sample ID for this practice.</li></ul></> : <><WorkspaceDiagram direction={target as keyof typeof directions} /><p>{directions[target as keyof typeof directions]}</p><p>Clear notes and extra equipment. Disconnect other monitors and keep the room private.</p></>}
            <p className="checkin-note">JPEG photos stay in session storage for this tab.</p>
          </aside><PhotoCapture key={`${target}-${state.idType}`} photoKey={target} label={PHOTO_LABELS[target]} onConfirm={data => dispatch({ type: 'PHOTO', key: target, data })} /></div>
          <div className="photo-tray" aria-label="Confirmed photos">{allPhotos.filter(key => state.photos[key]).map(key => <figure key={key}><img src={state.photos[key]} alt={`Confirmed ${PHOTO_LABELS[key]}`} /><figcaption>{PHOTO_LABELS[key]}</figcaption></figure>)}</div>
        </>}</>}
        {state.step === 8 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">Your headshot, identification, and workspace photos are complete.</p><div className="instruction-box"><p>Put your phone out of arm’s reach. Stay in your testing area and keep your desk clear.</p></div><button className="primary" onClick={next}>Review photos</button></div>}
        {state.step === 9 && <><p className="checkin-lead">Make sure every photo is clear. Select Retake to replace a photo.</p><div className="review-photos">{allPhotos.map(key => <figure key={key}><img src={state.photos[key]} alt={PHOTO_LABELS[key]} /><figcaption><span>{PHOTO_LABELS[key]}</span><button className="text-link" aria-label={`Retake ${PHOTO_LABELS[key]}`} onClick={() => dispatch({ type: 'RETAKE', key })}>Retake</button></figcaption></figure>)}</div><div className="checkin-actions"><button className="primary" onClick={next}>Submit photos</button></div></>}
        {state.step === 10 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">Your photos have been submitted for this practice check-in.</p><p>This is a simulated submission. Your photos remain in this tab and are not sent to a proctor.</p><button className="primary" onClick={next}>Join greeter queue</button></div>}
        {state.step === 11 && !state.greeter && <div className="greeter-layout"><section className="instruction-box"><h2>You are almost done with check-in</h2><p>Please stay seated while your simulated greeter checks your details.</p><div className="queue-status" role="status"><strong>Queue position: {Math.max(1, Math.ceil(remaining / 10))}</strong><span>Estimated wait: {remaining} seconds</span></div><p>Keep your phone out of reach and follow the exam rules.</p><button className="text-link" onClick={() => dispatch({ type: 'START_GREETER', scenario: chooseScenario(settings.scenario).id, now: Date.now() })}>Skip wait (practice)</button></section><figure><img src={state.photos.headshot} alt="Submitted headshot" /><figcaption>Submitted photo · Camera is off</figcaption></figure></div>}
        {state.step === 11 && state.greeter?.phase === 'action' && <section className="instruction-box"><h2>Greeter action required</h2><p>{scenario?.message}</p>
          {scenario?.kind === 'photo' && <button className="primary" onClick={() => dispatch({ type: 'GREETER_RETAKE' })}>Retake requested photo</button>}
          {scenario?.kind === 'item' && <button className="primary" onClick={() => dispatch({ type: 'GREETER', event: { type: 'CONFIRM_ITEM' } })}>I have removed the item</button>}
          {scenario?.kind === 'room' && <RoomScan started={state.greeter.started} views={state.greeter.views} onView={(view, checked) => dispatch({ type: 'GREETER', event: { type: 'VIEW', view, checked } })} onComplete={() => dispatch({ type: 'GREETER', event: { type: 'FINISH_SCAN', now: Date.now() } })} />}
        </section>}
        {state.step === 12 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">Your greeter has approved your practice check-in.</p><p>You are ready to launch your exam. Review and accept the practice agreement on the next screen.</p><button className="primary" onClick={onLaunch}>Launch exam</button></div>}
      </section>
    </main>
    <ChatPanel incoming={state.greeter?.phase === 'approved' ? 'Your check-in is approved. You may launch your exam.' : scenario?.message ?? ''} />
    <Stepper step={state.step} />
    <footer className="portal-footer">Practice simulator - not affiliated with Pearson VUE</footer>
  </div>;
}
