import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createRelay } from '../server/relay.mjs';

async function fixture(run) {
  let stamp = Date.now();
  let origin;
  const relay = createRelay({ originFor: () => origin, desktopUserFor: req => req.headers['x-fixture-user'], now: () => stamp });
  const server = createServer();
  const stop = relay.attach(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  const path = origin.replace('http', 'ws') + '/__relay';
  try { await run({ relay, path, origin, advance: ms => { stamp += ms; } }); }
  finally { stop(); await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

function socket(url, origin, user) {
  const peer = new WebSocket(url, { origin, headers: user ? { 'x-fixture-user': user } : undefined });
  const messages = [];
  peer.on('error', () => {});
  peer.on('message', data => messages.push(JSON.parse(data)));
  const closed = new Promise(resolve => peer.once('close', resolve));
  return {
    opened: once(peer, 'open'), closed, messages,
    post: value => peer.send(JSON.stringify(value)),
    close: () => peer.close(),
    async find(type, matches = () => true) {
      const isMatch = message => message.type === type && matches(message);
      const timeout = AbortSignal.timeout(3000);
      while (!messages.some(isMatch)) await once(peer, 'message', { signal: timeout });
      return messages.find(isMatch);
    },
  };
}

async function join(path, origin, grant, role, user) {
  const peer = socket(path, origin, user);
  await peer.opened;
  peer.post({ type: 'authenticate', sessionId: grant.sessionId, role, token: role === 'desktop' ? grant.desktopToken : grant.mobileToken });
  return peer;
}

test('relay requires exact origin and an authenticated desktop owner with its dedicated grant', async () => {
  await fixture(async ({ relay, path, origin }) => {
    const grant = relay.pair('candidate-a');
    const foreign = socket(path, 'https://foreign.example.test');
    await assert.rejects(foreign.opened);
    const query = socket(`${path}?session=${grant.sessionId}`, origin);
    await assert.rejects(query.opened);
    const wrongOwner = await join(path, origin, grant, 'desktop', 'candidate-b');
    assert.equal(await wrongOwner.closed, 1008);
    const wrongRole = await join(path, origin, { ...grant, desktopToken: grant.mobileToken }, 'desktop', 'candidate-a');
    assert.equal(await wrongRole.closed, 1008);
    const desktop = await join(path, origin, grant, 'desktop', 'candidate-a');
    assert.match((await desktop.find('ready')).token, /^[\w-]{43}$/);
    const mobile = await join(path, origin, grant, 'mobile');
    const renewed = await mobile.find('ready');
    const concurrent = await join(path, origin, { ...grant, mobileToken: renewed.token }, 'mobile');
    assert.equal(await concurrent.closed, 1008);
    mobile.post({ type: 'progress', step: 2 });
    await desktop.find('progress', message => message.step === 2);
    assert.equal(relay.cancel('candidate-b', grant.sessionId), false);
    assert.equal(relay.cancelForUser('candidate-a'), true);
    assert.equal(await desktop.closed, 1008);
    assert.equal(await mobile.closed, 1008);
  });
});

test('relay forwards only to the desktop, frees acknowledged photos and invalidates completed grants', async () => {
  await fixture(async ({ relay, path, origin }) => {
    const grant = relay.pair('candidate-a');
    const desktop = await join(path, origin, grant, 'desktop', 'candidate-a');
    const desktopReady = await desktop.find('ready');
    const mobile = await join(path, origin, grant, 'mobile');
    const mobileReady = await mobile.find('ready');
    const photo = { type: 'photo', slot: 'headshot', dataUrl: 'data:image/jpeg;base64,YWJj' };
    mobile.post(photo);
    assert.deepEqual(await desktop.find('photo'), photo);
    assert.doesNotMatch(JSON.stringify(mobile.messages), /data:image/);
    desktop.post({ type: 'ack', slot: 'headshot' });
    assert.deepEqual(await mobile.find('ack'), { type: 'ack', slot: 'headshot' });
    desktop.close();
    await desktop.closed;
    const replacement = await join(path, origin, { ...grant, desktopToken: desktopReady.token }, 'desktop', 'candidate-a');
    await replacement.find('progress');
    assert.doesNotMatch(JSON.stringify(replacement.messages), /data:image/);
    mobile.post({ type: 'done' });
    await replacement.find('done');
    replacement.post({ type: 'ackDone' });
    await mobile.find('complete');
    await replacement.find('complete');
    assert.equal(await mobile.closed, 1000);
    assert.equal(await replacement.closed, 1000);
    const stale = await join(path, origin, { ...grant, mobileToken: mobileReady.token }, 'mobile');
    assert.equal(await stale.closed, 1008);
  });
});

test('relay replaces previous owner grants and expires unpaired and disconnected sessions', { timeout: 5000 }, async () => {
  await fixture(async ({ relay, path, origin, advance }) => {
    const old = relay.pair('candidate-a');
    const grant = relay.pair('candidate-a');
    const overwritten = await join(path, origin, old, 'desktop', 'candidate-a');
    assert.equal(await overwritten.closed, 1008);
    const desktop = await join(path, origin, grant, 'desktop', 'candidate-a');
    await desktop.find('ready');
    const mobile = await join(path, origin, grant, 'mobile');
    const mobileReady = await mobile.find('ready');
    mobile.close();
    await mobile.closed;
    // Let the server process its side of the close before advancing its clock.
    await pause(50);
    advance(30_001);
    const expired = await join(path, origin, { ...grant, mobileToken: mobileReady.token }, 'mobile');
    assert.equal(await expired.closed, 1008);
    assert.equal(await desktop.closed, 1008);
    const unpaired = relay.pair('candidate-b');
    advance(180_001);
    const stale = await join(path, origin, unpaired, 'desktop', 'candidate-b');
    assert.equal(await stale.closed, 1008);
  });
});
