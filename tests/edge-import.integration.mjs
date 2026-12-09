import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { openEdgeAdministration } from '../edge/admin.mjs';
import { openEdgeAttempts } from '../edge/attempts.mjs';
import { openEdgeLocal } from '../scripts/edge-local.mjs';
import { importSqliteToD1 } from '../scripts/import-sqlite-d1.mjs';
import { openAccounts } from '../server/accounts.mjs';
import { openAdministration } from '../server/admin.mjs';
import { openAttempts } from '../server/attempts.mjs';

const profile = { email: 'edge-import@example.test', displayName: 'Import Candidate', password: 'edge-fixture-password' };
const exam = { examId: 'demo', delivery: 'onvue', agreement: true };
const traceId = '0123456789abcdef0123456789abcdef';

async function openFixture(t) {
  const root = await realpath(tmpdir());
  const prefix = 'certiprep-d1-import-';
  const directory = await mkdtemp(join(root, prefix));
  const statePath = join(directory, 'target');
  const sourcePath = join(directory, 'source.sqlite');
  const now = () => stamp;
  const stamp = Date.now();
  let accounts;
  let runtime;
  t.after(async () => {
    try {
      accounts?.close();
      await runtime?.close();
    } finally {
      const resolved = await realpath(directory);
      assert.equal(dirname(resolved), root);
      assert.ok(basename(resolved).startsWith(prefix));
      await rm(resolved, { recursive: true });
    }
  });
  accounts = openAccounts(sourcePath, { now });
  const attempts = openAttempts(accounts.db, { now });
  const administration = openAdministration(accounts.db, { now });
  runtime = await openEdgeLocal({ statePath, assets: false });
  return {
    directory, sourcePath, accounts, attempts, administration, now,
    get db() { return runtime.db; },
    get origin() { return runtime.origin; },
    transfer(filename) {
      return importSqliteToD1({ db: runtime.db, sourcePath, backupPath: join(directory, filename) });
    },
    async restart() {
      await runtime.close();
      runtime = undefined;
      runtime = await openEdgeLocal({ statePath, assets: false });
    },
  };
}

test('imports a live SQLite snapshot into persistent D1, with exact rows and safe repeat and conflicts', async t => {
  const fixture = await openFixture(t);
  const { directory, sourcePath, now, attempts, accounts, administration, db } = fixture;
  await accounts.register(profile);
  administration.promoteLocal(profile.email);
  const { user, sessionId } = await accounts.login(profile);
  const first = attempts.start(user, exam);
  const submitted = attempts.submit(user.id, first.id, { revision: first.revision });
  const current = attempts.start(user, exam);
  const active = attempts.act(user.id, current.id, { revision: current.revision, type: 'flag', questionId: 'demo-1', flagged: true });
  const [verified] = attempts.history(user.id);
  assert.deepEqual(attempts.importLegacy(user.id, [{ ...verified, id: 'import-legacy', date: verified.date - 1 }]), { imported: 1 });
  const history = attempts.history(user.id);
  const detail = '{"z":[{"c":true,"a":false}],"a":null,"number":9007199254740993}';
  accounts.db.prepare(`INSERT INTO audit_log (id, at, actor_id, action, target_id, outcome, trace_id, detail_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(47, now(), user.id, 'attempt.activated', active.id, 'success', traceId, detail);
  const [sourceBefore, walBefore] = await Promise.all([readFile(sourcePath), readFile(`${sourcePath}-wal`)]);

  const results = await Promise.all([fixture.transfer('backup.sqlite'), fixture.transfer('retry.sqlite')]);
  assert.deepEqual(results.map(result => result.status).sort(), ['already_imported', 'imported']);
  for (const result of results) assert.deepEqual(result.counts, { users: 1, sessions: 1, attempts: 2, legacy_results: 1, audit_log: 2 });
  const backupPath = join(directory, 'backup.sqlite');
  if (process.platform !== 'win32') assert.equal((await stat(backupPath)).mode & 0o777, 0o600);
  const backupBefore = await readFile(backupPath);
  await assert.rejects(fixture.transfer('backup.sqlite'), { code: 'backup_exists' });
  await assert.rejects(fixture.transfer('source.sqlite'), { code: 'backup_exists' });
  assert.deepEqual(await readFile(backupPath), backupBefore);
  assert.deepEqual(await readFile(sourcePath), sourceBefore);
  assert.deepEqual(await readFile(`${sourcePath}-wal`), walBefore);

  await db.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind('Changed target', user.id).run();
  await assert.rejects(fixture.transfer('conflict.sqlite'), { code: 'target_conflict' });
  assert.equal(await db.prepare('SELECT display_name FROM users WHERE id = ?').bind(user.id).first('display_name'), 'Changed target');
  await db.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(profile.displayName, user.id).run();

  await fixture.restart();
  const edgeAttempts = openEdgeAttempts(fixture.db, { now });
  assert.deepEqual(await edgeAttempts.active(user.id), active);
  assert.deepEqual(await edgeAttempts.get(user.id, submitted.id), submitted);
  assert.deepEqual(await edgeAttempts.history(user.id), history);
  const importedAudit = await fixture.db.prepare('SELECT at, trace_id, target_id, detail_json FROM audit_log WHERE id = 47').first();
  assert.deepEqual(importedAudit, { at: now(), trace_id: traceId, target_id: active.id, detail_json: detail });
  const edgeAdmin = openEdgeAdministration(fixture.db, { now });
  assert.equal(await edgeAdmin.record({ actorId: user.id, action: 'audit.verified', outcome: 'success' }), 48);

  const existingSession = await fetch(`${fixture.origin}/api/auth/session`, {
    headers: { Cookie: `certiprep-session=${sessionId}` },
  });
  assert.deepEqual(await existingSession.json(), { user });
  const login = await fetch(`${fixture.origin}/api/auth/login`, {
    method: 'POST', headers: { Origin: fixture.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(profile),
  });
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { user });
});

test('rolls back all tables and the import guard when a late D1 write fails', async t => {
  const fixture = await openFixture(t);
  const { accounts, db, now } = fixture;
  await accounts.register(profile);
  accounts.db.prepare("INSERT INTO audit_log (at, action, outcome) VALUES (?, 'audit.fixture', 'success')").run(now());
  await db.prepare(`CREATE TRIGGER reject_test_audit BEFORE INSERT ON audit_log
    WHEN NEW.action = 'audit.fixture' BEGIN SELECT RAISE(ABORT, 'Fixture audit failure'); END`).run();

  await assert.rejects(fixture.transfer('rollback.sqlite'), /Fixture audit failure/);
  const counts = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM sessions) AS sessions,
    (SELECT COUNT(*) FROM audit_log) AS audit_log,
    (SELECT COUNT(*) FROM edge_imports) AS edge_imports`).first();
  assert.deepEqual(counts, { users: 0, sessions: 0, audit_log: 0, edge_imports: 0 });
  await db.prepare('DROP TRIGGER reject_test_audit').run();
  assert.equal((await fixture.transfer('recovered.sqlite')).status, 'imported');
});
