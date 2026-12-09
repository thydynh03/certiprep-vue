import { useEffect } from 'react';
import { useOnlineStatus } from './network-status';
import './accounts.css';

export default function OfflinePage({
  title,
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry: () => void;
}) {
  const online = useOnlineStatus();

  useEffect(() => {
    document.title = `${online ? 'Connection error' : 'Offline'} | CertiPrep`;
  }, [online]);

  return (
    <div className="account-shell">
      <header className="account-header">
        <a className="certiprep-brand" href="/">CertiPrep</a>
      </header>
      <main className="account-main">
        <section className="account-card" aria-labelledby="offline-title">
          <p className="account-eyebrow">{online ? 'Network Error' : 'Offline'}</p>
          <h1 id="offline-title">{title ?? (online ? 'Unable to reach CertiPrep' : 'You are offline')}</h1>
          <p className="account-copy">
            {message ??
              (online
                ? 'The server could not be reached right now. Check your connection and try again.'
                : 'Your device is not connected to the internet. Reconnect to load your courses and sync exam progress.')}
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" className="account-submit" onClick={onRetry}>
              Try again
            </button>
            <a className="secondary" href="/" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
              Reload home
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
