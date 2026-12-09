import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { MouseEvent, ReactNode } from 'react';
import { useI18n } from './i18n';

export type ThemeChoice = 'light' | 'dark' | 'system';

const THEME_KEY = 'color-scheme';

function getSystemDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

function readStoredTheme(): ThemeChoice {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch { /* Ignore storage errors. */ }
  return 'system';
}

function applyMetaScheme(choice: ThemeChoice) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = choice === 'system' ? 'light dark' : choice;
  if (meta) meta.content = content;
  document.documentElement.dataset.theme = choice === 'system' ? (getSystemDark() ? 'dark' : 'light') : choice;
}

interface ThemeContextValue {
  choice: ThemeChoice;
  resolved: 'light' | 'dark';
  selectTheme: (choice: ThemeChoice) => void;
  toggleTheme: (event?: MouseEvent<HTMLButtonElement>) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  choice: 'system',
  resolved: 'light',
  selectTheme: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(readStoredTheme);
  const [systemDark, setSystemDark] = useState(getSystemDark);

  const resolved: 'light' | 'dark' = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;

  useEffect(() => {
    applyMetaScheme(choice);
  }, [choice, systemDark]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY) {
        setChoice(event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const selectTheme = useCallback((nextChoice: ThemeChoice) => {
    try {
      if (nextChoice === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, nextChoice);
    } catch { /* Keep in-memory theme if storage is blocked. */ }
    setChoice(nextChoice);
  }, []);

  const toggleTheme = useCallback((event?: MouseEvent<HTMLButtonElement>) => {
    const target: 'light' | 'dark' = resolved === 'dark' ? 'light' : 'dark';
    const matchesSystem = (target === 'dark') === getSystemDark();
    const nextChoice: ThemeChoice = matchesSystem ? 'system' : target;

    const commit = () => {
      flushSync(() => selectTheme(nextChoice));
      applyMetaScheme(nextChoice);
    };

    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!doc.startViewTransition || reduced) {
      commit();
      return;
    }

    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 36;
    const y = rect ? rect.top + rect.height / 2 : 24;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--vt-x', `${Math.round(x)}px`);
    rootStyle.setProperty('--vt-y', `${Math.round(y)}px`);
    rootStyle.setProperty('--vt-r', `${Math.ceil(radius)}px`);

    doc.startViewTransition(commit);
  }, [resolved, selectTheme]);

  return <ThemeContext.Provider value={{ choice, resolved, selectTheme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function GlobalControls() {
  const { resolved, toggleTheme } = useTheme();
  const { locale, toggleLocale, t } = useI18n();
  const isDark = resolved === 'dark';

  return (
    <div className="global-controls" role="group" aria-label="Display preferences">
      <button
        type="button"
        className="icon-control-btn"
        onClick={toggleLocale}
        aria-label={t('controls.switchLang')}
        title={t('controls.switchLang')}
      >
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
        <span className="icon-control-code">{locale.toUpperCase()}</span>
      </button>
      <button
        type="button"
        className="icon-control-btn"
        onClick={toggleTheme}
        aria-label={isDark ? t('controls.switchToLight') : t('controls.switchToDark')}
        title={isDark ? t('controls.switchToLight') : t('controls.switchToDark')}
        aria-pressed={isDark}
      >
        {isDark ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </button>
    </div>
  );
}
