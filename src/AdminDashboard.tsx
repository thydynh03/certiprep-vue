import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { accountRequest, AccountRequestError } from './account-client';
import type { AccountUser } from './account-client';
import AdminOverview from './AdminOverview';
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
  detail?: { previousRole?: AdminUser['role']; role?: AdminUser['role']; previousStatus?: Status; status?: Status };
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
type ListFilters = { q?: string; role?: string; status?: string; outcome?: string; trace?: string };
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
    <h2 ref={titleRef} id="account-edit-title" tabIndex={-1}>{review ? 'Confirm account changes' : 'Edit account'}</h2>
    <p className="admin-account-label"><strong>{account.displayName}</strong><span>{account.email}</span></p>
    {review ? <>
      <dl className="admin-changes">
        {patch.role && <><dt>Role</dt><dd>{account.role} → {role}</dd></>}
        {patch.status && <><dt>Status</dt><dd>{account.status} → {status}</dd></>}
      </dl>
      <p>Changing an account’s role or status ends its existing sessions.</p>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-actions">
        <button className="secondary" disabled={saving} onClick={() => { setReview(false); setError(''); }}>Back to editing</button>
        <button className="primary" disabled={saving} onClick={() => { void save(); }}>{saving ? 'Saving…' : 'Confirm changes'}</button>
      </div>
    </> : <form onSubmit={event => { event.preventDefault(); setReview(true); }}>
      <div className="admin-edit-fields">
        <label>Role<select value={role} onChange={event => setRole(event.target.value as AdminUser['role'])}><option value="candidate">Candidate</option><option value="admin">Administrator</option></select></label>
        <label>Status<select value={status} onChange={event => setStatus(event.target.value as Status)}><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
      </div>
      <div className="admin-actions">
        <button className="secondary" type="button" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!patch.role && !patch.status}>Review changes</button>
      </div>
    </form>}
  </dialog>;
}

function AuditTable({ events, users, audit, onView }: { events: Entry[]; users: AdminUser[]; audit: boolean; onView: (entry: Entry) => void }) {
  const labels = new Map(users.map(user => [user.id, user.displayName]));
  if (!events.length) return <p>{audit ? 'No audit entries yet.' : 'No recent account or practice activity.'}</p>;
  return <div className="admin-table-scroll"><table className="admin-table admin-audit-table" role="table">
    <caption className="sr-only">{audit ? 'Recent audit entries' : 'Recent account and practice activity'}</caption>
    <thead><tr><th scope="col">Time</th><th scope="col">Event</th><th scope="col">Actor</th><th scope="col">Target</th><th scope="col">Outcome</th>{audit && <th scope="col">Trace ID</th>}</tr></thead>
    <tbody role="rowgroup">{events.map(entry => <tr key={entry.id} role="row">
      <td role="cell" data-label="Time"><time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleString()}</time></td>
      <td role="cell" data-label="Event"><button className="text-link admin-cell-link" onClick={() => onView(entry)}>{entry.action}</button>{entry.detail && <span className="admin-subtext">{[entry.detail.previousRole !== entry.detail.role && `Role ${entry.detail.previousRole} → ${entry.detail.role}`, entry.detail.previousStatus !== entry.detail.status && `Status ${entry.detail.previousStatus} → ${entry.detail.status}`].filter(Boolean).join(' · ')}</span>}</td>
      <td role="cell" data-label="Actor">{entry.actorId ? entry.actorName ?? labels.get(entry.actorId) ?? entry.actorId : '—'}</td>
      <td role="cell" data-label="Target">{entry.targetId ? entry.targetName ?? labels.get(entry.targetId) ?? entry.targetId : '—'}</td>
      <td role="cell" data-label="Outcome"><span className={`admin-badge ${entry.outcome === 'denied' ? 'admin-badge-muted' : ''}`}>{entry.outcome === 'success' ? 'Success' : 'Denied'}</span></td>
      {audit && <td role="cell" data-label="Trace ID">{entry.traceId ? <code className="admin-trace">{entry.traceId}</code> : '—'}</td>}
    </tr>)}</tbody>
  </table></div>;
}

