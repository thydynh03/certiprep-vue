export const APP_NAMES = ['Teams', 'Discord', 'Zoom', 'OneDrive', 'VPN client', 'Virtual machine'];

export default function AppChecklist({ closed, onChange }: { closed: string[]; onChange: (name: string, checked: boolean) => void }) {
  return <fieldset className="app-checklist"><legend>Simulated checklist — this website cannot inspect running processes.</legend>
    {APP_NAMES.map(name => <label key={name}><input type="checkbox" checked={closed.includes(name)} onChange={event => onChange(name, event.target.checked)} />{name} is closed / not running</label>)}
  </fieldset>;
}
