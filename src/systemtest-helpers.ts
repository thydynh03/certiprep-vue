export type CheckStatus = 'pending' | 'running' | 'pass' | 'fail' | 'warn';
export const SYSTEM_TEST_KEY = 'certiprep-vue.systemtest.v1';
export const DOWNLOAD_BYTES = 8 * 1024 * 1024;
export const UPLOAD_BYTES = 2 * 1024 * 1024;
export const CLOUDFLARE_DOWNLOAD_BYTES = 10_000_000;
export const CLOUDFLARE_ORIGIN = 'https://speed.cloudflare.com';
export const MIC_THRESHOLD = 0.015;

// Decimal megabits per second; timings are measured in milliseconds.
export function calculateMbps(bytes: number, elapsedMs: number): number {
  if (!Number.isFinite(bytes) || !Number.isFinite(elapsedMs) || bytes <= 0 || elapsedMs <= 0) return 0;
  return bytes * 8 / (elapsedMs * 1000);
}
export function speedStatus(mbps: number, direction: 'download' | 'upload'): CheckStatus {
  return Number.isFinite(mbps) && mbps >= (direction === 'download' ? 6 : 2) ? 'pass' : 'fail';
}
export function cameraStatus(width: number, height: number): CheckStatus {
  return Number.isFinite(width) && Number.isFinite(height) && width >= 640 && height >= 480 ? 'pass' : 'fail';
}
export function screenStatus(width: number, height: number, extended?: boolean): CheckStatus {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1024 || height < 768 || extended === true) return 'fail';
  return extended === false ? 'pass' : 'warn';
}
export function combineStatuses(statuses: CheckStatus[]): CheckStatus {
  if (statuses.includes('running')) return 'running';
  if (statuses.includes('pending') || !statuses.length) return 'pending';
  if (statuses.includes('fail')) return 'fail';
  return statuses.includes('warn') ? 'warn' : 'pass';
}
export function latencyStats(samples: number[]) {
  if (!samples.length || samples.some(n => !Number.isFinite(n) || n < 0)) return { latency: 0, jitter: 0 };
  const latency = samples.reduce((sum, n) => sum + n, 0) / samples.length;
  const jitter = samples.length > 1 ? samples.slice(1).reduce((sum, n, i) => sum + Math.abs(n - samples[i]), 0) / (samples.length - 1) : 0;
  return { latency, jitter };
}
export interface LastSystemTest { passed: boolean; date: string; checks: Record<string, CheckStatus> }
export function readLastSystemTest(storage?: Pick<Storage, 'getItem'>): LastSystemTest | null {
  try {
    const value = JSON.parse((storage ?? globalThis.localStorage)?.getItem(SYSTEM_TEST_KEY) ?? 'null');
    return value && typeof value.passed === 'boolean' && typeof value.date === 'string' && Number.isFinite(Date.parse(value.date)) ? value : null;
  } catch { return null; }
}

export async function measureNetwork(signal: AbortSignal, baseUrl = '/') {
  async function request(path: string, options: RequestInit = {}) {
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    const timer = setTimeout(abort, 30000);
    try {
      const response = await fetch(`${path}${path.includes('?') ? '&' : '?'}t=${Date.now()}-${Math.random()}`, {
        ...options, cache: 'no-store', signal: timeout.signal,
      });
      if (!response.ok) throw new Error(`Network endpoint returned HTTP ${response.status}.`);
      const data = await response.arrayBuffer();
      return { response, data };
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort); }
  }
  async function measure(local: boolean) {
    const server = local ? 'Local server' : 'Cloudflare (speed.cloudflare.com)';
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const { data } = await request(local ? `${baseUrl}speedtest-ping.txt` : `${CLOUDFLARE_ORIGIN}/__down?bytes=0`);
      if (local ? new TextDecoder().decode(data).trim() !== 'ping' : data.byteLength !== 0) throw new Error('Latency test response unavailable.');
      samples.push(performance.now() - start);
    }
    const start = performance.now();
    const download = await request(local ? `${baseUrl}speedtest.bin` : `${CLOUDFLARE_ORIGIN}/__down?bytes=${CLOUDFLARE_DOWNLOAD_BYTES}`);
    const down = calculateMbps(download.data.byteLength, performance.now() - start);
    if (download.data.byteLength !== (local ? DOWNLOAD_BYTES : CLOUDFLARE_DOWNLOAD_BYTES)) throw new Error('Download test file unavailable or incomplete.');
    let uploadStatus: CheckStatus = 'warn';
    let uploadDetail = 'Upload: not measurable (local endpoint unavailable).';
    try {
      // A CORS-safelisted content type avoids an unnecessary upload preflight.
      const blob = new Blob([new Uint8Array(UPLOAD_BYTES)], { type: 'text/plain' });
      const uploadStart = performance.now();
      const upload = await request(local ? '/__upload' : `${CLOUDFLARE_ORIGIN}/__up`, { method: 'POST', body: blob });
      const up = calculateMbps(blob.size, performance.now() - uploadStart);
      if (local && (!upload.response.headers.get('content-type')?.includes('application/json') || JSON.parse(new TextDecoder().decode(upload.data)).bytes !== blob.size)) throw new Error('Upload receiver unavailable.');
      uploadStatus = speedStatus(up, 'upload');
      uploadDetail = `Upload: ${up.toFixed(2)} Mbps (${uploadStatus}).`;
    } catch (error) { if (!local || signal.aborted) throw error; }
    const { latency, jitter } = latencyStats(samples);
    return {
      server,
      status: combineStatuses([speedStatus(down, 'download'), uploadStatus, local ? 'warn' : 'pass']),
      detail: `Server: ${server}. Download: ${down.toFixed(2)} Mbps (${speedStatus(down, 'download')}). ${uploadDetail} Latency: ${latency.toFixed(1)} ms · Jitter: ${jitter.toFixed(1)} ms (5 requests).${local ? ' Cloudflare unavailable; measured against local server - not your real internet speed.' : ''}`,
    };
  }
  try { return await measure(false); }
  catch (error) {
    if (signal.aborted) throw error;
    try { return await measure(true); }
    catch (localError) { throw new Error(`Cloudflare unavailable; local server test failed. ${localError instanceof Error ? localError.message : 'Run again.'}`); }
  }
}
