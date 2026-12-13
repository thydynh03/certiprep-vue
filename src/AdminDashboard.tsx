import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { accountRequest, AccountRequestError } from './account-client';
import type { AccountUser } from './account-client';
import AdminOverview from './AdminOverview';
import { useI18n } from './i18n';
import './admin.css';

type Status = 'active' | 'disabled';
type AdminUser = AccountUser & { status: Status; createdAt: number };
type AccountPatch = Partial<Pick<AdminUser, 'role' | 'status'>>;
type Entry = {
  id: number;
  at: number;
  action: string;
  outcome: 'success' | 'denied';
  actorId?: string;
  targetId?: string;
  actorName?: string;
  targetName?: string;
  traceId?: string;
  detail?: { previousRole?: AdminUser['role']; role?: AdminUser['role']; previousStatus?: Status; status?: Status; certification?: string; note?: string };
};
type Overview = { users: AdminUser[]; events: Entry[]; nextUsers: string | null; nextEvents: string | null };
type AttemptStatus = 'active' | 'submitted' | 'expired' | 'revoked';
type ManagedAttempt = {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  examId: string;
  delivery: string | null;
  status: AttemptStatus;
  startedAt: number | null;
  deadline: number;
  completedAt: number | null;
  score: number | null;
  passed: boolean | null;
};
type AttemptPage = { attempts: ManagedAttempt[]; nextAttempts: string | null };
type Section = 'Overview' | 'Exams' | 'Users' | 'Activity' | 'Audit log';
type ListSection = Exclude<Section, 'Overview'>;
type ListFilters = { q?: string; role?: string; status?: string; outcome?: string; trace?: string; action?: string };
const sections: Section[] = ['Overview', 'Exams', 'Users', 'Activity', 'Audit log'];
const guidance: Record<ListSection, string> = {
  Exams: 'Find active and completed practice attempts by candidate, exam or attempt ID.',
  Users: 'Find accounts, review access and manage roles.',
  Activity: 'Review candidate sign-ins and practice activity.',
  'Audit log': 'Investigate security and administrator actions.',
};

const attemptStatuses = [
  ['active', 'In progress'], ['submitted', 'Submitted'], ['expired', 'Expired'], ['revoked', 'Revoked'],
] as const;

