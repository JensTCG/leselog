// Service Worker: App-Dateien und Buchcover offline verfügbar machen.
// App-Dateien: erst Netz (damit Updates sofort ankommen), nach 1,5 s oder offline aus dem Cache.
// Cover-Bilder & Schriften: einmal geladen, dann sofort aus dem Cache.
const CACHE = 'leselog-v39';
const BILDER = 'leselog-bilder-v2'; // bleibt über App-Versionen hinweg erhalten
const MAX_BILDER = 250;
const DATEIEN = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'api.js',
  'stats.js',
  'fortschritt.js',
  'wrapped.js',
  'manifest.json',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'schrift/SpaceGrotesk.ttf',
  'schrift/SpaceMono-Regular.ttf',
  'schrift/SpaceMono-Bold.ttf',
  'schrift/ArchivoBlack-Regular.ttf',
  'schrift/LeagueSpartan.ttf',
];
const BILD_HOSTS = [
  'books.google.com',
  'books.googleusercontent.com',
  'covers.openlibrary.org',
  'lh3.googleusercontent.com',
  'www.jpc.de',
  'www.kulturkaufhaus.de',
  'portal.dnb.de',
  'www.panini.de',
  'm.media-amazon.com',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(DATEIEN.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// Nur eigene (leselog-…) löschen: Podboard & Sammlung auf derselben Adresse haben ihre eigenen Caches.
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(n => n.startsWith('leselog-') && n !== CACHE && n !== BILDER)
          .map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

async function begrenzeBilderCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_BILDER) return;
  const zuViel = keys.length - MAX_BILDER;
  await Promise.all(keys.slice(0, zuViel).map(k => cache.delete(k)));
}

function istBildHost(hostname) {
  return BILD_HOSTS.includes(hostname) || hostname.endsWith('.mzstatic.com');
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Buchcover: Cache first mit Obergrenze
  if (e.request.destination === 'image' && istBildHost(url.hostname)) {
    e.respondWith(
      caches.open(BILDER).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
        if (r.ok || r.type === 'opaque') {
          c.put(e.request, r.clone()).then(() => begrenzeBilderCache(c));
        }
        return r;
      }).catch(() => Response.error())))
    );
    return;
  }

  // Nur eigene Dateien; Anfragen an Google Apps Script / Buch-APIs laufen normal.
  if (url.origin !== location.origin) return;

  // Statische Icons & Schriften sofort aus dem Cache
  if (url.pathname.endsWith('.svg') || url.pathname.endsWith('.ttf') || url.pathname.endsWith('.png')) {
    e.respondWith(
      caches.open(CACHE).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
        if (r.ok) c.put(e.request, r.clone());
        return r;
      })))
    );
    return;
  }

  // App-Dateien: Netz zuerst mit 1,5 s Timeout für Funklöcher
  const netz = fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) {
      const kopie = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, kopie));
    }
    return r;
  });
  const ausCache = () => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }));
  const zuLangsam = new Promise(ok => setTimeout(ok, 1500)).then(ausCache);
  e.respondWith(Promise.race([netz, zuLangsam]).then(r => r || netz).catch(() => ausCache()));
});