function DetailPanel({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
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
    <div className="admin-drawer-header"><h2 id="admin-detail-title">{title}</h2><button className="secondary" onClick={onClose} autoFocus>Close</button></div>
    {children}
  </dialog>;
}

function AttemptDetails({ summary, onClose }: { summary: ManagedAttempt; onClose: () => void }) {
  const [attempt, setAttempt] = useState(summary);
  const [refreshFailed, setRefreshFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void accountRequest<{ attempt: ManagedAttempt }>(`/api/admin/attempts/${encodeURIComponent(summary.id)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAttempt(result.attempt); })
      .catch(() => { if (!controller.signal.aborted) setRefreshFailed(true); });
    return () => controller.abort();
  }, [summary.id]);
  return <DetailPanel title="Exam attempt" onClose={onClose}>
    <p className="admin-account-label"><strong>{attempt.examId.toUpperCase()}</strong><span>{attempt.displayName} · {attempt.email}</span></p>
    {refreshFailed && <p role="status" className="admin-notice">Live details could not be refreshed. Showing the list snapshot.</p>}
    <dl className="admin-detail-fields">
      <div><dt>Attempt ID</dt><dd><code>{attempt.id}</code></dd></div>
      <div><dt>Status</dt><dd>{attemptStatusLabel(attempt.status)}</dd></div>
      <div><dt>Delivery</dt><dd>{attempt.delivery ?? '—'}</dd></div>
      <div><dt>Started</dt><dd>{timeLabel(attempt.startedAt)}</dd></div>
      <div><dt>Deadline</dt><dd>{timeLabel(attempt.deadline)}</dd></div>
      <div><dt>Completed</dt><dd>{timeLabel(attempt.completedAt)}</dd></div>
      <div><dt>Score</dt><dd>{attempt.score ?? '—'}{attempt.passed != null && ` · ${attempt.passed ? 'Passed' : 'Below passing score'}`}</dd></div>
    </dl>
  </DetailPanel>;
}

function ExamAttempts({ attempts, onView }: { attempts: ManagedAttempt[]; onView: (attempt: ManagedAttempt) => void }) {
  return <div className="admin-table-scroll"><table className="admin-table admin-attempts-table" role="table">
    <caption className="sr-only">Practice exam attempts</caption>
    <thead><tr><th scope="col">Exam</th><th scope="col">Candidate</th><th scope="col">Status</th><th scope="col">Started</th><th scope="col">Score</th></tr></thead>
    <tbody role="rowgroup">{attempts.map(attempt => <tr key={attempt.id} role="row">
      <th scope="row" role="rowheader"><button className="text-link admin-cell-link" onClick={() => onView(attempt)} aria-label={`View attempt ${attempt.id}`}>{attempt.examId.toUpperCase()}</button><span className="admin-subtext admin-attempt-id">{attempt.id}</span></th>
      <td role="cell" data-label="Candidate">{attempt.displayName}<span className="admin-subtext">{attempt.email}</span></td>
      <td role="cell" data-label="Status"><span className={`admin-badge ${attempt.status === 'expired' || attempt.status === 'revoked' ? 'admin-badge-muted' : ''}`}>{attemptStatusLabel(attempt.status)}</span></td>
      <td role="cell" data-label="Started">{timeLabel(attempt.startedAt)}</td>
      <td role="cell" data-label="Score">{attempt.score ?? '—'}</td>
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
  const [draft, setDraft] = useState(value);
  const hasFilters = Object.values(value).some(Boolean);
  const set = (name: keyof ListFilters, option: string) => setDraft(current => ({ ...current, [name]: option }));
  const submit = () => onApply({ ...draft, q: draft.q?.trim(), trace: draft.trace?.trim().toLowerCase() });
  if (section === 'Activity' || (section === 'Audit log' && !edgeConsole)) return null;
  return <form className="admin-search-form" onSubmit={event => { event.preventDefault(); submit(); }}>
    {section === 'Users' && <label className="admin-search">Search users<input type="search" value={draft.q ?? ''} maxLength={100} onChange={event => set('q', event.target.value)} placeholder="Name or email" /></label>}
    {section === 'Exams' && <label className="admin-search">Search exams<input type="search" value={draft.q ?? ''} maxLength={160} onChange={event => set('q', event.target.value)} placeholder="Attempt ID, email or exam" /></label>}
    {section === 'Audit log' && <label className="admin-search">Trace ID<input type="search" value={draft.trace ?? ''} maxLength={32} pattern="[a-fA-F0-9]{32}" onChange={event => set('trace', event.target.value)} placeholder="32-character trace ID" /></label>}
    {section === 'Users' && edgeConsole && <label className="admin-filter">Role<select aria-label="Role" value={draft.role ?? ''} onChange={event => set('role', event.target.value)}><option value="">All roles</option><option value="admin">Administrator</option><option value="candidate">Candidate</option></select></label>}
    {(section === 'Exams' || (section === 'Users' && edgeConsole)) && <label className="admin-filter">Status<select aria-label="Status" value={draft.status ?? ''} onChange={event => set('status', event.target.value)}>
      <option value="">All statuses</option>
      {(section === 'Exams' ? attemptStatuses : [['active', 'Active'], ['disabled', 'Disabled']]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>}
    {section === 'Audit log' && <label className="admin-filter">Outcome<select aria-label="Outcome" value={draft.outcome ?? ''} onChange={event => set('outcome', event.target.value)}><option value="">All outcomes</option><option value="success">Success</option><option value="denied">Denied</option></select></label>}
    <button className="primary" type="submit">{section === 'Audit log' ? 'Apply filters' : 'Search'}</button>
    {hasFilters && <button className="text-link" type="button" onClick={() => { setDraft({}); onApply({}); }}>Clear filters</button>}
  </form>;
}

export default function AdminDashboard({ onDashboard }: { onDashboard: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [section, setSection] = useState<Section>('Overview');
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

  function switchSection(next: Section) {
    if (next === section) return;
    setPages(['']);
    setNotice('');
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

  return <div className="admin-dashboard min-h-dvh">
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand"><img src="/icon.svg" alt="" width="34" height="34" /><strong>CertiPrep</strong></div>
        <nav className="admin-nav" aria-label="Admin sections">
          {sections.filter(item => edgeConsole || item !== 'Exams').map(item => <button key={item} type="button" aria-pressed={section === item} onClick={() => switchSection(item)}>{item}</button>)}
        </nav>
        <button className="admin-return" type="button" onClick={onDashboard}><span aria-hidden="true">←</span> Return to Dashboard</button>
      </aside>
      <main className="admin-content">
        <header className="admin-heading">
          <h1 ref={heading} tabIndex={-1}>Admin dashboard</h1>
        </header>
        <div className="admin-workspace">
          {section === 'Overview' ? <AdminOverview /> : <section className="admin-panel admin-list-panel" aria-labelledby="admin-section-title" aria-busy={!result && !errorMessageForView}>
            <div className="admin-section-heading">
              <div><h2 id="admin-section-title">{section}</h2><p>{guidance[section]}</p></div>
              <button className="secondary" onClick={() => setReload(current => current + 1)} disabled={!result && !errorMessageForView}>Refresh</button>
            </div>
            <Filters key={`${section}:${JSON.stringify(filters)}`} section={section} value={filters} edgeConsole={edgeConsole} onApply={value => applyFilters(section, value)} />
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
                <td role="cell"><button className="text-link" onClick={() => { setNotice(''); setAccount(user); }}>Edit account</button>{edgeConsole && user.role !== 'admin' && <> · <button className="text-link" onClick={() => {
                  setNotice('');
                  void accountRequest<{ granted: number }>(`/api/admin/users/${encodeURIComponent(user.id)}/quota`, { body: { amount: 10 } })
                    .then(() => { setNotice(`Granted +10 daily attempts to ${user.displayName}.`); setReload(current => current + 1); })
                    .catch(reason => setNotice(errorMessage(reason)));
                }}>+10 attempts</button></>}</td>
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
