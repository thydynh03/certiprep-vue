import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { parseRelayMessage, RELAY_LIMIT } from '../src/relay-message.ts';

const PAIR_TIMEOUT = 3 * 60_000;
const STREAM_TIMEOUT = 10 * 60_000;
const DISCONNECT_GRACE = 30_000;
const FRAME_WINDOW = 60_000;
const MAX_PAIRS = 100;
const MAX_PENDING_PEERS = 32;
const MAX_BUFFERED_BYTES = 24 * 1024 * 1024;
const MAX_TRANSFER_BYTES = 3 * 1024 * 1024;
const MAX_QUEUED_BYTES = 3 * 1024 * 1024;

const newToken = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest();

function relayError(status, message) { return Object.assign(new Error(message), { status }); }

function safeTransport(origin) {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === 'https:' || (protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname));
  } catch { return false; }
}

export function createRelay({ originFor, desktopUserFor, now = Date.now }) {
  if (typeof originFor !== 'function' || typeof desktopUserFor !== 'function') throw new TypeError('Relay origin and desktop session validators are required.');
  const pairs = new Map();
  const owners = new Map();
  let bufferedBytes = 0;
  let stop = null;

  function dispose(pair, code, reason) {
    pairs.delete(pair.id);
    if (owners.get(pair.owner) === pair.id) owners.delete(pair.owner);
    for (const peer of pair.peers.values()) peer.close(code, reason);
    pair.peers.clear();
    for (const photo of pair.pending.values()) bufferedBytes -= photo.length;
    pair.pending.clear();
  }

  function expire(stamp = now()) {
    for (const pair of pairs.values()) {
      if (pair.deadline <= stamp || pair.disconnectedUntil <= stamp) dispose(pair, 1008, 'Check-in expired');
    }
  }

  function cancelForUser(userId) {
    const pair = pairs.get(owners.get(userId));
    if (!pair) return false;
    dispose(pair, 1008, 'Check-in cancelled');
    return true;
  }

  function pair(userId) {
    expire();
    cancelForUser(userId);
    if (pairs.size >= MAX_PAIRS) throw relayError(503, 'The mobile check-in service is busy. Try again shortly.');
    const sessionId = randomBytes(16).toString('hex');
    const desktopToken = newToken();
    const mobileToken = newToken();
    pairs.set(sessionId, {
      id: sessionId, owner: userId, grants: { desktop: digest(desktopToken), mobile: digest(mobileToken) },
      deadline: now() + PAIR_TIMEOUT, disconnectedUntil: Infinity, linked: false, frameWindow: now(), frames: 0,
      peers: new Map(), pending: new Map(), received: new Map(), transferred: 0, progress: 1, done: false,
    });
    owners.set(userId, sessionId);
    return { sessionId, desktopToken, mobileToken };
  }

  function cancel(userId, sessionId) {
    const item = pairs.get(sessionId);
    if (!item || item.owner !== userId) return false;
    return cancelForUser(userId);
  }

  function deliver(peer, message) {
    if (peer?.readyState !== WebSocket.OPEN) return;
    if (peer.bufferedAmount + message.length > MAX_QUEUED_BYTES) {
      peer.close(1008, 'Check-in connection is too slow');
      return;
    }
    peer.send(message);
  }

  const post = (peer, message) => deliver(peer, JSON.stringify(message));

  function acceptPhoto(item, peer, message) {
    const { slot, dataUrl } = message;
    const proof = digest(dataUrl);
    const previous = item.received.get(slot);
    if (previous?.equals(proof)) {
      if (!item.pending.has(slot)) post(peer, { type: 'ack', slot });
      return;
    }
    if (item.done || previous) { peer.close(1008, 'Photo slot already confirmed'); return; }
    const photo = JSON.stringify(message);
    if (item.transferred + photo.length > MAX_TRANSFER_BYTES || bufferedBytes + photo.length > MAX_BUFFERED_BYTES) {
      dispose(item, 1009, 'Check-in photo limit reached');
      return;
    }
    item.transferred += photo.length;
    bufferedBytes += photo.length;
    item.pending.set(slot, photo);
    item.received.set(slot, proof);
    deliver(item.peers.get('desktop'), photo);
  }

  function exchange(item, peer, role, message) {
    if (role === 'desktop' && message.type === 'ack') {
      const photo = item.pending.get(message.slot);
      if (!photo) return;
      bufferedBytes -= photo.length;
      item.pending.delete(message.slot);
      post(item.peers.get('mobile'), message);
      return;
    }
    if (role === 'desktop' && message.type === 'ackDone' && item.done && item.pending.size === 0) {
      for (const connected of item.peers.values()) post(connected, { type: 'complete' });
      dispose(item, 1000, 'Check-in delivered');
      return;
    }
    if (role === 'mobile') {
      if (message.type === 'photo') { acceptPhoto(item, peer, message); return; }
      if (message.type === 'progress' && !item.done) {
        item.progress = message.step;
        post(item.peers.get('desktop'), message);
        return;
      }
      if (message.type === 'done' && item.received.size > 0) {
        item.done = true;
        post(item.peers.get('desktop'), message);
        return;
      }
    }
    peer.close(1008, 'Invalid check-in message');
  }

  async function authenticate(req, peer, message) {
    if (message?.type !== 'authenticate') return null;
    const { sessionId, role, token } = message;
    const item = pairs.get(sessionId);
    if (!item || !timingSafeEqual(item.grants[role], digest(token)) || item.peers.has(role)) return null;
    if (role === 'desktop' && await desktopUserFor(req) !== item.owner) return null;
    expire();
    if (peer.readyState !== WebSocket.OPEN || pairs.get(sessionId) !== item || item.peers.has(role) || !timingSafeEqual(item.grants[role], digest(token))) return null;
    if (role === 'mobile' && !item.peers.has('desktop') && !item.linked) return null;
    const next = newToken();
    item.grants[role] = digest(next);
    item.peers.set(role, peer);
    if (item.peers.size === 2) {
      if (!item.linked) item.deadline = now() + STREAM_TIMEOUT;
      item.linked = true;
      item.disconnectedUntil = Infinity;
    }
    post(peer, { type: 'ready', token: next });
    if (role === 'desktop') {
      for (const photo of item.pending.values()) deliver(peer, photo);
      post(peer, { type: 'progress', step: item.progress });
      if (item.done) post(peer, { type: 'done' });
    }
    return item;
  }

  function attach(server) {
    if (stop) throw new Error('Relay is already attached.');
    const wss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMIT, perMessageDeflate: false });
    const heartbeat = new Map();
    let pendingPeers = 0;
    const sweep = setInterval(() => {
      expire();
      for (const [peer, responsive] of heartbeat) {
        if (!responsive) peer.terminate();
        else if (peer.readyState === WebSocket.OPEN) { heartbeat.set(peer, false); peer.ping(); }
      }
    }, 5000);
    sweep.unref();

    function onUpgrade(req, socket, head) {
      let path;
      try { path = new URL(req.url ?? '/', 'http://localhost'); } catch { socket.destroy(); return; }
      if (path.pathname !== '/__relay') return;
      if (path.search || !safeTransport(req.headers.origin) || req.headers.origin !== originFor(req) ||
        pendingPeers >= MAX_PENDING_PEERS || wss.clients.size >= MAX_PAIRS * 2 + MAX_PENDING_PEERS) { socket.destroy(); return; }
      // Track pending peers only after ws validates the standard upgrade.
      wss.handleUpgrade(req, socket, head, peer => {
        pendingPeers += 1;
        let role;
        let item;
        let authenticating = false;
        heartbeat.set(peer, true);
        const authenticationTimeout = setTimeout(() => peer.close(1008, 'Check-in authentication timed out'), 4000);
        authenticationTimeout.unref();
        peer.on('pong', () => heartbeat.set(peer, true));
        peer.on('error', () => { /* Closed sockets are removed by the close event. */ });
        peer.on('close', () => {
          heartbeat.delete(peer);
          clearTimeout(authenticationTimeout);
          if (!item) pendingPeers -= 1;
          else if (item.peers.get(role) === peer) {
            item.peers.delete(role);
            item.disconnectedUntil = Math.min(item.disconnectedUntil, now() + DISCONNECT_GRACE);
          }
        });
        peer.on('message', async (data, binary) => {
          const stamp = now();
          expire(stamp);
          const message = binary ? null : parseRelayMessage(data.toString());
          if (!item) {
            if (authenticating) { peer.close(1008, 'Invalid check-in message'); return; }
            authenticating = true;
            try { item = await authenticate(req, peer, message); }
            catch { peer.close(1011, 'Check-in unavailable'); return; }
            if (!item) { peer.close(1008, 'Check-in unavailable'); return; }
            role = message.role;
            pendingPeers -= 1;
            clearTimeout(authenticationTimeout);
            return;
          }
          if (!pairs.has(item.id)) return;
          if (stamp - item.frameWindow >= FRAME_WINDOW) { item.frameWindow = stamp; item.frames = 0; }
          if (!message || ++item.frames > 150) { peer.close(1008, 'Invalid or excessive check-in messages'); return; }
          exchange(item, peer, role, message);
        });
      });
    }

    server.on('upgrade', onUpgrade);
    const detach = () => {
      if (stop !== detach) return;
      stop = null;
      clearInterval(sweep);
      server.off('upgrade', onUpgrade);
      for (const item of pairs.values()) dispose(item, 1001, 'Check-in service stopping');
      for (const peer of wss.clients) peer.terminate();
      wss.close();
    };
    stop = detach;
    return detach;
  }

  function close() {
    stop?.();
    for (const item of pairs.values()) dispose(item, 1001, 'Check-in service stopping');
  }

  return { pair, cancel, cancelForUser, attach, close };
}
