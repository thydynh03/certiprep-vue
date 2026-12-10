import { openMistakeReview } from './mistake-review.mjs';
import { openSavedExams } from './saved-exams.mjs';
import { createServer } from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openAccounts, SESSION_TTL_MS } from './accounts.mjs';
import { openAttempts } from './attempts.mjs';
import { openAdministration } from './admin.mjs';
import { createAdminMetrics } from './admin-metrics.mjs';
import { createPostgresPool, parsePostgresUrl } from './postgres-db.mjs';
import { createTelemetry } from './telemetry.mjs';
import { createRelay } from './relay.mjs';
import { EXAM_LOCK_MS, examLockError, shortcutAction } from './exam-lock.mjs';
import { certificationRequestAction, certificationRequestDetail } from './certification-requests.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicFiles = resolve(root, 'dist');
const types = {
  '.bin': 'application/octet-stream', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

export function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

export function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

export async function readJson(req, limit = 8192) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw fail(415, 'Use application/json.');
  }
  if (Number(req.headers['content-length']) > limit) throw fail(413, 'Request body is too large.');
  const chunks = [];
  let length = 0;
  // Do not buffer the remainder of an oversized streaming request.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) throw fail(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw fail(400, 'Invalid JSON object.'); }
}

function originFor(req, origin) {
  return origin || `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`;
}

function cookieOptions(req, origin) {
  const secure = originFor(req, origin).startsWith('https:');
  return { name: secure ? '__Host-certiprep-session' : 'certiprep-session', secure };
}

