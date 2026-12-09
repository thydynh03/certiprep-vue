import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createRuntime } from '../server/runtime.mjs';

const candidate = { email: ' Candidate@example.test ', password: 'candidate-fixture-passphrase', displayName: 'Test Candidate' };
const admin = { email: 'admin@example.test', password: 'different-fixture-passphrase', displayName: 'Test Admin' };

async function launch(options) {
  const runtime = await createRuntime(options);
  const { server } = runtime;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    ...runtime,
    base,
    request(path, { method = 'GET', body, cookie, origin = options?.publicOrigin || base, contentType = 'application/json' } = {}) {
      return fetch(`${base}${path}`, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': contentType } : {}) }, body: typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body) });
    },
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

function firstCookie(response) { return response.headers.get('set-cookie')?.split(';')[0]; }

test('persists accounts, rotates sessions, checks RBAC and revokes logout across restart', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'certiprep-accounts-'));
  const options = { databasePath: join(folder, 'app.sqlite'), publicOrigin: '' };
  let runtime = await launch(options);
  try {
    assert.equal((await runtime.request('/healthz')).status, 200);
    assert.equal((await runtime.request('/api/admin/access')).status, 401);
    const signup = await runtime.request('/api/auth/register', { method: 'POST', body: { ...candidate, role: 'admin' } });
    assert.equal(signup.status, 201);
    assert.match(signup.headers.get('set-cookie'), /Path=\/; HttpOnly; SameSite=Lax/);
    assert.equal(signup.headers.get('cache-control'), 'no-store');
    const cookie = firstCookie(signup);
    const user = (await signup.json()).user;
    assert.deepEqual({ ...user, id: typeof user.id }, { id: 'string', email: 'candidate@example.test', displayName: 'Test Candidate', role: 'candidate' });
    assert.equal((await runtime.request('/api/admin/access', { cookie })).status, 403);
    const stored = runtime.api.accounts.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
    assert.notEqual(stored.password_hash, candidate.password);
    assert.notEqual(runtime.api.accounts.db.prepare('SELECT id_hash FROM sessions').get().id_hash, cookie.split('=')[1]);
    await runtime.api.accounts.bootstrapAdmin(admin);
    await runtime.close();
    runtime = await launch(options);

    assert.deepEqual(await (await runtime.request('/api/auth/session', { cookie })).json(), { user });
    const login = await runtime.request('/api/auth/login', { method: 'POST', body: admin, cookie });
    assert.equal(login.status, 200);
    const adminCookie = firstCookie(login);
    assert.equal((await login.json()).user.role, 'admin');
    assert.deepEqual(await (await runtime.request('/api/auth/session', { cookie })).json(), { user: null });
    assert.equal((await runtime.request('/api/admin/access', { cookie: adminCookie })).status, 200);
    const logout = await runtime.request('/api/auth/logout', { method: 'POST', cookie: adminCookie });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal((await runtime.request('/api/admin/access', { cookie: adminCookie })).status, 401);
  } finally {
    if (runtime.server.listening) await runtime.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('rejects foreign origins, validates input and uses HTTPS cookie semantics with expiry', async () => {
  let now = Date.now();
  const runtime = await launch({ databasePath: ':memory:', publicOrigin: 'https://certiprep.example.test', accountOptions: { now: () => now, sessionTtlMs: 1000 } });
  try {
    const post = (body, options = {}) => runtime.request('/api/auth/register', { method: 'POST', body, ...options });
    assert.equal((await post(candidate, { origin: null })).status, 403);
    assert.equal((await post(candidate, { origin: 'https://unrelated.example.test' })).status, 403);
    assert.equal((await post('{')).status, 400);
    assert.equal((await post([], { contentType: 'text/plain' })).status, 415);
    assert.equal((await post({ ...candidate, displayName: 'x'.repeat(8300) })).status, 413);
    const signup = await post(candidate);
    assert.equal(signup.status, 201);
    assert.match(signup.headers.get('set-cookie'), /^__Host-certiprep-session=.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1; Secure$/);
    const cookie = firstCookie(signup);
    assert.ok((await (await runtime.request('/api/auth/session', { cookie })).json()).user);
    now += 1001;
    assert.deepEqual(await (await runtime.request('/api/auth/session', { cookie })).json(), { user: null });
  } finally { await runtime.close(); }
});

test('keeps credential failures generic and limits repeated login attempts', async () => {
  const runtime = await launch({ databasePath: ':memory:' });
  try {
    await runtime.api.accounts.bootstrapAdmin(admin);
    const login = email => runtime.request('/api/auth/login', { method: 'POST', body: { email, password: 'fixture-incorrect-password' } });
    const unknown = await login('unknown@example.test');
    const wrong = await login(admin.email);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(await unknown.json(), await wrong.json());
    let status = 401;
    for (let index = 0; index < 20 && status === 401; index++) {
      const response = await login(admin.email);
      status = response.status;
      await response.text();
    }
    assert.equal(status, 429);
  } finally { await runtime.close(); }
});

test('queues simultaneous logins while retaining the per-address throttle', async () => {
  const runtime = await launch({ databasePath: ':memory:' });
  try {
    await runtime.api.accounts.bootstrapAdmin(admin);
    const operator = await runtime.api.accounts.login(admin, 'metrics-operator');
    const add = runtime.api.accounts.db.prepare("INSERT INTO users (id,email,display_name,password_hash,role,created_at) SELECT ?, ?, 'Queue Fixture', password_hash, 'candidate', created_at FROM users WHERE email = ?");
    const emails = Array.from({ length: 31 }, (_, index) => `queued-${index}@example.test`);
    for (const [index, email] of emails.entries()) add.run(`queued-${index}`, email, admin.email);
    const results = await Promise.all(emails.map(email => runtime.request('/api/auth/login', { method: 'POST', body: { email, password: admin.password } })));
    assert.equal(results.filter(result => result.status === 200).length, 30);
    const limited = results.filter(result => result.status === 429);
    assert.equal(limited.length, 1);
    assert.equal((await limited[0].json()).code, 'rate_limit');
    const metrics = await runtime.request('/api/admin/metrics', { cookie: `certiprep-session=${operator.sessionId}` });
    const { authentication } = await metrics.json();
    assert.equal(authentication.concurrency, 4);
    assert.equal(authentication.waitingLogins, 0);
    assert.ok(authentication.peakWaitingLogins > 0);
  } finally { await runtime.close(); }
});

test('rolls back authentication changes if their audit event cannot be written', async () => {
  const runtime = await launch({ databasePath: ':memory:' });
  try {
    const db = runtime.api.accounts.db;
    db.exec(`CREATE TRIGGER reject_auth_test BEFORE INSERT ON audit_log
      WHEN NEW.action IN ('auth.registered', 'auth.signed_out') BEGIN SELECT RAISE(ABORT, 'Simulated audit failure'); END`);
    const register = () => runtime.request('/api/auth/register', { method: 'POST', body: candidate });
    assert.equal((await register()).status, 500);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get().count, 0);
    db.exec('DROP TRIGGER reject_auth_test');
    const signup = await register();
    assert.equal(signup.status, 201);
    const cookie = firstCookie(signup);
    db.exec(`CREATE TRIGGER reject_logout_test BEFORE INSERT ON audit_log
      WHEN NEW.action = 'auth.signed_out' BEGIN SELECT RAISE(ABORT, 'Simulated audit failure'); END`);
    assert.equal((await runtime.request('/api/auth/logout', { method: 'POST', cookie })).status, 500);
    assert.ok((await (await runtime.request('/api/auth/session', { cookie })).json()).user);
    db.exec('DROP TRIGGER reject_logout_test');
    assert.equal((await runtime.request('/api/auth/logout', { method: 'POST', cookie })).status, 204);
  } finally { await runtime.close(); }
});
