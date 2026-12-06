// FamilyConnect: Oberfläche auch ohne Verbindung öffnen.
// Seiten: erst Netz, sonst die zuletzt geladene Fassung. /assets (Name mit Hash): aus dem Speicher.
// Daten (/api) laufen nicht hier durch – die merkt sich die App selbst (src/offline.ts).
const SHELL = 'fc-shell-v1';
const ASSETS = 'fc-assets-v1';
const MAX_ASSETS = 60;

async function cacheShell(given) {
  const res = given || await fetch('/', { cache: 'no-store' });
  if (!res.ok) return;
  const html = await res.clone().text();
  const shell = await caches.open(SHELL);
  await shell.put('/', res);
  const assets = [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [])];
  const store = await caches.open(ASSETS);
  await Promise.all(assets.map((a) => store.match(a).then((hit) => hit || store.add(a)).catch(() => undefined)));
  await shell.addAll(['/manifest.webmanifest', '/icon.svg', '/icon-192.png']).catch(() => undefined);
}

async function prune() {
  const store = await caches.open(ASSETS);
  const keys = await store.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await store.delete(key);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(cacheShell().catch(() => undefined));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = url.pathname;
  if (path.startsWith('/api/') || path.startsWith('/wand') || path.startsWith('/firmware/') || path.startsWith('/uploads/') || path.endsWith('.apk')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cached = await caches.match('/', { cacheName: SHELL });
      try {
        // ohne gespeicherte Fassung unbegrenzt warten, sonst nach 6 Sekunden auf den Speicher ausweichen
        const res = await (cached ? Promise.race([fetch(req), timeout(6000)]) : fetch(req));
        if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
          const copy = res.clone();
          event.waitUntil(cacheShell(copy).catch(() => undefined));
        }
        return res;
      } catch (err) {
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  if (path.startsWith('/assets/')) {
    event.respondWith((async () => {
      const store = await caches.open(ASSETS);
      const hit = await store.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        await store.put(req, res.clone());
        event.waitUntil(prune());
      }
      return res;
    })());
    return;
  }

  // Update-Prüfung (freshness.ts) holt „/“ ausdrücklich frisch – nicht aus dem Speicher beantworten
  if (req.cache === 'no-store' || path === '/' || path === '/index.html') return;

  // Symbole, Manifest: aus dem Speicher, im Hintergrund auffrischen
  event.respondWith((async () => {
    const shell = await caches.open(SHELL);
    const hit = await shell.match(req);
    const fresh = fetch(req).then((res) => {
      if (res.ok) shell.put(req, res.clone());
      return res;
    });
    if (hit) {
      event.waitUntil(fresh.catch(() => undefined));
      return hit;
    }
    return fresh;
  })());
});