function sessionCookie(req, origin) {
  const name = cookieOptions(req, origin).name;
  return req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`))?.slice(name.length + 1);
}

function setSessionCookie(req, res, origin, value, maxAge) {
  const { name, secure } = cookieOptions(req, origin);
  res.setHeader('Set-Cookie', `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

export async function createApi(options = {}) {
  const { publicOrigin = process.env.CERTIPREP_ORIGIN, accountOptions = {}, telemetryOptions = {} } = options;
  const postgresUrl = options.postgresUrl ?? (options.databasePath === undefined ? process.env.CERTIPREP_POSTGRES_URL : undefined);
  const databasePath = options.databasePath ?? (process.env.CERTIPREP_DB || resolve(root, 'data', 'certiprep.sqlite'));
  const trustedProxy = process.env.CERTIPREP_TRUST_PROXY_ADDRESS || '';
  if (trustedProxy && !isIP(trustedProxy)) throw new Error('CERTIPREP_TRUST_PROXY_ADDRESS must be one IP address.');
  if (publicOrigin) {
    const url = new URL(publicOrigin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== publicOrigin) throw new Error('CERTIPREP_ORIGIN must be an HTTP or HTTPS origin without a trailing slash.');
  }
  if (!postgresUrl && databasePath !== ':memory:') await mkdir(dirname(resolve(databasePath)), { recursive: true, mode: 0o700 });
  const fixtureUrl = postgresUrl ? parsePostgresUrl(postgresUrl) : null;
  const fixturePostgres = fixtureUrl?.hostname === '127.0.0.1' && /^\/certiprep_browser_(prod|dev)_[a-f0-9]{10}$/.test(fixtureUrl.pathname);
  const isolatedTests = process.env.CERTIPREP_BROWSER_TEST === '1' && (postgresUrl ? fixturePostgres : databasePath === ':memory:');
  const telemetry = createTelemetry(telemetryOptions);
  const relay = createRelay({ originFor: req => originFor(req, publicOrigin), desktopUserFor: async req => (await userFor(req))?.id });
  const traceContext = new AsyncLocalStorage();
  let attempts;
  let administration;
  let metrics;
  const auth = { registrationLimit: isolatedTests ? 250 : 8, ...accountOptions,
    onAuth: ({ action, userId }, client) => audit(action, userId, userId, 'success', client),
  };
  const examOptions = { now: accountOptions.now,
    onTransition(event, client) {
      return audit(`attempt.${event.status === 'active' ? 'started' : event.status}`, event.userId, event.attemptId, 'success', client);
    },
  };
  let pool;
  let accounts;
  let savedExams;
  let mistakeReview;
  try {
    if (postgresUrl) {
      const [{ openPostgresAccounts }, { openPostgresAttempts }, { openPostgresAdministration, createPostgresAdminMetrics }] = await Promise.all([
        import('./postgres-accounts.mjs'), import('./postgres-attempts.mjs'), import('./postgres-admin.mjs'),
      ]);
      pool = createPostgresPool(postgresUrl);
      await pool.query('SELECT 1 FROM certiprep.users LIMIT 0');
      administration = openPostgresAdministration(pool, { now: accountOptions.now });
      accounts = openPostgresAccounts(pool, auth);
      attempts = openPostgresAttempts(pool, examOptions);
      metrics = createPostgresAdminMetrics(pool, accountOptions.now);
    } else {
      accounts = openAccounts(databasePath, auth);
      administration = openAdministration(accounts.db, { now: accountOptions.now });
      attempts = openAttempts(accounts.db, examOptions);
      metrics = createAdminMetrics(accounts.db, accountOptions.now);
    }
    const accountRuntime = postgresUrl ? 'postgres' : 'sqlite';
    savedExams = openSavedExams(accounts.db, accountRuntime);
    mistakeReview = openMistakeReview(accounts.db, accountRuntime, attempts);
    if (isolatedTests) await accounts.bootstrapAdmin({ email: 'admin-browser@example.test', displayName: 'Browser Admin', password: 'certiprep-browser-admin-fixture' });
  } catch (error) {
    accounts?.close();
    await pool?.end();
    telemetry.close();
    throw error;
  }
  const maxAge = Math.floor((accountOptions.sessionTtlMs ?? SESSION_TTL_MS) / 1000);

  function userFor(req) { return accounts.getSession(sessionCookie(req, publicOrigin)); }

  async function requireUser(req) {
    const user = await userFor(req);
    if (!user) throw fail(401, 'Sign in to continue.');
    return user;
  }

  function audit(action, actorId, targetId, outcome = 'success', client) {
    return administration.record({ action, actorId, targetId, outcome, traceId: traceContext.getStore()?.traceId }, client);
  }

  function storage(operation, work) {
    const trace = traceContext.getStore();
    return trace ? trace.storage(operation, work) : work();
  }

  async function handle(req, res, pathname) {
    if (!pathname.startsWith('/api/')) return false;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (pathname !== '/api/admin/metrics' && pathname !== '/api/telemetry/browser') {
      const started = performance.now();
      res.once('finish', () => metrics.observe(res.statusCode, performance.now() - started));
    }
    const trace = pathname === '/api/telemetry/browser' ? undefined : telemetry.startRequest(req, res, pathname);
    return traceContext.run(trace, () => dispatch(req, res, pathname));
  }

  async function dispatch(req, res, pathname) {
    const route = `${req.method} ${pathname}`;
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== originFor(req, publicOrigin)) {
        throw fail(403, 'Request origin is not allowed.');
      }
      const rawId = sessionCookie(req, publicOrigin);
      const peer = req.socket.remoteAddress?.replace(/^::ffff:(?=\d)/, '') || 'unknown';
      const forwarded = peer === trustedProxy && req.headers['x-forwarded-for']?.split(',').at(-1)?.trim();
      const requester = forwarded && isIP(forwarded) ? forwarded : peer;
      switch (route) {
        case 'GET /api/catalog':
          json(res, 200, { banks: attempts.catalog() });
          break;
        case 'GET /api/auth/session': {
          const user = await storage('session.read', () => accounts.getSession(rawId));
          const examLockMs = user?.role === 'candidate' ? await administration.examLock(user.id) : 0;
          json(res, 200, { user, ...(examLockMs && { examLockMs }) });
          break;
        }
        case 'POST /api/auth/register':
        case 'POST /api/auth/login': {
          const register = pathname.endsWith('/register');
          const input = await readJson(req);
          const disconnected = new AbortController();
          const abort = () => disconnected.abort();
          if (res.destroyed) return true;
          res.once('close', abort);
          let session;
          try { session = await accounts[register ? 'register' : 'login'](input, requester, rawId, disconnected.signal); }
          finally { res.off('close', abort); }
          const { user, sessionId } = session;
          setSessionCookie(req, res, publicOrigin, sessionId, maxAge);
          json(res, register ? 201 : 200, { user });
          break;
        }
        case 'GET /api/account-study-state': {
          const user = await requireUser(req);
          json(res, 200, await mistakeReview.state(user.id));
          break;
        }
        case 'POST /api/review-position': {
          const user = await requireUser(req);
          json(res, 200, await mistakeReview.resume(user.id, await readJson(req, 512)));
          break;
        }
        case 'POST /api/announcements/read': {
          const user = await requireUser(req);
          json(res, 200, await mistakeReview.readNotice(user.id));
          break;
        }
        case 'GET /api/mistake-review': {
          const user = await requireUser(req);
          const attempt = new URL(req.url, 'http://localhost').searchParams.get('attempt');
          json(res, 200, await mistakeReview.list(user.id, attempt));
          break;
        }
        case 'POST /api/mistake-review': {
          const user = await requireUser(req);
          json(res, 200, await mistakeReview.submit(user.id, await readJson(req, 4096)));
          break;
        }
        case 'GET /api/saved-exams': {
          const user = await requireUser(req);
          json(res, 200, { entries: await savedExams.list(user.id) });
          break;
        }
        case 'POST /api/saved-exams': {
          const user = await requireUser(req);
          json(res, 200, await savedExams.set(user.id, await readJson(req, 512)));
          break;
        }
        case 'GET /api/profile':
          json(res, 200, { profile: await accounts.profile(rawId), quota: null });
          break;
        case 'POST /api/profile/name':
          await requireUser(req);
          json(res, 200, { profile: await accounts.updateProfile(rawId, await readJson(req)) });
          break;
        case 'POST /api/profile/password':
          await requireUser(req);
          json(res, 200, { profile: await accounts.changePassword(rawId, await readJson(req)) });
          break;
        case 'POST /api/auth/logout': {
          const user = await accounts.getSession(rawId);
          await accounts.logout(rawId);
          if (user) {
            relay.cancelForUser?.(user.id);
          }
          setSessionCookie(req, res, publicOrigin, '', 0);
          res.writeHead(204).end();
          break;
        }
        case 'POST /api/auth/devtools-shortcut': {
          const user = await requireUser(req);
          if (user.role === 'candidate') {
            accounts.rateLimit(`devtools-shortcut:${user.id}`, 1, EXAM_LOCK_MS);
            await audit(shortcutAction, user.id, undefined, 'denied');
          }
          json(res, 200, { examLockMs: user.role === 'candidate' ? EXAM_LOCK_MS : 0 });
          break;
        }
        case 'POST /api/certification-requests': {
          const user = await requireUser(req);
          const detail = certificationRequestDetail(await readJson(req, 2048));
          accounts.rateLimit(`certification-request:${user.id}`, 4);
          await administration.record({ action: certificationRequestAction, actorId: user.id, detail,
            outcome: 'success', traceId: traceContext.getStore()?.traceId });
          res.writeHead(204).end();
          break;
        }
        case 'POST /api/telemetry/browser': {
          telemetry.browser(req.headers.traceparent, await readJson(req, 512));
          res.writeHead(204).end();
          break;
        }
        case 'POST /api/relay/pair': {
          await readJson(req, 512);
          const user = await requireUser(req);
          const grant = relay.pair(user.id);
          try { await audit('relay.paired', user.id, grant.sessionId); }
          catch (error) { relay.cancel(user.id, grant.sessionId); throw error; }
          json(res, 201, grant);
          break;
        }
        case 'POST /api/relay/cancel': {
          const { sessionId } = await readJson(req, 512);
          const user = await requireUser(req);
          if (typeof sessionId !== 'string' || !relay.cancel(user.id, sessionId)) throw fail(404, 'Pairing was not found.');
          await audit('relay.cancelled', user.id, sessionId);
          res.writeHead(204).end();
          break;
        }
        default:
          if (pathname.startsWith('/api/admin/')) await handleAdmin(req, res, pathname);
          else await handleExam(req, res, pathname);
      }
    } catch (error) {
      if (res.destroyed) return true;
      const status = Number.isInteger(error?.status) && ((error.status >= 400 && error.status < 500) || error.status === 503) ? error.status : 500;
      if (status === 401 && route === 'POST /api/auth/login') {
        try { await audit('auth.sign_in_denied', undefined, undefined, 'denied'); } catch { /* Preserve the original response. */ }
      }
      if (status === 500) console.error('CertiPrep API request failed', { method: req.method, name: error?.name });
      if (error?.code === 'auth_queue_full' || error?.code === 'auth_queue_timeout') res.setHeader('Retry-After', '2');
      if (status === 413) {
        res.setHeader('Connection', 'close');
        res.once('finish', () => req.destroy());
      }
      json(res, status, { error: status === 500 ? 'The request could not be completed.' : error.message, ...(error?.code && status < 500 ? { code: error.code } : {}) });
    }
    return true;
  }

  async function requireAdmin(req) {
    const user = await requireUser(req);
    if (user.role !== 'admin') {
      await audit('admin.access_denied', user.id, undefined, 'denied');
      throw fail(403, 'Administrator access required.');
    }
    return user;
  }

  async function handleAdmin(req, res, pathname) {
    const actor = await requireAdmin(req);
    if (req.method === 'GET' && pathname === '/api/admin/access') return json(res, 200, { user: actor });
    if (req.method === 'GET' && pathname === '/api/admin/metrics') return json(res, 200, await storage('admin.metrics', async () => ({ ...await metrics.read(), authentication: accounts.authQueueSnapshot() })));
    if (req.method === 'GET' && pathname === '/api/admin/overview') {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const page = {
        pageSize: params.has('limit') ? Number(params.get('limit')) : undefined,
        usersBefore: params.get('usersBefore'), eventsBefore: params.get('eventsBefore'),
        activityOnly: params.get('view') === 'activity',
        certificationRequestsOnly: params.get('action') === certificationRequestAction,
      };
      return json(res, 200, await storage('admin.overview', () => administration.overview(params.get('q') ?? '', page)));
    }
    const target = /^\/api\/admin\/users\/([a-zA-Z0-9-]{1,80})$/.exec(pathname)?.[1];
    if (req.method === 'POST' && target) {
      const body = await readJson(req);
      const { id } = await requireAdmin(req);
      const user = await storage('admin.update_account', () => administration.update(id, target, body, traceContext.getStore()?.traceId));
      relay.cancelForUser(target);
      return json(res, 200, { user });
    }
    throw fail(404, 'Endpoint not found.');
  }

  async function handleExam(req, res, pathname) {
    if (!/^\/api\/(?:exams$|attempts(?:\/|$))/.test(pathname)) throw fail(404, 'Endpoint not found.');
    const user = await requireUser(req);
    if (user.role === 'candidate' && await administration.examLock(user.id)) throw examLockError();
    switch (`${req.method} ${pathname}`) {
      case 'GET /api/exams': return json(res, 200, { banks: attempts.catalog() });
      case 'GET /api/attempts/active': return json(res, 200, { attempt: await storage('attempt.active', () => attempts.active(user.id)) });
      case 'GET /api/attempts/history': return json(res, 200, { entries: await storage('attempt.history', () => attempts.history(user.id)) });
      case 'POST /api/attempts/import': {
        const { entries } = await readJson(req, 256 * 1024);
        const current = await requireUser(req);
        const result = await storage('attempt.import_legacy', () => attempts.importLegacy(current.id, entries));
        if (result.imported) await audit('attempt.history_imported', current.id);
        return json(res, 200, result);
      }
      case 'POST /api/attempts': {
        const body = await readJson(req);
        const current = await requireUser(req);
        return json(res, 201, await storage('attempt.start', () => attempts.start(current, body)));
      }
    }
    const match = pathname.match(/^\/api\/attempts\/([\w-]{1,80})(?:\/(actions|submit))?$/);
    if (match) {
      const [, id, operation] = match;
      if (req.method === 'GET' && !operation) return json(res, 200, await storage('attempt.read', () => attempts.get(user.id, id)));
      if (req.method === 'POST' && operation) {
        const body = await readJson(req);
        const current = await requireUser(req);
        const progressOnly = new URL(req.url, 'http://localhost').searchParams.get('view') === 'progress';
        return json(res, 200, await storage(operation === 'actions' ? 'attempt.update' : 'attempt.submit',
          () => operation === 'actions' ? attempts.act(current.id, id, body, { progressOnly }) : attempts.submit(current.id, id, body)));
      }
    }
    throw fail(404, 'Endpoint not found.');
  }

  function health() { return pool ? pool.query('SELECT 1') : accounts.db.prepare('SELECT 1').get(); }
  return { accounts, administration, attempts, pool, health, attachRelay: relay.attach, handle, userFor,
    async close() { relay.close(); telemetry.close(); accounts.close(); await pool?.end(); },
  };
}

