import { useEffect, useId, useRef, useState } from 'react';
import { accountRequest } from './account-client';
import { latestRelease } from './data/exams/release-notes';
import { useI18n } from './i18n';
import './announcements.css';

const BANK_UPDATE_PREVIEW_COUNT = 8;
export const SWIPELATE_URL = 'https://swipelate.com/';

function locatePanel(panel: HTMLElement, anchor: HTMLButtonElement) {
  const { bottom, right } = anchor.getBoundingClientRect();
  panel.style.top = `${bottom + 8}px`;
  const offset = Math.max(8, window.innerWidth - right);
  panel.style.right = `min(${offset}px, max(1rem, calc(100vw - 22rem)))`;
}

export default function Announcements() {
  const { t } = useI18n();
  const title = useId();
  const description = useId();
  const menuId = useId();
  const banksTitle = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const banksDialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [unread, setUnread] = useState<boolean>();
  const [readError, setReadError] = useState(false);
  const [showAllBanks, setShowAllBanks] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    accountRequest<{ noticeRead: boolean }>('/api/account-study-state', { signal: controller.signal })
      .then(state => { if (!controller.signal.aborted) setUnread(current => current ?? !state.noticeRead); })
      .catch(() => { if (!controller.signal.aborted) setReadError(true); });
    return () => controller.abort();
  }, []);

  function readRecommendation() {
    setReadError(false);
    menu.current?.hidePopover();
    dialog.current?.showModal();
    void accountRequest('/api/announcements/read', { body: {} })
      .then(() => setUnread(false))
      .catch(() => setReadError(true));
  }

  return <>
    <button type="button" ref={trigger} className="icon-control-btn announcements-button"
      aria-label={t('notice.button')} aria-description={unread ? t('notice.unread') : undefined} title={t('notice.button')}
      popoverTarget={menuId} onClick={event => {
        if (menu.current) locatePanel(menu.current, event.currentTarget);
      }}>
      <span className="announcements-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 9a6 6 0 0 0-12 0c0 6-3 7-3 8h18c0-1-3-2-3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread && <span className="announcements-unread" />}
      </span>
    </button>
    <div id={menuId} ref={menu} popover="auto" className="announcements-dropdown" role="region" aria-label={t('notice.system')}>
      <h2>{t('notice.system')}</h2>
      <article className="announcement-pinned">
        <p className="announcement-category">{t('notice.pinned')} · {t('notice.category')}</p>
        <h3>{t('notice.title')}</h3>
        <button type="button" className="text-link" onClick={readRecommendation}>{t('notice.readMore')}</button>
      </article>
      <article className="announcement-pinned announcement-release">
        <p className="announcement-category">{t('notice.banksCategory')} · {latestRelease.date}</p>
        <h3>{t('notice.banksTitle', { banks: latestRelease.totalBanks })}</h3>
        <p className="announcement-summary">{t('notice.banksSummary', { banks: latestRelease.totalBanks, questions: latestRelease.totalQuestions })}</p>
        <button type="button" className="text-link" onClick={() => {
          menu.current?.hidePopover();
          banksDialog.current?.showModal();
        }}>{t('notice.banksReadMore')}</button>
      </article>
    </div>
    <dialog ref={banksDialog} className="announcement-dialog" aria-labelledby={banksTitle} onClose={() => trigger.current?.focus()}>
      <p className="announcement-category">{t('notice.banksCategory')} · {latestRelease.date}</p>
      <h2 id={banksTitle}>{t('notice.banksTitle', { banks: latestRelease.totalBanks })}</h2>
      <p className="announcement-breakdown">{t('notice.banksBreakdown', latestRelease.byProvider)}</p>
      <ul className="announcement-release-list">
        {(showAllBanks ? latestRelease.entries : latestRelease.entries.slice(0, BANK_UPDATE_PREVIEW_COUNT)).map(item => (
          <li key={item.id}>
            <strong>{item.code}</strong> {item.title}
            <span>{t('updates.questionsCount', { count: item.totalQuestions })}</span>
          </li>
        ))}
      </ul>
      {latestRelease.entries.length > BANK_UPDATE_PREVIEW_COUNT && (
        <button type="button" className="text-link announcement-toggle" onClick={() => setShowAllBanks(prev => !prev)}>
          {showAllBanks
            ? t('updates.showLess')
            : t('updates.showMore', { count: latestRelease.entries.length - BANK_UPDATE_PREVIEW_COUNT })}
        </button>
      )}
      <div className="announcement-actions">
        <button type="button" className="secondary" autoFocus onClick={() => banksDialog.current?.close()}>{t('common.close')}</button>
      </div>
    </dialog>
    <dialog ref={dialog} className="announcement-dialog" aria-labelledby={title} aria-describedby={description} onClose={() => trigger.current?.focus()}>
      <div className="announcement-heading">
        <img src="/logos/swipelate.png" alt="Swipelate" width="48" height="48" loading="lazy" decoding="async" />
        <div>
          <p className="announcement-category">{t('notice.category')}</p>
          <h2 id={title}>{t('notice.title')}</h2>
        </div>
      </div>
      <p id={description}>{t('notice.body')}</p>
      {readError && <p role="alert" className="fail">{t('notice.syncError')}</p>}
      <div className="announcement-actions">
        <button type="button" className="secondary" autoFocus onClick={() => dialog.current?.close()}>{t('common.close')}</button>
        <a className="primary" href={SWIPELATE_URL} target="_blank" rel="noopener noreferrer" onClick={() => dialog.current?.close()}>
          {t('notice.openSwipelate')} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </dialog>
  </>;
}
