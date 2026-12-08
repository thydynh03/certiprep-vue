import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createPasswordSecurity } from '../server/account-domain.mjs';
import { createPostgresPool, parsePostgresUrl, withPostgresTransaction } from '../server/postgres-db.mjs';
import { createRuntime } from '../server/runtime.mjs';
import { createPostgresFixture } from './postgres-fixture.mjs';

const admin = { email: 'load-admin@example.test', password: 'local-admin-load-fixture', displayName: 'Load monitor' };
const candidatePassword = 'local-candidate-load-fixture';
const questionWrites = 12;
const population = process.argv[2] === '--edge' && process.argv.includes('--100-only') ? [100] : [10, 25, 50, 100];
const email = (wave, index) => `load-${wave}-${index}@example.test`;

async function seedEdge(db, groups) {
  const passwords = createPasswordSecurity(work => work());
  const [adminHash, candidateHash] = await Promise.all([passwords.encodePassword(admin.password), passwords.encodePassword(candidatePassword)]);
  const candidates = groups.flatMap(([wave, count]) => Array.from({ length: count }, (_, index) => ({
    id: `load-${wave}-${index}`, email: email(wave, index), name: `Candidate ${wave}-${index}`, hash: candidateHash, role: 'candidate',
  })));
  const users = [{ id: 'load-admin', email: admin.email, name: admin.displayName, hash: adminHash, role: 'admin' }, ...candidates];
  const createdAt = Date.now();
  await db.batch(users.map(user => db.prepare(`
    INSERT INTO users (id, email, display_name, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(user.id, user.email, user.name, user.hash, user.role, createdAt)));
}

async function server() {
  assert.equal(typeof process.send, 'function', 'Start the isolated load test without the internal --server flag.');
  const postgresUrl = process.env.CERTIPREP_LOAD_FIXTURE_URL;
  if (postgresUrl) {
    const target = parsePostgresUrl(postgresUrl);
    assert.ok(target.hostname === '127.0.0.1' && /^\/certiprep_load_[a-f0-9]{10}$/.test(target.pathname),
      'The load server requires a generated loopback fixture database.');
  }
  const runtime = await createRuntime(postgresUrl ? { postgresUrl } : { databasePath: process.argv[3] });
  const db = runtime.api.accounts.db;
  await runtime.api.accounts.bootstrapAdmin(admin);
  const fixture = await runtime.api.accounts.register({ email: 'seed@example.test', password: candidatePassword, displayName: 'Load seed' });
  const candidates = population.flatMap((count, wave) => Array.from({ length: count }, (_, index) => ({
    id: `load-${wave}-${index}`, email: email(wave, index), name: `Candidate ${wave}-${index}`,
  })));
  const createdAt = Date.now();
  if (postgresUrl) {
    await db.query(`INSERT INTO users (id, email, display_name, password_hash, role, created_at)
      SELECT candidate.id, candidate.email, candidate.display_name, seed.password_hash, 'candidate', $4
      FROM unnest($1::text[], $2::text[], $3::text[]) AS candidate(id, email, display_name)
      CROSS JOIN users AS seed WHERE seed.id = $5`, [
      candidates.map(candidate => candidate.id), candidates.map(candidate => candidate.email),
      candidates.map(candidate => candidate.name), createdAt, fixture.user.id,
    ]);
  } else {
    const insert = db.prepare(`INSERT INTO users(id,email,display_name,password_hash,role,created_at)
      SELECT ?, ?, ?, password_hash, 'candidate', ? FROM users WHERE id = ?`);
    db.exec('BEGIN');
    for (const candidate of candidates) insert.run(candidate.id, candidate.email, candidate.name, createdAt, fixture.user.id);
    db.exec('COMMIT');
  }
  runtime.server.listen(0, '127.0.0.1');
  await once(runtime.server, 'listening');
  process.send(runtime.server.address().port);
  process.once('message', async () => {
    runtime.stopRelay();
    runtime.server.close();
    try { await runtime.closed; }
    finally { process.disconnect(); }
  });
}

async function withWriterLock({ databasePath, postgresUrl }, attemptId, work) {
  if (postgresUrl) {
    const pool = createPostgresPool(postgresUrl);
    try {
      await withPostgresTransaction(pool, async connection => {
        const lock = await connection.query('SELECT id FROM attempts WHERE id = $1 FOR UPDATE', [attemptId]);
        assert.equal(lock.rowCount, 1);
        await work();
      });
    } finally { await pool.end(); }
    return;
  }
  const db = new DatabaseSync(databasePath);
  try {
    db.exec('BEGIN IMMEDIATE');
    await work();
    db.exec('COMMIT');
  } finally { db.close(); }
}

function summarize(results, elapsed) {
  const sorted = results.map(result => result.ms).sort((a, b) => a - b);
  const quantile = value => Math.round(sorted[Math.ceil(sorted.length * value) - 1] ?? 0);
  const status = {};
  const failureKinds = {};
  for (const result of results) {
    const key = `${result.status}${result.body?.code ? ` ${result.body.code}` : ''}`;
    status[key] = (status[key] ?? 0) + 1;
    if (result.failureKind) failureKinds[result.failureKind] = (failureKinds[result.failureKind] ?? 0) + 1;
  }
  return { count: results.length, p50Ms: quantile(.5), p95Ms: quantile(.95), p99Ms: quantile(.99), maxMs: quantile(1), elapsedMs: Math.round(elapsed), rps: Math.round(results.length * 1000 / Math.max(elapsed, 1)), status,
    ...(Object.keys(failureKinds).length && { failureKinds }) };
}

function requester(origin, edge) {
  const addressHeader = edge ? 'X-Certiprep-Fixture-Peer' : 'X-Forwarded-For';
  return async function request(path, { body, cookie, address = '198.51.100.200' } = {}) {
    const started = performance.now();
    try {
      const send = edge ? fetchEdgeLoopback : fetch;
      const response = await send(origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Origin: origin, [addressHeader]: address, ...(cookie && { Cookie: cookie }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(edge ? 35_000 : 15_000),
      });
      const result = { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
      const payload = await response.text();
      try { result.body = JSON.parse(payload); }
      catch {
        result.failureKind = /had hung|would never generate/i.test(payload) ? 'worker-no-response'
          : /exceeded resource limits|out of memory/i.test(payload) ? 'worker-resource-limit' : 'non-json-response';
      }
      return { ...result, ms: performance.now() - started };
    } catch (error) {
      return { status: 'connection_error', failureKind: error.cause?.code ?? error.code ?? error.name, ms: performance.now() - started };
    }
  };
}

function fetchEdgeLoopback(url, { method, headers, body, signal }) {
  // The local workerd listener can reset reused HTTP/1.1 connections under scrypt pressure.
  // Test the simultaneous requests with one connection per request and no retries.
  return new Promise((resolve, reject) => {
    const options = { method, signal, agent: false,
      headers: { ...headers, ...(body !== undefined && { 'Content-Length': Buffer.byteLength(body) }) } };
    const request = httpRequest(url, options, response => resolve(new Response(Readable.toWeb(response), {
      status: response.statusCode, headers: response.headers,
    })));
    request.on('error', reject);
    request.end(body);
  });
}

async function measure(items, work) {
  const started = performance.now();
  const outcomes = await Promise.all(items.map(work));
  return { outcomes, summary: summarize(outcomes, performance.now() - started) };
}

async function scenario(origin, database, evidenceName) {
  const request = requester(origin, database.edge);
  const operator = await request('/api/auth/login', { body: admin });
  assert.equal(operator.status, 200);
  const monitorSamples = [];
  let outstanding;
  let monitoring = true;
  async function monitor() {
    if (!monitoring || outstanding) return;
    const sample = request('/api/admin/metrics', { cookie: operator.cookie });
    outstanding = sample;
    const result = await sample;
    monitorSamples.push(result);
    outstanding = undefined;
  }
  const monitorStarted = performance.now();
  const timer = setInterval(() => { void monitor(); }, 250);
  const waves = [];
  try {
    for (let wave = 0; wave < population.length; wave++) {
      const loginStart = performance.now();
      const clients = Array.from({ length: population[wave] }, (_, i) => ({ i, address: `198.51.100.${i + 1}`, body: { email: email(wave, i), password: candidatePassword } }));
      const login = await measure(clients, client => request('/api/auth/login', client));
      const signedIn = clients.flatMap((client, index) => login.outcomes[index].status === 200 ? [{ ...client, cookie: login.outcomes[index].cookie }] : []);
      const loginCompleteMs = Math.round(performance.now() - loginStart);
      const started = await measure(signedIn, client => request('/api/attempts', { ...client, body: { examId: 'saa-c03', delivery: 'center', agreement: true } }));
      const active = signedIn.flatMap((client, index) => started.outcomes[index].status === 201 ? [{ ...client, state: started.outcomes[index].body, questions: started.outcomes[index].body.questions }] : []);
      const saves = [];
      const saveStart = performance.now();
      const act = async (client, body) => {
        const response = await request(`/api/attempts/${client.state.id}/actions?view=progress`, { ...client, body: { ...body, revision: client.state.revision } });
        saves.push(response);
        if (response.status === 200) client.state = response.body;
      };
      for (let index = 0; index < questionWrites; index++) {
        if (index) await Promise.all(active.map(client => act(client, { type: 'navigate', current: index })));
        await Promise.all(active.map(client => act(client, { type: 'answer', questionId: client.questions[index].id, choices: [client.questions[index].options[0].key] })));
      }
      const saving = summarize(saves, performance.now() - saveStart);
      const submit = await measure(active, client => request(`/api/attempts/${client.state.id}/submit`, { ...client, body: { revision: client.state.revision } }));
      const graded = submit.outcomes.filter(result => result.status === 200 && result.body.status === 'submitted' && result.body.score && Object.keys(result.body.attempt.answers).length === questionWrites).length;
      const data = { users: clients.length, loginBurst: login.summary, sessionsCreated: signedIn.length, loginCompleteMs,
        start: started.summary, writes: saving, submit: submit.summary, graded };
      waves.push(data);
      console.log(JSON.stringify(data));
    }
  } finally { monitoring = false; clearInterval(timer); await outstanding; }
  const monitorElapsed = performance.now() - monitorStarted;

  const client = { cookie: operator.cookie, address: '198.51.100.200' };
  const lockProbe = database.edge ? undefined : await probeWriterLock(database, request, client);
  const final = await request('/api/admin/metrics', client);
  assert.equal(final.status, 200);
  const report = { database: database.edge ? 'd1-local' : database.postgresUrl ? 'postgresql' : 'sqlite', waves,
    ...(database.edge && {
      transport: 'http1-one-connection-per-request', signInMode: 'simultaneous',
      monitorRecovered: monitorSamples.every((sample, index) => sample.status !== 'connection_error'
        || (monitorSamples[index + 1]?.status ?? final.status) === 200),
    }),
    monitor: summarize(monitorSamples, monitorElapsed),
    monitorPeakActive: Math.max(0, ...monitorSamples.map(sample => sample.body?.activeAttempts ?? 0)),
    monitorPeakWaitingLogins: Math.max(0, ...monitorSamples.map(sample => sample.body?.authentication?.waitingLogins ?? 0)),
    monitorPeakActiveHashes: Math.max(0, ...monitorSamples.map(sample => sample.body?.authentication?.active ?? 0)),
    ...(database.edge ? {} : {
      monitorPeakResidentBytes: Math.max(0, ...monitorSamples.map(sample => sample.body?.node?.residentBytes ?? 0)),
      lockProbe,
    }),
    final: final.body };
  try { verifyReport(report); }
  catch (error) {
    await saveReport(`${evidenceName}-failed`, report);
    throw error;
  }
  await captureDashboard(origin, operator.cookie, final.body, evidenceName);
  return report;
}

async function probeWriterLock(database, request, client) {
  const probe = await request('/api/attempts', { ...client, body: { examId: 'saa-c03', delivery: 'center', agreement: true } });
  assert.equal(probe.status, 201);
  let write;
  let read;
  let readFinishedWhileHeld = false;
  let writeFinishedWhileHeld = false;
  let holding = true;
  let heldMs;
  await withWriterLock(database, probe.body.id, async () => {
    const lockStart = performance.now();
    write = request(`/api/attempts/${probe.body.id}/actions?view=progress`, {
      ...client, body: { revision: probe.body.revision, type: 'flag', questionId: probe.body.questions[0].id, flagged: true },
    }).then(result => { writeFinishedWhileHeld = holding; return result; });
    await delay(50);
    read = request('/api/admin/metrics', client).then(result => { readFinishedWhileHeld = holding; return result; });
    await delay(250);
    heldMs = Math.round(performance.now() - lockStart);
    holding = false;
  });
  const [lockedWrite, lockedRead] = await Promise.all([write, read]);
  const lockProbe = {
    scope: database.postgresUrl ? 'attempt-row' : 'database-writer', heldMs,
    write: { status: lockedWrite.status, ms: Math.round(lockedWrite.ms), finishedWhileHeld: writeFinishedWhileHeld },
    monitor: { status: lockedRead.status, ms: Math.round(lockedRead.ms), finishedWhileHeld: readFinishedWhileHeld },
  };
  console.log(JSON.stringify({ lockProbe }));
  return lockProbe;
}

async function captureDashboard(origin, cookie, metrics, evidenceName) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: process.env.CERTIPREP_BROWSER_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 920 } });
    await page.context().addCookies([{ name: 'certiprep-session', value: cookie.split('=')[1], url: origin, httpOnly: true }]);
    await page.goto(origin);
    await page.getByRole('button', { name: 'Admin dashboard' }).click();
    await page.getByRole('heading', { name: 'API and runtime' }).waitFor();
    const accountTotal = await page.getByTestId('admin-account-total').textContent();
    assert.equal(accountTotal?.replace(/[^\d]/g, ''), String(metrics.accounts.total));
    const finalizedTotal = await page.getByTestId('admin-finalized-total').textContent();
    assert.equal(finalizedTotal?.replace(/[^\d]/g, ''), String(metrics.finishedAttempts));
    const throttled = await page.getByText('Throttled requests (429)', { exact: true }).locator('..').locator('dd').textContent();
    assert.equal(Number(throttled), metrics.traffic.throttled);
    const queuePeak = await page.getByText('Peak waiting to sign in', { exact: true }).locator('..').locator('dd').textContent();
    assert.equal(Number(queuePeak), metrics.authentication.peakWaitingLogins);
    const waiting = await page.getByText('Waiting to sign in', { exact: true }).locator('..').locator('dd').textContent();
    assert.equal(Number(waiting), metrics.authentication.waitingLogins);
    await page.screenshot({ path: `test-results/${evidenceName}.png`, fullPage: true });
  } finally { await browser.close(); }
}

function verifyReport(report) {
  for (const wave of report.waves) {
    assert.deepEqual(wave.loginBurst.status, { 200: wave.users }, `Sign-in wave of ${wave.users}`);
    assert.deepEqual(wave.start.status, { 201: wave.users }, `Exam start wave of ${wave.users}`);
    assert.deepEqual(wave.writes.status, { 200: wave.users * (questionWrites * 2 - 1) }, `Exam save wave of ${wave.users}`);
    assert.deepEqual(wave.submit.status, { 200: wave.users }, `Submission wave of ${wave.users}`);
    assert.equal(wave.graded, wave.users);
  }
  assert.ok(report.monitor.count > 0);
  if (report.database === 'd1-local') {
    // A local socket reset is reported separately from the application's HTTP health.
    // An isolated reset must recover at the next poll or the final snapshot.
    const successes = report.monitor.status['200'] ?? 0;
    assert.ok(successes > 0);
    assert.equal(successes + (report.monitor.status.connection_error ?? 0), report.monitor.count);
    assert.ok(report.monitorRecovered, 'The Edge monitor did not recover at the next poll.');
  } else assert.deepEqual(report.monitor.status, { 200: report.monitor.count });
  assert.equal(report.final.finishedAttempts, report.waves.reduce((count, wave) => count + wave.users, 0));
  if (report.database !== 'd1-local') assert.ok(report.final.authentication.peakWaitingLogins > 0);
  assert.ok(report.monitorPeakActiveHashes <= report.final.authentication.concurrency);
  assert.equal(report.final.authentication.active, 0);
  assert.equal(report.final.authentication.waitingLogins, 0);
  assert.equal(report.final.traffic.throttled, 0);
  assert.equal(report.final.traffic.errors, 0);
  if (report.lockProbe) {
    assert.equal(report.lockProbe.write.status, 200);
    assert.equal(report.lockProbe.monitor.status, 200);
  }
  if (report.database === 'postgresql') {
    assert.equal(report.lockProbe.write.finishedWhileHeld, false);
    assert.equal(report.lockProbe.monitor.finishedWhileHeld, true);
  }
}

async function saveReport(name, report) {
  const output = resolve(`test-results/${name}.json`);
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(output);
}

async function runEdge() {
  const { openEdgeLocal } = await import('./edge-local.mjs');
  await mkdir('test-results', { recursive: true });
  const failures = [];
  for (const workload of [runEdgeIndependent, runEdgeShared]) {
    const runtime = await openEdgeLocal({ synthetic: true });
    try { await workload(runtime); }
    catch (error) { failures.push(error); }
    finally { await runtime.close(); }
  }
  if (failures.length) throw new AggregateError(failures, 'One or more Edge workloads did not pass.');
}

async function runEdgeIndependent(runtime) {
  const evidenceName = 'admin-edge-load';
  await seedEdge(runtime.db, population.map((count, wave) => [wave, count]));
  await saveReport(evidenceName, await scenario(runtime.origin, { edge: true }, evidenceName));
}

async function runEdgeShared(runtime) {
  const users = 100;
  await seedEdge(runtime.db, [['shared', users]]);
  const request = requester(runtime.origin, true);
  const operator = await request('/api/auth/login', { body: admin });
  assert.equal(operator.status, 200);
  const { summary } = await measure(Array.from({ length: users }, (_, index) => index), index => request('/api/auth/login', {
    address: '203.0.113.1', body: { email: email('shared', index), password: candidatePassword },
  }));
  const metrics = await request('/api/admin/metrics', { cookie: operator.cookie });
  const report = { database: 'd1-local', transport: 'http1-one-connection-per-request', users, loginBurst: summary, metricsStatus: metrics.status, final: metrics.body };
  console.log(JSON.stringify({ sharedAddress: summary }));
  try {
    assert.deepEqual(summary.status, { 200: 30, '429 rate_limit': 70 });
    assert.equal(metrics.status, 200);
    assert.equal(metrics.body.traffic.throttled, 70);
    assert.equal(metrics.body.traffic.errors, 0);
    assert.equal(metrics.body.authentication.waitingLogins, 0);
  } catch (error) {
    await saveReport('admin-edge-shared-ip-failed', report);
    throw error;
  }
  await saveReport('admin-edge-shared-ip', report);
}

async function run() {
  const baseUrl = process.env.CERTIPREP_LOAD_POSTGRES_URL;
  const fixture = baseUrl && await createPostgresFixture(baseUrl, 'load');
  const evidenceName = fixture ? 'admin-postgres-load' : 'admin-queue-load';
  let folder;
  let child;
  try {
    if (!fixture) folder = await mkdtemp(join(tmpdir(), 'certiprep-local-load-'));
    const databasePath = folder && join(folder, 'load.sqlite');
    child = fork(fileURLToPath(import.meta.url), ['--server', databasePath ?? ''], { env: {
      ...process.env, CERTIPREP_LOAD_FIXTURE_URL: fixture ? fixture.url : '',
      CERTIPREP_TRUST_PROXY_ADDRESS: '127.0.0.1', CERTIPREP_ORIGIN: '',
      CERTIPREP_TRACE_HTTP_ENDPOINT: '', CERTIPREP_TRACE_LOG: '0', CERTIPREP_BROWSER_TEST: '0',
    } });
    await mkdir('test-results', { recursive: true });
    const [port] = await Promise.race([once(child, 'message'), once(child, 'exit').then(([code]) => { throw new Error(`Load server exited (${code}).`); })]);
    const report = await scenario(`http://127.0.0.1:${port}`, { databasePath, postgresUrl: fixture?.url }, evidenceName);
    await saveReport(evidenceName, report);
  } finally {
    try {
      if (child?.connected) {
        const exited = once(child, 'exit');
        child.send('stop');
        const [code] = await exited;
        assert.equal(code, 0, 'Load server did not shut down cleanly.');
      }
    } finally {
      if (fixture) await fixture.close();
      if (folder) {
        const target = await realpath(folder);
        assert.equal(dirname(target), await realpath(tmpdir()));
        assert.ok(basename(target).startsWith('certiprep-local-load-'));
        await rm(target, { recursive: true, force: true });
      }
    }
  }
}

if (process.argv[2] === '--server') await server();
else if (process.argv[2] === '--edge') await runEdge();
else await run();
