import React, { Suspense, lazy, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import AccountPortal from './AccountPortal';
import ErrorBoundary from './ErrorBoundary';
import { createPracticeStorage, PracticeStorageContext } from './account-storage';
import type { AccountUser } from './account-client';
import { I18nProvider, useI18n } from './i18n';
import { ThemeProvider } from './theme';
import { isAuthPath, isProtectedPracticePath, isPublicCatalogPath } from './practice-routes';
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
const isAdmin = /^\/admin-cert(?:\/(?:exams|users|activity|audit))?\/?$/.test(location.pathname);
const safeReloadRoute = /^\/(?:history|saved-exams|report\/[a-zA-Z0-9-]{1,80})\/?$/;
const PRELOAD_RELOAD_KEY = 'certiprep.preload-reload-at';
const LEGACY_RUNTIME_CACHES = ['certiprep-home-v1', 'certiprep-exam-catalog'];

function canReloadNow(pathname = location.pathname) {
  if (document.querySelector('dialog[open]')) return false;
  return isPublicCatalogPath(pathname) || isAuthPath(pathname) || safeReloadRoute.test(pathname);
}

if (import.meta.env.PROD) {
  window.addEventListener('vite:preloadError', event => {
    try {
      const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || 0);
      if (Date.now() - last < 15_000) return;
      sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
    } catch { /* Proceed with single reload attempt if sessionStorage is blocked. */ }
    if (canReloadNow()) {
      event.preventDefault();
      location.reload();
    }
  });

  if ('caches' in window) {
    for (const name of LEGACY_RUNTIME_CACHES) void caches.delete(name).catch(() => {});
  }

  if (!mobile && 'serviceWorker' in navigator) {
    const workers = navigator.serviceWorker;
    let controller = workers.controller;
    let pendingReload = false;
    const flushPendingReload = () => {
      if (pendingReload && canReloadNow()) {
        pendingReload = false;
        location.reload();
      }
    };
    window.addEventListener('popstate', flushPendingReload);
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method].bind(history);
      history[method] = (...args) => {
        original(...args);
        queueMicrotask(flushPendingReload);
      };
    }

    workers.addEventListener('controllerchange', () => {
      const previous = controller;
      controller = workers.controller;
      if (!previous || !controller || controller === previous) return;
      if (canReloadNow()) location.reload();
      else pendingReload = true;
    });

    void workers.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
      function checkForUpdate() {
        if (!document.hidden && navigator.onLine) void registration.update().catch(() => {});
      }
      checkForUpdate();
      document.addEventListener('visibilitychange', checkForUpdate);
      window.addEventListener('online', checkForUpdate);
      window.setInterval(checkForUpdate, 60_000);
    }).catch(() => {});
  }
}

root.render(<React.StrictMode>
  <I18nProvider>
    <ThemeProvider>
      {mobile
        ? <ErrorBoundary><Suspense fallback={loading}><MobileCheckIn session={mobile[1]} /></Suspense></ErrorBoundary>
        : isPublicCatalogPath(location.pathname) || isAuthPath(location.pathname) || isProtectedPracticePath(location.pathname)
          ? <AccountPortal initialAdmin={isAdmin}>{(user, turnstileSiteKey) => <SignedInPractice key={user.id} user={user} turnstileSiteKey={turnstileSiteKey} />}</AccountPortal>
          : <ErrorBoundary><Suspense fallback={loading}><NotFoundPage path={location.pathname} /></Suspense></ErrorBoundary>}
    </ThemeProvider>
  </I18nProvider>
</React.StrictMode>);
