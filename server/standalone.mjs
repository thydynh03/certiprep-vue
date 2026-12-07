// Standalone mobile check-in relay for production (e.g. Render). Mirrors server/mobile-relay.ts.
import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const RELAY_LIMIT = 3 * 1024 * 1024;
const PHOTO_SLOTS = ['headshot', 'id-front', 'id-back', 'front', 'back', 'left', 'right'];
const PORT = Number(process.env.PORT) || 8787;
const ALLOWED = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);

function parseRelayMessage(raw) {
  if (raw.length > RELAY_LIMIT) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (value.type === 'done' && Object.keys(value).length === 1) return value;
    if (value.type === 'progress' && Object.keys(value).length === 2 && Number.isInteger(value.step) && value.step >= 1 && value.step <= 4) return value;
    if (value.type === 'photo' && Object.keys(value).length === 3 && PHOTO_SLOTS.includes(value.slot) && typeof value.dataUrl === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.dataUrl)) return value;
  } catch { /* ignore */ }
  return null;
}

function originAllowed(origin) {
  if (!origin) return false;
  try {
    const { hostname } = new URL(origin);
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return true;
  } catch { return false; }
  return ALLOWED.includes(origin.replace(/\/$/, ''));
}

const sessions = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMIT });
const expire = () => {
  for (const [id, session] of sessions) if (session.expires <= Date.now()) {
    for (const peer of session.peers.keys()) peer.close(1008, 'Session expired');
    sessions.delete(id);
  }
};
setInterval(expire, 30000).unref();

const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/healthz' || path === '/') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('ok'); return; }
  res.writeHead(404); res.end();
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== '/__relay' || !originAllowed(req.headers.origin)) { socket.destroy(); return; }
  const id = url.searchParams.get('session') ?? '';
  const role = url.searchParams.get('role');
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(id) || !['desktop', 'mobile'].includes(role ?? '')) { socket.destroy(); return; }
  expire();
  if (!sessions.has(id)) {
    if (role !== 'desktop' || sessions.size >= 100) { socket.destroy(); return; }
    sessions.set(id, { expires: Date.now() + 30 * 60 * 1000, peers: new Map(), messages: new Map() });
  }
  const session = sessions.get(id);
  wss.handleUpgrade(req, socket, head, peer => {
    for (const [old, oldRole] of session.peers) if (oldRole === role) old.close(1000, 'Replaced by another connection');
    session.peers.set(peer, role);
    if (role === 'desktop') for (const message of session.messages.values()) peer.send(message);
    peer.on('error', () => {});
    peer.on('close', () => session.peers.delete(peer));
    peer.on('message', (data, binary) => {
      if (session.expires <= Date.now()) { expire(); return; }
      const message = binary ? null : parseRelayMessage(data.toString());
      if (!message || role !== 'mobile') { peer.close(1008, 'Invalid relay message'); return; }
      const serialized = JSON.stringify(message);
      session.messages.set(message.type === 'photo' ? message.slot : message.type, serialized);
      for (const [other, otherRole] of session.peers) if (otherRole === 'desktop' && other.readyState === WebSocket.OPEN) other.send(serialized);
    });
  });
});

server.listen(PORT, () => console.log(`Relay listening on :${PORT} (allowed origins: ${ALLOWED.join(', ') || 'localhost only'})`));
const shutdown = () => { for (const peer of wss.clients) peer.terminate(); server.close(() => process.exit(0)); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
