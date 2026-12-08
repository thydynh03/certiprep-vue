import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openAccounts } from '../server/accounts.mjs';
import { openAdministration } from '../server/admin.mjs';

test('audit rows are append-only and discard unrelated data', () => {
  const accounts = openAccounts(':memory:');
  try {
    const admin = openAdministration(accounts.db, { now: () => 1_760_000_000_000 });
    const traceId = '3d575daaba354f9faac308969050af07';
    const id = admin.record({ actorId: 'fixture-user', action: 'admin.account_changed', outcome: 'success', traceId, detail: { role: 'admin', status: 'invalid', note: 'unrelated fixture text' } });
    assert.deepEqual(admin.overview().events, [{ id, at: 1_760_000_000_000, actorId: 'fixture-user', action: 'admin.account_changed', outcome: 'success', traceId, detail: { role: 'admin' } }]);
    assert.throws(() => accounts.db.prepare("UPDATE audit_log SET outcome = 'denied' WHERE id = ?").run(id), /append-only/);
    assert.throws(() => accounts.db.prepare('DELETE FROM audit_log WHERE id = ?').run(id), /append-only/);
    assert.throws(() => accounts.db.prepare("INSERT OR REPLACE INTO audit_log (id, at, action, outcome) VALUES (?, 1, 'admin.account_changed', 'denied')").run(id), /append-only/);
  } finally { accounts.close(); }
});

test('search finds older accounts case-insensitively without treating punctuation as patterns', () => {
  const accounts = openAccounts(':memory:');
  try {
    const admin = openAdministration(accounts.db);
    const insert = accounts.db.prepare("INSERT INTO users (id,email,display_name,password_hash,role,created_at) VALUES (?, ?, ?, 'fixture-digest', 'candidate', ?)");
    insert.run('old-account', 'old.account@example.test', 'An Đỗ 100%', 0);
    for (let index = 1; index <= 200; index++) insert.run(`fixture-${index}`, `fixture-${index}@example.test`, `Fixture ${index}`, index);
    assert.equal(admin.overview().users.length, 200);
    assert.ok(!admin.overview().users.some(user => user.id === 'old-account'));
    assert.deepEqual(admin.overview('đỖ 100%').users.map(user => user.id), ['old-account']);
    assert.deepEqual(admin.overview('OLD.ACCOUNT@EXAMPLE').users.map(user => user.id), ['old-account']);
    assert.equal(admin.overview('_').users.length, 0);
    assert.throws(() => admin.overview('x'.repeat(101)), { status: 400 });
  } finally { accounts.close(); }
});

test('keyset pages do not repeat accounts with the same creation timestamp', () => {
  const accounts = openAccounts(':memory:');
  try {
    const admin = openAdministration(accounts.db);
    const insert = accounts.db.prepare("INSERT INTO users (id,email,display_name,password_hash,role,created_at) VALUES (?, ?, 'Fixture', 'fixture-digest', 'candidate', 1000)");
    for (const name of ['u1', 'u2', 'u3']) insert.run(name, `${name}@example.test`);
    for (const action of ['auth.registered', 'admin.account_changed', 'attempt.started']) admin.record({ action, outcome: 'success' });
    const first = admin.overview('', { pageSize: 2, activityOnly: true });
    assert.deepEqual(first.users.map(user => user.id), ['u3', 'u2']);
    assert.deepEqual(first.events.map(event => event.action), ['attempt.started', 'auth.registered']);
    const second = admin.overview('', { pageSize: 2, usersBefore: first.nextUsers });
    assert.deepEqual(second.users.map(user => user.id), ['u1']);
    assert.equal(second.nextUsers, null);
  } finally { accounts.close(); }
});

test('local promotion preserves login credentials and revokes the old candidate session', async () => {
  const accounts = openAccounts(':memory:');
  try {
    const admin = openAdministration(accounts.db);
    const credentials = { email: 'promote@example.test', displayName: 'Promotion fixture', password: 'local-promotion-fixture' };
    const { sessionId } = await accounts.register(credentials);
    assert.equal(admin.promoteLocal(credentials.email).role, 'admin');
    assert.equal(accounts.getSession(sessionId), null);
    assert.equal((await accounts.login(credentials)).user.role, 'admin');
    admin.promoteLocal(credentials.email);
    assert.equal(admin.overview().events.filter(event => event.action === 'admin.promoted_locally').length, 1);
  } finally { accounts.close(); }
});
