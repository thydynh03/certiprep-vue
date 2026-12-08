export interface AccountUser {
  id: string;
  email: string;
  displayName: string;
  role: 'candidate' | 'admin';
}

export const SESSION_INVALID_EVENT = 'certiprep-session-invalid';

export class AccountRequestError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message);
    this.name = 'AccountRequestError';
  }
}

export async function accountRequest<T>(path: string, options: { body?: object; signal?: AbortSignal } = {}): Promise<T> {
  const hex = (size: number) => Array.from(crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('');
  const traceparent = `00-${hex(16)}-${hex(8)}-01`;
  const start = performance.now();
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: options.signal,
    headers: { traceparent, ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(options.body === undefined ? {} : {
      method: 'POST',
      body: JSON.stringify(options.body),
    }),
  });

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
    const message = typeof data?.error === 'string' ? data.error : 'The account service is unavailable. Please try again.';
    throw new AccountRequestError(message, response.status, data?.code);
  }
  if (data === null) throw new Error('The account service returned an invalid response.');
  return data as T;
}

export const getAccountSession = (signal?: AbortSignal) => accountRequest<{ user: AccountUser | null; turnstileSiteKey?: string }>('/api/auth/session', { signal });
export const loginAccount = (email: string, password: string, turnstileToken?: string) => accountRequest<{ user: AccountUser }>('/api/auth/login', { body: { email, password, turnstileToken } });
export const registerAccount = (email: string, password: string, displayName: string, turnstileToken?: string) => accountRequest<{ user: AccountUser }>('/api/auth/register', { body: { email, password, displayName, turnstileToken } });
export const logoutAccount = () => accountRequest<void>('/api/auth/logout', { body: {} });
