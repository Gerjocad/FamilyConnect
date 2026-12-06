// Offline-Nutzung: Die App merkt sich den zuletzt geladenen Stand (Einkaufsliste, Termine, Aufgaben …)
// und zeigt ihn ohne Verbindung an. Änderungen ohne Verbindung landen in einer Warteschlange und
// werden gesendet, sobald der Server wieder erreichbar ist.
import { useSyncExternalStore } from 'react';

const CACHE_PREFIX = 'familyconnect.cache:';
const QUEUE_KEY = 'familyconnect.queue';
const MAX_ENTRY = 600_000; // Zeichen pro gespeicherter Antwort

// Was offline verfügbar sein soll (keine Bilder-lastigen Bereiche wie Rezepte oder Logos)
const CACHEABLE = [
  /^\/me$/,
  /^\/families\/\d+$/,
  /^\/families\/\d+\/(events|lists|items|tasks|meals|chores|chore-days|vacations|loans|contacts|habits|posts|school-lessons|school-exams|school-periods|birthdays|places)(\?.*)?$/,
];
export const isCacheable = (path: string) => CACHEABLE.some((re) => re.test(path));

export interface QueuedChange {
  key: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  /** Pfad der Liste (z. B. /families/1/items) */
  base: string;
  body?: Record<string, unknown>;
  /** vorläufige (negative) ID eines offline angelegten Eintrags */
  tempId?: number;
  at: string;
}

// --- Verbindungsstatus ------------------------------------------------------

const changedListeners = new Set<(resource: string) => void>();
let offline = false;
const subscribers = new Set<() => void>();
const notify = () => { for (const s of subscribers) s(); };

export function setOffline(value: boolean) {
  if (offline === value) return;
  offline = value;
  notify();
  if (!value) {
    // wieder online: Wartendes senden und alles frisch laden (Live-Meldungen der Zwischenzeit fehlen)
    void flushQueue().then(() => { for (const l of changedListeners) l('*'); });
  }
}

/** Beim Abmelden: gespeicherte Daten und Wartendes löschen */
export function resetOffline() {
  clearCache();
  saveQueue([]);
  offline = false;
  notify();
}

const subscribe = (cb: () => void) => {
  subscribers.add(cb);
  return () => { subscribers.delete(cb); };
};

export function useOfflineState() {
  const isOffline = useSyncExternalStore(subscribe, () => offline);
  const pending = useSyncExternalStore(subscribe, () => queueLength);
  return { offline: isOffline, pending };
}

// --- Gespeicherte Antworten -------------------------------------------------

export function readCache<T>(path: string): T | undefined {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCache(path: string, data: unknown) {
  let raw: string;
  try {
    raw = JSON.stringify(data);
  } catch {
    return;
  }
  if (raw.length > MAX_ENTRY) return;
  try {
    localStorage.setItem(CACHE_PREFIX + path, raw);
  } catch {
    // Speicher voll: alte Stände wegwerfen und es einmal neu versuchen
    clearCache();
    try { localStorage.setItem(CACHE_PREFIX + path, raw); } catch { /* dann eben nicht */ }
  }
}

export function clearCache() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(CACHE_PREFIX)) localStorage.removeItem(key);
  } catch { /* egal */ }
}

// --- Warteschlange ----------------------------------------------------------

function loadQueue(): QueuedChange[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedChange[];
  } catch {
    return [];
  }
}
let queueLength = loadQueue().length;

function saveQueue(queue: QueuedChange[]) {
  try {
    if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    else localStorage.removeItem(QUEUE_KEY);
  } catch { /* egal */ }
  queueLength = queue.length;
  notify();
}

