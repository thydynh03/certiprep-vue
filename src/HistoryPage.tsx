import { useEffect, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { getExamHistory, importHistory } from './attempt-client';
import type { SavedHistory } from './attempt-client';
import { addEntry, readHistory, weakestDomains } from './history';
import type { HistoryEntry } from './history';

const minutes = (ms: number) => `${Math.floor(ms / 60000)}m ${Math.round(ms % 60000 / 1000)}s`;

export function Sparkline({ entries }: { entries: HistoryEntry[] }) {
  const values = entries.map(e => e.percent);
  if (values.length < 2) return <p className="muted">Complete at least two attempts to see a trend.</p>;
  const w = 240, h = 60;
  const points = values.map((v, i) => `${(i / (values.length - 1) * (w - 8) + 4).toFixed(1)},${(h - 4 - v / 100 * (h - 8)).toFixed(1)}`).join(' ');
  return <svg className="sparkline" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`Score trend over ${values.length} attempts: ${values.join('%, ')}%`}>
    <line x1="0" x2={w} y1={h - 4 - .7 * (h - 8)} y2={h - 4 - .7 * (h - 8)} className="sparkline-pass" />
    <polyline points={points} className="sparkline-line" />
  </svg>;
}

const HISTORY_PAGE_SIZE = 10;

export default function HistoryPage({ onDashboard, onReport }: { onDashboard: () => void; onReport: (id: string) => void }) {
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
    catch { setError('Could not load practice history.'); }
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
  return <div className="report-page min-h-dvh">
    <header className="brand-header flex items-center justify-between"><div className="brand certiprep-brand">CertiPrep</div><span>Practice history</span></header>
    <main className="report-content">
      <h1>Practice history</h1>
      <p className="muted">Your account stores the latest 100 entries. Imported browser results are labeled separately.</p>
      {legacy.length > 0 && <section className="report-section"><h2>Older browser history</h2>{confirm ? <><p>Import {legacy.length} browser history entries into this account? Only continue if these are your results.</p><div className="flex gap-2"><button className="secondary" disabled={importing} onClick={() => setConfirm(false)}>Cancel import</button><button className="primary" disabled={importing} onClick={() => { void confirmImport(); }}>Confirm history import</button></div></> : <button className="secondary" onClick={() => setConfirm(true)}>Import browser history</button>}</section>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">Loading practice history…</p> : error ? <><p role="alert">{error}</p><button className="secondary" onClick={() => { void load(); }}>Retry history</button></> : !entries.length ? <p>No completed attempts yet. Finish a practice exam to see it here.</p> : <>
        <section className="report-section"><h2>Trend (% correct)</h2><Sparkline entries={[...verified].reverse()} /></section>
        <section className="report-section"><h2>Weakest domains</h2>{weak.length ? <table className="domain-table"><thead><tr><th>Domain</th><th>Exam</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>{weak.map(d => <tr key={d.domain}><td>{d.domain}</td><td>{d.exams}</td><td>{d.correct} / {d.total}</td><td>{d.accuracy}%</td></tr>)}</tbody></table> : <p>No domain data yet.</p>}</section>
        <section className="report-section"><h2>Attempts</h2><div className="table-scroll"><table className="domain-table history-table"><thead><tr><th>Date</th><th>Exam</th><th>Delivery</th><th>Score</th><th>Result</th><th>Time used</th><th>Check-in</th><th>Incidents</th><th>Source</th></tr></thead>
          <tbody>{entries.slice((Math.min(page, Math.max(1, Math.ceil(entries.length / HISTORY_PAGE_SIZE))) - 1) * HISTORY_PAGE_SIZE, Math.min(page, Math.max(1, Math.ceil(entries.length / HISTORY_PAGE_SIZE))) * HISTORY_PAGE_SIZE).map(e => <tr key={`${e.source}:${e.id}`}><td><time dateTime={new Date(e.date).toISOString()}>{new Date(e.date).toLocaleString()}</time></td><td>{e.source === 'server' ? <button className="text-link" aria-label={`View ${e.examCode} score report`} onClick={() => onReport(e.id)}>{e.examCode}</button> : e.examCode}</td><td>{e.delivery === 'center' ? 'Test center' : 'OnVUE online'}</td><td>{e.score} ({e.percent}%)</td><td className={e.passed ? 'pass' : 'fail'}>{e.status === 'revoked' ? 'Revoked' : e.passed ? 'Pass' : 'Fail'}</td><td>{minutes(e.timeUsedMs)}</td><td>{e.checkinMs ? minutes(e.checkinMs) : '—'}</td><td>{e.incidents}</td><td>{e.source === 'server' ? 'Verified practice attempt' : 'Imported browser history'}</td></tr>)}</tbody></table></div>
          {entries.length > HISTORY_PAGE_SIZE && (
            <nav className="pagination-bar" aria-label="Practice history pagination">
              <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Previous</button>
              <span className="pagination-status">Page {Math.min(page, Math.ceil(entries.length / HISTORY_PAGE_SIZE))} of {Math.ceil(entries.length / HISTORY_PAGE_SIZE)}</span>
              <button type="button" className="secondary" disabled={page >= Math.ceil(entries.length / HISTORY_PAGE_SIZE)} onClick={() => setPage(p => Math.min(Math.ceil(entries.length / HISTORY_PAGE_SIZE), p + 1))}>Next</button>
            </nav>
          )}
        </section>
      </>}
      <button className="primary" onClick={onDashboard}>Return to Dashboard</button>
    </main>
  </div>;
}
