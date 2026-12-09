const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const windowMinutes = 15;
const latencyBounds = [10, 25, 50, 100, 200, 400, 800, 1600, 3200, 6400];

export function createAdminMonitor(now, { runtimeSnapshot = () => ({
  uptimeSeconds: Math.floor(process.uptime()), residentBytes: process.memoryUsage.rss(),
}) } = {}) {
  const buckets = Array.from({ length: windowMinutes }, () => ({ minute: -1, total: 0, errors: 0, throttled: 0, latency: [] }));

  function observe(status, duration) {
    const minute = Math.floor(now() / minuteMs);
    const bucket = buckets[minute % windowMinutes];
    if (bucket.minute !== minute) {
      Object.assign(bucket, { minute, total: 0, errors: 0, throttled: 0, latency: Array(latencyBounds.length + 1).fill(0) });
    }
    bucket.total += 1;
    if (status >= 500) bucket.errors += 1;
    if (status === 429) bucket.throttled += 1;
    const latency = latencyBounds.findIndex(bound => duration <= bound);
    bucket.latency[latency < 0 ? latencyBounds.length : latency] += 1;
  }

  function snapshot(stamp, { accounts, sessions, activeAttempts, finishedAttempts, hours: hourlyCounts }) {
    const minute = Math.floor(stamp / minuteMs);
    const hour = Math.floor(stamp / hourMs);
    const sample = buckets.filter(bucket => bucket.minute >= Math.max(0, minute - windowMinutes + 1) && bucket.minute <= minute);
    const requests = sample.reduce((sum, bucket) => sum + bucket.total, 0);
    const errors = sample.reduce((sum, bucket) => sum + bucket.errors, 0);
    const throttled = sample.reduce((sum, bucket) => sum + bucket.throttled, 0);
    let cumulative = 0;
    const ranked = requests ? latencyBounds.find(bound => {
      const bucketIndex = latencyBounds.indexOf(bound);
      cumulative += sample.reduce((sum, bucket) => sum + bucket.latency[bucketIndex], 0);
      return cumulative >= Math.ceil(requests * .95);
    }) : undefined;
    const hours = new Map(hourlyCounts.map(row => [row.hour, row]));
    return {
      generatedAt: stamp,
      accounts,
      sessions,
      activeAttempts,
      finishedAttempts,
      traffic: { minutes: windowMinutes, requests, errors, throttled, p95Ms: ranked ?? (requests ? latencyBounds.at(-1) : null), aboveRange: !!requests && ranked === undefined },
      node: runtimeSnapshot(),
      timeline: Array.from({ length: 24 }, (_, index) => {
        const key = hour - 23 + index;
        const { registrations = 0, starts = 0, denied = 0 } = hours.get(key) ?? {};
        return { at: key * hourMs, registrations, starts, denied };
      }),
    };
  }

  return { observe, snapshot };
}

export function createAdminMetrics(db, now = Date.now) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS audit_metrics_time ON audit_log(at);
    CREATE INDEX IF NOT EXISTS attempts_metrics_deadline ON attempts(deadline) WHERE status = 'active';
    CREATE INDEX IF NOT EXISTS attempts_metrics_completed ON attempts(completed_at) WHERE completed_at IS NOT NULL;
  `);
  const accounts = db.prepare("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status = 'disabled') AS disabled FROM users");
  const sessions = db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE expires_at > ?');
  const attempts = db.prepare("SELECT COUNT(*) AS total FROM attempts WHERE status = 'active' AND deadline > ?");
  const finished = db.prepare('SELECT COUNT(*) AS total FROM attempts WHERE completed_at >= ? AND completed_at <= ?');
  const hourly = db.prepare(`
    SELECT at / ${hourMs} AS hour,
      COUNT(*) FILTER (WHERE action = 'auth.registered') AS registrations,
      COUNT(*) FILTER (WHERE action = 'attempt.started') AS starts,
      COUNT(*) FILTER (WHERE outcome = 'denied') AS denied
    FROM audit_log WHERE at >= ? AND at <= ? GROUP BY hour
  `);
  const monitor = createAdminMonitor(now);

  function read() {
    const stamp = now();
    return monitor.snapshot(stamp, {
      accounts: accounts.get(),
      sessions: sessions.get(stamp).total,
      activeAttempts: attempts.get(stamp).total,
      finishedAttempts: finished.get(stamp - 24 * hourMs, stamp).total,
      hours: hourly.all((Math.floor(stamp / hourMs) - 23) * hourMs, stamp),
    });
  }

  return { observe: monitor.observe, read };
}
