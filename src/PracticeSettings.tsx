import { useEffect, useRef, useState } from 'react';
import { usePracticeStorage } from './account-storage';
import { readSettings, scenarios, SETTINGS_KEY } from './scenarios';
import type { PracticeSettings } from './scenarios';
export default function PracticeSettingsPanel() {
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
  function update(patch: Partial<PracticeSettings>) { const next = { ...settings, ...patch }; setSettings(next); try { local.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { setError('Practice settings could not be saved.'); } }
  return <section className="policies-panel practice-settings"><h2>Practice settings</h2><label>Greeter scenario<select value={settings.scenario} onChange={e => update({ scenario: e.target.value })}><option value="random">Random (weighted)</option>{scenarios.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>Proctor message frequency<select value={settings.frequency} onChange={e => update({ frequency: e.target.value as PracticeSettings['frequency'] })}><option value="off">Off</option><option value="low">Low (every 3 minutes)</option><option value="normal">Normal (every minute)</option></select></label><label>Proctoring monitor<select value={settings.monitor} onChange={e => update({ monitor: e.target.value as PracticeSettings['monitor'], strict: e.target.value === 'strict' })}><option value="off">Off</option><option value="warn">Warn</option><option value="strict">Strict (revoke after 3 warnings)</option></select></label><p>Monitoring uses your webcam and microphone locally. Off-center position approximates looking away. Browser restrictions cannot prevent operating-system screenshots.</p>{error && <p role="alert">{error}</p>}<button ref={resetRef} className="danger-link" onClick={() => setConfirmReset(true)}>Reset all practice data</button>{confirmReset && <div role="alertdialog" aria-modal="false" aria-labelledby="reset-title" aria-describedby="reset-desc" className="reset-confirm" onKeyDown={e => { if (e.key === 'Escape') { setConfirmReset(false); resetRef.current?.focus(); } }}><h3 id="reset-title">Reset all practice data?</h3><p id="reset-desc">This clears check-in progress, notes and settings stored for this account in this browser. Exam attempts and results stay in your account. The browser reset cannot be undone.</p><div className="flex gap-2"><button ref={cancelRef} onClick={() => { setConfirmReset(false); resetRef.current?.focus(); }}>Cancel</button><button className="primary" onClick={resetAll}>Yes, reset everything</button></div></div>}</section>;
}
