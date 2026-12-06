import { flushQueue, useOfflineState } from '../offline';

/** Hinweis ohne Verbindung bzw. solange offline Geändertes noch nicht gesendet ist */
export function OfflineBanner() {
  const { offline, pending } = useOfflineState();
  if (!offline && !pending) return null;
  const changes = pending === 1 ? '1 Änderung wartet' : `${pending} Änderungen warten`;
  return (
    <div className={`offline-banner ${offline ? '' : 'syncing'}`} role="status">
      {offline ? (
        <>
          <strong>📴 Offline</strong>
          <span>Du siehst den zuletzt geladenen Stand.{pending > 0 && ` ${changes} und werden gesendet, sobald wieder Verbindung besteht.`}</span>
        </>
      ) : (
        <>
          <span>🔄 {changes} auf das Senden …</span>
          <button className="link-button" onClick={() => void flushQueue()}>Jetzt senden</button>
        </>
      )}
    </div>
  );
}
