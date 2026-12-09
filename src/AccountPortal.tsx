import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AccountRequestError, getAccountSession, loginAccount, logoutAccount, registerAccount, SESSION_INVALID_EVENT } from './account-client';
import type { AccountUser } from './account-client';
import { createPracticeStorage } from './account-storage';
import TurnstileChallenge from './TurnstileChallenge';
import OfflinePage from './OfflinePage';
import { NetworkBanner } from './network-status';
import { clearAttemptClientCaches } from './attempt-client';
import './accounts.css';

const AdminDashboard = lazy(() => import('./AdminDashboard'));

type SessionView = { status: 'checking' | 'unavailable' } | { status: 'ready'; user: AccountUser | null };

function AccountFrame({ children }: { children: ReactNode }) {
  return <div className="account-portal">
    <header className="account-brand"><span className="account-brand-mark" aria-hidden="true">CP</span>CertiPrep</header>
    <main className="account-main">{children}</main>
    <footer className="account-footer">Certification practice simulator</footer>
  </div>;
}

function CredentialsForm({ onAuthenticated, turnstileSiteKey }: {
  onAuthenticated: (user: AccountUser) => void;
  turnstileSiteKey?: string;
}) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challengeVersion, setChallengeVersion] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = register ? 'Create your account' : 'Sign in to CertiPrep';

  useEffect(() => { heading.current?.focus(); }, [register]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (turnstileSiteKey && !turnstileToken)) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    const password = String(data.get('password') ?? '');
    setPending(true);
    setError('');
    try {
      const { user } = register
        ? await registerAccount(email, password, String(data.get('displayName') ?? '').trim(), turnstileToken ?? undefined)
        : await loginAccount(email, password, turnstileToken ?? undefined);
      onAuthenticated(user);
    } catch (reason) {
      setError(reason instanceof AccountRequestError ? reason.message : 'The account service is unavailable. Please try again.');
      setTurnstileToken(null);
      setChallengeVersion(value => value + 1);
      setPending(false);
    }
  }

  return <AccountFrame>
    <section className="account-card" aria-labelledby="account-title">
      <h1 id="account-title" tabIndex={-1} ref={heading}>{title}</h1>
      <p>Rehearse exam day and keep track of your practice.</p>
      <form key={String(register)} onSubmit={submit} aria-busy={pending}>
        {register && <label>Display name<input name="displayName" autoComplete="name" required maxLength={80} /></label>}
        <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
        <label>Password<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'}
          required minLength={register ? 12 : undefined} maxLength={256} aria-describedby={register ? 'password-hint' : undefined} /></label>
        {register && <p className="account-field-hint" id="password-hint">Use at least 12 characters.</p>}
        {turnstileSiteKey && <TurnstileChallenge key={`${turnstileSiteKey}:${challengeVersion}`} siteKey={turnstileSiteKey}
          action={register ? 'register' : 'login'} disabled={pending} onToken={setTurnstileToken} />}
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="account-submit" type="submit" disabled={pending || Boolean(turnstileSiteKey && !turnstileToken)}>
          {register ? (pending ? 'Creating account…' : 'Create account') : (pending ? 'Signing in…' : 'Sign in')}
        </button>
      </form>
      <button className="account-switch" type="button" disabled={pending} onClick={() => { setError(''); setTurnstileToken(null); setRegister(!register); }}>
        {register ? 'Back to sign in' : 'Create an account'}
      </button>
    </section>
  </AccountFrame>;
}

