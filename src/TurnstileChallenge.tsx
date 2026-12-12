import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useI18n } from './i18n';

type ChallengeAction = 'login' | 'register' | 'start_exam';
type Turnstile = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    action: ChallengeAction;
    size: 'compact' | 'flexible';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
    'timeout-callback': () => void;
    'refresh-expired': 'never';
    'refresh-timeout': 'never';
    language: 'en' | 'vi';
    retry: 'never';
  }) => string;
  remove: (widget: string) => void;
};

let pending: Promise<Turnstile> | undefined;

function loadTurnstile() {
  const browser = window as Window & { turnstile?: Turnstile };
  if (browser.turnstile) return Promise.resolve(browser.turnstile);
  if (pending) return pending;
  pending = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    const timer = window.setTimeout(fail, 10000);
    function fail() {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Could not load verification.'));
    }
    script.addEventListener('load', () => {
      if (!browser.turnstile) { fail(); return; }
      clearTimeout(timer);
      resolve(browser.turnstile);
    }, { once: true });
    script.addEventListener('error', fail, { once: true });
    document.head.append(script);
  }).catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}

export default function TurnstileChallenge({ siteKey, action, disabled, onToken }: {
  siteKey: string;
  action: ChallengeAction;
  disabled: boolean;
  onToken: (token: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const deliverToken = useEffectEvent(onToken);
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let active = true;
    deliverToken(null);
    setState('loading');
    let turnstile: Turnstile | undefined;
    let widget: string | undefined;
    const fail = () => {
      if (!active) return;
      deliverToken(null);
      setState('failed');
    };
    void loadTurnstile().then(api => {
      if (!active) return;
      turnstile = api;
      widget = api.render(element, {
        sitekey: siteKey,
        action,
        language: locale,
        size: element.clientWidth < 300 ? 'compact' : 'flexible',
        callback: token => {
          if (!active) return;
          deliverToken(token);
          setState('ready');
        },
        'expired-callback': fail,
        'error-callback': fail,
        'timeout-callback': fail,
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        retry: 'never',
      });
      setState(current => current === 'failed' ? current : 'ready');
    }).catch(fail);
    return () => {
      active = false;
      if (widget) turnstile?.remove(widget);
    };
  }, [action, locale, retry, siteKey]);

  return <div className="account-verification">
    <div ref={container} />
    {state === 'loading' && <p role="status">{t('turnstile.loading')}</p>}
    {state === 'failed' && <div role="alert">
      <p>{t('turnstile.failed')}</p>
      <button className="account-switch" type="button" disabled={disabled} onClick={() => { setState('loading'); setRetry(current => current + 1); }}>{t('turnstile.retry')}</button>
    </div>}
  </div>;
}
