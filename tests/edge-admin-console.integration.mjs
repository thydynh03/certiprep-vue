import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createLocalMiniflare } from '../scripts/miniflare-local.mjs';
import { openEdgeAdministration } from '../edge/admin.mjs';
import { applyEdgeMigrations, openEdgeLocal } from '../scripts/edge-local.mjs';
import { sessionDigest } from '../server/account-domain.mjs';

const insertUser = `INSERT INTO users(id,email,display_name,password_hash,role,status,created_at)
  VALUES (?, ?, ?, 'fixture', ?, ?, ?)`;

test('D1 admin migration indexes existing and new names and keeps filtered cursors stable', async t => {
  const runtime = createLocalMiniflare({ modules: true, script: 'export default { fetch() { return new Response(null); } }',
    d1Databases: { DB: 'edge-admin-migration-fixture' } });
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  const baseSchema = (await readFile(new URL('../edge/migrations/0001_schema.sql', import.meta.url), 'utf8')).trim();
  await db.batch(baseSchema.split(/;\s*(?=CREATE|$)/).filter(Boolean).map(sql => db.prepare(sql)));
  await db.prepare(insertUser).bind('existing', 'an@example.test', 'Lê Ngọc An', 'candidate', 'active', 1).run();
  await applyEdgeMigrations(db);
  await applyEdgeMigrations(db);
  const admin = openEdgeAdministration(db);
  const { users: [{ id }] } = await admin.overview('Ngọ', { view: 'users' });
  assert.equal(id, 'existing');
  await db.batch(Array.from({ length: 100 }, (_, batch) => {
    const values = Array.from({ length: 15 }, (_, item) => {
      const index = batch * 15 + item;
      return [`fixture-${index}`, `member-${index}@example.test`, `Member ${index}`, 'candidate', index % 2 ? 'active' : 'disabled', index + 3];
    });
    return db.prepare(`INSERT INTO users(id,email,display_name,password_hash,role,status,created_at)
      VALUES ${values.map(() => "(?, ?, ?, 'fixture', ?, ?, ?)").join(',')}`).bind(...values.flat());
  }));
  const lookupReads = [];
  const measuredAdmin = openEdgeAdministration({
    prepare(sql) {
      return {
        bind(...bindings) {
          return {
            async all() {
              const result = await db.prepare(sql).bind(...bindings).all();
              lookupReads.push(result.meta.rows_read);
              return result;
            },
          };
        },
      };
    },
  });
  assert.equal((await measuredAdmin.overview('Ngọ', { view: 'users', pageSize: 8 })).users[0].id, 'existing');
  assert.equal(lookupReads.length, 1);
  assert.ok(lookupReads[0] < 150, `Rare indexed search read ${lookupReads[0]} of 1501 rows`);
  const first = await admin.overview('member-', { view: 'users', pageSize: 8, role: 'candidate', status: 'disabled' });
  const second = await admin.overview('member-', { view: 'users', pageSize: 8, role: 'candidate', status: 'disabled', usersBefore: first.nextUsers });
  assert.equal(first.users.length, 8);
  assert.equal(new Set([...first.users, ...second.users].map(user => user.id)).size, 16);
  assert.ok([...first.users, ...second.users].every(user => user.status === 'disabled'));
  assert.deepEqual(first.events, []);
  assert.equal(first.nextEvents, null);
  await db.prepare("UPDATE users SET display_name = 'Updated Admin' WHERE id = 'existing'").run();
  assert.equal((await admin.overview('Ngọ')).users.length, 0);
  assert.equal((await admin.overview('updated')).users[0].id, 'existing');
  await db.prepare("DELETE FROM users WHERE id = 'existing'").run();
  assert.equal((await admin.overview('updated')).users.length, 0);
});

