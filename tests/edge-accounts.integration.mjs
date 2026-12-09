import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalMiniflare } from '../scripts/miniflare-local.mjs';
import { openEdgeAccounts } from '../edge/accounts.mjs';
import { openEdgeAdministration, readEdgeAdminMetrics } from '../edge/admin.mjs';
import { openAccounts } from '../server/accounts.mjs';
import { applyEdgeMigrations } from '../scripts/edge-local.mjs';

const fixturePassword = 'edge-fixture-password';
const profile = (email, displayName) => ({ email, displayName, password: fixturePassword });
const fixtureSecurity = { rateLimit: async () => {}, runHash: work => work() };

test('D1 accounts preserve existing passwords and atomically revoke sessions with administrator changes', async t => {
  const runtime = createLocalMiniflare({
    modules: true, script: 'export default { fetch() { return new Response(null); } }',
    d1Databases: { DB: 'certiprep-edge-accounts-fixture' },
  });
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  await applyEdgeMigrations(db);
  const accounts = openEdgeAccounts(db, { security: fixtureSecurity });
  const admin = openEdgeAdministration(db);

  const oldSQLite = openAccounts(':memory:');
  t.after(() => oldSQLite.close());
  const imported = profile('imported@example.test', 'Hà Ngô');
  await oldSQLite.register(imported);
  const row = oldSQLite.db.prepare('SELECT * FROM users').get();
  await db.prepare(`
    INSERT INTO users (id, email, display_name, password_hash, role, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(row.id, row.email, row.display_name, row.password_hash, row.role, row.status, row.created_at).run();

  const traceId = '34567890123456789012345678901234';
  const importedSession = await accounts.login(imported, 'fixture-imported', undefined, undefined, traceId);
  assert.deepEqual(await accounts.getSession(importedSession.sessionId), importedSession.user);
  await accounts.logout(importedSession.sessionId, traceId);
  assert.equal(await accounts.getSession(importedSession.sessionId), null);
  assert.equal((await admin.overview('HÀ NGÔ')).users[0].id, row.id);

  const first = profile('first@example.test', 'First administrator');
  const second = profile('second@example.test', 'Second administrator');
  const [firstUser, secondUser] = await Promise.all([accounts.bootstrapAdmin(first), accounts.bootstrapAdmin(second)]);
  const [firstSession, secondSession] = await Promise.all([accounts.login(first), accounts.login(second)]);
  const candidate = profile('candidate@example.test', 'Edge candidate');
  const candidateSession = await accounts.register(candidate, 'fixture-candidate');
  await assert.rejects(
    accounts.register(candidate, 'fixture-duplicate', candidateSession.sessionId),
    { code: 'account_conflict' },
  );
  assert.deepEqual(await accounts.getSession(candidateSession.sessionId), candidateSession.user);
  await db.prepare(`CREATE TRIGGER reject_test_audit BEFORE INSERT ON audit_log
    WHEN NEW.action = 'admin.account_changed' AND NEW.target_id = '${candidateSession.user.id}'
    BEGIN SELECT RAISE(ABORT, 'Fixture audit failure'); END`).run();
  await assert.rejects(admin.update(firstUser.id, candidateSession.user.id, { status: 'disabled' }));
  assert.deepEqual(await accounts.getSession(candidateSession.sessionId), candidateSession.user);
  const [left, right] = await Promise.allSettled([
    admin.update(firstUser.id, firstUser.id, { role: 'candidate' }, traceId),
    admin.update(secondUser.id, secondUser.id, { status: 'disabled' }, traceId),
  ]);
  assert.deepEqual([left.status, right.status].sort(), ['fulfilled', 'rejected']);
  const failure = [left, right].find(result => result.status === 'rejected');
  assert.equal(failure.reason.code, 'last_active_admin');
  const remaining = [await accounts.getSession(firstSession.sessionId), await accounts.getSession(secondSession.sessionId)];
  assert.deepEqual(remaining.filter(Boolean).map(user => user.role), ['admin']);

  const flow = (await admin.overview()).events;
  assert.equal(flow.filter(event => event.action === 'auth.signed_out' && event.traceId === traceId).length, 1);
  assert.deepEqual(flow.filter(event => event.action === 'admin.account_changed').map(event => event.outcome).sort(), ['denied', 'success']);
  assert.equal((await readEdgeAdminMetrics(db)).sessions, 2);
});
