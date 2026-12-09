import { useEffect, useState } from 'react';
import { useI18n } from './i18n';

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return online;
}

export function NetworkBanner({ onRetry }: { onRetry?: () => void }) {
  const online = useOnlineStatus();
  const { t } = useI18n();
  if (online) return null;

  return (
    <div className="network-offline-banner" role="alert" aria-live="assertive">
      <span>{t('network.offlineBanner')}</span>
      {onRetry && (
        <button type="button" className="secondary" onClick={onRetry}>
          {t('network.retry')}
        </button>
      )}
    </div>
  );
}
