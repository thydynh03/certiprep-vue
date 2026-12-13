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
import { useI18n } from './i18n';
import type { I18nKey } from './i18n';
import './checkin.css';

const titleKeys: I18nKey[] = ['checkin.t0', 'checkin.t1', 'checkin.t2', 'checkin.t3', 'checkin.t4', 'checkin.t5', 'checkin.t6', 'checkin.t7', 'checkin.t8', 'checkin.t9', 'checkin.t10', 'checkin.t11', 'checkin.t12'];
const directionKeys: Record<'front' | 'back' | 'left' | 'right', I18nKey> = {
  front: 'checkin.dirFront',
  back: 'checkin.dirBack',
  left: 'checkin.dirLeft',
  right: 'checkin.dirRight',
};

function DeviceIcon({ phone = false }: { phone?: boolean }) {
  return <svg viewBox="0 0 100 86" className="step-device" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5">
    {phone ? <><rect x="29" y="4" width="42" height="76" rx="5" /><path d="M42 12h16M45 72h10" /></> : <><rect x="5" y="5" width="90" height="59" rx="5" /><path d="M50 65v14M23 81h54" /></>}
    <text x="50" y="43" textAnchor="middle" stroke="none" fill="currentColor" fontSize="11">CertiPrep</text>
  </svg>;
}
function Stepper({ step }: { step: number }) {
  const { t } = useI18n();
  return <nav className="checkin-stepper" aria-label={t('tc.progressAria')}>
    {[{ title: t('checkin.groupSetup'), count: 5, start: 0 }, { title: t('checkin.groupMobile'), count: 4, start: 5 }, { title: t('checkin.groupFinal'), count: 4, start: 9 }].map((group, i) => <div key={i} className={`step-group ${step >= group.start && step < group.start + group.count ? 'active-group' : ''}`}>
      <DeviceIcon phone={i === 1} /><div className="step-group-body"><h2>{group.title}</h2><ol>{Array.from({ length: group.count }, (_, n) => <li key={n} aria-current={step === group.start + n ? 'step' : undefined} aria-label={t('checkin.stepperLabel', { title: group.title, num: n + 1 })}><span>{n + 1}</span>{n < group.count - 1 && <b aria-hidden="true">›</b>}</li>)}</ol></div>{i < 2 && <span className="group-arrow" aria-hidden="true">›</span>}
    </div>)}
  </nav>;
}
function WorkspaceDiagram({ direction }: { direction: keyof typeof directionKeys }) {
  const { t } = useI18n();
  const rotation = { front: 0, right: 90, back: 180, left: 270 }[direction];
  return <svg viewBox="0 0 240 180" className="workspace-diagram" role="img" aria-label={t('checkin.roomDiagramAria', { direction })}>
    <rect x="15" y="10" width="210" height="160" fill="var(--diagram-ground, #d7ece7)" stroke="#92b9b6" />
    <path d="M120 108L55 18H185Z" fill="var(--diagram-beam, #8acac9)" transform={`rotate(${rotation} 120 108)`} />
    <rect x="80" y="65" width="80" height="32" fill="var(--diagram-desk, white)" stroke="#4e707e" /><rect x="102" y="69" width="36" height="20" fill="#16536a" />
    <circle cx="120" cy="112" r="10" fill="#1684a0" /><path d="M120 125v18m-20-4h40" stroke="#1684a0" strokeWidth="8" />
    <text x="120" y="32" textAnchor="middle" fontSize="12" fill="var(--diagram-label, #28515d)">FRONT</text>
    <text x="40" y="105" textAnchor="middle" fontSize="11" fill="var(--diagram-label, #28515d)">LEFT</text>
    <text x="199" y="105" textAnchor="middle" fontSize="11" fill="var(--diagram-label, #28515d)">RIGHT</text>
    <text x="120" y="163" textAnchor="middle" fontSize="12" fill="var(--diagram-label, #28515d)">BACK</text>
  </svg>;
}
export default function CheckIn({ onDashboard, onLaunch }: { onDashboard: () => void; onLaunch: () => void }) {
  const { t, locale } = useI18n();
  const { local, session } = usePracticeStorage();
  const [state, setState] = useState(() => { try { return restoreCheckIn(session.getItem(CHECKIN_KEY)); } catch { return restoreCheckIn(null); } });
  const [settings] = useState(() => readSettings(local));
  const [retakeMobile, setRetakeMobile] = useState(false);
  const scenario = scenarios.find(s => s.id === state.greeter?.scenario);
  const greeterMessage = locale === 'vi' ? scenario?.messageVi : scenario?.message;
  const [mobile, setMobile] = useState(false);
  const [admission, setAdmission] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [code, setCode] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const target = captureTarget(state);
  const remaining = Math.max(0, Math.ceil(((state.queueEnd ?? now) - now) / 1000));
  function dispatch(event: CheckInEvent) {
    const current = stateRef.current;
    const updated = checkInReducer(current, event);
    if (updated === current) return;
    try { session.setItem(CHECKIN_KEY, JSON.stringify(updated)); stateRef.current = updated; setError(''); setState(updated); }
    catch { setError(t('checkin.saveError')); }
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
    <header className="checkin-header"><div className="brand certiprep-brand">{t('app.brand')}</div><span>{t('checkin.header')}</span><span className="checkin-access">{t('checkin.accessCode')} <strong data-testid="access-code">{state.code}</strong></span></header>
    <div className="checkin-utilities"><button className="text-link" onClick={onDashboard}>{t('common.returnToDashboard')}</button><button className="text-link" onClick={onLaunch}>{t('checkin.skip')}</button></div>
    <main className="checkin-main">
      <p className="checkin-window">{t('checkin.window')}</p>
      <section className="checkin-panel" aria-labelledby="checkin-title">
        <progress className="checkin-progress" aria-label={t('checkin.progressAria')} value={state.step} max={13} />
        <div className="checkin-title"><p>{state.step < 5 ? t('checkin.groupSetup') : state.step < 9 ? t('checkin.groupMobileWebcam') : t('checkin.groupFinal')} · {t('checkin.stepNum', { num: state.step < 5 ? state.step + 1 : state.step < 9 ? state.step - 4 : state.step - 8 })}</p><h1 id="checkin-title" ref={heading} tabIndex={-1}>{t(titleKeys[state.step])}</h1></div>
        {error && <p role="alert" className="storage-warning">{error}</p>}
        {state.step === 0 && <><p className="checkin-lead">{t('checkin.s0Lead')}</p><div className="policy-columns"><section className="instruction-box"><h2>{t('checkin.admTitle')}</h2><p>{t('checkin.admDesc')}</p><label><input type="checkbox" checked={admission} onChange={e => setAdmission(e.target.checked)} />{t('checkin.admAgree')}</label></section><section className="instruction-box"><h2>{t('checkin.privTitle')}</h2><p>{t('checkin.privDesc')}</p><label><input type="checkbox" checked={privacy} onChange={e => setPrivacy(e.target.checked)} />{t('checkin.privAgree')}</label></section></div><div className="checkin-actions"><button className="primary" disabled={!admission || !privacy} onClick={() => dispatch({ type: 'AGREE', admission, privacy })}>{t('checkin.agreeContinue')}</button></div></>}
        {state.step === 1 && <><p className="checkin-lead">{t('checkin.s1Lead')}</p><form className="access-form instruction-box" onSubmit={e => { e.preventDefault(); if (code.replace(/\D/g, '') !== state.code.replace(/-/g, '')) setError(t('checkin.codeMismatch')); else dispatch({ type: 'CODE', code, result: readLastSystemTest(local), now: Date.now() }); }}><p>{t('checkin.yourCode')} <strong>{state.code}</strong></p><label htmlFor="access-code">{t('checkin.codeLabel')}</label><input id="access-code" autoComplete="off" inputMode="numeric" placeholder="123-456-789" maxLength={15} value={code} onChange={e => setCode(e.target.value)} /><p className="checkin-note">{t('checkin.codeNote')}</p><button className="primary" disabled={!code.trim()} type="submit">{t('checkin.continue')}</button></form></>}
        {state.step === 2 && <><p className="checkin-lead">{t('checkin.s2Lead')}</p><SystemTest embedded onDashboard={onDashboard} onSkip={onLaunch} onContinue={result => dispatch({ type: 'SYSTEM_PASS', result, now: Date.now() })} /></>}
        {state.step === 3 && <><p className="checkin-lead">{t('checkin.s3Lead')}</p>{recentSystemPass(readLastSystemTest(local)) && <p className="recent-pass">{t('checkin.recentPass')}</p>}<div className="instruction-box"><h2>{t('checkin.prepTitle')}</h2><p>{t('checkin.prepDesc')}</p><AppChecklist closed={closed} onChange={(name, checked) => setClosed(previous => checked ? [...previous, name] : previous.filter(item => item !== name))} /></div><div className="checkin-actions"><button className="primary" disabled={!APP_NAMES.every(name => closed.includes(name))} onClick={() => dispatch({ type: 'APPS', closed })}>{t('checkin.continue')}</button></div></>}
        {state.step === 4 && !mobile && <><p className="checkin-lead">{t('checkin.s4Lead')}</p><div className="method-columns"><section className="instruction-box mobile-method"><h2>{t('checkin.useMobileTitle')}</h2><DeviceIcon phone /><p>{t('checkin.useMobileDesc')}</p><button className="secondary" onClick={() => setMobile(true)}>{t('checkin.useMobileBtn')}</button></section><section className="instruction-box webcam-method"><DeviceIcon /><h2>{t('checkin.useWebcamTitle')}</h2><p>{t('checkin.useWebcamDesc')}</p><button className="primary" onClick={() => dispatch({ type: 'WEBCAM' })}>{t('checkin.useWebcamBtn')}</button></section></div></>}
        {state.step === 4 && mobile && <><MobileHandoff onDone={photos => { session.removeItem('certiprep.mobile.session'); dispatch({ type: 'MOBILE_DONE', photos }); }} /><button className="text-link" onClick={() => { setMobile(false); session.removeItem('certiprep.mobile.session'); }}>{t('checkin.chooseAnotherMethod')}</button></>}
        {target && <>
          {state.greeter && <p role="alert">{greeterMessage}</p>}
          {state.greeter && <button className="secondary" onClick={() => { session.removeItem('certiprep.mobile.session'); setRetakeMobile(v => !v); }}>{retakeMobile ? t('checkin.useWebcamInstead') : t('checkin.retakeMobile')}</button>}
          {retakeMobile ? <MobileHandoff retake={target} onDone={photos => { const data = photos[target]; if (data) { dispatch({ type: 'PHOTO', key: target, data }); setRetakeMobile(false); session.removeItem('certiprep.mobile.session'); } }} /> : <>
          {state.step === 6 && !state.retake && <label className="id-type">{t('mobile.idType')}<select value={state.idType} onChange={e => dispatch({ type: 'ID_TYPE', idType: e.target.value as IdType })}><option value="passport">{t('mobile.idPassport')}</option><option value="national-id">{t('mobile.idNational')}</option><option value="driver-licence">{t('mobile.idDriver')}</option></select></label>}
          <div className="capture-layout"><aside className="instruction-box"><h2>{PHOTO_LABELS[target]}{target === 'id-front' && state.idType === 'passport' ? t('checkin.passportPhotoPage') : ''}</h2>
            {target === 'headshot' ? <><p>{t('checkin.headshotLead')}</p><ul><li>{t('checkin.headshotTip1')}</li><li>{t('checkin.headshotTip2')}</li></ul></> : target.startsWith('id-') ? <><p>{t('checkin.idFit', { part: target === 'id-back' ? t('checkin.idPartBack') : state.idType === 'passport' ? t('checkin.idPartPassport') : t('checkin.idPartFront') })}</p><ul><li>{t('checkin.idTip1')}</li><li>{t('checkin.idTip2')}</li><li>{t('checkin.idTip3')}</li></ul></> : <><WorkspaceDiagram direction={target as keyof typeof directionKeys} /><p>{t(directionKeys[target as keyof typeof directionKeys])}</p><p>{t('checkin.roomClearNote')}</p></>}
            <p className="checkin-note">{t('checkin.sessionStorageNote')}</p>
          </aside><PhotoCapture key={`${target}-${state.idType}`} photoKey={target} label={PHOTO_LABELS[target]} onConfirm={data => dispatch({ type: 'PHOTO', key: target, data })} /></div>
          <div className="photo-tray" aria-label={t('checkin.confirmedPhotosAria')}>{allPhotos.filter(key => state.photos[key]).map(key => <figure key={key}><img src={state.photos[key]} alt={t('checkin.confirmedAlt', { label: PHOTO_LABELS[key] })} /><figcaption>{PHOTO_LABELS[key]}</figcaption></figure>)}</div>
        </>}</>}
        {state.step === 8 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">{t('checkin.s8Lead')}</p><div className="instruction-box"><p>{t('checkin.s8Note')}</p></div><button className="primary" onClick={next}>{t('checkin.reviewPhotosBtn')}</button></div>}
        {state.step === 9 && <><p className="checkin-lead">{t('checkin.s9Lead')}</p><div className="review-photos">{allPhotos.map(key => <figure key={key}><img src={state.photos[key]} alt={PHOTO_LABELS[key]} /><figcaption><span>{PHOTO_LABELS[key]}</span><button className="text-link" aria-label={t('checkin.retakeAria', { label: PHOTO_LABELS[key] })} onClick={() => dispatch({ type: 'RETAKE', key })}>{t('photo.retake')}</button></figcaption></figure>)}</div><div className="checkin-actions"><button className="primary" onClick={next}>{t('checkin.submitPhotosBtn')}</button></div></>}
        {state.step === 10 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">{t('checkin.s10Lead')}</p><p>{t('checkin.s10Note')}</p><button className="primary" onClick={next}>{t('checkin.joinQueue')}</button></div>}
        {state.step === 11 && !state.greeter && <div className="greeter-layout"><section className="instruction-box"><h2>{t('checkin.almostDone')}</h2><p>{t('checkin.staySeated')}</p><div className="queue-status" role="status"><strong>{t('checkin.queuePos', { pos: Math.max(1, Math.ceil(remaining / 10)) })}</strong><span>{t('checkin.estWait', { sec: remaining })}</span></div><p>{t('checkin.keepPhoneOut')}</p><button className="text-link" onClick={() => dispatch({ type: 'START_GREETER', scenario: chooseScenario(settings.scenario).id, now: Date.now() })}>{t('checkin.skipWait')}</button></section><figure><img src={state.photos.headshot} alt={t('checkin.submittedHeadshotAlt')} /><figcaption>{t('checkin.submittedCaption')}</figcaption></figure></div>}
        {state.step === 11 && state.greeter?.phase === 'action' && <section className="instruction-box"><h2>{t('checkin.greeterActionTitle')}</h2><p>{greeterMessage}</p>
          {scenario?.kind === 'photo' && <button className="primary" onClick={() => dispatch({ type: 'GREETER_RETAKE' })}>{t('checkin.retakeRequested')}</button>}
          {scenario?.kind === 'item' && <button className="primary" onClick={() => dispatch({ type: 'GREETER', event: { type: 'CONFIRM_ITEM' } })}>{t('checkin.removedItem')}</button>}
          {scenario?.kind === 'room' && <RoomScan started={state.greeter.started} views={state.greeter.views} onView={(view, checked) => dispatch({ type: 'GREETER', event: { type: 'VIEW', view, checked } })} onComplete={() => dispatch({ type: 'GREETER', event: { type: 'FINISH_SCAN', now: Date.now() } })} />}
        </section>}
        {state.step === 12 && <div className="completion-panel"><div className="completion-icon" aria-hidden="true">✓</div><p className="checkin-lead">{t('checkin.s12Lead')}</p><p>{t('checkin.s12Note')}</p><button className="primary" onClick={onLaunch}>{t('checkin.launchExam')}</button></div>}
      </section>
    </main>
    <ChatPanel incoming={state.greeter?.phase === 'approved' ? t('checkin.greeterApprovedChat') : greeterMessage ?? ''} />
    <Stepper step={state.step} />
    <footer className="portal-footer">{t('app.disclaimer')}</footer>
  </div>;
}
