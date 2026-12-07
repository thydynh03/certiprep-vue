import { useEffect, useRef, useState } from 'react';
import PhotoCapture from './PhotoCapture';
import { PHOTO_LABELS, requiredPhotos } from './checkin-state';
import type { IdType, PhotoKey } from './checkin-state';
import { relayUrl } from './relay-message';
import './checkin.css';
export default function MobileCheckIn({ session }: { session: string }) {
  const socket = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [retry, setRetry] = useState(0);
  const [idType, setIdType] = useState<IdType>('passport');
  const [photos, setPhotos] = useState<Partial<Record<PhotoKey, string>>>({});
  const requested = new URLSearchParams(location.search).get('retake');
  const retake = requested && Object.hasOwn(PHOTO_LABELS, requested) ? requested as PhotoKey : null;
  const target = (retake ? [retake] : requiredPhotos(idType)).find(key => !photos[key]);
  const step = !target ? 4 : target === 'headshot' ? 1 : target.startsWith('id-') ? 2 : 3;
  useEffect(() => {
    const ws = new WebSocket(relayUrl(session, 'mobile')); socket.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
    return () => { ws.onclose = null; ws.close(); };
  }, [session, retry]);
  useEffect(() => {
    if (!connected || socket.current?.readyState !== WebSocket.OPEN) return;
    // Replay confirmed photos after reconnect so a transient disconnect loses nothing.
    for (const [slot, dataUrl] of Object.entries(photos)) socket.current.send(JSON.stringify({ type: 'photo', slot, dataUrl }));
    socket.current.send(JSON.stringify({ type: 'progress', step }));
    if (step === 4) socket.current.send(JSON.stringify({ type: 'done' }));
  }, [photos, step, connected]);
  return <div className="checkin-page mobile-checkin"><header className="checkin-header"><div className="brand">P <span>|</span> Sim</div><span>Practice check-in</span></header><main className="checkin-main"><section className="checkin-panel">
    <progress className="checkin-progress" aria-label="Mobile check-in progress" value={step} max={4} />
    <div className="checkin-title"><p>MOBILE CHECK-IN &middot; STEP {step} OF 4</p><h1>{target ? PHOTO_LABELS[target] : 'Mobile check-in complete'}</h1></div>
    {!connected && <p role="alert">Connecting to your computer. Keep the desktop check-in open. If the link expired, start a new mobile session.<button className="text-link" onClick={() => setRetry(n => n + 1)}>Reconnect</button></p>}
    {target ? <><p>{step === 1 ? 'Center your face in good lighting against a plain background.' : step === 2 ? 'Keep all ID edges visible and avoid glare. Use a sample ID for practice.' : `Show the ${target} of your workspace, including the surrounding wall and floor.`}</p>
    {!retake && step === 2 && !photos['id-front'] && <label className="id-type">Identification type<select value={idType} onChange={e => setIdType(e.target.value as IdType)}><option value="passport">Passport (photo page only)</option><option value="national-id">National ID (front and back)</option><option value="driver-licence">Driver licence (front and back)</option></select></label>}
    <PhotoCapture key={target} photoKey={target} label={PHOTO_LABELS[target]} facingMode={step === 1 ? 'user' : 'environment'} fileFallback onConfirm={data => setPhotos(previous => ({ ...previous, [target]: data }))} />
    <p className="checkin-note">Photos transfer to your computer through this local server. Camera preview needs HTTPS; choose a photo below the camera on HTTP.</p></> : <div className="completion-panel"><div className="completion-icon">&#10003;</div><p>Place your phone out of arm&apos;s reach.</p><p>Return to your computer to review your photos.</p></div>}
    </section></main><footer className="portal-footer">Practice simulator - not affiliated with Pearson VUE</footer></div>;
}
