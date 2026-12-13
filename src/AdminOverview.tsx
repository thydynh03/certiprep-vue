import { useEffect, useState } from 'react';
import { accountRequest } from './account-client';
import { useI18n } from './i18n';
import './admin-overview.css';

type PresenceUser = {
  userId: string;
  email: string;
  displayName: string;
  role: string;
  ip: string;
  country: string;
  region: string;
  city: string;
  deviceId: string;
  lastAction: string;
  lastSeen: number;
  online: boolean;
};
type Presence = {
  onlineCount: number;
  offlineCount: number;
  regions: { country: string; count: number }[];
  users: PresenceUser[];
};
type Hour = { at: number; registrations: number; starts: number; denied: number };
type Metrics = {
  generatedAt: number;
  accounts: { total: number; disabled: number };
  sessions: number;
  activeAttempts: number;
  finishedAttempts: number;
  traffic: { minutes: number; requests: number; errors: number; throttled: number; p95Ms: number | null; aboveRange: boolean };
  authentication: { active: number; waiting: number; waitingLogins: number; peakWaitingLogins: number; concurrency: number; maxWaiting: number };
  node: { uptimeSeconds: number; residentBytes: number } | null;
  reportExport?: boolean;
  presence?: Presence;
  timeline: Hour[];
};
type Snapshot = { metrics: Metrics; receivedAt: number; monitorMs: number };

const pollIntervalMs = 5_000;
const staleAfterMs = 3 * pollIntervalMs;
const formatNumber = (value: number) => value.toLocaleString();
const hourLabel = (value: number) => new Date(value).toLocaleTimeString([], { hour: 'numeric' });

const series = [
  { key: 'registrations', label: 'Registrations' },
  { key: 'starts', label: 'Exam starts' },
  { key: 'denied', label: 'Denied events' },
] as const;