/** Änderung für später merken; liefert eine vorläufige Antwort, damit die Oberfläche weiterarbeiten kann */
export function enqueue(method: QueuedChange['method'], path: string, body?: Record<string, unknown>): unknown {
  const queue = loadQueue();
  const base = method === 'POST' ? path : path.replace(/\/[^/]+$/, '');
  const id = method === 'POST' ? -Date.now() - Math.floor(Math.random() * 1000) : Number(path.split('/').pop());
  // Gelöschtes, das selbst nur offline angelegt war: beides einfach vergessen
  if (method === 'DELETE' && id < 0) {
    saveQueue(queue.filter((c) => c.tempId !== id && !c.path.endsWith(`/${id}`)));
    return undefined;
  }
  queue.push({ key: `${Date.now()}-${Math.random()}`, method, path, base, body, tempId: method === 'POST' ? id : undefined, at: new Date().toISOString() });
  saveQueue(queue);
  if (method === 'DELETE') return undefined;
  return { ...(body ?? {}), id, created_at: new Date().toISOString().slice(0, 19).replace('T', ' '), created_by: null };
}

/** Wartende Änderungen auf eine gespeicherte Liste anwenden, damit die Anzeige zum Stand des Nutzers passt */
export function applyQueue<T>(path: string, data: T): T {
  if (!Array.isArray(data)) return data;
  const base = path.replace(/\?.*$/, '');
  let rows = data as Array<{ id: number } & Record<string, unknown>>;
  for (const change of loadQueue()) {
    if (change.base !== base) continue;
    const id = change.tempId ?? Number(change.path.split('/').pop());
    if (change.method === 'POST') rows = [...rows, { ...(change.body ?? {}), id, created_at: change.at, created_by: null }];
    else if (change.method === 'PATCH') rows = rows.map((r) => (r.id === id ? { ...r, ...change.body } : r));
    else rows = rows.filter((r) => r.id !== id);
  }
  return rows as T;
}

type Sender = (method: string, path: string, body?: unknown) => Promise<{ status: number; data: unknown }>;
let sender: Sender | null = null;
let flushing = false;

/** api.ts meldet sich hier an (vermeidet eine Kreis-Abhängigkeit) */
export function setSender(fn: Sender) {
  sender = fn;
}

/** Nach dem Senden: betroffene Bereiche neu laden lassen */
export function onQueueSent(listener: (resource: string) => void) {
  changedListeners.add(listener);
  return () => { changedListeners.delete(listener); };
}

export async function flushQueue() {
  if (flushing || !sender || !loadQueue().length) return;
  flushing = true;
  const touched = new Set<string>();
  try {
    for (;;) {
      const queue = loadQueue();
      const change = queue[0];
      if (!change) break;
      const res = await sender(change.method, change.path, change.body);
      if (res.status === 0) {
        setOffline(true);
        break;
      }
      let rest = queue.slice(1);
      // Offline angelegter Eintrag hat jetzt eine echte ID – spätere Änderungen daran umschreiben
      const realId = (res.data as { id?: number } | null)?.id;
      if (change.tempId && res.status < 300 && typeof realId === 'number') {
        rest = rest.map((c) => (c.path.endsWith(`/${change.tempId}`) ? { ...c, path: c.path.replace(/\/-?\d+$/, `/${realId}`) } : c));
      }
      // Fehler wie 403/404/400 (z. B. inzwischen gelöscht) verwerfen – sonst bliebe die Schlange hängen
      saveQueue(rest);
      touched.add(change.base.split('/').pop() ?? '');
    }
  } finally {
    flushing = false;
  }
  for (const resource of touched) for (const l of changedListeners) l(resource);
}

// Wieder online? Ohne Verbindung regelmäßig nachsehen.
let probing = false;
export function startOfflineWatch(probe: () => Promise<boolean>) {
  const check = async () => {
    if (probing) return;
    probing = true;
    try {
      if (await probe()) {
        setOffline(false);
        void flushQueue();
      }
    } finally {
      probing = false;
    }
  };
  window.addEventListener('online', () => void check());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (offline || queueLength)) void check(); });
  setInterval(() => { if (offline || queueLength) void check(); }, 20_000);
  if (queueLength) void check();
}
