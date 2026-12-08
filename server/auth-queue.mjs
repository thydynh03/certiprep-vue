function queueError(message, code) {
  return Object.assign(new Error(message), { status: 429, code });
}

export function createAuthQueue({ concurrency = 4, maxWaiting = 128, waitMs = 20_000 } = {}) {
  const waiting = [];
  let active = 0;
  let waitingLogins = 0;
  let peakWaitingLogins = 0;
  let closed = false;

  const stopped = () => Object.assign(new Error('Authentication is stopping.'), { status: 503 });

  function removeWaiter(index) {
    const [entry] = waiting.splice(index, 1);
    clearTimeout(entry.timer);
    entry.signal?.removeEventListener('abort', entry.abort);
    if (entry.login) waitingLogins -= 1;
    return entry;
  }

  function start(entry) {
    active += 1;
    void (async () => {
      try {
        const result = await entry.work();
        entry.signal?.throwIfAborted();
        if (closed) throw stopped();
        entry.resolve(result);
      } catch (error) { entry.reject(error); }
      finally {
        active -= 1;
        if (!closed && waiting.length > 0) start(removeWaiter(0));
      }
    })();
  }

  function run(work, { login = false, signal } = {}) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      if (closed) throw stopped();
      const entry = { work, resolve, reject, login, signal };
      if (active < concurrency) {
        start(entry);
        return;
      }
      if (waiting.length >= maxWaiting) throw queueError('The authentication queue is full. Try again shortly.', 'auth_queue_full');

      function cancel(error) {
        const index = waiting.indexOf(entry);
        if (index < 0) return;
        removeWaiter(index).reject(error);
      }

      entry.abort = () => cancel(signal.reason);
      entry.timer = setTimeout(() => cancel(queueError('The authentication wait expired. Try again shortly.', 'auth_queue_timeout')), waitMs).unref();
      waiting.push(entry);
      if (login) {
        waitingLogins += 1;
        peakWaitingLogins = Math.max(peakWaitingLogins, waitingLogins);
      }
      signal?.addEventListener('abort', entry.abort, { once: true });
    });
  }

  function snapshot() { return { active, waiting: waiting.length, waitingLogins, peakWaitingLogins, concurrency, maxWaiting }; }

  function close() {
    closed = true;
    while (waiting.length) removeWaiter(0).reject(stopped());
  }

  return { run, snapshot, close };
}