function timeLabel(value: number | null | undefined) {
  return value == null ? '—' : new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function attemptStatusLabel(value: AttemptStatus) {
  return attemptStatuses.find(([status]) => status === value)?.[1] ?? value;
}

function errorMessage(error: unknown) {
  return error instanceof AccountRequestError ? error.message : 'Could not connect to CertiPrep. Try again.';
}

function EditAccount({ account, onClose, onSaved }: { account: AdminUser; onClose: () => void; onSaved: (user: AdminUser) => void }) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousFocus = useRef<HTMLElement>(null);
  const [role, setRole] = useState(account.role);
  const [status, setStatus] = useState(account.status);
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const patch: AccountPatch = { ...(role !== account.role && { role }), ...(status !== account.status && { status }) };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => { dialog.close(); previousFocus.current?.focus(); };
  }, []);

  useEffect(() => { if (review) titleRef.current?.focus(); }, [review]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      const { user } = await accountRequest<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(account.id)}`, { body: patch });
      onSaved(user);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setSaving(false); }
  }

  return <dialog ref={dialogRef} className="admin-dialog admin-drawer" aria-labelledby="account-edit-title" onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <h2 ref={titleRef} id="account-edit-title" tabIndex={-1}>{review ? t('admin.confirmChangesTitle') : t('admin.editAccount')}</h2>
    <p className="admin-account-label"><strong>{account.displayName}</strong><span>{account.email}</span></p>
    {review ? <>
      <dl className="admin-changes">
        {patch.role && <><dt>{t('admin.role')}</dt><dd>{account.role} → {role}</dd></>}
        {patch.status && <><dt>{t('admin.status')}</dt><dd>{account.status} → {status}</dd></>}
      </dl>
      <p>{t('admin.endsSessionsNote')}</p>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-actions">
        <button className="secondary" disabled={saving} onClick={() => { setReview(false); setError(''); }}>{t('admin.backToEdit')}</button>
        <button className="primary" disabled={saving} onClick={() => { void save(); }}>{saving ? t('admin.saving') : t('admin.confirmChangesBtn')}</button>
      </div>
    </> : <form onSubmit={event => { event.preventDefault(); setReview(true); }}>
      <div className="admin-edit-fields">
        <label>{t('admin.role')}<select value={role} onChange={event => setRole(event.target.value as AdminUser['role'])}><option value="candidate">{t('admin.roleCandidate')}</option><option value="admin">{t('admin.roleAdmin')}</option></select></label>
        <label>{t('admin.status')}<select value={status} onChange={event => setStatus(event.target.value as Status)}><option value="active">{t('admin.statusActive')}</option><option value="disabled">{t('admin.statusDisabled')}</option></select></label>
      </div>
      <div className="admin-actions">
        <button className="secondary" type="button" onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" disabled={!patch.role && !patch.status}>{t('admin.reviewChangesBtn')}</button>
      </div>
    </form>}
  </dialog>;
}

function AuditTable({ events, users, audit, onView }: { events: Entry[]; users: AdminUser[]; audit: boolean; onView: (entry: Entry) => void }) {
  const { t } = useI18n();
  const labels = new Map(users.map(user => [user.id, user.displayName]));
  if (!events.length) return <p>{audit ? t('admin.noAuditEntries') : t('admin.noActivityEntries')}</p>;
  return <div className="admin-table-scroll"><table className="admin-table admin-audit-table" role="table">
    <caption className="sr-only">{audit ? t('admin.recentAuditCaption') : t('admin.recentActivityCaption')}</caption>
    <thead><tr><th scope="col">{t('admin.colTime')}</th><th scope="col">{t('admin.colEvent')}</th><th scope="col">{t('admin.colActor')}</th><th scope="col">{t('admin.colTarget')}</th><th scope="col">{t('admin.colOutcome')}</th>{audit && <th scope="col">{t('admin.colTraceId')}</th>}</tr></thead>
    <tbody role="rowgroup">{events.map(entry => <tr key={entry.id} role="row">
      <td role="cell" data-label={t('admin.colTime')}><time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleString()}</time></td>
      <td role="cell" className="admin-col-span" data-label={t('admin.colEvent')}><button className="text-link admin-cell-link" onClick={() => onView(entry)}>{entry.action}</button>{entry.detail && <span className="admin-subtext">{[entry.detail.previousRole !== entry.detail.role && `${t('admin.role')} ${entry.detail.previousRole} → ${entry.detail.role}`, entry.detail.previousStatus !== entry.detail.status && `${t('admin.status')} ${entry.detail.previousStatus} → ${entry.detail.status}`].filter(Boolean).join(' · ')}</span>}</td>
      <td role="cell" data-label={t('admin.colActor')}>{entry.actorId ? entry.actorName ?? labels.get(entry.actorId) ?? entry.actorId : '—'}</td>
      <td role="cell" data-label={t('admin.colTarget')}>{entry.targetId ? entry.targetName ?? labels.get(entry.targetId) ?? entry.targetId : '—'}</td>
      <td role="cell" data-label={t('admin.colOutcome')}><span className={`admin-badge ${entry.outcome === 'denied' ? 'admin-badge-muted' : ''}`}>{entry.outcome === 'success' ? t('admin.outcomeSuccess') : t('admin.outcomeDenied')}</span></td>
      {audit && <td role="cell" className="admin-col-span" data-label={t('admin.colTraceId')}>{entry.traceId ? <code className="admin-trace">{entry.traceId}</code> : '—'}</td>}
    </tr>)}</tbody>
  </table></div>;
}

function DetailPanel({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    const previous = document.activeElement;
    panel?.showModal();
    return () => {
      panel?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={dialog} className="admin-dialog admin-drawer" aria-labelledby="admin-detail-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="admin-drawer-header"><h2 id="admin-detail-title">{title}</h2><button className="secondary" onClick={onClose} autoFocus>{t('common.close')}</button></div>
    {children}
  </dialog>;
}

function AttemptDetails({ summary, onClose }: { summary: ManagedAttempt; onClose: () => void }) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(summary);
  const [refreshFailed, setRefreshFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void accountRequest<{ attempt: ManagedAttempt }>(`/api/admin/attempts/${encodeURIComponent(summary.id)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAttempt(result.attempt); })
      .catch(() => { if (!controller.signal.aborted) setRefreshFailed(true); });
    return () => controller.abort();
  }, [summary.id]);
  return <DetailPanel title={t('admin.examAttemptTitle')} onClose={onClose}>
    <p className="admin-account-label"><strong>{attempt.examId.toUpperCase()}</strong><span>{attempt.displayName} · {attempt.email}</span></p>
    {refreshFailed && <p role="status" className="admin-notice">{t('admin.liveSnapshotNotice')}</p>}
    <dl className="admin-detail-fields">
      <div><dt>{t('admin.attemptId')}</dt><dd><code>{attempt.id}</code></dd></div>
      <div><dt>{t('admin.status')}</dt><dd>{attemptStatusLabel(attempt.status)}</dd></div>
      <div><dt>{t('admin.delivery')}</dt><dd>{attempt.delivery ?? '—'}</dd></div>
      <div><dt>{t('admin.started')}</dt><dd>{timeLabel(attempt.startedAt)}</dd></div>
      <div><dt>{t('admin.deadline')}</dt><dd>{timeLabel(attempt.deadline)}</dd></div>
      <div><dt>{t('admin.completed')}</dt><dd>{timeLabel(attempt.completedAt)}</dd></div>
      <div><dt>{t('admin.score')}</dt><dd>{attempt.score ?? '—'}{attempt.passed != null && ` · ${attempt.passed ? t('admin.passed') : t('admin.belowPassing')}`}</dd></div>
    </dl>
  </DetailPanel>;
}