function measureUpload(req, res) {
  if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end();
  let bytes = 0;
  req.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > 10 * 1024 * 1024 && !res.writableEnded) {
      res.setHeader('Connection', 'close');
      res.once('finish', () => req.destroy());
      json(res, 413, { error: 'Upload is too large.' });
    }
  });
  req.on('end', () => { if (!res.writableEnded) json(res, 200, { bytes }); });
}

export async function createRuntime(options = {}) {
  const api = await createApi(options);
  const dist = resolve(options.staticDirectory ?? publicFiles);
  const publicOrigin = options.publicOrigin ?? process.env.CERTIPREP_ORIGIN;
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    try {
      const origin = new URL(originFor(req, publicOrigin)).origin;
      const socketOrigin = origin.replace(/^http/, 'ws');
      res.setHeader('Content-Security-Policy', [
        "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "object-src 'none'", "form-action 'self'",
        "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
        "worker-src 'self' blob:", `connect-src 'self' ${socketOrigin} https://cdn.jsdelivr.net https://storage.googleapis.com https://speed.cloudflare.com`,
      ].join('; '));
      if (origin.startsWith('https:')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (await api.handle(req, res, pathname)) return;
      if (pathname === '/__upload') { measureUpload(req, res); return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
      if (pathname === '/healthz') {
        await api.health();
        json(res, 200, { status: 'ok' });
        return;
      }
      const spa = pathname === '/' || /^\/(login|register|courses\/[A-Z0-9-]{1,24}|profile|history|saved-exams|review-mistakes|exam-details|checkin|test-center|system-test|exam(?:\/(?:agreement|tutorial|review|revoked))?|report\/[a-zA-Z0-9-]{1,80}|admin-cert(?:\/(?:exams|users|activity|audit))?)\/?$/.test(pathname) || /^\/m\/[a-zA-Z0-9-]{16,80}\/?$/.test(pathname);
      const unknownPage = !spa && !extname(pathname) && req.headers.accept?.includes('text/html');
      const key = spa || unknownPage ? '/index.html' : decodeURIComponent(pathname);
      const file = resolve(dist, `.${key}`);
      if (!file.startsWith(`${dist}${sep}`) || !types[extname(file)]) { res.writeHead(404).end(); return; }
      const info = await stat(file).catch(error => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
        throw error;
      });
      if (!info?.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(unknownPage ? 404 : 200, {
        'Content-Type': types[extname(file)], 'Content-Length': info.size,
        'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = createReadStream(file);
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error) {
      if (!res.headersSent) json(res, error instanceof URIError ? 400 : 500, { error: 'The request could not be completed.' });
      else res.destroy();
    }
  });
  const stopRelay = api.attachRelay(server);
  const closed = new Promise((resolve, reject) => {
    server.once('close', () => {
      stopRelay();
      api.close().then(resolve, reject);
    });
  });
  closed.catch(() => console.error('CertiPrep could not close its database connections.'));
  return { server, api, stopRelay, closed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.CERTIPREP_HOST || '127.0.0.1';
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) && !process.env.CERTIPREP_ORIGIN) {
    throw new Error('Set CERTIPREP_ORIGIN before binding beyond loopback.');
  }
  const { server, stopRelay } = await createRuntime();
  const port = Number(process.env.PORT || 8787);
  server.listen(port, host, () => console.log(`CertiPrep is listening on ${host}:${server.address().port}`));
  const shutdown = () => { stopRelay(); server.close(); };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
