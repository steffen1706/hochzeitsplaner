// Netz zuerst, damit Updates sofort ankommen; ohne Netz aus dem Cache.
const CACHE = 'planer-v5';
const FILES = ['./', 'index.html', 'style.css', 'store.js', 'todos.js', 'timeline.js', 'notes.js', 'firebase-config.js', 'firebase.js', 'sync.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const SDK = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));

// Die Adresse teilen sich alle Pages-Seiten des Kontos: nur eigene Caches löschen
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(k => k.startsWith('planer-') && k !== CACHE).map(k => caches.delete(k))))));

const keep = (request, response) => {
  if (response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then(c => c.put(request, copy));
  }
  return response;
};

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Das Firebase-SDK hat feste Versionsnummern und ändert sich nie
  if (e.request.url.startsWith(SDK)) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => keep(e.request, r))));
    return;
  }
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // Beim Server nachfragen, damit nie alte und neue Dateien gemischt werden
    fetch(e.request, { cache: 'no-cache' }).then(r => keep(e.request, r))
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
