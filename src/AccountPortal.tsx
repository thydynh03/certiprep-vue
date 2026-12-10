import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AccountRequestError, EXAM_LOCK_EVENT, getAccountSession, loginAccount, logoutAccount, registerAccount, reportDevToolsShortcut, SESSION_INVALID_EVENT } from './account-client';
import type { AccountUser } from './account-client';
import { createPracticeStorage } from './account-storage';
import TurnstileChallenge from './TurnstileChallenge';
import OfflinePage from './OfflinePage';
import { NetworkBanner } from './network-status';
import { clearAttemptClientCaches } from './attempt-client';
import { useI18n } from './i18n';
import { GlobalControls } from './theme';
import Announcements from './Announcements';
import { examConfigs } from './data/exams';
import { isAuthPath, isPublicCatalogPath, loginDestination, loginPath } from './practice-routes';
import './accounts.css';

const AdminDashboard = lazy(() => import('./AdminDashboard'));
const PublicCatalog = lazy(() => import('./PublicCatalog'));

function PracticeLockDialog({ pending }: { pending: boolean }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog className="practice-lock" ref={dialog} aria-labelledby="practice-lock-title" onCancel={event => event.preventDefault()}>
    <h2 id="practice-lock-title">{t('lock.title')}</h2>
    <p>{pending ? t('lock.pending') : t('lock.msg')}</p>
  </dialog>;
}

type SessionView = { status: 'checking' | 'unavailable' } | { status: 'ready'; user: AccountUser | null };

function AccountFrame({ children, catalog = false }: {
  children: ReactNode; catalog?: boolean;
}) {
  const { t } = useI18n();
  return <div className="account-portal">
    <header className="account-brand">
      <a className="workspace-brand" href="/">{t('app.brand')}</a>
      <div className="workspace-tools">
        <GlobalControls />
        {catalog && <a className="public-sign-in" href="/login">{t('auth.signInTab')}</a>}
      </div>
    </header>
    <main className={catalog ? 'public-catalog-main' : 'account-main'}>{children}</main>
    <footer className="account-footer">{t('app.portal')}</footer>
  </div>;
}

function goToLoginDestination(user: AccountUser) {
  const destination = loginDestination(location.search, location.origin);
  if (!destination) return false;
  if (destination.pathname === '/exam-details') {
    const exam = destination.searchParams.get('exam');
    if (exam && examConfigs.some(config => config.id === exam)) {
      try { createPracticeStorage(user.id).local.setItem('certiprep.exam', exam); } catch { /* Open exam details without a remembered selection. */ }
    }
    destination.searchParams.delete('exam');
  }
  location.replace(destination.pathname + destination.search + destination.hash);
  return true;
}

function AccountRedirect({ user }: { user?: AccountUser }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!user) location.replace(loginPath(location.pathname + location.search + location.hash));
    else if (!goToLoginDestination(user)) location.replace('/');
  }, [user]);
  return <AccountFrame><p role="status">{t('auth.checking')}</p></AccountFrame>;
}

function CredentialsForm({ onAuthenticated, turnstileSiteKey }: {
  onAuthenticated: (user: AccountUser) => void;
  turnstileSiteKey?: string;
}) {
  const { t } = useI18n();
  const [register, setRegister] = useState(() => /^\/register\/?$/.test(location.pathname));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challengeVersion, setChallengeVersion] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = register ? t('auth.registerHeading') : t('auth.signInHeading');

  useEffect(() => { heading.current?.focus(); }, [register]);

  useEffect(() => {
    const sync = () => { setRegister(/^\/register\/?$/.test(location.pathname)); setError(''); setTurnstileToken(null); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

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
      if (goToLoginDestination(user)) {
        onAuthenticated(user);
        return;
      }
      history.replaceState(null, '', '/');
      onAuthenticated(user);
    } catch (reason) {
      setError(reason instanceof AccountRequestError ? reason.message : t('offline.msgError'));
      setTurnstileToken(null);
      setChallengeVersion(value => value + 1);
      setPending(false);
    }
  }

  return <AccountFrame>
    <section className="account-card" aria-labelledby="account-title">
      <h1 id="account-title" tabIndex={-1} ref={heading}>{title}</h1>
      <p>{t('app.portal')}</p>
      <form key={String(register)} onSubmit={submit} aria-busy={pending}>
        {register && <label>{t('auth.displayName')}<input name="displayName" autoComplete="name" required maxLength={80} /></label>}
        <label>{t('auth.email')}<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
        <label>{t('auth.password')}<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'}
          required minLength={register ? 12 : undefined} maxLength={256} aria-describedby={register ? 'password-hint' : undefined} /></label>
        {register && <p className="account-field-hint" id="password-hint">{t('auth.passwordHint')}</p>}
        {turnstileSiteKey && <TurnstileChallenge key={`${turnstileSiteKey}:${challengeVersion}`} siteKey={turnstileSiteKey}
          action={register ? 'register' : 'login'} disabled={pending} onToken={setTurnstileToken} />}
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="account-submit" type="submit" disabled={pending || Boolean(turnstileSiteKey && !turnstileToken)}>
          {register ? (pending ? t('auth.registering') : t('auth.registerBtn')) : (pending ? t('auth.signingIn') : t('auth.signInBtn'))}
        </button>
      </form>
      <div className="credentials-links">
        <button className="account-switch" type="button" disabled={pending} onClick={() => {
          setError('');
          setTurnstileToken(null);
          history.pushState(null, '', (register ? '/login' : '/register') + location.search);
          setRegister(!register);
        }}>
          {register ? t('auth.signInTab') : t('auth.registerTab')}
        </button>
        <a className="text-link" href="/">{t('common.backToCourses')}</a>
      </div>
    </section>
  </AccountFrame>;
}

