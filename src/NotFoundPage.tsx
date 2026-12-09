import { useEffect } from 'react';
import { useI18n } from './i18n';
import { GlobalControls } from './theme';
import './accounts.css';

export default function NotFoundPage({ path }: { path: string }) {
  const { t } = useI18n();

  useEffect(() => {
    document.title = `404 — ${t('notFound.title')} | CertiPrep`;
  }, [t]);

  return (
    <div className="account-shell">
      <header className="account-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px' }}>
        <a className="certiprep-brand" href="/">{t('app.brand')}</a>
        <GlobalControls />
      </header>
      <main className="account-main">
        <section className="account-card" aria-labelledby="not-found-title">
          <p className="account-eyebrow">{t('notFound.eyebrow')}</p>
          <h1 id="not-found-title">{t('notFound.title')}</h1>
          <p className="account-copy">
            {t('notFound.message', { path })}
          </p>
          <a className="account-submit" href="/" style={{ display: 'inline-block', textAlign: 'center', textDecoration: 'none' }}>
            {t('common.backToCourses')}
          </a>
        </section>
      </main>
      <footer className="portal-footer">{t('app.disclaimer')}</footer>
    </div>
  );
}
