import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openAccounts } from '../server/accounts.mjs';
import { openAttempts } from '../server/attempts.mjs';

const demo = JSON.parse(readFileSync(new URL('../src/data/exams/demo-advanced.json', import.meta.url), 'utf8'));
const exam = { examId: 'demo', delivery: 'onvue', agreement: true };
const invalid = { status: 400, code: 'invalid_attempt' };
const stale = { status: 409, code: 'revision_conflict' };

async function fixtures({ database = ':memory:', now = Date.now } = {}) {
  const accounts = openAccounts(database, { now });
  try {
    const { user: candidate } = await accounts.register({ email: 'candidate@example.test', displayName: 'Demo Candidate', password: 'candidate-fixture-password' });
    const { user: other } = await accounts.register({ email: 'other@example.test', displayName: 'Other Candidate', password: 'separate-fixture-password' });
    return { accounts, candidate, other, attempts: openAttempts(accounts.db, { now }) };
  } catch (cause) {
    accounts.close();
    throw cause;
  }
}

test('SAP-C03 persists a 65-question grade and keeps the 10 pilots private until submission', async t => {
  const { accounts, candidate, attempts } = await fixtures();
  t.after(() => accounts.close());
  const bank = JSON.parse(readFileSync(new URL('../src/data/exams/sap-c03-a.json', import.meta.url), 'utf8'));
  let snapshot = attempts.start(candidate, { ...exam, examId: 'sap-c03-a' });
  assert.equal(snapshot.questions.length, 75);
  assert.ok(snapshot.questions.every(q => !('unscored' in q || 'decisions' in q || 'answer' in q)));
  const act = input => { snapshot = attempts.act(candidate.id, snapshot.id, { revision: snapshot.revision, ...input }); };
  for (const [index, question] of snapshot.questions.entries()) {
    const item = bank.find(q => q.id === question.id);
    if (item.unscored) continue;
    if (index > 0) act({ type: 'navigate', current: index });
    act({ type: 'answer', questionId: question.id, choices: item.answer });
  }
  const report = attempts.submit(candidate.id, snapshot.id, { revision: snapshot.revision });
  assert.equal(report.score.correct, 65);
  assert.equal(report.score.scoredCount, 65);
  assert.equal(report.score.scaled, 1000);
  assert.equal(attempts.history(candidate.id)[0].percent, 100);
});

test('practice attempts reveal feedback only after answering', async t => {
  const { accounts, candidate, attempts } = await fixtures();
  t.after(() => accounts.close());
  const snapshot = attempts.start(candidate, { ...exam, mode: 'practice' });
  const { id, answer, explanation } = demo[0];
  assert.deepEqual(snapshot.revealed, {});
  const updated = attempts.act(candidate.id, snapshot.id, {
    revision: snapshot.revision, type: 'answer', questionId: id, choices: answer,
  });
  assert.deepEqual(updated.revealed, { [id]: { answer, explanation } });
});

