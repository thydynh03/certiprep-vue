import { DurableObject } from 'cloudflare:workers';
import { createHash } from 'node:crypto';
import { createAdminMonitor } from '../server/admin-metrics.mjs';

const concurrency = 4;
const maxWaiting = 128;
const maxWaitMs = 20_000;
const maxLeaseMs = 90_000;
const rateWindowMs = 15 * 60_000;

export class Operations extends DurableObject {
  active = new Map();
  waiting = new Map();
  peakWaitingLogins = 0;
  monitor = createAdminMonitor(Date.now, { runtimeSnapshot: () => null });

  constructor(state, env) {
    super(state, env);
    state.storage.sql.exec('CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)');
    state.storage.sql.exec('CREATE INDEX IF NOT EXISTS rate_limits_expiry ON rate_limits(expires)');
    state.storage.sql.exec(`CREATE TABLE IF NOT EXISTS user_presence (
      user_id TEXT PRIMARY KEY,
      email TEXT,
      display_name TEXT,
      role TEXT,
      ip TEXT,
      country TEXT,
      region TEXT,
      city TEXT,
      device_id TEXT,
      last_action TEXT,
      last_seen INTEGER NOT NULL
    )`);
    state.storage.sql.exec('CREATE INDEX IF NOT EXISTS user_presence_seen ON user_presence(last_seen DESC)');
  }

  rateLimit(key, limit, windowMs = rateWindowMs) {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    const current = sql.exec('SELECT count, expires FROM rate_limits WHERE key = ?', key).toArray()[0];
    if (current?.expires > now) {
      if (current.count >= limit) return false;
      sql.exec('UPDATE rate_limits SET count = count + 1 WHERE key = ?', key);
    } else {
      sql.exec('DELETE FROM rate_limits WHERE expires <= ?', now);
      if (sql.exec('SELECT count(*) AS total FROM rate_limits').one().total >= 10_000) return false;
      sql.exec('INSERT INTO rate_limits (key, count, expires) VALUES (?, 1, ?)', key, now + windowMs);
    }
    return true;
  }

  drain() {
    const now = Date.now();
    for (const [id, expiry] of this.active) if (expiry <= now) this.active.delete(id);
    for (const [id, entry] of this.waiting) {
      if (entry.expires <= now) {
        this.waiting.delete(id);
        entry.finish('expired');
      } else if (this.active.size < concurrency) {
        this.waiting.delete(id);
        this.active.set(id, now + maxLeaseMs);
        entry.finish('active');
      }
    }
  }

  async acquire(id, login) {
    this.drain();
    if (this.active.size < concurrency) {
      this.active.set(id, Date.now() + maxLeaseMs);
      return 'active';
    }
    if (this.waiting.size >= maxWaiting) return 'full';
    let timer;
    try {
      return await new Promise(finish => {
        timer = setTimeout(() => {
          this.waiting.delete(id);
          finish('expired');
        }, maxWaitMs);
        this.waiting.set(id, { login, expires: Date.now() + maxWaitMs, finish });
        this.peakWaitingLogins = Math.max(this.peakWaitingLogins, this.waitingLogins());
      });
    } finally { clearTimeout(timer); }
  }

  release(id) {
    this.active.delete(id);
    const waiter = this.waiting.get(id);
    this.waiting.delete(id);
    waiter?.finish('cancelled');
    this.drain();
  }

  waitingLogins() {
    return [...this.waiting.values()].filter(entry => entry.login).length;
  }

  touchUser({ userId, email = '', displayName = '', role = 'candidate', ip = '', country = '', region = '', city = '', deviceId = '', action = '', at = Date.now(), offline = false }) {
    if (!userId) return;
    const seen = offline ? 0 : at;
    this.ctx.storage.sql.exec(
      `INSERT INTO user_presence (user_id, email, display_name, role, ip, country, region, city, device_id, last_action, last_seen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         email = excluded.email,
         display_name = excluded.display_name,
         role = excluded.role,
         ip = excluded.ip,
         country = excluded.country,
         region = excluded.region,
         city = excluded.city,
         device_id = excluded.device_id,
         last_action = excluded.last_action,
         last_seen = excluded.last_seen`,
      userId, email, displayName, role, ip, country, region, city, deviceId, action, seen,
    );
  }

  presenceSummary(stamp, totalAccounts = 0) {
    const cutoff = stamp - 5 * 60_000;
    const rows = this.ctx.storage.sql.exec(
      'SELECT user_id, email, display_name, role, ip, country, region, city, device_id, last_action, last_seen FROM user_presence ORDER BY last_seen DESC LIMIT 100',
    ).toArray();
    const onlineRow = this.ctx.storage.sql.exec(
      'SELECT COUNT(*) AS count FROM user_presence WHERE last_seen >= ?',
      cutoff,
    ).toArray()[0];
    const onlineCount = Number(onlineRow?.count ?? 0);
    const offlineCount = Math.max(0, totalAccounts - onlineCount);
    const regionMap = new Map();
    for (const r of rows) {
      const key = r.country || 'Unknown';
      regionMap.set(key, (regionMap.get(key) ?? 0) + 1);
    }
    const regions = [...regionMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([country, count]) => ({ country, count }));
    return {
      onlineCount,
      offlineCount,
      regions,
      users: rows.map(r => ({
        userId: r.user_id,
        email: r.email,
        displayName: r.display_name,
        role: r.role,
        ip: r.ip,
        country: r.country,
        region: r.region,
        city: r.city,
        deviceId: r.device_id,
        lastAction: r.last_action,
        lastSeen: r.last_seen,
        online: r.last_seen >= cutoff,
      })),
    };
  }

  observe(status, duration) {
    this.monitor.observe(status, duration);
  }

  metrics(stamp, source) {
    this.drain();
    const presence = this.presenceSummary(stamp, source.accounts?.total ?? 0);
    return {
      ...this.monitor.snapshot(stamp, source),
      presence,
      authentication: { active: this.active.size, waiting: this.waiting.size, waitingLogins: this.waitingLogins(),
        peakWaitingLogins: this.peakWaitingLogins, concurrency, maxWaiting },
    };
  }
}

function authError(message, code) {
  return Object.assign(new Error(message), { status: 429, code });
}

export function edgeSecurity(operations) {
  return {
    async rateLimit(key, limit, windowMs) {
      const digest = createHash('sha256').update(key).digest('hex');
      if (!await operations.rateLimit(digest, limit, windowMs)) throw authError('Too many attempts. Try again later.', 'rate_limit');
    },
    async runHash(work, { login = false, signal } = {}) {
      signal?.throwIfAborted();
      const id = crypto.randomUUID();
      let abort;
      try {
        const admission = operations.acquire(id, login);
        const state = signal ? await Promise.race([admission, new Promise((resolve, reject) => {
          abort = () => reject(signal.reason);
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        })]) : await admission;
        if (state === 'full') throw authError('The authentication queue is full. Try again shortly.', 'auth_queue_full');
        if (state !== 'active') throw authError('The authentication wait expired. Try again shortly.', 'auth_queue_timeout');
        // Workerd computes scrypt synchronously before delivering the callback.
        // Let pending I/O, including completed logins, advance before the next hash.
        await scheduler.wait(1, { signal });
        const result = await work();
        signal?.throwIfAborted();
        return result;
      } finally {
        if (abort) signal.removeEventListener('abort', abort);
        await operations.release(id);
      }
    },
  };
}
