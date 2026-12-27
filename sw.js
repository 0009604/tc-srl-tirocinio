/* =========================================================
   Service Worker · TC Tirocinio
   - Mette in cache l'app shell, così l'app si apre offline.
   - Le richieste allo script di Google (invii e stato) vanno
     sempre in rete: la coda offline è gestita da index.html.
   Per aggiornare l'app, cambia il numero di versione CACHE.
   ========================================================= */
const CACHE = 'tc-srl-v3';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  'https://cdn.tailwindcss.com'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async path => {
      const url = new URL(path, self.registration.scope).href;
      try {
        const sameOrigin = url.startsWith(self.location.origin);
        const req = new Request(url, { mode: sameOrigin ? 'same-origin' : 'no-cors' });
        const res = await fetch(req);
        await cache.put(url, res);
      } catch (_) {
        // Se una risorsa non si scarica ora, verrà messa in cache alla prossima visita online
      }
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isTailwind = url.hostname === 'cdn.tailwindcss.com';

  // Tutto il resto (es. Google Apps Script) va direttamente in rete
  if (!sameOrigin && !isTailwind) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });

    // Aggiorna la cache in background (stale-while-revalidate)
    const network = fetch(req)
      .then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          cache.put(req, res.clone());
        }
        return res;
      })
      .catch(() => null);

    if (cached) return cached;

    const fresh = await network;
    if (fresh) return fresh;

    if (req.mode === 'navigate') {
      return (await cache.match(new URL('./index.html', self.registration.scope).href))
        || Response.error();
    }
    return Response.error();
  })());
});
