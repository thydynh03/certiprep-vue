import { useEffect, useId, useRef } from 'react';
import { useI18n } from './i18n';
import './announcements.css';

const SWIPELATE_NOTICE_KEY = 'certiprep.notice.swipelate.v1';
export const SWIPELATE_URL = 'https://swipelate.com/';
let dismissedInTab = false;

export default function Announcements({ autoOpen = false }: { autoOpen?: boolean }) {
  const { t } = useI18n();
  const title = useId();
  const description = useId();
  const menuId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoOpen || dismissedInTab || dialog.current?.open) return;
    try {
      if (localStorage.getItem(SWIPELATE_NOTICE_KEY)) return;
    } catch { /* Keep dismissal in memory when browser storage is unavailable. */ }
    dialog.current?.showModal();
  }, [autoOpen]);

  function onClose() {
    dismissedInTab = true;
    try { localStorage.setItem(SWIPELATE_NOTICE_KEY, 'seen'); } catch { /* The tab remembers dismissal. */ }
    trigger.current?.focus();
  }

  return <>
    <button type="button" ref={trigger} className="icon-control-btn announcements-button"
      aria-label={t('notice.button')} title={t('notice.button')} popoverTarget={menuId} onClick={event => {
        if (!menu.current) return;
        const { bottom, right } = event.currentTarget.getBoundingClientRect();
        menu.current.style.top = `${bottom + 8}px`;
        const offset = Math.max(8, window.innerWidth - right);
        menu.current.style.right = `min(${offset}px, max(1rem, calc(100vw - 22rem)))`;
      }}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 9a6 6 0 0 0-12 0c0 6-3 7-3 8h18c0-1-3-2-3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
      <span>{t('notice.button')}</span>
    </button>
    <div id={menuId} ref={menu} popover="auto" className="announcements-dropdown" role="region" aria-label={t('notice.system')}>
      <h2>{t('notice.system')}</h2>
      <article className="announcement-pinned">
        <p className="announcement-category">{t('notice.pinned')} · {t('notice.category')}</p>
        <h3>{t('notice.title')}</h3>
        <button type="button" className="text-link" onClick={() => {
          menu.current?.hidePopover();
          dialog.current?.showModal();
        }}>{t('notice.readMore')}</button>
      </article>
    </div>
    <dialog ref={dialog} className="announcement-dialog" aria-labelledby={title} aria-describedby={description} onClose={onClose}>
      <p className="announcement-category">{t('notice.category')}</p>
      <h2 id={title}>{t('notice.title')}</h2>
      <p id={description}>{t('notice.body')}</p>
      <div className="announcement-actions">
        <button type="button" className="secondary" autoFocus onClick={() => dialog.current?.close()}>{t('notice.later')}</button>
        <a className="primary" href={SWIPELATE_URL} target="_blank" rel="noopener noreferrer" onClick={() => dialog.current?.close()}>
          {t('notice.openSwipelate')} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </dialog>
  </>;
}