function ExamAttempts({ attempts, onView }: { attempts: ManagedAttempt[]; onView: (attempt: ManagedAttempt) => void }) {
  const { t } = useI18n();
  return <div className="admin-table-scroll"><table className="admin-table admin-attempts-table" role="table">
    <caption className="sr-only">{t('admin.attemptsCaption')}</caption>
    <thead><tr><th scope="col">{t('admin.colExam')}</th><th scope="col">{t('admin.colCandidate')}</th><th scope="col">{t('admin.status')}</th><th scope="col">{t('admin.started')}</th><th scope="col">{t('admin.score')}</th></tr></thead>
    <tbody role="rowgroup">{attempts.map(attempt => <tr key={attempt.id} role="row">
      <th scope="row" role="rowheader"><button className="text-link admin-cell-link" onClick={() => onView(attempt)} aria-label={t('admin.viewAttemptAria', { id: attempt.id })}>{attempt.examId.toUpperCase()}</button><span className="admin-subtext admin-attempt-id">{attempt.id}</span></th>
      <td role="cell" data-label={t('admin.colCandidate')}>{attempt.displayName}<span className="admin-subtext">{attempt.email}</span></td>
      <td role="cell" data-label={t('admin.status')}><span className={`admin-badge ${attempt.status === 'expired' || attempt.status === 'revoked' ? 'admin-badge-muted' : ''}`}>{attemptStatusLabel(attempt.status)}</span></td>
      <td role="cell" data-label={t('admin.started')}>{timeLabel(attempt.startedAt)}</td>
      <td role="cell" data-label={t('admin.score')}>{attempt.score ?? '—'}</td>
    </tr>)}</tbody>
  </table></div>;
}

function listPath(section: ListSection, filters: ListFilters, cursor: string, edgeConsole: boolean) {
  const params = new URLSearchParams({ limit: '24' });
  if (section === 'Exams') {
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    if (cursor) params.set('before', cursor);
    return `/api/admin/attempts?${params}`;
  }
  if (section === 'Users' && filters.q) params.set('q', filters.q);
  if (section === 'Activity') params.set('view', 'activity');
  if (section === 'Audit log' && filters.action) params.set('action', filters.action);
  if (edgeConsole) {
    if (section === 'Users') {
      params.set('view', 'users');
      if (filters.role) params.set('role', filters.role);
      if (filters.status) params.set('status', filters.status);
    }
    if (section === 'Audit log') {
      params.set('view', 'audit');
      if (filters.outcome) params.set('outcome', filters.outcome);
      if (filters.trace) params.set('trace', filters.trace);
    }
  }
  if (cursor) params.set(section === 'Users' ? 'usersBefore' : 'eventsBefore', cursor);
  return `/api/admin/overview?${params}`;
}

