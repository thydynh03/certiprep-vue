import { openMistakeReview } from '../server/mistake-review.mjs';
import { openSavedExams } from '../server/saved-exams.mjs';
import { isIP } from 'node:net';
import { SESSION_TTL_MS } from '../server/account-domain.mjs';
import { apiRoute } from '../server/telemetry.mjs';
import { EXAM_LOCK_MS, examLockError, shortcutAction } from '../server/exam-lock.mjs';
import { certificationRequestAction, certificationRequestDetail } from '../server/certification-requests.mjs';
import { openEdgeAccounts } from './accounts.mjs';
import { openEdgeAdministration, readEdgeAdminMetrics } from './admin.mjs';
import { openEdgeAttempts } from './attempts.mjs';
import { prepareAudit } from './audit.mjs';
import { cancelCheckInForUser, handleCheckIn } from './checkin.mjs';
import { edgeSecurity } from './operations.mjs';
import { turnstileSiteKey, verifyTurnstile } from './turnstile.mjs';

export { CheckIn } from './checkin.mjs';
export { Operations } from './operations.mjs';

const defaultHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};
const reportId = /^[a-f0-9-]{36}$/;

const fail = (status, message) => Object.assign(new Error(message), { status });

async function readStream(request, limit, buffer = false) {
  if (Number(request.headers.get('Content-Length')) > limit) throw fail(413, 'Request body is too large.');
  const reader = request.body?.getReader();
  const chunks = [];
  let length = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > limit) {
          await reader.cancel();
          throw fail(413, 'Request body is too large.');
        }
        if (buffer) chunks.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  return buffer ? Buffer.concat(chunks, length) : length;
}

async function readJson(request, limit = 8192) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw fail(415, 'Use application/json.');
  }
  const bytes = await readStream(request, limit, true);
  try {
    const result = JSON.parse(bytes.toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch { throw fail(400, 'Invalid JSON object.'); }
}

function cookieFor(request, secure) {
  const name = secure ? '__Host-certiprep-session' : 'certiprep-session';
  return {
    rawId: request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1),
    set(value = '', age = 0) {
      return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
    },
  };
}

const uuidPattern = /^[a-f0-9-]{36}$/i;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const TOUCH_THROTTLE_MS = 30_000;
const LIFECYCLE_ACTIONS = new Set(['register', 'login', 'session', 'POST /api/attempts']);
const lastTouchByUser = new Map();

