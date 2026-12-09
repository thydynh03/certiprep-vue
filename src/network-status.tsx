import { useEffect, useState } from 'react';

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
  if (online) return null;

  return (
    <div className="network-offline-banner" role="alert" aria-live="assertive">
      <span>
        <strong>Offline:</strong> No internet connection. Answers and changes cannot sync until you reconnect.
      </span>
      {onRetry && (
        <button type="button" className="secondary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
