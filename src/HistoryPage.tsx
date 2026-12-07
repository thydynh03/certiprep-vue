import { readHistory, weakestDomains } from './history';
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

export default function HistoryPage({ onDashboard }: { onDashboard: () => void }) {
  const entries = readHistory();
  const weak = weakestDomains(entries);
  return <div className="report-page min-h-dvh">
    <header className="brand-header flex items-center justify-between"><div className="brand">P <span>|</span> Sim</div><span>Practice history</span></header>
    <main className="report-content">
      <h1>Practice history</h1>
      <p className="muted">Stored only in this browser (latest 100 attempts).</p>
      {!entries.length ? <p>No completed attempts yet. Finish a practice exam to see it here.</p> : <>
        <section className="report-section"><h2>Trend (% correct)</h2><Sparkline entries={entries} /></section>
        <section className="report-section"><h2>Weakest domains</h2>{weak.length ? <table className="domain-table"><thead><tr><th>Domain</th><th>Exam</th><th>Correct</th><th>Accuracy</th></tr></thead><tbody>{weak.map(d => <tr key={d.domain}><td>{d.domain}</td><td>{d.exams}</td><td>{d.correct} / {d.total}</td><td>{d.accuracy}%</td></tr>)}</tbody></table> : <p>No domain data yet.</p>}</section>
        <section className="report-section"><h2>Attempts</h2><div className="table-scroll"><table className="domain-table history-table"><thead><tr><th>Date</th><th>Exam</th><th>Delivery</th><th>Score</th><th>Result</th><th>Time used</th><th>Check-in</th><th>Incidents</th></tr></thead>
          <tbody>{[...entries].reverse().map(e => <tr key={e.id}><td><time dateTime={new Date(e.date).toISOString()}>{new Date(e.date).toLocaleString()}</time></td><td>{e.examCode}</td><td>{e.delivery === 'center' ? 'Test center' : 'OnVUE online'}</td><td>{e.score} ({e.percent}%)</td><td className={e.passed ? 'pass' : 'fail'}>{e.passed ? 'Pass' : 'Fail'}</td><td>{minutes(e.timeUsedMs)}</td><td>{e.checkinMs ? minutes(e.checkinMs) : '—'}</td><td>{e.incidents}</td></tr>)}</tbody></table></div></section>
      </>}
      <button className="primary" onClick={onDashboard}>Return to Dashboard</button>
    </main>
  </div>;
}