test('keeps answers private before submission and validates choices for each supported format', async t => {
  const { accounts, candidate, other, attempts } = await fixtures();
  t.after(() => accounts.close());
  assert.throws(() => attempts.start(candidate, { ...exam, agreement: false }), invalid);
  let snapshot = attempts.start(candidate, exam);
  assert.deepEqual(attempts.catalog().find(q => q.examId === 'demo'), { examId: 'demo', count: demo.length });
  assert.equal(snapshot.status, 'active');
  assert.equal(snapshot.attempt.candidate, 'Demo Candidate');
  assert.equal(snapshot.attempt.deadline - snapshot.attempt.startedAt, 30 * 60 * 1000);
  assert.equal(attempts.start(candidate, { ...exam, examId: 'saa-c03' }).id, snapshot.id);
  assert.equal(attempts.active(other.id), null);
  assert.throws(() => attempts.get(other.id, snapshot.id), { status: 404 });
  assert.throws(() => attempts.submit(other.id, snapshot.id, { revision: 0 }), { status: 404 });
  assert.ok(snapshot.questions.every(q => !('answer' in q) && !('explanation' in q) && q.requiredAnswers > 0));
  assert.ok(!('score' in snapshot));

  const mutate = input => { snapshot = attempts.act(candidate.id, snapshot.id, { revision: snapshot.revision, ...input }); };
  assert.throws(() => mutate({ type: 'answer', questionId: 'demo-1', choices: [{ invalid: true }] }), invalid);
  assert.throws(() => mutate({ type: 'answer', questionId: 'demo-1', choices: ['ZZ'] }), invalid);
  assert.throws(() => mutate({ type: 'answer', questionId: 'demo-2', choices: ['A'] }), invalid);
  const rev = snapshot.revision;
  mutate({ type: 'flag', questionId: 'demo-1', flagged: true });
  assert.deepEqual(snapshot.attempt.flagged, ['demo-1']);
  assert.throws(() => attempts.act(candidate.id, snapshot.id, { revision: rev, type: 'flag', questionId: 'demo-1', flagged: false }), stale);
  assert.throws(() => attempts.submit(candidate.id, snapshot.id, { revision: rev }), stale);

  for (const [index, q] of demo.entries()) {
    if (index > 0) {
      if (index === 9) assert.throws(() => mutate({ type: 'navigate', current: index }), { status: 409, code: 'case_confirmation' });
      mutate({ type: 'navigate', current: index, leaveCase: index === 9 });
    }
    mutate({ type: 'answer', questionId: q.id, choices: q.answer });
  }
  assert.deepEqual(snapshot.attempt.closedCases, ['northwind']);
  assert.throws(() => mutate({ type: 'navigate', current: 7 }), invalid);
  assert.throws(() => mutate({ type: 'answer', questionId: 'demo-8', choices: ['A'] }), invalid);

  const report = attempts.submit(candidate.id, snapshot.id, { revision: snapshot.revision });
  assert.equal(report.status, 'submitted');
  assert.equal(report.score.correct, demo.length);
  assert.equal(report.score.scaled, 1000);
  assert.ok(report.questions.every(q => q.answer.length > 0));
  const retry = attempts.submit(candidate.id, snapshot.id, { revision: 0 });
  assert.equal(retry.revision, report.revision);
  assert.deepEqual(retry.score, report.score);
  assert.equal(attempts.active(candidate.id), null);
  assert.deepEqual(attempts.history(other.id), []);
  const [result] = attempts.history(candidate.id);
  assert.equal(result.source, 'server');
  assert.equal(result.status, 'submitted');
  assert.equal(result.id, report.id);
  assert.equal(result.percent, 100);
});

test('locks case study when entering review and allows a later jump out of the closed question', async t => {
  const { accounts, candidate, attempts } = await fixtures();
  t.after(() => accounts.close());
  const { id, revision } = attempts.start(candidate, exam);
  const caseStudy = attempts.act(candidate.id, id, { revision, type: 'navigate', current: 6 });
  assert.throws(() => attempts.act(candidate.id, id, { revision: caseStudy.revision, type: 'navigate', review: true }), { code: 'case_confirmation' });
  const review = attempts.act(candidate.id, id, { revision: caseStudy.revision, type: 'navigate', review: true, leaveCase: true });
  assert.deepEqual(review.attempt.closedCases, ['northwind']);
  const jump = attempts.act(candidate.id, id, { revision: review.revision, type: 'navigate', current: 5 });
  assert.equal(jump.attempt.current, 5);
  assert.throws(() => attempts.act(candidate.id, id, { revision: jump.revision, type: 'navigate', current: 6 }), invalid);
});

