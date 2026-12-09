import { useEffect } from 'react';
import { useOnlineStatus } from './network-status';
import { useI18n } from './i18n';
import { GlobalControls } from './theme';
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
  const { t } = useI18n();

  useEffect(() => {
    document.title = `${online ? t('offline.eyebrowError') : t('offline.eyebrowOffline')} | CertiPrep`;
  }, [online, t]);

  return (
    <div className="account-shell">
      <header className="account-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px' }}>
        <a className="certiprep-brand" href="/">{t('app.brand')}</a>
        <GlobalControls />
      </header>
      <main className="account-main">
        <section className="account-card" aria-labelledby="offline-title">
          <p className="account-eyebrow">{online ? t('offline.eyebrowError') : t('offline.eyebrowOffline')}</p>
          <h1 id="offline-title">{title ?? (online ? t('offline.titleError') : t('offline.titleOffline'))}</h1>
          <p className="account-copy">
            {message ?? (online ? t('offline.msgError') : t('offline.msgOffline'))}
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" className="account-submit" onClick={onRetry}>
              {t('common.retry')}
            </button>
            <a className="secondary" href="/" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
              {t('offline.reloadHome')}
            </a>
          </div>
        </section>
      </main>
      <footer className="portal-footer">{t('app.disclaimer')}</footer>
    </div>
  );
}
