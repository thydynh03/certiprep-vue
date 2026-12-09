import React, { Suspense, lazy, useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import AccountPortal from './AccountPortal';
import ErrorBoundary from './ErrorBoundary';
import { createPracticeStorage, PracticeStorageContext } from './account-storage';
import type { AccountUser } from './account-client';
import './styles.css';

const MobileCheckIn = lazy(() => import('./MobileCheckIn'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));
const App = lazy(() => import('./App'));
const root = ReactDOM.createRoot(document.getElementById('root')!);
const loading = <main className="report-content" role="status"><h1>Loading practice exam…</h1></main>;
let pwaRegistrationStarted = false;

function SignedInPractice({ user }: { user: AccountUser }) {
  const storage = useMemo(() => createPracticeStorage(user.id), [user.id]);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || pwaRegistrationStarted) return;
    pwaRegistrationStarted = true;
    void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }))
      .catch(() => { pwaRegistrationStarted = false; });
  }, []);

  return <PracticeStorageContext.Provider value={storage}>
    <ErrorBoundary><Suspense fallback={loading}><App user={user} /></Suspense></ErrorBoundary>
  </PracticeStorageContext.Provider>;
}

const mobile = location.pathname.match(/^\/m\/([a-zA-Z0-9-]{16,80})\/?$/);
const isHome = location.pathname === '/' || location.pathname === '/index.html';
const isAdmin = /^\/admin-cert\/?$/.test(location.pathname);

root.render(<React.StrictMode>{mobile
  ? <ErrorBoundary><Suspense fallback={loading}><MobileCheckIn session={mobile[1]} /></Suspense></ErrorBoundary>
  : isHome || isAdmin
    ? <AccountPortal initialAdmin={isAdmin}>{user => <SignedInPractice key={user.id} user={user} />}</AccountPortal>
    : <ErrorBoundary><Suspense fallback={loading}><NotFoundPage path={location.pathname} /></Suspense></ErrorBoundary>
}</React.StrictMode>);
