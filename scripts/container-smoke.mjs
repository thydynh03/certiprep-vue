import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

const image = process.argv[2] ?? 'certiprep:local';
const id = `certiprep-smoke-${randomUUID()}`;
const volume = `${id}-data`;
const publicOrigin = 'http://127.0.0.1:8787';
const ownedContainers = new Set();

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 45_000 }).trim();
}

function publishedUrl(container) { return `http://${docker('port', container, '8787/tcp')}`; }

function start(container) {
  ownedContainers.add(container);
  docker('run', '--detach', '--name', container, '--init', '--read-only', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true', '--tmpfs', '/tmp:rw,nosuid,noexec,size=16m',
    '--publish', '127.0.0.1::8787', '--env', `CERTIPREP_ORIGIN=${publicOrigin}`,
    '--mount', `type=volume,source=${volume},target=/app/data`, image);
  return publishedUrl(container);
}

async function waitForHealth(url, container) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const result = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(1000) });
      if (result.ok && (await result.json()).status === 'ok') return;
    } catch { /* The listener might still be starting. */ }
    await setTimeout(250);
  }
  throw new Error(`Container did not become ready.\n${docker('logs', container)}`);
}

function request(url, path, { body, cookie } = {}) {
  return fetch(`${url}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body && { 'Content-Type': 'application/json', Origin: publicOrigin }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
}

function remove(container) {
  docker('rm', '-f', container);
  ownedContainers.delete(container);
}

docker('volume', 'create', '--label', `certiprep.smoke=${id}`, volume);
try {
  const original = `${id}-original`;
  const url = start(original);
  await waitForHealth(url, original);
  const uid = docker('exec', original, 'node', '-p', 'process.getuid()');
  assert.match(uid, /^\d+$/);
  assert.notEqual(uid, '0');
  const page = await request(url, '/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="root">/);

  const email = `${id}@example.test`;
  const register = await request(url, '/api/auth/register', {
    body: { email, password: randomUUID(), displayName: 'Container Smoke Candidate' },
  });
  assert.equal(register.status, 201);
  const cookie = register.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'Registration should create a session cookie');
  const created = await request(url, '/api/attempts', {
    cookie, body: { examId: 'clf-c02', delivery: 'center', agreement: true, strict: false },
  });
  assert.equal(created.status, 201);
  const { id: attemptId } = await created.json();
  assert.ok(attemptId);

  docker('restart', '--time', '5', original);
  const restartedUrl = publishedUrl(original);
  await waitForHealth(restartedUrl, original);
  const resumed = await request(restartedUrl, '/api/attempts/active', { cookie });
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).attempt.id, attemptId);

  remove(original);
  const replacement = `${id}-replacement`;
  const replacementUrl = start(replacement);
  await waitForHealth(replacementUrl, replacement);
  const session = await request(replacementUrl, '/api/auth/session', { cookie });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.email, email);
  const persisted = await request(replacementUrl, `/api/attempts/${attemptId}`, { cookie });
  assert.equal(persisted.status, 200);
  assert.equal((await persisted.json()).id, attemptId);
  console.log(`Container smoke passed: HTTP 200, non-root UID ${uid}, account and attempt persisted across restart and replacement.`);
} finally {
  for (const container of ownedContainers) {
    try { remove(container); } catch { /* A failed docker run may not have created the container. */ }
  }
  docker('volume', 'rm', volume);
}
