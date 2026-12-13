// Offline-Fähigkeit.
// Seiten (HTML): zuerst aus dem Netz, damit nach einem Update sofort die neue Fassung geladen wird und nie eine alte
// Seite auf Skripte verweist, die es auf dem Server nicht mehr gibt. Ohne Netz kommt die gespeicherte Fassung.
// Skripte, Styles, Bilder: Dateinamen enthalten einen Prüfwert – aus dem Zwischenspeicher, sonst aus dem Netz.
const CACHE = 'tz-meldung-v2';
const VORAB = ['./', 'index.html', 'anleitung.html', 'manifest.webmanifest', 'icons/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(VORAB)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const seite = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      if (seite) {
        try {
          const r = await fetch(req, { cache: 'no-cache' });
          if (r.ok) c.put(req, r.clone());
          return r;
        } catch {
          return (await c.match(req, { ignoreSearch: true })) || (await c.match('./')) || Response.error();
        }
      }
      const treffer = await c.match(req, { ignoreSearch: true });
      if (treffer) return treffer;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    })
  );
});
