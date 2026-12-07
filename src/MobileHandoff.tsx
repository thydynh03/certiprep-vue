import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { PHOTO_LABELS, PHOTO_LIMIT, requiredPhotos } from './checkin-state';
import type { PhotoKey } from './checkin-state';
import { parseRelayMessage, relayAvailable, relayUrl } from './relay-message';
export default function MobileHandoff({ onDone, retake }: { retake?: PhotoKey; onDone: (photos: Partial<Record<PhotoKey, string>>) => void }) {
  const [session] = useState(() => {
    const key = 'certiprep.mobile.session';
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, id); return id;
  });
  const [hosts, setHosts] = useState<{name: string; ip: string}[]>([]);
  const [host, setHost] = useState('');
  const [url, setUrl] = useState(''); const [qr, setQr] = useState('');
  const [photos, setPhotos] = useState<Partial<Record<PhotoKey, string>>>({});
  const [step, setStep] = useState(1); const [error, setError] = useState(''); const [toast, setToast] = useState(false);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    let cancelled = false;
    if (!relayAvailable) { setError('Mobile check-in is not configured on this deployment (no relay server). Choose another method and use your webcam.'); return; }
    const useOrigin = () => { if (!cancelled) { setHosts([]); setHost(location.host); } };
    if (import.meta.env.DEV) fetch('/__lan').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(({ ip, candidates }) => {
      if (!cancelled) { setHost(ip); setHosts(candidates?.length ? candidates : [{ name: 'Local host', ip }]); }
    }).catch(useOrigin);
    else useOrigin();
    const ws = new WebSocket(relayUrl(session, 'desktop'));
    const received: Partial<Record<PhotoKey, string>> = {};
    ws.onmessage = event => {
      const message = parseRelayMessage(String(event.data));
      if (!message) return;
      if (message.type === 'photo' && message.dataUrl.length <= PHOTO_LIMIT) { received[message.slot] = message.dataUrl; setPhotos({ ...received }); }
      if (message.type === 'progress') setStep(message.step);
      if (message.type === 'done' && (retake ? [retake] : requiredPhotos(received['id-back'] ? 'national-id' : 'passport')).every(key => received[key])) done.current({ ...received });
    };
    ws.onerror = () => { if (!cancelled) setError('Relay unavailable. Keep the dev server running and reload to reconnect.'); };
    ws.onclose = () => { if (!cancelled) setError('Connection closed or session expired. Reload to reconnect.'); };
    return () => { cancelled = true; ws.close(); };
  }, [session, retake]);
  useEffect(() => {
    if (!host) return;
    let cancelled = false;
    const origin = host === location.host ? location.origin : `${location.protocol}//${host}${location.port ? ':' + location.port : ''}`;
    const link = `${origin}/m/${session}${retake ? '?retake=' + retake : ''}`;
    setUrl(link); setQr('');
    QRCode.toDataURL(link, { width: 224, margin: 2 }).then(data => { if (!cancelled) setQr(data); }).catch(() => setError('Could not generate QR code. Use the link.'));
    return () => { cancelled = true; };
  }, [host, session, retake]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(false), 5000); return () => clearTimeout(timer); }, [toast]);
  return <section className="mobile-handoff"><h2>Continue on your phone</h2><p>{hosts.length > 0 ? 'Connect both devices to the same Wi-Fi, then scan this code.' : 'Scan this code with your phone.'}</p>{hosts.length > 0 && <label>QR host<select value={host} onChange={e => setHost(e.target.value)}>{hosts.map(h => <option key={h.ip} value={h.ip}>{h.name}: {h.ip}</option>)}</select></label>}{qr && <img src={qr} width="224" height="224" alt="Scan QR code for mobile check-in" />}<a data-testid="mobile-url" href={url}>{url}</a><button className="secondary" disabled={!url} onClick={() => setToast(true)}>Text me a link</button>{toast && <p role="status">Simulated text message: {url} - no SMS was sent.</p>}{error && <p role="alert">{error}</p>}<p role="status">Waiting for photos from your phone... Mobile step {step} of 4</p><div className="photo-tray">{Object.entries(photos).map(([key, data]) => <figure key={key}><img src={data} alt={PHOTO_LABELS[key as PhotoKey]} /><figcaption>{PHOTO_LABELS[key as PhotoKey]} received &#10003;</figcaption></figure>)}</div></section>;
}
