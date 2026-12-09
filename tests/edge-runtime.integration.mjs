import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openEdgeLocal } from '../scripts/edge-local.mjs';

test('Edge HTTP exposes D1 sessions, exam ownership and private R2 reports', { timeout: 35_000 }, async t => {
  const assetDirectory = await mkdtemp(join(tmpdir(), 'certiprep-edge-assets-'));
  const html = '<!doctype html><title>CertiPrep Edge fixture</title>';
  let runtime;
  t.after(async () => {
    await runtime?.close();
    await unlink(join(assetDirectory, 'index.html'));
    await rmdir(assetDirectory);
  });
  await writeFile(join(assetDirectory, 'index.html'), html);
  runtime = await openEdgeLocal({ assetDirectory, synthetic: true });
  const now = Date.now();
  const { password_hash: passwordHash } = await nodePasswordFixture();
  await runtime.db.prepare("INSERT INTO users(id,email,display_name,password_hash,role,created_at) VALUES ('fixture-admin',?,'Edge Administrator',?,'admin',?)")
    .bind('ops@example.test', passwordHash, now).run();

  const request = (path, { body, cookie, method = body ? 'POST' : 'GET' } = {}) => fetch(runtime.origin + path, {
    method, signal: AbortSignal.timeout(10_000),
    headers: { ...(method === 'POST' && { Origin: runtime.origin }), ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const health = await request('/healthz');
  assert.equal(health.status, 200, await health.clone().text());
  assert.deepEqual(await health.json(), { status: 'ok', database: 'd1' });
  assert.equal(await (await request('/')).text(), html);
  const adminLogin = await request('/api/auth/login', { body: { email: 'ops@example.test', password: fixturePassword } });
  assert.equal(adminLogin.status, 200, await adminLogin.clone().text());
  const admin = adminLogin.headers.get('Set-Cookie').split(';')[0];
  const candidateLogin = await request('/api/auth/register', {
    body: { email: 'edge@example.test', password: fixturePassword, displayName: 'Edge Candidate' },
  });
  assert.equal(candidateLogin.status, 201, await candidateLogin.clone().text());
  const candidate = candidateLogin.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await request('/api/admin/metrics', { cookie: candidate })).status, 403);
  const catalog = await request('/api/exams', { cookie: candidate });
  assert.ok((await catalog.json()).banks.length > 0);
  const started = await request('/api/attempts', { cookie: candidate, body: { examId: 'demo', delivery: 'center', agreement: true } });
  assert.equal(started.status, 201, await started.clone().text());
  const attempt = await started.json();
  assert.equal((await request(`/api/attempts/${attempt.id}`, { cookie: admin })).status, 404);
  const submitted = await request(`/api/attempts/${attempt.id}/submit`, { cookie: candidate, body: { revision: attempt.revision } });
  assert.equal((await submitted.json()).status, 'submitted');
  assert.equal((await request('/api/profile')).status, 401);
  const readProfile = () => request('/api/profile', { cookie: candidate }).then(response => response.json());
  assert.deepEqual((await readProfile()).quota, { used: 1, allowed: 5, remaining: 4, windowHours: 24 });
  const renamed = await request('/api/profile/name', { cookie: candidate, body: { displayName: '  Updated Candidate  ' } });
  assert.equal((await renamed.json()).profile.displayName, 'Updated Candidate');
  const secondLogin = await request('/api/auth/login', { body: { email: 'edge@example.test', password: fixturePassword } });
  assert.equal(secondLogin.status, 200);
  const secondCookie = secondLogin.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await readProfile()).profile.session.activeCount, 2);
  const change = body => request('/api/profile/password', { cookie: candidate, body });
  const newPassword = 'different-test-passphrase';
  assert.equal((await change({ currentPassword: 'incorrect-passphrase', newPassword })).status, 400);
  assert.equal((await readProfile()).profile.session.activeCount, 2);
  const changed = await change({ currentPassword: fixturePassword, newPassword });
  assert.equal(changed.status, 200, await changed.clone().text());
  assert.equal((await changed.json()).profile.session.activeCount, 1);
  assert.equal((await request('/api/profile', { cookie: secondCookie })).status, 401);
  assert.equal((await request('/api/auth/login', { body: { email: 'edge@example.test', password: fixturePassword } })).status, 401);
  assert.equal((await request('/api/auth/login', { body: { email: 'edge@example.test', password: newPassword } })).status, 200);
  const exported = await request('/api/admin/reports', { cookie: admin, method: 'POST' });
  assert.equal(exported.status, 201);
  const { download } = await exported.json();
  assert.equal((await request(download, { cookie: candidate })).status, 403);
  const object = await request(download, { cookie: admin });
  assert.equal(object.status, 200);
  assert.equal((await object.json()).finishedAttempts, 1);
  assert.equal((await request('/api/auth/logout', { cookie: candidate, method: 'POST' })).status, 204);
  assert.deepEqual(await (await request('/api/auth/session', { cookie: candidate })).json(), { user: null });
});

const fixturePassword = 'private-edge-test-fixture';
async function nodePasswordFixture() {
  const { openAccounts } = await import('../server/accounts.mjs');
  const source = openAccounts(':memory:');
  try {
    await source.register({ email: 'ops@example.test', password: fixturePassword, displayName: 'Edge Administrator' });
    return source.db.prepare('SELECT password_hash FROM users').get();
  } finally { source.close(); }
}

test('Edge authentication admission queues in order and exposes its current and peak count', { timeout: 10_000 }, async t => {
  const runtime = await openEdgeLocal({ assets: false, synthetic: true });
  t.after(() => runtime.close());
  const { operations } = runtime;
  const source = { accounts: { total: 0, disabled: 0 }, sessions: 0, activeAttempts: 0, finishedAttempts: 0, hours: [] };
  const slots = ['first', 'second', 'third', 'fourth'];
  assert.deepEqual(await Promise.all(slots.map(id => operations.acquire(id, true))), Array(4).fill('active'));
  const fifth = operations.acquire('fifth', true);
  const sixth = operations.acquire('sixth', true);
  assert.deepEqual((await operations.metrics(Date.now(), source)).authentication, {
    active: 4, waiting: 2, waitingLogins: 2, peakWaitingLogins: 2, concurrency: 4, maxWaiting: 128,
  });
  await operations.release('first');
  assert.equal(await fifth, 'active');
  assert.equal((await operations.metrics(Date.now(), source)).authentication.waitingLogins, 1);
  await operations.release('sixth');
  assert.equal(await sixth, 'cancelled');
  await Promise.all(['second', 'third', 'fourth', 'fifth'].map(id => operations.release(id)));
  const { authentication } = await operations.metrics(Date.now(), source);
  assert.deepEqual([authentication.active, authentication.waiting, authentication.peakWaitingLogins], [0, 0, 2]);
});
