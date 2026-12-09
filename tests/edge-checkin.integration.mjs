import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createLocalMiniflare } from '../scripts/miniflare-local.mjs';
import { WebSocket } from 'ws';

let runtime;
let origin;

before(async () => {
  const output = await build({
    stdin: {
      contents: `
        import { CheckIn, handleCheckIn } from './edge/checkin.mjs';
        export { CheckIn };
        export default { fetch(request, env) {
          const id = request.headers.get('x-fixture-user');
          return handleCheckIn(request, env, id ? { id } : null);
        } };
      `,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, write: false, platform: 'node', format: 'esm', external: ['cloudflare:workers'],
  });
  runtime = createLocalMiniflare({
    modules: true, script: output.outputFiles[0].text,
    host: '127.0.0.1', port: 0, compatibilityDate: '2026-08-06', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { CHECK_IN: { className: 'CheckIn', useSQLite: true } },
  });
  origin = (await runtime.ready).origin;
});

after(async () => runtime?.dispose());

async function post(path, user, payload = {}) {
  return fetch(origin + '/api/relay/' + path, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(user && { 'X-Fixture-User': user }) },
    body: JSON.stringify(payload),
  });
}

async function pair(user) {
  const response = await post('pair', user);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const grant = await response.json();
  assert.match(grant.relayKey, /^[a-f0-9]{64}$/);
  return grant;
}

function socket(grant, user, requestOrigin = origin) {
  const url = origin.replace('http:', 'ws:') + '/__relay?route=' + grant.relayKey;
  const peer = new WebSocket(url, { origin: requestOrigin, headers: user ? { 'X-Fixture-User': user } : undefined });
  const messages = [];
  peer.on('error', () => {});
  peer.on('message', data => messages.push(JSON.parse(data)));
  return {
    opened: once(peer, 'open'), closed: new Promise(resolve => peer.once('close', resolve)), messages,
    send: value => peer.send(JSON.stringify(value)),
    close: () => peer.close(),
    async find(type) {
      const timeout = AbortSignal.timeout(3000);
      while (!messages.some(message => message.type === type)) await once(peer, 'message', { signal: timeout });
      return messages.find(message => message.type === type);
    },
  };
}

async function join(grant, role, user, token = grant[role + 'Token']) {
  const peer = socket(grant, user);
  await peer.opened;
  peer.send({ type: 'authenticate', sessionId: grant.sessionId, role, token });
  return peer;
}

test('Edge check-in enforces origin, owner, order, and one-time grants before delivering photos', { timeout: 12000 }, async () => {
  assert.equal((await post('pair')).status, 401);
  const grant = await pair('candidate-owner');
  const foreign = socket(grant, null, 'https://foreign.example.test');
  await assert.rejects(foreign.opened, /403/);

  const mobileFirst = await join(grant, 'mobile');
  assert.equal(await mobileFirst.closed, 1008);
  const wrongOwner = await join(grant, 'desktop', 'other-candidate');
  assert.equal(await wrongOwner.closed, 1008);
  const desktop = await join(grant, 'desktop', 'candidate-owner');
  const renewed = await desktop.find('ready');
  const mobile = await join(grant, 'mobile');
  await mobile.find('ready');
  assert.equal((await post('cancel', 'other-candidate', { sessionId: grant.sessionId })).status, 404);

  const photo = { type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,YWJj' };
  mobile.send(photo);
  assert.deepEqual(await desktop.find('photo'), photo);
  desktop.send({ type: 'ack', slot: 'headshot' });
  await mobile.find('ack');
  assert.ok(!mobile.messages.some(message => message.type === 'photo'));
  desktop.close();
  await desktop.closed;

  const replay = await join(grant, 'desktop', 'candidate-owner');
  assert.equal(await replay.closed, 1008);
  const resumed = await join(grant, 'desktop', 'candidate-owner', renewed.token);
  await resumed.find('progress');
  assert.ok(!resumed.messages.some(message => message.type === 'photo'));
  mobile.send({ type: 'done' });
  await resumed.find('done');
  resumed.send({ type: 'ackDone' });
  await Promise.all([resumed.find('complete'), mobile.find('complete')]);
  assert.deepEqual(await Promise.all([resumed.closed, mobile.closed]), [1000, 1000]);
  await assert.rejects(socket(grant).opened, /404/);
});

test('Edge check-in replaces older pairs without letting an old cancel close a new pair', { timeout: 10000 }, async () => {
  const previous = await pair('candidate-replacement');
  const peer = await join(previous, 'desktop', 'candidate-replacement');
  await peer.find('ready');
  const current = await pair('candidate-replacement');
  assert.notEqual(current.sessionId, previous.sessionId);
  assert.equal(await peer.closed, 1008);
  assert.equal((await post('cancel', 'candidate-replacement', { sessionId: previous.sessionId })).status, 404);
  const currentPeer = await join(current, 'desktop', 'candidate-replacement');
  await currentPeer.find('ready');
  assert.equal((await post('cancel', 'candidate-replacement', { sessionId: current.sessionId })).status, 204);
  assert.equal(await currentPeer.closed, 1008);
});
