import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { accountRequest } from './account-client';
import { PHOTO_LABELS, requiredPhotos } from './checkin-state';
import type { PhotoKey } from './checkin-state';
import { parseRelayMessage, relayUrl } from './relay-message';

type Pair = { sessionId: string; desktopToken: string; mobileToken: string; relayKey?: string };
type Host = { name: string; ip: string };

export default function MobileHandoff({ onDone, retake }: { retake?: PhotoKey; onDone: (photos: Partial<Record<PhotoKey, string>>) => void }) {
  const [hosts, setHosts] = useState<Host[]>([]);
  const [host, setHost] = useState('');
  const [pair, setPair] = useState<Pair>();
  const [retry, setRetry] = useState(0);
  const [url, setUrl] = useState('');
  const [qr, setQr] = useState('');
  const [photos, setPhotos] = useState<Partial<Record<PhotoKey, string>>>({});
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const controller = new AbortController();
    async function findHost() {
      if (import.meta.env.DEV) {
        try {
          const response = await fetch('/__lan', { signal: controller.signal });
          if (!response.ok) throw new Error();
          const { ip, candidates } = await response.json() as { ip: string; candidates: Host[] };
          if (!controller.signal.aborted) { setHost(ip); setHosts(candidates?.length ? candidates : [{ name: 'Local host', ip }]); }
          return;
        } catch { /* Fall back to the current origin. */ }
      }
      if (!controller.signal.aborted) { setHosts([]); setHost(location.host); }
    }
    void findHost();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let closed = false;
    let completed = false;
    let socket: WebSocket | undefined;
    let activePair: Pair | undefined;
    let desktopGrant: string | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    const received: Partial<Record<PhotoKey, string>> = {};
    const cancel = (sessionId: string) => { void accountRequest<void>('/api/relay/cancel', { body: { sessionId } }).catch(() => { /* The relay enforces expiry. */ }); };
    setError(''); setPair(undefined); setPhotos({}); setStep(1);

    function connect() {
      if (closed || !activePair || !desktopGrant) return;
      const ws = new WebSocket(relayUrl(activePair.relayKey));
      socket = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'authenticate', sessionId: activePair!.sessionId, role: 'desktop', token: desktopGrant }));
      ws.onmessage = event => {
        if (closed) return;
        const message = parseRelayMessage(String(event.data));
        if (!message) return;
        if (message.type === 'ready') { desktopGrant = message.token; retries = 0; setPair(activePair); return; }
        if (message.type === 'photo') {
          received[message.slot] = message.dataUrl;
          setPhotos({ ...received });
          ws.send(JSON.stringify({ type: 'ack', slot: message.slot }));
        }
        if (message.type === 'progress') setStep(message.step);
        if (message.type === 'done' && (retake ? [retake] : requiredPhotos(received['id-back'] ? 'national-id' : 'passport')).every(key => received[key])) {
          ws.send(JSON.stringify({ type: 'ackDone' }));
        }
        if (message.type === 'complete') { completed = true; done.current({ ...received }); }
      };
      ws.onclose = event => {
        if (closed || completed) return;
        if (event.code === 1006 && retries < 4) { retries += 1; reconnect = setTimeout(connect, 700 * retries); return; }
        setPair(undefined);
        setError('Phone check-in disconnected or expired. Start a new session or use your webcam.');
      };
    }

    // Wait through Strict Mode's setup/cleanup probe before starting a server session.
    queueMicrotask(() => {
      if (closed) return;
      void accountRequest<Pair>('/api/relay/pair', { body: {} }).then(result => {
        if (closed) { cancel(result.sessionId); return; }
        activePair = result;
        desktopGrant = result.desktopToken;
        connect();
      }).catch(() => { if (!closed) setError('Phone check-in is unavailable. Try again or use your webcam.'); });
    });

    return () => {
      closed = true;
      clearTimeout(reconnect);
      socket?.close();
      if (activePair && !completed) cancel(activePair.sessionId);
    };
  }, [retake, retry]);

  useEffect(() => {
    setUrl(''); setQr('');
    if (!host || !pair) return;
    let cancelled = false;
    const origin = host === location.host ? location.origin : `${location.protocol}//${host}${location.port ? ':' + location.port : ''}`;
    const fragment = pair.relayKey ? `${pair.mobileToken}.${pair.relayKey}` : pair.mobileToken;
    const link = `${origin}/m/${pair.sessionId}${retake ? '?retake=' + retake : ''}#${fragment}`;
    setUrl(link);
    void QRCode.toDataURL(link, { width: 224, margin: 2 }).then(data => { if (!cancelled) setQr(data); })
      .catch(() => { if (!cancelled) setError('Use the link to open mobile check-in.'); });
    return () => { cancelled = true; };
  }, [host, pair, retake]);

  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(false), 5000); return () => clearTimeout(timer); }, [toast]);

  return <section className="mobile-handoff">
    <h2>Continue on your phone</h2>
    <p>{hosts.length > 0 ? 'Connect both devices to the same Wi-Fi, then scan this code.' : 'Scan this code with your phone.'}</p>
    {hosts.length > 0 && <label>QR host<select value={host} onChange={event => setHost(event.target.value)}>{hosts.map(entry => <option key={entry.ip} value={entry.ip}>{entry.name}: {entry.ip}</option>)}</select></label>}
    {qr && <img src={qr} width="224" height="224" alt="Scan QR code for mobile check-in" />}
    {url && <a data-testid="mobile-url" href={url}>Open the phone check-in link</a>}
    <button className="secondary" disabled={!url} onClick={() => setToast(true)}>Text me a link</button>
    {toast && <p role="status">This is a practice step. No SMS was sent.</p>}
    {error && <p role="alert">{error}</p>}
    {(pair || error) && <button className="secondary" onClick={() => setRetry(value => value + 1)}>Start a new phone session</button>}
    <p role="status">Waiting for photos from your phone... Mobile step {step} of 4</p>
    <div className="photo-tray">{Object.entries(photos).map(([key, data]) => <figure key={key}><img src={data} alt={PHOTO_LABELS[key as PhotoKey]} /><figcaption>{PHOTO_LABELS[key as PhotoKey]} received &#10003;</figcaption></figure>)}</div>
  </section>;
}
