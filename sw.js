// Netz zuerst, damit Updates sofort ankommen; ohne Netz aus dem Cache.
const CACHE = 'planer-v4';
const FILES = ['./', 'index.html', 'style.css', 'store.js', 'todos.js', 'timeline.js', 'notes.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // Beim Server nachfragen, damit nie alte und neue Dateien gemischt werden
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
