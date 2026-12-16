// Service worker: permite usar la app sin internet en campo
const VERSION = 'mttoA-v4';
const ARCHIVOS = [
  './', './index.html', './app.js', './data.js', './geom.js', './plantillas.js', './manifest.json',
  './lib/jszip.min.js', './lib/jspdf.umd.min.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/logo-grupo-ortiz.png',
  './plantillas/A_3M_MANT_TEMP_V1500_V2.0.xlsm', './plantillas/A_3M_MANT_TEMP_SKID_V2.0.xlsm',
  './plantillas/A_6M_MANT_TEMP_V1500_V2.0.xlsm', './plantillas/A_6M_MANT_TEMP_SKID_V2.0.xlsm'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Google Sheets va directo
  // Red primero (para recibir actualizaciones), caché si no hay internet
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => {   // siempre revisa si hay versión nueva
      const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