test('Edge admin API scopes attempt inspection and audit filters to administrators', async t => {
  const runtime = await openEdgeLocal({ assets: false, synthetic: true });
  t.after(() => runtime.close());
  const { db, origin } = runtime;
  const stamp = Date.now();
  const traceId = '98765432101234567890123456789012';
  const adminToken = Buffer.alloc(32, 11).toString('base64url');
  const candidateToken = Buffer.alloc(32, 22).toString('base64url');
  await db.batch([
    db.prepare(insertUser).bind('admin-ops', 'admin-ops@example.test', 'Audit Administrator', 'admin', 'active', stamp),
    db.prepare(insertUser).bind('candidate-ops', 'candidate-ops@example.test', 'Exam Candidate', 'candidate', 'active', stamp),
    ...[['admin-ops', adminToken], ['candidate-ops', candidateToken]].map(([user, token]) =>
      db.prepare('INSERT INTO sessions(id_hash,user_id,created_at,expires_at) VALUES (?, ?, ?, ?)').bind(sessionDigest(token), user, stamp, stamp + 600_000)),
    ...['attempt-one', 'attempt-two', 'attempt-expired'].map((id, index) => db.prepare(`
      INSERT INTO attempts (id, user_id, content_version, strict, deadline, status, state_json, config_json, questions_json, score_json, completed_at)
      VALUES (?, 'candidate-ops', 'fixture', 0, ?, ?, ?, '{"id":"aws-demo"}', ?, ?, ?)
    `).bind(id, index === 2 ? stamp - 1000 : stamp + 60_000, index === 2 ? 'active' : 'submitted',
      JSON.stringify({ startedAt: stamp + index, delivery: 'center', answers: { confidential: 42 } }),
      JSON.stringify([{ secret: 'never returned' }]), index === 2 ? null : '{"scaled":850,"passed":true}', index === 2 ? null : stamp)),
  ]);
  const admin = openEdgeAdministration(db);
  await admin.record({ actorId: 'admin-ops', targetId: 'candidate-ops', action: 'admin.account_changed', outcome: 'success', traceId });
  await admin.record({ actorId: 'admin-ops', action: 'admin.access_denied', outcome: 'denied' });
  const request = (path, token) => fetch(origin + path, { headers: token ? { Cookie: `certiprep-session=${token}` } : undefined });
  assert.equal((await request('/api/admin/attempts')).status, 401);
  assert.equal((await request('/api/admin/attempts/attempt-one', candidateToken)).status, 403);
  assert.equal((await request('/api/admin/attempts/does-not-exist', adminToken)).status, 404);
  assert.equal((await request('/api/admin/attempts?before=invalid', adminToken)).status, 400);
  assert.equal((await request('/api/admin/overview?trace=bad', adminToken)).status, 400);
  assert.deepEqual((await (await request('/api/admin/access', adminToken)).json()).features, { operationsConsole: true });
  const first = await (await request('/api/admin/attempts?status=submitted&q=aws-demo&limit=1', adminToken)).json();
  const nextPage = await (await request(`/api/admin/attempts?status=submitted&q=candidate-ops%40example.test&limit=1&before=${first.nextAttempts}`, adminToken)).json();
  assert.deepEqual([...first.attempts, ...nextPage.attempts].map(attempt => attempt.id), ['attempt-two', 'attempt-one']);
  assert.equal(nextPage.nextAttempts, null);
  const detailText = await (await request('/api/admin/attempts/attempt-one', adminToken)).text();
  assert.doesNotMatch(detailText, /confidential|never returned|questions|answers/);
  assert.equal(JSON.parse(detailText).attempt.score, 850);
  const expired = (await (await request('/api/admin/attempts?q=attempt-expired&status=expired', adminToken)).json()).attempts[0];
  assert.equal(expired.status, 'expired');
  assert.equal(expired.score, null);
  const log = await (await request(`/api/admin/overview?view=audit&trace=${traceId}&action=admin.account_changed&outcome=success`, adminToken)).json();
  assert.deepEqual(log.users, []);
  assert.equal(log.events.length, 1);
  assert.equal(log.events[0].actorName, 'Audit Administrator');
  assert.equal(log.events[0].targetName, 'Exam Candidate');
});
