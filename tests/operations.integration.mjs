import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createRuntime } from '../server/runtime.mjs';

const adminProfile = { email: 'ops-admin@example.test', displayName: 'Operations Admin', password: 'fixture-operations-admin' };
const candidateProfile = { email: 'ops-candidate@example.test', displayName: 'Operations Candidate', password: 'fixture-operations-candidate' };

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

function close(server) { return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }

async function app(options = {}) {
  const runtime = await createRuntime({ databasePath: ':memory:', ...options });
  const origin = await listen(runtime.server);
  return {
    ...runtime,
    origin,
    request(path, { body, cookie, traceparent } = {}) {
      const headers = { Origin: origin, ...(cookie && { Cookie: cookie }), ...(traceparent && { traceparent }) };
      return fetch(`${origin}${path}`, body === undefined ? { headers } : {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
    },
  };
}

async function authenticate(runtime, path, body) {
  const response = await runtime.request(path, { body });
  assert.ok(response.ok, `${path} ${response.status}`);
  return { cookie: response.headers.get('set-cookie').split(';')[0], user: (await response.json()).user };
}

test('a reported browser shortcut locks an existing attempt without changing its progress or deadline', async () => {
  let now = Date.now();
  const runtime = await app({ accountOptions: { now: () => now } });
  try {
    const { cookie } = await authenticate(runtime, '/api/auth/register', candidateProfile);
    const started = await runtime.request('/api/attempts', { cookie, body: { examId: 'demo', delivery: 'center', agreement: true } });
    assert.equal(started.status, 201);
    const snapshot = await started.json();
    const attemptPath = `/api/attempts/${snapshot.id}`;
    assert.equal((await runtime.request('/api/auth/devtools-shortcut', { cookie, body: {} })).status, 200);
    assert.equal((await runtime.request(attemptPath, { cookie })).status, 423);
    assert.equal((await runtime.request(attemptPath + '/submit', { cookie, body: { revision: snapshot.revision } })).status, 423);
    now += 30_000;
    const resumed = await runtime.request(attemptPath, { cookie });
    assert.equal(resumed.status, 200);
    const result = await resumed.json();
    assert.equal(result.revision, snapshot.revision);
    assert.equal(result.attempt.deadline, snapshot.attempt.deadline);
  } finally {
    await close(runtime.server);
    await runtime.closed;
  }
});

test('admin management guards last admin, revokes sessions and records linked lifecycle audit entries', async () => {
  const runtime = await app();
  try {
    await runtime.api.accounts.bootstrapAdmin(adminProfile);
    const admin = await authenticate(runtime, '/api/auth/login', adminProfile);
    const candidate = await authenticate(runtime, '/api/auth/register', candidateProfile);
    const attempt = await (await runtime.request('/api/attempts', { cookie: candidate.cookie, body: { examId: 'demo', delivery: 'center', agreement: true } })).json();
    assert.equal((await runtime.request('/api/admin/metrics', { cookie: candidate.cookie })).status, 403);
    const metricsResponse = await runtime.request('/api/admin/metrics', { cookie: admin.cookie });
    assert.equal(metricsResponse.headers.get('cache-control'), 'no-store');
    const metrics = await metricsResponse.json();
    assert.equal(metrics.accounts.total, 2);
    assert.equal(metrics.sessions, 2);
    assert.equal(metrics.activeAttempts, 1);
    assert.equal(metrics.timeline.length, 24);
    assert.equal(metrics.timeline.reduce((sum, hour) => sum + hour.starts, 0), 1);
    assert.ok(metrics.traffic.requests > 0);
    await runtime.request(`/api/attempts/${attempt.id}/submit`, { cookie: candidate.cookie, body: { revision: attempt.revision } });
    assert.equal((await runtime.request('/api/admin/overview', { cookie: candidate.cookie })).status, 403);
    assert.equal((await runtime.request(`/api/admin/users/${admin.user.id}`, { cookie: candidate.cookie, body: { role: 'candidate' } })).status, 403);
    assert.equal((await runtime.request(`/api/admin/users/${admin.user.id}`, { cookie: admin.cookie, body: { status: 'disabled' } })).status, 409);
    const disable = await runtime.request(`/api/admin/users/${candidate.user.id}`, { cookie: admin.cookie, body: { status: 'disabled' } });
    assert.equal(disable.status, 200);
    assert.match(disable.headers.get('x-certiprep-trace-id'), /^[0-9a-f]{32}$/);
    assert.equal((await disable.json()).user.status, 'disabled');
    assert.deepEqual(await (await runtime.request('/api/auth/session', { cookie: candidate.cookie })).json(), { user: null });
    assert.equal((await runtime.request('/api/auth/login', { body: candidateProfile })).status, 401);
    const enable = await runtime.request(`/api/admin/users/${candidate.user.id}`, { cookie: admin.cookie, body: { status: 'active', role: 'admin' } });
    assert.equal(enable.status, 200);
    assert.equal((await authenticate(runtime, '/api/auth/login', candidateProfile)).user.role, 'admin');

    const overview = await runtime.request('/api/admin/overview', { cookie: admin.cookie });
    assert.equal(overview.status, 200);
    const { users, events } = await overview.json();
    assert.ok(users.some(user => user.role === 'admin' && user.id === candidate.user.id));
    assert.ok(events.some(event => event.traceId === disable.headers.get('x-certiprep-trace-id') && event.actorId === admin.user.id && event.targetId === candidate.user.id));
    assert.ok(events.some(event => event.action === 'attempt.started' && event.targetId === attempt.id));
    assert.ok(events.some(event => event.action === 'attempt.submitted' && event.targetId === attempt.id));
    const scoped = await runtime.request('/api/admin/overview?q=OPS-CANDIDATE', { cookie: admin.cookie });
    assert.deepEqual((await scoped.json()).users.map(user => user.id), [candidate.user.id]);
    assert.throws(() => runtime.api.accounts.db.prepare('DELETE FROM audit_log WHERE id = ?').run(events[0].id), /append-only/);
    const serialized = JSON.stringify({ users, events });
    assert.equal(serialized.includes(candidateProfile.password), false);
    assert.equal(serialized.includes(candidate.cookie.split('=')[1]), false);
  } finally { await close(runtime.server); }
});

test('exports a correlated browser, HTTP and SQLite trace without authentication material', async () => {
  const collected = [];
  const collector = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    assert.equal(req.url, '/v1/traces');
    collected.push(JSON.parse(Buffer.concat(chunks).toString()));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
  });
  const endpoint = `${await listen(collector)}/v1/traces`;
  const runtime = await app({ telemetryOptions: { endpoint } });
  try {
    const { cookie } = await authenticate(runtime, '/api/auth/register', candidateProfile);
    const traceId = 'a0098f7a85cc40b1864b097a69b129d5';
    const browserId = 'a0fa000aae0ef17d';
    const traceparent = `00-${traceId}-${browserId}-01`;
    const response = await runtime.request('/api/attempts/active', { cookie, traceparent });
    assert.equal(response.headers.get('x-certiprep-trace-id'), traceId);
    assert.equal(response.headers.get('x-certiprep-report-browser-trace'), '1');
    assert.equal((await runtime.request('/api/telemetry/browser', { traceparent, body: { durationMs: 3, status: 200 } })).status, 204);
    let spans = [];
    for (let attempt = 0; attempt < 30; attempt++) {
      spans = collected.flatMap(batch => batch.resourceSpans.flatMap(resource => resource.scopeSpans.flatMap(scope => scope.spans))).filter(span => span.traceId === traceId);
      if (spans.length >= 3) break;
      await delay(100);
    }
    const browserSpan = spans.find(span => span.spanId === browserId);
    const httpSpan = spans.find(span => span.name === 'GET /api/attempts/active');
    const sqliteSpan = spans.find(span => span.name === 'attempt.active');
    assert.ok(browserSpan?.name.startsWith('browser '));
    assert.equal(httpSpan?.parentSpanId, browserSpan.spanId);
    assert.equal(sqliteSpan?.parentSpanId, httpSpan.spanId);
    const serialized = JSON.stringify(collected);
    assert.equal(serialized.includes(candidateProfile.password), false);
    assert.equal(serialized.includes(candidateProfile.email), false);
    assert.equal(serialized.includes(cookie.split('=')[1]), false);
    await close(collector);
    assert.equal((await runtime.request('/api/attempts/active', { cookie })).status, 200);
  } finally {
    await close(runtime.server);
    if (collector.listening) await close(collector);
  }
});

