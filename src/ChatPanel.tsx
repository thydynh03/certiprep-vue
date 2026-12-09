import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import { cannedReply } from './scenarios';
import './proctor.css';
import type { PointerEvent } from 'react';

type Position = { left: number; top: number };

function CameraPreview({ capture, stream }: { capture: boolean; stream?: MediaStream | null }) {
  const { t } = useI18n();
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [denied, setDenied] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const preview = capture ? local : stream;
  useEffect(() => {
    if (!capture) return;
    let cancelled = false;
    let opened: MediaStream | undefined;
    async function start() {
      try {
        opened = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (cancelled) opened.getTracks().forEach(track => track.stop());
        else setLocal(opened);
      } catch {
        if (!cancelled) setDenied(true);
      }
    }
    void start();
    return () => {
      cancelled = true;
      opened?.getTracks().forEach(track => track.stop());
    };
  }, [capture]);
  useEffect(() => {
    const element = video.current;
    if (!element || !preview) return;
    element.srcObject = preview;
    return () => { element.srcObject = null; };
  }, [preview]);
  return <div className="chat-camera">
    {preview ? <><video ref={video} autoPlay muted playsInline aria-label={t('chat.cameraPreview')} /><span>{t('chat.cameraPreview')}</span></>
      : <span>{capture && !denied ? t('chat.cameraStarting') : t('chat.cameraUnavailable')}</span>}
  </div>;
}

function fit(panel: HTMLElement, left: number, top: number): Position {
  return {
    left: Math.round(Math.max(0, Math.min(left, innerWidth - panel.offsetWidth))),
    top: Math.round(Math.max(0, Math.min(top, innerHeight - panel.offsetHeight))),
  };
}

const arrowOffsets: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };

export default function ChatPanel({ incoming, role = 'Greeter', camera, cameraStream }: {
  incoming: string;
  role?: 'Greeter' | 'Proctor';
  camera?: 'local' | 'monitor';
  cameraStream?: MediaStream | null;
}) {
  const { t } = useI18n();
  const roleLabel = t(role === 'Greeter' ? 'chat.defaultRole' : 'chat.proctorRole');
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<{text: string; sender: string; time: number}[]>([]);
  const [draft, setDraft] = useState(''); const [typing, setTyping] = useState(false); const [unread, setUnread] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]); const visible = useRef(open); visible.current = open;
  const log = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<Position | null>(null);
  const [position, setPosition] = useState<Position>();
  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !panel.current) return;
    const { left, top } = panel.current.getBoundingClientRect();
    drag.current = { left: event.clientX - left, top: event.clientY - top };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    function resize() {
      setPosition(current => {
        if (!current || !element) return current;
        const next = fit(element, current.left, current.top);
        return current.left === next.left && current.top === next.top ? current : next;
      });
    }
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, []);
  function receive(text: string) { setMessages(m => [...m, { text, sender: roleLabel, time: Date.now() }]); if (!visible.current) setUnread(n => n + 1); }
  useEffect(() => { if (incoming) receive(incoming); }, [incoming]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [messages, open]);
  return <aside ref={panel} className="proctor-chat" data-floating={Boolean(position)} data-open={open} style={position && { ...position, right: 'auto', bottom: 'auto' }} aria-label={t('chat.ariaLabel', { role: roleLabel })}>
    <div className="chat-header">
      <button className="chat-toggle" aria-expanded={open} onClick={() => { setOpen(!open); if (open) setPosition(undefined); setUnread(0); }}>{t('chat.ariaLabel', { role: roleLabel })} {unread > 0 && <span className="unread">{t('chat.unread', { count: unread })}</span>} {open ? '−' : '+'}</button>
      <button type="button" className="chat-move" aria-label={t('chat.move')} title={t('chat.move')}
        onPointerDown={startDrag}
        onPointerMove={event => {
          if (drag.current && panel.current) setPosition(fit(panel.current, event.clientX - drag.current.left, event.clientY - drag.current.top));
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          const offset = arrowOffsets[event.key];
          if (!offset || !panel.current) return;
          event.preventDefault();
          const { left, top } = panel.current.getBoundingClientRect();
          setPosition(fit(panel.current, left + offset[0], top + offset[1]));
        }}>⠿</button>
    </div>
    {camera && <CameraPreview key={camera} capture={camera === 'local'} stream={cameraStream} />}
    {open && <><div ref={log} className="chat-log" role="log" aria-live="polite">{messages.map((m, i) => <p key={i}><strong>{m.sender}</strong> <time dateTime={new Date(m.time).toISOString()}>{new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time><br />{m.text}</p>)}{typing && <p>{t('chat.typing', { role: roleLabel })}</p>}</div><form onSubmit={e => { e.preventDefault(); if (!draft.trim() || typing) return; const reply = cannedReply(draft); setMessages(m => [...m, { text: draft.trim(), sender: t('chat.you'), time: Date.now() }]); setDraft(''); setTyping(true); timers.current.push(setTimeout(() => { receive(reply); setTyping(false); }, 900)); }}><input aria-label={t('chat.inputAria')} maxLength={500} value={draft} onChange={e => setDraft(e.target.value)} placeholder={t('chat.placeholder')} /><button disabled={!draft.trim() || typing}>{t('chat.send')}</button></form></>}
  </aside>;
}