function ActivityChart({ hours }: { hours: Hour[] }) {
  const max = Math.max(1, ...hours.flatMap(hour => series.map(({ key }) => hour[key])));
  const firstHour = hours[0];
  const middleHour = hours[Math.floor(hours.length / 2)];
  const lastHour = hours.at(-1);
  const empty = !hours.some(hour => series.some(({ key }) => hour[key] > 0));

  return <section className="ops-panel ops-activity" aria-labelledby="traffic-chart-title">
    <header className="ops-panel-heading">
      <div><h3 id="traffic-chart-title">Activity by hour</h3><p>Last 24 hours</p></div>
    </header>
    <ul className="ops-legend">{series.map(({ key, label }) => <li key={key}><span className={`ops-swatch ops-series-${key}`} />{label}</li>)}</ul>
    <div className="ops-plot">
      {empty && <p className="ops-chart-empty">No activity recorded during this period.</p>}
      <div className="ops-chart-scale" aria-hidden="true"><span>{formatNumber(max)}</span><span>0</span></div>
      <div className="ops-bars" aria-hidden="true">
        {hours.map(hour => <div key={hour.at} className="ops-hour" title={`${hourLabel(hour.at)} · ${series.map(({ key, label }) => `${label}: ${formatNumber(hour[key])}`).join(' · ')}`}>
          {series.map(({ key }) => <span key={key} className={`ops-bar ops-series-${key}`} style={{ height: `${hour[key] / max * 100}%` }} />)}
        </div>)}
      </div>
    </div>
    {firstHour && middleHour && lastHour && <div className="ops-chart-axis" aria-hidden="true">
      <span>{hourLabel(firstHour.at)}</span><span>{hourLabel(middleHour.at)}</span><span>{hourLabel(lastHour.at)}</span>
    </div>}
    <details className="ops-chart-details"><summary>View hourly counts</summary><div className="admin-table-scroll"><table className="admin-table">
      <caption className="sr-only">Registrations, exam starts and denied events over the last 24 hourly buckets</caption>
      <thead><tr><th scope="col">Hour</th>{series.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}</tr></thead>
      <tbody>{[...hours].reverse().map(hour => <tr key={hour.at}><th scope="row">{new Date(hour.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric' })}</th>{series.map(({ key }) => <td key={key}>{formatNumber(hour[key])}</td>)}</tr>)}</tbody>
    </table></div></details>
  </section>;
}

function RuntimePanel({ metrics, monitorMs }: { metrics: Metrics; monitorMs: number }) {
  const { authentication: auth, traffic, node } = metrics;
  const handlerP95 = traffic.p95Ms === null ? '—' : `${traffic.aboveRange ? '>' : '≤'} ${formatNumber(traffic.p95Ms)} ms`;

  return <section className="ops-panel ops-runtime" aria-labelledby="admin-runtime-title">
    <header className="ops-panel-heading"><div><h3 id="admin-runtime-title">API and runtime</h3><p>Traffic in the last {traffic.minutes} minutes</p></div></header>
    <div className="ops-queue">
      <div className="ops-queue-label"><span>Authentication queue</span><strong>{formatNumber(auth.waiting)} / {formatNumber(auth.maxWaiting)}</strong></div>
      <meter aria-label="Authentication queue capacity" min={0} max={Math.max(1, auth.maxWaiting)} value={Math.min(auth.waiting, auth.maxWaiting)} />
    </div>
    <dl className="ops-runtime-rows">
      <div><dt>Waiting to sign in</dt><dd>{auth.waitingLogins}</dd></div>
      <div><dt>Peak waiting to sign in</dt><dd>{auth.peakWaitingLogins}</dd></div>
      <div><dt>Active password checks</dt><dd>{formatNumber(auth.active)} / {formatNumber(auth.concurrency)}</dd></div>
      <div><dt>Server errors (5xx)</dt><dd>{traffic.errors}</dd></div>
      <div><dt>Throttled requests (429)</dt><dd>{traffic.throttled}</dd></div>
      <div><dt>p95 API handler time</dt><dd>{handlerP95}</dd></div>
      <div><dt>Last monitor response</dt><dd>{formatNumber(monitorMs)} ms</dd></div>
      {node && <>
        <div><dt>Resident memory</dt><dd>{formatNumber(Math.round(node.residentBytes / 1024 ** 2))} MiB</dd></div>
        <div><dt>Process uptime</dt><dd>{formatNumber(Math.floor(node.uptimeSeconds / 60))} min</dd></div>
      </>}
    </dl>
    <p className="ops-runtime-note">Handler time measures work inside the API. The monitor response measures the last complete request from this browser, including wait and network time. Traffic counters reset on restart.</p>
  </section>;
}

function PresenceAndGeoPanel({ presence }: { presence: Presence }) {
  const { t } = useI18n();
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const totalTracked = Math.max(1, presence.onlineCount + presence.offlineCount);
  const onlinePct = Math.round((presence.onlineCount / totalTracked) * 100);
  const maxRegion = Math.max(1, ...presence.regions.map(r => r.count));
  const filteredUsers = presence.users.filter(u =>
    statusFilter === 'all' ? true : statusFilter === 'online' ? u.online : !u.online,
  );

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  return (
    <section className="ops-panel ops-presence" aria-labelledby="presence-geo-title">
      <header className="ops-panel-heading">
        <div>
          <h3 id="presence-geo-title">{t('admin.presenceTitle')}</h3>
          <p>{formatNumber(presence.onlineCount)} {t('admin.statusOnline').toLowerCase()} (5m) · {formatNumber(presence.offlineCount)} {t('admin.statusOffline').toLowerCase()}</p>
        </div>
        <div className="ops-filter-pills" role="group" aria-label="Filter tracked users">
          {(['all', 'online', 'offline'] as const).map(f => (
            <button
              key={f}
              type="button"
              className={statusFilter === f ? 'secondary active-pill' : 'secondary'}
              aria-pressed={statusFilter === f}
              onClick={() => { setStatusFilter(f); setPage(1); }}
            >
              {f === 'all' ? `${t('common.all')} (${presence.users.length})` : f === 'online' ? `${t('admin.statusOnline')} (${presence.onlineCount})` : `${t('admin.statusOffline')} (${presence.offlineCount})`}
            </button>
          ))}
        </div>
      </header>

      <div className="ops-presence-charts">
        <div className="ops-presence-bar-wrap">
          <div className="ops-queue-label">
            <span>{t('admin.statusOnline')} / {t('admin.statusOffline')}</span>
            <strong>{onlinePct}% {t('admin.statusOnline').toLowerCase()}</strong>
          </div>
          <div className="ops-presence-bar" aria-hidden="true">
            <span className="ops-presence-online" style={{ width: `${onlinePct}%` }} />
          </div>
        </div>

        <div className="ops-region-chart">
          <h4>{t('admin.presenceRegions')}</h4>
          {presence.regions.length === 0 ? (
            <p className="ops-chart-empty" style={{ position: 'static', transform: 'none', textAlign: 'left', padding: '6px 0' }}>
              {t('admin.noGeoData')}
            </p>
          ) : (
            <ul className="ops-region-bars">
              {presence.regions.map(r => (
                <li key={r.country}>
                  <span className="ops-region-name">{r.country}</span>
                  <span className="ops-region-track" aria-hidden="true">
                    <span className="ops-region-fill" style={{ width: `${(r.count / maxRegion) * 100}%` }} />
                  </span>
                  <strong className="ops-region-count">{formatNumber(r.count)}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {filteredUsers.length > 0 && (
        <div className="admin-table-scroll" style={{ marginTop: '14px' }}>
          <table className="admin-table admin-presence-table" role="table">
            <caption className="sr-only">Tracked user activity, IP addresses, and regions</caption>
            <thead>
              <tr>
                <th scope="col">{t('admin.colUser')}</th>
                <th scope="col">{t('admin.colStatus')}</th>
                <th scope="col">{t('admin.colIp')}</th>
                <th scope="col">{t('admin.colRegion')}</th>
                <th scope="col">{t('admin.colDevice')}</th>
                <th scope="col">{t('admin.colLastAction')}</th>
                <th scope="col">{t('admin.colLastSeen')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(u => (
                <tr key={u.userId}>
                  <th scope="row">
                    <strong>{u.displayName || u.email}</strong>
                    <div className="admin-subtext">{u.email} · {u.role}</div>
                  </th>
                  <td data-label={t('admin.colStatus')}>
                    <span className={`presence-badge ${u.online ? 'online' : 'offline'}`}>
                      {u.online ? t('admin.statusOnline') : t('admin.statusOffline')}
                    </span>
                  </td>
                  <td data-label={t('admin.colIp')}><code>{u.ip || '—'}</code></td>
                  <td data-label={t('admin.colRegion')}>{[u.city, u.region, u.country].filter(Boolean).join(', ') || '—'}</td>
                  <td data-label={t('admin.colDevice')}><code>{u.deviceId ? u.deviceId.slice(0, 8) : '—'}</code></td>
                  <td data-label={t('admin.colLastAction')}><code>{u.lastAction || '—'}</code></td>
                  <td data-label={t('admin.colLastSeen')}>{u.lastSeen ? new Date(u.lastSeen).toLocaleString([], { timeStyle: 'short', dateStyle: 'short' }) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && <nav className="admin-pagination" aria-label={t('admin.presenceTitle')}>
        <button type="button" className="secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>{t('common.previous')}</button>
        <span role="status">{t('common.pageOf', { page: currentPage, total: totalPages })}</span>
        <button type="button" className="secondary" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>{t('common.next')}</button>
      </nav>}
    </section>
  );
}

export default function AdminOverview() {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [clock, setClock] = useState(Date.now);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const metrics = snapshot?.metrics;
  const stale = !!snapshot && (error || clock - snapshot.receivedAt >= staleAfterMs);

  useEffect(() => {
    let request: AbortController | undefined;
    async function poll() {
      if (document.hidden || request) return;
      request = new AbortController();
      const controller = request;
      setBusy(true);
      const started = performance.now();
      try {
        const metrics = await accountRequest<Metrics>('/api/admin/metrics', { signal: controller.signal });
        if (!controller.signal.aborted) {
          const receivedAt = Date.now();
          setSnapshot({ metrics, receivedAt, monitorMs: Math.round(performance.now() - started) });
          setClock(receivedAt);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        request = undefined;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void poll();
    const timer = window.setInterval(() => { if (!document.hidden) { setClock(Date.now()); void poll(); } }, pollIntervalMs);
    const resume = () => { if (!document.hidden) { setClock(Date.now()); void poll(); } };
    document.addEventListener('visibilitychange', resume);
    return () => { request?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', resume); };
  }, [refresh]);

  const cards = metrics && [
    { label: t('admin.onlineUsers'), value: metrics.presence?.onlineCount ?? 0, detail: `${formatNumber(metrics.presence?.offlineCount ?? metrics.accounts.total)} ${t('admin.statusOffline').toLowerCase()} · 5m`, tone: 'primary' },
    { label: t('admin.activeExams'), value: metrics.activeAttempts, detail: <span><span data-testid="admin-finalized-total">{formatNumber(metrics.finishedAttempts)}</span> / 24h</span>, tone: 'primary' },
    { label: t('admin.loginQueue'), value: metrics.authentication.waitingLogins, detail: `${formatNumber(metrics.authentication.peakWaitingLogins)} peak`, tone: 'base' },
    { label: t('admin.serverErrors'), value: metrics.traffic.errors, detail: `HTTP 5xx · ${metrics.traffic.minutes}m`, tone: metrics.traffic.errors > 0 ? 'error' : 'base' },
    { label: t('admin.throttled'), value: metrics.traffic.throttled, detail: `HTTP 429 · ${metrics.traffic.minutes}m`, tone: metrics.traffic.throttled > 0 ? 'warning' : 'base' },
  ];

  async function exportReport() {
    setExporting(true);
    setExportError(false);
    try {
      const { download } = await accountRequest<{ download: string }>('/api/admin/reports', { body: {} });
      if (!/^\/api\/admin\/reports\/[a-f0-9-]{36}$/.test(download)) throw new Error('Invalid report URL');
      window.location.assign(download);
    } catch { setExportError(true); }
    finally { setExporting(false); }
  }

  return <div className="ops-overview">
    <header className="ops-heading">
      <div>
        <h2>{t('admin.overviewTitle')}</h2>
        <div className="ops-freshness">
          {metrics && <time dateTime={new Date(metrics.generatedAt).toISOString()}><span className="ops-status-dot" data-stale={stale} />{new Date(metrics.generatedAt).toLocaleTimeString()}</time>}
          <span>{t('admin.refreshesEvery')}</span>
        </div>
      </div>
      <div className="ops-actions">
        <button className="secondary" disabled={busy && !stale} onClick={() => setRefresh(value => value + 1)}>{t('common.refresh')}</button>
        {metrics?.reportExport && <button className="primary" disabled={exporting} onClick={() => { void exportReport(); }}>{exporting ? t('admin.exporting') : t('admin.exportReport')}</button>}
      </div>
    </header>
    {error && <p role="alert" className="ops-notice ops-error">Metrics could not be refreshed.{metrics ? ' Showing the last available snapshot.' : ''}</p>}
    {stale && !error && <p role="status" className="ops-notice">The latest refresh is taking longer than expected.</p>}
    {exportError && <p role="alert" className="ops-notice ops-error">The report could not be exported. Try again.</p>}
    {!metrics && !error && <p role="status" className="ops-panel">Loading system metrics…</p>}
    {snapshot && metrics && cards && <>
      <dl className="ops-kpis" aria-label="Operational metrics">{cards.map(card => <div key={card.label} data-tone={card.tone}>
        <dt>{card.label}</dt><dd>{formatNumber(card.value)}</dd><dd className="ops-kpi-detail">{card.detail}</dd>
      </div>)}</dl>
      <div className="ops-panels">
        <div className="ops-main-panels">
          <ActivityChart hours={metrics.timeline} />
          {metrics.presence && <PresenceAndGeoPanel presence={metrics.presence} />}
          <section className="ops-panel ops-footprint" aria-labelledby="admin-workload-title">
            <header className="ops-panel-heading"><div><h3 id="admin-workload-title">System workload</h3></div></header>
            <dl>
              <div><dt>Accounts</dt><dd data-testid="admin-account-total">{formatNumber(metrics.accounts.total)}</dd><dd>{formatNumber(metrics.accounts.disabled)} disabled</dd></div>
              <div><dt>Signed-in sessions</dt><dd>{formatNumber(metrics.sessions)}</dd><dd>Unexpired sessions</dd></div>
              <div><dt>API requests</dt><dd>{formatNumber(metrics.traffic.requests)}</dd><dd>Last {metrics.traffic.minutes} minutes</dd></div>
            </dl>
          </section>
        </div>
        <RuntimePanel metrics={metrics} monitorMs={snapshot.monitorMs} />
      </div>
    </>}
  </div>;
}
