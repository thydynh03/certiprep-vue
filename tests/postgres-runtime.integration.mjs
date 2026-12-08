import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createPostgresFixture } from '../scripts/postgres-fixture.mjs';
import { createRuntime } from '../server/runtime.mjs';

const fixtureUrl = process.env.CERTIPREP_TEST_DATABASE_URL;
const profile = (name) => ({ email: `${name}@example.test`, displayName: name, password: 'postgres-runtime-fixture' });

async function launch(postgresUrl) {
  const runtime = await createRuntime({ postgresUrl });
  runtime.server.listen(0, '127.0.0.1');
  await once(runtime.server, 'listening');
  const origin = `http://127.0.0.1:${runtime.server.address().port}`;
  return { ...runtime,
    request(path, body, cookie) {
      const headers = { Origin: origin, ...(cookie && { Cookie: cookie }) };
      return fetch(origin + path, body === undefined ? { headers } : {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
    },
    async stop() {
      runtime.stopRelay();
      runtime.server.close();
      await runtime.closed;
    },
  };
}

async function signIn(runtime, credentials, route = 'login') {
  const response = await runtime.request(`/api/auth/${route}`, credentials);
  assert.equal(response.status, route === 'register' ? 201 : 200);
  return { cookie: response.headers.get('set-cookie').split(';')[0], user: (await response.json()).user };
}

test('PostgreSQL API preserves sessions, ownership, last-admin checks and audits across runtimes', { skip: !fixtureUrl }, async () => {
  const fixture = await createPostgresFixture(fixtureUrl, 'http');
  let first;
  let second;
  try {
    first = await launch(fixture.url);
    second = await launch(fixture.url);
    await first.api.accounts.bootstrapAdmin(profile('first-admin'));
    await first.api.accounts.bootstrapAdmin(profile('second-admin'));
    const a = await signIn(first, profile('first-admin'));
    const b = await signIn(second, profile('second-admin'));
    const candidate = await signIn(first, profile('candidate'), 'register');
    assert.equal((await second.request('/api/admin/metrics', undefined, candidate.cookie)).status, 403);
    assert.equal((await second.request('/api/auth/session', undefined, candidate.cookie)).status, 200);
    assert.equal((await (await second.request('/api/auth/session', undefined, candidate.cookie)).json()).user.id, candidate.user.id);
    const exits = await Promise.all([
      first.request(`/api/admin/users/${a.user.id}`, { role: 'candidate' }, a.cookie),
      second.request(`/api/admin/users/${b.user.id}`, { role: 'candidate' }, b.cookie),
    ]);
    assert.deepEqual(exits.map(result => result.status).sort(), [200, 409]);
    const remaining = exits[0].status === 409 ? a : b;
    const retired = exits[0].status === 200 ? a : b;
    assert.equal((await (await second.request('/api/auth/session', undefined, retired.cookie)).json()).user, null);
    const started = await first.request('/api/attempts', { examId: 'demo', delivery: 'center', agreement: true }, candidate.cookie);
    assert.equal(started.status, 201);
    const attempt = await started.json();
    assert.equal((await second.request(`/api/attempts/${attempt.id}`, undefined, remaining.cookie)).status, 404);
    const submitted = await second.request(`/api/attempts/${attempt.id}/submit`, { revision: attempt.revision }, candidate.cookie);
    assert.equal(submitted.status, 200);
    assert.equal((await submitted.json()).status, 'submitted');
    await second.stop();
    second = null;
    second = await launch(fixture.url);
    const recovered = await second.request(`/api/attempts/${attempt.id}`, undefined, candidate.cookie);
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).status, 'submitted');
    const metrics = await (await first.request('/api/admin/metrics', undefined, remaining.cookie)).json();
    assert.equal(metrics.finishedAttempts, 1);
    assert.equal(metrics.authentication.concurrency, 4);
    const { events } = await (await first.request('/api/admin/overview', undefined, remaining.cookie)).json();
    assert.ok(events.some(event => event.action === 'attempt.submitted' && event.targetId === attempt.id));
    assert.ok(events.some(event => event.action === 'admin.account_changed' && event.outcome === 'denied'));
    const { rows: [permissions] } = await first.api.pool.query(`SELECT
      has_table_privilege('certiprep_runtime', 'certiprep.attempts', 'UPDATE') AS can_update_attempt,
      has_table_privilege('certiprep_runtime', 'certiprep.audit_log', 'DELETE') AS can_delete_audit`);
    assert.deepEqual(permissions, { can_update_attempt: true, can_delete_audit: false });
    const disable = await first.request(`/api/admin/users/${candidate.user.id}`, { status: 'disabled' }, remaining.cookie);
    assert.equal(disable.status, 200);
    assert.equal((await second.request('/api/attempts', { examId: 'demo', delivery: 'center', agreement: true }, candidate.cookie)).status, 401);
  } finally {
    await Promise.all([first?.stop(), second?.stop()]);
    await fixture.close();
  }
});