function Filters({ section, value, edgeConsole, onApply }: { section: ListSection; value: ListFilters; edgeConsole: boolean; onApply: (filters: ListFilters) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const hasFilters = Object.values(value).some(Boolean);
  const set = (name: keyof ListFilters, option: string) => setDraft(current => ({ ...current, [name]: option }));
  const submit = () => onApply({ ...draft, q: draft.q?.trim(), trace: draft.trace?.trim().toLowerCase() });
  if (section === 'Activity') return null;
  return <form className="admin-search-form" onSubmit={event => { event.preventDefault(); submit(); }}>
    {section === 'Users' && <label className="admin-search">{t('admin.searchUsers')}<input type="search" value={draft.q ?? ''} maxLength={100} onChange={event => set('q', event.target.value)} placeholder={t('admin.searchUsersPlaceholder')} /></label>}
    {section === 'Exams' && <label className="admin-search">{t('admin.searchExams')}<input type="search" value={draft.q ?? ''} maxLength={160} onChange={event => set('q', event.target.value)} placeholder={t('admin.searchExamsPlaceholder')} /></label>}
    {section === 'Audit log' && <label className="admin-filter">{t('admin.colEvent')}<select value={draft.action ?? ''} onChange={event => set('action', event.target.value)}><option value="">{t('admin.allEvents')}</option><option value="certification.update_requested">{t('admin.certRequests')}</option></select></label>}
    {section === 'Audit log' && edgeConsole && <label className="admin-search">{t('admin.colTraceId')}<input type="search" value={draft.trace ?? ''} maxLength={32} pattern="[a-fA-F0-9]{32}" onChange={event => set('trace', event.target.value)} placeholder={t('admin.tracePlaceholder')} /></label>}
    {section === 'Users' && edgeConsole && <label className="admin-filter">{t('admin.role')}<select aria-label={t('admin.role')} value={draft.role ?? ''} onChange={event => set('role', event.target.value)}><option value="">{t('admin.allRoles')}</option><option value="admin">{t('admin.roleAdmin')}</option><option value="candidate">{t('admin.roleCandidate')}</option></select></label>}
    {(section === 'Exams' || (section === 'Users' && edgeConsole)) && <label className="admin-filter">{t('admin.status')}<select aria-label={t('admin.status')} value={draft.status ?? ''} onChange={event => set('status', event.target.value)}>
      <option value="">{t('admin.allStatuses')}</option>
      {(section === 'Exams' ? attemptStatuses : [['active', t('admin.statusActive')], ['disabled', t('admin.statusDisabled')]]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>}
    {section === 'Audit log' && edgeConsole && <label className="admin-filter">{t('admin.colOutcome')}<select aria-label={t('admin.colOutcome')} value={draft.outcome ?? ''} onChange={event => set('outcome', event.target.value)}><option value="">{t('admin.allOutcomes')}</option><option value="success">{t('admin.outcomeSuccess')}</option><option value="denied">{t('admin.outcomeDenied')}</option></select></label>}
    <button className="primary" type="submit">{section === 'Audit log' ? t('admin.applyFilters') : t('admin.searchBtn')}</button>
    {hasFilters && <button className="text-link" type="button" onClick={() => { setDraft({}); onApply({}); }}>{t('admin.clearFilters')}</button>}
  </form>;
}

const adminRoutes: Record<Section, string> = {
  Overview: '/admin-cert', Exams: '/admin-cert/exams', Users: '/admin-cert/users',
  Activity: '/admin-cert/activity', 'Audit log': '/admin-cert/audit',
};
function sectionFromPath(): Section {
  const path = location.pathname.replace(/\/$/, '');
  return (Object.keys(adminRoutes) as Section[]).find(section => adminRoutes[section] === path) ?? 'Overview';
}
export default function AdminDashboard({ onDashboard }: { onDashboard: () => void }) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const [section, setSection] = useState<Section>(sectionFromPath);
  const [edgeConsole, setEdgeConsole] = useState(false);
  const [filtersBySection, setFiltersBySection] = useState<Partial<Record<ListSection, ListFilters>>>({});
  const [pages, setPages] = useState(['']);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<{ key: string; result: Overview | AttemptPage }>();
  const [account, setAccount] = useState<AdminUser>();
  const [attempt, setAttempt] = useState<ManagedAttempt>();
  const [eventDetail, setEventDetail] = useState<Entry>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const [notice, setNotice] = useState('');
  const [grantingUserId, setGrantingUserId] = useState<string | null>(null);
  const filters = section === 'Overview' ? {} : filtersBySection[section] ?? {};
  const path = section === 'Overview' ? '' : listPath(section, filters, pages.at(-1) ?? '', edgeConsole);
  const requestKey = `${section}:${path}:${reload}`;
  const result = data?.key === requestKey ? data.result : undefined;
  const errorMessageForView = error?.key === requestKey ? error.message : undefined;
  const filtered = Object.values(filters).some(Boolean);
  const visibleUsers = result && 'users' in result ? result.users : [];
  const visibleEvents = result && 'events' in result ? result.events : [];
  const visibleAttempts = result && 'attempts' in result ? result.attempts : [];
  const nextPage = result && ('attempts' in result ? result.nextAttempts
    : section === 'Users' ? result.nextUsers : result.nextEvents);
  const count = section === 'Users' ? visibleUsers.length : section === 'Exams' ? visibleAttempts.length : visibleEvents.length;

  useEffect(() => {
    heading.current?.focus();
    const controller = new AbortController();
    void accountRequest<{ features?: { operationsConsole?: boolean } }>('/api/admin/access', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setEdgeConsole(response.features?.operationsConsole === true); })
      .catch(() => { /* The regular data requests handle access failures. */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void accountRequest<Overview | AttemptPage>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setData({ key: requestKey, result }); setError(undefined); } })
      .catch(reason => { if (!controller.signal.aborted) setError({ key: requestKey, message: errorMessage(reason) }); });
    return () => controller.abort();
  }, [path, requestKey]);

  useEffect(() => {
    function sync() {
      setSection(sectionFromPath());
      setPages(['']);
      setNotice('');
      setAccount(undefined);
      setAttempt(undefined);
      setEventDetail(undefined);
    }
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  function switchSection(next: Section) {
    if (next === section) return;
    setPages(['']);
    setNotice('');
    history.pushState(null, '', adminRoutes[next]);
    setSection(next);
  }

  function applyFilters(view: ListSection, value: ListFilters) {
    setFiltersBySection(current => ({ ...current, [view]: value }));
    setPages(['']);
    setReload(current => current + 1);
  }

  function saved() {
    setAccount(undefined);
    setNotice('Account updated.');
    setReload(current => current + 1);
  }

  function filterByTrace(trace: string) {
    setEventDetail(undefined);
    switchSection('Audit log');
    applyFilters('Audit log', { trace });
  }

  return <div className="admin-dashboard">
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand"><img src="/icon.svg" alt="" width="34" height="34" /><strong>CertiPrep</strong></div>
        <nav className="admin-nav" aria-label="Admin sections">
          {sections.filter(item => edgeConsole || item !== 'Exams').map(item => <button key={item} type="button" aria-pressed={section === item} onClick={() => switchSection(item)}>{item === 'Overview' ? t('admin.navOverview') : item === 'Exams' ? t('admin.navExams') : item === 'Users' ? t('admin.navUsers') : item === 'Activity' ? t('admin.navActivity') : t('admin.navAudit')}</button>)}
        </nav>
        <button className="admin-return" type="button" onClick={onDashboard}><span aria-hidden="true">←</span> {t('admin.return')}</button>
      </aside>
      <main className="admin-content">
        <header className="admin-heading">
          <h1 ref={heading} tabIndex={-1}>{t('admin.title')}</h1>
        </header>
        <div className="admin-workspace">
          {section === 'Overview' ? <AdminOverview /> : <section className="admin-panel admin-list-panel" aria-labelledby="admin-section-title" aria-busy={!result && !errorMessageForView}>
            <div className="admin-section-heading">
              <div><h2 id="admin-section-title">{section}</h2><p>{guidance[section]}</p></div>
              <button className="secondary" onClick={() => setReload(current => current + 1)} disabled={!result && !errorMessageForView}>Refresh</button>
            </div>
            <Filters key={section} section={section} value={filters} edgeConsole={edgeConsole} onApply={value => applyFilters(section, value)} />
            {notice && <p className="admin-notice" role="status">{notice}</p>}
            {errorMessageForView && <div className="admin-empty"><p className="admin-error" role="alert">{errorMessageForView}</p><button className="secondary" onClick={() => setReload(current => current + 1)}>Retry</button></div>}
            {!errorMessageForView && !result && <p className="admin-empty" role="status">Loading {section.toLowerCase()}…</p>}
            {result && count === 0 && <div className="admin-empty">
              <strong>{filtered ? 'No results match these filters.' : section === 'Exams' ? 'No exam attempts yet.' : section === 'Users' ? 'No user accounts yet.' : 'No events yet.'}</strong>
              {filtered && <p>Clear the filters or refine your search.</p>}
            </div>}
            {section === 'Users' && visibleUsers.length > 0 && <div className="admin-table-scroll"><table className="admin-table admin-users-table" role="table">
              <caption className="sr-only">User accounts</caption>
              <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col">Actions</th></tr></thead>
              <tbody role="rowgroup">{visibleUsers.map(user => <tr key={user.id} role="row">
                <th scope="row" role="rowheader"><strong>{user.displayName}</strong><span className="admin-subtext">{user.email}</span></th>
                <td role="cell" data-label="Role">{user.role === 'admin' ? 'Administrator' : 'Candidate'}</td>
                <td role="cell" data-label="Status"><span className={`admin-badge ${user.status === 'disabled' ? 'admin-badge-muted' : ''}`}>{user.status === 'active' ? 'Active' : 'Disabled'}</span></td>
                <td role="cell" data-label="Created">{timeLabel(user.createdAt)}</td>
                <td role="cell"><button className="text-link" onClick={() => { setNotice(''); setAccount(user); }}>{t('admin.editAccount')}</button>{edgeConsole && user.role !== 'admin' && <> · <button className="text-link" disabled={grantingUserId === user.id} onClick={() => {
                  setNotice('');
                  setGrantingUserId(user.id);
                  void accountRequest<{ granted: number }>(`/api/admin/users/${encodeURIComponent(user.id)}/quota`, { body: { amount: 5 } })
                    .then(() => { setNotice(`Granted +5 daily attempts to ${user.displayName}.`); setReload(current => current + 1); })
                    .catch(reason => setNotice(errorMessage(reason)))
                    .finally(() => setGrantingUserId(current => current === user.id ? null : current));
                }}>{t('admin.grant5')}</button></>}</td>
              </tr>)}</tbody>
            </table></div>}
            {visibleAttempts.length > 0 && <ExamAttempts attempts={visibleAttempts} onView={setAttempt} />}
            {(section === 'Audit log' || section === 'Activity') && visibleEvents.length > 0 && <AuditTable events={visibleEvents} users={visibleUsers} audit={section === 'Audit log'} onView={setEventDetail} />}
            {result && (nextPage || pages.length > 1) && <div className="admin-pagination" aria-label="Page navigation">
              <button className="secondary" disabled={pages.length < 2} onClick={() => setPages(pages.slice(0, -1))}>Previous page</button>
              <span>Page {pages.length}</span>
              <button className="secondary" disabled={!nextPage} onClick={() => { if (nextPage) setPages([...pages, nextPage]); }}>Next page</button>
            </div>}
          </section>}
        </div>
      </main>
      {account && <EditAccount key={account.id} account={account} onClose={() => setAccount(undefined)} onSaved={saved} />}
      {attempt && <AttemptDetails key={attempt.id} summary={attempt} onClose={() => setAttempt(undefined)} />}
      {eventDetail && <DetailPanel title="Event details" onClose={() => setEventDetail(undefined)}>
        <p className="admin-account-label"><strong>{eventDetail.action}</strong><span>{timeLabel(eventDetail.at)}</span></p>
        <dl className="admin-detail-fields">
          {eventDetail.detail?.certification && <div><dt>Certification</dt><dd>{eventDetail.detail.certification}</dd></div>}
          {eventDetail.detail?.note && <div><dt>Request note</dt><dd>{eventDetail.detail.note}</dd></div>}
          <div><dt>Outcome</dt><dd>{eventDetail.outcome === 'denied' ? 'Denied' : 'Success'}</dd></div>
          <div><dt>Actor ID</dt><dd>{eventDetail.actorId ?? '—'}</dd></div>
          <div><dt>Target ID</dt><dd>{eventDetail.targetId ?? '—'}</dd></div>
          <div><dt>Trace ID</dt><dd><code>{eventDetail.traceId ?? '—'}</code></dd></div>
        </dl>
        {edgeConsole && eventDetail.traceId && <button className="secondary" onClick={() => { if (eventDetail.traceId) filterByTrace(eventDetail.traceId); }}>Find events with this trace</button>}
      </DetailPanel>}
    </div>
  </div>;
}