export default function AccountPortal({ initialAdmin = false, children }: {
  initialAdmin?: boolean;
  children: (user: AccountUser, turnstileSiteKey?: string) => ReactNode;
}) {
  const { t } = useI18n();
  const [session, setSession] = useState<SessionView>({ status: 'checking' });
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string>();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [showAdmin, setShowAdmin] = useState(initialAdmin);
  const [lockUntil, setLockUntil] = useState(0);
  const [pendingLock, setPendingLock] = useState<string>();
  const [workspaceUserId, setWorkspaceUserId] = useState<string>();
  const request = useRef<AbortController | undefined>(undefined);
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const currentAccount = useRef<AccountUser | null>(null);

  const showSession = useCallback((user: AccountUser | null, examLockMs = 0) => {
    const prior = currentAccount.current;
    if (prior && prior.id !== user?.id) {
      clearAttemptClientCaches();
      try { createPracticeStorage(prior.id).session.clear(); } catch { /* Account scopes remain separate. */ }
    }
    if (prior?.id !== user?.id) setWorkspaceUserId(undefined);
    if (prior?.id !== user?.id || user?.role !== 'admin') setShowAdmin(initialAdmin && user?.role === 'admin');
    currentAccount.current = user;
    setLockUntil(examLockMs > 0 ? performance.now() + examLockMs : 0);
    setSession({ status: 'ready', user });
  }, [initialAdmin]);

  const refresh = useCallback(async (hideWorkspace = true) => {
    if (!hideWorkspace && request.current) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (hideWorkspace) setSession({ status: 'checking' });
    try {
      const { user, turnstileSiteKey, examLockMs } = await getAccountSession(controller.signal);
      if (!controller.signal.aborted) {
        setTurnstileSiteKey(turnstileSiteKey);
        showSession(user, examLockMs);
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
    const onExamLocked = () => { void refresh(false); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('certiprep-profile-updated', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener(SESSION_INVALID_EVENT, onSessionInvalid);
    window.addEventListener(EXAM_LOCK_EVENT, onExamLocked);
    if ('BroadcastChannel' in window) {
      const broadcaster = new BroadcastChannel('certiprep-account');
      channel.current = broadcaster;
      broadcaster.onmessage = event => {
        if (event.data === 'session-changed') void refresh();
        if (event.data === 'exam-locked' || event.data === 'profile-session-changed') void refresh(false);
      };
    }
    return () => {
      request.current?.abort();
      channel.current?.close();
      channel.current = undefined;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('certiprep-profile-updated', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener(SESSION_INVALID_EVENT, onSessionInvalid);
      window.removeEventListener(EXAM_LOCK_EVENT, onExamLocked);
    };
  }, [refresh]);

  function changeSession(user: AccountUser | null) {
    request.current?.abort();
    request.current = undefined;
    if (user?.role === 'admin' && /^\/(?:index\.html)?$/.test(location.pathname)) {
      channel.current?.postMessage('session-changed');
      location.replace('/admin-cert');
      return;
    }
    showSession(user);
    if (user?.role === 'candidate') void refresh(false);
    channel.current?.postMessage('session-changed');
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      await logoutAccount();
      changeSession(null);
      location.replace('/');
    } catch {
      setSignOutError('Could not sign out. Check your connection and try again.');
    } finally {
      setSigningOut(false);
    }
  }

  const candidateId = session.status === 'ready' && session.user?.role === 'candidate' ? session.user.id : undefined;
  const locked = Boolean(candidateId && (pendingLock === candidateId || lockUntil));
  useEffect(() => {
    if (candidateId && !locked) setWorkspaceUserId(candidateId);
  }, [candidateId, locked]);

  useEffect(() => {
    if (!lockUntil) return;
    const timer = window.setTimeout(() => setLockUntil(0), Math.max(0, lockUntil - performance.now()));
    return () => window.clearTimeout(timer);
  }, [lockUntil]);

  useEffect(() => {
    if (!candidateId) return;
    let lastReport = -Infinity;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toUpperCase();
      const mod = event.ctrlKey || event.metaKey;
      const devtoolsShortcut =
        key === 'F12' || ((mod && event.shiftKey || event.metaKey && event.altKey) && ['I', 'J', 'C', 'K'].includes(key));
      if (!devtoolsShortcut && !(mod && key === 'U')) return;
      event.preventDefault();
      event.stopPropagation();
      const now = performance.now();
      if (devtoolsShortcut && event.isTrusted && !event.repeat && now - lastReport >= 30_000) {
        lastReport = now;
        setPendingLock(candidateId);
        void reportDevToolsShortcut().then(({ examLockMs }) => {
          if (currentAccount.current?.id !== candidateId) return;
          setLockUntil(performance.now() + examLockMs);
          channel.current?.postMessage('exam-locked');
        }).catch(() => refresh(false)).finally(() => {
          setPendingLock(pending => pending === candidateId ? undefined : pending);
        });
      }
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
  }, [candidateId, refresh]);

  if (session.status === 'checking') return <AccountFrame><p role="status">{t('auth.checking')}</p></AccountFrame>;
  if (session.status !== 'ready') return <OfflinePage onRetry={() => { void refresh(); }} />;

  if (session.user && isAuthPath(location.pathname)) return <AccountRedirect user={session.user} />;
  if (!session.user && isPublicCatalogPath(location.pathname)) return <AccountFrame catalog>
    <Suspense fallback={<p role="status">{t('study.loading')}</p>}><PublicCatalog /></Suspense>
  </AccountFrame>;
  if (!session.user && !isAuthPath(location.pathname)) return <AccountRedirect />;

  if (session.status === 'ready' && session.user) return <div className="account-workspace" key={session.user.id}>
    {locked && <PracticeLockDialog pending={pendingLock === candidateId} />}
    <NetworkBanner onRetry={() => { void refresh(false); }} />
    <header className="account-session-bar" aria-label="Account actions">
      <a className="workspace-brand" href="/">{t('app.brand')}</a>
      <div className="workspace-tools">
        <GlobalControls />
        <Announcements />
      </div>
      <nav className="workspace-actions" aria-label={t('auth.accountActions')}>
        <a className="account-profile-link" href="/profile" title={session.user.displayName}>{session.user.displayName}</a>
        {session.user.role === 'admin' && !showAdmin && <button type="button" onClick={() => location.assign('/admin-cert')}>{t('auth.adminDashboard')}</button>}
        <button type="button" onClick={() => { void signOut(); }} disabled={signingOut}>{signingOut ? t('auth.signingOut') : t('auth.signOut')}</button>
      </nav>
    </header>
    {signOutError && <p role="alert" className="account-session-error">{signOutError}</p>}
    {initialAdmin && session.user.role !== 'admin'
      ? <main className="account-main">
          <section className="account-card" aria-labelledby="admin-denied-title">
            <p className="account-eyebrow">{t('auth.deniedEyebrow')}</p>
            <h1 id="admin-denied-title">{t('auth.deniedTitle')}</h1>
            <p className="account-copy">{t('auth.deniedMsg')}</p>
            <a className="account-submit" href="/" style={{ display: 'inline-block', textAlign: 'center', textDecoration: 'none' }}>{t('common.backToCourses')}</a>
          </section>
        </main>
      : showAdmin && session.user.role === 'admin'
        ? <Suspense fallback={<main className="report-content" role="status">{t('auth.loadingAdmin')}</main>}><AdminDashboard onDashboard={() => location.assign('/')} /></Suspense>
        : (!candidateId || workspaceUserId === candidateId) && children(session.user, turnstileSiteKey)}
  </div>;
  return <CredentialsForm key={turnstileSiteKey ?? 'unconfigured'} onAuthenticated={changeSession} turnstileSiteKey={turnstileSiteKey} />;
}
