import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createAuthQueue } from '../server/auth-queue.mjs';

test('authentication admits queued work in order and rejects overflow', async () => {
  const queue = createAuthQueue({ concurrency: 1, maxWaiting: 2 });
  const blocker = Promise.withResolvers();
  const order = [];
  const running = queue.run(() => blocker.promise);
  const first = queue.run(() => order.push('first'), { login: true });
  const second = queue.run(() => order.push('second'));
  await assert.rejects(queue.run(() => assert.fail('overflow ran')), { status: 429, code: 'auth_queue_full' });
  assert.deepEqual(queue.snapshot(), { active: 1, waiting: 2, waitingLogins: 1, peakWaitingLogins: 1, concurrency: 1, maxWaiting: 2 });
  blocker.resolve();
  await Promise.all([running, first, second]);
  assert.deepEqual(order, ['first', 'second']);
  assert.equal(queue.snapshot().waiting, 0);
  assert.equal(queue.snapshot().active, 0);
});

test('a disconnected or expired waiter does not start a password check', async () => {
  const queue = createAuthQueue({ concurrency: 1, maxWaiting: 2, waitMs: 10 });
  const blocker = Promise.withResolvers();
  const running = queue.run(() => blocker.promise);
  const controller = new AbortController();
  const canceled = assert.rejects(queue.run(() => assert.fail('aborted request ran'), { login: true, signal: controller.signal }), { name: 'AbortError' });
  const timedOut = assert.rejects(queue.run(() => assert.fail('expired request ran'), { login: true }), { status: 429, code: 'auth_queue_timeout' });
  controller.abort();
  await canceled;
  assert.equal(queue.snapshot().waitingLogins, 1);
  await Promise.all([timedOut, delay(20)]);
  assert.equal(queue.snapshot().waitingLogins, 0);
  assert.equal(queue.snapshot().peakWaitingLogins, 2);
  blocker.resolve();
  await running;
});

test('an aborted running hash occupies its slot until the hashing work settles', async () => {
  const queue = createAuthQueue({ concurrency: 1 });
  const blocker = Promise.withResolvers();
  const controller = new AbortController();
  const running = assert.rejects(queue.run(() => blocker.promise, { signal: controller.signal }), { name: 'AbortError' });
  controller.abort();
  const next = queue.run(() => 'next', { login: true });
  assert.equal(queue.snapshot().active, 1);
  assert.equal(queue.snapshot().waitingLogins, 1);
  blocker.resolve();
  await running;
  assert.equal(await next, 'next');
});
