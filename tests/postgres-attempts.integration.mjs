import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createPostgresFixture } from '../scripts/postgres-fixture.mjs';
import { createPostgresPool } from '../server/postgres-db.mjs';
import { openPostgresAttempts } from '../server/postgres-attempts.mjs';

const connectionString = process.env.CERTIPREP_TEST_DATABASE_URL;
const exam = { examId: 'demo', delivery: 'onvue', agreement: true };

test('PostgreSQL serializes concurrent starts, competing revisions, and expiry', { skip: !connectionString }, async t => {
  const fixture = await createPostgresFixture(connectionString, 'attempts');
  const pool = createPostgresPool(fixture.url);
  const candidate = { id: randomUUID(), displayName: 'Concurrent Candidate' };
  const other = { id: randomUUID(), displayName: 'Other Candidate' };
  t.after(async () => {
    try { await pool.end(); }
    finally { await fixture.close(); }
  });
  await pool.query(`INSERT INTO users(id, email, display_name, password_hash, role, status, created_at)
    VALUES ($1, $2, $3, 'test-only', 'candidate', 'active', $4), ($5, $6, $7, 'test-only', 'candidate', 'active', $4)`,
  [candidate.id, `${candidate.id}@example.test`, candidate.displayName, Date.now(), other.id, `${other.id}@example.test`, other.displayName]);

  const events = [];
  let stamp = Date.now();
  let rejectSubmission = false;
  const service = openPostgresAttempts(pool, {
    now: () => stamp,
    async onTransition(event, client) {
      const { rows: [row] } = await client.query('SELECT status FROM attempts WHERE id = $1', [event.attemptId]);
      assert.equal(row.status, event.status);
      if (rejectSubmission && event.status === 'submitted') throw new Error('Audit failure fixture');
      events.push(event);
    },
  });

  const starts = await Promise.all(Array.from({ length: 8 }, () => service.start(candidate, exam)));
  const first = starts[0];
  assert.ok(starts.every(attempt => attempt.id === first.id));
  assert.equal(events.filter(event => event.status === 'active').length, 1);
  assert.ok(first.questions.every(question => !('answer' in question) && !('explanation' in question)));
  await assert.rejects(service.get(other.id, first.id), { code: 'attempt_not_found' });
  await assert.rejects(service.submit(other.id, first.id, { revision: first.revision }), { code: 'attempt_not_found' });

  const actions = await Promise.allSettled([true, false].map(flagged => service.act(candidate.id, first.id, {
    type: 'flag', questionId: first.questions[0].id, flagged, revision: first.revision,
  })));
  const winner = actions.find(result => result.status === 'fulfilled')?.value;
  assert.equal(winner.revision, first.revision + 1);
  assert.deepEqual(actions.filter(result => result.status === 'rejected').map(result => result.reason.code), ['revision_conflict']);

  rejectSubmission = true;
  await assert.rejects(service.submit(candidate.id, first.id, { revision: winner.revision }), /Audit failure fixture/);
  assert.equal((await service.get(candidate.id, first.id)).revision, winner.revision);
  rejectSubmission = false;
  const reports = await Promise.all(Array.from({ length: 4 }, () => service.submit(candidate.id, first.id, { revision: winner.revision })));
  assert.ok(reports.every(report => report.status === 'submitted' && report.revision === winner.revision + 1));
  assert.equal(events.filter(event => event.status === 'submitted').length, 1);
  assert.deepEqual(await service.history(other.id), []);

  const second = await service.start(candidate, exam);
  stamp = second.attempt.deadline + 1;
  const [active, history, report] = await Promise.all([service.active(candidate.id), service.history(candidate.id), service.get(candidate.id, second.id)]);
  assert.equal(active, null);
  assert.ok(history.some(item => item.id === second.id && item.status === 'expired'));
  assert.equal(report.status, 'expired');
  assert.equal(report.attempt.completedAt, second.attempt.deadline);
  assert.equal(events.filter(event => event.status === 'expired').length, 1);
});
