import assert from 'node:assert/strict';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { importSqliteToPostgres } from '../scripts/import-sqlite-postgres.mjs';
import { createPostgresFixture } from '../scripts/postgres-fixture.mjs';
import { openAccounts } from '../server/accounts.mjs';
import { openAdministration } from '../server/admin.mjs';
import { openAttempts } from '../server/attempts.mjs';
import { openPostgresAccounts } from '../server/postgres-accounts.mjs';
import { openPostgresAdministration } from '../server/postgres-admin.mjs';
import { openPostgresAttempts } from '../server/postgres-attempts.mjs';
import { createPostgresPool } from '../server/postgres-db.mjs';

const fixtureUrl = process.env.CERTIPREP_TEST_DATABASE_URL;
const now = () => 1_760_000_000_000;
const profile = { email: 'import@example.test', displayName: 'Import Candidate', password: 'import-fixture-password' };
const exam = { examId: 'demo', delivery: 'onvue', agreement: true };
const traceId = '0123456789abcdef0123456789abcdef';

async function openFixture(t) {
  const tempRoot = await realpath(tmpdir());
  const prefix = 'certiprep-import-';
  const directory = await mkdtemp(join(tempRoot, prefix));
  const sourcePath = join(directory, 'source.sqlite');
  let fixture;
  let pool;
  let accounts;
  t.after(async () => {
    accounts?.close();
    try { await pool?.end(); }
    finally {
      try { await fixture?.close(); }
      finally {
        const resolved = await realpath(directory);
        assert.equal(dirname(resolved), tempRoot);
        assert.ok(basename(resolved).startsWith(prefix));
        await rm(resolved, { recursive: true });
      }
    }
  });
  fixture = await createPostgresFixture(fixtureUrl, 'import');
  pool = createPostgresPool(fixture.url);
  accounts = openAccounts(sourcePath, { now });
  const attempts = openAttempts(accounts.db, { now });
  const administration = openAdministration(accounts.db, { now });
  const transfer = filename => importSqliteToPostgres({ sourcePath, backupPath: join(directory, filename), postgresUrl: fixture.url });
  return { directory, sourcePath, pool, accounts, attempts, administration, transfer };
}

