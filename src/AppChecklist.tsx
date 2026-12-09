import { useI18n } from './i18n';

export const APP_NAMES = ['Teams', 'Discord', 'Zoom', 'OneDrive', 'VPN client', 'Virtual machine'];

export default function AppChecklist({ closed, onChange }: { closed: string[]; onChange: (name: string, checked: boolean) => void }) {
  const { t } = useI18n();
  return <fieldset className="app-checklist"><legend>{t('apps.legend')}</legend>
    {APP_NAMES.map(name => <label key={name}><input type="checkbox" checked={closed.includes(name)} onChange={event => onChange(name, event.target.checked)} />{t('apps.closedItem', { name })}</label>)}
  </fieldset>;
}