test('presents archived exam settings and case content and tolerates the earlier snapshot format', async t => {
  const { accounts, candidate, attempts } = await fixtures();
  t.after(() => accounts.close());
  const active = attempts.start(candidate, exam);
  const caseIndex = active.questions.findIndex(question => question.caseId === 'northwind');
  assert.equal(active.config.code, 'DEMO');
  assert.equal(active.questions[caseIndex].scenario.title, 'Northwind Field Labs');
  const saved = accounts.db.prepare('SELECT config_json, questions_json FROM attempts WHERE id = ?').get(active.id);
  const config = { ...JSON.parse(saved.config_json), title: 'Archived practice exam', passScore: 100 };
  const questions = JSON.parse(saved.questions_json);
  assert.deepEqual(questions[caseIndex].scenario, active.questions[caseIndex].scenario);

  const update = accounts.db.prepare('UPDATE attempts SET config_json = ?, questions_json = ? WHERE id = ?');
  const oldQuestions = questions.map(({ scenario, ...question }) => question);
  update.run(JSON.stringify(config), JSON.stringify(oldQuestions), active.id);
  assert.deepEqual(attempts.get(candidate.id, active.id).questions[caseIndex].scenario, active.questions[caseIndex].scenario);
  const stored = accounts.db.prepare('SELECT questions_json FROM attempts WHERE id = ?').get(active.id);
  assert.equal('scenario' in JSON.parse(stored.questions_json)[caseIndex], false);

  const scenario = { title: 'Archived case study', sections: { Overview: 'Earlier instructions still apply.' } };
  questions[caseIndex].scenario = scenario;
  update.run(JSON.stringify(config), JSON.stringify(questions), active.id);
  const report = attempts.submit(candidate.id, active.id, { revision: active.revision });
  assert.deepEqual(report.questions[caseIndex].scenario, scenario);
  assert.deepEqual(report.config, config);
  assert.equal(report.score.passed, true);
});

test('preserves progress across SQLite reopen and finalizes from the server deadline', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'certiprep-exam-'));
  let reopened;
  t.after(async () => {
    reopened?.close();
    await rm(directory, { recursive: true, force: true });
  });
  let stamp = Date.now();
  const now = () => stamp;
  const events = [];
  const database = join(directory, 'attempts.sqlite');
  const { accounts, candidate, attempts } = await fixtures({ database, now });
  const initial = attempts.start(candidate, exam);
  const saved = attempts.act(candidate.id, initial.id, { revision: initial.revision, type: 'answer', questionId: 'demo-1', choices: demo[0].answer });
  const version = accounts.db.prepare('SELECT content_version FROM attempts WHERE id = ?').get(initial.id).content_version;
  accounts.close();
  reopened = openAccounts(database, { now });
  const service = openAttempts(reopened.db, { now, onTransition: event => events.push(event) });
  assert.deepEqual(service.active(candidate.id), saved);
  assert.match(version, /^[a-f0-9]{64}$/);
  stamp = initial.attempt.deadline + 4000;
  assert.equal(service.active(candidate.id), null);
  const report = service.act(candidate.id, initial.id, { revision: saved.revision, type: 'answer', questionId: 'demo-1', choices: [] });
  assert.equal(report.status, 'expired');
  assert.equal(report.attempt.completedAt, initial.attempt.deadline);
  assert.equal(report.attempt.timedOut, true);
  assert.equal(report.score.correct, 1);
  assert.equal(service.history(candidate.id)[0].timeUsedMs, 30 * 60 * 1000);
  assert.deepEqual(events, [{ userId: candidate.id, attemptId: report.id, examId: exam.examId, status: 'expired' }]);
  assert.notEqual(service.start(candidate, exam).id, report.id);
});

