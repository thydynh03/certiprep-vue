import { useEffect, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { getExamHistory, importHistory } from './attempt-client';
import type { SavedHistory } from './attempt-client';
import { addEntry, readHistory, weakestDomains } from './history';
import type { HistoryEntry } from './history';
import { useI18n } from './i18n';

const minutes = (ms: number) => `${Math.floor(ms / 60000)}m ${Math.round(ms % 60000 / 1000)}s`;

export function Sparkline({ entries }: { entries: HistoryEntry[] }) {
  const { t } = useI18n();
  const values = entries.map(e => e.percent);
  if (values.length < 2) return <p className="muted">{t('history.needTwo')}</p>;
  const w = 240, h = 60;
  const points = values.map((v, i) => `${(i / (values.length - 1) * (w - 8) + 4).toFixed(1)},${(h - 4 - v / 100 * (h - 8)).toFixed(1)}`).join(' ');
  return <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`Score trend over ${values.length} attempts: ${values.join('%, ')}%`}>
    <line x1="0" x2={w} y1={h - 4 - .7 * (h - 8)} y2={h - 4 - .7 * (h - 8)} className="sparkline-pass" />
    <polyline points={points} className="sparkline-line" />
  </svg>;
}

const HISTORY_PAGE_SIZE = 10;

export default function HistoryPage({ onDashboard, onReport }: { onDashboard: () => void; onReport: (id: string) => void }) {
  const { t } = useI18n();
  const { local } = usePracticeStorage();
  const [entries, setEntries] = useState<SavedHistory[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [importing, setImporting] = useState(false);
  const [legacy] = useState(() => readHistory(local).reduce(addEntry, readHistory()));
  const verified = entries.filter(entry => entry.source === 'server');
  const weak = weakestDomains(verified);

  async function load() {
    setLoading(true);
    setError('');
    try { setEntries((await getExamHistory()).entries); }
    catch { setError(t('history.loadError')); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function confirmImport() {
    setImporting(true);
    setNotice('');
    try {
      const result = await importHistory(legacy);
      setNotice(result.imported ? `Imported ${result.imported} browser history entries.` : 'This browser history has already been imported.');
      setConfirm(false);
      await load();
    } catch { setNotice('Could not import this browser history.'); }
    finally { setImporting(false); }
  }
  return <div className="report-page workspace-page">
    <header className="brand-header flex items-center justify-between"><a href="/" className="brand certiprep-brand" onClick={e => { e.preventDefault(); onDashboard(); }}>{t('app.brand')}</a><span>{t('history.header')}</span></header>
    <main className="report-content">
      <div className="back-home-bar"><button className="secondary" onClick={onDashboard}><span aria-hidden="true">← </span>{t('common.returnToDashboard')}</button></div>
      <h1>{t('history.header')}</h1>
      <p className="muted">{t('history.subtitle')}</p>
      {legacy.length > 0 && <section className="report-section"><h2>{t('history.olderTitle')}</h2>{confirm ? <><p>{t('history.importConfirm', { count: legacy.length })}</p><div className="flex gap-2"><button className="secondary" disabled={importing} onClick={() => setConfirm(false)}>{t('history.cancelImport')}</button><button className="primary" disabled={importing} onClick={() => { void confirmImport(); }}>{t('history.confirmImport')}</button></div></> : <button className="secondary" onClick={() => setConfirm(true)}>{t('history.importBtn')}</button>}</section>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">{t('history.loading')}</p> : error ? <><p role="alert">{error}</p><button className="secondary" onClick={() => { void load(); }}>{t('history.retry')}</button></> : !entries.length ? <p>{t('history.empty')}</p> : <>
        <section className="report-section"><h2>{t('history.trendTitle')}</h2><Sparkline entries={[...verified].reverse()} /></section>
        <section className="report-section"><h2>{t('history.weakTitle')}</h2>{weak.length ? <table className="domain-table"><thead><tr><th>{t('report.colDomain')}</th><th>{t('history.colExamShort')}</th><th>{t('report.colCorrect')}</th><th>{t('report.colAccuracy')}</th></tr></thead><tbody>{weak.map(d => <tr key={d.domain}><td>{d.domain}</td><td>{d.exams}</td><td>{d.correct} / {d.total}</td><td>{d.accuracy}%</td></tr>)}</tbody></table> : <p>{t('report.noDomains')}</p>}</section>
        <section className="report-section"><h2>{t('history.attemptsTitle')}</h2><div className="table-scroll" role="region" aria-label={t('history.attemptsTitle')} tabIndex={0}><table className="domain-table history-table"><thead><tr><th>{t('history.colDate')}</th><th>{t('history.colExamShort')}</th><th>{t('history.colDelivery')}</th><th>{t('history.colScore')}</th><th>{t('history.colResult')}</th><th>{t('history.colTimeUsed')}</th><th>{t('history.colCheckin')}</th><th>{t('history.colIncidents')}</th><th>{t('history.colSource')}</th></tr></thead>
          <tbody>{entries.slice((Math.min(page, Math.max(1, Math.ceil(entries.length / HISTORY_PAGE_SIZE))) - 1) * HISTORY_PAGE_SIZE, Math.min(page, Math.max(1, Math.ceil(entries.length / HISTORY_PAGE_SIZE))) * HISTORY_PAGE_SIZE).map(e => <tr key={`${e.source}:${e.id}`}><td><time dateTime={new Date(e.date).toISOString()}>{new Date(e.date).toLocaleString()}</time></td><td>{e.source === 'server' ? <button className="text-link" aria-label={`View ${e.examCode} score report`} onClick={() => onReport(e.id)}>{e.examCode}</button> : e.examCode}</td><td>{e.delivery === 'center' ? t('dash.deliveryCenter') : t('dash.deliveryOnvue')}</td><td>{e.score} ({e.percent}%)</td><td className={e.passed ? 'pass' : 'fail'}>{e.status === 'revoked' ? t('common.revoked') : e.passed ? t('common.passShort') : t('common.failShort')}</td><td>{minutes(e.timeUsedMs)}</td><td>{e.checkinMs ? minutes(e.checkinMs) : '—'}</td><td>{e.incidents}</td><td>{e.source === 'server' ? t('history.sourceServer') : t('history.sourceLegacy')}</td></tr>)}</tbody></table></div>
          {entries.length > HISTORY_PAGE_SIZE && (
            <nav className="pagination-bar" aria-label="Practice history pagination">
              <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>{t('common.previous')}</button>
              <span className="pagination-status">{t('common.pageOf', { page: Math.min(page, Math.ceil(entries.length / HISTORY_PAGE_SIZE)), total: Math.ceil(entries.length / HISTORY_PAGE_SIZE) })}</span>
              <button type="button" className="secondary" disabled={page >= Math.ceil(entries.length / HISTORY_PAGE_SIZE)} onClick={() => setPage(p => Math.min(Math.ceil(entries.length / HISTORY_PAGE_SIZE), p + 1))}>{t('common.next')}</button>
            </nav>
          )}
        </section>
      </>}
    </main>
    <footer className="portal-footer">{t('app.disclaimer')}</footer>
  </div>;
}
