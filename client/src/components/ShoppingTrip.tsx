import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { onLiveChange } from '../live';
import { useFamily } from '../session';
import { useAsync } from './useAsync';

interface Trip { id: number; list_id: number; user_id: number; store: string; started_at: string }
const STORES = ['Rewe', 'Aldi', 'Lidl', 'Edeka', 'Kaufland', 'dm'];

/** „Ich gehe einkaufen“ an einer Einkaufsliste: alle bekommen Bescheid, neue Einträge gehen per Push an mich */
export function ShoppingTrip({ listId }: { listId: number }) {
  const { family, user, member } = useFamily();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [choosing, setChoosing] = useState(false);
  const { busy, error, run } = useAsync();
  const load = useCallback(() => api<Trip[]>(`/families/${family.id}/shopping-trips`).then(setTrips, () => undefined), [family.id]);
  useEffect(() => {
    void load();
    return onLiveChange((r) => r === 'shopping-trips' && void load());
  }, [load]);

  const here = trips.filter((t) => t.list_id === listId);
  const mine = here.find((t) => t.user_id === user.id);
  const others = here.filter((t) => t.user_id !== user.id);
  const since = (t: Trip) => Math.max(1, Math.round((Date.now() - Date.parse(`${t.started_at.replace(' ', 'T')}Z`)) / 60000));
  const start = (store: string) => void run(async () => {
    setTrips(await api<Trip[]>(`/families/${family.id}/lists/${listId}/shopping`, { method: 'POST', body: { store } }));
    setChoosing(false);
  });

  return (
    <div className="shopping-trip">
      {others.map((t) => (
        <p key={t.id} className="trip-banner">🛒 <b>{member(t.user_id)?.name.split(' ')[0]}</b> kauft gerade ein{t.store && ` (${t.store})`} · seit {since(t)} Min. – schreib dazu, was noch fehlt!</p>
      ))}
      {mine ? (
        <p className="trip-banner mine">
          🛒 Du kaufst ein{mine.store && ` (${mine.store})`} – neue Einträge bekommst du als Nachricht.
          <button type="button" className="button small" disabled={busy} onClick={() => void run(async () => {
            await api(`/families/${family.id}/shopping-trips/mine`, { method: 'DELETE' });
            await load();
          })}>Fertig</button>
        </p>
      ) : choosing ? (
        <div className="trip-stores">
          <span>Wohin?</span>
          {STORES.map((s) => <button key={s} type="button" className="chip-button" disabled={busy} onClick={() => start(s)}>{s}</button>)}
          <button type="button" className="chip-button" disabled={busy} onClick={() => start('')}>egal</button>
          <button type="button" className="link-button" onClick={() => setChoosing(false)}>Abbrechen</button>
        </div>
      ) : (
        <button type="button" className="button trip-start" onClick={() => setChoosing(true)}>🛒 Ich gehe einkaufen</button>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
