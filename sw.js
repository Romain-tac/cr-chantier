// Fonctionnement hors connexion : tous les fichiers de l'appli sont mis en cache
const CACHE = 'cr-chantier-v1';
const FILES = ['./', 'index.html', 'app.js', 'store.js', 'export.js', 'pdf.js', 'manifest.webmanifest',
  'lib/jszip.min.js', 'lib/docx.iife.js', 'lib/pdfmake.min.js', 'lib/vfs_fonts.js', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
// Réseau d'abord (pour recevoir les mises à jour), cache si pas de réseau sur le chantier
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
