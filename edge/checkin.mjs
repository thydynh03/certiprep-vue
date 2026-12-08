import { DurableObject } from 'cloudflare:workers';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { isRelayKey, parseRelayMessage } from '../src/relay-message.ts';

const PAIR_TIMEOUT = 3 * 60_000;
const STREAM_TIMEOUT = 10 * 60_000;
const DISCONNECT_GRACE = 30_000;
const PROOF_TIMEOUT = 4_000;
const FRAME_WINDOW = 60_000;
const MAX_TRANSFER_BYTES = 3 * 1024 * 1024;
const PAIR_KEY = 'unopened';
const WS_OPEN = 1;

const newToken = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest();
const isSessionId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const json = (payload, status) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, error) => json({ error }, status);
const ownerId = (env, userId) => env.CHECK_IN.idFromName(userId);

function validOrigin(request, url) {
  if (request.headers.get('Origin') !== url.origin) return false;
  return url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
}

async function parseBody(request) {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return { error: fail(415, 'Use application/json.') };
  if (Number(request.headers.get('Content-Length')) > 512) return { error: fail(413, 'Request body is too large.') };
  try {
    let total = 0;
    let text = '';
    const decoder = new TextDecoder();
    for await (const chunk of request.body) {
      total += chunk.byteLength;
      if (total > 512) return { error: fail(413, 'Request body is too large.') };
      text += decoder.decode(chunk, { stream: true });
    }
    const value = JSON.parse(text + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError();
    return { value };
  } catch { return { error: fail(400, 'Invalid JSON object.') }; }
}

export async function cancelCheckInForUser(env, userId) {
  return env.CHECK_IN.get(ownerId(env, userId)).fetch('https://check-in/cancel', { method: 'POST' });
}

export async function handleCheckIn(request, env, user) {
  const url = new URL(request.url);
  if (!validOrigin(request, url)) return fail(403, 'Request origin is not allowed.');
  if (url.pathname === '/__relay') {
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return fail(426, 'Use a WebSocket connection.');
    }
    const route = url.searchParams.get('route');
    if (!isRelayKey(route) || url.searchParams.size !== 1) return fail(404, 'Pairing was not found.');
    let id;
    try { id = env.CHECK_IN.idFromString(route); }
    catch { return fail(404, 'Pairing was not found.'); }
    const owner = user && ownerId(env, user.id).toString() === route;
    return env.CHECK_IN.get(id).fetch('https://check-in/upgrade', {
      headers: { Upgrade: 'websocket', 'X-Check-In-Owner': owner ? '1' : '0' },
    });
  }
  if (request.method !== 'POST' || !['/api/relay/pair', '/api/relay/cancel'].includes(url.pathname)) {
    return fail(404, 'Endpoint not found.');
  }
  if (!user) return fail(401, 'Sign in to continue.');
  const { value, error } = await parseBody(request);
  if (error) return error;
  const id = ownerId(env, user.id);
  const stub = env.CHECK_IN.get(id);
  if (url.pathname === '/api/relay/pair') return stub.fetch('https://check-in/pair', { method: 'POST' });
  if (!isSessionId(value.sessionId)) return fail(404, 'Pairing was not found.');
  return stub.fetch(`https://check-in/cancel/${value.sessionId}`, { method: 'POST' });
}

function makePair({ id, grants, deadline }) {
  return {
    id, grants, deadline, disconnectedUntil: Infinity, linked: false,
    frameStarted: Date.now(), frames: 0, transferred: 0, progress: 1, done: false,
    peers: new Map(), pending: new Map(), received: new Map(),
  };
}

function deliver(peer, frame) {
  if (peer?.readyState !== WS_OPEN) return;
  if ((peer.bufferedAmount ?? 0) + frame.length > MAX_TRANSFER_BYTES) {
    peer.close(1008, 'Check-in connection is too slow');
    return;
  }
  peer.send(frame);
}

const post = (peer, event) => deliver(peer, JSON.stringify(event));

