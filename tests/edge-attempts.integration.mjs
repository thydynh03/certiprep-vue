import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createLocalMiniflare } from '../scripts/miniflare-local.mjs';
import { openEdgeAttempts } from '../edge/attempts.mjs';

const schemaUrl = new URL('../edge/migrations/0001_schema.sql', import.meta.url);
const traceId = '12345678901234567890123456789012';

test('D1 preserves attempt ownership, revisions, atomic audit and terminal results', async t => {
  const runtime = createLocalMiniflare({
    modules: true,
    script: 'export default { fetch() { return new Response(null, { status: 204 }); } };',
    d1Databases: ['DB'],
  });
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  const schema = (await readFile(schemaUrl, 'utf8')).trim();
  await db.batch(schema.split(/;\s*(?=CREATE|$)/).filter(Boolean).map(sql => db.prepare(sql)));
  const candidate = { id: 'candidate', displayName: 'Concurrent candidate' };
  const other = { id: 'other', displayName: 'Other candidate' };
  const exam = { examId: 'demo', delivery: 'onvue', agreement: true };
  let stamp = Date.now();
  const service = openEdgeAttempts(db, { now: () => stamp });
  await db.batch([candidate, other].map(({ id, displayName }) => db.prepare(`INSERT INTO users
    (id, email, display_name, password_hash, role, status, created_at)
    VALUES (?, ?, ?, 'test-only', 'candidate', 'active', ?)`).bind(id, `${id}@example.test`, displayName, stamp)));

  const starts = await Promise.all(Array.from({ length: 8 }, () => service.start(candidate, exam, traceId)));
  const first = starts[0];
  assert.ok(starts.every(attempt => attempt.id === first.id));
  assert.ok(first.questions.every(question => !('answer' in question) && !('explanation' in question)));
  await assert.rejects(service.get(other.id, first.id), { code: 'attempt_not_found' });
  await assert.rejects(service.submit(other.id, first.id, { revision: first.revision }), { code: 'attempt_not_found' });

  const mutations = await Promise.allSettled([true, false].map(flagged => service.act(candidate.id, first.id, {
    type: 'flag', questionId: first.questions[0].id, flagged, revision: first.revision,
  }, { progressOnly: true })));
  const saved = mutations.find(result => result.status === 'fulfilled')?.value;
  assert.equal(saved.revision, first.revision + 1);
  assert.equal(Object.hasOwn(saved, 'questions'), false);
  assert.deepEqual(mutations.filter(result => result.status === 'rejected').map(result => result.reason.code), ['revision_conflict']);

  await db.prepare(`CREATE TRIGGER reject_submission BEFORE INSERT ON audit_log
    WHEN NEW.action = 'attempt.submitted' BEGIN SELECT RAISE(ABORT, 'Audit failure fixture'); END`).run();
  await assert.rejects(service.submit(candidate.id, first.id, { revision: saved.revision }, traceId), /Audit failure fixture/);
  assert.equal((await service.get(candidate.id, first.id)).revision, saved.revision);
  await db.prepare('DROP TRIGGER reject_submission').run();

  const reports = await Promise.all(Array.from({ length: 4 }, () =>
    service.submit(candidate.id, first.id, { revision: saved.revision }, traceId)));
  assert.ok(reports.every(report => report.status === 'submitted' && report.revision === saved.revision + 1));
  const attemptHistory = await service.history(candidate.id);
  const legacy = { ...attemptHistory[0], id: 'legacy' };
  assert.deepEqual(await service.importLegacy(candidate.id, [legacy]), { imported: 1 });
  assert.deepEqual(await service.importLegacy(candidate.id, [legacy]), { imported: 0 });
  assert.deepEqual(await service.history(other.id), []);

  const second = await service.start(candidate, exam, traceId);
  stamp = second.attempt.deadline + 1;
  const [active, history, expired] = await Promise.all([
    service.active(candidate.id, traceId), service.history(candidate.id, traceId), service.get(candidate.id, second.id, traceId),
  ]);
  assert.equal(active, null);
  assert.ok(history.some(item => item.id === second.id && item.status === 'expired'));
  assert.ok(history.some(item => item.id === 'legacy' && item.source === 'legacy'));
  assert.equal(expired.status, 'expired');
  assert.equal(expired.attempt.completedAt, second.attempt.deadline);
  const audit = await db.prepare('SELECT action, trace_id FROM audit_log ORDER BY id').all();
  assert.deepEqual(audit.results, [
    { action: 'attempt.started', trace_id: traceId }, { action: 'attempt.submitted', trace_id: traceId },
    { action: 'attempt.started', trace_id: traceId }, { action: 'attempt.expired', trace_id: traceId },
  ]);
});
