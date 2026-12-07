import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './ErrorBoundary';
import { loadAllBanks } from './bank-loader';
import './styles.css';

const MobileCheckIn = lazy(() => import('./MobileCheckIn'));
const root = ReactDOM.createRoot(document.getElementById('root')!);
const loading = <main className="report-content" role="status"><h1>Loading practice exam…</h1></main>;

async function load() {
  root.render(loading);
  try {
    const banks = await loadAllBanks();
    root.render(<React.StrictMode><ErrorBoundary><Suspense fallback={loading}><App banks={banks} /></Suspense></ErrorBoundary></React.StrictMode>);
  } catch {
    root.render(<main className="report-content" role="alert"><h1>Unable to load the practice exam</h1><p>Check your connection to the app and try again. Your saved progress has not been changed.</p><button className="primary" onClick={() => void load()}>Try again</button></main>);
  }
}

const mobile = location.pathname.match(/^\/m\/([a-zA-Z0-9-]{16,80})\/?$/);
if (mobile) root.render(<React.StrictMode><ErrorBoundary><Suspense fallback={loading}><MobileCheckIn session={mobile[1]} /></Suspense></ErrorBoundary></React.StrictMode>);
else void load();

if ('serviceWorker' in navigator && import.meta.env.PROD && !mobile) {
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => { /* Offline install is optional. */ });
}
