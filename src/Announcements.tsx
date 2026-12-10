import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from './i18n';
import './announcements.css';

const SWIPELATE_NOTICE_KEY = 'certiprep.notice.swipelate.v1';
const SWIPELATE_INTRO_KEY = 'certiprep.notice.swipelate.intro.v1';
const INTRO_DURATION_MS = 4400;
export const SWIPELATE_URL = 'https://swipelate.com/';
let readInTab = false;
let introShownInTab = false;

function locatePanel(panel: HTMLElement, anchor: HTMLButtonElement) {
  const { bottom, right } = anchor.getBoundingClientRect();
  panel.style.top = `${bottom + 8}px`;
  const offset = Math.max(8, window.innerWidth - right);
  panel.style.right = `min(${offset}px, max(1rem, calc(100vw - 22rem)))`;
}

export default function Announcements({ showIntro = false }: { showIntro?: boolean }) {
  const { t } = useI18n();
  const title = useId();
  const description = useId();
  const menuId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [unread, setUnread] = useState(() => {
    try { return !readInTab && !localStorage.getItem(SWIPELATE_NOTICE_KEY); }
    catch { return !readInTab; }
  });

  useEffect(() => {
    if (!showIntro || !unread || introShownInTab) return;
    try {
      if (localStorage.getItem(SWIPELATE_INTRO_KEY)) return;
      localStorage.setItem(SWIPELATE_INTRO_KEY, 'shown');
    } catch { /* The tab also remembers the preview. */ }
    introShownInTab = true;
    setShowPreview(true);
  }, [showIntro, unread]);

  useEffect(() => {
    if (!showPreview || !intro.current || !trigger.current) return;
    locatePanel(intro.current, trigger.current);
    const timer = window.setTimeout(() => setShowPreview(false), INTRO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [showPreview]);

  function readRecommendation() {
    readInTab = true;
    setUnread(false);
    try { localStorage.setItem(SWIPELATE_NOTICE_KEY, 'seen'); } catch { /* The tab remembers which notice was read. */ }
    menu.current?.hidePopover();
    dialog.current?.showModal();
  }

  return <>
    <button type="button" ref={trigger} className="icon-control-btn announcements-button"
      aria-label={t('notice.button')} aria-description={unread ? t('notice.unread') : undefined} title={t('notice.button')}
      popoverTarget={menuId} onClick={event => {
        setShowPreview(false);
        if (menu.current) locatePanel(menu.current, event.currentTarget);
      }}>
      <span className="announcements-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 9a6 6 0 0 0-12 0c0 6-3 7-3 8h18c0-1-3-2-3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread && <span className="announcements-unread" />}
      </span>
      <span className="announcements-label">{t('notice.button')}</span>
    </button>
    {showPreview && <div ref={intro} className="announcements-preview" role="status">
      <strong>{t('notice.category')} · Swipelate</strong>
      <p>{t('notice.title')}</p>
    </div>}
    <div id={menuId} ref={menu} popover="auto" className="announcements-dropdown" role="region" aria-label={t('notice.system')}>
      <h2>{t('notice.system')}</h2>
      <article className="announcement-pinned">
        <p className="announcement-category">{t('notice.pinned')} · {t('notice.category')}</p>
        <h3>{t('notice.title')}</h3>
        <button type="button" className="text-link" onClick={readRecommendation}>{t('notice.readMore')}</button>
      </article>
    </div>
    <dialog ref={dialog} className="announcement-dialog" aria-labelledby={title} aria-describedby={description} onClose={() => trigger.current?.focus()}>
      <div className="announcement-heading">
        <img src="/logos/swipelate.png" alt="Swipelate" width="48" height="48" loading="lazy" decoding="async" />
        <div>
          <p className="announcement-category">{t('notice.category')}</p>
          <h2 id={title}>{t('notice.title')}</h2>
        </div>
      </div>
      <p id={description}>{t('notice.body')}</p>
      <div className="announcement-actions">
        <button type="button" className="secondary" autoFocus onClick={() => dialog.current?.close()}>{t('common.close')}</button>
        <a className="primary" href={SWIPELATE_URL} target="_blank" rel="noopener noreferrer" onClick={() => dialog.current?.close()}>
          {t('notice.openSwipelate')} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </dialog>
  </>;
}
