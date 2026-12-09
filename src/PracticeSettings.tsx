import { useEffect, useRef, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { useI18n } from './i18n';
import { readSettings, scenarios, SETTINGS_KEY } from './scenarios';
import type { PracticeSettings } from './scenarios';
export default function PracticeSettingsPanel() {
  const { t } = useI18n();
  const { local, session } = usePracticeStorage();
  const [settings, setSettings] = useState(() => readSettings(local));
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const resetRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (confirmReset) cancelRef.current?.focus(); }, [confirmReset]);
  function resetAll() {
    try {
      local.clear();
      session.clear();
    } catch { /* Reload still clears in-memory state. */ }
    location.assign('/');
  }
  function update(patch: Partial<PracticeSettings>) { const next = { ...settings, ...patch }; setSettings(next); try { local.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { setError(t('settings.saveError')); } }
  return <section className="policies-panel practice-settings"><h2>{t('settings.panelTitle')}</h2><label>{t('settings.scenario')}<select value={settings.scenario} onChange={e => update({ scenario: e.target.value })}><option value="random">{t('settings.scenarioRandom')}</option>{scenarios.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>{t('settings.frequency')}<select value={settings.frequency} onChange={e => update({ frequency: e.target.value as PracticeSettings['frequency'] })}><option value="off">{t('settings.freqOff')}</option><option value="low">{t('settings.freqLow')}</option><option value="normal">{t('settings.freqNormal')}</option></select></label><label>{t('settings.monitor')}<select value={settings.monitor} onChange={e => update({ monitor: e.target.value as PracticeSettings['monitor'], strict: e.target.value === 'strict' })}><option value="off">{t('settings.monOff')}</option><option value="warn">{t('settings.monWarn')}</option><option value="strict">{t('settings.monStrict')}</option></select></label><p>{t('settings.privacyNote')}</p>{error && <p role="alert">{error}</p>}<button ref={resetRef} className="danger-link" onClick={() => setConfirmReset(true)}>{t('settings.resetBtn')}</button>{confirmReset && <div role="alertdialog" aria-modal="false" aria-labelledby="reset-title" aria-describedby="reset-desc" className="reset-confirm" onKeyDown={e => { if (e.key === 'Escape') { setConfirmReset(false); resetRef.current?.focus(); } }}><h3 id="reset-title">{t('settings.resetTitle')}</h3><p id="reset-desc">{t('settings.resetDesc')}</p><div className="flex gap-2"><button ref={cancelRef} onClick={() => { setConfirmReset(false); resetRef.current?.focus(); }}>{t('common.cancel')}</button><button className="primary" onClick={resetAll}>{t('settings.resetConfirm')}</button></div></div>}</section>;
}