test('pairing and cancellation require the signed-in owner', async () => {
  const runtime = await app();
  try {
    await runtime.api.accounts.bootstrapAdmin(adminProfile);
    const admin = await authenticate(runtime, '/api/auth/login', adminProfile);
    const owner = await authenticate(runtime, '/api/auth/register', candidateProfile);
    assert.equal((await runtime.request('/api/relay/pair', { body: {} })).status, 401);
    const paired = await runtime.request('/api/relay/pair', { body: {}, cookie: owner.cookie });
    assert.equal(paired.status, 201);
    assert.equal(paired.headers.get('cache-control'), 'no-store');
    const { sessionId, desktopToken, mobileToken } = await paired.json();
    assert.match(sessionId, /^[a-f0-9]{32}$/);
    assert.notEqual(desktopToken, mobileToken);
    const cancel = cookie => runtime.request('/api/relay/cancel', { body: { sessionId }, cookie });
    assert.equal((await cancel(admin.cookie)).status, 404);
    assert.equal((await cancel(owner.cookie)).status, 204);
    assert.equal((await cancel(owner.cookie)).status, 404);
    const text = await (await runtime.request('/api/admin/overview', { cookie: admin.cookie })).text();
    assert.ok(text.includes('relay.paired') && text.includes('relay.cancelled'));
    assert.equal(text.includes(desktopToken), false);
    assert.equal(text.includes(mobileToken), false);
  } finally { await close(runtime.server); }
});

test('exam progress updates avoid resending immutable question content', async () => {
  const runtime = await app();
  try {
    const { cookie } = await authenticate(runtime, '/api/auth/register', candidateProfile);
    const start = await runtime.request('/api/attempts', { cookie, body: { examId: 'saa-c03', delivery: 'center', agreement: true } });
    const payload = await start.text();
    const snapshot = JSON.parse(payload);
    assert.equal(snapshot.questions.length, 65);
    const flag = await runtime.request(`/api/attempts/${snapshot.id}/actions?view=progress`, {
      cookie, body: { type: 'flag', questionId: snapshot.questions[0].id, flagged: true, revision: snapshot.revision },
    });
    assert.equal(flag.status, 200);
    const next = await flag.text();
    const update = JSON.parse(next);
    assert.equal(update.questions, undefined);
    assert.deepEqual(update.attempt.flagged, [snapshot.questions[0].id]);
    assert.ok(Buffer.byteLength(next) < Buffer.byteLength(payload) / 5);
  } finally { await close(runtime.server); }
});