function deviceFor(request, secure) {
  const name = secure ? '__Host-certiprep-device' : 'certiprep-device';
  const rawCookie = request.headers.get('Cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  const cookieId = rawCookie && uuidPattern.test(rawCookie) ? rawCookie : '';
  const id = cookieId || crypto.randomUUID();
  return {
    id,
    cookieId,
    needsCookie: !cookieId,
    setCookie() {
      return `${name}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? '; Secure' : ''}`;
    },
  };
}

function traceFrom(request) {
  const parent = /^00-([a-f0-9]{32})-([a-f0-9]{16})-[a-f0-9]{2}$/.exec(request.headers.get('traceparent') ?? '');
  return parent && !/^0+$/.test(parent[1]) && !/^0+$/.test(parent[2]) ? parent[1] : crypto.randomUUID().replaceAll('-', '');
}

const botAgent = /\b(?:curl|wget|python-requests|httpx|aiohttp|scrapy|go-http-client|java\/|node-fetch|axios|undici|headlesschrome|phantomjs|slimerjs|postmanruntime|insomnia)\b/i;

function guardApiBots(request, pathname, isolated) {
  if (isolated || !pathname.startsWith('/api/')) return;
  const ua = request.headers.get('User-Agent') ?? '';
  if (!ua.trim() || botAgent.test(ua)) {
    throw fail(403, 'Automated crawler or bot requests are not allowed.');
  }
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (request.method !== 'GET' && fetchSite && fetchSite !== 'same-origin') {
    throw fail(403, 'Cross-site API requests are not allowed.');
  }
}

async function dispatch(request, env, url, traceId, operations, ctx) {
  const { pathname, searchParams, origin } = url;
  const method = request.method;
  const route = `${method} ${pathname}`;
  const isolated = env.SYNTHETIC_FIXTURE === '1' && url.hostname === '127.0.0.1';
  guardApiBots(request, pathname, isolated);
  const cf = request.cf ?? {};
  const clientIp = (isolated && request.headers.get('X-Certiprep-Fixture-Peer')) || request.headers.get('CF-Connecting-IP') || '127.0.0.1';
  const geo = {
    ip: clientIp,
    country: typeof cf.country === 'string' && cf.country ? cf.country : (url.hostname === '127.0.0.1' ? 'Local' : 'Unknown'),
    region: typeof cf.region === 'string' ? cf.region : '',
    city: typeof cf.city === 'string' ? cf.city : '',
  };
  const requestOrigin = request.headers.get('Origin');
  if (!['GET', 'HEAD'].includes(method) && requestOrigin !== origin && !(route === 'POST /__upload' && !requestOrigin)) {
    throw fail(403, 'Request origin is not allowed.');
  }
  if (route === 'GET /healthz') {
    try {
      await env.DB.prepare('SELECT id FROM users LIMIT 1').first();
      return Response.json({ status: 'ok', database: 'd1' });
    } catch { throw fail(503, 'The database is unavailable.'); }
  }
  if (pathname === '/__upload') {
    if (method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    return Response.json({ bytes: await readStream(request, 10 * 1024 * 1024) });
  }
  const secure = url.protocol === 'https:';
  const cookie = cookieFor(request, secure);
  const device = deviceFor(request, secure);
  const accounts = openEdgeAccounts(env.DB, { security: edgeSecurity(operations), ...(isolated && { registrationLimit: 250 }) });
  const administration = openEdgeAdministration(env.DB);
  const attempts = openEdgeAttempts(env.DB, { banksBucket: env.EXAM_BANKS ?? env.REPORTS });
  const audit = (action, actorId, targetId, outcome) => prepareAudit(env.DB, { action, actorId, targetId, outcome, traceId }).run();
  const userFor = () => accounts.getSession(cookie.rawId);
  async function requireUser() {
    const user = await userFor();
    if (!user) throw fail(401, 'Sign in to continue.');
    return user;
  }
  async function metrics() {
    const stamp = Date.now();
    const snapshot = await operations.metrics(stamp, await readEdgeAdminMetrics(env.DB, () => stamp));
    return { ...snapshot, reportExport: true };
  }

  const track = (user, action = route, offline = false) => {
    if (!user) return;
    const now = Date.now();
    if (!offline && !LIFECYCLE_ACTIONS.has(action)) {
      const prev = lastTouchByUser.get(user.id) ?? 0;
      if (now - prev < TOUCH_THROTTLE_MS) return;
    }
    if (lastTouchByUser.size > 5_000) lastTouchByUser.clear();
    lastTouchByUser.set(user.id, now);
    ctx?.waitUntil(operations.touchUser({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      ip: geo.ip,
      country: geo.country,
      region: geo.region,
      city: geo.city,
      deviceId: device.id,
      action,
      at: now,
      offline,
    }));
  };

  switch (route) {
    case 'GET /api/catalog':
      return Response.json(
        { banks: attempts.catalog() },
        { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } },
      );
    case 'GET /api/auth/session': {
      const siteKey = turnstileSiteKey(env);
      const headers = new Headers();
      if (device.needsCookie) headers.append('Set-Cookie', device.setCookie());
      const user = await userFor();
      if (user) track(user, 'session');
      const examLockMs = user?.role === 'candidate' ? await administration.examLock(user.id) : 0;
      return Response.json({ user, ...(siteKey && { turnstileSiteKey: siteKey }), ...(examLockMs && { examLockMs }) }, { headers });
    }
    case 'POST /api/auth/register':
    case 'POST /api/auth/login': {
      const registration = pathname.endsWith('/register');
      const input = await readJson(request);
      const address = (isolated && request.headers.get('X-Certiprep-Fixture-Peer')) || request.headers.get('CF-Connecting-IP');
      const security = edgeSecurity(operations);
      try {
        if (registration && !isolated && address && isIP(address)) {
          await security.rateLimit(`register:ip:${address}`, 10, DAY_WINDOW_MS);
        }
        await verifyTurnstile(env, {
          token: input.turnstileToken, action: registration ? 'register' : 'login',
          hostname: url.hostname, ip: address && isIP(address) ? address : undefined,
        });
        if (registration && !isolated && device.cookieId) {
          await security.rateLimit(`register:device:${device.cookieId}`, 3, DAY_WINDOW_MS);
        }
        const { user, sessionId } = await accounts[registration ? 'register' : 'login'](
          input, address && isIP(address) ? address : 'unknown', cookie.rawId, request.signal, traceId,
        );
        const headers = new Headers();
        headers.append('Set-Cookie', cookie.set(sessionId, SESSION_TTL_MS / 1000));
        if (device.needsCookie) headers.append('Set-Cookie', device.setCookie());
        track(user, registration ? 'register' : 'login');
        return Response.json({ user }, { status: registration ? 201 : 200, headers });
      } catch (error) {
        if (!registration && error?.status === 401) {
          try { await audit('auth.sign_in_denied', undefined, undefined, 'denied'); } catch { /* Preserve the authentication response. */ }
        }
        throw error;
      }
    }
    case 'GET /api/account-study-state': {
      const user = await requireUser();
      return Response.json(await openMistakeReview(env.DB, 'edge', attempts).state(user.id));
    }
    case 'POST /api/review-position': {
      const user = await requireUser();
      return Response.json(await openMistakeReview(env.DB, 'edge', attempts).resume(user.id, await readJson(request, 512)));
    }
    case 'POST /api/announcements/read': {
      const user = await requireUser();
      return Response.json(await openMistakeReview(env.DB, 'edge', attempts).readNotice(user.id));
    }
    case 'GET /api/mistake-review': {
      const user = await requireUser();
      return Response.json(await openMistakeReview(env.DB, 'edge', attempts).list(user.id, url.searchParams.get('attempt')));
    }
    case 'POST /api/mistake-review': {
      const user = await requireUser();
      return Response.json(await openMistakeReview(env.DB, 'edge', attempts).submit(user.id, await readJson(request, 4096)));
    }
    case 'GET /api/saved-exams': {
      const user = await requireUser();
      return Response.json({ entries: await openSavedExams(env.DB, 'edge').list(user.id) });
    }
    case 'POST /api/saved-exams': {
      const user = await requireUser();
      return Response.json(await openSavedExams(env.DB, 'edge').set(user.id, await readJson(request, 512)));
    }
    case 'GET /api/profile': {
      const user = await requireUser();
      const [profile, quota] = await Promise.all([accounts.profile(cookie.rawId), attempts.quota(user)]);
      return Response.json({ profile, quota });
    }
    case 'POST /api/profile/name':
      await requireUser();
      return Response.json({ profile: await accounts.updateProfile(cookie.rawId, await readJson(request)) });
    case 'POST /api/profile/password':
      await requireUser();
      return Response.json({ profile: await accounts.changePassword(cookie.rawId, await readJson(request), request.signal) });
    case 'POST /api/auth/logout': {
      const user = await userFor();
      await accounts.logout(cookie.rawId, traceId);
      if (user) {
        track(user, 'logout', true);
        await cancelCheckInForUser(env, user.id);
      }
      return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie.set() } });
    }
    case 'POST /api/auth/devtools-shortcut': {
      const user = await requireUser();
      if (user.role === 'candidate') {
        await edgeSecurity(operations).rateLimit(`devtools-shortcut:${user.id}`, 1, EXAM_LOCK_MS);
        await audit(shortcutAction, user.id, undefined, 'denied');
      }
      return Response.json({ examLockMs: user.role === 'candidate' ? EXAM_LOCK_MS : 0 });
    }
    case 'POST /api/certification-requests': {
      const user = await requireUser();
      const detail = certificationRequestDetail(await readJson(request, 2048));
      await edgeSecurity(operations).rateLimit(`certification-request:${user.id}`, 4);
      await administration.record({ action: certificationRequestAction, actorId: user.id, detail, traceId });
      return new Response(null, { status: 204 });
    }
    case 'POST /api/telemetry/browser':
      await readJson(request, 512);
      return new Response(null, { status: 204 });
    case 'GET /__relay':
      return handleCheckIn(request, env, await userFor());
    case 'POST /api/relay/pair': {
      const user = await requireUser();
      if (!isolated) await edgeSecurity(operations).rateLimit(`relay:pair:${user.id}`, 10);
      const response = await handleCheckIn(request, env, user);
      if (response.ok) {
        const { sessionId } = await response.clone().json();
        try { await audit('relay.paired', user.id, sessionId); }
        catch (error) { await cancelCheckInForUser(env, user.id); throw error; }
      }
      return response;
    }
    case 'POST /api/relay/cancel': {
      const user = await requireUser();
      const response = await handleCheckIn(request, env, user);
      if (response.ok) await audit('relay.cancelled', user.id);
      return response;
    }
  }

  if (pathname.startsWith('/api/admin/')) {
    const actor = await requireUser();
    if (actor.role !== 'admin') {
      try {
        if (!isolated) await edgeSecurity(operations).rateLimit(`admin:denied:${actor.id}`, 5);
        await audit('admin.access_denied', actor.id, undefined, 'denied');
      } catch { /* Always return 403 even when audit logging is throttled. */ }
      throw fail(403, 'Administrator access required.');
    }
    if (route === 'GET /api/admin/access') return Response.json({ user: actor, features: { operationsConsole: true } });
    if (route === 'GET /api/admin/metrics') return Response.json(await metrics());
    if (route === 'GET /api/admin/overview') return Response.json(await administration.overview(searchParams.get('q') ?? '', {
      pageSize: searchParams.has('limit') ? Number(searchParams.get('limit')) : undefined,
      usersBefore: searchParams.get('usersBefore'), eventsBefore: searchParams.get('eventsBefore'),
      view: searchParams.get('view'), role: searchParams.get('role'), status: searchParams.get('status'),
      trace: searchParams.get('trace') ?? '', action: searchParams.get('action') ?? '', outcome: searchParams.get('outcome'),
    }));
    if (route === 'GET /api/admin/attempts') return Response.json(await administration.listAttempts({
      q: searchParams.get('q') ?? '', status: searchParams.get('status'), before: searchParams.get('before'),
      limit: searchParams.has('limit') ? Number(searchParams.get('limit')) : undefined,
    }));
    const attemptId = /^\/api\/admin\/attempts\/([a-zA-Z0-9_-]{1,80})$/.exec(pathname)?.[1];
    if (method === 'GET' && attemptId) return Response.json({ attempt: await administration.getAttempt(attemptId) });
    if (route === 'POST /api/admin/reports') {
      const id = crypto.randomUUID();
      const key = `operations/${id}.json`;
      const snapshot = await metrics();
      await env.REPORTS.put(key, JSON.stringify(snapshot), { httpMetadata: { contentType: 'application/json' } });
      try { await audit('admin.report_exported', actor.id, id); }
      catch (error) {
        await env.REPORTS.delete(key);
        throw error;
      }
      return Response.json({ download: `/api/admin/reports/${id}` }, { status: 201 });
    }
    const report = pathname.slice('/api/admin/reports/'.length);
    if (method === 'GET' && pathname.startsWith('/api/admin/reports/') && reportId.test(report)) {
      const object = await env.REPORTS.get(`operations/${report}.json`);
      if (!object) throw fail(404, 'Report was not found.');
      return new Response(object.body, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="certiprep-operations.json"' } });
    }
    const quotaTarget = /^\/api\/admin\/users\/([a-zA-Z0-9-]{1,80})\/quota$/.exec(pathname)?.[1];
    if (method === 'POST' && quotaTarget) {
      const input = await readJson(request);
      return Response.json(await administration.grantQuota(actor.id, quotaTarget, input.amount ?? 10, traceId));
    }
    const target = /^\/api\/admin\/users\/([a-zA-Z0-9-]{1,80})$/.exec(pathname)?.[1];
    if (method === 'POST' && target) {
      const input = await readJson(request);
      const user = await administration.update(actor.id, target, input, traceId);
      await cancelCheckInForUser(env, target);
      return Response.json({ user });
    }
    throw fail(404, 'Endpoint not found.');
  }

  if (!/^\/api\/(?:exams$|attempts(?:\/|$))/.test(pathname)) throw fail(404, 'Endpoint not found.');
  const user = await requireUser();
  track(user, route);
  if (user.role === 'candidate' && await administration.examLock(user.id)) throw examLockError();
  switch (route) {
    case 'GET /api/exams':
      return Response.json(
        { banks: attempts.catalog() },
        { headers: { 'Cache-Control': 'private, max-age=300' } },
      );
    case 'GET /api/attempts/active': return Response.json({ attempt: await attempts.active(user.id, traceId) });
    case 'GET /api/attempts/history': return Response.json({ entries: await attempts.history(user.id, traceId) });
    case 'POST /api/attempts/import': {
      if (!isolated) await edgeSecurity(operations).rateLimit(`attempt:import:${user.id}`, 5);
      const { entries } = await readJson(request, 256 * 1024);
      const result = await attempts.importLegacy((await requireUser()).id, entries);
      if (result.imported) await audit('attempt.history_imported', user.id);
      return Response.json(result);
    }
    case 'POST /api/attempts/quota-request': {
      const current = await requireUser();
      if (!isolated) await edgeSecurity(operations).rateLimit(`attempt:quota-req:${current.id}`, 3);
      const input = await readJson(request);
      return Response.json(await attempts.requestQuota(current.id, input.note, traceId), { status: 201 });
    }
    case 'POST /api/attempts': {
      const current = await requireUser();
      const input = await readJson(request);
      const existing = await attempts.active(current.id, traceId);
      if (existing) return Response.json(existing, { status: 201 });
      const address = (isolated && request.headers.get('X-Certiprep-Fixture-Peer')) || request.headers.get('CF-Connecting-IP');
      await verifyTurnstile(env, {
        token: input.turnstileToken,
        action: 'start_exam',
        hostname: url.hostname,
        ip: address && isIP(address) ? address : undefined,
      });
      if (current.role !== 'admin' && !isolated) {
        const security = edgeSecurity(operations);
        await security.rateLimit(`attempt:start:${current.id}`, 5);
        if (device.cookieId) {
          await security.rateLimit(`attempt:daily:device:${device.cookieId}`, 5, DAY_WINDOW_MS);
        }
        if (address && isIP(address)) {
          await security.rateLimit(`attempt:daily:ip:${address}`, 8, DAY_WINDOW_MS);
        }
      }
      return Response.json(await attempts.start(current, input, traceId), { status: 201 });
    }
  }
  const match = /^\/api\/attempts\/([\w-]{1,80})(?:\/(actions|submit))?$/.exec(pathname);
  if (match) {
    const [, id, operation] = match;
    if (method === 'GET' && !operation) return Response.json(await attempts.get(user.id, id, traceId));
    if (method === 'POST' && operation) {
      const input = await readJson(request);
      const current = await requireUser();
      return Response.json(operation === 'actions'
        ? await attempts.act(current.id, id, input, { progressOnly: searchParams.get('view') === 'progress', traceId })
        : await attempts.submit(current.id, id, input, traceId));
    }
  }
  throw fail(404, 'Endpoint not found.');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const traceId = traceFrom(request);
    const operations = env.OPERATIONS.getByName('runtime');
    const started = Date.now();
    let response;
    try { response = await dispatch(request, env, url, traceId, operations, ctx); }
    catch (error) {
      const status = Number.isInteger(error?.status) && ((error.status >= 400 && error.status < 500) || error.status === 503) ? error.status : 500;
      if (status === 500) console.error('CertiPrep Worker request failed', { traceId, route: apiRoute(url.pathname), type: error?.name });
      response = Response.json({ error: status === 500 ? 'The request could not be completed.' : error.message,
        ...(status < 500 && error.code && { code: error.code }) }, { status });
      if (['auth_queue_full', 'auth_queue_timeout'].includes(error?.code)) response.headers.set('Retry-After', '2');
    }
    if (url.pathname.startsWith('/api/') && !['/api/admin/metrics', '/api/telemetry/browser'].includes(url.pathname)) {
      ctx.waitUntil(operations.observe(response.status, Date.now() - started));
    }
    if (response.webSocket) return response;
    const result = new Response(response.body, response);
    for (const [key, value] of Object.entries(defaultHeaders)) result.headers.set(key, value);
    result.headers.set('X-Certiprep-Trace-Id', traceId);
    return result;
  },
};