test('imports a live SQLite snapshot, verifies rows and rejects changes without overwriting the target', { skip: !fixtureUrl }, async t => {
  const { directory, sourcePath, pool, accounts, attempts, administration, transfer } = await openFixture(t);
  await accounts.register(profile);
  administration.promoteLocal(profile.email);
  const { user, sessionId } = await accounts.login(profile);
  const first = attempts.start(user, exam);
  const submitted = attempts.submit(user.id, first.id, { revision: first.revision });
  const current = attempts.start(user, exam);
  const active = attempts.act(user.id, current.id, { revision: current.revision, type: 'flag', questionId: 'demo-1', flagged: true });
  const [verified] = attempts.history(user.id);
  assert.deepEqual(attempts.importLegacy(user.id, [{ ...verified, id: 'import-legacy', date: verified.date - 1 }]), { imported: 1 });
  accounts.db.prepare(`UPDATE legacy_results SET summary_json = json_set(summary_json, '$.precisionProbe', json(?))`).run('9.007199254740992e15');
  const history = attempts.history(user.id);
  accounts.db.prepare(`INSERT INTO audit_log (id, at, actor_id, action, target_id, outcome, trace_id, detail_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(47, now(), user.id, 'attempt.activated', active.id, 'success', traceId, '{"z":[{"c":true,"a":false}],"a":null}');
  const sourceBefore = await readFile(sourcePath);
  const walBefore = await readFile(`${sourcePath}-wal`);

  const results = await Promise.all([transfer('backup.sqlite'), transfer('retry.sqlite')]);
  assert.deepEqual(results.map(result => result.status).sort(), ['already_imported', 'imported']);
  for (const result of results) assert.deepEqual(result.counts, { users: 1, sessions: 1, attempts: 2, legacy_results: 1, audit_log: 2 });
  const backupPath = join(directory, 'backup.sqlite');
  if (process.platform !== 'win32') assert.equal((await stat(backupPath)).mode & 0o777, 0o600);
  const backupBefore = await readFile(backupPath);
  await assert.rejects(transfer('backup.sqlite'), { code: 'backup_exists' });
  await assert.rejects(transfer('source.sqlite'), { code: 'backup_exists' });
  assert.deepEqual(await readFile(backupPath), backupBefore);
  assert.deepEqual(await readFile(sourcePath), sourceBefore);
  assert.deepEqual(await readFile(`${sourcePath}-wal`), walBefore);
  const saved = new DatabaseSync(backupPath, { readOnly: true });
  try { assert.equal(saved.prepare('SELECT COUNT(*) AS count FROM attempts').get().count, 2); }
  finally { saved.close(); }

  await pool.query('UPDATE certiprep.users SET display_name = $1 WHERE id = $2', ['Changed in PostgreSQL', user.id]);
  await assert.rejects(transfer('conflict.sqlite'), { code: 'target_conflict' });
  const { rows: [conflicting] } = await pool.query('SELECT display_name FROM certiprep.users WHERE id = $1', [user.id]);
  assert.equal(conflicting.display_name, 'Changed in PostgreSQL');
  await pool.query('UPDATE certiprep.users SET display_name = $1 WHERE id = $2', [profile.displayName, user.id]);
  const replacePrecision = value => pool.query(`UPDATE certiprep.legacy_results
    SET summary_json = jsonb_set(summary_json, '{precisionProbe}', $1::jsonb)`, [value]);
  await replacePrecision('9007199254740993');
  await assert.rejects(transfer('precision-conflict.sqlite'), { code: 'target_conflict' });
  await replacePrecision('9007199254740992');

  const destinationAccounts = openPostgresAccounts(pool, { now });
  t.after(() => destinationAccounts.close());
  const destinationAttempts = openPostgresAttempts(pool, { now });
  assert.deepEqual(await destinationAccounts.getSession(sessionId), user);
  assert.deepEqual(await destinationAttempts.active(user.id), active);
  assert.deepEqual(await destinationAttempts.get(user.id, submitted.id), submitted);
  assert.deepEqual(await destinationAttempts.history(user.id), history);
  const { rows: [importedAudit] } = await pool.query('SELECT at, trace_id, target_id, detail_json FROM certiprep.audit_log WHERE id = 47');
  assert.deepEqual(importedAudit, { at: now(), trace_id: traceId, target_id: active.id, detail_json: { a: null, z: [{ a: false, c: true }] } });
  const destinationAdmin = openPostgresAdministration(pool, { now });
  assert.equal(await destinationAdmin.record({ actorId: user.id, action: 'audit.verified', outcome: 'success' }), 48);
  const loggedIn = await destinationAccounts.login(profile);
  assert.deepEqual(loggedIn.user, user);
  assert.deepEqual(await destinationAccounts.getSession(loggedIn.sessionId), user);
});

test('leaves an empty target unchanged when a later import table rejects a value', { skip: !fixtureUrl }, async t => {
  const { pool, accounts, transfer } = await openFixture(t);
  await accounts.register(profile);
  accounts.db.prepare(`INSERT INTO audit_log (at, action, outcome, detail_json) VALUES (?, ?, ?, ?)`).run(
    now(), 'audit.fixture', 'success', JSON.stringify({ value: '\u0000' }),
  );
  await assert.rejects(transfer('rollback.sqlite'), { code: '22P05' });
  const { rows: [counts] } = await pool.query(`SELECT
    (SELECT COUNT(*) FROM certiprep.users) AS users,
    (SELECT COUNT(*) FROM certiprep.sessions) AS sessions,
    (SELECT COUNT(*) FROM certiprep.audit_log) AS audit_log`);
  assert.deepEqual(counts, { users: 0, sessions: 0, audit_log: 0 });
  const destinationAdmin = openPostgresAdministration(pool, { now });
  assert.equal(await destinationAdmin.record({ action: 'audit.verified', outcome: 'success' }), 1);
});
