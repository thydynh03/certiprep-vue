import { once } from 'node:events';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { expect, test } from '@playwright/test';
import { createRuntime } from '../server/runtime.mjs';

type Span = { traceId: string; spanId: string; parentSpanId?: string; name: string };
type ExportBatch = { resourceSpans: { scopeSpans: { spans: Span[] }[] }[] };

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('An HTTP test port was not assigned.');
  return `http://127.0.0.1:${address.port}`;
}

function stop(server: Server) {
  const stopped = new Promise<void>(resolve => server.close(() => resolve()));
  // The page is still open here, and close() alone waits for the browser to release its connections.
  server.closeAllConnections();
  return stopped;
}

test('a real browser exports connected browser, API and database spans', async ({ page }) => {
  test.skip(process.env.CERTIPREP_BROWSER_RUNTIME === 'edge', 'Node OTLP export is checked in the baseline suite. Edge trace correlation is verified in the admin test.');
  const spans: Span[] = [];
  const collector = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString()) as ExportBatch;
    spans.push(...payload.resourceSpans.flatMap(resource => resource.scopeSpans.flatMap(scope => scope.spans)));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
  });
  const endpoint = `${await listen(collector)}/v1/traces`;
  const postgresUrl = process.env.CERTIPREP_BROWSER_POSTGRES_TRACE_URL;
  const runtime = await createRuntime({
    ...(postgresUrl ? { postgresUrl } : { databasePath: ':memory:' }),
    telemetryOptions: { endpoint },
  });
  try {
    const origin = await listen(runtime.server);
    const received = page.waitForResponse(response => response.url() === `${origin}/api/auth/session` && response.ok());
    await page.goto(origin);
    const response = await received;
    const traceparent = (await response.request().allHeaders()).traceparent;
    expect(traceparent).toMatch(/^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/);
    const [, traceId, browserId] = traceparent.split('-');
    expect(await response.headerValue('x-certiprep-trace-id')).toBe(traceId);
    await expect.poll(() => spans.filter(span => span.traceId === traceId).length).toBe(3);
    const browser = spans.find(span => span.traceId === traceId && span.name === 'browser GET /api/auth/session');
    const http = spans.find(span => span.traceId === traceId && span.name === 'GET /api/auth/session');
    const database = spans.find(span => span.traceId === traceId && span.name === 'session.read');
    expect(browser?.spanId).toBe(browserId);
    expect(http?.parentSpanId).toBe(browser?.spanId);
    expect(database?.parentSpanId).toBe(http?.spanId);
  } finally {
    runtime.stopRelay();
    await stop(runtime.server);
    await runtime.closed;
    await stop(collector);
  }
});
