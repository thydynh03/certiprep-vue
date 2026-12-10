import React, { Suspense, lazy, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import AccountPortal from './AccountPortal';
import ErrorBoundary from './ErrorBoundary';
import { createPracticeStorage, PracticeStorageContext } from './account-storage';
import type { AccountUser } from './account-client';
import { I18nProvider, useI18n } from './i18n';
import { ThemeProvider } from './theme';
import './styles.css';

const MobileCheckIn = lazy(() => import('./MobileCheckIn'));
const NotFoundPage = lazy(() => import('./NotFoundPage'));
const App = lazy(() => import('./App'));
const root = ReactDOM.createRoot(document.getElementById('root')!);
function LoadingWorkspace() {
  const { t } = useI18n();
  return <div className="workspace-page"><main className="report-content" role="status">{t('history.loading')}</main><footer className="portal-footer">{t('app.disclaimer')}</footer></div>;
}
const loading = <LoadingWorkspace />;
function SignedInPractice({ user, turnstileSiteKey }: { user: AccountUser; turnstileSiteKey?: string }) {
  const storage = useMemo(() => createPracticeStorage(user.id), [user.id]);

  return <PracticeStorageContext.Provider value={storage}>
    <ErrorBoundary><Suspense fallback={loading}><App user={user} turnstileSiteKey={turnstileSiteKey} /></Suspense></ErrorBoundary>
  </PracticeStorageContext.Provider>;
}

const mobile = location.pathname.match(/^\/m\/([a-zA-Z0-9-]{16,80})\/?$/);
const isHome = location.pathname === '/' || location.pathname === '/index.html';
const isAdmin = /^\/admin-cert(?:\/(?:exams|users|activity|audit))?\/?$/.test(location.pathname);

if (isHome && import.meta.env.PROD && 'serviceWorker' in navigator) {
  const workers = navigator.serviceWorker;
  let controller = workers.controller;
  workers.addEventListener('controllerchange', () => {
    const previous = controller;
    controller = workers.controller;
    // Refresh the catalog automatically. Other screens can finish before the next navigation.
    if (previous && controller && controller !== previous && document.getElementById('course-catalog-title')) {
      location.reload();
    }
  });
  void workers.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
    function checkForUpdate() {
      if (!document.hidden && navigator.onLine) void registration.update().catch(() => {});
    }
    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    window.setInterval(checkForUpdate, 60_000);
  }).catch(() => {});
}

root.render(<React.StrictMode>
  <I18nProvider>
    <ThemeProvider>
      {mobile
        ? <ErrorBoundary><Suspense fallback={loading}><MobileCheckIn session={mobile[1]} /></Suspense></ErrorBoundary>
        : isHome || isAdmin || /^\/(login|register|courses\/[A-Z0-9-]{1,24}|profile|history|saved-exams|review-mistakes|exam-details|checkin|test-center|system-test|exam(?:\/(?:agreement|tutorial|review|revoked))?|report\/[a-zA-Z0-9-]{1,80})\/?$/.test(location.pathname)
          ? <AccountPortal initialAdmin={isAdmin}>{(user, turnstileSiteKey) => <SignedInPractice key={user.id} user={user} turnstileSiteKey={turnstileSiteKey} />}</AccountPortal>
          : <ErrorBoundary><Suspense fallback={loading}><NotFoundPage path={location.pathname} /></Suspense></ErrorBoundary>}
    </ThemeProvider>
  </I18nProvider>
</React.StrictMode>);
