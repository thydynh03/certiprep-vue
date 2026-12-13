import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AccountRequestError, accountRequest } from './account-client';
import { usePracticeStorage } from './account-storage';
import { latestRelease } from './data/exams/release-notes';
import { useI18n } from './i18n';
import './catalog-updates.css';

const roadmap = [
  { provider: 'AWS', entries: [
    ['SAP-C03', 'Solutions Architect – Professional'],
    ['DVA-C03', 'Developer – Associate'],
    ['MLA-C02', 'Machine Learning Engineer – Associate'],
  ] },
  { provider: 'Anthropic', entries: [
    ['CCA-F', 'Claude Certified Architect: Foundations'],
    ['CCDV-F', 'Claude Certified Developer: Foundations'],
    ['CCAO-F', 'Claude Certified Associate: Foundations'],
    ['CCAR-P', 'Claude Certified Architect: Professional'],
  ] },
] as const;

const RECENT_PREVIEW_COUNT = 6;
const AVAILABLE_PREVIEW_COUNT = 8;

type AvailableCertification = { code: string; title: string; sets: number; questions: number };
const updatesKey = 'catalog-updates-seen';

export default function CatalogUpdates({ available, active, guest = false }: { available: AvailableCertification[]; active: boolean; guest?: boolean }) {
  const { t } = useI18n();
  const { local } = usePracticeStorage();
  const revision = useMemo(
    () => JSON.stringify([roadmap, available.map(cert => [cert.code, cert.sets, cert.questions])]),
    [available],
  );
  const [seen, setSeen] = useState(() => {
    try { return local.getItem(updatesKey); } catch { return null; }
  });
  const [open, setOpen] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [showAllAvailable, setShowAllAvailable] = useState(false);
  const [certification, setCertification] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal();
      heading.current?.focus();
    }
  }, [open]);

  function markSeen() {
    setSeen(revision);
    try { local.setItem(updatesKey, revision); } catch { /* The notice can still be dismissed in this tab. */ }
  }

  function showUpdates() {
    markSeen();
    setOpen(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (certification.trim().length < 2) {
      setError(t('updates.requestNameError'));
      return;
    }
    setSending(true);
    setError('');
    setSent(false);
    try {
      await accountRequest<void>('/api/certification-requests', { body: { certification: certification.trim(), note: note.trim() } });
      setSent(true);
      setCertification('');
      setNote('');
    } catch (reason) {
      setError(reason instanceof AccountRequestError ? reason.message : t('updates.requestError'));
    } finally {
      setSending(false);
    }
  }

  return <>
    <button type="button" className="secondary" ref={trigger} onClick={showUpdates}>{t('updates.btn')}</button>
    {!active && !open && seen !== revision && <aside className="catalog-update-notice" aria-label={t('updates.noticeAria')}>
      <strong>{t('updates.btn')}</strong>
      <p>{t('updates.noticeBody', { count: available.length })}</p>
      <div>
        <button type="button" className="primary" onClick={showUpdates}>{t('updates.view')}</button>
        <button type="button" className="text-link" onClick={() => { markSeen(); trigger.current?.focus(); }}>{t('updates.dismiss')}</button>
      </div>
    </aside>}
    <dialog ref={dialog} className="catalog-updates-dialog" aria-labelledby="catalog-updates-title"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}>
      <header>
        <h2 id="catalog-updates-title" ref={heading} tabIndex={-1}>{t('updates.btn')}</h2>
        <button type="button" className="secondary" onClick={() => dialog.current?.close()}>{t('common.close')}</button>
      </header>
      <details open>
        <summary>{t('updates.recentlyAdded', { banks: latestRelease.totalBanks, questions: latestRelease.totalQuestions })}</summary>
        <p className="catalog-updates-breakdown">{t('notice.banksBreakdown', latestRelease.byProvider)} · {latestRelease.date}</p>
        <ul>{(showAllRecent ? latestRelease.entries : latestRelease.entries.slice(0, RECENT_PREVIEW_COUNT)).map(item => <li key={item.id}>
          <strong>{item.code}</strong> {item.title}
          <span>{t('updates.questionsCount', { count: item.totalQuestions })}</span>
        </li>)}</ul>
        {latestRelease.entries.length > RECENT_PREVIEW_COUNT && (
          <button type="button" className="text-link catalog-updates-toggle" onClick={() => setShowAllRecent(prev => !prev)}>
            {showAllRecent
              ? t('updates.showLess')
              : t('updates.showMore', { count: latestRelease.entries.length - RECENT_PREVIEW_COUNT })}
          </button>
        )}
      </details>
      <details open>
        <summary>{t('updates.availableNow', { count: available.length })}</summary>
        <ul>{(showAllAvailable ? available : available.slice(0, AVAILABLE_PREVIEW_COUNT)).map(cert => <li key={cert.code}>
          <strong>{cert.code}</strong> {cert.title}
          <span>{cert.sets} {cert.sets === 1 ? t('updates.setSingular') : t('updates.setPlural')} · {t('updates.questionsCount', { count: cert.questions })}</span>
        </li>)}</ul>
        {available.length > AVAILABLE_PREVIEW_COUNT && (
          <button type="button" className="text-link catalog-updates-toggle" onClick={() => setShowAllAvailable(prev => !prev)}>
            {showAllAvailable
              ? t('updates.showLess')
              : t('updates.showMore', { count: available.length - AVAILABLE_PREVIEW_COUNT })}
          </button>
        )}
      </details>
      <details>
        <summary>{t('updates.planned')}</summary>
        <p>{t('updates.plannedBody')}</p>
        {roadmap.map(group => <section key={group.provider}>
          <h3>{group.provider}</h3>
          <ul>{group.entries.map(([code, title]) => <li key={code}><strong>{code}</strong> {title}</li>)}</ul>
        </section>)}
      </details>
      {guest ? <a className="text-link" href="/login">{t('updates.signInToRequest')}</a> : <form onSubmit={submit} className="catalog-request-form">
        <h3>{t('updates.requestHeading')}</h3>
        <label htmlFor="certification-request">{t('updates.requestNameLabel')}</label>
        <input id="certification-request" list="certification-request-options" value={certification} maxLength={100} required
          onChange={event => { setCertification(event.target.value); setError(''); setSent(false); }} />
        <datalist id="certification-request-options">
          {available.map(cert => <option key={cert.code} value={cert.code}>{cert.title}</option>)}
          {roadmap.flatMap(group => group.entries.map(([code, title]) => <option key={code} value={code}>{title}</option>))}
        </datalist>
        <label htmlFor="certification-request-note">{t('updates.requestNoteLabel')}</label>
        <textarea id="certification-request-note" value={note} maxLength={240} rows={2} onChange={event => { setNote(event.target.value); setError(''); setSent(false); }} />
        {error && <p role="alert">{error}</p>}
        {sent && <p role="status">{t('updates.requestSent')}</p>}
        <button type="submit" className="primary" disabled={sending}>{sending ? t('updates.sending') : t('updates.send')}</button>
      </form>}
    </dialog>
  </>;
}