export default function AccountPortal({ initialAdmin = false, children }: {
  initialAdmin?: boolean;
  children: (user: AccountUser, turnstileSiteKey?: string) => ReactNode;
}) {
  const [session, setSession] = useState<SessionView>({ status: 'checking' });
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string>();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [showAdmin, setShowAdmin] = useState(initialAdmin);
  const request = useRef<AbortController | undefined>(undefined);
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const currentAccount = useRef<AccountUser | null>(null);

  const showSession = useCallback((user: AccountUser | null) => {
    const prior = currentAccount.current;
    if (prior && prior.id !== user?.id) {
      clearAttemptClientCaches();
      try { createPracticeStorage(prior.id).session.clear(); } catch { /* Account scopes remain separate. */ }
    }
    if (prior?.id !== user?.id || user?.role !== 'admin') setShowAdmin(initialAdmin && user?.role === 'admin');
    currentAccount.current = user;
    setSession({ status: 'ready', user });
  }, [initialAdmin]);

  const refresh = useCallback(async (hideWorkspace = true) => {
    if (!hideWorkspace && request.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (hideWorkspace) setSession({ status: 'checking' });
    try {
      const { user, turnstileSiteKey } = await getAccountSession(controller.signal);
      if (!controller.signal.aborted) {
        setTurnstileSiteKey(turnstileSiteKey);
        showSession(user);
      }
    } catch {
      if (!controller.signal.aborted && hideWorkspace) setSession({ status: 'unavailable' });
    } finally {
      if (request.current === controller) request.current = undefined;
    }
  }, [showSession]);

  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(false); };
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    const onSessionInvalid = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener(SESSION_INVALID_EVENT, onSessionInvalid);
    if ('BroadcastChannel' in window) {
      const broadcaster = new BroadcastChannel('certiprep-account');
      channel.current = broadcaster;
      broadcaster.onmessage = event => { if (event.data === 'session-changed') void refresh(); };
    }
    return () => {
      request.current?.abort();
      channel.current?.close();
      channel.current = undefined;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener(SESSION_INVALID_EVENT, onSessionInvalid);
    };
  }, [refresh]);

  function changeSession(user: AccountUser | null) {
    request.current?.abort();
    showSession(user);
    channel.current?.postMessage('session-changed');
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      await logoutAccount();
      changeSession(null);
    } catch {
      setSignOutError('Could not sign out. Check your connection and try again.');
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    if (session.status !== 'ready' || !session.user || session.user.role === 'admin') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toUpperCase();
      const mod = event.ctrlKey || event.metaKey;
      const devtoolsShortcut =
        event.key === 'F12'
        || (mod && event.shiftKey && ['I', 'J', 'C', 'K'].includes(key))
        || (mod && key === 'U');
      if (devtoolsShortcut) event.preventDefault();
    };
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [session]);

  if (session.status === 'checking') return <AccountFrame><p role="status">Checking your session…</p></AccountFrame>;
  if (session.status === 'unavailable') return <OfflinePage onRetry={() => { void refresh(); }} />;

  if (session.status === 'ready' && session.user) return <div className="account-workspace" key={session.user.id}>
    <NetworkBanner onRetry={() => { void refresh(false); }} />
    <div className="account-session-bar" aria-label="Account actions" role="region">
      <span>{session.user.displayName}</span>
      {session.user.role === 'admin' && !showAdmin && <button type="button" onClick={() => setShowAdmin(true)}>Admin dashboard</button>}
      <button type="button" onClick={() => { void signOut(); }} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
    </div>
    {signOutError && <p role="alert" className="account-session-error">{signOutError}</p>}
    {initialAdmin && session.user.role !== 'admin'
      ? <main className="account-main">
          <section className="account-card" aria-labelledby="admin-denied-title">
            <p className="account-eyebrow">Error 403</p>
            <h1 id="admin-denied-title">Admin access required</h1>
            <p className="account-copy">This account does not have administrator permissions for <code>/admin-cert</code>.</p>
            <a className="account-submit" href="/" style={{ display: 'inline-block', textAlign: 'center', textDecoration: 'none' }}>Back to practice courses</a>
          </section>
        </main>
      : showAdmin && session.user.role === 'admin'
        ? <Suspense fallback={<main className="report-content" role="status">Loading admin dashboard…</main>}><AdminDashboard onDashboard={() => { setShowAdmin(false); if (/^\/admin-cert\/?$/.test(location.pathname)) history.replaceState(null, '', '/'); void refresh(false); }} /></Suspense>
        : children(session.user, turnstileSiteKey)}
  </div>;
  return <CredentialsForm key={turnstileSiteKey ?? 'unconfigured'} onAuthenticated={changeSession} turnstileSiteKey={turnstileSiteKey} />;
}
