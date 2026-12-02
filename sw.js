/* Service Worker: legt die App beim ersten Besuch ab, danach läuft sie komplett offline.
   Bei jeder Änderung an der App VERSION erhöhen (und APP_VERSION in js/store.js), sonst sehen
   installierte Geräte die neue Version nicht. Ein Update wird erst nach Tipp auf
   „Neue Version verfügbar“ aktiv – nie mitten im Rennen von selbst. */
const VERSION = 'mtbzeit-0.3.0';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'lib/qrcode.js', 'lib/jsQR.js',
  'js/store.js', 'js/clock.js', 'js/qr.js', 'js/io.js', 'js/drive.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('mtbzeit-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.open(VERSION)
      .then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? c.match('./') : null)))
      .then(r => r || fetch(e.request))
  );
});
