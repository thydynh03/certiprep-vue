import { useEffect, useRef, useState } from 'react';
import { cannedReply } from './scenarios';
import './proctor.css';
export default function ChatPanel({ incoming, role = 'Greeter' }: { incoming: string; role?: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<{text: string; sender: string; time: number}[]>([]);
  const [draft, setDraft] = useState(''); const [typing, setTyping] = useState(false); const [unread, setUnread] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]); const visible = useRef(open); visible.current = open;
  const log = useRef<HTMLDivElement>(null);
  function receive(text: string) { setMessages(m => [...m, { text, sender: role, time: Date.now() }]); if (!visible.current) setUnread(n => n + 1); }
  useEffect(() => { if (incoming) receive(incoming); }, [incoming]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [messages, open]);
  return <aside className="proctor-chat" aria-label={`${role} chat`}><button className="chat-toggle" aria-expanded={open} onClick={() => { setOpen(!open); setUnread(0); }}>{role} chat {unread > 0 && <span className="unread">{unread} unread</span>} {open ? '−' : '+'}</button>{open && <><div ref={log} className="chat-log" role="log" aria-live="polite">{messages.map((m, i) => <p key={i}><strong>{m.sender}</strong> <time dateTime={new Date(m.time).toISOString()}>{new Date(m.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time><br />{m.text}</p>)}{typing && <p>{role} is typing…</p>}</div><form onSubmit={e => { e.preventDefault(); if (!draft.trim() || typing) return; const reply = cannedReply(draft); setMessages(m => [...m, { text: draft.trim(), sender: 'You', time: Date.now() }]); setDraft(''); setTyping(true); timers.current.push(setTimeout(() => { receive(reply); setTyping(false); }, 900)); }}><input aria-label="Chat message" maxLength={500} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Type a message" /><button disabled={!draft.trim() || typing}>Send</button></form></>}</aside>;
}
