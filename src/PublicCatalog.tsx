import { useEffect, useState } from 'react';
import CourseCatalog from './CourseCatalog';
import { useI18n } from './i18n';
import { loginPath } from './practice-routes';

export default function PublicCatalog() {
  const { t } = useI18n();
  const [banks, setBanks] = useState<Record<string, number>>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/catalog', { credentials: 'omit', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('The public catalog could not be loaded.');
      const { banks: catalog } = await response.json() as { banks: { examId: string; count: number }[] };
      if (!controller.signal.aborted) setBanks(Object.fromEntries(catalog.map(({ examId, count }) => [examId, count])));
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [retry]);

  return <>
    <nav className="public-catalog-links" aria-label={t('dash.nav')}>
      <a className="text-link" href="/saved-exams">{t('study.savedExams')}</a>
      <a className="text-link" href="/review-mistakes">{t('study.reviewMistakes')}</a>
      <a className="text-link" href="/history">{t('dash.history')}</a>
    </nav>
    {banks ? <CourseCatalog banks={banks} selected="" active={false} guest onSelect={id => {
      location.assign(loginPath(`/exam-details?${new URLSearchParams({ exam: id })}`));
    }} /> : <>
      <h1>{t('catalog.title')}</h1>
      {error ? <><p role="alert">{t('offline.msgError')}</p><button className="secondary" onClick={() => {
        setError(false);
        setRetry(value => value + 1);
      }}>{t('common.retry')}</button></> : <p role="status">{t('study.loading')}</p>}
    </>}
  </>;
}
