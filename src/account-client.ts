export interface AccountUser {
  id: string;
  email: string;
  displayName: string;
  role: 'candidate' | 'admin';
}

export const SESSION_INVALID_EVENT = 'certiprep-session-invalid';
export const EXAM_LOCK_EVENT = 'certiprep-exam-locked';

export class AccountRequestError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message);
    this.name = 'AccountRequestError';
  }
}

const DEVICE_KEY = 'certiprep.device-id';

function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing && /^[a-f0-9-]{36}$/i.test(existing)) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, created);
    return created;
  } catch {
    return '';
  }
}

export async function accountRequest<T>(path: string, options: { body?: object; signal?: AbortSignal } = {}): Promise<T> {
  const hex = (size: number) => Array.from(crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('');
  const traceparent = `00-${hex(16)}-${hex(8)}-01`;
  const deviceId = getDeviceId();
  const start = performance.now();
  const timeoutSignal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(15000) : undefined;
  const signal = options.signal && timeoutSignal && 'any' in AbortSignal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : options.signal ?? timeoutSignal;

  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
      headers: {
        traceparent,
        ...(deviceId ? { 'X-Certiprep-Device': deviceId } : {}),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : {
        method: 'POST',
        body: JSON.stringify(options.body),
      }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError' && options.signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new AccountRequestError('The request timed out. Check your connection and try again.', 0, 'request_timeout');
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new AccountRequestError('You appear to be offline. Reconnect and try again.', 0, 'network_offline');
    }
    throw new AccountRequestError('Network error: could not reach the server. Please try again.', 0, 'network_error');
  }

  if (response.headers.get('X-Certiprep-Report-Browser-Trace') === '1') {
    void fetch('/api/telemetry/browser', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive: true,
      headers: { 'Content-Type': 'application/json', traceparent },
      body: JSON.stringify({ durationMs: performance.now() - start, status: response.status }),
    }).catch(() => { /* Tracing is optional. */ });
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event(SESSION_INVALID_EVENT));
    if (response.status === 423 && data?.code === 'exam_locked') window.dispatchEvent(new Event(EXAM_LOCK_EVENT));
    const message = typeof data?.error === 'string' ? data.error : 'The account service is unavailable. Please try again.';
    throw new AccountRequestError(message, response.status, data?.code);
  }
  if (data === null) throw new Error('The account service returned an invalid response.');
  return data as T;
}

export const getAccountSession = (signal?: AbortSignal) => accountRequest<{ user: AccountUser | null; turnstileSiteKey?: string; examLockMs?: number }>('/api/auth/session', { signal });
export const loginAccount = (email: string, password: string, turnstileToken?: string) => accountRequest<{ user: AccountUser }>('/api/auth/login', { body: { email, password, turnstileToken } });
export const registerAccount = (email: string, password: string, displayName: string, turnstileToken?: string) => accountRequest<{ user: AccountUser }>('/api/auth/register', { body: { email, password, displayName, turnstileToken } });
export const logoutAccount = () => accountRequest<void>('/api/auth/logout', { body: {} });
export const reportDevToolsShortcut = () => accountRequest<{ examLockMs: number }>('/api/auth/devtools-shortcut', { body: {} });
