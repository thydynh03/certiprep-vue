import { useEffect } from 'react';
import './accounts.css';

export default function NotFoundPage({ path }: { path: string }) {
  useEffect(() => {
    document.title = '404 — Page not found | CertiPrep';
  }, []);

  return (
    <div className="account-shell">
      <header className="account-header">
        <a className="certiprep-brand" href="/">CertiPrep</a>
      </header>
      <main className="account-main">
        <section className="account-card" aria-labelledby="not-found-title">
          <p className="account-eyebrow">Error 404</p>
          <h1 id="not-found-title">Page not found</h1>
          <p className="account-copy">
            The page <code>{path}</code> does not exist or may have been moved.
          </p>
          <a className="account-submit" href="/" style={{ display: 'inline-block', textAlign: 'center', textDecoration: 'none' }}>
            Back to practice courses
          </a>
        </section>
      </main>
    </div>
  );
}
