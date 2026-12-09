import { randomBytes } from 'node:crypto';

const MAX_PENDING = 512;
const REPORT_TTL_MS = 30_000;
const nanos = () => BigInt(Date.now()) * 1_000_000n;
const id = bytes => randomBytes(bytes).toString('hex');
const attr = (key, value) => ({ key, value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: value } });

function readContext(value) {
  if (typeof value !== 'string') return null;
  const match = /^00-([a-f0-9]{32})-([a-f0-9]{16})-([a-f0-9]{2})$/.exec(value);
  if (!match || /^0+$/.test(match[1]) || /^0+$/.test(match[2])) return null;
  return { traceId: match[1], spanId: match[2], flags: Number.parseInt(match[3], 16) };
}

export function apiRoute(pathname) {
  if (pathname === '/api/certification-requests') return pathname;
  if (/^\/api\/auth\/(?:session|register|login|logout|devtools-shortcut)$/.test(pathname)) return pathname;
  if (/^\/api\/admin\/(?:access|overview|metrics|attempts)$/.test(pathname)) return pathname;
  if (/^\/api\/admin\/attempts\/[\w-]+$/.test(pathname)) return '/api/admin/attempts/:id';
  if (/^\/api\/admin\/users\/[a-zA-Z0-9-]+$/.test(pathname)) return '/api/admin/users/:id';
  if (/^\/api\/(?:exams|attempts(?:\/(?:active|history|import))?|relay\/(?:pair|cancel))$/.test(pathname)) return pathname;
  const attempt = /^\/api\/attempts\/[\w-]+(?:\/(actions|submit))?$/.exec(pathname);
  return attempt ? `/api/attempts/:id${attempt[1] ? `/${attempt[1]}` : ''}` : '/api/unknown';
}

export function createTelemetry({ endpoint = process.env.CERTIPREP_TRACE_HTTP_ENDPOINT, structuredLogs = process.env.CERTIPREP_TRACE_LOG === '1' } = {}) {
  if (endpoint) {
    const url = new URL(endpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error('Invalid trace export endpoint.');
  }

  const queue = [];
  const awaitingBrowser = new Map();
  let timer;
  let exporting = false;
  let closed = false;

  function schedule() {
    if (!closed && !timer && !exporting) timer = setTimeout(flush, 100).unref();
  }

  async function flush() {
    timer = undefined;
    if (!queue.length || exporting) return;
    exporting = true;
    const spans = queue.splice(0, 128);
    try {
      const resourceSpans = [true, false].flatMap(browser => {
        const group = spans.filter(span => (span.kind === 3 && span.name.startsWith('browser ')) === browser);
        return group.length ? [{
          resource: { attributes: [attr('service.name', browser ? 'certiprep-browser' : 'certiprep-api')] },
          scopeSpans: [{ scope: { name: 'certiprep' }, spans: group }],
        }] : [];
      });
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resourceSpans }), signal: AbortSignal.timeout(2000), redirect: 'error' });
      await response.body?.cancel();
    } catch { /* Telemetry delivery cannot interrupt the application. */ }
    finally {
      exporting = false;
      if (queue.length) schedule();
    }
  }

  function push({ traceId, spanId, parentSpanId, name, start, end, kind, status, attributes }) {
    if (!endpoint || closed || queue.length >= MAX_PENDING) return;
    queue.push({ traceId, spanId, ...(parentSpanId ? { parentSpanId } : {}), name, kind,
      startTimeUnixNano: start.toString(), endTimeUnixNano: end.toString(),
      status: { code: status >= 500 ? 2 : 0 }, attributes,
    });
    schedule();
  }

  return {
    startRequest(req, res, pathname) {
      const parent = readContext(req.headers.traceparent);
      const traceId = parent?.traceId ?? id(16);
      const spanId = id(8);
      const start = nanos();
      const route = apiRoute(pathname);
      const method = ['GET', 'POST', 'HEAD'].includes(req.method) ? req.method : 'OTHER';
      const sampled = Boolean(endpoint && (!parent || (parent.flags & 1)));
      const requestName = `${method} ${route}`;
      res.setHeader('X-Certiprep-Trace-Id', traceId);
      if (sampled && parent && route !== '/api/unknown') {
        while (awaitingBrowser.size >= MAX_PENDING) awaitingBrowser.delete(awaitingBrowser.keys().next().value);
        awaitingBrowser.set(`${traceId}:${parent.spanId}`, { start, requestName, method, route, expiresAt: Date.now() + REPORT_TTL_MS });
        res.setHeader('X-Certiprep-Report-Browser-Trace', '1');
      }
      res.once('finish', () => {
        const status = res.statusCode;
        if (structuredLogs) console.info(JSON.stringify({ kind: 'request', traceId, method, route, status, durationMs: Number((nanos() - start) / 1_000_000n) }));
        if (sampled) push({ traceId, spanId, parentSpanId: parent?.spanId, name: requestName, start, end: nanos(), kind: 2, status,
          attributes: [attr('http.request.method', method), attr('http.route', route), attr('http.response.status_code', status)],
        });
      });
      return {
        traceId,
        async storage(operation, work) {
          const began = nanos();
          let status = 200;
          try { return await work(); }
          catch (error) { status = error?.status ?? 500; throw error; }
          finally {
            if (sampled) push({ traceId, spanId: id(8), parentSpanId: spanId, name: operation, start: began, end: nanos(), kind: 3,
              status, attributes: [attr('db.system.name', 'sqlite'), attr('db.operation.name', operation)],
            });
          }
        },
      };
    },
    browser(value, input) {
      const parent = readContext(value);
      if (!parent || !Number.isFinite(input.durationMs) || input.durationMs < 0 || input.durationMs > REPORT_TTL_MS ||
          !Number.isInteger(input.status) || input.status < 100 || input.status > 599) return;
      const key = `${parent.traceId}:${parent.spanId}`;
      const entry = awaitingBrowser.get(key);
      awaitingBrowser.delete(key);
      if (!entry || entry.expiresAt <= Date.now()) return;
      const end = nanos();
      const estimatedStart = end - BigInt(Math.round(input.durationMs * 1_000_000));
      push({ traceId: parent.traceId, spanId: parent.spanId, name: `browser ${entry.requestName}`,
        start: estimatedStart < entry.start ? estimatedStart : entry.start, end, kind: 3, status: input.status,
        attributes: [attr('http.request.method', entry.method), attr('http.route', entry.route), attr('http.response.status_code', input.status)],
      });
    },
    close() { closed = true; clearTimeout(timer); awaitingBrowser.clear(); queue.length = 0; },
  };
}
