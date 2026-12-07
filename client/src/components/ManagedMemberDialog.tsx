import { useEffect, useState } from 'react';
import { Avatar, initials as nameInitials } from './Avatar';
import { api } from '../api';
import { useFamily } from '../session';
import type { Family, Member } from '../types';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useAsync } from './useAsync';

const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#c2255c', '#7048e8', '#0c8599'];

/** Mitglied bearbeiten (nur Admins): Kürzel bei allen; ohne eigenes Handy auch Name/Farbe und später einen Zugang einrichten */
export function ManagedMemberDialog({ member, onClose }: { member: Member; onClose(): void }) {
  const { family, setFamily } = useFamily();
  const [name, setName] = useState(member.name);
  const [color, setColor] = useState(member.color);
  const [short, setShort] = useState(member.initials ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'edit' | 'account' | 'password'>('edit');
  const { busy, error, run } = useAsync();
  const path = `/families/${family.id}/members/${member.id}`;

  return (
    <Modal title={mode === 'edit' ? member.name : mode === 'password' ? `Neues Passwort für ${member.name}` : `Zugang für ${member.name}`} onClose={onClose}>
      {mode === 'edit' ? (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setFamily(await api<Family>(path, { method: 'PATCH', body: { initials: short.trim() || null, ...(member.managed && { name, color }) } }));
            onClose();
          });
        }}>
          <div className="row align-end initials-row">
            <Avatar member={{ name, color, initials: short.trim().toUpperCase() || null }} size={40} />
            <label>
              Kürzel <span className="hint">(bis 3 Zeichen, leer = „{nameInitials(name)}“)</span>
              <input value={short} onChange={(e) => setShort(e.target.value.slice(0, 3))} placeholder={nameInitials(name)} maxLength={3} aria-label="Kürzel" autoFocus={!member.managed} />
            </label>
          </div>
          {member.managed && <>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required /></label>
          <div className="field">
            <span>Farbe</span>
            <div className="color-picker">
              {COLORS.map((c) => (
                <button type="button" key={c} className={`swatch ${color === c ? 'active' : ''}`} style={{ background: c }}
                  aria-label={`Farbe ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>
          <p className="hint">
            {member.name.split(' ')[0]} hat noch kein eigenes Handy. Aufgaben, Dienste, Termine und Geburtstag kannst du trotzdem
            für {member.name.split(' ')[0]} eintragen.
          </p>
          <button type="button" className="link-button align-start" onClick={() => setMode('account')}>
            Hat jetzt ein Handy? Zugang einrichten
          </button>
          </>}
          {!member.managed && <AccountSecurity member={member} onPassword={() => setMode('password')} />}
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            <span className="spacer" />
            <button type="button" className="button" onClick={onClose}>Abbrechen</button>
            <button className="button primary" disabled={busy}>Speichern</button>
          </div>
        </form>
      ) : mode === 'password' ? (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setFamily(await api<Family>(`${path}/password`, { method: 'PUT', body: { password } }));
            onClose();
          });
        }}>
          <p className="muted">
            {member.name.split(' ')[0]} meldet sich danach mit diesem Passwort an. Das Konto wird dabei entsperrt und auf
            allen Geräten abgemeldet. Sag {member.name.split(' ')[0]} das neue Passwort persönlich.
          </p>
          <label>Neues Passwort <span className="hint">(mind. 8 Zeichen)</span>
            <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" required autoFocus />
          </label>
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            <button type="button" className="button" onClick={() => setMode('edit')}>Zurück</button>
            <span className="spacer" />
            <button className="button primary" disabled={busy}>Passwort setzen</button>
          </div>
        </form>
      ) : (
        <form className="form" onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setFamily(await api<Family>(`${path}/account`, { method: 'PUT', body: { email, password } }));
            onClose();
          });
        }}>
          <p className="muted">
            Mit dieser E-Mail-Adresse und dem Passwort meldet sich {member.name.split(' ')[0]} auf dem eigenen Handy an
            („Anmelden“, nicht „Registrieren“). Alles bisher Eingetragene bleibt erhalten.
          </p>
          <label>E-Mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required /></label>
          <label>Passwort <span className="hint">(mind. 8 Zeichen)</span>
            <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" required />
          </label>
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            <button type="button" className="button" onClick={() => setMode('edit')}>Zurück</button>
            <span className="spacer" />
            <button className="button primary" disabled={busy}>Zugang einrichten</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

interface LoginSession { id: number; device: string; created_at: string; last_seen: string | null; current: boolean }

const when = (sql: string | null) => {
  if (!sql) return '';
  const d = new Date(`${sql.replace(' ', 'T')}Z`);
  return d.toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Konto eines Mitglieds: Sperre aufheben, neues Passwort, angemeldete Geräte (nur Admins) */
function AccountSecurity({ member, onPassword }: { member: Member; onPassword(): void }) {
  const { family, setFamily } = useFamily();
  const path = `/families/${family.id}/members/${member.id}`;
  const [sessions, setSessions] = useState<LoginSession[] | null>(null);
  const { busy, error, run } = useAsync();
  useEffect(() => {
    void api<LoginSession[]>(`${path}/sessions`).then(setSessions).catch(() => setSessions([]));
  }, [path]);
  const first = member.name.split(' ')[0];
  return (
    <div className="account-security">
      <h4>Anmeldung</h4>
      {member.locked && (
        <div className="notice warn">
          🔒 {first} ist nach 5 falschen Passwörtern gesperrt.
          <button type="button" className="button small" disabled={busy}
            onClick={() => void run(async () => setFamily(await api<Family>(`${path}/unlock`, { method: 'POST' })))}>
            Freigeben
          </button>
        </div>
      )}
      <button type="button" className="link-button align-start" onClick={onPassword}>🔑 Neues Passwort vergeben</button>
      <div className="field">
        <span>Angemeldete Geräte</span>
        {sessions === null ? <p className="hint">Wird geladen …</p> : sessions.length === 0 ? <p className="hint">Auf keinem Gerät angemeldet.</p> : (
          <ul className="plain-list session-list">
            {sessions.map((s) => (
              <li key={s.id}>
                <span className="session-name">{s.device || 'Unbekanntes Gerät'}{s.current && ' (dieses Gerät)'}</span>
                <small className="hint">zuletzt {when(s.last_seen ?? s.created_at)}</small>
                {!s.current && (
                  <button type="button" className="icon-button subtle" aria-label={`${s.device || 'Gerät'} abmelden`} disabled={busy}
                    onClick={() => confirm(`${s.device || 'Dieses Gerät'} abmelden?`) && void run(async () => {
                      await api(`${path}/sessions/${s.id}`, { method: 'DELETE' });
                      setSessions(sessions.filter((x) => x.id !== s.id));
                    })}>
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {sessions && sessions.some((s) => !s.current) && (
          <button type="button" className="button small align-start" disabled={busy}
            onClick={() => confirm(`${first} auf allen Geräten abmelden?`) && void run(async () => {
              await api(`${path}/sessions`, { method: 'DELETE' });
              setSessions(sessions.filter((s) => s.current));
            })}>
            Überall abmelden
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
