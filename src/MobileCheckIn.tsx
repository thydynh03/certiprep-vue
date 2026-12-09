import { useEffect, useRef, useState } from 'react';
import PhotoCapture from './PhotoCapture';
import { PHOTO_LABELS, requiredPhotos } from './checkin-state';
import type { IdType, PhotoKey } from './checkin-state';
import { useI18n } from './i18n';
import { isRelayKey, isRelayToken, parseRelayMessage, relayUrl } from './relay-message';
import { GlobalControls } from './theme';
import './checkin.css';

export default function MobileCheckIn({ session }: { session: string }) {
  const { t } = useI18n();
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
  const [status, setStatus] = useState(() => t('mobile.connecting'));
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
    setStatus(t('mobile.connecting'));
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
        setStatus(t('mobile.couldNotConnect'));
      };
    });
    return () => { closed = true; ws?.close(); };
  }, [hasGrant, relayKey, session, retry, t]);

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

  return <div className="checkin-page mobile-checkin"><header className="checkin-header"><div className="brand certiprep-brand">{t('app.brand')}</div><span>{t('checkin.header')}</span><GlobalControls /></header><main className="checkin-main"><section className="checkin-panel">
    <progress className="checkin-progress" aria-label={t('mobile.progressAria')} value={step} max={4} />
    <div className="checkin-title"><p>{t('mobile.stepOf', { step })}</p><h1>{!hasGrant ? t('mobile.openValidLink') : complete ? t('mobile.completeTitle') : target ? PHOTO_LABELS[target] : t('mobile.sendingPhotos')}</h1></div>
    {!hasGrant && <p role="alert">{t('mobile.scanValidPrompt')}</p>}
    {hasGrant && status && <p role="alert">{status}<button className="text-link" onClick={() => setRetry(value => value + 1)}>{t('mobile.reconnect')}</button></p>}
    {connected && !complete && target && <><p>{step === 1 ? t('mobile.faceTip') : step === 2 ? t('mobile.idTip') : t('mobile.roomTip', { target })}</p>
      {!retake && step === 2 && !captured.includes('id-front') && <label className="id-type">{t('mobile.idType')}<select value={idType} onChange={event => setIdType(event.target.value as IdType)}><option value="passport">{t('mobile.idPassport')}</option><option value="national-id">{t('mobile.idNational')}</option><option value="driver-licence">{t('mobile.idDriver')}</option></select></label>}
      <PhotoCapture key={target} photoKey={target} label={PHOTO_LABELS[target]} facingMode={step === 1 ? 'user' : 'environment'} fileFallback onConfirm={data => { pending.current.set(target, data); setCaptured(previous => [...previous, target]); }} />
      <p className="checkin-note">{t('mobile.relayNote')}</p>
    </>}
    {complete && <div className="completion-panel"><div className="completion-icon">&#10003;</div><p>{t('mobile.phoneOutOfReach')}</p><p>{t('mobile.returnComputer')}</p></div>}
    </section></main><footer className="portal-footer">{t('app.disclaimer')}</footer></div>;
}