test('records strict revocation, rejects Test Center incidents and labels imported summaries', async t => {
  const { accounts, candidate, other, attempts } = await fixtures();
  t.after(() => accounts.close());
  let snapshot = attempts.start(candidate, { ...exam, strict: true });
  assert.throws(() => attempts.act(candidate.id, snapshot.id, { revision: snapshot.revision, type: 'incident', kind: ['focus'] }), invalid);
  for (const kind of ['focus', 'fullscreen', 'audio']) {
    snapshot = attempts.act(candidate.id, snapshot.id, { revision: snapshot.revision, type: 'incident', kind, message: 'ignore this client value' });
  }
  assert.equal(snapshot.status, 'revoked');
  assert.equal(snapshot.attempt.revoked, true);
  assert.equal(snapshot.attempt.incidents[0].message, 'Please stay in the exam tab');
  const center = attempts.start(candidate, { ...exam, delivery: 'center', strict: true });
  assert.throws(() => attempts.act(candidate.id, center.id, { revision: 0, type: 'incident', kind: 'focus' }), invalid);

  const [verified] = attempts.history(candidate.id);
  const legacy = { ...verified, id: 'demo-legacy', date: verified.date - 1, source: 'server' };
  assert.deepEqual(attempts.importLegacy(candidate.id, [legacy]), { imported: 1 });
  assert.deepEqual(attempts.importLegacy(candidate.id, [legacy]), { imported: 0 });
  assert.throws(() => attempts.importLegacy(candidate.id, [{ ...legacy, percent: 101 }]), invalid);
  assert.deepEqual(attempts.history(candidate.id).map(x => [x.source, x.status]), [['server', 'revoked'], ['legacy', undefined]]);
  assert.deepEqual(attempts.history(other.id), []);
});

test('records actual transitions once in the same transaction as attempt writes', async t => {
  const { accounts, candidate } = await fixtures();
  t.after(() => accounts.close());
  accounts.db.exec('CREATE TABLE transition_test_events (id INTEGER PRIMARY KEY, user_id TEXT, attempt_id TEXT, exam_id TEXT, status TEXT)');
  const record = accounts.db.prepare('INSERT INTO transition_test_events (user_id, attempt_id, exam_id, status) VALUES (?, ?, ?, ?)');
  const attemptStatus = accounts.db.prepare('SELECT status FROM attempts WHERE id = ?');
  const events = accounts.db.prepare('SELECT user_id AS userId, attempt_id AS attemptId, exam_id AS examId, status FROM transition_test_events ORDER BY id');
  let rejectTransition = false;
  const attempts = openAttempts(accounts.db, {
    onTransition({ userId, attemptId, examId, status }) {
      assert.equal(attemptStatus.get(attemptId).status, status);
      record.run(userId, attemptId, examId, status);
      if (rejectTransition) throw new Error('Recording failed.');
    },
  });

  rejectTransition = true;
  assert.throws(() => attempts.start(candidate, exam), /Recording failed/);
  assert.equal(attempts.active(candidate.id), null);
  assert.deepEqual(events.all(), []);
  rejectTransition = false;
  const started = attempts.start(candidate, exam);
  assert.equal(attempts.start(candidate, exam).id, started.id);
  const saved = attempts.act(candidate.id, started.id, { revision: started.revision, type: 'answer', questionId: 'demo-1', choices: demo[0].answer });
  rejectTransition = true;
  assert.throws(() => attempts.submit(candidate.id, saved.id, { revision: saved.revision }), /Recording failed/);
  assert.equal(attempts.get(candidate.id, saved.id).status, 'active');
  assert.equal(events.all().length, 1);
  rejectTransition = false;
  attempts.submit(candidate.id, saved.id, { revision: saved.revision });
  attempts.submit(candidate.id, saved.id, { revision: saved.revision });
  let strict = attempts.start(candidate, { ...exam, strict: true });
  for (const kind of ['focus', 'fullscreen', 'audio']) {
    strict = attempts.act(candidate.id, strict.id, { revision: strict.revision, type: 'incident', kind });
  }
  assert.deepEqual(events.all().map(row => [row.userId, row.attemptId, row.examId, row.status]), [
    [candidate.id, started.id, exam.examId, 'active'],
    [candidate.id, started.id, exam.examId, 'submitted'],
    [candidate.id, strict.id, exam.examId, 'active'],
    [candidate.id, strict.id, exam.examId, 'revoked'],
  ]);
});
