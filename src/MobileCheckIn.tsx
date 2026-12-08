import { useEffect, useRef, useState } from 'react';
import PhotoCapture from './PhotoCapture';
import { PHOTO_LABELS, requiredPhotos } from './checkin-state';
import type { IdType, PhotoKey } from './checkin-state';
import { isRelayKey, isRelayToken, parseRelayMessage, relayUrl } from './relay-message';
import './checkin.css';

export default function MobileCheckIn({ session }: { session: string }) {
  const token = useRef(location.hash.slice(1).split('.', 1)[0]);
  const [{ relayKey, valid: hasGrant }] = useState(() => {
    const [token, relayKey, ...rest] = location.hash.slice(1).split('.');
    return { relayKey, valid: isRelayToken(token) && rest.length === 0 && (relayKey === undefined || isRelayKey(relayKey)) };
  });
  const socket = useRef<WebSocket | null>(null);
  const pending = useRef(new Map<PhotoKey, string>());
  const sent = useRef(new Set<PhotoKey>());
  const doneSent = useRef(false);
  const completeRef = useRef(false);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState('Connecting to your computer. Keep the desktop check-in open.');
  const [complete, setComplete] = useState(false);
  const [retry, setRetry] = useState(0);
  const [idType, setIdType] = useState<IdType>('passport');
  const [captured, setCaptured] = useState<PhotoKey[]>([]);
  const requested = new URLSearchParams(location.search).get('retake');
  const retake = requested && Object.hasOwn(PHOTO_LABELS, requested) ? requested as PhotoKey : null;
  const target = (retake ? [retake] : requiredPhotos(idType)).find(key => !captured.includes(key));
  const step = !target ? 4 : target === 'headshot' ? 1 : target.startsWith('id-') ? 2 : 3;

  useEffect(() => {
    if (!hasGrant || completeRef.current) return;
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    let closed = false;
    let ws: WebSocket | undefined;
    setConnected(false);
    setStatus('Connecting to your computer. Keep the desktop check-in open.');
    queueMicrotask(() => {
      if (closed) return;
      const peer = new WebSocket(relayUrl(relayKey));
      ws = peer;
      socket.current = peer;
      peer.onopen = () => peer.send(JSON.stringify({ type: 'authenticate', sessionId: session, role: 'mobile', token: token.current }));
      peer.onmessage = event => {
        if (closed) return;
        const message = parseRelayMessage(String(event.data));
        if (message?.type === 'ready') {
          token.current = message.token;
          sent.current.clear();
          doneSent.current = false;
          setConnected(true);
          setStatus('');
        }
        if (message?.type === 'ack') { pending.current.delete(message.slot); }
        if (message?.type === 'complete') {
          completeRef.current = true;
          token.current = '';
          pending.current.clear();
          setComplete(true);
          setStatus('');
        }
      };
      peer.onclose = () => {
        if (closed || completeRef.current) return;
        setConnected(false);
        setStatus('Could not connect. If reconnecting does not work, open a new link from your computer.');
      };
    });
    return () => { closed = true; ws?.close(); };
  }, [hasGrant, relayKey, session, retry]);

  useEffect(() => {
    const peer = socket.current;
    if (complete || !connected || peer?.readyState !== WebSocket.OPEN) return;
    for (const [slot, dataUrl] of pending.current) {
      if (sent.current.has(slot)) continue;
      peer.send(JSON.stringify({ type: 'photo', slot, dataUrl }));
      sent.current.add(slot);
    }
    peer.send(JSON.stringify({ type: 'progress', step }));
    if (step === 4 && !doneSent.current) {
      doneSent.current = true;
      peer.send(JSON.stringify({ type: 'done' }));
    }
  }, [captured, step, connected, complete]);

  return <div className="checkin-page mobile-checkin"><header className="checkin-header"><div className="brand certiprep-brand">CertiPrep</div><span>Practice check-in</span></header><main className="checkin-main"><section className="checkin-panel">
    <progress className="checkin-progress" aria-label="Mobile check-in progress" value={step} max={4} />
    <div className="checkin-title"><p>MOBILE CHECK-IN &middot; STEP {step} OF 4</p><h1>{!hasGrant ? 'Open a phone check-in link' : complete ? 'Mobile check-in complete' : target ? PHOTO_LABELS[target] : 'Sending photos'}</h1></div>
    {!hasGrant && <p role="alert">Scan the QR code on your computer to open a valid check-in link.</p>}
    {hasGrant && status && <p role="alert">{status}<button className="text-link" onClick={() => setRetry(value => value + 1)}>Reconnect</button></p>}
    {connected && !complete && target && <><p>{step === 1 ? 'Center your face in good lighting against a plain background.' : step === 2 ? 'Use a sample ID and keep all edges visible.' : `Show the ${target} of your workspace, including the surrounding wall and floor.`}</p>
      {!retake && step === 2 && !captured.includes('id-front') && <label className="id-type">Identification type<select value={idType} onChange={event => setIdType(event.target.value as IdType)}><option value="passport">Passport (photo page only)</option><option value="national-id">National ID (front and back)</option><option value="driver-licence">Driver licence (front and back)</option></select></label>}
      <PhotoCapture key={target} photoKey={target} label={PHOTO_LABELS[target]} facingMode={step === 1 ? 'user' : 'environment'} fileFallback onConfirm={data => { pending.current.set(target, data); setCaptured(previous => [...previous, target]); }} />
      <p className="checkin-note">Photos transfer through this CertiPrep server and are cleared from the relay after delivery. Camera preview needs HTTPS.</p>
    </>}
    {complete && <div className="completion-panel"><div className="completion-icon">&#10003;</div><p>Place your phone out of arm&apos;s reach.</p><p>Return to your computer to review your photos.</p></div>}
    </section></main><footer className="portal-footer">Practice simulator - not affiliated with Pearson VUE</footer></div>;
}
