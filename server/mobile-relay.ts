import type { Plugin } from 'vite';
import { networkInterfaces } from 'node:os';
import { pickLan } from './lan';
import { WebSocketServer, WebSocket } from 'ws';
import { parseRelayMessage, RELAY_LIMIT } from '../src/relay-message';
export function mobileRelay(): Plugin {
  return { name: 'mobile-checkin-relay', configureServer(server) {
    const sessions = new Map<string, { expires: number; peers: Map<WebSocket, string>; messages: Map<string, string> }>();
    const wss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMIT });
    const expire = () => {
      for (const [id, session] of sessions) if (session.expires <= Date.now()) {
        for (const peer of session.peers.keys()) peer.close(1008, 'Session expired');
        sessions.delete(id);
      }
    };
    const timer = setInterval(expire, 30000); timer.unref();
    server.middlewares.use((req, res, next) => {
      if (req.url?.split('?')[0] !== '/__lan') return next();
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
      const addresses = pickLan(networkInterfaces());
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(addresses));
    });
    server.httpServer?.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname !== '/__relay') return;
      const id = url.searchParams.get('session') ?? '';
      const role = url.searchParams.get('role');
      if (!/^[a-zA-Z0-9-]{16,80}$/.test(id) || !['desktop', 'mobile'].includes(role ?? '')) { socket.destroy(); return; }
      expire();
      if (!sessions.has(id)) {
        if (role !== 'desktop' || sessions.size >= 100) { socket.destroy(); return; }
        sessions.set(id, { expires: Date.now() + 30 * 60 * 1000, peers: new Map(), messages: new Map() });
      }
      const session = sessions.get(id)!;
      wss.handleUpgrade(req, socket, head, peer => {
        for (const [old, oldRole] of session.peers) if (oldRole === role) old.close(1000, 'Replaced by another connection');
        session.peers.set(peer, role!);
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
    server.httpServer?.once('close', () => { clearInterval(timer); for (const peer of wss.clients) peer.terminate(); wss.close(); sessions.clear(); });
  } };
}
