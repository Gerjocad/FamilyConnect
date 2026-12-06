import { useState } from 'react';
import { api } from '../api';
import { Modal } from './Modal';
import { useAsync } from './useAsync';

/** Eigenes Passwort ändern – andere Geräte werden dabei abgemeldet */
export function PasswordDialog({ onClose }: { onClose(): void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAsync();
  return (
    <Modal title="Passwort ändern" onClose={onClose}>
      {done ? (
        <div className="form">
          <p>✅ Passwort geändert. Auf deinen anderen Geräten musst du dich neu anmelden.</p>
          <div className="form-actions"><span className="spacer" /><button className="button primary" onClick={onClose}>Fertig</button></div>
        </div>
      ) : (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api('/me/password', { method: 'PUT', body: { current, password } });
            setDone(true);
          });
        }}>
          <label>Bisheriges Passwort<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required autoFocus /></label>
          <label>Neues Passwort <span className="hint">(mind. 8 Zeichen)</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" required />
          </label>
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            <span className="spacer" />
            <button type="button" className="button" onClick={onClose}>Abbrechen</button>
            <button className="button primary" disabled={busy}>Ändern</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
