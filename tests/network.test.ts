import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOUDFLARE_DOWNLOAD_BYTES, DOWNLOAD_BYTES, measureNetwork, UPLOAD_BYTES } from '../src/systemtest-helpers';

afterEach(() => vi.unstubAllGlobals());
function mockFetch(cloudFails = false, uploadFails = false) {
  const fetch = vi.fn(async (url: string, _options: RequestInit) => {
    if (url.includes('cloudflare') && (cloudFails || uploadFails && url.includes('__up'))) throw new TypeError('Failed to fetch');
    if (url.includes('__up')) return new Response(url.includes('cloudflare') ? '' : JSON.stringify({ bytes: UPLOAD_BYTES }), { headers: { 'content-type': 'application/json' } });
    return new Response(url.includes('speedtest-ping') ? 'ping' : new Uint8Array(url.includes('bytes=10000000') ? CLOUDFLARE_DOWNLOAD_BYTES : url.includes('speedtest.bin') ? DOWNLOAD_BYTES : 0));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
describe('Cloudflare network measurement', () => {
  it('measures five latency samples, 10 MB download and 2 MiB upload without local requests', async () => {
    const fetch = mockFetch();
    const result = await measureNetwork(new AbortController().signal);
    expect(result.server).toContain('Cloudflare');
    expect(result.status).toBe('pass');
    expect(fetch).toHaveBeenCalledTimes(7);
    expect(fetch.mock.calls.every(([url]) => url.includes('cloudflare') && url.includes('t='))).toBe(true);
    const options = fetch.mock.calls[6][1];
    expect(options.method).toBe('POST');
    expect((options.body as Blob).size).toBe(UPLOAD_BYTES);
  });
  it.each([[true, false], [false, true]])('falls back for failed Cloudflare latency or upload (%s, %s)', async (down, up) => {
    mockFetch(down, up);
    const result = await measureNetwork(new AbortController().signal);
    expect(result.server).toBe('Local server');
    expect(result.status).toBe('warn');
    expect(result.detail).toContain('measured against local server - not your real internet speed');
  });
  it('does not fall back when the caller cancels', async () => {
    const controller = new AbortController();
    const fetch = mockFetch(true);
    controller.abort();
    await expect(measureNetwork(controller.signal)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