export class CheckIn extends DurableObject {
  #pair = null;
  #sockets = new Map();

  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get(PAIR_KEY);
      if (stored?.deadline > Date.now()) this.#pair = makePair(stored);
    });
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method === 'POST' && path === '/pair') return this.#start();
    if (request.method === 'POST' && path === '/cancel') {
      await this.#dispose(1008, 'Check-in cancelled');
      return new Response(null, { status: 204 });
    }
    if (request.method === 'POST' && path.startsWith('/cancel/')) {
      if (this.#active()?.id !== path.slice('/cancel/'.length)) return fail(404, 'Pairing was not found.');
      await this.#dispose(1008, 'Check-in cancelled');
      return new Response(null, { status: 204 });
    }
    if (path === '/upgrade' && request.headers.get('Upgrade') === 'websocket') {
      return this.#upgrade(request.headers.get('X-Check-In-Owner') === '1');
    }
    return fail(404, 'Endpoint not found.');
  }

  async alarm() {
    const active = this.#pair;
    if (!active || Math.min(active.deadline, active.disconnectedUntil) <= Date.now()) {
      await this.#dispose(1008, 'Check-in expired');
    } else {
      await this.#schedule(active);
    }
  }

  #schedule(item) { return this.ctx.storage.setAlarm(Math.min(item.deadline, item.disconnectedUntil)); }

  #clearSockets(code, reason) {
    for (const socket of this.#sockets.keys()) socket.close(code, reason);
    this.#sockets.clear();
  }

  async #dispose(code, reason) {
    this.#pair = null;
    this.#clearSockets(code, reason);
    await Promise.all([this.ctx.storage.delete(PAIR_KEY), this.ctx.storage.deleteAlarm()]);
  }

  #active() {
    const item = this.#pair;
    if (item && Math.min(item.deadline, item.disconnectedUntil) <= Date.now()) {
      this.ctx.waitUntil(this.#dispose(1008, 'Check-in expired'));
      return null;
    }
    return item;
  }

  async #start() {
    this.#clearSockets(1008, 'Check-in replaced');
    const sessionId = randomBytes(16).toString('hex');
    const desktopToken = newToken();
    const mobileToken = newToken();
    const record = {
      id: sessionId, deadline: Date.now() + PAIR_TIMEOUT,
      grants: { desktop: digest(desktopToken), mobile: digest(mobileToken) },
    };
    const item = makePair(record);
    this.#pair = item;
    // Persist only the unopened grant digests. Live sockets and photo data stay in memory.
    await Promise.all([this.ctx.storage.put(PAIR_KEY, record), this.#schedule(item)]);
    return json({ sessionId, desktopToken, mobileToken, relayKey: this.ctx.id.toString() }, 201);
  }

  #upgrade(owner) {
    if (!this.#active()) return fail(404, 'Pairing was not found.');
    if (this.#sockets.size >= 6) return fail(503, 'Check-in is busy. Try again shortly.');
    const { 0: client, 1: peer } = new WebSocketPair();
    // Keep the object active while sockets carry photo data awaiting acknowledgement.
    peer.accept();
    const metadata = { owner, role: null };
    this.#sockets.set(peer, metadata);
    peer.addEventListener('message', event => this.#receive(peer, metadata, event.data));
    peer.addEventListener('close', () => this.#disconnect(peer, metadata));
    peer.addEventListener('error', () => this.#disconnect(peer, metadata));
    this.ctx.waitUntil(new Promise(resolve => {
      const timeout = setTimeout(() => {
        if (!metadata.role && this.#sockets.has(peer)) peer.close(1008, 'Check-in authentication timed out');
        resolve();
      }, PROOF_TIMEOUT);
      metadata.endProof = () => { clearTimeout(timeout); resolve(); };
    }));
    return new Response(null, { status: 101, webSocket: client });
  }

  #disconnect(peer, { role, endProof }) {
    endProof();
    this.#sockets.delete(peer);
    const item = this.#pair;
    if (!role || item?.peers.get(role) !== peer) return;
    item.peers.delete(role);
    item.disconnectedUntil = Math.min(item.disconnectedUntil, Date.now() + DISCONNECT_GRACE);
    this.ctx.waitUntil(this.#schedule(item));
  }

  #receive(peer, metadata, raw) {
    const item = this.#active();
    if (!item || !this.#sockets.has(peer)) return;
    const message = typeof raw === 'string' ? parseRelayMessage(raw) : null;
    if (!metadata.role) {
      if (!this.#authenticate(item, peer, metadata, message)) peer.close(1008, 'Check-in unavailable');
      return;
    }
    const now = Date.now();
    if (now - item.frameStarted >= FRAME_WINDOW) { item.frameStarted = now; item.frames = 0; }
    if (!message || ++item.frames > 150) { peer.close(1008, 'Invalid or excessive check-in messages'); return; }
    this.#exchange(item, peer, metadata.role, message);
  }

  #authenticate(item, peer, metadata, message) {
    if (message?.type !== 'authenticate' || message.sessionId !== item.id) return false;
    const { role, token } = message;
    if (item.peers.has(role) || !timingSafeEqual(item.grants[role], digest(token))) return false;
    if (role === 'desktop' ? !metadata.owner : !item.peers.has('desktop') && !item.linked) return false;
    const next = newToken();
    item.grants[role] = digest(next);
    item.peers.set(role, peer);
    metadata.role = role;
    metadata.endProof();
    this.ctx.waitUntil(this.ctx.storage.delete(PAIR_KEY));
    if (item.peers.size === 2) {
      if (!item.linked) item.deadline = Date.now() + STREAM_TIMEOUT;
      item.linked = true;
      item.disconnectedUntil = Infinity;
      this.ctx.waitUntil(this.#schedule(item));
    }
    post(peer, { type: 'ready', token: next });
    if (role === 'desktop') {
      for (const frame of item.pending.values()) deliver(peer, frame);
      post(peer, { type: 'progress', step: item.progress });
      if (item.done) post(peer, { type: 'done' });
    }
    return true;
  }

  #exchange(item, peer, role, message) {
    if (role === 'desktop' && message.type === 'ack') {
      if (item.pending.delete(message.slot)) post(item.peers.get('mobile'), message);
      return;
    }
    if (role === 'desktop' && message.type === 'ackDone' && item.done && item.pending.size === 0) {
      for (const socket of item.peers.values()) post(socket, { type: 'complete' });
      this.ctx.waitUntil(this.#dispose(1000, 'Check-in delivered'));
      return;
    }
    if (role === 'mobile') {
      if (message.type === 'photo') { this.#photo(item, peer, message); return; }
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

  #photo(item, peer, message) {
    const previous = item.received.get(message.slot);
    const proof = digest(message.dataUrl);
    if (previous && timingSafeEqual(previous, proof)) {
      if (!item.pending.has(message.slot)) post(peer, { type: 'ack', slot: message.slot });
      return;
    }
    if (item.done || previous) { peer.close(1008, 'Photo slot already confirmed'); return; }
    const frame = JSON.stringify(message);
    if (item.transferred + frame.length > MAX_TRANSFER_BYTES) {
      this.ctx.waitUntil(this.#dispose(1009, 'Check-in photo limit reached'));
      return;
    }
    item.transferred += frame.length;
    item.pending.set(message.slot, frame);
    item.received.set(message.slot, proof);
    deliver(item.peers.get('desktop'), frame);
  }
}
